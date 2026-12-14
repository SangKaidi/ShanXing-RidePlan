import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const file = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
const port = Number(process.env.PORT || file.PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error("PORT 应为 1024–65535 的整数");
const url = "http://127.0.0.1:" + port;
async function ready() {
  try {
    return (
      (
        await (
          await fetch(url + "/api/config", {
            signal: AbortSignal.timeout(1600),
          })
        ).json()
      ).app === "rideplan"
    );
  } catch {
    return false;
  }
}
const running = await ready();
if (!running) await import("../server/index.ts");
else console.log("已在运行。修改密钥后请刷新网页。");
if (await ready()) {
  console.log(url);
  if (!process.argv.includes("--no-open"))
    spawn("explorer.exe", [url], { stdio: "ignore", detached: true }).unref();
} else throw Error("未能启动，检查端口是否被占用");
