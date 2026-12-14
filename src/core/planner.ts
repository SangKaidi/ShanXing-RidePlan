import { anchor, manual, meters, picked, same, uid, lerp } from "./model.ts";
import type { Anchor, Path, Leg, Section, Point } from "./model.ts";
import { api, type Job } from "../api.ts";
export const leg = (a: Anchor, b: Anchor, paths: Path[]): Leg => ({
  a: a.id,
  b: b.id,
  paths,
  pick: 0,
});
export class SegmentError extends Error {
  index: number;
  constructor(index: number, reason: string) {
    super("第 " + index + " 段 · " + reason);
    this.index = index;
  }
}
export async function plan(
  s: Section,
  nodes: Anchor[],
  auto: boolean,
  job: Job,
  redo = -1,
) {
  const lookup = new Map(s.legs.map((l) => [l.a + "/" + l.b, l]));
  const legs: Leg[] = [],
    changed = new Set<Path>();
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1],
      b = nodes[i],
      existing = lookup.get(a.id + "/" + b.id);
    if (existing && redo !== i - 1) {
      legs.push(existing);
      continue;
    }
    job.signal.throwIfAborted();
    job.progress(auto ? "高德骑行算路" : "绘制路段", i - 1, nodes.length - 1);
    try {
      const paths = auto
        ? await api<Path[]>("ride", { a: a.p, b: b.p }, job.signal)
        : [manual(a, b)];
      if (!paths.length) throw Error("未返回骑行方案");
      paths.forEach((p) => changed.add(p));
      legs.push(leg(a, b, paths));
    } catch (e) {
      throw new SegmentError(i, (e as Error).message);
    }
  }
  return { next: { ...s, nodes, legs }, changed };
}
export function cut(s: Section, i: number, p: Point) {
  const path = picked(s.legs[i]),
    ps = path.points;
  let best = Infinity,
    at = 0,
    f = 0;
  for (let j = 1; j < ps.length; j++) {
    const a = ps[j - 1],
      b = ps[j],
      c = Math.cos((a.lat * Math.PI) / 180);
    const x = (b.lon - a.lon) * c,
      y = b.lat - a.lat;
    const t = Math.min(
      1,
      Math.max(
        0,
        ((p.lon - a.lon) * c * x + (p.lat - a.lat) * y) / (x * x + y * y || 1),
      ),
    );
    const d = meters(lerp(a, b, t), p);
    if (d < best) {
      best = d;
      at = j;
      f = t;
    }
  }
  const a = ps[at - 1],
    b = ps[at],
    q = lerp(a, b, f);
  let mid =
    meters(a, q) < 1 ? a : meters(b, q) < 1 ? b : { lon: q.lon, lat: q.lat };
  if (same(mid, ps[0]) || same(mid, ps.at(-1)!))
    throw Error("请在路段内部添加途经点");
  const before = ps.slice(0, at),
    after = ps.slice(at);
  if (mid !== a) before.push(mid);
  if (mid !== b) after.unshift(mid);
  const n = anchor(mid, undefined, path.protected);
  const portion = (points: Point[]): Path => ({
    mode: path.mode,
    points,
    protected: path.protected,
    sources: path.sources,
  });
  return {
    ...s,
    nodes: s.nodes.toSpliced(i + 1, 0, n),
    legs: s.legs.toSpliced(
      i,
      1,
      leg(s.nodes[i], n, [portion(before)]),
      leg(n, s.nodes[i + 1], [portion(after)]),
    ),
  };
}
// For GPX dragging, keep both tails intact. Only a small corridor around the picked
// vertex is rebuilt. Never silently replace a whole imported track by two new legs.
export function localDrag(s: Section, i: number, p: Point, to: Point) {
  const initial = cut(s, i, p),
    path = picked(s.legs[i]);
  if (!["file", "reverse"].includes(path.mode))
    return { base: initial, nodes: initial.nodes.with(i + 1, anchor(to)) };
  const sections = [
    picked(initial.legs[i]).points,
    picked(initial.legs[i + 1]).points,
  ];
  function trim(ps: Point[], left: boolean) {
    const seq = left ? ps.toReversed() : ps;
    let m = 0;
    for (let j = 1; j < seq.length; j++) {
      const d = meters(seq[j - 1], seq[j]);
      if (m + d >= 250) {
        const t = (250 - m) / (d || 1);
        const v = lerp(seq[j - 1], seq[j], t);
        const q = meters(v, seq[j]) < 1 ? seq[j] : { lon: v.lon, lat: v.lat };
        const rest = q === seq[j] ? seq.slice(j) : [q, ...seq.slice(j)];
        return left ? rest.toReversed() : rest;
      }
      m += d;
    }
    return [];
  }
  const left = trim(sections[0], true),
    right = trim(sections[1], false);
  const inserted: Anchor[] = [],
    legs: Leg[] = [];
  const keep = (points: Point[]): Path => ({
    mode: path.mode,
    points,
    sources: path.sources,
    protected: path.protected,
  });
  if (left.length > 1) {
    const a = anchor(left.at(-1)!, undefined, path.protected);
    inserted.push(a);
    legs.push(leg(s.nodes[i], a, [keep(left)]));
  }
  inserted.push(anchor(to));
  if (right.length > 1) {
    const b = anchor(right[0], undefined, path.protected);
    inserted.push(b);
    legs.push(leg(b, s.nodes[i + 1], [keep(right)]));
  }
  // Keep a reference to the original leg until the user confirms replacement.
  return {
    base: { ...s, legs: [...s.legs, ...legs] },
    nodes: s.nodes.toSpliced(i + 1, 0, ...inserted),
  };
}
export function split(s: Section, i: number): [Section, Section] {
  if (i <= 0 || i >= s.nodes.length - 1)
    throw Error("先点击路线增加中间控制点，再拆分");
  return [
    { ...s, nodes: s.nodes.slice(0, i + 1), legs: s.legs.slice(0, i) },
    { ...s, id: uid(), nodes: s.nodes.slice(i), legs: s.legs.slice(i) },
  ];
}
export function merge(a: Section, b: Section) {
  if (
    !a.nodes.length ||
    !b.nodes.length ||
    !same(a.nodes.at(-1)!.p, b.nodes[0].p)
  )
    throw Error("两段端点不重合。请先把上一段终点延伸至下一段起点");
  const nodes = [...a.nodes, ...b.nodes.slice(1)];
  return {
    ...a,
    nodes,
    legs: [
      ...a.legs,
      ...b.legs.map((l, i) => (i ? l : { ...l, a: a.nodes.at(-1)!.id })),
    ],
  };
}
export function reverse(s: Section): Section {
  const nodes = s.nodes.toReversed().map((n) => ({ ...n, id: uid() }));
  const legs = s.legs.toReversed().map((l, i) => {
    const path = picked(l);
    return leg(nodes[i], nodes[i + 1], [
      {
        mode: "reverse",
        protected: path.protected,
        points: path.points.toReversed().map(({ time, ...p }) => p),
        sources: path.sources,
      },
    ]);
  });
  return { ...s, nodes, legs };
}
export function inspect(s: Section) {
  const issues: string[] = [];
  for (const [i, l] of s.legs.entries()) {
    const p = picked(l).points,
      prev = i ? picked(s.legs[i - 1]).points : null;
    if (picked(l).mode === "amap" && picked(l).steps) {
      const dist = picked(l).distance,
        straight = meters(s.nodes[i].p, s.nodes[i + 1].p);
      if (dist && straight > 1500 && dist > straight * 2.5)
        issues.push(
          "第 " + (i + 1) + " 段里程超过直线距离的 2.5 倍，请检查绕行",
        );
    }
    if (prev) {
      const gap = meters(prev.at(-1)!, p[0]);
      if (gap > 2)
        issues.push(
          "第 " +
            i +
            " 个接缝相距 " +
            Math.round(gap) +
            " m，保留为独立轨迹段。请移点重算",
        );
      else {
        const a = prev.findLast((x) => meters(x, p[0]) > 15),
          b = p.find((x) => meters(x, p[0]) > 15);
        if (a && b && meters(a, b) < 0.45 * (meters(a, p[0]) + meters(p[0], b)))
          issues.push("第 " + i + " 个接缝可能折返，请核对");
      }
    }
    if (
      meters(p[0], s.nodes[i].p) > 100 ||
      meters(p.at(-1)!, s.nodes[i + 1].p) > 100
    )
      issues.push("第 " + (i + 1) + " 段道路吸附偏移超过 100 m");
  }
  return issues;
}
