# 开发前调研 · 2026-12-12

以下是公开资料的能力边界。文档列出的可选字段和调用示例不等于实测成功。实测见 [测试记录](testing.md)。

## 算路和地图

|渠道|证据和决策|
|---|---|
|[Web 服务路径规划 2.0 的骑行节](https://lbs.amap.com/api/webservice/guide/api/newroute)|GET /v5/direction/bicycling，起终点为经纬顺序的高德坐标，最多 6 位小数。alternative_route=3 请求最多三个备选，实际以 route.paths 为准。用 show_fields=cost,navi,polyline 取耗时、动作和各 step 的坐标串。基础信息包括 distance、instruction、road_name、step_distance、orientation。不能保证任意 OD 都有三条，也不能保证点密度。|
|道路证据|可选 navi.walk_type 区分普通路、过街设施、阶梯 20、桥 22、隧道 23、轮渡 30 等。没返回时只能按名称或指令作提示。不能用驾车的红绿灯、路况或策略字段推断骑行通行权。无自行车专用铺装、封路、施工时效、绿荫、照度、用户行为字段。|
|[旧 Web 路径规划](https://lbs.amap.com/api/webservice/guide/api/direction) 与 [JS 1.4 Riding](https://lbs.amap.com/api/javascript-api/reference/route-search)|旧 Web 骑行接口和新版字段结构不同。旧 JS 参考列出 policy 0 综合、1 推荐、2 最快。不能把这些数字移植给 Web v5。|
|[JS API 2.0 插件](https://lbs.amap.com/api/javascript-api-v2/guide/services/navigation) 与 [插件清单](https://lbs.amap.com/api/javascript-api-v2/guide/abc/plugins-list)|确认 AMap.Riding 按起终点骑行。未验证当前版本策略与返回质量，不向其传入旧版参数。主地图选择 JS 2.0，可用[卫星图层](https://lbs.amap.com/api/jsapi-v2/example/layers/satellite)。服务端统一接 Web v5，方便明确控制字段和错误处理。无证据断言任一渠道质量更优。|
|长途|Web v5 骑行参数表没有途经点、strategy，也没有明确承诺的单次里程。[MCP](https://lbs.amap.com/api/mcp-server/summary) 和[前端工具说明](https://lbs.amap.com/api/skill/ready-to-use/summary)提到骑行 500 km，不外推为 v5 的确定边界。按真实途经点分段。超长时要求选道路锚点，不能往水域投直线中点或以直线补失败段。|
|搜索|[输入提示](https://lbs.amap.com/api/webservice/guide/api-advanced/inputtips) v3/assistant/inputtips，过滤无坐标建议。[POI 2.0](https://lbs.amap.com/api/webservice/guide/api-advanced/newpoisearch) v5/place/text，按关键词检索。[地址编码](https://lbs.amap.com/api/webservice/guide/api/georegeo) v3/geocode/geo。坐标按 GCJ-02 解释。|
|App 与网页|没有找到开放文档允许读取手机 App 已选完整路线。[PC 轨迹导入](https://amap.com/ssr/doc/track-import)是相反方向。[AmapTools](https://github.com/10D24D/AmapTools) 用户脚本拦截网页路径响应并转换格式，README 主要列驾车、公交、步行。不能以此证明骑行支持。本项目不截取网页、不访问私有接口。|

## 使用边界
[准备](https://lbs.amap.com/api/javascript-api-v2/prerequisites)和[安全代理](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)要求区分 Web 服务和 Web 端 JS Key。使用同源 /_AMapService 注入 jscode，浏览器只拿 JS Key。参见[配置](keys.md)。

[计费页](https://lbs.amap.com/pages/base_service_price)个人认证示例中基础 LBS 共享月 150,000 次，搜索类共享 5,000 次，骑行和搜索 QPS 为 3，JS 初始化月 1,500,000 次、QPS 10。未认证多项为零。[服务升级说明](https://lbs.amap.com/upgrade)涉及资格与期限，务必以当时控制台剩余量为准。不会代购、充值或开通付费。

[平台服务协议](https://lbs.amap.com/pages/terms) 3.1、3.5、4.12 对用途、存储、缓存、衍生和脱离服务下载有限制。普通 Key 只能作为调用凭证。默认仅在会话中展示高德结果，不把其路线写入持久缓存，不送外部 DEM 或导出。确有对应使用权才启用授权模式。需向平台工单核实具体使用范围。个人本机自用，勿对外提供代理或转售。

## 坐标、文件和参考工具
- [高德坐标说明](https://lbs.amap.com/faq/advisory/others/39838)和[转换接口](https://lbs.amap.com/api/javascript-api-v2/guide/transform/convertfrom)说明 GCJ-02 与 GPS 的区别。[高德说明](https://lbs.amap.com/faq/basis/location/1060046657)未提供逆转 GPS 接口。使用 [gcoord](https://github.com/hujiulong/gcoord)（MIT）近似转换，输入 BD-09 时先识别来源，再经 GCJ-02 转 WGS-84。往返误差仅说明算法一致性。边界、境外和非标准轨迹不能保证。
- [GPX 1.1](https://www.topografix.com/gpx/1/1/) 采用 WGS-84 和米。[原始 XSD](https://www.topografix.com/GPX/1/1/gpx.xsd)本地验证。保留轨迹段边界，不连接不同段，不虚构时间或运动指标。
- [gpx.studio 源码](https://github.com/gpxstudio/gpx.studio)含 gpx-rs，参考[控制点编辑](https://gpx.studio/help/toolbar/routing)和[补高程](https://gpx.studio/help/toolbar/elevation)的交互。[GraphHopper 配置](https://github.com/gpxstudio/graphhopper-config/blob/main/config.yml)涉及 Mapterhorn PMTiles。只借鉴思路，独立实现轨迹数据结构。

## 地形服务

|来源|覆盖、开销与限制|
|---|---|
|[Open-Meteo](https://open-meteo.com/en/docs/elevation-api)|全球 Copernicus GLO-90，约 90 m，最多 100 坐标。按[非商业免费条款](https://open-meteo.com/en/terms)低于每分钟 600、每小时 5,000、每日 10,000 次，保留 Open-Meteo 和 Copernicus 署名。可批量获取，默认选用。|
|[OpenTopoData](https://www.opentopodata.org/) 与 [SRTM](https://www.opentopodata.org/datasets/srtm/)|公共实例 100 点/批、1 次/秒、1,000 次/日。SRTM 约 60°N 至 56°S，覆盖中国大陆纬带，30 m 档可能缺值。可自建或选作交叉核验，不能把空值当海平面。|
|[Mapterhorn](https://mapterhorn.com/data-access/)|512 像素 Terrarium WebP 和 PMTiles，适合本地分块读取。各地源分辨率和[署名](https://mapterhorn.com/attribution/)不同，需解码和切片索引，不假定公共服务无限量。|
|[Copernicus GLO-30 / 90](https://registry.opendata.aws/copernicus-dem/)|30 m 公开版覆盖有例外，需查分块；90 m 更广。自托管适合大量长途，涉及下载、磁盘和授权标注。|

采样步长控制剖面密度，不能改善 DEM 原生分辨率。两种在线源都不能保证桥面、隧道或路基标高，短坡和陡壁需结合实骑。中国大陆可达性按本机实测记录，无法保证持续性。无高德密钥时仅对自有轨迹使用 Leaflet + [OSM 标准切片](https://operations.osmfoundation.org/policies/tiles/)，保留署名和浏览器缓存，无预取和离线下载。
