# 从登录高德到激活山行路书

适用于 **山行路书公开版 1.2.0**。准备一台安卓手机和一台自己信任的电脑。无需编程、找人代办或向作者发送资料。

**高德提供 Key，山行路书的离线工具生成 16 位激活码。** 这个码只解锁同一次生成的 `.sx1` 文件。每个人都用自己的高德账号和调用额度。

[下载安卓 APK](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-1.2.0-public.apk)　·　[下载电脑工具 ZIP](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-Setup.zip)　·　[返回项目首页](../README.md)

| 我想做什么 | 该怎么走 |
| --- | --- |
| 先试骑行规划和 GPX | 安装 APK，使用默认的 BRouter 公路车模式，可跳过整篇教程 |
| 使用高德搜索和骑行 | 完成第 1 至 7 步，再跳到第 10 步，后两栏都留空 |
| 同时显示高德底图 | 按 1 至 17 步完成，两种 Key 在同一个高德应用中创建 |
| 只有安卓手机 | 在手机浏览器完成第 1 至 9 步，必要时切换「桌面版网站」。再看[手机直接填写](#手机直接填写) |
| 已经拿到自己的 Key | 直接打开[离线工具](#offline) |

> **先保护好自己的账号。** 登录、验证身份和创建 Key 只在高德官方页面完成。请勿把短信验证码、登录二维码、完整 Key、安全密钥、激活码或配置文件贴到群聊、评论和 GitHub Issues。所有服务的可用范围和费用以你的账号为准。仅个人学习测试时请遵守[高德服务协议](https://lbs.amap.com/pages/terms)，如需上线运营或商用请先核实授权。

## 第一部分　在高德开放平台申请

### 1　登录高德网站

在浏览器打开[高德开放平台](https://lbs.amap.com/)，右上角点 **登录**。已经有高德账号就用自己的账号，按高德显示的方式完成验证。没有账号点右侧蓝色 **注册**。若右上角已显示头像，点 **控制台**。

![高德开放平台顶部，登录在控制台与注册之间](images/amap-login.png)

也可以解压电脑工具包，双击 `Start.html`，点第一张卡片的「登录控制台」。每次完成官网操作后回到这个标签页继续。

<img src="images/start-1.png" alt="电脑工具里的登录与注册入口" width="580">

### 2　注册成为开发者

打开[控制台](https://console.amap.com/)。如果高德提示还没有开发者身份，点[注册成为开发者](https://console.amap.com/dev/id)。进入过开发者控制台的用户可以直接检查第 3 步。

![高德官方文档中蓝色的注册成为开发者链接](images/amap-signup.png)

### 3　完成个人认证并核对权限

以本人学习或测试为例，选择 **个人认证开发者**，按提示填写本人姓名、手机、邮箱等资料，在官方页面完成要求的验证。如果显示已被认证，请先找回原账号。具体材料和验证方式由高德决定。参考[高德个人与企业认证说明](https://lbs.amap.com/faq/account/certification/39670)。

回到[账号权限](https://console.amap.com/dev/user/permission)，查看地点搜索、骑行路径规划和 JS API 的可用状态、剩余额度及调用频率。若页面要求额外授权或付费，请先核实用途和价格。本教程不需要你开启自动扣费。

<img src="images/start-2.png" alt="开始申请页面的账号权限和认证说明按钮" width="580">

### 4　找到「我的应用」

进入[高德控制台](https://console.amap.com/)，左侧依次点 **应用管理 → 我的应用**。也可以[直达我的应用](https://console.amap.com/dev/key/app)。登录后请确认是自己的账号。参考图使用官方示例账号，菜单位置可能有变化。

![控制台首页左侧的应用管理](https://a.amap.com/lbs/static/img/doc/doc_1678173844853_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/webservice/create-project-and-key)

### 5　创建一个应用

在「我的应用」右上角点 **创建新应用**，填写便于自己识别的名称，例如「我的骑行路书」。应用类型按实际用途选择出行或导航相关类别。若要求用途说明，可如实写「个人学习测试自行车路线规划」。核对后点 **创建**，确认列表里出现了新应用。已有同用途应用可以继续用它。

![我的应用页面右上角的新建入口和创建表单](https://a.amap.com/lbs/static/img/doc/doc_1703042764021_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/webservice/create-project-and-key)

### 6　添加第一个 Key，选择 Web 服务

找到刚创建的那一行，点右侧 **添加 Key**。名称可填「骑行算路」，服务平台选择 **Web 服务**。手机安装的是安卓软件，但这里使用的是高德 Web 服务接口。不要选 Android 平台或 Web 端 JS API。

- 如果显示 IP 白名单，请阅读旁边说明。它限制发起请求的公网出口，手机流量和 Wi-Fi 的出口可能变化。不要填路由器内网地址或陌生人的 IP。
- 控制台允许留空时，留空会减少访问限制。请自行权衡风险，给本项目单独建 Key，关注用量。若要求固定 IP、额外签名或其他条件，请先核实是否满足。应用不支持 Web 服务数字签名。
- 阅读高德列出的服务协议和隐私政策，本人同意后再勾选并点 **提交**。

![添加 Key 表单里选中 Web 服务，注意图中的红箭头](https://a.amap.com/lbs/static/img/doc/doc_1703043390715_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/webservice/create-project-and-key)

### 7　找到用于骑行算路的 Key

展开新应用，找到服务平台为 **Web 服务** 的那一行。看 **Key** 这一列，点复制按钮或按页面要求验证后复制。它将填入离线工具第一栏。先记住这行的位置，无需把值贴到文档或聊天里。

只需要搜索和算路时，跳到第 10 步。缺少 JS 配置时，高德结果可能只显示轨迹。

![Web 服务行的 Key 列，图中内容已模糊](https://a.amap.com/lbs/static/img/doc/doc_1703043498898_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/webservice/create-project-and-key)

### 8　添加第二个 Key，选择 Web 端（JS API）

仍在**刚才的应用**里再点一次 **添加 Key**。名称可填「骑行底图」，服务平台选 **Web 端（JS API）**。按页面提示处理域名白名单。阅读并同意相关条款后提交。

安卓公开版的内置页面使用虚拟来源 `https://appassets.androidplatform.net`。若平台允许并要求填写匹配的主机名，按规则核对 `appassets.androidplatform.net`。这是共享的 WebView 虚拟域名，不能证明是你自己的域名或仅限这一款 App。若要求验证自有域名，请先向高德咨询，也可暂时只配 Web 服务。Windows 本机版另见[桌面配置](keys.md)。

![第二次添加 Key 选择 Web 端 JS API](https://a.amap.com/lbs/static/img/doc/doc_1678174018216_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/javascript-api-v2/prerequisites)

### 9　找到底图 Key 和配套的安全密钥

找到服务平台为 **Web 端（JS API）** 的行，核对 **Key** 和 **安全密钥** 两列。二者必须来自**同一行**。需要查看完整值时只在高德官网按要求验证。看不到安全密钥时，请核对平台类型和账号权限，暂时将第二、三栏一起留空也可以。

![JS API 行中的 Key 和安全密钥两列](https://a.amap.com/lbs/static/img/doc/doc_1678174104638_d2b5c.png)

[查看高德官方原图和说明](https://lbs.amap.com/api/javascript-api-v2/prerequisites)

| 离线工具和手机的输入顺序 | 在哪一行 | 复制哪一列 | 用途 |
| --- | --- | --- | --- |
| ① Web 服务 Key | 骑行算路 · Web 服务 | Key | 搜地点、规划骑行 |
| ② Web 端 JS Key | 骑行底图 · Web 端（JS API） | Key | 加载地图 |
| ③ JS 安全密钥 | 与第 ② 项同一行 | 安全密钥 | 配合底图使用 |

<img src="images/start-3.png" alt="工具中可重新进入我的应用和两份高德官方说明" width="580">

<a id="offline"></a>

## 第二部分　在电脑上生成自己的激活码

### 10　解压并打开离线工具

从本项目 [Releases](https://github.com/SangKaidi/ShanXing-RidePlan/releases/tag/v1.2.0) 下载 **[ShanXing-Setup.zip](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-Setup.zip)**，选择「全部解压」。双击 `Start.html`，点最下方的 **打开离线生成工具**。也可用新版 Chrome 或 Edge 直接打开同目录的 `ShanXing-Setup.html`。

<img src="images/start-4.png" alt="开始申请页底部打开离线生成工具按钮" width="580">

确认地址栏显示本机文件，通常以 `file:///` 开头。工具不需要登录，生成过程可以断网。**不要在别人发来的在线生成网站里输入 Key。**

<img src="images/setup-open.png" alt="打开本地生成工具后的三个空白输入框" width="480">

### 11　按顺序粘贴，点「生成激活码和配置文件」

在高德控制台和本地工具之间切换，每次复制一项就粘贴到对应框。粘贴后会显示圆点。按上表核对顺序，确保没有带入名称、引号和等号。只填第一栏时，第二、三栏同时留空。如果浏览器提示保存密码，建议拒绝。

<img src="images/setup-filled.png" alt="三栏都已用模拟值填写，点下方绿色按钮" width="480">

### 12　保留四组字符，下载配套文件

绿色区域显示的是 **16 位个人激活码**，每组 4 位。下图用圆点遮住了示例。保持这一页打开，点绿色 **下载 ShanXing-xxxxxx.sx1**，记住本次文件名。重新生成时，文件名和码都会改变。

用数据线把这一个 `.sx1` 文件复制到自己手机的 **Download（下载）** 目录。请分开保管激活码和文件。若只在自己的手机浏览器上操作且能正常下载，可直接使用本机下载目录。

<img src="images/setup-ready.png" alt="上方显示本次激活码，下方下载同一份 sx1 文件" width="480">

## 第三部分　在安卓手机上启用

### 13　安装公开版，打开右上角设置

用安卓手机打开[本项目发布页](https://github.com/SangKaidi/ShanXing-RidePlan/releases/tag/v1.2.0)，在 **Assets** 下点 **[ShanXing-1.2.0-public.apk](https://github.com/SangKaidi/ShanXing-RidePlan/releases/download/v1.2.0/ShanXing-1.2.0-public.apk)**，下载完成后打开安装包。系统若提示安装来源，请先确认文件和来源。仅按需为当前来源临时允许安装，安装完可关闭该权限。系统要求 Android 8.0 或更新版本及较新的 Android System WebView。

打开 **山行路书公开版**，点右上角橙框标出的设置图标。旁边的「导入」用于 GPX 文件。

<img src="images/phone-menu.png" alt="最右边框出的设置图标" width="395">

### 14　点「导入激活文件」，选刚刚下载的文件

点绿色按钮，在系统文件选择器里打开 **下载 / Download**，点第 12 步同名的 `.sx1`。请勿选择 APK、ZIP、HTML 或 GPX。若列表只显示图片，从侧栏切到内部存储或下载目录。不要在文件管理器里直接双击激活文件。

<img src="images/phone-import.png" alt="设置面板中绿色的导入激活文件按钮" width="395">

### 15　输入本次的 16 位激活码

照着电脑上仍然打开的页面输入四组字符，空格和大小写不影响识别，再点 **激活**。这里无需输入高德的账号密码、短信验证码或 32 位 Key。导入成功后将替换手机中原有的高德配置，失败会保留原配置。

<img src="images/phone-pin.png" alt="选中文件后输入配套的激活码，再点击激活" width="395">

### 16　检查配置状态

重新进入设置，看到 **骑行与搜索　已配置** 即表示已保存在手机。若填写了三项，**JS 地图** 也应显示已配置。只填一项时，JS 地图仍为「待配置」属于预期。此处显示本机保存状态，下一步才会实际请求高德。

<img src="images/phone-done.png" alt="两项均已配置的示例状态" width="395">

### 17　用附近两个地点试一次

返回主页面，选择 **高德骑行**。点起点，输入地名并点选正确的搜索结果。用同样的方法选择附近的终点。也能点输入框右侧图钉在地图上选点。点 **规划高德骑行路线**，看到候选路线和距离后再核对地图。成功后可在电脑点「清空本页」，清理不需要的配置副本和剪贴板记录。日常骑行只需手机联网。

<img src="images/phone-amap.png" alt="高德骑行模式中的起点、终点和规划按钮" width="395">

想把路线导出 GPX，请先看[手机使用和授权说明](../android/README.md)。普通 Key 和激活码都不会授予高德路线保存、离线使用、转发给高程服务或导出的权利。只想直接制作 GPX 可以独立选择 **BRouter · 公路车**。两种服务可能规划出不同的路线。

## 手机直接填写

仅有手机时，完成高德申请后，打开 **右上角设置 → 在手机上配置高德 Key**，点下图中白色按钮。按第 9 步表格把第一项或全部三项复制进去，点 **保存**。已有配置时留空会保留旧值。如果要完全移除，请在同一窗口点 **清除密钥** 并确认。之后按第 16、17 步验证，无需生成或输入激活码。

<img src="images/phone-import.png" alt="第二个白色按钮为在手机上配置高德 Key" width="395">

## 常见问题

| 遇到的情况 | 可以怎么做 |
| --- | --- |
| 忘了激活码或关掉电脑页面 | 工具不会保留激活码。回高德控制台取自己的 Key，重新生成一对文件和码。已成功配置的手机不需要再次激活 |
| 文件和激活码不匹配 | 核对文件名与电脑上下载按钮，尤其是下载过多次的时候。保留原扩展名并重新传输 |
| 拿到手的只有一串 32 位字符 | 回控制台看服务平台列和列名，单凭长度无法区分三项。它们都不填进 16 位激活框 |
| 地图有了却无法搜索 | 先查 Web 服务 Key、账户权限和剩余额度。核对 IP 白名单及签名设置 |
| 能算路但没有底图 | 核对两项 JS 配置是否同一行、域名限制和网络。保存后关掉 App 再打开 |
| 提示平台类型或配额错误 | 对照[官方错误码](https://lbs.amap.com/api/webservice/guide/tools/info/)，核对账号服务状态。不要连续反复提交 |
| Key 或配置意外公开 | 立即在高德控制台停用或重置相关凭据，核对调用情况，替换手机上的配置。删帖无法使已复制的凭据失效 |

## 图片来源与隐私

登录入口来自[高德公开文档](https://lbs.amap.com/api/webservice/create-project-and-key)未登录页面的局部预览。控制台示例引用高德官方的 [Web 服务](https://lbs.amap.com/api/webservice/create-project-and-key) 和 [JS API](https://lbs.amap.com/api/javascript-api-v2/prerequisites) 教程截图，若网络无法显示图片可打开图下的原文。认证步骤展示本工具的官方入口。账号验证、实名表单、安装和系统文件选择窗口因账号或设备不同，图中只展示进入这些操作的入口。未拍摄实际用户的登录二维码、身份信息或密钥。

山行工具截图来自本地文件。手机页面来自公开版安装包资源的触屏预览，导入结果由测试程序模拟。图中配置均为测试数据，激活码已遮盖。详细验证范围见[测试记录](testing.md)。
