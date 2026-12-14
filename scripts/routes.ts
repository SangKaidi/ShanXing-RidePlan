// Explicitly invoked acceptance checks. Never persist provider geometries or echo secrets.
import { existsSync } from "node:fs";
import { meters, type Point } from "../src/core/model.ts";
import { concern } from "../src/core/amap.ts";
if (existsSync(".env")) process.loadEnvFile();
const cases = [
  ["四川大学江安校区", "成都市蒲江县人民政府"],
  ["四川大学江安校区", "成都市龙泉山城市森林公园丹景台"],
  ["成都市人民公园", "成都东站"],
  ["广州市人民公园", "广州市从化区人民政府"],
  [
    "海口市骑楼老街",
    "文昌市清澜港",
    "琼海市博鳌镇",
    "万宁市兴隆镇",
    "陵水黎族自治县人民政府",
    "三亚市大东海",
  ],
  [
    "四川大学江安校区",
    "成都市黄龙溪古镇",
    "成都市兴隆湖",
    "成都市洛带古镇",
    "成都市北湖生态公园",
    "成都市锦城湖公园",
    "四川大学江安校区",
  ],
];
const live = process.argv.includes("--live") && !!process.env.AMAP_WEB_KEY;
const services = live ? await import("../server/services.ts") : null;
const number = Number(process.argv.find((v) => /^--case=/.test(v))?.slice(7));
for (const [index, names] of cases.entries()) {
  if (number && number !== index + 1) continue;
  console.log(index + 1, names.join(" → "));
  if (!services) {
    console.log("SKIP · 需要 AMAP_WEB_KEY 和 --live（消耗个人配额）");
    continue;
  }
  try {
    let first: Point | undefined,
      prior: Point | undefined,
      end: Point | undefined,
      total = 0;
    for (const name of names) {
      const hit =
        first && name === names[0]
          ? { p: first, label: "返回起点" }
          : (await services.search(name, true))[0];
      if (!hit) throw Error("地点无结果，请换用具体入口");
      console.log("  首条匹配，请人工复核", hit.label);
      first ??= hit.p;
      if (prior) {
        const choices = await services.riding(prior, hit.p);
        const p = choices[0];
        console.log(
          "  候选",
          choices.length,
          "方案里程 m",
          choices.map((x) => x.distance ?? null),
          "坐标数",
          choices.map((x) => x.points.length),
          "首选提示数",
          p.steps?.filter(concern).length,
          "接缝 m",
          end ? Math.round(meters(end, p.points[0])) : "—",
        );
        total += p.distance ?? NaN;
        end = p.points.at(-1);
      }
      prior = hit.p;
    }
    console.log(
      "  首选分段合计 m",
      Number.isFinite(total) ? total : "未知",
      "· 请核对路线，不作通行保证",
    );
  } catch (e) {
    console.warn("  未完成", e instanceof Error ? e.message : "请求失败");
    process.exitCode = 1;
  }
}
