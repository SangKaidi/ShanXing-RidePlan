import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  Bike,
  Bookmark,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CornerDownLeft,
  Download,
  FilePlus2,
  FolderOpen,
  GitMerge,
  GripVertical,
  LoaderCircle,
  MapPin,
  MapPinned,
  Mountain,
  PanelLeft,
  PenLine,
  Plus,
  Redo2,
  RefreshCcw,
  Repeat,
  RotateCcw,
  Route,
  Save,
  Scissors,
  Settings2,
  Signpost,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { useEditor } from "./useEditor.ts";
import { coord, empty, picked, section, uid } from "./core/model.ts";
import { merge, reverse, split } from "./core/planner.ts";
import { parseGPX } from "./core/gpx.ts";
import MapView from "./MapView.tsx";
import ProfileView from "./ProfileView.tsx";
import { RoadPanel, Alternatives, ClimbPanel, Overview } from "./analysis.tsx";
import { Settings, Finder, ExportForm } from "./controls.tsx";
import type { Config } from "./api.ts";
import "./style.css";

function App({ config }: { config: Config }) {
  const e = useEditor(config);
  const {
    book,
    s,
    idx,
    prefs,
    busy,
    auto,
    data,
    has,
    dialog,
    open,
    note,
    activeLeg,
  } = e;
  const [left, show] = useState(true),
    [width, wide] = useState(334),
    [right, panel] = useState(""),
    [rw, rightWidth] = useState(330),
    [height, tall] = useState(224);
  const [drag, setDrag] = useState(-1),
    [tools, extend] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const n = s.nodes.length,
    leg = s.legs[activeLeg];
  const replan = () => {
    if (e.confirmChange(s.nodes, s, activeLeg))
      e.edit(s.nodes, { ride: true, redo: activeLeg });
  };
  function resize(event: React.PointerEvent, kind: string) {
    event.preventDefault();
    const update = (p: PointerEvent) => {
      if (kind === "bottom")
        tall(
          Math.max(
            175,
            Math.min(
              window.innerHeight - 260,
              height + event.clientY - p.clientY,
            ),
          ),
        );
      else if (kind === "left")
        wide(Math.max(292, Math.min(500, width + p.clientX - event.clientX)));
      else
        rightWidth(
          Math.max(290, Math.min(540, rw + event.clientX - p.clientX)),
        );
    };
    const end = () => {
      window.removeEventListener("pointermove", update);
      window.removeEventListener("pointerup", end);
    };
    window.addEventListener("pointermove", update);
    window.addEventListener("pointerup", end);
  }
  function reorder(i: number, j: number) {
    if (i < 0 || j < 0 || i === j || j >= n) return;
    e.changeNodes(s.nodes.toSpliced(i, 1).toSpliced(j, 0, s.nodes[i]));
  }
  function divide(i: number) {
    try {
      e.commit({
        ...book,
        sections: book.sections.toSpliced(idx, 1, ...split(s, i)),
      });
      note("已拆成两个轨迹段，GPX 将保留分段");
    } catch (err) {
      note((err as Error).message);
    }
  }
  function join() {
    try {
      e.commit({
        ...book,
        sections: book.sections.toSpliced(
          idx,
          2,
          merge(s, book.sections[idx + 1]),
        ),
      });
    } catch (err) {
      note((err as Error).message);
    }
  }
  function rename() {
    const v = prompt("路书名称", book.name);
    if (v?.trim()) e.commit({ ...book, name: v.trim().slice(0, 120) });
  }
  useEffect(() => {
    const keys = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busy) {
        open("");
        e.reset();
      }
      if (
        (ev.target as HTMLElement)?.matches("input,select,textarea") ||
        busy ||
        dialog ||
        !(ev.ctrlKey || ev.metaKey)
      )
        return;
      const k = ev.key.toLowerCase();
      if (["z", "y", "s"].includes(k)) ev.preventDefault();
      if (k === "z" && !ev.shiftKey) e.undo();
      if (k === "y" || (k === "z" && ev.shiftKey)) e.redo();
      if (k === "s" && has) e.save();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const panelToggle = (tab: string) => panel(tab === right ? "" : tab);
  const reverseNotice =
    "只反转几何，实际逆向通行能力未知，请核对单行和禁行路段";
  return (
    <div className={"app" + (prefs.dark ? " dark" : "")}>
      <header>
        <div className="brand">
          <img src="/mark.svg" />
          <b>山行</b>
          <span>公路车路书</span>
        </div>
        <div className="actions">
          <button
            disabled={busy}
            onClick={() => e.load(empty())}
            title="新建路书"
          >
            <FilePlus2 />
            <span>新建</span>
          </button>
          <button
            disabled={busy}
            onClick={() => file.current?.click()}
            title="导入 GPX"
          >
            <Upload />
            <span>导入</span>
          </button>
          <input
            type="file"
            hidden
            accept=".gpx,application/gpx+xml"
            ref={file}
            onChange={async (ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = "";
              if (!f) return;
              try {
                if (f.size > 50 * 1024 * 1024)
                  throw Error("文件超过 50 MB，请先拆分");
                const next = parseGPX(
                  await f.text(),
                  f.name.replace(/\.gpx$/i, ""),
                );
                e.load(next);
                note(
                  "已导入 " + next.sections.length + " 个轨迹段，保留原轨迹",
                );
              } catch (err) {
                note((err as Error).message);
              }
            }}
          />
          <button
            disabled={!has || busy}
            onClick={e.save}
            title="保存到本机 (Ctrl+S)"
          >
            <Save />
            <span>保存</span>
          </button>
          <button disabled={busy} onClick={e.history} title="我的路书">
            <FolderOpen />
            <span>我的路书</span>
          </button>
          <em />
          <button
            disabled={busy || !e.canUndo}
            onClick={e.undo}
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 />
          </button>
          <button
            disabled={busy || !e.canRedo}
            onClick={e.redo}
            title="重做 (Ctrl+Y)"
          >
            <Redo2 />
          </button>
        </div>
        <div className="grow" />
        <button
          title="使用帮助"
          onClick={() => open("使用帮助")}
          disabled={busy}
        >
          <CircleHelp />
        </button>
        <button title="设置" onClick={() => open("设置")} disabled={busy}>
          <Settings2 />
        </button>
        <button
          className="primary"
          disabled={busy || !has}
          onClick={() => open(e.restrictedNow ? "授权说明" : "导出 GPX")}
        >
          <Download />
          导出 GPX
        </button>
      </header>
      <main>
        {left && (
          <aside className="left" style={{ width }}>
            <div className="scroll">
              <div className="row">
                <button
                  className="title"
                  onClick={rename}
                  disabled={busy}
                  title="修改路书名称"
                >
                  {book.name}
                  <PenLine />
                </button>
                <button onClick={() => show(false)} title="折叠侧栏">
                  <PanelLeft />
                </button>
              </div>
              <Finder web={config.web} add={e.add} busy={busy} />
              {e.pending && (
                <div className="warn">
                  正在为第 {e.pending.index}{" "}
                  段分段。下一个点将用作途经点，终点已暂存。
                  <button disabled={busy} onClick={e.reset}>
                    取消分段
                  </button>
                </div>
              )}
              <div className="segmented">
                <button
                  className={auto ? "selected" : ""}
                  disabled={busy}
                  onClick={() => (config.web ? e.mode(true) : open("设置"))}
                >
                  <Bike />
                  高德骑行
                </button>
                <button
                  className={!auto ? "selected" : ""}
                  disabled={busy}
                  onClick={() => {
                    e.reset();
                    e.mode(false);
                  }}
                >
                  <PenLine />
                  手绘直线
                </button>
              </div>
              <div className="subhead">
                路线控制点 <small>{n} 个点</small>
                <div className="grow" />
                <button
                  title="反转路线"
                  disabled={busy || n < 2}
                  onClick={() => {
                    e.apply(reverse(s));
                    note(reverseNotice);
                  }}
                >
                  <ArrowDownUp />
                </button>
              </div>
              {book.sections.length > 1 && (
                <div className="row">
                  <select
                    value={idx}
                    aria-label="轨迹段"
                    disabled={busy}
                    onChange={(ev) => e.select(+ev.target.value)}
                  >
                    {book.sections.map((p, k) => (
                      <option value={k} key={p.id}>
                        第 {k + 1} 段　{p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    title="删除轨迹段"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("删除当前轨迹段？"))
                        e.commit(
                          {
                            ...book,
                            sections: book.sections.toSpliced(idx, 1),
                          },
                          Math.max(0, idx - 1),
                        );
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
              <div className="anchors">
                {s.nodes.map((a, i) => (
                  <div
                    key={a.id}
                    className="node"
                    draggable={!busy}
                    onDragStart={() => setDrag(i)}
                    onDragEnd={() => setDrag(-1)}
                    onDragOver={(ev) => ev.preventDefault()}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      reorder(drag, i);
                    }}
                  >
                    <b
                      className={
                        i === 0 ? "origin" : i === n - 1 ? "finish" : "via"
                      }
                    >
                      {i === 0 ? "起" : i === n - 1 ? "终" : i}
                    </b>
                    <button
                      className="nodeLabel"
                      title={coord(a.p)}
                      onClick={() => e.center([a.p])}
                    >
                      {a.label || coord(a.p)}
                    </button>
                    <div className="nodeactions">
                      <button
                        title="上移"
                        disabled={!i || busy}
                        onClick={() => reorder(i, i - 1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        title="下移"
                        disabled={i === n - 1 || busy}
                        onClick={() => reorder(i, i + 1)}
                      >
                        <ArrowDown />
                      </button>
                      {!!i && i < n - 1 && (
                        <button
                          title="在此拆分"
                          disabled={busy}
                          onClick={() => divide(i)}
                        >
                          <Scissors />
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => e.changeNodes(s.nodes.toSpliced(i, 1))}
                        title="删除控制点"
                      >
                        <X />
                      </button>
                    </div>
                    <GripVertical className="grip" />
                  </div>
                ))}
                {n < 2 &&
                  Array.from({ length: 2 - n }, (_, i) => (
                    <div className="node empty" key={i}>
                      <b className={n + i ? "finish" : "origin"}>
                        {n + i ? "终" : "起"}
                      </b>
                      <span>{n + i ? "选择终点" : "点击地图或搜索起点"}</span>
                    </div>
                  ))}
              </div>
              {n >= 2 && (
                <>
                  <div className="row gap">
                    <button
                      className="outline grow"
                      disabled={busy}
                      onClick={() =>
                        e.target(e.insertAt != null ? undefined : activeLeg + 1)
                      }
                    >
                      <Plus />
                      {e.insertAt != null ? "取消插点" : "插入途经点"}
                    </button>
                    <button className="outline" onClick={() => extend(!tools)}>
                      编辑工具
                      <ChevronDown />
                    </button>
                  </div>
                  {e.insertAt != null && (
                    <p className="tip">
                      下一点将插在第 {e.insertAt} 个控制点后。按 Esc 取消。
                    </p>
                  )}
                  {tools && (
                    <div className="toolgrid">
                      <button
                        disabled={busy}
                        onClick={() => {
                          e.apply(merge(s, reverse(s)));
                          note(reverseNotice);
                        }}
                      >
                        <RotateCcw />
                        原路返回
                      </button>
                      <button
                        disabled={busy || !config.web}
                        onClick={() =>
                          e.edit(
                            [
                              ...s.nodes,
                              ...s.nodes
                                .slice(0, -1)
                                .toReversed()
                                .map((a) => ({ ...a, id: uid() })),
                            ],
                            { ride: true },
                          )
                        }
                      >
                        <Repeat />
                        重算返程
                      </button>
                      <button
                        disabled={busy || n < 3}
                        onClick={() =>
                          e.edit([...s.nodes, { ...s.nodes[0], id: uid() }])
                        }
                      >
                        <CornerDownLeft />
                        闭合环线
                      </button>
                      <button
                        disabled={busy || n < 3}
                        onClick={() => divide(Math.min(n - 2, activeLeg + 1))}
                      >
                        <Scissors />
                        拆分路线
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          e.commit(
                            {
                              ...book,
                              sections: [...book.sections, section()],
                            },
                            book.sections.length,
                          )
                        }
                      >
                        <Plus />
                        新轨迹段
                      </button>
                      <button
                        disabled={busy || idx === book.sections.length - 1}
                        onClick={join}
                      >
                        <GitMerge />
                        合并下段
                      </button>
                      {idx < book.sections.length - 1 &&
                        !!book.sections[idx + 1].nodes.length && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              e.edit([
                                ...s.nodes,
                                {
                                  ...book.sections[idx + 1].nodes[0],
                                  id: uid(),
                                },
                              ])
                            }
                          >
                            延至下段起点
                          </button>
                        )}
                    </div>
                  )}
                </>
              )}
              <p className="note">
                {auto
                  ? "新增或移动点时沿路算路。"
                  : "手绘按直线连接，不校验通行性。"}
                {n >= 2
                  ? "点线插入控制点，拖线修改当前路段。"
                  : "点击地图依次添加控制点。"}
              </p>
              <hr />
              <div className="subhead">
                路线方案 <small>{leg ? leg.paths.length + " 条" : " "}</small>
              </div>
              {leg ? (
                <>
                  <div className="row gap">
                    <select
                      aria-label="选择路段"
                      value={activeLeg}
                      onChange={(ev) => e.setLeg(+ev.target.value)}
                    >
                      {s.legs.map((l, i) => (
                        <option key={i} value={i}>
                          路段 {i + 1}　·　
                          {
                            {
                              manual: "手绘",
                              file: "GPX 原轨迹",
                              amap: "高德骑行",
                              reverse: "反向几何",
                            }[picked(l).mode]
                          }
                        </option>
                      ))}
                    </select>
                    <button
                      title="仅用高德重算此段"
                      disabled={busy || !config.web}
                      onClick={replan}
                    >
                      <RefreshCcw />
                      重算
                    </button>
                  </div>
                  {picked(leg).mode === "amap" ? (
                    <Alternatives
                      leg={leg}
                      choose={(j) => e.choose(activeLeg, j)}
                      rules={prefs.rules}
                      speed={prefs.speed}
                    />
                  ) : (
                    <p className="note">当前路段保留几何，无高德候选。</p>
                  )}
                </>
              ) : (
                <div className="emptyplan">
                  <Route />
                  <span>设置起终点后查看方案</span>
                </div>
              )}
              {e.issues.map((v, i) => (
                <div className="warn" key={i}>
                  {v}
                </div>
              ))}
              {e.credits.length > 0 && (
                <p className="note">高程来自 {e.credits.join("、")}</p>
              )}
            </div>
            <button
              className={"service " + (config.web && config.js ? "ready" : "")}
              onClick={() => open("设置")}
              disabled={busy}
            >
              <div className="serviceicon">
                <MapPinned />
              </div>
              <span>
                <b>
                  {config.web && config.js ? "已配置高德服务" : "配置高德服务"}
                </b>
                <small>
                  {config.web
                    ? "检查配额、授权与高程设置"
                    : "启用地点搜索和骑行算路"}
                </small>
              </span>
              <ChevronRight />
            </button>
            <div
              className="resize"
              onPointerDown={(ev) => resize(ev, "left")}
            />
          </aside>
        )}
        <div className="workspace">
          <div className="view">
            <MapView
              book={book}
              idx={idx}
              js={config.js}
              fit={e.fit}
              focus={e.focus}
              hover={e.hover}
              profile={data}
              busy={busy}
              add={(p) => e.add(p, undefined, false, true)}
              move={e.move}
              insert={e.insert}
              choose={e.choose}
              select={e.select}
              error={note}
              showClimbs={right === "爬坡"}
            />
            <div className="mapbar panel">
              {!left && (
                <button title="展开侧栏" onClick={() => show(true)}>
                  <PanelLeft />
                </button>
              )}
              <span>
                <i />
                {auto ? "沿道路算路" : "手绘模式"}
              </span>
              <em />
              <button
                className={right === "爬坡" ? "selected" : ""}
                onClick={() => panelToggle("爬坡")}
              >
                <Mountain />
                爬坡 {data.climbs.length}
              </button>
              <button
                className={right === "道路" ? "selected" : ""}
                onClick={() => panelToggle("道路")}
              >
                <Signpost />
                道路
              </button>
              <button
                className={right === "对比" ? "selected" : ""}
                onClick={() => panelToggle("对比")}
              >
                <ChartNoAxesColumn />
                对比
              </button>
            </div>
            {!n && !busy && (
              <div className="maphint panel">
                <MapPin />
                点击地图设置起点 <em />{" "}
                <button onClick={() => file.current?.click()}>导入 GPX</button>
              </div>
            )}
          </div>
          <ProfileView
            data={data}
            speed={prefs.speed}
            hover={e.sync}
            zoom={e.zoom}
            setZoom={e.setZoom}
            height={height}
            resize={(ev) => resize(ev, "bottom")}
            toggle={() => tall(height > 80 ? 72 : 224)}
            busy={busy}
            refresh={() => open(e.restrictedNow ? "授权说明" : "补充高程")}
          />
        </div>
        {right && (
          <aside className="right" style={{ width: rw }}>
            <div
              className="resize"
              onPointerDown={(ev) => resize(ev, "right")}
            />
            <div className="scroll">
              <div className="row">
                <h3>{right === "对比" ? "路段方案对比" : right + "分析"}</h3>
                <button onClick={() => panel("")} title="关闭面板">
                  <X />
                </button>
              </div>
              {right === "对比" &&
                s.legs.length > 1 &&
                s.legs.some((l) => l.paths.length > 1) && (
                  <Overview
                    s={s}
                    rules={prefs.rules}
                    speed={prefs.speed}
                    apply={(v) => {
                      if (!busy) e.apply(v);
                    }}
                  />
                )}
              {right === "爬坡" ? (
                <ClimbPanel
                  d={data}
                  select={(a, b, p) => {
                    e.setZoom([a, b]);
                    e.center(p);
                    if (height < 100) tall(224);
                  }}
                />
              ) : right === "道路" ? (
                <RoadPanel s={s} />
              ) : leg && picked(leg).mode === "amap" ? (
                <>
                  <h4>第 {activeLeg + 1} 路段</h4>
                  <Alternatives
                    leg={leg}
                    choose={(j) => e.choose(activeLeg, j)}
                    rules={prefs.rules}
                    speed={prefs.speed}
                  />
                </>
              ) : (
                <p className="note">
                  选择有高德骑行数据的路段，比较实际返回的候选。
                </p>
              )}
            </div>
          </aside>
        )}
      </main>
      {dialog && (
        <div
          className="backdrop"
          onMouseDown={(ev) => {
            if (!busy && ev.target === ev.currentTarget) open("");
          }}
        >
          <div className="dialog panel" role="dialog" aria-label={dialog}>
            <div className="row">
              <h2>{dialog}</h2>
              <button disabled={busy} title="关闭" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {dialog === "设置" && (
              <Settings
                config={config}
                c={prefs}
                set={e.prefsChange}
                notice={note}
              />
            )}
            {dialog === "使用帮助" && (
              <>
                <h4>开始第一条路书</h4>
                <p>
                  配置高德后搜索地点或点击地图，依次设置起点、终点和更多途经点。搜索框也支持直接输入“经度,纬度”。无
                  Key 时支持手绘和 GPX 编辑。
                </p>
                <h4>编辑局部路径</h4>
                <p>
                  点击线段增加控制点。用两个控制点圈住需修改的部分，再拖动中间的路线，或在左栏选择对应路段进行重算。拖动列表更改顺序。拆分前先在线上插点。长途请沿实际道路添加途经点。
                </p>
                <h4>导出前</h4>
                <p>
                  统计和导出涵盖全部轨迹段。估时按 {prefs.speed} km/h
                  匀速计算，不含停留。地形不代表桥面和隧道海拔，沿线施工、禁行与实时状态需自行核实。浏览器本地记录需主动保存。
                </p>
              </>
            )}
            {dialog === "我的路书" && (
              <>
                {!e.library.length && (
                  <p>尚无保存的路书。使用顶部“保存”保存在当前浏览器。</p>
                )}
                {e.library.map((v) => (
                  <div key={v.when} className="row">
                    <button onClick={() => e.restore(v.when)}>
                      <Bookmark />
                      {v.name}
                      <small>{new Date(v.when).toLocaleString()}</small>
                    </button>
                    <button title="删除记录" onClick={() => e.remove(v.when)}>
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </>
            )}
            {dialog === "授权说明" && (
              <>
                <p>
                  这份路书使用了高德服务结果。当前仅限在线查看，需要取得相应授权才能保存、发送至外部高程服务或下载。配置步骤见
                  docs/keys.md。
                </p>
                <a href="https://lbs.amap.com/pages/terms" target="_blank">
                  查阅高德服务协议 ↗
                </a>
              </>
            )}
            {dialog === "补充高程" && (
              <>
                <p>
                  将全部路段和候选按 {prefs.spacing}{" "}
                  米间距加密，保留原始几何点。坐标将发至{" "}
                  {prefs.source === "meteo" ? "Open-Meteo" : "OpenTopoData"}
                  。缓存命中时使用已有结果。
                </p>
                <button
                  className="primary wide"
                  onClick={() => e.supplement(false)}
                >
                  保留已有高程，仅补缺失
                </button>
                <button
                  className="outline wide"
                  onClick={() => e.supplement(true)}
                >
                  使用所选数据源替换高程
                </button>
              </>
            )}
            {dialog === "导出 GPX" && (
              <ExportForm
                name={book.name}
                missing={data.missing}
                count={data.samples.length}
                save={e.download}
                busy={busy}
              />
            )}
          </div>
        </div>
      )}
      {e.toast && (
        <div className="toast">
          <span>{e.toast.text}</span>
          {e.toast.retry && <button onClick={e.toast.retry}>重试</button>}
          <button title="关闭提示" onClick={e.dismiss}>
            <X />
          </button>
        </div>
      )}
      {e.work && (
        <div className="progress panel">
          <LoaderCircle className="spin" />
          {e.work.label}
          {e.work.total > 0 && (
            <>
              <progress value={e.work.done} max={e.work.total} />
              {e.work.done}/{e.work.total}
            </>
          )}
          <button onClick={e.cancel}>取消</button>
        </div>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
fetch("/api/config")
  .then((r) => r.json())
  .then((v) => root.render(<App config={v} />))
  .catch(() => root.render(<p>连接本机服务失败，请检查启动窗口后刷新。</p>));
