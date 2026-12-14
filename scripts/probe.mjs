import g from "gcoord";
import { validateXML } from "xmllint-wasm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
if (process.getBuiltinModule("fs").existsSync(".env")) process.loadEnvFile();
const points = [
  [104.02, 30.55],
  [104.03, 30.56],
  [113.27, 23.13],
  [110.32, 20.03],
];
let max = 0;
for (const p of points) {
  const a = g.transform([...p], g.WGS84, g.GCJ02);
  const b = g.transform(a, g.GCJ02, g.WGS84);
  max = Math.max(max, Math.hypot(p[0] - b[0], p[1] - b[1]) * 111320);
}
console.log("Roundtrip upper bound m", max);
assert.ok(max < 2);
const urls = {
  amap: "https://restapi.amap.com/v5/direction/bicycling?origin=104.02,30.55&destination=104.03,30.56&alternative_route=3&show_fields=cost,navi,polyline",
  meteo:
    "https://api.open-meteo.com/v1/elevation?latitude=30.55,30.56&longitude=104.02,104.03",
  srtm: "https://api.opentopodata.org/v1/srtm30m?locations=30.55,104.02%7C30.56,104.03",
};
let heights;
for (const [name, url] of Object.entries(urls)) {
  const key =
    name === "amap" &&
    process.argv.includes("--live") &&
    process.env.AMAP_WEB_KEY;
  try {
    const result = await fetch(
      url + (key ? "&key=" + encodeURIComponent(key) : ""),
      { signal: AbortSignal.timeout(15000) },
    ).then((r) => r.json());
    if (name === "amap") {
      console.log(
        name,
        key ? "keyed" : "no key",
        result.status,
        result.infocode,
        result.route?.paths?.map((p) => [
          p.distance,
          p.steps?.length,
          p.steps?.every((s) => !!s.polyline),
        ]),
      );
    } else {
      const values = result.elevation || result.results.map((v) => v.elevation);
      console.log(name, values);
      if (values.length === 2 && values.every(Number.isFinite))
        heights ??= values;
    }
  } catch (e) {
    console.log(name, "connection failed", e.name);
  }
}
assert.ok(heights);
const xml =
  '<gpx xmlns="http://www.topografix.com/GPX/1/1" creator="RidePlan" version="1.1"><trk><name>测试点</name><trkseg>' +
  points
    .slice(0, 2)
    .map(
      ([lon, lat], i) =>
        '<trkpt lat="' +
        lat +
        '" lon="' +
        lon +
        '"><ele>' +
        heights[i] +
        "</ele></trkpt>",
    )
    .join("") +
  "</trkseg></trk></gpx>";
const result = await validateXML({
  xml: [xml],
  schema: [readFileSync("server/gpx.xsd", "utf8")],
});
console.log("GPX 1.1 XSD", result.valid);
assert.ok(result.valid);
