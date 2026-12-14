import { useEffect, useMemo, useRef, useState } from "react";
import { api, elevate, type Job, type Config } from "./api.ts";
import { initial } from "./controls.tsx";
import {
  anchor,
  empty,
  lines,
  restricted,
  picked,
  type Anchor,
  type Book,
  type Point,
  type Section,
} from "./core/model.ts";
import { cut, inspect, plan, localDrag, SegmentError } from "./core/planner.ts";
import { profile } from "./core/profile.ts";
import { makeGPX, fileName } from "./core/gpx.ts";
import { get, set, entries, del } from "idb-keyval";

type Snapshot = { book: Book; idx: number };
type Saved = { when: number; name: string };
export function useEditor(config: Config) {
  const [prefs, updatePrefs] = useState(() => {
    try {
      return {
        ...initial,
        ...JSON.parse(localStorage.getItem("ride-prefs") || "{}"),
      } as typeof initial;
    } catch {
      return initial;
    }
  });
  const [state, change] = useState<Snapshot>(() => ({ book: empty(), idx: 0 })),
    { book, idx } = state;
  const [past, remember] = useState<Snapshot[]>([]),
    [future, forward] = useState<Snapshot[]>([]);
  const [fit, fitAll] = useState(0),
    [focus, center] = useState<Point[]>(),
    [zoom, setZoom] = useState<[number, number]>(),
    [hover, sync] = useState<Point>();
  const [work, progress] = useState<{
      label: string;
      done: number;
      total: number;
    }>(),
    controller = useRef<AbortController | undefined>(undefined);
  const [toast, notify] = useState<{ text: string; retry?: () => void }>(),
    [dialog, open] = useState(""),
    [library, store] = useState<Saved[]>([]);
  const [auto, mode] = useState(config.web),
    [insertAt, target] = useState<number>(),
    [legId, setLeg] = useState(0);
  const [pending, stage] = useState<{
    base: Section;
    nodes: Anchor[];
    index: number;
  }>();
  const s = book.sections[idx],
    activeLeg = Math.min(legId, Math.max(0, s.legs.length - 1));
  const restrictedNow = !config.licensed && book.sections.some(restricted);
  const has = book.sections.some((v) => v.nodes.length);
  const data = useMemo(
    () => profile(book.sections.flatMap(lines), prefs.rules),
    [book.sections, prefs.rules],
  );
  const issues = useMemo(() => book.sections.flatMap(inspect), [book.sections]);
  const credits = useMemo(
    () => [
      ...new Set(
        book.sections.flatMap((v) => v.legs.flatMap((l) => picked(l).sources)),
      ),
    ],
    [book.sections],
  );
  const busy = !!work;
  const note = (text: string, retry?: () => void) => notify({ text, retry });
  const reset = () => {
    sync(undefined);
    setZoom(undefined);
    target(undefined);
    notify(undefined);
    stage(undefined);
  };
  useEffect(() => {
    if (toast && !toast.retry) {
      const t = setTimeout(() => notify(undefined), 6400);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const commit = (next: Book, index = idx) => {
    remember((old) => [...old.slice(-29), state]);
    forward([]);
    change({ book: next, idx: index });
    reset();
  };
  function undo() {
    if (!busy && past.length) {
      change(past.at(-1)!);
      remember(past.slice(0, -1));
      forward([...future, state]);
      reset();
      fitAll((f) => f + 1);
    }
  }
  function redo() {
    if (!busy && future.length) {
      change(future.at(-1)!);
      forward(future.slice(0, -1));
      remember([...past, state]);
      reset();
      fitAll((f) => f + 1);
    }
  }
  function run(label: string, task: (j: Job) => Promise<void>) {
    if (controller.current) return;
    const abort = (controller.current = new AbortController());
    const job = {
      signal: abort.signal,
      progress: (label: string, done: number, total: number) =>
        progress({ label, done, total }),
    };
    notify(undefined);
    job.progress(label, 0, 0);
    task(job)
      .catch((e) => {
        if (abort.signal.aborted) note("操作已取消，已保留现有路线");
        else note(e.message || "操作失败", () => run(label, task));
      })
      .finally(() => {
        controller.current = undefined;
        progress(undefined);
      });
  }
  function supplement(replace: boolean) {
    if (restrictedNow) return open("授权说明");
    open("");
    run("准备高程采样", async (job) => {
      const next = await elevate(
        book,
        prefs.source,
        prefs.spacing,
        replace,
        config.licensed,
        job,
      );
      job.signal.throwIfAborted();
      commit(next);
      note("高程处理完成，几何转弯点已保留");
    });
  }
  function apply(next: Section) {
    commit({ ...book, sections: book.sections.with(idx, next) });
  }
  function edit(
    nodes: Anchor[],
    options: {
      base?: Section;
      redo?: number;
      ride?: boolean;
      fit?: boolean;
    } = {},
  ) {
    const ride = options.ride ?? auto;
    if (ride && !config.web) return open("设置");
    run("更新路线", async (job) => {
      const base = options.base ?? s;
      const { next, changed } = await plan(
        base,
        nodes,
        ride,
        job,
        options.redo,
      ).catch((err) => {
        if (
          ride &&
          !job.signal.aborted &&
          err instanceof SegmentError &&
          /2080[123]|450 km|距离过长/.test(err.message)
        ) {
          const index = err.index;
          stage({ base, nodes, index });
          center([nodes[index - 1].p, nodes[index].p]);
          throw Error(err.message + "。已保留目标点，请在沿途道路上点击分段。");
        }
        throw err;
      });
      job.signal.throwIfAborted();
      const result = { ...book, sections: book.sections.with(idx, next) };
      commit(result);
      if (options.fit) fitAll((f) => f + 1);
      if (changed.size)
        setLeg(
          Math.max(
            0,
            next.legs.findIndex((l) => changed.has(picked(l))),
          ),
        );
      if (!changed.size || !prefs.autoDEM) return;
      if (!config.licensed && result.sections.some(restricted)) {
        note("已生成在线结果。外部高程、保存及导出需高德相应授权");
        return;
      }
      try {
        const filled = await elevate(
          result,
          prefs.source,
          prefs.spacing,
          false,
          config.licensed,
          job,
          (p) => changed.has(p),
        );
        job.signal.throwIfAborted();
        change({ book: filled, idx });
      } catch (e) {
        if (job.signal.aborted) throw e;
        note(
          "已保留路线。高程获取失败，" +
            (e as Error).message +
            "。请用“补充高程”重试",
        );
      }
    });
  }
  function confirmChange(next: Anchor[], base = s, redo = -1) {
    const replaces = base.legs.some(
      (l, i) =>
        (picked(l).mode === "file" || picked(l).mode === "reverse") &&
        (redo === i ||
          !next.some((n, k) => n.id === l.a && next[k + 1]?.id === l.b)),
    );
    return (
      !replaces ||
      window.confirm(
        "此操作会更改已保留的轨迹。受影响的路段将按" +
          (auto || redo >= 0 ? "高德骑行" : "手绘直线") +
          "重建或移除。确认继续？",
      )
    );
  }
  function changeNodes(nodes: Anchor[], index?: number) {
    if (confirmChange(nodes)) edit(nodes, { redo: index });
  }
  function add(p: Point, label?: string, amap = false, fromMap = false) {
    if (pending) {
      const { base, nodes, index } = pending;
      edit(nodes.toSpliced(index, 0, anchor(p, label, amap)), {
        base,
        ride: true,
        fit: true,
      });
      return;
    }
    const a = anchor(p, label, amap),
      nodes = s.nodes.toSpliced(insertAt ?? s.nodes.length, 0, a);
    if (confirmChange(nodes)) edit(nodes, { fit: !fromMap });
  }
  function move(i: number, p: Point) {
    const nodes = s.nodes.with(i, anchor(p));
    changeNodes(nodes);
  }
  function insert(i: number, p: Point, to?: Point) {
    try {
      setLeg(i);
      if (!to) {
        apply(cut(s, i, p));
        note("已插入控制点，未重新算路");
        return;
      }
      const { base, nodes } = localDrag(s, i, p, to);
      if (confirmChange(nodes, base)) edit(nodes, { base });
    } catch (e) {
      note((e as Error).message);
    }
  }
  function choose(i: number, j: number) {
    if (busy) return;
    setLeg(i);
    if (j !== s.legs[i].pick)
      apply({ ...s, legs: s.legs.with(i, { ...s.legs[i], pick: j }) });
  }
  function select(i: number) {
    if (!busy) {
      change({ book, idx: i });
      setLeg(0);
      reset();
    }
  }
  function prefsChange(next: typeof initial) {
    localStorage.setItem("ride-prefs", JSON.stringify(next));
    updatePrefs(next);
    open("");
  }
  async function history() {
    try {
      store(
        (await entries<string, { book: Book; when: number }>())
          .filter(([k]) => k.startsWith("ride:"))
          .map(([, v]) => ({ name: v.book.name, when: v.when }))
          .sort((a, b) => b.when - a.when),
      );
      open("我的路书");
    } catch {
      note("无法访问本机 IndexedDB，请检查浏览器权限");
    }
  }
  async function save() {
    if (restrictedNow) return open("授权说明");
    try {
      const when = Date.now();
      await set("ride:" + when, { book, when });
      note("已保存至本机「我的路书」");
    } catch {
      note("本地存储不可用或空间不足，请导出 GPX 备份");
    }
  }
  function load(next: Book) {
    commit(next, 0);
    open("");
    fitAll((f) => f + 1);
    setLeg(0);
  }
  async function restore(when: number) {
    try {
      const v = await get("ride:" + when);
      if (!v) throw Error();
      load(v.book);
    } catch {
      note("本地路书读取失败");
    }
  }
  async function remove(when: number) {
    if (confirm("从本机删除这份保存记录？")) {
      await del("ride:" + when);
      await history();
    }
  }
  function download(name: string, file: string, ele: boolean) {
    if (restrictedNow) return open("授权说明");
    run("验证 GPX 1.1", async (job) => {
      const xml = makeGPX(book, ele, name);
      await api("validate", xml, job.signal);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([xml], { type: "application/gpx+xml" }),
      );
      a.download = fileName(file);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      open("");
      note("GPX 1.1 校验通过，已发起下载");
    });
  }
  return {
    pending,
    reset,
    prefs,
    prefsChange,
    book,
    idx,
    s,
    activeLeg,
    setLeg,
    has,
    auto,
    mode,
    dialog,
    open,
    library,
    save,
    history,
    restore,
    remove,
    load,
    download,
    work,
    busy,
    cancel: () => controller.current?.abort(),
    toast,
    note,
    dismiss: () => notify(undefined),
    commit,
    apply,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
    fit,
    focus,
    center,
    zoom,
    setZoom,
    hover,
    sync,
    issues,
    credits,
    data,
    insertAt,
    target,
    restrictedNow,
    edit,
    changeNodes,
    add,
    move,
    insert,
    select,
    choose,
    supplement,
    confirmChange,
  };
}
