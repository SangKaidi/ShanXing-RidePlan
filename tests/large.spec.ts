import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("合成 500+ km、30001 点 GPX · 浏览器导入渲染和整份 XSD 下载", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.route("**/api/config", (r) =>
    r.fulfill({
      json: { app: "rideplan", web: false, js: "", licensed: false },
    }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const pts = Array.from(
    { length: 30001 },
    (_, i) =>
      '<trkpt lat="30" lon="' +
      (100 + i * 0.00019).toFixed(5) +
      '"><ele>' +
      (i % 200) +
      "</ele></trkpt>",
  );
  const start = Date.now();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "合成长途.gpx",
      mimeType: "application/gpx+xml",
      buffer: Buffer.from(
        '<gpx version="1.1"><trk><trkseg>' +
          pts.join("") +
          "</trkseg></trk></gpx>",
      ),
    });
  await expect(page.locator(".plot canvas")).toBeVisible({ timeout: 30000 });
  console.log(
    "导入至画布可见耗时 ms",
    Date.now() - start,
    await page.locator(".metric").first().innerText(),
  );
  await page.getByRole("button", { name: "导出 GPX" }).click();
  const dl = page.waitForEvent("download");
  await page.getByText("验证并下载 GPX").click();
  const xml = readFileSync(await (await dl).path(), "utf8");
  expect(xml.match(/<trkpt /g)).toHaveLength(pts.length);
  console.log("含导出与验证总耗时 ms", Date.now() - start);
});
