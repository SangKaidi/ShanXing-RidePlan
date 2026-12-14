# 山行路书 1.2.0 安卓公开版

## 安装与配置

[下载公开版 APK](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-1.2.0-public.apk) · [17 步高德申请与激活图解](../docs/activation.md) · [离线工具包](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-Setup.zip)

将公开版 APK 传到自己的安卓手机，从系统文件管理器打开并安装。最低 Android 8.0，需要新版 Android System WebView 或 Chrome。首次安装若系统要求，仅给本次打开文件的应用授予安装权限，用后可关闭。无需电脑、局域网、Node 服务或手机浏览器。请保持手机联网。

**配置由你自己掌握。** 使用默认 BRouter 模式可跳过高德配置。要用高德可直接在设置中填入自己的 Key，也可将自己的 .sx1 文件传到手机，点右上角设置 → 导入激活文件，输入离线工具同一次生成的 16 位激活码。成功后替换已有配置。激活码只解密该文件，丢失时重新生成一对。请勿共享任何配置材料。

## 在手机上保存骑行路线

1. 选择算路服务。手机没有密钥时默认使用 **BRouter · 公路车**，地图和地点来自 OpenStreetMap。首次访问公网服务可能比较慢，覆盖和国内连通性因地区而异。
2. 直接点“起点”或“终点”输入中文地名、道路或地址。点“搜索”后选择地点。也能输入 WGS-84 十进制“经度,纬度”。地图上默认依次选起点和终点，点输入框右侧的图钉可以指定或重选任一点。拖动圆点可微调。定位只在点右侧定位按钮后请求。
3. 需要绕行时先加途经点。点“规划公路车路线”或“规划高德骑行路线”。也可在右上角设置里开启本次自动规划，选齐后会发出请求。分段结果可逐段选择返回的候选方案。编辑时只要两个相邻端点都未变化就复用原来的方案。
4. 对于自有或已获相应授权的路线，核对路线和接口吸附偏移提示，点“保存所选路线 GPX”。需要海拔时可点“补充真实高程”。缺海拔又只需要轨迹时，勾选“导出不带高程的 GPX”。点击“校验并保存到手机”，在系统选择器中选“下载”等目录并确认。文件是 WGS-84 GPX 1.1。保存时不会重新算路。手机端不自动保存历史，退出或清空前请先导出。
5. “导入”可以查看自己的 GPX。道路通行需自己复核，尤其注意路口、隧道、施工、高架、阶梯、长距离接缝与折返。地表高程不一定对应桥面或隧道高度。

## 高德骑行

- 在[高德开放平台应用管理](https://console.amap.com/dev/key/app)创建个人应用。先检查所需服务是否可开通、调用限制、授权范围和免费额度。不要开启收费套餐或自动计费。
- 在右上角设置里点 **在手机上配置高德 Key**。第一项填 **Web 服务** 类型的 Key，供[高德地点搜索及骑行路线](https://lbs.amap.com/api/webservice/guide/api/newroute)使用。显示高德底图还需 **Web 端（JS API）** 类型 Key 和配套安全密钥，分别填入第二、三项。安卓 SDK 类型 Key 不适用于这三个输入框。
- 仅配置 Web 服务时能请求骑行路线，涉及高德数据的视图只画轨迹。可先选好地图上的起终点，也可用输入框旁的图钉单独选点。需要看实际高德底图时请完成 JS 配置并重新打开应用。受限 Key 要先核对 IP、签名或域名要求。手机网络可能改变出口 IP。页面使用内置资源的虚拟来源 `https://appassets.androidplatform.net`，并非个人持有的公网域名。若控制台要求自有域名或固定出口，请优先向高德确认可用接入方案。
- 保存后选择 **高德骑行**。手机使用 HTTPS 调用高德 v5 自行车路径规划，申请最多三条方案，显示实际返回数。没有用步行或驾车替代。候选仅供本次使用。普通 Key 不自动包含保存服务数据、离线使用或发送到第三方高程服务的权利。按[高德服务协议](https://lbs.amap.com/pages/terms)第 3.5、4.12 条先确认对应使用权，取得相应授权后才能在导出页勾选确认。此项声明本身不产生授权。
- 只有起点和终点时可点 **去高德导航**，通过[官方路径规划链接](https://lbs.amap.com/api/uri-api/guide/travel/route)请求打开高德骑行。手机需安装支持骑行的高德地图，部分系统可能先打开浏览器。跳转不要求个人 Web 服务 Key。高德会按两点重新计算，可能给出不同的道路。应用无法读取高德 App 中的私有轨迹。GPX 保存的是山行路书里选择的路线。
- 没有高德 Key 时，BRouter 使用 fastbike 和 OpenStreetMap 数据独立算路。可用它直接保存 GPX。该文件的路线来源是 BRouter。在未配置 Key 的高德页输入名称时也会明确提示使用 Photon 搜索。

## 隐私与使用边界

- 仅个人使用。已填写的 Key 在设备上用 Android Keystore 加密，清除密钥可在配置对话框完成。Web 服务 Key 和 JS 安全密钥由原生代码处理。JS Key 用于加载地图脚本。请勿把凭据发到聊天、截图或分享给他人。
- 选中的服务会接收必要的搜索词、路线坐标或地图区域。公网服务包括 [Photon](https://github.com/komoot/photon)、[BRouter](https://github.com/abrensch/brouter)、[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 和可选的 [Open-Meteo 海拔接口](https://open-meteo.com/en/docs/elevation-api)。高程查询会把所选轨迹的采样坐标发往 Open-Meteo。无后台定位、联系人或全盘存储权限。
- 应用内每天限制高德 Web 服务 150 次，BRouter、Photon 各 60 次，高程 2500 批次。重试也计数。实际配额以账号和各服务规定为准。公网服务没有可用性保证。单段直线超过 450 公里请加途经点。导入单个 GPX 最大 16 MB。没有实现桌面端全部编辑和历史功能。
- 本版本已验证 APK 签名、压缩包结构、离线生成与 Java 解密、移动触屏页面和模拟高德响应。未在本次公开版测试中使用真实高德账号。未完成 Android 真机安装、原生激活窗口、系统文件选择器、定位或高德 App 唤起。详见[测试记录](../docs/testing.md)。

## 开发与复现

Windows 安装 Node 24、JDK 17、Android SDK platform 35 和 build-tools 35.0.0，设置 JAVA_HOME 与 ANDROID_HOME。在项目根目录执行下列命令。

```powershell
npm.cmd ci
.\android\build.ps1
node android/check-setup.mjs
node android/test.mjs
node android/test.mjs --live
```

默认生成 android/build/ShanXing.apk。脚本用本机独立签名，默认写入未纳入版本管理的 android/private 目录。妥善备份自己的签名材料，勿随安装包或源码发布。自行构建使用不同签名时不能直接覆盖已安装版本，卸载前请先保存文件。触屏测试使用 Edge 和模拟的安卓消息通道。check-setup 使用随机输入测试离线生成、Java 解密和模拟文件导入。只有 test.mjs --live 会发出公开测试数据的真实 Photon、OSM 与 BRouter 请求，高德响应始终模拟。
