// Chromium touch tests of the installed assets, with an emulated Android message port.
import { chromium, expect } from "@playwright/test";
import { resolve, join } from "node:path";
import { writeFileSync, existsSync } from "node:fs";
const base = resolve(process.env.ASSET_TEST_ROOT || "android/build/web");
const out = resolve("android/build");
const live = process.argv.includes("--live");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
async function check(high) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const exceptions = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    exceptions.push(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("net::ERR"))
      console.log(m.text().slice(0, 110));
  });
  let xml = "",
    calls = 0,
    link = "";
  await page.exposeFunction("fakePhone", async ({ op, data }) => {
    if (op === "config") return { web: high, js: "" };
    if (op === "save") {
      xml = data.xml;
      return {};
    }
    if (op === "navigate") {
      link = data.link;
      return {};
    }
    if (op === "search") {
      if (high)
        return {
          status: 1,
          pois: [{ name: "测试入口", location: "104.061,30.55" }],
        };
      if (live) {
        const v = await fetch(
          "https://photon.komoot.io/api/?limit=8&q=" +
            encodeURIComponent(data.term),
          {
            headers: { "User-Agent": "ShanXingRidePlan/1.1 (test)" },
            signal: AbortSignal.timeout(18000),
          },
        );
        return v.json();
      }
      return {
        features: [
          {
            geometry: { type: "Point", coordinates: [104.06, 30.57] },
            properties: { name: "四川大学（江安校区）" },
          },
        ],
      };
    }
    if (op === "ride") {
      calls++;
      expect(data.amap).toBe(high);
      if (high)
        return {
          status: 1,
          route: {
            paths: [0.0002, 0.0007].map((h) => ({
              distance: 3110,
              steps: [
                {
                  road_name: "测试道路",
                  polyline: [data.start, [104.07, 30.57 + h], data.end].join(
                    ";",
                  ),
                },
              ],
            })),
          },
        };
      if (live) {
        const url =
          "https://brouter.de/brouter?lonlats=" +
          data.start.join(",") +
          "%7C" +
          data.end.join(",") +
          "&profile=fastbike&alternativeidx=0&format=geojson";
        const r = await fetch(url, {
          headers: { "User-Agent": "ShanXingRidePlan/1.1 (test)" },
          signal: AbortSignal.timeout(30000),
        });
        return r.json();
      }
      return {
        features: [
          {
            properties: { "track-length": "3050" },
            geometry: {
              type: "LineString",
              coordinates: [
                [...data.start, 481],
                [104.07, 30.572, 485],
                [...data.end, 483],
              ],
            },
          },
        ],
      };
    }
    if (op === "dem") return { elevation: data.points.map(() => 450) };
    throw new Error("unknown operation");
  });
  await page.addInitScript(() => {
    window.addEventListener("load", () => {
      const ch = new MessageChannel();
      ch.port1.onmessage = async ({ data }) => {
        const msg = JSON.parse(data);
        try {
          const result = await window.fakePhone(msg);
          ch.port1.postMessage(
            JSON.stringify({ id: msg.id, result: JSON.stringify(result) }),
          );
        } catch (e) {
          ch.port1.postMessage(
            JSON.stringify({ id: msg.id, error: e.message }),
          );
        }
      };
      window.dispatchEvent(
        new MessageEvent("message", {
          data: "rideplan-native",
          ports: [ch.port2],
        }),
      );
    });
  });
  await page.route(
    "https://appassets.androidplatform.net/**",
    async (route) => {
      const path = join(base, new URL(route.request().url()).pathname);
      if (!existsSync(path)) return route.abort();
      await route.fulfill({
        path,
        contentType: path.endsWith("mjs") ? "text/javascript" : undefined,
      });
    },
  );
  if (!live || high)
    await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.goto("https://appassets.androidplatform.net/index.html", {
    waitUntil: "domcontentloaded",
  });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const text = async (i, q) => {
    const field = page.getByLabel(i, { exact: true });
    await expect(field).toBeEditable();
    await field.tap();
    await expect(field).toBeFocused();
    await field.fill(q);
    await expect(field).toHaveValue(q);
    await btn("搜索").tap();
  };
  await expect(page.locator(".leaflet-container")).toBeVisible();
  if (live && !high) {
    await expect
      .poll(() => page.locator(".leaflet-tile-loaded").count(), {
        timeout: 15000,
      })
      .toBeGreaterThanOrEqual(4)
      .catch(() => console.log("首屏地图瓦片未通过联网检查"));
  }
  await page.screenshot({ path: join(out, high ? "amap.png" : "start.png") });
  await text("起点", high ? "测试入口" : "四川大学江安校区");
  await expect(page.locator(".place").first()).toBeVisible({ timeout: 26000 });
  await page.locator(".place").first().tap();
  if (!high) await text("起点", "104.06,30.57");
  if (high) await page.locator(".map").tap({ position: { x: 125, y: 179 } });
  else await text("终点", "104.08,30.58");
  await btn(high ? "规划高德骑行路线" : "规划公路车路线").tap();
  await expect(btn("保存所选路线 GPX")).toBeVisible({ timeout: 42000 });
  if (high) await page.locator(".options button").last().tap();
  await btn("去高德导航").tap();
  await expect.poll(() => link).toContain("mode=ride");
  if (live && !high)
    await expect
      .poll(() => page.locator(".leaflet-tile-loaded").count(), {
        timeout: 15000,
      })
      .toBeGreaterThanOrEqual(4)
      .catch(() => console.log("路线视图瓦片未通过联网检查"));
  await page.screenshot({
    path: join(out, high ? "amapResult.png" : "result.png"),
  });
  await btn("保存所选路线 GPX").tap();
  if (high) {
    await expect(btn("校验并保存到手机")).toBeDisabled();
    await page.getByRole("checkbox").first().check();
    await btn("补充真实高程").tap();
  }
  await expect(btn("校验并保存到手机")).toBeEnabled();
  await btn("校验并保存到手机").tap();
  await expect.poll(() => xml.length, { timeout: 12000 }).toBeGreaterThan(200);
  expect(calls).toBe(1);
  expect(xml).toContain("<ele>");
  expect(xml).not.toContain("<time>");
  expect(exceptions).toHaveLength(0);
  console.log(
    high ? "高德模拟" : "BRouter " + (live ? "真实请求" : "模拟"),
    xml.match(/<trkpt /g).length,
    "points; XSD passed",
  );
  writeFileSync(join(out, high ? "simulated.gpx" : "bike.gpx"), xml);
  if (high) {
    await page.locator(".mobileToast").tap();
    await btn("编辑").tap();
    await btn("途经点").tap();
    await page.getByLabel("途经点 1", { exact: true }).fill("104.055,30.560");
    await btn("搜索").tap();
    await btn("规划高德骑行路线").tap();
    await expect(btn("保存所选路线 GPX")).toBeVisible();
    expect(calls).toBe(3);
    await btn("编辑").tap();
    await text("终点", "104.066,30.590");
    await btn("规划高德骑行路线").tap();
    await expect(btn("保存所选路线 GPX")).toBeVisible();
    expect(calls).toBe(4);
    await btn("保存所选路线 GPX").tap();
    await page.getByRole("checkbox").first().check();
    await page.getByRole("checkbox").last().check();
    xml = "";
    await btn("校验并保存到手机").tap();
    await expect
      .poll(() => xml.length, { timeout: 12000 })
      .toBeGreaterThan(200);
    expect(xml).not.toContain("<ele>");
    expect(calls).toBe(4);
    console.log("高德模拟 多途经段、局部重算与无海拔保存通过");
  } else if (!live) {
    await page.locator(".mobileToast").tap();
    await btn("编辑").tap();
    await page.getByTitle("清空").tap();
    await page.getByTitle("设置").tap();
    await page.getByRole("checkbox").check();
    await btn("返回").tap();
    await page.getByTitle("地图选择终点").tap();
    await page.locator(".map").tap({ position: { x: 234, y: 221 } });
    await expect(page.locator(".map .finish")).toHaveCount(1);
    await expect(page.locator(".map .origin")).toHaveCount(0);
    await page.locator(".map").tap({ position: { x: 122, y: 155 } });
    await expect(btn("保存所选路线 GPX")).toBeVisible();
    expect(calls).toBe(2);
    console.log("先选终点、地图点选两端与自动规划通过");
  }
  expect(exceptions).toHaveLength(0);
  await page.close();
}
try {
  await check(true);
  await check(false);
} finally {
  await browser.close();
}
