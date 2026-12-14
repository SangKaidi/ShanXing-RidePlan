import { it, expect, vi, afterEach } from "vitest";

import { check, concern, parsePaths } from "../src/core/amap.ts";
import {
  anchor,
  section,
  empty,
  picked,
  lines,
  densify,
  meters,
  fromString,
} from "../src/core/model.ts";
import { profile, defaults } from "../src/core/profile.ts";
import { parseGPX, makeGPX, fileName } from "../src/core/gpx.ts";
import {
  cut,
  split,
  merge,
  reverse,
  plan,
  inspect,
  localDrag,
} from "../src/core/planner.ts";
import { elevate } from "../src/api.ts";
const job = { progress() {}, signal: new AbortController().signal };
const pts = Array.from({ length: 9 }, (_, i) => ({
  lon: 104 + 0.01 * i,
  lat: 30.5,
  ele: 400 + i * 30,
}));
const draft = () =>
  plan(
    section(),
    pts.map((p) => anchor(p)),
    false,
    job,
  ).then((r) => r.next);
const many =
  '<gpx version="1.0"><trk><name>一</name><trkseg><trkpt lat="31" lon="103"><ele>12</ele><time>2020-01-01T00:00:00Z</time></trkpt><trkpt lat="31.2" lon="103.1"/></trkseg><trkseg><trkpt lat="31" lon="110"/></trkseg></trk><trk><name>二</name><trkseg><trkpt lat="32" lon="103"/></trkseg></trk></gpx>';
afterEach(() => vi.unstubAllGlobals());
it("1.0 multiple tracks, segment boundaries and original times survive normal processing", () => {
  const b = parseGPX(many);
  expect(b.sections).toHaveLength(3);
  expect(b.sections[0].group).toBe(b.sections[1].group);
  expect(b.sections[2].name).toBe("二");
  expect(profile(b.sections.flatMap(lines)).length).toBeLessThan(30000);
  expect(makeGPX(b, false)).toContain("2020-01-01");
  expect(() => makeGPX(b, true)).toThrow(/高程/);
  expect(parseGPX(makeGPX(b, false)).sections.length).toBe(3);
  expect(fileName("成/都.gpx")).toBe("成_都.gpx");
});
it("rejects invalid, unsafe or empty GPX", () => {
  for (const t of [
    "<gpx>",
    "<!DOCTYPE gpx>" + many,
    many.replace('lat="31"', 'lat=""'),
    many.replace("103", "200"),
    '<gpx version="1.1"/>',
  ])
    expect(() => parseGPX(t)).toThrow();
});
it("local replan only affects adjacent legs, even in a loop", async () => {
  const s = await draft();
  const changed = await plan(
    s,
    s.nodes.with(3, anchor({ lon: 104.3, lat: 31 })),
    false,
    job,
  );
  expect(changed.changed.size).toBe(2);
  expect(changed.next.legs[1]).toBe(s.legs[1]);
  expect(changed.next.legs[4]).toBe(s.legs[4]);
  const back = merge(s, reverse(s));
  expect(lines(back)[0].at(-1)).toEqual(pts[0]);
  expect(profile(lines(back)).length).toBeCloseTo(profile(lines(s)).length * 2);
});
it("cut, split, merge keep old turning points and reject disconnected sections", async () => {
  const s = await draft(),
    c = cut(s, 0, { lon: 104.004, lat: 30.5 });
  const [a, b] = split(c, 3);
  expect(lines(merge(a, b))).toEqual(lines(c));
  expect(lines(c)[0].filter((p) => p.ele != null)).toEqual(pts);
  expect(() => merge(b, a)).toThrow(/不重合/);
});
it("dragging an imported line preserves both untouched tails and rebuilds only the middle", async () => {
  const original = parseGPX(
    makeGPX({ ...empty(), sections: [await draft()] }, true),
  ).sections[0];
  const { base, nodes } = localDrag(original, 0, pts[4], {
    lon: 104.04,
    lat: 30.501,
  });
  const { next, changed } = await plan(base, nodes, false, job);
  expect(changed.size).toBe(2);
  expect(next.legs).toHaveLength(4);
  expect(lines(next)[0].slice(0, 4)).toEqual(lines(original)[0].slice(0, 4));
  expect(lines(next)[0].slice(-4)).toEqual(lines(original)[0].slice(-4));
});
it("a bad seam produces separate trkseg, never a connecting chord", async () => {
  const s = await draft();
  picked(s.legs[1]).points[0] = { lat: 31, lon: 104 };
  expect(inspect(s).join()).toContain("接缝");
  expect(lines(s)).toHaveLength(2);
  expect(
    makeGPX({ ...empty(), sections: [s] }, false).match(/<trkseg>/g),
  ).toHaveLength(2);
});
it("DEM spacing, duplicates, untouched turns, invalid readings", async () => {
  const out = densify([pts[0], ...pts], 20);
  expect(out.filter((p) => !p.added)).toEqual(pts);
  for (let i = 1; i < out.length; i++)
    expect(meters(out[i - 1], out[i])).toBeLessThanOrEqual(20.01);
  const b = parseGPX(many);
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    json: async () => ({ elevations: [null] }),
  }));
  await expect(elevate(b, "meteo", 100, false, true, job)).rejects.toThrow();
  expect(lines(b.sections[0])[0][1].ele).toBeUndefined();
});
it("mock elevation batches, keep and replace; imported file never auto-routes", async () => {
  const mock = vi.fn(async (_: string, opt: any) => ({
    ok: true,
    json: async () => ({
      elevations: JSON.parse(opt.body).points.map(() => 13),
    }),
  }));
  vi.stubGlobal("fetch", mock);
  const b = parseGPX(many);
  const first = await elevate(b, "meteo", 50, false, true, job);
  expect(mock.mock.calls.length).toBeGreaterThan(2);
  expect(lines(first.sections[0])[0][0].ele).toBe(12);
  const second = await elevate(first, "srtm", 20, true, true, job);
  expect(lines(second.sections[0])[0][0].ele).toBe(13);
  expect(
    mock.mock.calls.every(
      ([url, opt]) =>
        url.endsWith("elevation") && JSON.parse(opt.body).points.length <= 100,
    ),
  ).toBe(true);
});
it("grade bins, smoothing and classification split by track and missing values", () => {
  const line = Array.from({ length: 101 }, (_, i) => ({
    lon: 104 + i * 0.0001,
    lat: 30.5,
    ele: 400 + i,
  }));
  const d = profile([line, line.toReversed()]);
  expect(d.up).toBe(100);
  expect(d.down).toBe(100);
  expect(d.bins.reduce((a, b) => a + b, 0)).toBeCloseTo(d.length);
  expect(d.climbs).toHaveLength(1);
  expect(d.climbs[0].level).toBe(1);
  expect(profile([line], { ...defaults, minGrade: 22 }).climbs.length).toBe(0);
  expect(
    profile([line.map((p, i) => ({ ...p, ele: i === 40 ? 650 : 400 }))]).up,
  ).toBe(0);
  expect(
    profile([line.map((p, i) => ({ ...p, ele: i === 40 ? undefined : p.ele }))])
      .missing,
  ).toBe(1);
});
it("mock AMap: discontinuous steps and wrong codes cannot fabricate a route", () => {
  expect(() => check({ status: 0, infocode: 20803 })).toThrow(/距离过长/);
  expect(() => check({ status: 0, infocode: 30003 })).not.toThrow(/距离过长/);
  expect(concern({ road: "隧道", hint: "" })).toBe(true);
  expect(() =>
    parsePaths({
      status: "1",
      route: {
        paths: [
          {
            steps: [
              { polyline: "104,30;104.1,30" },
              { polyline: "104.3,30;104.4,30" },
            ],
          },
        ],
      },
    }),
  ).toThrow();
  expect(() => fromString("104,")).toThrow();
});
it("mock long-distance loop with many waypoints makes one cycling request per pair", async () => {
  const nodes = Array.from({ length: 31 }, (_, i) =>
    anchor({
      lon: 104 + 0.2 * Math.cos((i * Math.PI) / 15),
      lat: 30 + 0.2 * Math.sin((i * Math.PI) / 15),
    }),
  );
  const mock = vi.fn(async (url: string, opt: any) => {
    expect(url).toBe("/api/ride");
    const { a, b } = JSON.parse(opt.body);
    return {
      ok: true,
      json: async () => [
        { points: [a, b], mode: "amap", protected: true, sources: [] },
      ],
    };
  });
  vi.stubGlobal("fetch", mock);
  const { next } = await plan(section(), nodes, true, job);
  expect(mock).toHaveBeenCalledTimes(30);
  expect(profile(lines(next)).length).toBeGreaterThan(100000);
  await plan(next, nodes, true, job, 2);
  expect(mock).toHaveBeenCalledTimes(31);
  await expect(
    elevate({ ...empty(), sections: [next] }, "meteo", 20, false, false, job),
  ).rejects.toThrow(/授权/);
});
