# DSH Connect v0.7.1

Fixed the unresponsive **New session** button and brand shortcut in a populated chat. Each action uses the active host after reconnecting or switching. DSH still controls creation permissions. Cached chats remain readable offline, and creation resumes when the host reconnects.

Switching hosts no longer waits for a close acknowledgement from the previous connection. A lost reply could block the next workspace even after authentication.

Update the Web client at the same origin. Existing hosts and pairings keep working. Installed apps check for updates in the background when opened online. The page and the activating Service Worker now share one cache write for the startup files. Reopen after the download to use the new client. If the old version is still open, close all tabs and windows for the site and reopen it. Keep website data intact. Private browsing can discard pairings and offline files when the last window closes.

Supported DSH hosts are **0.4.0-rc.1** and **0.3.0-rc.5**. See `RELEASE.md` in the source archive.

> **For a new host, install the verified `.tgz` from this release.** The unscoped name `dsh-connect` on npm belongs to a different project. Use a local file path when adding the plugin to DSH.

## 简体中文

修复了在已有对话中点击侧栏「新建会话」或品牌图标无响应的问题。恢复连接或切换主机后，操作会交给当前主机，仍需 DSH 授予创建权限。离线时可阅读已缓存的会话，连接恢复后再新建。

切换主机时，浏览器会在本地完成旧连接的关闭。即使旧主机的关闭回执丢失，新主机也可以继续加载工作区。

只需更新 Web 客户端。现有主机和配对可以继续使用。请保留原站点地址。主屏幕应用会在联网打开时后台检查更新。更新时，页面和 Service Worker 共用一次启动文件缓存写入，避免重复存储。下载完成后重新打开即可。如果仍显示旧版，请关闭该站点的所有标签页和窗口，再重新打开。无需清除网站数据。无痕浏览可能在最后一个窗口关闭时丢弃配对和离线文件。

兼容 **0.4.0-rc.1** 和 **0.3.0-rc.5** 主机。详见源码包中的 `RELEASE.zh-CN.md`。

> **安装新主机时，请下载本页的 `.tgz` 插件包并核对校验值。** npm 上不带作用域的 `dsh-connect` 属于另一个项目。请用本地文件路径安装。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.7.1.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.7.1.tgz` | Host plugin with compiled settings UI | 主机插件和已构建的设置界面 |
| `dsh-connect-web-0.7.1.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
