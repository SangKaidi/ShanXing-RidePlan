# 高德 Key 与授权

安卓手机请用[手机图文教程](activation.md)。下文的环境变量、地址和开关仅用于 Windows 服务。

1. 在[高德开放平台](https://lbs.amap.com/api/javascript-api-v2/prerequisites)注册并完成开发者认证。进入[应用管理](https://console.amap.com/dev/key/app)，为这份本地应用创建应用。先检查剩余免费额度、QPS 和可用 API。不要启用付费包、自动续费或超额计费。
2. 添加 **Web 服务** 类型的 Key，对应 AMAP_WEB_KEY。用于服务端搜索和自行车路径规划。配置 IP 白名单时应使用高德看到的公网出口 IP。当前没有实现可选的 Web 服务数字签名，启用签名校验的 Key 需要另行接入。
3. 添加 **Web 端（JS API）** 类型的 Key，填入 AMAP_JS_KEY，把同时生成的安全密钥填入 AMAP_JS_SECURITY_CODE。若设置域名白名单，按控制台要求允许实际本机访问地址 127.0.0.1。不同类型的 Key 不能混用。
4. 在项目根目录复制 .env.example 为 .env，建议在资源管理器启用扩展名显示，避免 .env.txt。保留每行变量名和等号，只在等号右侧填值。也可以在 PowerShell 执行以下命令，不会覆盖已有配置。

```powershell
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
notepad.exe .env
```

5. 保存文件后刷新浏览器，服务会重新读取密钥。若更改 PORT 则需重启。浏览器设置页只显示配置状态。JS Key 是前端公开标识，安全密钥由本机同源代理注入。Web 服务 Key 和安全密钥不应发到聊天、截图、Git、网页输入框或 VITE_ 变量里。浏览器只配置了 Web 服务时可以搜索和算路，高德数据视图没有底图。只有 JS 凭据时能看高德地图，不能使用 Web 搜索与骑行。
6. 用一组短途在地图上检查。若报错，参考[高德错误码](https://lbs.amap.com/api/webservice/guide/tools/info/)。10001 检查 Key，10005/10006 检查 IP 或域名，10009 检查平台类型，10021 为并发限制，20801–20803 先核实道路位置再分段。

## 离线使用与外部高程
[高德服务协议](https://lbs.amap.com/pages/terms)第 3.5、4.12 条对缓存、拷贝、下载等有明确边界。普通开发 Key 不能证明具有服务数据脱离平台使用的权利。请向平台提交工单，说明个人骑行、将选中路线坐标转换为 WGS-84、发送至所选 DEM、保存本机、导出 GPX、导入其他工具的具体需要，确认允许的范围。上述行为均获相应授权后，才将 AMAP_DATA_LICENSED 设为 true，重启并重新规划。该配置是本机用途声明，不会向高德申请或授予权利。默认 false，高德结果及其反转、裁切、混合路书仅用于本次在线查看。导入个人 GPX、独立手绘不依赖该开关。

AMAP_DAILY_LIMIT 默认 200，按本机北京时间日期累计 REST 尝试（含重试），存于 .cache/local.sqlite。它不覆盖 JS SDK、其他电脑、其他应用或其他账户用量。个人额度与平台结算以控制台为准。
