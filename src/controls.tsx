import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Download,
  LoaderCircle,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { api, type Config } from "./api.ts";
import { defaults } from "./core/profile.ts";
import { type Place } from "./core/amap.ts";
import { fromString, type Point, type Source } from "./core/model.ts";
export const initial = {
  source: "meteo" as Source,
  spacing: 20,
  speed: 25,
  autoDEM: true,
  dark: false,
  rules: defaults,
};
export type Prefs = typeof initial;
export function Settings({
  config,
  c,
  set,
  notice,
}: {
  config: Config;
  c: Prefs;
  set: (p: Prefs) => void;
  notice: (s: string) => void;
}) {
  const [v, update] = useState(c),
    r = v.rules;
  const num = (
    name: string,
    n: number,
    min: number,
    max: number,
    on: (v: number) => void,
  ) => (
    <label key={name}>
      {name}
      <input
        type="number"
        required
        min={min}
        max={max}
        step="any"
        value={n || ""}
        onChange={(e) => on(+e.target.value)}
      />
    </label>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!r.levels.every((n, i) => i === 0 || n > r.levels[i - 1]))
          return notice("等级阈值必须严格递增");
        set(v);
      }}
    >
      <div className="row">
        <strong>高德服务</strong>
        <a target="_blank" href="https://console.amap.com/dev/key/app">
          申请 Key ↗
        </a>
      </div>
      <p className="tip">
        JS 地图{config.js ? "已配置" : "未配置"}　·　Web 服务
        {config.web ? "已配置" : "未配置"}　·　数据授权模式
        {config.licensed ? "开" : "关"}
      </p>
      <details>
        <summary>查看 Key 配置和数据使用说明</summary>
        <p className="note">
          将 .env.example 复制为 .env，填写 AMAP_WEB_KEY（Web
          服务）、AMAP_JS_KEY（Web 端）和
          AMAP_JS_SECURITY_CODE（安全密钥）后刷新网页。请核对个人配额，详见
          docs/keys.md。普通 Key
          不包含脱离服务使用的许可。高德结果默认仅在线查看，保存、查询外部高程及导出需取得相应授权。
          <a href="https://lbs.amap.com/pages/terms" target="_blank">
            平台协议 ↗
          </a>
        </p>
      </details>
      <h4>骑行与海拔</h4>
      <div className="formgrid">
        {num("巡航速度 km/h", v.speed, 1, 90, (speed) =>
          update({ ...v, speed }),
        )}
        {num("采样间距 m", v.spacing, 5, 500, (spacing) =>
          update({ ...v, spacing }),
        )}
      </div>
      <label>
        高程服务
        <select
          value={v.source}
          onChange={(e) => update({ ...v, source: e.target.value as Source })}
        >
          <option value="meteo">Open-Meteo · Copernicus GLO-90</option>
          <option value="srtm">OpenTopoData · SRTM 30 m</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={v.autoDEM}
          onChange={(e) => update({ ...v, autoDEM: e.target.checked })}
        />
        新绘路段自动联网查询海拔
      </label>
      <p className="note">
        查询会向所选服务发送 WGS-84
        坐标并在本机缓存。采样间距不等于地形分辨率。导入不会自动查询。
        <button
          type="button"
          className="link"
          onClick={() =>
            api("clear", {})
              .then(() => notice("已清除本地高程缓存"))
              .catch((e) => notice(e.message))
          }
        >
          清除高程缓存
        </button>
      </p>
      <details>
        <summary>爬坡识别与分级</summary>
        <div className="formgrid">
          {(["minLength", "minGrade", "minGain", "dip"] as const).map((k, i) =>
            num(
              ["最短长度 m", "最小均坡 %", "最低净升 m", "下坡容忍 m"][i],
              r[k],
              0.1,
              100000,
              (n) => update({ ...v, rules: { ...r, [k]: n } }),
            ),
          )}
        </div>
        <p className="note">
          按长度（米）× 平均坡度（百分数值）分级。低于第一阈值为 4 级。
        </p>
        <div className="formgrid">
          {r.levels.map((n, i) =>
            num(
              ["3 级", "2 级", "1 级", "HC"][i] + " 起分",
              n,
              1,
              10000000,
              (x) =>
                update({ ...v, rules: { ...r, levels: r.levels.with(i, x) } }),
            ),
          )}
        </div>
      </details>
      <label className="check">
        <input
          type="checkbox"
          checked={v.dark}
          onChange={(e) => update({ ...v, dark: e.target.checked })}
        />
        深色界面
      </label>
      <button type="submit" className="primary wide">
        应用设置
      </button>
    </form>
  );
}
export function Finder({
  web,
  add,
  busy,
}: {
  web: boolean;
  add: (p: Point, label?: string, amap?: boolean) => void;
  busy: boolean;
}) {
  const [q, setQ] = useState(""),
    [crs, setCrs] = useState<"WGS84" | "BD09" | "GCJ02">("WGS84"),
    [places, list] = useState<Place[]>([]),
    [error, warn] = useState(""),
    [loading, wait] = useState(false),
    [sent, submit] = useState(0);
  const numeric = /^[\d+.-]+[,，\s]/.test(q.trim());
  useEffect(() => {
    const abort = new AbortController();
    list([]);
    warn("");
    wait(false);
    if (!q.trim() || numeric || !web) return;
    const t = setTimeout(
      async () => {
        wait(true);
        try {
          const result = await api<Place[]>(
            "search",
            { q, full: sent > 0 },
            abort.signal,
          );
          if (!abort.signal.aborted) {
            list(result);
            if (!result.length)
              warn(sent ? "未找到有坐标的地点" : "按回车搜索完整地点或地址");
          }
        } catch (e) {
          if (!abort.signal.aborted) warn((e as Error).message);
        } finally {
          if (!abort.signal.aborted) wait(false);
        }
      },
      sent ? 0 : 500,
    );
    return () => {
      clearTimeout(t);
      abort.abort();
    };
  }, [q, sent, web, numeric]);
  function choose(p: Point, label?: string, amap = false) {
    add(p, label, amap);
    setQ("");
    submit(0);
  }
  return (
    <div className="finder">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!q.trim()) return;
          if (numeric)
            try {
              choose(fromString(q, crs));
            } catch (e) {
              warn((e as Error).message);
            }
          else if (web) submit((n) => n + 1);
          else warn("搜索地点需要高德 Web 服务 Key。可输入经度,纬度");
        }}
      >
        <Search />
        <input
          aria-label="搜索地点"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            submit(0);
          }}
          placeholder="搜索地点、道路或输入经纬度"
          disabled={busy}
        />
        {loading ? (
          <LoaderCircle className="spin" />
        ) : (
          q && (
            <>
              <button title="清空" type="button" onClick={() => setQ("")}>
                <X />
              </button>
              <button title="检索或添加">
                <ArrowRight />
              </button>
            </>
          )
        )}
      </form>
      {numeric && (
        <select
          value={crs}
          aria-label="输入坐标系"
          onChange={(e) => setCrs(e.target.value as typeof crs)}
        >
          <option value="WGS84">WGS-84 · GPS</option>
          <option value="GCJ02">GCJ-02 · 高德</option>
          <option value="BD09">BD-09 · 百度</option>
        </select>
      )}
      {error && <p className="warn">{error}</p>}
      {!!places.length && (
        <div className="results panel">
          {places.map((p, i) => (
            <button key={i} onClick={() => choose(p.p, p.label, true)}>
              <MapPin />
              <span>
                {p.label}
                <small>{p.address}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function ExportForm({
  name,
  missing,
  save,
  busy,
  count,
}: {
  name: string;
  missing: number;
  count: number;
  busy: boolean;
  save: (title: string, file: string, ele: boolean) => void;
}) {
  const [title, setTitle] = useState(name),
    [file, setFile] = useState(name),
    [omit, skip] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) save(title.trim(), file, !omit);
      }}
    >
      <p className="tip">
        GPX 1.1　·　WGS-84　·　{count.toLocaleString()} 个轨迹点
      </p>
      <label>
        路书名称
        <input
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        文件名
        <input
          required
          maxLength={124}
          value={file}
          onChange={(e) => setFile(e.target.value)}
        />
      </label>
      {missing > 0 && (
        <p className="warn">
          有 {missing} 个点缺少海拔，请先补充高程，或主动选择去掉全部高程。
        </p>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={omit}
          onChange={(e) => skip(e.target.checked)}
        />
        导出不含高程的版本
      </label>
      <p className="note">
        保留轨迹点与分段。下载前在本机按官方 XML Schema 验证。
      </p>
      <button
        className="primary wide"
        disabled={busy || (!!missing && !omit) || !title.trim()}
      >
        <Download />
        验证并下载 GPX
      </button>
    </form>
  );
}
