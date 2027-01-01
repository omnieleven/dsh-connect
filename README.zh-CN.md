# DSH Connect

[English](README.md) · 简体中文

**[打开公共 Web](https://omnieleven.github.io/dsh-connect/)** · [连接自己的主机](#github-pages) · [核验站点](CONTRIBUTING.zh-CN.md#github-pages)

DSH Connect 是采用 [MIT 许可](LICENSE) 的非官方自托管项目，与 DeepSeek 无隶属或背书关系。

在 DSH Desktop 左侧栏底部点「主机」，即可连接其他电脑，或让可信设备连接到本机。手机和浏览器通过 Web App 使用同一套主机选择界面。

[![部署到 Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/omnieleven/dsh-connect)

在自己的 Cloudflare 账号中[部署并激活](#部署并激活) Web 应用和中继，无需命令行或自购域名。也可[分开部署](#分开部署)或使用[自己的服务器](#自托管和直连)。DSH 仍运行在你的电脑上，远程使用时电脑需要保持在线。

**0.10.0** 将 Connect 的邀请、中继设置和设备管理整合到本机 DSH Web 的「远程连接」。请更新主机插件，使 DSH 的「退出登录」也能撤销 Connect 配对。已有中继和配对可以继续使用。[版本说明](RELEASE.zh-CN.md)

自行构建需要 Node.js 24.22.3 及以上的 24.x 版本或 26.13.1 及以上版本和 npm。Web 需要支持 Service Worker、WebSocket 的现代浏览器。配对授予完整主机操作权限，请先在隔离环境试用。

> **Desktop 用户**可从插件页安装[带作用域的 npm 组合包](DESKTOP.zh-CN.md)。GitHub Release 的原版文件包使用本地路径和手动补丁。npm 上不带作用域的 `dsh-connect` 属于另一个项目。

## 部署并激活

1. 点击上方按钮，授权连接 GitHub 或 GitLab，在自己的 Cloudflare 账号中部署项目副本。打开部署后分配的 workers.dev **正式 HTTPS 地址**。临时预览地址不适合长期使用。
2. 保持这个标签页打开。个人使用建议保留默认的「Web 应用和中继」，也可勾选「仅提供中继」。下载并妥善保管私有地址备份。注册密钥在当前浏览器生成，刷新页面后无法找回。
3. 复制**自己在本页生成**的校验值。在 Cloudflare 控制台打开该 Worker →「设置 → 变量和机密」，添加名为 `CONNECT_SETUP` 的**机密**，粘贴以 `web:` 或 `relay:` 开头的校验值并部署。激活需要该 Worker 的编辑权限。切勿把私有接入地址上传到 Cloudflare 或放进 Git。
4. 回到原标签页。若仍显示设置页，点「已部署，检查激活」。把私有接入地址粘贴到[主机上的设置](#获取私有中继接入地址)，核对后保存。手机打开 Web 应用，在「添加主机」里扫描主机生成的一次性邀请。

无需注册 Connect 账号。请留意账号中的 Workers 和 Durable Objects 用量。已用命令行部署的用户可[沿用当前地址](#获取私有中继接入地址)。已设置 `HOST_HASH` 的 Worker 请勿再添加 `CONNECT_SETUP`。

## 分开部署

大家可以使用同一个静态网站，分别连接自己的中继。激活时勾选「仅提供中继」，将 Web 站点留空，就可以在可信的 Web 应用里扫码或粘贴配对码。希望用手机系统相机打开指定站点时，再填写包含项目目录的完整 HTTPS 地址。邀请中已包含中继地址。切勿将主机的私有接入地址粘贴到公共网站。

- **只部署 Web**　运行 `npm run build` 后取 `dist/public/` 内的文件，或解压 [Releases](https://github.com/omnieleven/dsh-connect/releases/latest) 中对应的 `dsh-connect-web-<版本>.zip`。通过 HTTPS 直接提供静态文件。Cloudflare Pages 请保留 `_headers`。0.8.0 及更早的静态包需要放在站点根目录。
- **只部署中继**　激活时勾选即可关闭 Web 路由。如需彻底移除 Web 静态资源，每次 Worker **构建**时设置 `RELAY_ONLY=1`，或用命令行执行 `RELAY_ONLY=1 npm run deploy`。使用 Node 时，给构建好的 `dist/server.cjs` 设置 `RELAY_ONLY=1` 和 `HOST_HASH` 即可运行。Docker 可添加 `-e RELAY_ONLY=1`。用 `/health` 检查中继状态。

**只使用你信任的 Web 发布者及其更新。** 网页代码会处理解密后的会话和本地设备凭据。敏感主机建议使用自己控制的独立站点。更换站点或项目路径后需要重新配对。[了解安全边界](SECURITY.zh-CN.md)

### GitHub Pages

在 Desktop 选择「主机 → 连接到本机」，或在本机 DSH Web 选择「设置 → 远程连接 → DSH Connect → 生成邀请」。首次打开公共站点时点「连接主机」，扫描电脑上的二维码，或粘贴一次性配对码。邀请链接直接进入确认。配对后回访和主屏幕应用都直达 DSH。公共站点只提供 Web 客户端，主机和中继由你自己管理。

可直接查看[线上文件](https://github.com/omnieleven/dsh-connect/tree/gh-pages)。[版本清单](https://omnieleven.github.io/dsh-connect/version.json)列出了版本号、源码提交和逐文件校验值。你可以用发布的 Web ZIP 和对应标签源码[独立核验站点](CONTRIBUTING.zh-CN.md#github-pages)。

同一份客户端支持根目录和 `/dsh-connect/` 这样的项目路径。建议绑定只供这个应用使用的[已验证自定义域名](https://docs.github.com/zh/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages)。默认地址下，同一主机名的其他 Pages 项目也能访问同源浏览器存储。目录无法隔离不受信任的脚本。

## 先选择主机类型

如果只需要在另一台设备的浏览器打开同一个 DSH Web，先看 DSH 自带的「设置 → 远程连接」。当设备能安全访问主机公布的地址时，可直接用一次性登录二维码或申请配对，无需安装 Connect 或部署中继。局域网、VPN 或正确配置的 HTTPS 反向代理都可以提供可达地址。请优先使用 HTTPS，注意保护带凭据的登录链接。详见 [DSH 远程连接](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.2/packages/client/remote-connection/README.zh.md)。

需要在一个客户端切换主机、使用端到端加密，或不想公开 DSH Web 端口时，选择 Connect。它优先尝试可用的直连路径，按需使用自建中继。原生登录二维码只用于登录该 DSH 网站，Connect 的「添加主机」只接收 Connect 邀请。

- **已经在用 DeepSeek Harness Desktop**　按 [Desktop 接入指南](DESKTOP.zh-CN.md) 安装插件。接收邀请不需要配置中继。跳过独立主机命令。
- **已经在用 DSH Web**　用下方命令安装到 Web 配置，重启后在主机上打开 DSH。也可继续用原来的独立主机命令或文件包。

```sh
dsh plugin --profile web add @omnieleven/dsh-connect@0.10.0
```

### 按场景选择部署方式

| 使用场景 | 主机端 | 接收端 |
| --- | --- | --- |
| 同一可信 IPv4 子网的两台 DSH Desktop | 在「主机 → 连接到本机」开启局域网直连，无需中继或网站 | 在另一台 Desktop 粘贴一次性配对码 |
| 手机或跨网络访问 | 在本机「远程连接」或 Desktop 的插件设置接入中继 | 手机打开可信的 HTTPS Web App，在「添加主机」里扫码。Desktop 可以粘贴配对码 |
| 已有可直达的 TLS 服务器 | 将专用 WSS 路径转发到 Connect 回环监听端口，无需注册中继 | 使用 Desktop 或独立的可信 HTTPS Web App |

手机仍需网页运行客户端。只有希望系统相机扫码直接打开指定网站时，邀请才需要带上 Web App 地址。HTTPS 页面无法可靠访问局域网明文 WebSocket，浏览器会跳过仅限 Desktop 的局域网路径。

### 获取私有中继接入地址

- **本机 DSH Web**　用主机上的浏览器登录 `http://127.0.0.1:<端口>`，在「设置 → 远程连接 → DSH Connect」点「配置中继」或「编辑中继」。核对目标并保存，显示「中继在线」后即可生成邀请。仅用直连可跳过。普通浏览器登录仍可使用 DSH 自带的二维码或审批。
- **Desktop**　在「插件 → DSH Connect → 设置」填写。通过「主机 → 连接到本机」生成邀请。
- **接收设备**　只需一次性邀请。不要在公共 Web 站点、手机或远程 DSH 窗口粘贴私有地址。

使用 npm 安装时，标准 Web 配置首次保存成功后才会创建 `${DSH_HOME:-$HOME/.dsh}/profiles/web/.dsh-connect`。已有 `CONNECT_DIR` 优先，请保持原路径。切换中继前请先保存原私有地址、关闭使用该中继的客户端并撤销未使用的邀请。切换后请给每台已配对的设备发送新邀请以更新地址。主机设置只更新本机连接，已有中继部署和密钥不会随之更改。

只有**提供 DSH 服务的主机**需要这个地址。在主机上粘贴以 `dsh-relay:` 开头的完整一行，核对中继和可选的 Web 站点后确认。输入框只显示公开的中继站点。单凭公开网址无法注册主机，也无需注册 Connect 账号。

- **已有桌面主机**　在「更多选项 → 复制中继接入地址」中确认。本机进程直接写入系统剪贴板。建议关闭剪贴板历史和跨设备同步，用后清空。
- **保留着原部署目录**　沿用原来的 `CONNECT_DIR`，运行 `node manage.js relay-address --copy`。macOS 和 Windows 使用系统剪贴板工具，Linux 需要 `wl-copy`、`xclip` 或 `xsel`。没有图形界面时，可在可信的私有目录运行 `(umask 077 && set -C && node manage.js relay-address > relay-access.txt)`，安全传输文件后及时删除。命令会拒绝将私有地址直接显示在终端。
- **仍用 0.7.x**　在 macOS 原部署目录运行 `node manage.js relay-code | pbcopy`。整行旧配置码可直接粘贴到新旧插件的中继输入框。新版 `dsh-relay://` 格式需要 0.8.0 及以上插件。手头已有单独密钥时，可在「更多选项」填写。
- **首次用命令行部署**　若当前用户的默认 Desktop 配置中已安装带作用域的插件，且没有主机配置或环境覆盖，终端会提示按回车接入本机。重启 Desktop 生效。新主机有独立的身份、房间和空设备列表。也可稍后运行 `node manage.js connect-desktop`，或部署时明确指定 `npm run deploy -- --connect-desktop`。要复制地址可改用 `--copy`。非交互部署默认只显示公开入口和操作提示。

此地址长期有效，持有者可以注册主机。请勿用浏览器打开，或放入聊天、二维码、命令参数和 CI 日志。手机使用「主机 → 连接到本机」生成的一次性邀请。如果所有主机和备份都已丢失注册密钥，公开站点和服务端摘要无法找回它，需要轮换注册凭据并更新各主机。详见[安全说明](SECURITY.zh-CN.md)。

安装包校验、在线和离线兼容情况见[版本说明](RELEASE.zh-CN.md)。插件支持从本地文件安装，无需从 npm 注册表获取 Connect。

## 打开后会看到什么

浏览器直接显示 DeepSeek Harness。第一次打开时，侧栏和新对话页已经可用。在「添加主机」中扫码、从图片识别或粘贴邀请。核对指纹并确认后，DSH 才会加载工作区、会话和插件。

- 再次打开同一站点会自动连接上次成功进入的主机。主动断开后保留配对，等待手动选择。
- 在左侧栏底部点「主机」或当前电脑名，可以添加、切换或移除主机。首次点「主机」可直接粘贴配对码或邀请链接。
- 开启「恢复会话和阅读位置」后，再次打开时直接回到原生 DSH 会话。侧栏带勾的会话可离线阅读，云朵表示连上主机后自动加载正文。没有可用的本机状态时，首页提供重试入口。可以改选其他已配对主机。浏览器会按主机保存 DSH 文本草稿和工作区选择。切换会结束当前页面上的主机订阅，附件、终端连接和其他未提交状态可能丢失，请先保存。
- 桌面端从「主机 → 连接到本机」发出邀请，在插件设置中撤销授权。每次启动先使用本机，选择远端后会恢复该配对上次打开的会话。请先保存未提交的工作再切换。

## 语言和主屏幕应用

- **语言**　未连接时点「添加主机」旁的地球图标，可选择跟随浏览器、中文或 English，选择保存在当前站点。进入主机后，主机在「设置 → 通用 → 语言」中明确指定的语言优先。语言变更即时生效，未提供相应翻译时 Connect 回退至英文。命令行跟随系统语言，也可设置 `DSH_CONNECT_LANG=zh` 或 `DSH_CONNECT_LANG=en`。运行 `node manage.js --help` 查看帮助。
- **添加到主屏幕**　在 iPhone 或 iPad 上，建议先用 Safari 打开不含邀请的 HTTPS 首页，选择「分享 → 添加到主屏幕」，再从图标打开应用，扫描或粘贴未使用的邀请。Safari 和主屏应用可能独立保存配对。Chromium 可使用浏览器菜单的「安装应用」或「添加到主屏幕」。
- **本机阅读字号**　在「主机」或「设置 → 通用」中调整。自动模式下手机正文至少 16 px，代码至少 14 px，大屏跟随主机。也可以选择「跟随主机」或 14–22 px 的固定字号。在同一 Web App 中切换主机仍然有效，不改动桌面设置。保留双指缩放，手机输入框至少 16 px。
- **离线阅读**　首次配对时或在「主机 → 再次打开时」选择「恢复会话和阅读位置」，先在线打开希望保存的会话。重开后可以直接在原侧栏切换，后台重连期间最后选中的会话会继续同步。
- **边缘手势**　在独立窗口的窄屏抽屉布局中，从左边缘向右划打开会话列表，向左划收起。当前会话提供工具面板时，从右边缘向左划打开，从左边缘向右划退出全屏工具。普通浏览器保留原来的导航手势。系统占用边缘时可用 DSH 按钮。
- **返回前台**　连接正常就继续当前页面。连接丢失时保留原会话、阅读位置和输入框草稿，重新认证同一主机。恢复期间可以阅读，无法发送消息，未确认的指令不会重放。主机或插件清单改变时重新挂载。
- **唤醒时连接没有回应**　已配对的 WebSocket 连接在唤醒后 550 毫秒仍无回应时，会尝试在同一路径上建立一条临时连接。原连接先恢复就取消备用连接，备用连接通过认证且清单一致后才能接手。只有一条连接承载应用请求。探测超时为 3.5 秒。首次配对、WebRTC 不会并行重试。
- **前台使用**　页面可见时，每秒和输入前检查本地连接状态。该检查不发网络请求，页面隐藏时暂停。如果连接仍显示打开，但每 20 秒一次的心跳发出后 5 秒都没有加密回应，前台页面也会执行唤醒探测。因此，在没有网络或唤醒通知的情况下，完全无回应的连接可能过约 25 秒才被发现。
- **重新打开**　前往「主机 → 再次打开时 → 恢复会话和阅读位置」，联网读一次想要保留的会话。下次从同一入口打开，DSH 会在原生会话页恢复上次的选择。左侧栏里带勾的会话可离线阅读，带云朵的只有标题。点选后可以直接等主机连上，正文会在当前会话自动加载。连接和同步期间无法发送消息，完成后原位恢复输入。
- **多个窗口**　同一浏览器里开着同一主机的多个窗口时，以最近操作的窗口保存会话选择和阅读位置。旧窗口在后台完成重连时，会保留你在另一个窗口的选择。
- **保存范围**　默认加密保存最近 5 个标题，保留已有设备的选择。「标题和最近 5 条消息」附加当前会话末尾 5 条文字，每条最多 700 字符。「恢复会话和阅读位置」可保留最多 48 个标题和最近打开的 8 个会话的文字。每台主机合计最多 80 条消息、约 240 KiB，每条最多 16,000 字符，优先保留阅读位置附近的片段。工具记录、思考过程、附件和未提交内容不进入副本。单条会话的副本最多保留 24 小时，离线切换和滚动不会续期。「仅显示主机」清除所有主机的会话缓存。
- **恢复位置**　应用记录消息锚点和相对偏移。若原本停在末尾，会跟随最新消息。如果阅读位置较早，重连时可按 DSH 的跳转窗口请求当前会话最近 200 条消息，需要更早的内容时再通过 DSH 加载历史。同步中可以继续滚动。屏幕旋转或字体变化后会重新排版。若主机已切换、归档或删除原会话，以主机的当前状态为准。离线设备联网前无法得知远程撤销。
- **本地存储**　更新后先联网打开一次新版，等待工作区载入。首次访问、存储被清理或本地模块无法通过完整性检查时需要联网。浏览器和主屏幕应用可能使用不同存储。详见[安全说明](SECURITY.zh-CN.md)。

## 组件

| 组件 | 运行位置 | 职责 |
| --- | --- | --- |
| dsh-connect 插件 | DSH Desktop 或回环 DSH | 添加和切换主机，可选共享本机、管理设备授权和桥接请求 |
| Web 客户端 | 手机与电脑浏览器 | 启动 DSH，复用 dsh-connect 插件，负责加密、选路及网关适配 |
| 连接服务 | Cloudflare 或自有服务器 | WebSocket 会合、密文转发，可同时托管静态客户端 |

一个标签页只启动一次 DSH Web。布局、侧栏、渲染器、模块加载器和 Connect 插件常驻。未配对时，DSH 的主内容插槽显示连接操作。选定主机后，Connect 通过加密通道读取这台主机的模块清单，由 DSH 自身装配工作区、对话、设置和其他插件。切换主机保留页面和外层 UI，卸载旧主机服务并挂接新的服务。首次连接要下载模块，之后地址和内容均相同的 DSH 官方模块可以在当前标签页内复用。第三方插件按连接加载。

网页使用 DSH 发布的构建产物和少量与版本绑定的启动适配代码。网站独立部署时也要使用本项目构建的版本，单独安装主机插件无法改变上游原版网页的启动顺序。同一页面支持在上述两个 DSH 版本的主机之间切换，其他版本或未知构建会被拦截。

Desktop 和 Web App 复用 `ui/plugin.jsx` 的主机列表、`ui/trigger.jsx` 的侧栏按钮和 `ui/model.js` 的状态管理。`web/link.js` 统一处理授权、加密和选路。Desktop 保留本机的 DSH 连接，每次选择远端时在隔离环境运行本机已安装的官方界面模块。Web 和 Desktop 各自保存设备密钥。中继只转发密文，不依赖 Web App。

### 连接生命周期

1. `scripts/native.js` 打包 DSH 官方 Web 入口及常驻模块。`web/renderer.js` 在没有会话提供者时给渲染器提供空会话和默认拒绝的权限状态，`web/stable.js` 将常驻模块接到当前的配置与工作区服务。启动时，`web/core.js` 只允许与发行版固定摘要一致的官方模块在本地启动。`web/hydrate.js` 把加密索引和显示用文字交给同一套 DSH 工作区、侧栏和聊天组件。
2. 浏览器完成 Noise 握手和设备认证，优先选择直连。插件通过 DSH Connection 为这次连接创建独立的 Peer，并将已验证的设备登记到 Device Hub。主机在 `ready` 中声明 `manifest: 1`，浏览器取得加密传输的 DSH 清单与脚本完整性摘要。浏览器不请求主机的入口 HTML。
3. `web/runtime.js` 通过 `__DSH_TRANSPORT__` 和 `ctx.modules.entries.sync()` 接入主机。浏览器用 Subresource Integrity 校验清单脚本。切换主机时只复用验证过的官方脚本工厂，主机模块实例、会话和网关重新创建。DSH 的配置值会原地同步。插件代码或依赖变化时，在主机管理中重新连接。
4. 同一主机掉线时，`web/link.js` 释放旧通道和请求，`web/runtime.js` 保留已挂载的页面。设备身份、主机和插件清单通过验证后调用 DSH 的 `connection.reconnect()`。已有会话的本地显示数据由真实的会话流替换。清单不兼容则释放当前服务，按新清单启动。自动模式下，10 分钟内刚超时的路径会缩短等待，仍然先试直连。手动选择和仅直连模式使用完整等待时间。
5. 新版主机和网页通过 `history.js` 协商可选的增量传输。主机校验历史前缀或已缓存文字的 SHA-256，匹配时只传变化部分和新的状态。网页重组完整的 DSH 会话首帧，后续继续使用官方事件流。历史范围或内容不一致时整页发送。旧版主机仍可连接，使用原有完整首帧。中继无需处理明文。
6. 用户主动断开或切换时先移除消费服务的模块，再关闭传输。旧请求绑定在原连接上。浏览器按主机公钥区分会话草稿、工作区状态和终端绑定，布局及快捷键在该浏览器来源共享。同源应用之间仍须互信。

## 部署到 Cloudflare 并启动独立主机

在项目根目录执行。DSH 已安装时可跳过第一行。执行下列命令前确认你的 DSH 配置允许加载本项目的本地 Cordis 插件。

```sh
npm install -g @deepseek-ai/dsh@0.4.0-rc.2
npm ci
node manage.js init
npm run deploy
# 仅用于独立主机
npm run host
```

初始化会在 `.private/` 生成主机身份、注册凭据和补丁，请妥善备份。可为所有命令统一设置 `CONNECT_DIR` 指定独立的私有目录。相对路径基于命令运行目录，使用不同启动目录时请设置绝对路径。

macOS 可运行 deploy.command，Windows 可运行 deploy.cmd，脚本会安装依赖并启动 Cloudflare 部署。完成后另行启动主机。

部署脚本调用 Cloudflare 官方 cf CLI 登录并创建独立 Worker，包含静态页面、WebSocket 入口及 SQLite Durable Object。首次请先启用 workers.dev。多账号时可设置 CLOUDFLARE_ACCOUNT_ID。成功后自动保存地址。如果 CLI 输出格式变化，请按下文说明同时设置中继和 Web 地址。后续只需要运行 `npm run host`。使用免登录的 `npm run deploy -- --dry-run` 检查生产构建，预演仅用临时注册摘要。新部署独立生成 Worker 名称，旧安装继续沿用原名称。若使用自定义 Worker 名，请为所有部署统一设置 RELAY_NAME。Cloudflare 免费额度由账号共享，应关注请求量和 DO 持续时间，付费计划可能产生费用。

部署脚本会创建 `UPGRADES` 限流绑定、`ROOM` Durable Object 和 `HOST_HASH`。手动管理 Worker 时，为 `UPGRADES` 选择独立数字命名空间，并设置每 60 秒 60 次的简单限额。只替换旧版脚本时，会退回到每个 Worker 运行实例分别计数。详见[资源限制](SECURITY.zh-CN.md)。

使用正式域名时，在 Worker 设置中添加 Custom Domain。要同时迁移两项服务，请分别执行 `node manage.js set relay https://dsh.example.org` 和 `node manage.js set url https://dsh.example.org`，再重启主机。只改 `url` 不影响中继。默认部署使用 workers.dev，无需自购域名。后续合并部署会保留已有 HTTPS 入口。切换到纯中继时，命令行会清除与中继同址的 Web 入口，保留独立站点。

主机脚本调用 `dsh web --patch <路径> --no-open --host 127.0.0.1 --port 3080`。自定义端口用 DSH_PORT。可设置 DSH_BIN 指向可执行文件，PROJECT 指向启动目录。在没有 xdg-user-dir 的 Linux 上，初始化时设置 DOCUMENTS_DIR 为用户项目目录的绝对路径，DSH 会在其中创建自己的默认工作区。主机使用当前用户的 DSH 配置，首次需要登录 DeepSeek 或在 DSH 内设置模型凭据。

### 使用已打包的主机插件

为新独立主机接入已有中继时，在单独的项目中安装文件包，将 `CONNECT_DIR` 设为 `node_modules` 外全新私有目录的绝对路径。核对接入地址后从私有文件通过标准输入传入。已有主机沿用原目录即可。受管环境仍可使用 `RELAY_SECRET` 和 `init --relay`。

```sh
npm install ./dsh-connect-0.10.0.tgz
node node_modules/dsh-connect/manage.js init --relay-address Studio < relay-access.txt
node node_modules/dsh-connect/start.js
```

## 配对和切换

1. Desktop 插件使用「主机 → 连接到本机」。在主机上的 DSH Web 中，打开「设置 → 远程连接 → DSH Connect → 生成邀请」。如果没有原生远程连接面板，使用「设置 → DSH Connect」。CLI 运行 `node manage.js invite --no-print`，会写入 `invite.txt`，支持网页且能放入二维码的邀请还会生成 `pair.png`。
2. 在另一台设备的「添加主机」里扫码、从图片识别或粘贴配对码、原有邀请链接。核对主机指纹后确认。每个邀请默认十分钟有效，只能使用一次。重开弹窗不会再次显示原配对码。生成新邀请会使旧邀请失效。
3. 连接后在侧栏点击当前主机名，选择「添加主机」即可配对其他实例。不同浏览器、域名、无痕窗口需要各自配对。连接中断后可点击主机重新握手，未完成操作不会自动重放。
4. 在「远程连接 → 设备管理」找到以 **DSH Connect** 开头且设备公钥前缀一致的行。点「退出登录」会撤销这份配对，断开所有共用它的标签页。独立的 DSH 浏览器登录和其他配对不受影响。重启后尚未重连的设备可能只在本机的 DSH Connect 区域显示。旧配对首次重连时会自动登记，无需重新配对。
5. 也可在主机执行 `node manage.js list`、`node manage.js revoke <设备公钥>`、`node manage.js revoke invite` 或 `node manage.js revoke all` 管理授权。仅从客户端移除主机不会撤销主机端的授权。

Desktop 和各个 Web 站点独立保存设备授权。旧版的桌面快捷方式没有设备密钥，首次在 Desktop 内连接该主机需另发一次邀请。原浏览器配对不受影响。清空可选 Web 地址可执行 `node manage.js set url ''`。

已有 DSH 启动器可在执行 `npm run build` 和 `node manage.js init` 后，将生成的 `.private/plugin.yml` 作为 `dsh web --patch` 的参数。本机入口使用 HTTP 127.0.0.1。请检查 patch 中的绝对路径，移动项目后重新初始化以刷新路径。更改配置后重启 DSH。

## 从已有版本升级

要通过 DSH 的「退出登录」撤销配对，需先更新主机插件。Connect 0.9.0 及更早版本的配对可能显示为普通浏览器，退出后仍能重连。请在主机的 Connect 设置中撤销，或使用命令行。通过命令行撤销后，DSH 可能在重启前保留离线历史记录。有效授权以主机的配对清单为准。

已配对的应用会先使用本机缓存的界面，联网时在后台检查更新。更新不会强制刷新编辑器。若仍然看到旧版，待联网下载完成后关闭窗口并重新打开。旧版浏览器页面也可以在原域名打开 `/?v=0.7.3` 直接请求新版入口。请勿为了更新而清除站点数据。主屏幕应用与浏览器可能使用不同的存储空间。

保留主机的 `.private/` 目录与浏览器来源。更新源码并运行 `npm ci` 和 `npm run build`。原目录不变时可继续使用已有补丁。移动过目录时运行 `node manage.js init` 重新生成绝对路径，并保留原有 DOCUMENTS_DIR 设置。更新当前 Worker 或自托管静态站点，重启主机加载新版插件，再刷新浏览器或重新打开主屏幕应用。主机需要加载 DSH Connect 原生插件。建议在下次重启主机时同步升级插件。原来的协议和配对记录仍有效。只有一台旧主机时自动恢复，多台旧主机且没有上次记录时在 DSH 内选择一次。请在升级前保存草稿。旧版未区分主机来源的工作区缓存和草稿会保留在浏览器原位置，新版不会把它们自动分给某一台主机。

## 自托管和直连

本地测试可在初始化后运行 `npm run build && npm start`，另一个终端执行 `npm run host`。默认仅在 127.0.0.1:3000 提供 Connect。远端使用请配置可信的 HTTPS 反向代理，转发 WebSocket，并运行 `node manage.js set url https://dsh.example.org` 后重启主机。

首次在同一台机器自建 Node 服务时，在解压后的源码目录中执行下列命令，替换为自己的 HTTPS 站点。后续命令沿用同一私有目录。若在单独的服务器运行中继，只需部署公开的服务构建并从 `server.json` 取摘要设置 `HOST_HASH`。主机私有目录留在 DSH 电脑上。

```sh
npm ci
node manage.js init https://app.example.org Studio
npm run build
npm start
```

将站点根目录和 `/v1/` 下的 WebSocket 升级请求转到 Connect，保留 `Authorization` 请求头，增加长连接空闲超时并避免在日志中记录凭据。确认 `/health` 返回 `{"protocol":1}`。然后启动[装好插件的 Desktop](DESKTOP.zh-CN.md)，或在另一终端为独立主机执行 `npm run host`。

容器仅承载中继和静态页面。运行 `npm run build` 后使用以下命令。独立服务器仅需要镜像与 HOST_HASH。

```sh
docker build -t dsh-connect .
docker run --rm -p 127.0.0.1:3000:3000 -e HOST_HASH="$(node -p "require('./.private/server.json').hash")" dsh-connect
```

- Web 单独托管时，可执行 `node manage.js set url https://app.example.org/dsh-connect/` 和 `node manage.js set relay wss://relay.example.org` 分开配置。中继地址只接受站点根地址。Web 应用的目录必须能直接提供 `connect-sw.js` 和打包资源，不能使用 HTML 回退页代替它们。Service Worker 只在该目录内提供会话转发。
- 主机和中继在同机时可设 HOST_RELAY=http://127.0.0.1:3000，仅改变主机出站路径。若需 HTTPS 代理，主机另设 CONNECT_PROXY。不要代理本地 DSH 的 3080 端口。
- 使用 `node manage.js set name 名称` 更名。为已有中继的主机增加直连可使用 `node manage.js set direct wss://direct.example.org/socket`，并在启动时提供 `DIRECT_PORT`。启动和签发邀请时使用 `DIRECT_ONLY=1` 可停用中继注册并从新邀请中移除中继。
- 默认不使用第三方 STUN，可通过 `node manage.js set stun stun:stun.example.org:3478` 或 `node manage.js set rtc off` 调整。没有内置 TURN 服务。

新建**完全无中继**的主机时，请使用空的私有目录。将可信 TLS 代理的 `/socket` 路径及其 WebSocket 升级请求转发到下面的回环端口。不要公开 DSH 登录入口或 HTTP 端口。

```sh
node manage.js init --direct wss://direct.example.org/socket Studio
DIRECT_PORT=3010 npm run host
# 在另一个终端中沿用相同的 CONNECT_DIR
node manage.js invite --no-print
```

每次连接和断线恢复时，按顺序尝试已授权的 Desktop 局域网地址、配置的 WSS、经中继交换信令的 WebRTC，最后才由中继转发密文。没有配置的路径会跳过。WebRTC 仍保留信令连接。正在正常使用的连接保持原路径，不扫描局域网，不并发发送一次性邀请。旧版本明确选择的「仅直连」和「仅中继」会保留，可手动恢复自动连接。旧版「仅直连」仍可用中继交换信令。

- 修改配置后重启主机，并在地址变化时重新签发邀请。多主机可各用独立中继。共享中继时初始化其他实例需安全提供与中继匹配的 RELAY_SECRET（64 位十六进制），不同实例应使用独立目录、端口和 DSH 配置。

## 安全与限制

- 使用 noise-handshake 的 Noise IK 双向身份认证，X25519 长期密钥，ChaChaPoly 加密记录。邀请在握手后传输，浏览器固定主机公钥。中继可见路由、时序、大小和 IP。中继只保存在线路由，不接收设备或主机私钥。
- 浏览器从部署站点加载解密程序，必须信任网页发布方。主机下发的插件具有页面代码权限。本地设备密钥保存在浏览器 localStorage。不同主机共用同源存储，只连接完全互信的实例。使用独立浏览器配置隔离不同信任域。保护 .private 目录，禁止上传或提交。
- 主机插件为每次回环请求签发一次性凭据，交由 DSH 原生认证服务验证。Desktop 远端工作区支持核心会话、文件浏览和终端，不加载第三方远端界面或本机私有桌面接口。Web 客户端使用 DSH 传输钩子和 Service Worker。请求及响应在内存缓冲，单次文件建议小于 32 MiB。外部 OAuth、文件传输及真实移动设备后台恢复仍需单独验证。
- 远程 owner 可执行命令，可能读取主机凭据或另行建立访问。撤销 Connect 不能撤销此前的系统改动或其他服务上的登录。若设备失陷，停止主机，检查 DSH 原生登录与系统，轮换凭据。

## 第三方组件

客户端使用 DeepSeek Harness 发布的 MIT 许可 Web 组件。Web 构建禁用 Cordis 的动态配置表达式求值以适配内容安全策略。需要它的扩展可能不兼容。升级 DSH 版本须重新核对这一处适配和插槽契约。浏览器依赖的许可信息见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)，部署后可通过 `/licenses.txt` 访问。

## 开发与安全

详见 [开发验证](CONTRIBUTING.zh-CN.md)、[安全边界](SECURITY.zh-CN.md) 和 [版本说明](RELEASE.zh-CN.md)。
