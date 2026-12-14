import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { combinations } from "./core/strategies.ts";
import { concern, roadTypes } from "./core/amap.ts";
import {
  picked,
  coord,
  type Leg,
  type Section,
  type Point,
} from "./core/model.ts";
import {
  type Rules,
  type Profile,
  profile,
  km,
  palette,
  categories,
  duration,
} from "./core/profile.ts";
import { colors } from "./MapView.tsx";

export function Alternatives({
  leg,
  choose,
  rules,
  speed,
}: {
  leg: Leg;
  choose: (i: number) => void;
  rules: Rules;
  speed: number;
}) {
  const [order, setOrder] = useState("index");
  const paths = useMemo(
    () =>
      leg.paths.map((p, i) => {
        const d = profile([p.points], rules),
          steps = p.steps ?? [];
        const transitions =
          steps.length && steps.every((s) => s.road)
            ? steps.filter((s, k) => k && s.road !== steps[k - 1].road).length
            : null;
        const risks =
          steps.length && steps.every((s) => s.type != null)
            ? steps.filter(concern).length
            : null;
        return { i, p, d, transitions, risks };
      }),
    [leg, rules],
  );
  const criteria: Record<
    string,
    [string, (v: (typeof paths)[number]) => number | null]
  > = {
    index: ["高德返回顺序", (v) => v.i],
    length: ["本地 · 几何距离短", (v) => v.d.length],
    time: ["本地 · 接口耗时短", (v) => v.p.duration ?? null],
    up: ["本地 · 爬升少", (v) => (v.d.complete ? v.d.up : null)],
    turns: ["本地 · 换路少", (v) => v.transitions],
    risk: ["本地 · 提示路段少", (v) => v.risks],
  };
  const available = (k: string) =>
    paths.every((v) => criteria[k][1](v) != null);
  const key = available(order) ? order : "index",
    score = criteria[key][1];
  const sorted = paths.toSorted((a, b) => score(a)! - score(b)!);
  return (
    <>
      <select
        aria-label="候选排序"
        value={key}
        onChange={(e) => setOrder(e.target.value)}
      >
        {Object.entries(criteria).map(([id, [label]]) => (
          <option key={id} value={id} disabled={!available(id)}>
            {label}
            {available(id) ? "" : "（数据不足）"}
          </option>
        ))}
      </select>
      <div className="candidates">
        {sorted.map(({ i, p, d, transitions, risks }) => {
          const longest = d.climbs.reduce((a, c) => Math.max(a, c.len), 0);
          const high = d.climbs.reduce((a, c) => Math.max(a, c.level), -1);
          return (
            <button
              key={i}
              onClick={() => choose(i)}
              className={leg.pick === i ? "candidate chosen" : "candidate"}
            >
              <div>
                <i style={{ background: colors[i % 3] }} />
                方案 {i + 1}　<b>{km(d.length)} km</b>
              </div>
              {d.complete && <Spark data={d} a={0} b={d.samples.length - 1} />}
              <small>
                高德　{p.distance == null ? "—" : km(p.distance) + " km"} ·{" "}
                {p.duration == null ? "耗时未知" : duration(p.duration)}
              </small>
              <small>巡航估时　{duration((d.length * 3.6) / speed)}</small>
              <small>
                {d.complete
                  ? "↑ " +
                    Math.round(d.up) +
                    " m　↓ " +
                    Math.round(d.down) +
                    " m　" +
                    d.climbs.length +
                    " 坡"
                  : "高程未知"}
              </small>
              {!!longest && (
                <small>
                  最长 {km(longest)} km · 最高 {categories[high]}
                </small>
              )}
              <small>
                换路 {transitions ?? "未知"} · 风险提示 {risks ?? "未知"}
              </small>
            </button>
          );
        })}
      </div>
      <p className="note">
        只比较本段实际返回的候选。距离按几何计算，少换路和少提示仅作参考，均不代表官方最快或适骑性认证。
      </p>
    </>
  );
}
function Spark({ data, a, b }: { data: Profile; a: number; b: number }) {
  const s = data.samples,
    step = Math.max(1, Math.floor((b - a) / 110));
  let min = Infinity,
    max = -Infinity;
  for (let i = a; i <= b; i++) {
    min = Math.min(min, s[i].height!);
    max = Math.max(max, s[i].height!);
  }
  const pts = [];
  for (let i = a; i <= b; i += step)
    pts.push(
      (200 * (s[i].x - s[a].x)) / (s[b].x - s[a].x || 1) +
        "," +
        (34 - (31 * (s[i].height! - min)) / (max - min || 1)),
    );
  return (
    <svg className="spark" viewBox="0 0 200 36" preserveAspectRatio="none">
      <polygon
        points={"0,36 " + pts.join(" ") + " 200,36"}
        fill="currentColor"
        opacity=".13"
      />
      <polyline
        fill="none"
        strokeWidth="1.8"
        stroke="currentColor"
        points={pts.join(" ")}
      />
    </svg>
  );
}
export function ClimbPanel({
  d,
  select,
}: {
  d: Profile;
  select: (a: number, b: number, ps: Point[]) => void;
}) {
  const s = d.samples;
  return (
    <>
      <div className="subhead">
        全程地形 <small>本地分析</small>
      </div>
      <div className="facts">
        {[
          ["起点", s[0]?.p.ele],
          ["终点", s.at(-1)?.p.ele],
          ["最低", d.complete ? d.min : null],
          ["最高", d.complete ? d.max : null],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v == null ? "—" : Math.round(+v) + " m"}</b>
          </div>
        ))}
      </div>
      <p className="note">约 50 米窗口坡度 · 按覆盖里程统计</p>
      <div className="bars">
        {d.bins.map((m, i) => (
          <i key={i} style={{ background: palette[i], flex: m }} />
        ))}
      </div>
      {d.bins.map((m, i) => (
        <div className="bin" key={i}>
          <i style={{ background: palette[i] }} />
          {["低于 −3%", "−3 至 3%", "3 至 6%", "6 至 9%", "9% 以上"][i]}
          <span className="grow" />
          {km(m)} km
        </div>
      ))}
      <div className="subhead">识别爬坡 · {d.climbs.length}</div>
      {!d.complete && (
        <p className="note">海拔数据不完整，仅显示有高程的区间。</p>
      )}
      {!d.climbs.length && (
        <p className="note">未发现符合设置中阈值的连续爬坡。</p>
      )}
      {d.climbs.map((c, i) => (
        <button
          key={i}
          className="climb"
          onClick={() =>
            select(
              c.a,
              c.b,
              s.slice(c.a, c.b + 1).map((v) => v.p),
            )
          }
        >
          <div>
            <b style={{ color: palette[c.level] }}>
              #{i + 1}　{categories[c.level]}
            </b>
            　{km(s[c.a].x)} – {km(s[c.b].x)} km <ChevronRight />
          </div>
          <Spark data={d} a={c.a} b={c.b} />
          <span>
            {km(c.len)} km　平均 {c.avg.toFixed(1)}%　最大 {c.max.toFixed(1)}%
          </span>
          <span>
            净升 {Math.round(c.gain)} m　累计 {Math.round(c.up)} m
          </span>
          <small>
            起　{coord(s[c.a].p)}
            <br />
            止　{coord(s[c.b].p)}
          </small>
        </button>
      ))}
      <p className="note">自定分级，非赛事标准。点击爬坡可放大地图和剖面。</p>
    </>
  );
}
export function Overview({
  s,
  rules,
  speed,
  apply,
}: {
  s: Section;
  rules: Rules;
  speed: number;
  apply: (s: Section) => void;
}) {
  const rows = useMemo(() => combinations(s, rules), [s, rules]);
  return (
    <>
      <h4>整段路书 · 本地组合</h4>
      <p className="note">
        按当前轨迹段内各路段的候选分别优选再拼接，相同组合已归并。仅比较有数据的指标，不保证全局最优。
      </p>
      {rows.map(({ labels, s, d, seconds, issues }, i) => (
        <button
          key={i}
          className={"candidate " + (!i ? "chosen" : "")}
          onClick={() => apply(s)}
        >
          <strong>{labels.join(" / ")}</strong>
          <span>
            {km(d.length)} km　
            {d.complete
              ? "↑ " + Math.round(d.up) + " m　↓ " + Math.round(d.down) + " m"
              : "高程未知"}
          </span>
          {d.complete && <Spark data={d} a={0} b={d.samples.length - 1} />}
          <small>
            接口合计 {seconds == null ? "未知" : duration(seconds)} · 巡航估时{" "}
            {duration((d.length * 3.6) / speed)}
          </small>
          {d.complete && (
            <small>
              {d.climbs.length} 坡 · 最长{" "}
              {km(d.climbs.reduce((m, c) => Math.max(m, c.len), 0))} km
            </small>
          )}
          <small>各段方案 {s.legs.map((l) => l.pick + 1).join(" / ")}</small>
          {issues.map((w, k) => (
            <small key={k}>{w}</small>
          ))}
        </button>
      ))}
    </>
  );
}
export function RoadPanel({ s }: { s: Section }) {
  const steps = s.legs.flatMap((l) => picked(l).steps ?? []),
    warnings = steps.filter(concern);
  return (
    <>
      <div className="subhead">当前轨迹段 · 道路提示</div>
      <p className="note">
        道路名称与指令来自高德。类型或文字命中仅供核对，桥隧和高架处地形可能偏离路面。
      </p>
      {warnings.map((r, i) => (
        <div className="warn" key={i}>
          <AlertTriangle />
          {r.road} {r.hint} {roadTypes[r.type ?? -1]}
        </div>
      ))}
      {steps.length ? (
        <ol>
          {steps.map((r, i) => (
            <li key={i}>
              <strong>{r.road || "未命名道路"}</strong> ·{" "}
              {roadTypes[r.type ?? -1] ?? "类型未知"}
              <br />
              {r.hint}
            </li>
          ))}
        </ol>
      ) : (
        <p>暂无道路指令</p>
      )}
      <p className="note">
        红绿灯数量、非铺装占比、绿荫、照明、历史热度、实时施工、封闭与通行权限均未知。请核实现场标志。
      </p>
    </>
  );
}
