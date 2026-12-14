import { createRoot } from "react-dom/client";
import { useState, useEffect, useMemo, useRef, useLayoutEffect } from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  Bike,
  ChevronDown,
  ChevronUp,
  Download,
  FileUp,
  MapPin,
  MapPinned,
  Mountain,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import {
  anchor,
  coord,
  empty,
  lines,
  picked,
  section,
  fromString,
  type Book,
  type Anchor,
  type Point,
  type Leg,
} from "../../src/core/model.ts";
import { type Place, concern, roadTypes } from "../../src/core/amap.ts";
import { km, duration, profile, categories } from "../../src/core/profile.ts";
import { inspect } from "../../src/core/planner.ts";
import { parseGPX } from "../../src/core/gpx.ts";
import MapView from "../../src/MapView.tsx";
import { Plot } from "../../src/ProfileView.tsx";
import { amapLink, lookup, route, terrain, native, exportFile } from "./net";
import "../../src/style.css";
import "./phone.css";

type Engine = "amap" | "br";
type Config = { web: boolean; js: string };
const title = (node?: Anchor) => node?.label || (node ? coord(node.p) : "");
const label = (i: number, n: number) =>
  i === 0 ? "起点" : i === n - 1 ? "终点" : "途经点 " + i;
const virgin = () => [undefined, undefined] as (Anchor | undefined)[];
function App() {
  const [cfg, config] = useState<Config>(),
    [engine, engineSet] = useState<Engine>("amap");
  const [nodes, setNodes] = useState(virgin),
    [result, setResult] = useState<Book>(),
    [legIndex, setLeg] = useState(0);
  const [panel, show] = useState(""),
    [active, select] = useState(0),
    [picking, pick] = useState<number>();
  const [q, query] = useState(""),
    [places, list] = useState<Place[]>([]),
    [loading, wait] = useState(false),
    [error, warn] = useState("");
  const [focus, center] = useState<Point[]>(),
    [hover, highlight] = useState<Point>(),
    [zoom, setZoom] = useState<[number, number]>();
  const [busy, progress] = useState(""),
    [toast, note] = useState(""),
    [collapsed, collapse] = useState(false);
  const [name, setName] = useState(""),
    [omit, skip] = useState(false),
    [consent, allow] = useState(false),
    [fit, fitAll] = useState(0);
  const [fileMode, imported] = useState(false),
    [licenses, setLicenses] = useState("");
  const [bootError, failBoot] = useState(false);
  const finding = panel === "搜索";
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const previous = useRef<Leg[]>([]);
  const [auto, setAuto] = useState(false);
  useLayoutEffect(() => {
    if (finding) inputs.current[active]?.focus();
  }, [finding, active]);
  const searchId = useRef(0),
    input = useRef<HTMLInputElement>(null),
    task = useRef<AbortController | null>(null);
  const amap = engine === "amap",
    usingAMap = amap && !fileMode;
  const searchAmap = amap && !!cfg?.web;
  const current = result?.sections[0],
    legs = current?.legs ?? [],
    leg = legs[legIndex];
  const pinOnly = usingAMap && !cfg?.js && picking != null;
  const display = useMemo(
    () =>
      result ?? {
        ...empty(),
        sections: [
          {
            ...section(),
            nodes: nodes.filter((n) => n && (!pinOnly || !n.amap)) as Anchor[],
          },
        ],
      },
    [nodes, result, pinOnly],
  );
  const marks = display.sections[0].nodes.map((n) => nodes.indexOf(n));
  const data = useMemo(
    () => profile(result?.sections.flatMap(lines) ?? []),
    [result],
  );
  const issues = useMemo(
    () => result?.sections.flatMap(inspect) ?? [],
    [result],
  );
  const steps = useMemo(
    () =>
      result?.sections.flatMap((s) =>
        s.legs.flatMap((l) => picked(l).steps ?? []),
      ) ?? [],
    [result],
  );
  const load = () =>
    native<Config>("config").then((c) => {
      config(c);
      engineSet(c.web ? "amap" : "br");
    });
  useEffect(() => {
    load().catch((e) => {
      note(e.message);
      failBoot(true);
    });
  }, []);
  useEffect(() => {
    if (cfg) return;
    const t = setTimeout(() => failBoot(true), 14000);
    return () => clearTimeout(t);
  }, [cfg]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => note(""), 5200);
    return () => clearTimeout(t);
  }, [toast]);
  function close() {
    if (finding) inputs.current[active]?.blur();
    show("");
    warn("");
    pick(undefined);
    searchId.current++;
    wait(false);
    highlight(undefined);
    setZoom(undefined);
  }
  useEffect(() => {
    window.rideBack = () => {
      if (busy) {
        if (task.current) task.current.abort();
        return true;
      }
      if (panel || picking != null) {
        close();
        return true;
      }
      if (collapsed) {
        collapse(false);
        return true;
      }
      return false;
    };
  });
  function clearResult() {
    setResult(undefined);
    setLeg(0);
    imported(false);
    allow(false);
    skip(false);
    highlight(undefined);
    setZoom(undefined);
  }
  function reset() {
    if (result && !confirm("清空当前路线？请先保存需要的 GPX。")) return;
    previous.current = [];
    setNodes(virgin());
    clearResult();
    close();
    collapse(false);
    note("");
  }
  function clearForEdit() {
    if (result && !fileMode) previous.current = legs;
    clearResult();
    close();
    collapse(false);
  }
  function change(i: number, a: Anchor, move = false) {
    if (busy || fileMode) return;
    const copy = nodes.slice();
    copy[i] = a;
    setNodes(copy);
    clearForEdit();
    if (!move) center([a.p]);
    if (auto && (!amap || cfg?.web) && copy.every(Boolean)) calculate(copy);
  }
  function fields(i: number) {
    if (busy || (finding && active === i)) return;
    collapse(false);
    searchId.current++;
    query("");
    list([]);
    warn("");
    select(i);
    wait(false);
    show("搜索");
  }
  function pickMap(i: number) {
    close();
    pick(i);
    collapse(true);
  }
  async function search(t: string, tips = false) {
    const term = t.trim(),
      id = ++searchId.current;
    if (!term || busy) return;
    warn("");
    list([]);
    if (/^[+-.\d]+[,，\s]/.test(term)) {
      if (!tips)
        try {
          change(active, anchor(fromString(term, "WGS84")));
        } catch (e) {
          warn((e as Error).message);
        }
      return;
    }
    wait(true);
    try {
      const ps = await lookup(term, searchAmap, tips);
      if (id === searchId.current) {
        list(ps);
        if (!ps.length)
          warn(
            tips
              ? "按搜索查看详细结果"
              : "没有找到地点，请补充城市或在地图上选点",
          );
      }
    } catch (e) {
      if (id === searchId.current) warn((e as Error).message);
    } finally {
      if (id === searchId.current) wait(false);
    }
  }
  const timer = useRef<number | undefined>(undefined);
  function typed(t: string) {
    clearTimeout(timer.current);
    query(t);
    warn("");
    wait(false);
    list([]);
    searchId.current++;
    if (amap && cfg?.web && t.trim().length >= 2) {
      const id = searchId.current;
      timer.current = window.setTimeout(() => {
        if (id === searchId.current) search(t, true);
      }, 520);
    }
  }
  function mode(e: Engine) {
    if (engine === e) return;
    if (result && !confirm("切换算路服务将清除当前路线，是否继续？")) return;
    if (amap) setNodes(nodes.map((n) => (n?.amap ? undefined : n)));
    engineSet(e);
    clearForEdit();
    previous.current = [];
    note("");
  }
  async function setup(importFile = false) {
    try {
      const response = await native(importFile ? "importConfig" : "setup");
      if (response.changed) {
        if (cfg?.js) {
          location.reload();
          return;
        }
        await load();
        clearForEdit();
        previous.current = [];
        setNodes(nodes.map((n) => (n?.amap ? undefined : n)));
        note(importFile ? "已激活，高德配置已导入" : "配置已更新");
      }
    } catch (e) {
      note((e as Error).message);
    }
  }
  async function run(text: string, fn: (s: AbortSignal) => Promise<void>) {
    if (task.current) return;
    const controller = (task.current = new AbortController());
    note("");
    progress(text);
    try {
      await fn(controller.signal);
    } catch (e) {
      note(
        controller.signal.aborted
          ? "操作已取消"
          : (e as Error).message || "操作未完成",
      );
    } finally {
      task.current = null;
      progress("");
    }
  }
  function calculate(stops = nodes) {
    if (amap && !cfg?.web) {
      setup();
      return;
    }
    if (stops.some((v) => !v)) {
      fields(stops.findIndex((v) => !v));
      return;
    }
    const ns = stops as Anchor[];
    run("骑行算路", async (signal) => {
      const legs: Leg[] = [];
      for (let i = 1; i < ns.length; i++) {
        if (signal.aborted) throw Error();
        progress(
          (amap ? "高德骑行" : "BRouter 公路车") +
            " · " +
            i +
            " / " +
            (ns.length - 1),
        );
        const a = ns[i - 1],
          b = ns[i];
        const kept = previous.current.find((l) => l.a === a.id && l.b === b.id);
        if (kept) {
          legs.push(kept);
          continue;
        }
        const paths = await route(a.p, b.p, amap);
        if (signal.aborted) throw Error();
        legs.push({ a: a.id, b: b.id, pick: 0, paths });
      }
      const name = [ns[0].label || "起点", ns.at(-1)?.label || "终点"].join(
        " 至 ",
      );
      setName(name);
      setResult({ name, sections: [{ ...section(), nodes: ns, legs }] });
      setLeg(0);
      fitAll((f) => f + 1);
      collapse(false);
      show("");
      allow(false);
      skip(false);
    });
  }
  function choose(i: number, j: number) {
    if (!result || !current || busy || fileMode) return;
    const copy = legs.slice();
    copy[i] = { ...copy[i], pick: j };
    setLeg(i);
    setResult({ ...result, sections: [{ ...current, legs: copy }] });
    setZoom(undefined);
  }
  function save() {
    if (!result) return;
    run("正在校验 GPX", async () => {
      await exportFile(result, name.trim(), !omit);
      close();
      note("已写入手机所选目录");
    });
  }
  function getHeight() {
    if (!result) return;
    run("查询地形海拔", async (signal) => {
      const filled = await terrain(result, progress, signal);
      if (signal.aborted) throw Error();
      setResult(filled);
      skip(false);
      note("海拔已补充，保留原始转弯点");
    });
  }
  function navigate() {
    if (nodes.length !== 2 || !nodes[0] || !nodes[1]) return;
    native("navigate", { link: amapLink(nodes[0].p, nodes[1].p) }).catch((e) =>
      note(e.message),
    );
  }
  function addVia() {
    const copy = nodes.slice();
    copy.splice(-1, 0, undefined);
    setNodes(copy);
    clearForEdit();
    fields(copy.length - 2);
  }
  function removeVia(i: number) {
    const copy = nodes.slice();
    copy.splice(i, 1);
    setNodes(copy);
    clearForEdit();
  }
  function raiseVia(i: number) {
    const copy = nodes.slice();
    [copy[i], copy[i - 1]] = [copy[i - 1], copy[i]];
    setNodes(copy);
    clearForEdit();
  }
  function insert(i: number, p: Point, to?: Point) {
    if (fileMode || busy || !result) return;
    const copy = nodes.slice();
    copy.splice(i + 1, 0, anchor(to ?? p));
    setNodes(copy);
    clearForEdit();
    note("已插入途经点，可拖动调整后重新规划");
  }
  const canNav = nodes.length === 2 && nodes.every(Boolean) && !fileMode;
  const source = fileMode ? "导入的 GPX" : amap ? "高德骑行" : "BRouter 公路车";
  const next = picking ?? nodes.findIndex((x) => !x);
  const isMapPick = picking != null;
  const times =
    legs.length && legs.every((l) => picked(l).duration != null)
      ? duration(legs.reduce((n, l) => n + picked(l).duration!, 0))
      : "";
  return (
    <div className="app phone">
      <header>
        <img src="/mark.svg" />
        <b>山行路书</b>
        <small style={{ color: "#07805a", fontSize: 11 }}>公开版</small>
        <div className="grow" />
        <button
          disabled={!!busy}
          title="导入 GPX"
          onClick={() => input.current?.click()}
        >
          <FileUp />
          导入
        </button>
        <input
          type="file"
          hidden
          ref={input}
          onChange={async (ev) => {
            const f = ev.target.files?.[0];
            ev.target.value = "";
            if (!f) return;
            try {
              if (f.size > 16000000) throw Error("请选择 16 MB 以内的 GPX");
              const book = parseGPX(
                await f.text(),
                f.name.replace(/\.gpx$/i, ""),
              );
              clearForEdit();
              previous.current = [];
              setNodes(virgin());
              setName(book.name);
              setResult(book);
              imported(true);
              fitAll((x) => x + 1);
            } catch (e) {
              note((e as Error).message);
            }
          }}
        />
        <button title="设置" disabled={!!busy} onClick={() => show("设置")}>
          <Settings2 />
        </button>
      </header>
      <div className="view">
        {cfg && (
          <MapView
            key={usingAMap ? cfg.js : "osm"}
            book={display}
            idx={0}
            js={usingAMap ? cfg.js : ""}
            fit={fit}
            focus={focus}
            hover={hover}
            profile={data}
            busy={!!busy}
            add={(p) => {
              if (fileMode) return;
              if (next < 0) {
                if (!result) note("点击输入框旁的图钉可以重选位置");
                return;
              }
              change(next, anchor(p), true);
            }}
            move={(i, p) => {
              const a = display.sections[0].nodes[i];
              const k = nodes.findIndex((n) => n?.id === a.id);
              if (k >= 0 && !fileMode) change(k, anchor(p), true);
            }}
            choose={choose}
            insert={insert}
            select={() => {}}
            error={note}
            showClimbs={panel === "海拔"}
            nodeOrder={result ? undefined : { marks, end: nodes.length - 1 }}
          />
        )}
        {!result && next >= 0 && (
          <button
            className="mapPrompt panel"
            onClick={() =>
              isMapPick ? (close(), collapse(false)) : fields(next)
            }
          >
            <MapPin />
            点击地图选{label(next, nodes.length)}
            {isMapPick && <X />}
          </button>
        )}
      </div>
      <section
        className={
          "sheet " + (collapsed ? "short" : "") + (finding ? " finding" : "")
        }
      >
        {finding && (
          <div className="heading">
            <button aria-label="返回" onClick={close}>
              <ArrowLeft />
            </button>
            <b>选择{label(active, nodes.length)}</b>
          </div>
        )}
        <div className="heading planHeader">
          <button
            className="collapse"
            onClick={() => {
              pick(undefined);
              collapse(!collapsed);
            }}
            aria-label="展开或收起"
          >
            {collapsed ? <ChevronUp /> : <ChevronDown />}
            {result ? source : "规划骑行路线"}
          </button>
          <div className="grow" />
          {result && !fileMode && (
            <button
              disabled={!!busy}
              onClick={() => {
                clearForEdit();
                center((nodes as Anchor[]).map((a) => a.p));
              }}
            >
              编辑
            </button>
          )}
          {nodes.some(Boolean) || result ? (
            <button disabled={!!busy} title="清空" onClick={reset}>
              <Trash2 />
            </button>
          ) : null}
        </div>
        {!collapsed &&
          (!cfg ? (
            bootError ? (
              <>
                <p>
                  本机组件未连接。请检查 Android System WebView 是否为新版。
                </p>
                <button
                  className="wide primary"
                  onClick={() => location.reload()}
                >
                  重新加载
                </button>
              </>
            ) : (
              <p className="note">正在连接本机组件…</p>
            )
          ) : !result ? (
            <div className="formBody">
              <div className="segmented">
                <button
                  className={amap ? "selected" : ""}
                  disabled={!!busy}
                  onClick={() => mode("amap")}
                >
                  <Bike />
                  高德骑行
                </button>
                <button
                  className={!amap ? "selected" : ""}
                  disabled={!!busy}
                  onClick={() => mode("br")}
                >
                  BRouter · 公路车
                </button>
              </div>
              <div className="stops">
                {nodes.map((v, i) => (
                  <form
                    className={
                      "stop " + (finding && i === active ? "find" : "")
                    }
                    key={i}
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      clearTimeout(timer.current);
                      search(q);
                    }}
                  >
                    <b className={i === nodes.length - 1 ? "last" : ""}>
                      {i === 0 ? "起" : i === nodes.length - 1 ? "终" : i}
                    </b>
                    <input
                      aria-label={label(i, nodes.length)}
                      ref={(el) => {
                        inputs.current[i] = el;
                      }}
                      value={finding && active === i ? q : title(v)}
                      placeholder={
                        finding && active === i
                          ? "地名、地址或 WGS-84 经度,纬度"
                          : "输入或点图选择" + label(i, nodes.length)
                      }
                      onFocus={() => fields(i)}
                      onChange={(e) => typed(e.target.value)}
                      disabled={!!busy}
                      autoComplete="off"
                      enterKeyHint="search"
                    />
                    {finding && i === active ? (
                      <button
                        className="primary"
                        type="submit"
                        disabled={loading}
                      >
                        <Search />
                        搜索
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          title={"地图选择" + label(i, nodes.length)}
                          disabled={!!busy}
                          onClick={() => pickMap(i)}
                        >
                          <MapPinned />
                        </button>
                        {i > 1 && i < nodes.length - 1 && (
                          <button
                            type="button"
                            title="上移途经点"
                            onClick={() => raiseVia(i)}
                            disabled={!!busy}
                          >
                            <ChevronUp />
                          </button>
                        )}
                        {i > 0 && i < nodes.length - 1 && (
                          <button
                            type="button"
                            title="移除途经点"
                            onClick={() => removeVia(i)}
                            disabled={!!busy}
                          >
                            <X />
                          </button>
                        )}
                      </>
                    )}
                  </form>
                ))}
              </div>
              {finding && (
                <div className="matches">
                  <button className="mapLink" onClick={() => pickMap(active)}>
                    <MapPinned />
                    去地图上选择
                  </button>
                  <p className="explain">
                    {searchAmap
                      ? "使用高德地点检索"
                      : "使用 Photon / OpenStreetMap，点击搜索后联网查询"}
                  </p>
                  {loading && <p>查询中…</p>}
                  {error && <p className="warn">{error}</p>}
                  {places.map((v, i) => (
                    <button
                      className="place"
                      key={i}
                      onClick={() =>
                        change(active, anchor(v.p, v.label, searchAmap))
                      }
                    >
                      <MapPin />
                      <span>
                        {v.label}
                        <small>{v.address || coord(v.p)}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="mini">
                <button disabled={!!busy} onClick={addVia}>
                  <Plus />
                  途经点
                </button>
                <button
                  disabled={!!busy}
                  onClick={() => setNodes([...nodes].reverse())}
                >
                  <ArrowDownUp />
                  互换
                </button>
                <div className="grow" />
                {canNav && (
                  <button onClick={navigate}>
                    <Navigation />
                    去高德导航
                  </button>
                )}
              </div>
              {amap && !cfg.web ? (
                <p className="explain">
                  输入地名或点图后可去高德导航。要在此获取高德候选路线，请先配置
                  Key。
                </p>
              ) : (
                <p className="explain">
                  {amap
                    ? "高德开放平台返回候选，保存 GPX 需对应使用权。"
                    : "免 Key · 使用 OpenStreetMap 数据，非高德算路。"}
                </p>
              )}
              <button
                className="primary wide"
                disabled={!!busy}
                onClick={() => calculate()}
              >
                {amap && !cfg.web
                  ? "配置高德 Web 服务 Key"
                  : amap
                    ? "规划高德骑行路线"
                    : "规划公路车路线"}
              </button>
            </div>
          ) : (
            <>
              {!fileMode && (
                <div className="journey">
                  {title(nodes[0])} → {title(nodes.at(-1))}
                </div>
              )}
              <div className="totals">
                <div>
                  <strong>{km(data.length)}</strong> km
                </div>
                <span>
                  爬升 <b>{data.complete ? Math.round(data.up) + " m" : "—"}</b>
                </span>
                <span>
                  {times ? "预计 " + times : data.samples.length + " 点"}
                </span>
              </div>
              {leg && !fileMode && (
                <div className="options">
                  {legs.length > 1 && (
                    <select
                      value={legIndex}
                      onChange={(e) => setLeg(+e.target.value)}
                    >
                      {legs.map((_, i) => (
                        <option key={i} value={i}>
                          第 {i + 1} 段
                        </option>
                      ))}
                    </select>
                  )}
                  {leg.paths.map((p, i) => (
                    <button
                      className={leg.pick === i ? "on" : ""}
                      key={i}
                      onClick={() => choose(legIndex, i)}
                    >
                      方案 {i + 1} ·{" "}
                      {km(p.distance ?? profile([p.points]).length)} km
                    </button>
                  ))}
                </div>
              )}
              {!!issues.length && <p className="warn">{issues[0]}</p>}
              <div className="mini">
                <button onClick={() => show("海拔")}>
                  <Mountain />
                  海拔
                </button>
                {steps.length > 0 && (
                  <button onClick={() => show("路段")}>道路指令</button>
                )}
                {canNav && (
                  <button onClick={navigate}>
                    <Navigation />
                    去高德导航
                  </button>
                )}
              </div>
              {canNav && (
                <p className="explain">
                  高德 App 会按起终点重新算路，可能与本页不同。
                </p>
              )}
              <button
                className="primary wide"
                onClick={() => {
                  skip(false);
                  show("保存 GPX");
                }}
              >
                <Download />
                保存所选路线 GPX
              </button>
            </>
          ))}
      </section>
      {panel && !finding && (
        <div
          className="shade"
          onClick={() => {
            if (!busy) close();
          }}
        >
          <section className="pane" onClick={(e) => e.stopPropagation()}>
            <div className="heading">
              <button aria-label="返回" onClick={close} disabled={!!busy}>
                <ArrowLeft />
              </button>
              <b>{panel}</b>
            </div>
            {panel === "设置" && (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => setAuto(e.target.checked)}
                  />
                  选齐起终点后自动规划
                </label>
                <p className="note">
                  开启后，选点和拖动会请求所选服务，消耗相应配额。仅本次打开有效。
                </p>
                <h4>高德开放平台</h4>
                <p>
                  骑行与搜索　{cfg?.web ? "已配置" : "待配置"}
                  <br />
                  JS 地图　{cfg?.js ? "已配置" : "待配置"}
                </p>
                <button className="primary wide" onClick={() => setup(true)}>
                  <FileUp /> 导入激活文件
                </button>
                <p className="note">
                  选择本人在山行离线工具中生成的 .sx1 文件，再输入配套的 16
                  位激活码。
                </p>
                <button className="outline wide" onClick={() => setup()}>
                  在手机上配置高德 Key
                </button>
                <p className="note">
                  个人密钥由系统密钥库加密保存。请先核对免费额度。高德算路不读取手机高德
                  App 的私有轨迹。外部使用路线需符合平台授权。
                  <a href="https://lbs.amap.com/pages/terms">高德服务协议</a>
                </p>
                <h4>数据、隐私与使用范围</h4>
                <p className="note">
                  仅个人使用。选取的服务会收到搜索词、路线坐标或地图区域。BRouter
                  fastbike 和 Photon 为独立公网服务，依据 © OpenStreetMap
                  contributors（ODbL）。补充海拔会将所选路线的坐标发给
                  Open-Meteo（Copernicus
                  GLO-90）。无实时封路或道路安全保证，请检查禁行、桥隧和路况。退出前请先保存
                  GPX。
                </p>
                <button
                  onClick={async () => {
                    setLicenses(
                      await fetch("/licenses.txt").then((r) => r.text()),
                    );
                    show("开源许可");
                  }}
                >
                  开源许可 · 1.2.0
                </button>
              </>
            )}
            {panel === "开源许可" && <pre>{licenses}</pre>}
            {panel === "路段" && (
              <>
                <p className="warn">
                  桥隧、阶梯和高架等提示仅供核对，无法判断实时通行。
                </p>
                {steps.map((s, i) => (
                  <p key={i} className={concern(s) ? "warn" : "note"}>
                    {i + 1}. {s.road || "未命名道路"} ·{" "}
                    {roadTypes[s.type ?? -1] || "类型未知"}
                    <br />
                    {s.hint}
                  </p>
                ))}
              </>
            )}
            {panel === "海拔" && (
              <>
                {data.has ? (
                  <>
                    <div className="altChart">
                      <Plot
                        data={data}
                        hover={highlight}
                        zoom={zoom}
                        setZoom={setZoom}
                      />
                    </div>
                    <p>
                      海拔 {Math.round(data.min)} – {Math.round(data.max)} m　
                      {data.complete
                        ? "累计下降 " + Math.round(data.down) + " m"
                        : "部分缺测"}
                    </p>
                    <p className="note">
                      拖动区间放大，双击还原。爬坡为软件自定义分级。
                    </p>
                    {data.climbs.map((c, i) => (
                      <button
                        className="place"
                        key={i}
                        onClick={() => setZoom([c.a, c.b])}
                      >
                        #{i + 1}　{categories[c.level]}　{km(c.len)} km　
                        {c.avg.toFixed(1)}%　↑ {Math.round(c.up)} m
                      </button>
                    ))}
                  </>
                ) : (
                  <p>暂无海拔。可在保存页面获取真实地形海拔。</p>
                )}
                <button
                  className="primary wide"
                  onClick={() => show("保存 GPX")}
                >
                  补充高程或保存 GPX
                </button>
              </>
            )}
            {panel === "保存 GPX" && (
              <>
                <p className="explain">
                  {source} · {km(data.length)} km · {data.samples.length} 点 ·
                  WGS-84
                </p>
                <label>
                  路书及文件名
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                  />
                </label>
                {usingAMap && (
                  <>
                    <p className="warn">
                      高德服务协议限制脱离服务下载和保存。普通 Key
                      不自动授予此权利。
                      <a href="https://lbs.amap.com/pages/terms">查看协议</a>
                    </p>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => allow(e.target.checked)}
                      />
                      我已取得本次导出及所选处理所需的相应授权
                    </label>
                  </>
                )}
                <button
                  disabled={!!busy || (usingAMap && !consent)}
                  className="outline wide"
                  onClick={getHeight}
                >
                  <RefreshCw />
                  {data.complete ? "用地形数据重新采样" : "补充真实高程"}
                </button>
                <p className="note">
                  联网获取 Open-Meteo · Copernicus GLO-90。最大 20 m
                  采样间隔，地形分辨率约 90 m。
                  {data.complete
                    ? "当前已含完整海拔。"
                    : "当前有 " + data.missing + " 个点缺海拔。"}
                </p>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={omit}
                    onChange={(e) => skip(e.target.checked)}
                  />
                  导出不带高程的 GPX
                </label>
                <button
                  className="primary wide"
                  disabled={
                    !!busy ||
                    !name.trim() ||
                    (!data.complete && !omit) ||
                    (usingAMap && !consent)
                  }
                  onClick={save}
                >
                  <Download />
                  校验并保存到手机
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {busy && (
        <div className="mobileBusy">
          <div className="panel">
            {busy}{" "}
            {busy !== "正在校验 GPX" && (
              <button
                onClick={() => {
                  task.current?.abort();
                  progress("正在取消");
                }}
              >
                取消
              </button>
            )}
          </div>
        </div>
      )}
      {toast && (
        <button className="mobileToast" onClick={() => note("")}>
          {toast}
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
