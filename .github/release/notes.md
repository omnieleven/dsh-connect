# DSH Connect v0.7.0

> **Install the verified .tgz from this release.** The unscoped name `dsh-connect` on npm belongs to a different project. Use a local file path when adding the plugin to DSH.

DSH Connect lets you open a trusted DeepSeek Harness host in the DSH Web UI. Choose the host inside DSH. Automatic mode tries direct connections before falling back to an end-to-end encrypted relay. You can host the relay on Cloudflare or your own server.

- **Return to a conversation.** Under **My hosts → On reopen → Chats & reading positions**, enable text caching and visit the chats you want to keep. The next launch at the same origin can restore the DSH sidebar, the selected chat and its reading position while reconnecting. A check mark means text is available locally. A cloud means the text will load from the host. Sending waits for the live session.
- **Control local data.** By default this device retains five recent titles. Text caching is optional and encrypted per paired host. Up to eight chats share a limit of 80 messages and about 240 KiB per host. Saved text expires within 24 hours. An offline device can learn about revocation only after it reconnects.
- **Read on a phone.** The installed app supports edge gestures, local reading size and English or Simplified Chinese. A late connection in a background window preserves the selection made in the active window.

The Web runtime uses DSH 0.4.0-rc.1. Supported hosts are **0.4.0-rc.1** (build `ffc697b`) and **0.3.0-rc.5** (build `2166715`). Offline startup also checks for a complete supported npm or macOS Apple silicon Desktop module set. First use and expired or evicted storage require an online visit. Existing v1 peers can reconnect using the original full history response.

## 简体中文

> **请下载本页的 .tgz 插件包并核对校验值。** npm 上不带作用域的 `dsh-connect` 属于另一个项目。请用本地文件路径安装。

在 DSH 原生侧栏选择主机。自动模式优先尝试直连，必要时通过端到端加密中继连接。中继支持 Cloudflare 和自有服务器。

- 在「我的主机 → 再次打开时 → 恢复会话和阅读位置」开启正文缓存，先联网访问想保留的会话。从同一入口重开时可以直接阅读和切换。勾号表示本机有文字，云朵表示连接后载入。联网后在原页继续，恢复发送前会重新验证身份。
- 默认仅保留最近 5 个标题。开启正文缓存后，每台主机最多保留 8 个会话、共 80 条文字、约 240 KiB，并按配对加密保存。副本最多保留 24 小时，离线期间无法得知远程撤销。
- 支持中英文、主屏应用边缘滑动和本机字号。多个窗口同时打开时，后台窗口重连会保留用户最后主动选择的会话。
- 支持上面列出的两个 DSH 主机版本及构建提交。离线启动还要求 npm 或 Apple 芯片 Mac 的 Desktop 模块通过完整性核验。首次访问、缓存过期或站点数据被清除后需联网。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.7.0.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.7.0.tgz` | Host plugin with compiled settings UI | 主机插件和已构建的设置界面 |
| `dsh-connect-web-0.7.0.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
