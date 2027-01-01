# 开发与验证

[English](CONTRIBUTING.md) · 简体中文

使用 Node.js 24.22.3 及以上的 24.x 版本或 26.13.1 及以上版本，并安装 npm，在全新源码目录运行以下命令。Cloudflare 构建预演使用一次性注册摘要，无需登录，也不会创建或读取主机目录。

```sh
npm ci
npm test
npm audit
npm run deploy -- --dry-run
npm run test:worker
npm run check:release
```

Worker 测试在随机回环端口上启动 Miniflare，使用临时凭据，再对自托管 Node 服务运行相同的测试。发布检查在有 Git 的情况下扫描已跟踪文件，同时核对 npm 包文件清单、已生成的 Worker 包和公开静态目录，排查私有路径、常见凭据及过期资源。分发前仍应核对实际交付的压缩包。

## 浏览器测试

验证主页按钮的部署流程时，在全新源码目录运行 `npm ci`，再执行 `npx --no-install cf build`、`npx --no-install cf deploy --prebuilt --dry-run` 和 `npm run test:setup`。设置 `RELAY_ONLY=1` 后重复验证精简版 Worker。激活测试使用本地 Worker、模拟的控制台配置变更和测试剪贴板，无需 Cloudflare 凭据。

单独运行 `npm run test:browser -- scripts/split-test.js`，可用同一个静态站点、两个独立浏览器配置和两台各自使用纯中继的主机，验证邀请链接、二维码、WebSocket 目标、消息回复、刷新恢复和静态站点收到的请求。这两项浏览器测试都可以设置 `TEST_ENGINE=webkit` 使用 Playwright WebKit。

安装匹配版本的 DSH 和 Chromium 浏览器。测试优先使用 CHROMIUM 指定的可执行文件，其次从 PATH 中查找，最后使用 Playwright 安装的浏览器。dsh 不在 PATH 时，用 DSH_BIN 指定可执行文件。通过共享目录使用 Playwright 浏览器时，设置 PLAYWRIGHT_BROWSERS_PATH 为该目录的绝对路径。

```sh
npm install -g @deepseek-ai/dsh@0.4.0-rc.2
npm run test:browser
```

也可指定测试子集。

```sh
npm run test:browser -- scripts/app-test.js scripts/language-test.js scripts/continuity-test.js
```

测试会在临时目录为两个真实 DSH 实例创建独立的用户目录、工作区、身份和回环端口。覆盖配对、WebSocket 直连、WebRTC、加密中继、无刷新切换、脚本复用、草稿隔离、版本不匹配、取消、授权撤销和旧地址失效。应用测试验证安装清单、图标解码、双语切换、安全区、模拟键盘、后台事件和断网恢复。重新打开测试覆盖独立应用手势和排除项、断网启动、本地加密记录、重连流量和清理。Chromium 用 CDP 发送触摸输入，WebKit 和 Firefox 使用模拟事件。系统手势优先级仍需 iOS 与 Android 真机验证。

在应用内测试 0.4.0-rc.2 和 rc.1 互连时，将两个可执行文件分别指定为 `DSH_BIN` 和 `SECOND_DESKTOP_DSH_BIN`。运行 `node scripts/e2e.js scripts/desktop-session-test.js` 后交换路径复测。

旧版 Web 归档的混合版本测试将 `DSH_BIN` 和 `SECOND_DSH_BIN` 分别设为官方 0.4.0-rc.1 和 0.3.0-rc.5 的可执行文件路径，运行 `node scripts/e2e.js switch-test.js`，交换路径后再运行。安装 Playwright 对应浏览器及系统依赖后，可在构建完成后执行 `TEST_ENGINE=webkit node scripts/e2e.js scripts/library-test.js scripts/resume-test.js scripts/continuity-test.js`，改用 `firefox` 测试 Gecko。

用 `npm run test:browser -- scripts/session-test.js` 测试手机端新建会话。测试在独立的两台临时主机上使用本地固定回复模型，从有消息的会话开始，验证新建、发送、离线恢复、切换主机和重新打开。默认模拟主屏幕应用。设置 `TEST_WEB_MODE=browser` 可模拟普通网页，设置 `TEST_ENGINE=webkit` 可改用 WebKit。交换 `DSH_BIN` 和 `SECOND_DSH_BIN` 可反向验证两个版本。模拟无法代替 iPhone 真机测试。

单独运行底层测试脚本可能签发邀请、撤销设备或修改 DSH 设置。请通过上述命令运行，确保变更只发生在临时配置中。不需要外部模型账号或 API 密钥。

构建后运行 `TEST_ENGINE=webkit node scripts/e2e.js plugin-test.js`，验证本机中继配置、原生设备列表和两个标签页同时注销。环境支持时使用 WebRTC。测试使用隔离的临时凭据和中继。

## UI 修改与 DSH 升级

- 在 `ui/messages.js` 同时添加中英文词条，保持命名占位符一致。插件使用 DSH 的语言插槽。传输与状态模型使用独立于语言的标识。保留用户输入的设备和主机名。
- 所有 DSH 客户端包锁定相同版本。检查 `web/releases.js` 和 `scripts/native.js` 的发布标识与启动流程、`web/renderer.js` 和 `web/stable.js` 的服务契约、`web/runtime.js` 的模块加载、完整性校验和释放顺序，以及 `web/storage.js` 的主机存储隔离。同步更新第三方许可声明。
- 修改 Web 启动地址、作用域、Service Worker 或虚拟地址时，用真实旧配对做升级测试。不要将邀请或认证响应写入 Cache Storage。验证预览过期、认证拒绝、移除主机和更改预览偏好。
- 共享 UI 放在 `ui/`。新配置应补充测试与中英文指南。要打入插件包的文件需在 package.json 中逐一列出。不要提交凭据、私有主机状态、个人域名、本机路径和含有个人信息的截图。

## 分发前检查

在完整的干净检出目录运行 `npm run check:release -- --history --deny-file /path/outside/checkout/deny.txt`。把私有域名、用户和设备名、环境标识、部署名等每项一行放在项目外的私有文本文件里。不要将敏感凭据或该文件提交到项目。历史检查会覆盖引用和所有 Git 对象，包括不可达对象。还需复查实际导出的源码、插件包和 Web 构建内容，并将下载文件与发布的校验值进行比对。

## 校验启动模块

分别全新安装官方 0.4.0-rc.2、0.4.0-rc.1 和 0.3.0-rc.5。运行 `node scripts/check-native.js PATH_A PATH_B PATH_C`，三个参数指向各自的 `node_modules/@deepseek-ai` 目录。脚本直接读取发布的浏览器包。引入新版本时先审查服务接口、消息锚点、插件插槽、源码映射尾注和启动模块列表。在线范围来自 `package.json` 的 `engines.dsh`。只有通过审查的构建才加入 `web/releases.js` 的 `reviewedReleases`，再加 `--write` 重新生成离线摘要。不要从运行中的主机生成可信摘要。

校验 Desktop 时，先核对官方安装包并在独立于用户数据的位置提取内置模块。分别传入每个版本的 `@deepseek-ai` 目录。

```sh
node scripts/check-native.js NPM_A NPM_B NPM_C --mac-arm64 DESKTOP_A --mac-arm64 DESKTOP_B --mac-arm64 DESKTOP_C
```

脚本逐一对比对应版本的 Desktop 和 npm 内容，只接受自动生成的 CSS 前缀一一替换，同时验证组合脚本、压缩缓存和拒绝混合构建的行为。写入摘要时提供全部四组文件。浏览器运行时始终按精确字节校验。

## 恢复性能

使用 `npm run test:browser -- scripts/reading-test.js` 在两台临时主机间验证自动字号、跟随主机、离线调整、主机切换和重连。窄屏测试覆盖 320 px、22 px 正文、长标题、长链接、代码、列表、键盘视口变化、阅读位置和大屏布局。安装匹配的 Playwright WebKit 后，可用 `TEST_ENGINE=webkit` 运行会话测试。系统行为另需真机检查。

`npm run test:browser -- scripts/library-test.js` 会导入七条合成会话，断网前只打开其中两条，验证清空 Cache Storage 后离线启动、冷启动与后台断线时的侧栏切换、再次断网启动和同步过程中断线再连接。测试会比对连接前后的会话服务和原生滚动容器。最后在浏览器联网时延迟主机首次回复，测量首个本地会话的显示时间，并验证认证前可在侧栏切换。

用 `npm run test:browser -- scripts/paging-test.js` 导入 116 轮对话，从靠近开头的位置离线阅读，滚动后重连并再次离线启动。自动分页、跳转加载和插件重新排版后都应保留阅读位置。

用 `npm run test:browser -- scripts/continuity-test.js` 将合成的多轮对话导入临时 DSH，不请求模型。测试覆盖连接探测、断线后保留草稿与输入框、两次离线启动、继续滚动、两种历史增量和撤销。可在 Performance API 中查看 `dsh-connect:` 前缀的 `boot`、`cache-index`、`cache-verified`、`cache-modules`、`cached`、`cache-position`、`dial`、`socket`、`handshake`、`authorized`、`manifest`、`modules`、`plugins`、`generation`、`history`、`restored`、`live` 与 `resumed`。这些标记仅在页面本地记录时间，不含会话标识。新连接可用时，当前历史仍可能正在传输，应单独测量。

测试还会分别延迟两个连接的响应，验证原连接迟到和失效时都只有一条通道接手应用流量。标记 `probe-slow`、`probe-kept` 和 `probe-replaced` 分别表示等待回应、保留原连接与备用连接接手。

## GitHub Pages

[公共 Web](https://omnieleven.github.io/dsh-connect/) 通过 HTTPS 从 [`gh-pages` 分支](https://github.com/omnieleven/dsh-connect/tree/gh-pages)根目录发布。[线上清单](https://omnieleven.github.io/dsh-connect/version.json)列出了对应的源码提交。核验时应与独立构建的结果比较。

公共站点将发行包中的 `welcome.html` 原样作为 `index.html`，并逐个复制另外 13 个运行文件。首次加载只有介绍页、图标和应用清单。点「连接主机」后才会加载带完整性校验的 DSH 资源。自托管和离线启动继续使用直接入口。两种入口共用主机选择、配对、会话和传输代码。

执行 `TEST_WEB_MODE=pages npm run test:browser -- scripts/split-test.js`，模拟没有根路径回退和自定义响应头的项目站点。设置 `TEST_ENGINE=webkit` 可用 WebKit 复测。公共站点建议使用独立主机名。同源的其他 Pages 项目能够访问浏览器凭据。

只核验线上版本时，在 [Public Web](https://github.com/omnieleven/dsh-connect/actions/workflows/pages.yml) 中填写已部署的标签，留空 `deploy_sha256`，勾选 `audit_live`。核验任务会从 GitHub 读取站点网址，并将线上文件与对应标签的全新构建结果逐一比较。

**从分支发布**

1. 运行 [Public Web](.github/workflows/pages.yml)，只填写标签。按下方步骤独立构建，确认 Web ZIP 与清单的校验值和 Release、Public Web 的构建摘要一致。
2. 在独立、干净的发布分支检出目录中，只放入准备好的站点文件和空的 `.nojekyll`。审查差异后正常推送，等待 Pages 部署完成，再核验线上网址。
3. 为了让完整 Git 历史检查能识别已发布的图标和生成脚本，在 `scripts/release-safety.js` 的 `publishedSites` 中记录审查过的清单。分别用 `git hash-object version.json` 和 `openssl dgst -sha256 -binary version.json | openssl base64` 取得两个值。

**以 GitHub Actions 为发布源**

1. 到「Settings → Pages」选择 GitHub Actions。先验证专用域名，再配置 DNS，开启强制 HTTPS。将 `github-pages` 部署环境限制到默认分支，并保护工作流变更。
2. 在默认分支手动运行 [Public Web](.github/workflows/pages.yml)，指定已正式发布的稳定版标签。将 `deploy_sha256` 留空可仅验证。在摘要中核对源码提交、Web ZIP 校验值和独立生成的 `version.json` 校验值。
3. 在 `deploy_sha256` 中填入已核对的 **Web ZIP** 校验值，才会发布这个版本。只有发布产物的任务有部署权限。站点包含压缩包里的 14 个公开文件和 `version.json`，不含中继健康检查文件、其他托管平台的配置、凭据或激活代码。需要回退时，用已审计且兼容项目目录的旧版本重复此流程。

独立核验时，检出对应的发布标签，执行 `npm ci --ignore-scripts` 和 `npm run build`。在单独目录放好发布的 Web ZIP 和 `SHA256SUMS`。从干净的标签检出目录执行下列命令。`TAG` 是发布标签，`SITE` 是最终的 HTTPS 地址。第一个命令的输出目录必须是新目录，用它打印的 `manifest_sha256` 作为第二个命令的 `MANIFEST_SHA256`。

```sh
python3 .github/pages/verify.py prepare "$TAG" ../assets ../reviewed-site
python3 .github/pages/verify.py audit "$SITE" "$MANIFEST_SHA256"
```

可将结果与 Release 和 Public Web 两次构建的任务摘要交叉核对。线上核验会检查入口、静态文件和浏览器实际使用的带版本号网址。结果只涵盖本次请求，无法保证未来的响应或其他浏览器收到的内容。0.8.0 及更早版本仅适用于站点根目录，此工作流会拒绝发布这些版本。

## GitHub Release

在软件包和锁文件中设置相同版本。更新 `.github/release/notes.md`，以 `# DSH Connect v主版本.次版本.修订号` 开头。

**Release** 工作流在拉取请求中以只读权限预演构建和浏览器测试。公开发布前会针对实际标签重新执行。构建任务先检查源码，测试 Worker 和自建中继，再打包插件、源码 ZIP、静态 Web ZIP 和 `SHA256SUMS`。两个浏览器任务分别下载这批附件，核对构建任务提供的清单摘要，并将 Web ZIP 中的每个文件与干净构建的结果逐字节比较。

每次测试都在临时目录中创建一份独立的浏览器配置。升级和回退时完全退出浏览器，再用同一份配置启动。浏览器先在回环地址加载已发布的 Web ZIP（WebKit 用 0.7.3，Chromium 用 0.7.0），配对临时主机，导入已有消息的会话，然后在原地址切换到候选 ZIP。macOS 上的 WebKit 模拟主屏幕应用，Linux 上的 Chromium 模拟浏览器标签页，两组测试交换 0.3 与 0.4 主机的顺序。每次点击必须只向当前主机请求一次，打开返回的会话，并收到该主机本地测试模型的首条回复。随后检查刷新、切换主机、保留设备配对，以及回退后读取新旧对话。测试全程保留站点数据。旧版 ZIP 的 SHA-256 已固定。分叉仓库缺少旧版附件时，可以将仓库变量 `BASELINE_REPOSITORY` 设为上游的 `所有者/仓库名`。

如需复现，在对应提交的干净检出目录中，按上文配置 `DSH_BIN` 与 `SECOND_DSH_BIN`，分别从 0.7.3 和 0.7.0 Release 下载 Web ZIP。打包时使用新的输出目录。也可以将 Actions 产物解压到该目录，再执行最后两条命令。

```sh
npm ci --ignore-scripts
npm run build
export PLAYWRIGHT_BROWSERS_PATH="$PWD/../browsers"
node node_modules/playwright-core/cli.js install chromium webkit
python3 .github/release/package.py v0.10.0 ../assets
(cd ../assets && sha256sum -c SHA256SUMS)
TEST_ENGINE=webkit TEST_WEB_MODE=standalone npm run test:web-archive -- ../dsh-connect-web-0.7.3.zip ../assets
first="$DSH_BIN"
TEST_ENGINE=chromium TEST_WEB_MODE=browser DSH_BIN="$SECOND_DSH_BIN" SECOND_DSH_BIN="$first" npm run test:web-archive -- ../dsh-connect-web-0.7.0.zip ../assets
```

审查完成后推送对应的 Git 标签。两项浏览器测试都通过后，有写入权限的发布任务才会启动。它核对标签和文件，上传到草稿，再从 GitHub 下载核验，通过后才公开。此流程不会部署站点或发布到 npm。

重试支持这些测试的已有标签时，在默认分支选择 **Actions → Release → Run workflow**。填写已审核的 `SHA256SUMS` 的 SHA-256 可以要求逐字节一致。重试不会覆盖已发布的附件。草稿或文件不匹配时会停止发布。

## Desktop 首次启用回归

仅使用临时密钥。分别测试两种私有地址格式和普通网址，后者单独使用时无法授权注册。在已配置的本机 Desktop 上验证复制、取消和剪贴板不可用的情况。确保私有地址不会进入页面文本、浏览器存储、配对内容、日志和安装包。用新旧 Worker 绑定和 Node 中继验证限流，确保已有会话和已授权主机仍可使用。

在隔离配置中通过官方第三方插件入口安装带作用域的压缩包。分别测试全新安装和从 0.7.3 升级。「立即启用」后应只有一个「主机」入口和一个可选中继输入框。打开主机列表不得启动局域网监听或生成邀请。用模拟数据验证同一私有子网内的双 Desktop 配对、重启、添加临时中继、更新配对不重复授权，再关闭局域网验证自动恢复。确认远端设备不能分享本机。运行 `node scripts/e2e.js scripts/route-test.js scripts/desktop-session-test.js` 覆盖免中继网页扫码和仅中继的桌面内会话。另行验证原生安装和窗口。

`npm test` 在独立进程测试本机鉴权、并发注册、断开与文件保护。npm 分发流程还使用 `.github/npm/check-desktop.mjs` 检查实际安装的主机入口和已编译客户端在桌面来源下的插槽注册。该检查使用模拟的 DSH 服务，桌面交互仍需单独验证。

## npm 分发

GitHub 安装包为已有的文件依赖保留原模块名。npm 上的不带作用域同名包属于其他项目，请勿通过该名称从注册表安装。**npm bundle** 工作流根据仓库所有者和已审核的 GitHub 安装包构建带作用域的新包。组合包内的补丁指向本地模块，保留原 DSH 客户端标识，不依赖注册表上的同名包。

1. 在 **Actions → npm bundle** 选择默认分支，输入已发布的标签，留空 `publish_sha256`。下载并检查生成的包和校验文件。两个 Web 配置任务验证安装、组合包启用、卸载和用户补丁保留。此运行没有 npm 发布权限。
2. 在该包的 npm 设置中为当前仓库配置 [Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)，工作流文件名填 `publish.yml`。流程无需指定 GitHub Environment 或保存 npm 令牌。若首次创建包需要先发布，可由该作用域所有者核对身份及校验值后，在已登录的环境执行 `npm publish ./OWNER-dsh-connect-VERSION.tgz --access public --ignore-scripts`，替换为已验证的带作用域安装包。不要向他人发送令牌或一次性验证码。
3. 使用可信发布时，在同一工作流的 `publish_sha256` 中填入带作用域安装包的完整 SHA-256。仅最后的发布任务能申请 OIDC 令牌。摘要不匹配时停止，发布后核对注册表完整性信息。相同版本内容一致时跳过重复发布。

npm 发布后可通过完整的带作用域包名安装。DSH 的「发现」读取单独配置的插件索引，是否收录取决于所用索引。
