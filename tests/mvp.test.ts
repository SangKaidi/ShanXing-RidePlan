import { it, expect } from "vitest";
import { parsePaths, places } from "../src/core/amap.ts";
import {
  anchor,
  empty,
  fromString,
  gcj,
  lines,
  meters,
  section,
} from "../src/core/model.ts";
import { parseGPX, makeGPX } from "../src/core/gpx.ts";
import { plan } from "../src/core/planner.ts";
import { profile } from "../src/core/profile.ts";
it("WGS84 is only converted at provider edges", () => {
  const p = fromString("104.02,30.55", "WGS84");
  expect(meters(p, fromString(gcj(p).join(",")))).toBeLessThan(1);
});
it("mock: accepts real field shape, rejects missing geometry and key errors", () => {
  const path = {
    steps: [
      { polyline: "104.02,30.55;104.03,30.56", navi: { walk_type: "20" } },
    ],
    cost: { duration: "92" },
  };
  const paths = parsePaths({ status: "1", route: { paths: [path, path] } });
  expect(paths).toHaveLength(2);
  expect(paths[0].steps![0].type).toBe(20);
  expect(() =>
    parsePaths({ status: 1, route: { paths: [{ steps: [{}] }] } }),
  ).toThrow(/坐标/);
  expect(() => places({ status: "0", infocode: "10001" })).toThrow(/Key/);
});
it("manual route round trips with elevation and escaped name", async () => {
  const nodes = [
    anchor({ lon: 104, lat: 30, ele: 450 }),
    anchor({ lon: 104.001, lat: 30, ele: 462 }),
  ];
  const { next } = await plan(section(), nodes, false, {
    progress() {},
    signal: new AbortController().signal,
  });
  const book = parseGPX(
    makeGPX({ ...empty(), sections: [next] }, true, "<川 & 渝>"),
  );
  expect(book.name).toBe("<川 & 渝>");
  expect(profile(lines(book.sections[0])).up).toBe(12);
});
