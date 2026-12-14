import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("真实网络 · 手绘两点、Open-Meteo、XSD、下载再导入", async ({
  page,
}, testInfo) => {
  test.skip(process.env.LIVE_DEM !== "1", "仅显式运行网络测试");
  test.setTimeout(120000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "手绘直线" }).click();
  const search = page.getByLabel("搜索地点");
  for (const p of ["104.02012,30.55034", "104.02652,30.55204"]) {
    await search.fill(p);
    await search.press("Enter");
  }
  await expect(page.locator(".plot canvas")).toBeVisible({ timeout: 85000 });
  await page.locator(".plot canvas").hover();
  const output = testInfo.outputPath("check.gpx");
  await page.getByRole("button", { name: "导出 GPX" }).click();
  const ready = page.waitForEvent("download");
  await page.getByText("验证并下载 GPX").click();
  const d = await ready;
  await d.saveAs(output);
  const xml = readFileSync(await d.path(), "utf8");
  expect(xml.match(/<ele>/g)!.length).toBeGreaterThan(30);
  console.log("实测轨迹点数", xml.match(/<trkpt /g)!.length);
  await page.locator("input[type=file]").setInputFiles(output);
  await expect(page.locator(".toast")).toContainText("导入");
});
