# 山行路书

**在安卓手机上选起终点，比较骑行路线，把选中的轨迹保存为 GPX。** 支持地名搜索、地图选点、途经点、爬坡分析与 GPX 导入。安装后由手机直接联网，骑行时不需要电脑。

**[下载安卓公开版 1.2.0](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-1.2.0-public.apk)**　·　**[高德申请和激活图文教程](docs/activation.md)**　·　**[下载离线激活工具](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-Setup.zip)**

Android 8.0 及以上　·　[版本说明与 SHA-256 校验](https://github.com/SangKaidi/ShanXing-RidePlan/releases/tag/v1.2.0)　·　[Windows 本机版](docs/windows.md)

## 第一次使用

1. 在安卓手机上下载安装包，打开「山行路书公开版」。先选 **BRouter · 公路车**，无需 Key。
2. 点起点和终点输入地名，再点选搜索结果。也可以点右侧图钉，在地图上选点。需要绕行时添加途经点。
3. 点 **规划公路车路线**。核对道路与接缝后，点 **保存所选路线 GPX**。可以补高程，或勾选不带高程。点 **校验并保存到手机**，选择下载目录。

<img src="docs/images/phone-start.png" alt="BRouter 免 Key 规划" width="385"> <img src="docs/images/phone-amap.png" alt="配置后选择高德骑行" width="385">

## 什么时候需要高德 Key

| 想使用的功能 | 需要准备的东西 |
| --- | --- |
| BRouter 公路车路线、导入个人 GPX | 安装包和网络 |
| 使用高德地点搜索、获取高德骑行候选 | 自己的 **Web 服务 Key** |
| 同时显示高德地图 | 再添加 **Web 端（JS API）Key** 和同一行的 **安全密钥** |
| 从起终点跳转到高德导航 | 安装支持骑行的高德地图，按两点重新规划 |

每个人都可以自己配置。**公开安装包没有内置高德 Key、激活码或个人配置。** 无需找作者申请，项目没有发码服务器。

- **只有手机**　按[申请图解](docs/activation.md)创建自己的 Key，打开「设置 → 在手机上配置高德 Key」直接填写即可。
- **有电脑**　下载并解压[工具包](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-Setup.zip)，打开 `Start.html`。离线工具在本机生成一份加密的 `.sx1` 文件和 16 位激活码。手机「设置 → 导入激活文件」选文件后输入配套的码。

**转发时只分享[本项目地址](https://github.com/SangKaidi/ShanXing-RidePlan)或[发布页](https://github.com/SangKaidi/ShanXing-RidePlan/releases/latest)。** 请分开保管自己的文件与激活码，勿上传密钥、配置、个人轨迹和未遮挡的后台截图。

## 骑行前请留意

- 本项目是独立的个人学习与测试工具。使用高德前请核实[账号权限与额度](https://console.amap.com/dev/user/permission)和[高德服务协议](https://lbs.amap.com/pages/terms)。普通 Key 和激活码不会授予下载或外部使用高德数据的权利。处理和导出高德路线需要相应授权。
- 高德 App 会重新算路，结果可能与山行路书不同。软件无法读取高德 App 内的私有轨迹。保存的是当前选中并有权使用的路书。
- BRouter、Photon 和 OpenStreetMap 为独立的公网服务，实际覆盖和可用性因地区而异。搜索词、选点和地图范围会发送给相应服务。补充高程会把采样点发送给所选高程服务。出发前请自行核实禁行、隧道、路况和施工信息。
- 公开版已验证签名、配置加解密和移动页面交互。尚未完成安卓真机安装与系统集成测试。详见[测试结果](docs/testing.md)。

## 使用与开发文档

[安卓使用和构建](android/README.md) · [Windows 安装](docs/windows.md) · [桌面版设置](docs/keys.md) · [架构](docs/architecture.md) · [功能进度](docs/features.md) · [已知限制](docs/limitations.md) · [开发约定](AGENTS.md)

地图与路线数据源包括 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、[BRouter](https://github.com/abrensch/brouter)、[Photon](https://github.com/komoot/photon)、[高德开放平台](https://lbs.amap.com/) 和 [Open-Meteo](https://open-meteo.com/en/docs/elevation-api)。
