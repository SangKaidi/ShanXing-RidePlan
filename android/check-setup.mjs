// Offline generator / public app integration. Only synthetic values are used.
import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
const out = resolve("android/build/qa"),
  shots = resolve("docs/images");
const root = resolve(process.env.ASSET_TEST_ROOT || "android/build/web");
const doc = process.argv.includes("--screens");
for (const d of [out, shots]) mkdirSync(d, { recursive: true });
const tool = (f) =>
  process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", f) : f;
const compile = spawnSync(tool("javac"), [
  "-encoding",
  "UTF-8",
  "-d",
  out,
  "android/src/Activation.java",
  "android/qa/ActivationTest.java",
]);
if (compile.status !== 0) throw Error("需要 JDK 17，设置 JAVA_HOME 后重试");
const sample = () => randomBytes(16).toString("hex");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const home = "https://appassets.androidplatform.net";
const capture = async (locator, name) => {
  if (doc) await locator.screenshot({ path: join(shots, name + ".png") });
};
const style = async (page, rules) => {
  const node = await page.addStyleTag({ content: rules });
  return () => node.evaluate((e) => e.remove());
};
try {
  const p = await browser.newPage({
    viewport: { width: 600, height: 780 },
    deviceScaleFactor: 1.5,
  });
  let remote = 0;
  await p.route("https://**/*", (r) => {
    remote++;
    return r.abort();
  });
  await p.route("http://**/*", (r) => {
    remote++;
    return r.abort();
  });
  await p.goto(pathToFileURL(resolve("tools/ShanXing-Setup.html")).href);
  await capture(p.locator("main"), "setup-open");
  await p.locator("#generate").click();
  await expect(p.locator("#error")).not.toBeEmpty();
  for (const useJS of [true, false]) {
    const web = sample(),
      js = useJS ? sample() : "",
      security = useJS ? sample() : "";
    await p.locator("#web").fill(web);
    if (useJS) {
      await p.locator("#js").fill(js);
      await p.locator("#generate").click();
      await expect(p.locator("#error")).not.toBeEmpty();
      await p.locator("#security").fill(security);
      await expect(p.locator("#error")).toBeEmpty();
      await capture(p.locator("main"), "setup-filled");
    }
    await p.locator("#generate").click();
    await expect(p.locator("#result")).toBeVisible();
    const code = await p.locator("#code").textContent();
    expect(code.replace(/\s/g, "").length).toBe(16);
    const download = p.waitForEvent("download");
    await p.locator("#save").click();
    const f = await download;
    expect(f.suggestedFilename()).toMatch(/^ShanXing-[\da-f]{6}\.sx1$/);
    const blob = readFileSync(await f.path());
    const expected = JSON.stringify({ web, js, security });
    for (const v of [web, js, security, code].filter(Boolean))
      if (blob.includes(v)) throw Error("unexpected plaintext");
    const proc = spawnSync(
      tool("java"),
      ["-cp", out, "cn.shanxing.rideplan.ActivationTest"],
      {
        input: [expected, code, blob.toString("base64")].join("\n") + "\n",
        encoding: "utf8",
      },
    );
    if (proc.status !== 0 || proc.stdout.trim() !== "OK")
      throw Error("Activation compatibility failed");
    if (doc && useJS) {
      // Hide every character of the throwaway test PIN before capturing.
      const restore = await style(
        p,
        '#code{font-size:0;} #code::after{content:"••••  ••••  ••••  ••••";font: bold 25px monospace;}',
      );
      await capture(p.locator("main"), "setup-ready");
      await restore();
    }
    await p.locator("#reset").click();
    await expect(p.locator("#code")).toBeEmpty();
    await expect(p.locator("#web")).toHaveValue("");
    await f.delete();
  }
  expect(remote).toBe(0);
  console.log(
    "Offline, encrypted file, Java decryption, web-only, wrong PIN, tamper rejection and reset passed",
  );
  const phone = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await phone.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== home) return r.abort();
    const f = join(root, u.pathname);
    return existsSync(f) ? r.fulfill({ path: f }) : r.abort();
  });
  await phone.addInitScript(() => {
    if (location.pathname !== "/index.html") return;
    window.addEventListener("load", () => {
      const pipe = new MessageChannel();
      let active = false;
      pipe.port1.onmessage = ({ data }) => {
        const m = JSON.parse(data);
        if (m.op === "importConfig") active = true;
        const result =
          m.op === "config"
            ? { web: active, js: active ? "demo" : "" }
            : { changed: true };
        pipe.port1.postMessage(
          JSON.stringify({ id: m.id, result: JSON.stringify(result) }),
        );
      };
      window.dispatchEvent(
        new MessageEvent("message", {
          data: "rideplan-native",
          ports: [pipe.port2],
        }),
      );
    });
  });
  await phone.goto(home + "/index.html");
  await expect(phone.getByLabel("起点", { exact: true })).toBeEditable();
  const mark = "outline:2px solid #ce5627;outline-offset:-1px;";
  let restore = await style(phone, "header [title=设置]{" + mark + "}");
  await capture(phone.locator("header"), "phone-menu");
  await restore();
  await capture(phone.locator(".sheet"), "phone-start");
  await phone.getByTitle("设置").tap();
  await capture(phone.locator(".pane"), "phone-import");
  await phone.getByRole("button", { name: "导入激活文件" }).tap();
  await expect(
    phone.getByRole("button", { name: "规划高德骑行路线" }),
  ).toBeVisible();
  await expect(phone.locator(".mobileToast")).toBeHidden({ timeout: 10000 });
  await capture(phone.locator(".sheet"), "phone-amap");
  await phone.getByTitle("设置").tap();
  await expect(phone.locator(".pane")).toContainText("已配置");
  await capture(phone.locator(".pane"), "phone-done");
  await phone.goto(home + "/unlock.html");
  await phone.locator("#pin").fill("TEST".repeat(4));
  await phone.locator("#pin").blur();
  await capture(phone.locator("section"), "phone-pin");
  await phone.locator("#pin").fill("A");
  await phone.locator("#confirm").tap();
  await expect(phone.locator("#error")).not.toBeEmpty();
  console.log("Packaged screens, mock import and input validation passed");
} finally {
  await browser.close();
}
