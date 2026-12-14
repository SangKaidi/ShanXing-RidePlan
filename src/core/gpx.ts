import { anchor, lines, point, section, uid } from "./model.ts";
import type { Book, Point, Section, Source } from "./model.ts";
const children = (e: Element, k: string) =>
  Array.from(e.children).filter((c) => c.localName === k);
const child = (e: Element, k: string) =>
  children(e, k)[0]?.textContent?.trim() || "";
function decimal(s: string | null) {
  if (
    !s?.trim() ||
    !/^[-+]?(?:\d*\.)?\d+$/.test(s.trim()) ||
    !Number.isFinite(+s)
  )
    throw Error("缺失或无效的数值");
  return Number(s);
}
function parsePoint(e: Element, i: number): Point {
  try {
    const p = point(
      decimal(e.getAttribute("lon")),
      decimal(e.getAttribute("lat")),
    );
    const h = child(e, "ele"),
      time = child(e, "time"),
      name = child(e, "name");
    if (h) p.ele = decimal(h);
    if (time && Number.isFinite(Date.parse(time))) p.time = time;
    if (name) p.name = name;
    return p;
  } catch {
    throw Error("第 " + (i + 1) + " 个点坐标或高程有误，请检查原文件");
  }
}
export function parseGPX(text: string, fallback = "导入的路书"): Book {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("不支持 DTD 或实体声明");
  const d = new DOMParser().parseFromString(text, "application/xml"),
    root = d.documentElement;
  if (
    d.querySelector("parsererror") ||
    root.localName !== "gpx" ||
    !["1.0", "1.1"].includes(root.getAttribute("version") || "")
  )
    throw Error("请选择格式正确的 GPX 1.0 / 1.1 文件");
  const sections: Section[] = [];
  for (const t of [...children(root, "trk"), ...children(root, "rte")]) {
    const group = uid(),
      isTrack = t.localName === "trk";
    for (const seg of isTrack ? children(t, "trkseg") : [t]) {
      const points = children(seg, isTrack ? "trkpt" : "rtept").map(parsePoint);
      if (!points.length) continue;
      const a = anchor(points[0]),
        b = anchor(points.at(-1)!);
      const s = { ...section(child(t, "name")), group };
      s.nodes = points.length === 1 ? [a] : [a, b];
      if (points.length > 1)
        s.legs = [
          {
            a: a.id,
            b: b.id,
            pick: 0,
            paths: [
              {
                mode: "file",
                points,
                sources: points.some((p) => p.ele != null)
                  ? ["GPX 原始高程"]
                  : [],
              },
            ],
          },
        ];
      sections.push(s);
    }
  }
  if (!sections.length) throw Error("文件中没有轨迹点或路线点");
  const meta = children(root, "metadata")[0] || root;
  return {
    name: child(meta, "name") || sections[0].name || fallback,
    sections,
  };
}
const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function xmlPoint(p: Point, ele: boolean) {
  if (ele && !Number.isFinite(p.ele))
    throw Error("高程不完整，请补充高程或选择不含高程导出");
  const tag = (k: string, v?: string) =>
    v ? "<" + k + ">" + esc(v) + "</" + k + ">" : "";
  return (
    '<trkpt lat="' +
    p.lat.toFixed(10) +
    '" lon="' +
    p.lon.toFixed(10) +
    '">' +
    (ele ? tag("ele", p.ele!.toFixed(3)) : "") +
    tag("time", p.time) +
    tag("name", p.name) +
    "</trkpt>"
  );
}
export const credit: Record<Source, string> = {
  meteo: "Open-Meteo · Copernicus DEM GLO-90 (2021)",
  srtm: "OpenTopoData · NASA SRTM 30 m",
};
export function makeGPX(book: Book, ele: boolean, name = book.name) {
  const groups = new Map<string, Section[]>();
  for (const s of book.sections) {
    if (!s.nodes.length) continue;
    if (!groups.has(s.group)) groups.set(s.group, []);
    groups.get(s.group)!.push(s);
  }
  if (!groups.size) throw Error("请先添加轨迹");
  const sources = new Set(
    book.sections.flatMap((s) =>
      s.legs.flatMap((l) => l.paths[l.pick].sources),
    ),
  );
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="RidePlan" xmlns="http://www.topografix.com/GPX/1/1">',
    "<metadata><name>" +
      esc(name) +
      "</name>" +
      (ele && sources.size
        ? "<desc>" +
          esc([...sources].join(" / ")) +
          " · 原始采样，剖面平滑仅用于分析</desc>"
        : "") +
      "</metadata>",
  ];
  for (const sections of groups.values()) {
    const title = groups.size === 1 ? name : sections[0].name || name;
    parts.push("<trk><name>" + esc(title) + "</name>");
    for (const s of sections)
      for (const line of lines(s)) {
        parts.push("<trkseg>");
        for (const p of line) parts.push(xmlPoint(p, ele));
        parts.push("</trkseg>");
      }
    parts.push("</trk>");
  }
  return parts.join("\n") + "\n</gpx>";
}
export function fileName(input: string) {
  const clean = input
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\.gpx$/i, "")
    .slice(0, 120)
    .replace(/[. ]+$/, "");
  return (
    (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? "_" : "") +
    (clean || "我的路书") +
    ".gpx"
  );
}
