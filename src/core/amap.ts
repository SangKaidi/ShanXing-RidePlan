import { fromString, meters, same } from "./model.ts";
import type { Path, Point, Step } from "./model.ts";
type Json = Record<string, any>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const number = (n: unknown) =>
  (typeof n === "number" || (typeof n === "string" && n.trim() !== "")) &&
  Number.isFinite(+n)
    ? +n
    : undefined;
export function check(data: Json) {
  if (String(data.status) === "1") return;
  const code = String(data.infocode || "")
    .replace(/\D/g, "")
    .slice(0, 6);
  const errors: Record<string, string> = {
    "10001": "Key 无效或未配置",
    "10002": "服务无权限或路径无效",
    "10003": "已达日配额",
    "10004": "访问过于频繁",
    "10005": "IP 白名单不匹配",
    "10006": "域名白名单不匹配",
    "10007": "数字签名未通过验证",
    "10009": "Key 类型不匹配",
    "10021": "并发量超限",
    "10044": "配额不足",
    "20800": "规划点超出服务范围",
    "20801": "附近没有可用道路",
    "20802": "找不到连通的骑行路线",
    "20803": "距离过长，请增加途经点",
  };
  const msg = str(data.info);
  throw Error(
    "高德 " +
      code +
      " · " +
      (errors[code] || (/^[A-Z_]{2,60}$/.test(msg) ? msg : "请求未成功")),
  );
}
export function parsePaths(data: Json) {
  check(data);
  const result: Path[] = [];
  for (const route of data.route?.paths ?? []) {
    const points: Point[] = [],
      steps: Step[] = [];
    let valid = true;
    for (const s of route.steps ?? []) {
      if (!str(s.polyline)) {
        valid = false;
        break;
      }
      const list = str(s.polyline)
        .split(";")
        .filter(Boolean)
        .map((v) => fromString(v));
      const end = points.at(-1);
      if (!list.length || (end && meters(end, list[0]) > 2)) {
        valid = false;
        break;
      }
      for (const p of list)
        if (!points.length || !same(points.at(-1)!, p)) points.push(p);
      steps.push({
        road: str(s.road_name),
        hint: str(s.instruction) || str(s.navi?.action),
        type: number(s.navi?.walk_type),
        distance: number(s.step_distance),
      });
    }
    if (valid && points.length > 1)
      result.push({
        mode: "amap",
        protected: true,
        points,
        steps,
        distance: number(route.distance),
        duration: number(route.cost?.duration),
        sources: [],
      });
  }
  if (!result.length)
    throw Error("未返回连续完整的骑行坐标，请调整控制点后重试");
  return result;
}
export type Place = { label: string; address: string; p: Point };
export function places(data: Json): Place[] {
  check(data);
  return (data.tips ?? data.pois ?? data.geocodes ?? []).flatMap((v: Json) => {
    const label = str(v.name) || str(v.formatted_address);
    if (!label || !str(v.location)) return [];
    try {
      return [
        {
          label,
          address: [v.cityname, v.adname, v.district, v.address]
            .map(str)
            .filter(Boolean)
            .join(" "),
          p: fromString(v.location),
        },
      ];
    } catch {
      return [];
    }
  });
}
export const roadTypes: Record<number, string> = {
  0: "普通道路",
  1: "人行横道",
  3: "地下通道",
  4: "过街天桥",
  5: "地铁通道",
  6: "公园",
  7: "广场",
  8: "扶梯",
  9: "直梯",
  10: "索道",
  11: "空中通道",
  12: "建筑穿越",
  13: "行人通道",
  14: "游船",
  15: "观光车",
  16: "滑道",
  18: "扩路",
  19: "附属连接线",
  20: "阶梯",
  21: "斜坡",
  22: "桥梁",
  23: "隧道",
  30: "轮渡",
};
export function concern(s: Step) {
  return (
    [3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20, 22, 23, 30].includes(
      s.type ?? -1,
    ) ||
    /隧道|桥|高架|阶梯|台阶|高速|快速路|下车|推行|禁行|渡口|施工|未铺装|砂石/.test(
      s.road + s.hint,
    )
  );
}
