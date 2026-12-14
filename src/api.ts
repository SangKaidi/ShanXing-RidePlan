import type { Point, Source, Path, Book } from "./core/model.ts";
import { densify, restricted } from "./core/model.ts";
import { credit } from "./core/gpx.ts";
export type Config = { web: boolean; js: string; licensed: boolean };
export async function api<T>(
  path: string,
  data: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "x-rideplan": "1",
      "content-type":
        typeof data === "string" ? "application/xml" : "application/json",
    },
    body: typeof data === "string" ? data : JSON.stringify(data),
    signal,
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "服务连接失败");
  return v;
}
export type Job = {
  signal: AbortSignal;
  progress: (label: string, done: number, total: number) => void;
};
export async function elevate(
  book: Book,
  source: Source,
  step: number,
  replace: boolean,
  licensed: boolean,
  job: Job,
  include?: (p: Path) => boolean,
): Promise<Book> {
  if (!licensed && book.sections.some(restricted))
    throw Error("高德数据外部使用需要相应授权，请查看设置");
  const pending: Point[] = [];
  function prepare(points: Point[]) {
    const out = densify(
      replace ? points.filter((p) => !p.added) : points,
      step,
    );
    return out.map((p) => {
      if (!replace && p.ele != null) return p;
      const q = { ...p };
      pending.push(q);
      return q;
    });
  }
  function path(p: Path) {
    if (include && !include(p)) return p;
    const n = pending.length,
      points = prepare(p.points);
    const sources =
      n === pending.length
        ? p.sources
        : [...new Set([...(replace ? [] : p.sources), credit[source]])];
    return { ...p, points, sources };
  }
  const sections = book.sections.map((s) => ({
    ...s,
    nodes:
      s.nodes.length === 1 && !include
        ? s.nodes.map((n) => ({ ...n, p: prepare([n.p])[0] }))
        : s.nodes,
    legs: s.legs.map((l) => ({ ...l, paths: l.paths.map(path) })),
  }));
  for (let i = 0; i < pending.length; i += 100) {
    job.progress("查询高程", i, pending.length);
    const batch = pending.slice(i, i + 100);
    const { elevations } = await api<{ elevations: number[] }>(
      "elevation",
      { source, points: batch.map(({ lon, lat }) => ({ lon, lat })) },
      job.signal,
    );
    if (
      elevations.length !== batch.length ||
      !elevations.every(Number.isFinite)
    )
      throw Error("响应包含缺测值");
    batch.forEach((p, j) => (p.ele = elevations[j]));
  }
  return { ...book, sections };
}
