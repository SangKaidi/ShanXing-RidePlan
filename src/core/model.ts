import g from "gcoord";
export type Point = {
  lon: number;
  lat: number;
  ele?: number;
  time?: string;
  name?: string;
  added?: boolean;
};
export type Anchor = { id: string; p: Point; label?: string; amap?: boolean };
export type Step = {
  road: string;
  hint: string;
  type?: number;
  distance?: number;
};
export type Source = "meteo" | "srtm";
export type Path = {
  points: Point[];
  mode: "manual" | "file" | "amap" | "reverse";
  distance?: number;
  duration?: number;
  steps?: Step[];
  sources: string[];
  protected?: boolean;
};
export type Leg = { a: string; b: string; paths: Path[]; pick: number };
export type Section = {
  id: string;
  group: string;
  name: string;
  nodes: Anchor[];
  legs: Leg[];
};
export type Book = { name: string; sections: Section[] };
export const uid = () => crypto.randomUUID() as string;
export const anchor = (p: Point, label?: string, amap = false): Anchor => ({
  p,
  label,
  id: uid(),
  amap,
});
export const section = (name = ""): Section => ({
  id: uid(),
  group: uid(),
  name,
  nodes: [],
  legs: [],
});
export const empty = (): Book => ({
  name: "未命名路书",
  sections: [section()],
});
export const picked = (l: Leg) => l.paths[l.pick];
export function point(lon: number, lat: number): Point {
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon >= 180 ||
    Math.abs(lat) > 90
  )
    throw Error("经纬度超出范围或格式不正确");
  return { lon, lat };
}
export function fromString(
  value: string,
  crs: "GCJ02" | "BD09" | "WGS84" = "GCJ02",
) {
  const nums = value.trim().split(/[,，\s]+/);
  if (
    nums.length !== 2 ||
    !nums.every((n) => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(n))
  )
    throw Error("请输入经度,纬度");
  const p = point(+nums[0], +nums[1]);
  return crs === "WGS84" ? p : fromMap(p, crs);
}
export function fromMap(p: Point, crs: "GCJ02" | "BD09" = "GCJ02") {
  const [x, y] = g.transform([p.lon, p.lat], g[crs], g.WGS84);
  return point(x, y);
}
export function gcj(p: Point): [number, number] {
  const [x, y] = g.transform([p.lon, p.lat], g.WGS84, g.GCJ02);
  return [x, y];
}
export const coord = (p: Point) =>
  [p.lon, p.lat].map((x) => x.toFixed(6)).join(", ");
export const same = (a: Point, b: Point) => a.lon === b.lon && a.lat === b.lat;
const rad = Math.PI / 180;
export function meters(a: Point, b: Point) {
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return 12742017.6 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function lerp(a: Point, b: Point, t: number): Point {
  const dx = ((b.lon - a.lon + 540) % 360) - 180;
  return {
    lon: ((a.lon + t * dx + 540) % 360) - 180,
    lat: a.lat + t * (b.lat - a.lat),
    added: true,
  };
}
export function densify(points: Point[], step: number) {
  if (step < 5 || !Number.isFinite(step)) throw Error("采样步长必须至少 5 米");
  const out: Point[] = [];
  for (const p of points) {
    const prev = out.at(-1);
    if (prev) {
      if (
        same(p, prev) &&
        p.time === prev.time &&
        p.name === prev.name &&
        p.ele === prev.ele
      )
        continue;
      const n = Math.ceil(meters(prev, p) / step);
      if (out.length + n > 300000)
        throw Error("加密后超过 30 万点，请增大采样间距或拆分文件");
      for (let j = 1; j < n; j++) out.push(lerp(prev, p, j / n));
    }
    out.push(p);
  }
  return out;
}
export const restricted = (s: Section) =>
  s.nodes.some((n) => n.amap) ||
  s.legs.some((l) => l.paths.some((p) => p.protected));
// A gap never creates a connecting edge. Only sub-2m provider snapping can share a seam.
export function lines(s: Section): Point[][] {
  if (!s.legs.length) return s.nodes.length ? [[s.nodes[0].p]] : [];
  const result: Point[][] = [];
  for (const l of s.legs) {
    const pts = picked(l).points,
      prev = result.at(-1),
      end = prev?.at(-1);
    if (!prev || !end || meters(end, pts[0]) > 2) result.push(pts.slice());
    else {
      if (end.ele == null && pts[0].ele != null) prev[prev.length - 1] = pts[0];
      for (let i = 1; i < pts.length; i++) prev.push(pts[i]);
    }
  }
  return result;
}
export function manual(a: Anchor, b: Anchor): Path {
  if (same(a.p, b.p)) throw Error("相邻控制点重合，请选择其他位置");
  return {
    points: [a.p, b.p],
    mode: "manual",
    sources: [],
    protected: a.amap || b.amap,
  };
}
