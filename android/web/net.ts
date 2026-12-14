import type { Point, Path, Book } from "../../src/core/model.ts";
import { gcj, meters, point, densify } from "../../src/core/model.ts";
import { parsePaths, places, type Place } from "../../src/core/amap.ts";
import { makeGPX, parseGPX, fileName, credit } from "../../src/core/gpx.ts";
import schema from "../../server/gpx.xsd?raw";

declare global {
  interface Window {
    ridePort: Promise<MessagePort>;
    rideBack?: () => boolean;
  }
}
let sequence = 0;
const waiting = new Map<
  number,
  { resolve: (v: any) => void; reject: (e: Error) => void }
>();
const channel = window.ridePort.then((port) => {
  port.onmessage = ({ data }) => {
    const msg = JSON.parse(data),
      job = waiting.get(msg.id);
    if (!job) return;
    waiting.delete(msg.id);
    if (msg.error) return job.reject(new Error(msg.error));
    try {
      job.resolve(JSON.parse(msg.result));
    } catch {
      job.reject(new Error("服务未返回有效数据，请调整位置或重试"));
    }
  };
  return port;
});
export async function native<T = any>(op: string, data: any = {}): Promise<T> {
  const port = await channel;
  const id = ++sequence;
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(
      () => {
        waiting.delete(id);
        reject(Error("等待超时，请重试"));
      },
      op === "save" || op === "setup" || op === "importConfig"
        ? 600000
        : 100000,
    );
    waiting.set(id, {
      resolve: (v) => {
        clearTimeout(t);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(t);
        reject(e);
      },
    });
    port.postMessage(JSON.stringify({ id, op, data }));
  });
}
export async function lookup(
  term: string,
  amap: boolean,
  tips = false,
): Promise<Place[]> {
  const value = await native("search", { term, amap, tips });
  if (amap) return places(value);
  return (value.features ?? []).flatMap((f: any) => {
    const x = f.properties,
      c = f.geometry?.coordinates;
    if (!x?.name || !c || f.geometry.type !== "Point") return [];
    return [
      {
        label: x.name,
        address: [
          ...new Set([x.state, x.city, x.district, x.street].filter(Boolean)),
        ].join(" "),
        p: point(c[0], c[1]),
      },
    ];
  });
}
const pair = (p: Point) => [p.lon, p.lat];
export async function route(
  a: Point,
  b: Point,
  amap: boolean,
): Promise<Path[]> {
  const distance = meters(a, b);
  if (distance < 2) throw Error("起终点太近，请重新选点");
  if (distance > 450000)
    throw Error("这一段超过 450 公里，请先添加沿途道路上的途经点");
  const result = await native("ride", {
    start: amap ? gcj(a) : pair(a),
    end: amap ? gcj(b) : pair(b),
    amap,
  });
  if (amap) return parsePaths(result);
  const f = result.features?.find(
    (v: any) => v.geometry?.type === "LineString",
  );
  if (!f || f.geometry.coordinates.length < 2)
    throw Error("BRouter 未返回骑行线路，请调整道路位置");
  const points: Point[] = f.geometry.coordinates.map((c: number[]) => {
    const p = point(c[0], c[1]);
    if (Number.isFinite(c[2]) && c[2] > -12000 && c[2] < 10000) p.ele = c[2];
    return p;
  });
  const duration = Number(f.properties?.["total-time"]),
    distanceApi = Number(f.properties?.["track-length"]);
  return [
    {
      points,
      mode: "file",
      sources: ["BRouter fastbike · © OpenStreetMap contributors · ODbL"],
      duration: duration > 0 ? duration : undefined,
      distance: distanceApi > 0 ? distanceApi : undefined,
    },
  ];
}
export function amapLink(start: Point, end: Point) {
  const fmt = (p: Point) =>
    gcj(p)
      .map((n) => n.toFixed(6))
      .join(",");
  return (
    "https://uri.amap.com/navigation?from=" +
    fmt(start) +
    "&to=" +
    fmt(end) +
    "&mode=ride&src=shanxingrideplan&callnative=1"
  );
}
const heights = new Map<string, number>();
export async function terrain(
  book: Book,
  progress: (s: string) => void,
  signal: AbortSignal,
) {
  const pending: Point[] = [];
  const sections = book.sections.map((s) => {
    const legs = s.legs.map((l) => {
      const path = l.paths[l.pick];
      const points = densify(path.points, 20).map(({ lat, lon, ...attrs }) => {
        const p = { ...attrs, lat, lon };
        pending.push(p);
        return p;
      });
      const paths = l.paths.slice();
      paths[l.pick] = {
        ...path,
        points,
        sources: [
          ...path.sources.filter((x) => x.includes("OpenStreetMap")),
          credit.meteo,
        ],
      };
      return { ...l, paths };
    });
    return { ...s, legs };
  });
  if (!pending.length) throw Error("没有可以采样的轨迹");
  const key = (p: Point) => p.lat.toFixed(6) + "," + p.lon.toFixed(6);
  for (let i = 0; i < pending.length; i += 100) {
    if (signal.aborted) throw Error("已取消");
    progress("补充海拔 " + Math.floor((i / pending.length) * 100) + "%");
    const batch = pending.slice(i, i + 100),
      need = batch.filter((p) => !heights.has(key(p)));
    if (need.length) {
      const { elevation } = await native("dem", { points: need.map(pair) });
      if (
        elevation?.length !== need.length ||
        !elevation.every(
          (h: unknown) => typeof h === "number" && h > -12000 && h < 10000,
        )
      )
        throw Error("高程数据缺失，请稍后重试");
      need.forEach((p, i) => heights.set(key(p), elevation[i]));
    }
    batch.forEach((p) => (p.ele = heights.get(key(p))));
  }
  return { ...book, sections };
}
export async function exportFile(book: Book, name: string, ele: boolean) {
  const xml = makeGPX(book, ele, name);
  parseGPX(xml);
  const modulePath = "/validator/index-browser.mjs";
  const validator = await import(/* @vite-ignore */ modulePath);
  const result = await validator.validateXML({
    xml,
    schema,
    initialMemoryPages: 512,
    maxMemoryPages: 6144,
  });
  if (!result.valid) throw Error("GPX 1.1 结构校验未通过，请核对文件");
  await native("save", { file: fileName(name), xml });
}
