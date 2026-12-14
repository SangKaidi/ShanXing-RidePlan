import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { point, gcj, meters } from "../src/core/model.ts";
import type { Source, Point } from "../src/core/model.ts";
import { places, parsePaths } from "../src/core/amap.ts";
mkdirSync(".cache", { recursive: true });
const db = new DatabaseSync(".cache/local.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS heights(k TEXT PRIMARY KEY,h REAL); CREATE TABLE IF NOT EXISTS quota(k TEXT PRIMARY KEY,n INTEGER)",
);
const getHeight = db.prepare("SELECT h FROM heights WHERE k=?"),
  saveHeight = db.prepare("INSERT OR REPLACE INTO heights VALUES(?,?)");
const next = { amap: 0, meteo: 0, srtm: 0 };
const limits = {
  get amap() {
    return Math.max(
      0,
      Math.floor(Number(process.env.AMAP_DAILY_LIMIT ?? 200)) || 0,
    );
  },
  meteo: 4000,
  srtm: 950,
};
async function throttle(kind: keyof typeof next) {
  const wait = Math.max(0, next[kind] - Date.now());
  if (wait > 25000) throw Error("请求队列已满，请稍候");
  next[kind] = Date.now() + wait + { amap: 400, meteo: 350, srtm: 1100 }[kind];
  if (wait) await delay(wait);
  const key =
    kind +
    new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  const num = Number(
    db.prepare("SELECT n FROM quota WHERE k=?").get(key)?.n ?? 0,
  );
  if (num >= limits[kind])
    throw Error("已达到本机为 " + kind + " 设置的每日请求上限");
  db.prepare("INSERT OR REPLACE INTO quota VALUES(?,?)").run(key, num + 1);
}
async function request(url: URL, kind: keyof typeof next) {
  for (let i = 0; i < 3; i++) {
    await throttle(kind);
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(14000),
        redirect: "error",
      });
      if (r.ok) return await r.json();
      if (r.status < 500)
        throw new RangeError(kind + " 服务拒绝请求 · HTTP " + r.status);
    } catch (e) {
      if (e instanceof RangeError) throw e;
    }
    if (i < 2) await delay(600 * 2 ** i);
  }
  throw Error(kind + " 服务连接失败，已重试两次，请检查网络");
}
export const readPoint = (v: Point) => point(v?.lon, v?.lat);
function amap(path: string, params: Record<string, string>) {
  const key = process.env.AMAP_WEB_KEY;
  if (!key) throw Error("请先在 .env 配置高德 Web 服务 Key 并重启");
  const url = new URL("https://restapi.amap.com/" + path);
  url.search = new URLSearchParams({ ...params, key }).toString();
  return request(url, "amap");
}
export async function search(term: unknown, full: boolean) {
  if (typeof term !== "string" || !term.trim() || term.length > 100)
    throw Error("搜索词长度应在 1 到 100 之间");
  const keywords = term.trim();
  if (!full) return places(await amap("v3/assistant/inputtips", { keywords }));
  const poi = places(
    await amap("v5/place/text", { keywords, page_size: "10" }),
  );
  return poi.length
    ? poi
    : places(await amap("v3/geocode/geo", { address: keywords }));
}
export async function riding(a: Point, b: Point) {
  const fmt = (p: Point) =>
    gcj(readPoint(p))
      .map((v) => v.toFixed(6))
      .join(",");
  const origin = fmt(a),
    destination = fmt(b);
  if (meters(a, b) > 450000)
    throw Error("单段直线超过本地 450 km 阈值，请先在沿途公路上添加途经点");
  if (origin === destination) throw Error("两个点过近，请移动控制点");
  return parsePaths(
    await amap("v5/direction/bicycling", {
      origin,
      destination,
      alternative_route: "3",
      show_fields: "cost,navi,polyline",
    }),
  );
}
export const providers: Record<Source, (p: Point[]) => Promise<unknown[]>> = {
  async meteo(p) {
    const u = new URL("https://api.open-meteo.com/v1/elevation");
    u.searchParams.set("latitude", p.map((x) => x.lat).join(","));
    u.searchParams.set("longitude", p.map((x) => x.lon).join(","));
    return (await request(u, "meteo")).elevation;
  },
  async srtm(p) {
    const u = new URL("https://api.opentopodata.org/v1/srtm30m");
    u.searchParams.set(
      "locations",
      p.map((x) => x.lat + "," + x.lon).join("|"),
    );
    const json = await request(u, "srtm");
    if (json.status !== "OK") throw Error("SRTM 查询失败");
    return json.results.map((r: { elevation: unknown }) => r.elevation);
  },
};
export async function heights(list: Point[], kind: Source) {
  if (
    !["srtm", "meteo"].includes(kind) ||
    !Array.isArray(list) ||
    !list.length ||
    list.length > 100
  )
    throw Error("高程源无效或批次超出 1–100 点");
  const missing = new Map<string, Point>(),
    result = new Map<string, number>();
  const keys = list.map((v) => {
    const { lat, lon } = readPoint(v);
    const p = { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
    const k = [kind, p.lat, p.lon].join("/");
    const row = getHeight.get(k);
    if (row) result.set(k, Number(row.h));
    else missing.set(k, p);
    return k;
  });
  if (missing.size) {
    const data = await providers[kind]([...missing.values()]);
    if (
      !Array.isArray(data) ||
      data.length !== missing.size ||
      !data.every(
        (v) =>
          typeof v === "number" &&
          Number.isFinite(v) &&
          v > -12000 &&
          v < 10000,
      )
    )
      throw Error("高程源存在缺测或异常数据，请切换服务后重试");
    db.exec("BEGIN");
    try {
      let i = 0;
      for (const k of missing.keys()) {
        const h = data[i++] as number;
        saveHeight.run(k, h);
        result.set(k, h);
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return { elevations: keys.map((k) => result.get(k)), queried: missing.size };
}
export const clearHeights = () => db.exec("DELETE FROM heights; VACUUM");
