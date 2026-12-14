import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const sample =
  '<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>测试爬坡</name><trkseg>' +
  Array.from(
    { length: 101 },
    (_, i) =>
      '<trkpt lat="30.55" lon="' +
      (104 + i / 10000).toFixed(5) +
      '"><ele>' +
      (480 + i) +
      "</ele></trkpt>",
  ).join("") +
  "</trkseg></trk></gpx>";
async function boot(page: Page, web = false) {
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.route("**/api/config", (r) =>
    r.fulfill({ json: { app: "rideplan", web, js: "", licensed: false } }),
  );
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".leaflet-container")).toBeVisible();
}
const by = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function upload(page: Page, xml = sample) {
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "测试.gpx",
      mimeType: "application/gpx+xml",
      buffer: Buffer.from(xml),
    });
}
test("GPX 导入、剖面联动、地图、撤销、历史和 XSD 下载", async ({ page }) => {
  await boot(page);
  await upload(page);
  await expect(page.locator(".title")).toContainText("测试爬坡");
  await expect(page.locator(".metric").nth(1)).toContainText("100");
  await page.locator(".plot canvas").hover();
  await expect(page.locator(".cross")).toBeVisible();
  await expect(page.locator(".pin i")).toBeVisible();
  await by(page, "爬坡 1").click();
  await page.locator(".climb").click();
  await expect(by(page, "显示全程")).toBeVisible();
  await page.getByTitle("关闭面板").click();
  await by(page, "保存").click();
  await expect(page.locator(".toast")).toContainText("已保存");
  await by(page, "新建").click();
  await by(page, "我的路书").click();
  await page.getByRole("dialog").getByText("测试爬坡").click();
  await page.getByTitle("反转路线").click();
  await page.getByTitle("撤销 (Ctrl+Z)").click();
  await by(page, "导出 GPX").click();
  const download = page.waitForEvent("download");
  await by(page, "验证并下载 GPX").click();
  const d = await download;
  expect(d.suggestedFilename()).toBe("测试爬坡.gpx");
  const output = readFileSync(await d.path(), "utf8");
  expect(output.match(/<trkpt /g)).toHaveLength(101);
  expect(output).toContain("<ele>480.000</ele>");
});
test("手绘路径、点击插点、拖动、拆合与无高程确认", async ({ page }) => {
  await boot(page);
  await page.getByTitle("设置", { exact: true }).click();
  await page.getByText("新绘路段自动联网查询海拔").click();
  await by(page, "应用设置").click();
  const map = page.locator(".map");
  await map.click({ position: { x: 230, y: 180 } });
  await map.click({ position: { x: 630, y: 180 } });
  await expect(page.locator(".nodeLabel")).toHaveCount(2);
  await map.click({ position: { x: 430, y: 180 } });
  await expect(page.locator(".nodeLabel")).toHaveCount(3);
  const drag = async (x: number, y: number) => {
    const box = (await map.boundingBox())!;
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + x, box.y + y + 50, { steps: 10 });
    await page.mouse.up();
  };
  await drag(330, 180);
  await expect(page.locator(".nodeLabel")).toHaveCount(4);
  const previous = await page.locator(".nodeLabel").nth(1).innerText();
  await drag(330, 230);
  await expect(page.locator(".nodeLabel").nth(1)).not.toHaveText(previous);
  await by(page, "编辑工具").click();
  await by(page, "拆分路线").click();
  await expect(page.getByLabel("轨迹段")).toBeVisible();
  await by(page, "合并下段").click();
  await expect(page.locator(".nodeLabel")).toHaveCount(4);
  await by(page, "导出 GPX").click();
  await expect(by(page, "验证并下载 GPX")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(by(page, "验证并下载 GPX")).toBeEnabled();
});
test("模拟高德 · 搜索、候选、单段重算、鉴权与错误恢复", async ({ page }) => {
  await boot(page, true);
  let calls = 0,
    fail = false;
  await page.route("**/api/search", (r) =>
    r.fulfill({
      json: [
        { label: "测试地点", p: { lon: 104.1, lat: 30.5 }, address: "模拟" },
      ],
    }),
  );
  await page.route("**/api/ride", (r) => {
    calls++;
    const { a, b } = r.request().postDataJSON();
    if (fail)
      return r.fulfill({ status: 400, json: { error: "模拟无可用路段" } });
    return r.fulfill({
      json: [0, 0.001].map((h, i) => ({
        mode: "amap",
        protected: true,
        points: [
          a,
          { lat: (a.lat + b.lat) / 2 + h, lon: (a.lon + b.lon) / 2 },
          b,
        ],
        duration: 50 + i,
        sources: [],
      })),
    });
  });
  const input = page.getByLabel("搜索地点");
  await input.fill("测试地点");
  await input.press("Enter");
  await page.locator(".results button").first().click();
  for (const p of ["104.11,30.50", "104.12,30.51"]) {
    await input.fill(p);
    await input.press("Enter");
    await expect(page.locator(".progress")).toHaveCount(0);
  }
  await expect(page.locator(".candidate")).toHaveCount(2);
  expect(calls).toBe(2);
  await page.locator(".candidate").last().click();
  await expect(page.locator(".candidate").last()).toHaveClass(/chosen/);
  await page.getByTitle("仅用高德重算此段").click();
  await expect.poll(() => calls).toBe(3);
  await by(page, "导出 GPX").click();
  await expect(page.getByRole("dialog")).toContainText("相应授权");
  await page.getByTitle("关闭", { exact: true }).click();
  fail = true;
  await page.getByTitle("仅用高德重算此段").click();
  await expect(page.locator(".toast")).toContainText("模拟无可用路段");
  await expect(page.locator(".nodeLabel")).toHaveCount(3);
  fail = false;
  await by(page, "重试").click();
  await expect.poll(() => calls).toBe(5);
});
test("异常文件不覆盖现有轨迹和原始高程", async ({ page }) => {
  await boot(page);
  await upload(page);
  await upload(page, "<gpx>");
  await expect(page.locator(".toast")).toContainText("格式正确");
  await expect(page.locator(".title")).toContainText("测试爬坡");
});
