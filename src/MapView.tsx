import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Crosshair,
  Expand,
  Focus,
  Layers,
  Minus,
  Plus,
  Shrink,
} from "lucide-react";
import { fromMap, gcj, picked, point, restricted } from "./core/model.ts";
import type { Book, Point } from "./core/model.ts";
import { palette, type Profile } from "./core/profile.ts";

export const colors = ["#087959", "#6575da", "#e67e31"];
const center = point(104.0648, 30.5728);
const latlng = (p: Point): L.LatLngTuple => [p.lat, p.lon];
const wgs = (v: L.LatLng) => point(v.lng, v.lat);
const invert = (v: any) => fromMap(point(v.getLng(), v.getLat()));
interface Props {
  book: Book;
  idx: number;
  js: string;
  fit: number;
  focus?: Point[];
  hover?: Point;
  profile: Profile;
  add: (p: Point) => void;
  move: (i: number, p: Point) => void;
  insert: (i: number, p: Point, to?: Point) => void;
  choose: (i: number, j: number) => void;
  select: (i: number) => void;
  error: (s: string) => void;
  busy: boolean;
  showClimbs: boolean;
  nodeOrder?: { marks: number[]; end: number };
}
let sdk: Promise<any> | undefined;
function loadSDK(key: string) {
  if (sdk) return sdk;
  sdk = new Promise((resolve, reject) => {
    const w = window as any;
    w._AMapSecurityConfig = { serviceHost: location.origin + "/_AMapService" };
    const script = document.createElement("script");
    script.src =
      "https://webapi.amap.com/maps?v=2.0&key=" + encodeURIComponent(key);
    script.onload = () => (w.AMap ? resolve(w.AMap) : reject());
    script.onerror = reject;
    setTimeout(() => reject(), 15000);
    document.head.appendChild(script);
  });
  return sdk;
}
function handle(
  el: HTMLDivElement,
  A: any,
  read: () => Props,
  onTile: (v: boolean) => void,
) {
  const map: any = A
    ? new A.Map(el, {
        zoom: 12,
        center: gcj(center),
        viewMode: "2D",
        resizeEnable: true,
        doubleClickZoom: false,
      })
    : L.map(el, {
        zoomControl: false,
        preferCanvas: true,
        doubleClickZoom: false,
        attributionControl: true,
      }).setView(latlng(center), 12);
  let tile: L.TileLayer | undefined, satellite: any, normal: any;
  if (!A) map.attributionControl.setPrefix(false);
  let shapes: any[] = [],
    hover: any,
    location: any,
    ignore = 0,
    dragCancel = () => {};
  const eventPoint = (e: any): Point => (A ? invert(e.lnglat) : wgs(e.latlng));
  const screen = (e: MouseEvent) => {
    const box = el.getBoundingClientRect(),
      x = e.clientX - box.left,
      y = e.clientY - box.top;
    return A
      ? invert(map.containerToLngLat(new A.Pixel(x, y)))
      : wgs(map.containerPointToLatLng([x, y]));
  };
  function dragging(value: boolean) {
    if (A) map.setStatus({ dragEnable: value });
    else value ? map.dragging.enable() : map.dragging.disable();
  }
  function mark(p: Point, html: string, size: number, move?: number) {
    const icon =
      '<div class="pin ' +
      (move != null ? "grab" : "") +
      '" style="width:' +
      size +
      "px;height:" +
      size +
      'px">' +
      html +
      "</div>";
    const m = A
      ? new A.Marker({
          position: gcj(p),
          content: icon,
          offset: new A.Pixel(-size / 2, -size / 2),
          draggable: move != null,
          zIndex: 120,
          bubble: false,
        })
      : L.marker(latlng(p), {
          icon: L.divIcon({
            className: "mapPin",
            html: icon,
            iconSize: [size, size],
          }),
          draggable: move != null,
          keyboard: false,
        });
    if (A) map.add(m);
    else m.addTo(map);
    if (move != null)
      m.on("dragend", () => {
        ignore = Date.now() + 250;
        const target = A ? invert(m.getPosition()) : wgs(m.getLatLng());
        if (A) m.setPosition(gcj(p));
        else m.setLatLng(latlng(p));
        if (!read().busy) read().move(move, target);
      });
    return m;
  }
  const remove = (m: any) => {
    if (m) A ? map.remove(m) : map.removeLayer(m);
  };
  function drag(i: number, p: Point) {
    if (read().busy) return;
    dragging(false);
    el.style.cursor = "grabbing";
    let temp: any, first: MouseEvent | undefined;
    const update = (e: MouseEvent) => {
      first ??= e;
      if (!temp) temp = mark(screen(e), "<b>+</b>", 24);
      if (A) temp.setPosition(gcj(screen(e)));
      else temp.setLatLng(latlng(screen(e)));
    };
    const end = (e: MouseEvent) => {
      dragCancel();
      ignore = Date.now() + 300;
      const r = el.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        return;
      const to = screen(e);
      const firstPixel = A
        ? map.lngLatToContainer(gcj(p))
        : map.latLngToContainerPoint(latlng(p));
      const distance = Math.hypot(
        firstPixel.x - (e.clientX - r.left),
        firstPixel.y - (e.clientY - r.top),
      );
      read().insert(i, p, first && distance > 5 ? to : undefined);
    };
    dragCancel = () => {
      dragging(true);
      el.style.cursor = "";
      remove(temp);
      window.removeEventListener("mouseup", end);
      window.removeEventListener("mousemove", update);
      window.removeEventListener("blur", dragCancel);
      dragCancel = () => {};
    };
    window.addEventListener("mousemove", update);
    window.addEventListener("mouseup", end);
    window.addEventListener("blur", dragCancel);
  }
  function stroke(
    points: Point[],
    color: string,
    width: number,
    z: number,
    action?: number | (() => void),
    opacity = 1,
  ) {
    if (points.length < 2) return;
    const m = A
      ? new A.Polyline({
          path: points.map(gcj),
          strokeColor: color,
          strokeWeight: width,
          strokeOpacity: opacity,
          lineJoin: "round",
          lineCap: "round",
          zIndex: z,
          bubble: false,
          cursor: typeof action === "number" ? "grab" : "pointer",
        })
      : L.polyline(points.map(latlng), {
          weight: width,
          color,
          opacity,
          smoothFactor: 1,
          interactive: action != null,
          bubblingMouseEvents: false,
        });
    if (A) map.add(m);
    else m.addTo(map);
    shapes.push(m);
    if (typeof action === "function")
      m.on("click", () => {
        ignore = Date.now() + 200;
        action();
      });
    if (typeof action === "number")
      m.on("mousedown", (e: any) => {
        if (e.originalEvent?.button > 0) return;
        drag(action, eventPoint(e));
      });
  }
  map.on("click", (e: any) => {
    if (Date.now() > ignore && !read().busy) read().add(eventPoint(e));
  });
  const resize = new ResizeObserver(() => {
    if (A) map.resize?.();
    else map.invalidateSize();
  });
  resize.observe(el);
  function fit(ps: Point[]) {
    if (!ps.length) return;
    if (A) {
      if (ps.length === 1) map.setZoomAndCenter(15, gcj(ps[0]));
      else {
        const path = new A.Polyline({ path: ps.map(gcj) });
        map.setFitView([path], true, [80, 65, 65, 65], 17);
      }
    } else
      map.fitBounds(L.latLngBounds(ps.map(latlng)), {
        padding: [55, 65],
        maxZoom: ps.length === 1 ? 15 : 17,
        animate: false,
      });
  }
  return {
    paint() {
      shapes.forEach(remove);
      shapes = [];
      const { book, idx, profile, showClimbs } = read();
      if (!A) {
        const hide = book.sections.some(restricted);
        if (hide && tile) {
          remove(tile);
          tile = undefined;
        }
        if (!hide && !tile) {
          tile = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
          });
          tile.on("tileerror", () => onTile(false));
          tile.on("tileload", () => onTile(true));
          tile.addTo(map);
        }
      }
      const s = book.sections[idx];
      book.sections.forEach((other, k) => {
        if (k !== idx)
          other.legs.forEach((l) =>
            stroke(picked(l).points, "#677993", 5, 30, () => read().select(k)),
          );
      });
      s.legs.forEach((l, i) =>
        l.paths.forEach((p, j) => {
          if (l.pick !== j)
            stroke(
              p.points,
              colors[j % 3],
              5,
              35,
              () => read().choose(i, j),
              0.82,
            );
        }),
      );
      s.legs.forEach((l) =>
        stroke(picked(l).points, "white", 9, 38, undefined, 0.9),
      );
      s.legs.forEach((l, i) =>
        stroke(picked(l).points, colors[l.pick % 3], 5, 40, i),
      );
      if (showClimbs)
        for (const c of profile.climbs)
          stroke(
            profile.samples.slice(c.a, c.b + 1).map((v) => v.p),
            palette[c.level],
            6,
            41,
          );
      s.nodes.forEach((n, i) => {
        const order = read().nodeOrder;
        const index = order?.marks[i] ?? i,
          end = order?.end ?? s.nodes.length - 1;
        shapes.push(
          mark(
            n.p,
            '<b class="' +
              (index === 0 ? "origin" : index === end ? "finish" : "via") +
              '">' +
              (index === 0 ? "起" : index === end ? "终" : index) +
              "</b>",
            29,
            i,
          ),
        );
      });
    },
    fit,
    zoom: (i: number) =>
      A ? map.setZoom(map.getZoom() + i) : map.setZoom(map.getZoom() + i),
    satellite(active: boolean) {
      if (!A) return;
      normal ??= map.getLayers();
      satellite ??= [new A.TileLayer.Satellite(), new A.TileLayer.RoadNet()];
      map.setLayers(active ? satellite : normal);
    },
    sync(p?: Point) {
      remove(hover);
      hover = p ? mark(p, "<i></i>", 17) : undefined;
    },
    locate(p: Point) {
      remove(location);
      location = mark(p, '<i class="blue"></i>', 18);
      fit([p]);
    },
    destroy() {
      dragCancel();
      resize.disconnect();
      A ? map.destroy() : map.remove();
    },
  };
}
export default function MapView(props: Props) {
  const root = useRef<HTMLDivElement>(null),
    ref = useRef<ReturnType<typeof handle> | null>(null),
    latest = useRef(props);
  latest.current = props;
  const [state, setState] = useState("loading"),
    [tiles, setTiles] = useState(true),
    [sat, setSat] = useState(false),
    [full, setFull] = useState(false);
  const fit = () =>
    ref.current?.fit(
      latest.current.book.sections.flatMap((s) => [
        ...s.nodes.map((n) => n.p),
        ...s.legs.flatMap((l) => picked(l).points),
      ]),
    );
  useEffect(() => {
    let active = true;
    async function init() {
      let A;
      if (props.js)
        try {
          A = await loadSDK(props.js);
        } catch {
          if (active)
            props.error(
              "高德底图加载失败，请检查 JS Key、域名和网络。暂用备用视图",
            );
        }
      if (!active) return;
      try {
        ref.current = handle(root.current!, A, () => latest.current, setTiles);
      } catch {
        props.error("地图初始化失败，请检查配置并刷新页面");
        return;
      }
      setState(A ? "amap" : "leaflet");
      ref.current.paint();
      fit();
    }
    init();
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => {
      active = false;
      document.removeEventListener("fullscreenchange", change);
      ref.current?.destroy();
      ref.current = null;
    };
  }, [props.js]);
  useEffect(
    () => ref.current?.paint(),
    [props.book, props.idx, props.profile, props.showClimbs, props.busy],
  );
  useEffect(() => fit(), [props.fit]);
  useEffect(() => {
    if (props.focus) ref.current?.fit(props.focus);
  }, [props.focus]);
  useEffect(() => ref.current?.sync(props.hover), [props.hover]);
  function locate() {
    if (!navigator.geolocation) return props.error("浏览器不支持定位");
    navigator.geolocation.getCurrentPosition(
      (v) => ref.current?.locate(point(v.coords.longitude, v.coords.latitude)),
      () => props.error("定位失败，请检查系统定位和浏览器授权"),
      { timeout: 12000 },
    );
  }
  const bare = state === "leaflet" && props.book.sections.some(restricted);
  return (
    <>
      <div className="map" ref={root} />
      <div className="maptools panel">
        {state === "amap" && (
          <button
            title="卫星图"
            className={sat ? "selected" : ""}
            onClick={() => {
              ref.current?.satellite(!sat);
              setSat(!sat);
            }}
          >
            <Layers />
          </button>
        )}
        <button
          title="全屏"
          onClick={() =>
            full
              ? document.exitFullscreen()
              : document.querySelector(".app")?.requestFullscreen()
          }
        >
          {full ? <Shrink /> : <Expand />}
        </button>
        <button
          title="查看整条路线"
          disabled={!props.book.sections.some((s) => s.nodes.length)}
          onClick={fit}
        >
          <Focus />
        </button>
        <button title="定位到当前位置" onClick={locate}>
          <Crosshair />
        </button>
        <hr />
        <button title="放大" onClick={() => ref.current?.zoom(1)}>
          <Plus />
        </button>
        <button title="缩小" onClick={() => ref.current?.zoom(-1)}>
          <Minus />
        </button>
      </div>
      {(state === "loading" || bare || (state === "leaflet" && !tiles)) && (
        <div className="mapmsg">
          {bare
            ? "高德数据视图 · 配置 JS Key 后显示底图"
            : state === "loading"
              ? "正在载入地图…"
              : "底图未加载 · 请检查网络，当前仍可编辑轨迹"}
        </div>
      )}
    </>
  );
}
