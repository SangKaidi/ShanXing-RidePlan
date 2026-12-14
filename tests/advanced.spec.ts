import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("模拟高德 · 长途分段，局部组合，授权模式下补高程、保存及导出", async ({
  page,
}) => {
  await page.route("**/api/config", (r) =>
    r.fulfill({ json: { app: "rideplan", web: true, js: "", licensed: true } }),
  );
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  let calls = 0;
  await page.route("**/api/ride", (r) => {
    calls++;
    const { a, b } = r.request().postDataJSON();
    if (calls === 1)
      return r.fulfill({
        status: 400,
        json: { error: "模拟高德 20803 · 距离过长" },
      });
    return r.fulfill({
      json: [0.0006, 0].map((offset, i) => ({
        mode: "amap",
        protected: true,
        sources: [],
        points: [a, { lon: (a.lon + b.lon) / 2, lat: a.lat + offset }, b],
        duration: 60 - i,
        steps: [{ type: i ? 0 : 20, road: "测试路", hint: "" }],
      })),
    });
  });
  await page.route("**/api/elevation", (r) =>
    r.fulfill({
      json: {
        elevations: r
          .request()
          .postDataJSON()
          .points.map(() => 502),
      },
    }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const input = page.getByLabel("搜索地点");
  for (const p of ["104.10,30.5", "104.12,30.5", "104.11,30.5"]) {
    await input.fill(p);
    await input.press("Enter");
    if (p.startsWith("104.12"))
      await expect(page.getByText("取消分段")).toBeVisible();
  }
  await expect(page.locator(".nodeLabel")).toHaveCount(3);
  await expect(page.locator(".plot canvas")).toBeVisible();
  expect(calls).toBe(3);
  await page.getByRole("button", { name: "对比" }).click();
  await page.getByText(/各段距离短/).click();
  await expect(page.locator(".left .chosen")).toContainText("方案 2");
  await page.getByTitle("保存到本机 (Ctrl+S)").click();
  await expect(page.locator(".toast")).toContainText("已保存");
  await page.getByRole("button", { name: "导出 GPX" }).click();
  const dl = page.waitForEvent("download");
  await page.getByText("验证并下载 GPX").click();
  const data = readFileSync(await (await dl).path(), "utf8");
  expect(data).toContain("<ele>502.000</ele>");
  expect(data.match(/<trkseg>/g)).toHaveLength(1);
  expect(calls).toBe(3);
});
test("本机 HTTP 接口拒绝不合法 XML、请求及超大批次", async ({ request }) => {
  const headers = { "x-rideplan": "1" };
  expect(
    (
      await request.post("/api/validate", {
        headers,
        data: '<gpx version="1.1"/>',
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/validate", {
        headers,
        data: "<!DOCTYPE gpx><gpx/>",
      })
    ).status(),
  ).toBe(400);
  expect((await request.post("/api/ride", { data: {} })).status()).toBe(403);
  expect(
    (
      await request.post("/api/elevation", {
        headers,
        data: {
          source: "meteo",
          points: Array(101).fill({ lon: 104, lat: 30 }),
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/ride", {
        headers,
        data: { a: { lon: 104, lat: 30 }, b: { lon: 110, lat: 30 } },
      })
    ).status(),
  ).toBe(400);
});
test("设置、深色主题、控制栏和全屏", async ({ page }) => {
  await page.route("**/api/config", (r) =>
    r.fulfill({
      json: { app: "rideplan", web: false, js: "", licensed: false },
    }),
  );
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByTitle("设置", { exact: true }).click();
  await page.getByText("深色界面").click();
  await page.getByText("应用设置").click();
  await expect(page.locator(".app")).toHaveClass(/dark/);
  await page.getByTitle("折叠侧栏").click();
  await page.getByTitle("展开侧栏").click();
  await page.getByTitle("全屏", { exact: true }).click();
  await expect(page.locator(".app:fullscreen")).toHaveCount(1);
  await page.getByTitle("全屏", { exact: true }).click();
  await expect(page.locator(".app:fullscreen")).toHaveCount(0);
});
