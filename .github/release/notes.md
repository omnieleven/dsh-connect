# DSH Connect v0.7.2

## Desktop connections and optional sharing

Install the scoped npm bundle and choose **Enable now**. Open **Hosts** at the bottom of the sidebar. **Connect to this computer** issues an invitation. **Add host** accepts one.

- Paste a pairing code or invitation link the first time you open **Hosts**. For another computer, choose **Add host** in the list. Both ends must use DSH 0.4.0-rc.1 build `ffc697b` for in-app sessions, files and terminals. Desktop starts on Local and remembers the selected session for each paired host.
- On a trusted subnet, two Desktop instances can connect over an explicitly enabled private IPv4 listener with no relay. Direct WSS works with a separate HTTPS Web App. When configured, the relay provides WebRTC signaling and encrypted fallback.
- The optional **Relay** field accepts a private setup code or an address followed by its registration key. Use a separate one-time QR code in the Web App. Only a system-camera link to a specific site needs a Web address. Use a new invitation to update saved routes on an authorized device.

For 0.7.1 upgrades, keep the same profile and private directory. Use the repository owner's scoped bundle. The unscoped registry name belongs to another project. The original GitHub tarball below uses the manual procedure in `DESKTOP.md`.

## Desktop 连接和可选共享

安装带作用域的 npm 组合包后点「立即启用」。在左侧栏底部打开「主机」。「连接到本机」用于签发邀请，「添加主机」用于接收邀请。

- 首次点「主机」即可粘贴配对码或邀请链接。之后可在列表中点「添加主机」。两端使用 DSH 0.4.0-rc.1 构建 `ffc697b` 时，可在应用内使用远端会话、文件与终端。Desktop 启动时默认本机，分别记住各台主机上次选择的会话。
- 同一可信子网内，两台 Desktop 开启私有 IPv4 直连后无需中继。独立 HTTPS 网页可用 WSS 直连主机。配置中继后可协商 WebRTC，必要时由中继转发密文。
- 「中继」选填，可粘贴私有配置码，或分别填写地址和注册密钥。Web App 内扫描独立的一次性二维码即可。只有从系统相机打开指定站点才需要 Web 地址。已授权设备可用新邀请更新连接地址。

从 0.7.1 升级时保留原配置和私有目录，使用仓库所有者作用域下的组合包。npm 上不带作用域的名称属于其他项目。下方原版 GitHub 文件包仍使用 `DESKTOP.zh-CN.md` 中的手动接入流程。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.7.2.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.7.2.tgz` | Plugin with the compiled Desktop client and settings | 插件和已构建的桌面客户端与设置界面 |
| `dsh-connect-web-0.7.2.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
