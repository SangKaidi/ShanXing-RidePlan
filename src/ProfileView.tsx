import { useEffect, useRef, useState } from "react";
import {
  ChartNoAxesCombined,
  ChevronDown,
  ChevronUp,
  MountainSnow,
  RefreshCcw,
  Route,
  Timer,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { km, duration, type Profile } from "./core/profile.ts";
import type { Point } from "./core/model.ts";
type Props = {
  data: Profile;
  speed: number;
  hover: (p?: Point) => void;
  height: number;
  resize: (e: React.PointerEvent) => void;
  toggle: () => void;
  zoom?: [number, number];
  setZoom: (v?: [number, number]) => void;
  refresh: () => void;
  busy: boolean;
};
export function Plot({
  data,
  hover,
  zoom,
  setZoom,
}: Pick<Props, "data" | "hover" | "zoom" | "setZoom">) {
  const ref = useRef<HTMLCanvasElement>(null),
    [index, setIndex] = useState<number>(),
    start = useRef<number | undefined>(undefined);
  const [a, b] = zoom ?? [0, data.samples.length - 1],
    ps = data.samples;
  const from = ps[a]?.x ?? 0,
    span = (ps[b]?.x ?? 0) - from || 1;
  const cursor = ps[index ?? -1];
  const pos = cursor ? (100 * (cursor.x - from)) / span : 0;
  useEffect(() => {
    const canvas = ref.current!;
    function paint() {
      const g = canvas.getContext("2d")!,
        w = canvas.clientWidth,
        h = canvas.clientHeight,
        scale = devicePixelRatio || 1;
      canvas.width = w * scale;
      canvas.height = h * scale;
      g.scale(scale, scale);
      const ink = getComputedStyle(canvas).getPropertyValue("--muted");
      let min = Infinity,
        max = -Infinity;
      for (let i = a; i <= b; i++) {
        const v = ps[i]?.height;
        if (v != null) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      if (!isFinite(min) || w < 80 || h < 45) return;
      min = Math.floor(min - 2);
      max = Math.ceil(max + 2);
      const W = w - 58,
        H = h - 32;
      g.font = "11px system-ui";
      g.fillStyle = ink;
      g.strokeStyle = ink;
      g.lineWidth = 1;
      for (let j = 0; j <= 3; j++) {
        const y = 9 + (j * H) / 3;
        g.textAlign = "right";
        g.fillText(Math.round(max - ((max - min) * j) / 3) + "", 38, y + 4);
        g.globalAlpha = 0.17;
        g.beginPath();
        g.moveTo(46, y);
        g.lineTo(w - 12, y);
        g.stroke();
        g.globalAlpha = 1;
      }
      const ticks = Math.max(2, Math.floor(W / 110));
      for (let j = 0; j <= ticks; j++) {
        g.textAlign = j === 0 ? "left" : j === ticks ? "right" : "center";
        g.fillText(
          ((from + (span * j) / ticks) / 1000).toFixed(span < 5000 ? 2 : 1) +
            (j === ticks ? " km" : ""),
          46 + (W * j) / ticks,
          h - 3,
        );
      }
      const fill = g.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, "#15966c88");
      fill.addColorStop(1, "#15966c10");
      g.fillStyle = fill;
      g.lineWidth = 2;
      g.strokeStyle = "#109369";
      let first = -1,
        last = -1;
      function close() {
        if (first < 0) return;
        g.stroke();
        g.lineTo(last, H + 9);
        g.lineTo(first, H + 9);
        g.closePath();
        g.fill();
        first = -1;
      }
      for (let j = a; j <= b; j++) {
        const s = ps[j];
        if (!s || s.start || s.height == null) close();
        if (!s || s.height == null) continue;
        const x = (last = 46 + (W * (s.x - from)) / span),
          y = 9 + (H * (max - s.height)) / (max - min);
        if (first < 0) {
          first = x;
          g.beginPath();
          g.moveTo(x, y);
        } else g.lineTo(x, y);
      }
      close();
    }
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    paint();
    return () => observer.disconnect();
  }, [data, a, b]);
  const nearest = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect(),
      x = from + (span * (e.clientX - r.left - 46)) / (r.width - 58);
    let l = a,
      h = b;
    while (l < h) {
      const mid = (l + h) >> 1;
      if (ps[mid].x < x) l = mid + 1;
      else h = mid;
    }
    return l > a && x - ps[l - 1].x < ps[l].x - x ? l - 1 : l;
  };
  return (
    <div className="plot">
      <canvas
        ref={ref}
        onPointerLeave={() => {
          hover();
          setIndex(undefined);
        }}
        onPointerMove={(e) => {
          const i = nearest(e);
          setIndex(i);
          hover(ps[i]?.p);
        }}
        onPointerDown={(e) => {
          start.current = nearest(e);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          const i = nearest(e),
            k = start.current;
          if (k != null && Math.abs(k - i) > 1)
            setZoom([Math.min(i, k), Math.max(i, k)]);
          start.current = undefined;
        }}
        onDoubleClick={() => setZoom()}
      />
      {cursor && pos >= 0 && pos <= 100 && (
        <div
          className="cross"
          style={{ left: "calc(46px + (100% - 58px) * " + pos / 100 + ")" }}
        >
          <span style={pos > 60 ? { right: 6 } : { left: 6 }}>
            {km(cursor.x)} km　{cursor.height?.toFixed(1) ?? "—"} m　
            {cursor.grade?.toFixed(1) ?? "—"}%
          </span>
        </div>
      )}
    </div>
  );
}
export default function ProfileView({
  data: d,
  speed,
  height,
  resize,
  toggle,
  refresh,
  busy,
  ...props
}: Props) {
  const stats = [
    [Route, "总距离", km(d.length), "km"],
    [TrendingUp, "累计爬升", d.complete ? Math.round(d.up) : "—", "m"],
    [TrendingDown, "累计下降", d.complete ? Math.round(d.down) : "—", "m"],
    [MountainSnow, "最高海拔", d.complete ? Math.round(d.max) : "—", "m"],
    [Timer, "骑行估时", duration((d.length * 3.6) / speed), ""],
  ] as const;
  return (
    <section className="elevation" style={{ height }}>
      <div className="resize horizontal" onPointerDown={resize} />
      <div className="stats">
        {stats.map(([Icon, k, v, u]) => (
          <div className="metric" key={k}>
            <span>
              <Icon />
              {k}
            </span>
            <b>{v}</b> <small>{u}</small>
          </div>
        ))}
        <button onClick={toggle} title="收放海拔面板">
          {height > 80 ? <ChevronDown /> : <ChevronUp />}
        </button>
      </div>
      {height > 80 && (
        <>
          <div className="plothead">
            <strong>海拔剖面</strong>
            <small>米</small>
            <small>{d.has ? "拖选区间放大，双击复原" : " "}</small>
            {props.zoom && (
              <button onClick={() => props.setZoom()}>显示全程</button>
            )}
            <div className="grow" />
            {d.missing > 0 && <small>缺 {d.missing} 点</small>}
            {d.samples.length > 0 && (
              <button disabled={busy} onClick={refresh}>
                <RefreshCcw />
                补充高程
              </button>
            )}
          </div>
          {d.has ? (
            <Plot data={d} {...props} />
          ) : (
            <div className="blankplot">
              <ChartNoAxesCombined />
              {d.samples.length
                ? "补充高程后即可查看坡度和爬升"
                : "添加路线后，在这里查看海拔变化"}
            </div>
          )}
        </>
      )}
    </section>
  );
}
