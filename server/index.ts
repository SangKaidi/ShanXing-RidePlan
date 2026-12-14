import { createServer } from "node:http";
import { parseEnv } from "node:util";
import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep, extname } from "node:path";
import { validateXML } from "xmllint-wasm";
const inherited = { ...process.env };
let js: string | undefined,
  code: string | undefined,
  web: string | undefined,
  licensed: string | undefined;
function reloadConfig() {
  const values = existsSync(".env")
    ? parseEnv(readFileSync(".env", "utf8"))
    : {};
  for (const k of [
    "AMAP_JS_KEY",
    "AMAP_JS_SECURITY_CODE",
    "AMAP_WEB_KEY",
    "AMAP_DATA_LICENSED",
    "AMAP_DAILY_LIMIT",
    "PORT",
  ]) {
    const v = inherited[k] ?? values[k];
    if (v == null) delete process.env[k];
    else process.env[k] = v;
  }
  js = process.env.AMAP_JS_KEY;
  code = process.env.AMAP_JS_SECURITY_CODE;
  web = process.env.AMAP_WEB_KEY;
  licensed = process.env.AMAP_DATA_LICENSED;
}
reloadConfig();
const { riding, search, heights, clearHeights } = await import("./services.ts");
const port = Number(process.env.PORT || 4173),
  root = resolve("dist");
const schema = readFileSync("server/gpx.xsd", "utf-8");
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
async function body(req: IncomingMessage, max = 65536) {
  let size = 0;
  const data = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw Error("文件超过处理上限");
    data.push(chunk);
  }
  return Buffer.concat(data).toString("utf8");
}
async function proxy(u: URL, res: ServerResponse) {
  const path = u.pathname.slice("/_AMapService".length);
  if (
    !code ||
    !js ||
    !/^\/v\d+\/[a-z0-9_./-]+$/i.test(path) ||
    u.searchParams.get("key") !== js
  )
    throw Error("高德 JS 代理参数无效");
  const target = new URL(
    "https://" +
      (path === "/v4/map/styles" ? "webapi" : "restapi") +
      ".amap.com" +
      path,
  );
  target.search = u.search;
  target.searchParams.set("jscode", code);
  const r = await fetch(target, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const data = Buffer.from(await r.arrayBuffer());
  if (data.includes(code) || (web && data.includes(web)))
    throw Error("服务返回异常");
  res.writeHead(r.status, {
    "content-type": r.headers.get("content-type") || "application/json",
  });
  res.end(data);
}
const server = createServer(async (req, res) => {
  const json = (v: unknown, status = 200) => {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(v));
  };
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  const host = req.headers.host ?? "";
  if (
    !/^(127\.0\.0\.1|localhost):\d+$/.test(host) ||
    (req.headers.origin && !["http://" + host].includes(req.headers.origin)) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return json({ error: "仅支持本机同源访问" }, 403);
  const u = new URL(req.url || "/", "http://127.0.0.1");
  try {
    if (req.method === "GET") {
      if (u.pathname === "/api/config") {
        reloadConfig();
        return json({
          app: "rideplan",
          js: js && code ? js : "",
          web: !!web,
          licensed: licensed === "true",
        });
      }
      if (u.pathname.startsWith("/_AMapService/")) return await proxy(u, res);
      const file = resolve(
        root,
        "." + (u.pathname === "/" ? "/index.html" : u.pathname),
      );
      const type = mime[extname(file)];
      if (!type || !file.startsWith(root + sep) || !existsSync(file))
        return json({ error: "未找到资源，请先构建" }, 404);
      const data = readFileSync(file);
      res.writeHead(200, { "content-type": type });
      res.end(data);
      return;
    }
    if (req.method !== "POST" || req.headers["x-rideplan"] !== "1")
      return json({ error: "请求无效" }, 403);
    if (u.pathname === "/api/validate") {
      const xml = await body(req, 50 * 1024 * 1024);
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("禁止 DTD 和实体");
      const v = await validateXML({
        xml,
        schema,
        initialMemoryPages: 512,
        maxMemoryPages: 8192,
      });
      if (!v.valid)
        throw Error(
          "GPX 1.1 校验未通过 · " + v.errors[0]?.message?.slice(0, 140),
        );
      return json({ valid: true });
    }
    const v = JSON.parse(await body(req));
    switch (u.pathname) {
      case "/api/ride":
        return json(await riding(v.a, v.b));
      case "/api/search":
        return json(await search(v.q, !!v.full));
      case "/api/elevation":
        return json(await heights(v.points, v.source));
      case "/api/clear":
        clearHeights();
        return json({ ok: true });
      default:
        return json({ error: "未知操作" }, 404);
    }
  } catch (e) {
    let error = e instanceof Error ? e.message : "服务异常";
    for (const secret of [web, code, js])
      if (secret) error = error.replaceAll(secret, "[隐藏]");
    if (/https?:\/\/|json|fetch failed/i.test(error))
      error = "服务连接异常或返回格式错误";
    console.warn(
      new Date().toISOString(),
      u.pathname.split("/")[1],
      error.slice(0, 120),
    );
    json({ error }, 400);
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("山行 · http://127.0.0.1:" + port + "  |  Ctrl+C 停止"),
);
