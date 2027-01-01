# DSH Connect v0.10.0

## Native DSH remote connections

- In DSH Web on the host, open **Settings → Remote connection → DSH Connect** to set up an optional relay and create an invitation. A new standard Web profile can register there without editing configuration files. Keep an existing `CONNECT_DIR` unchanged.
- Desktop keeps **Plugins → DSH Connect → Settings** and **Hosts → Connect to this computer**. A phone only needs an invitation. Use the system camera for DSH's sign-in QR and the Connect scanner for a Connect invitation.
- **Update the host plugin for device revocation.** In 0.9.0 and earlier, signing out a browser in DSH could leave the underlying Connect pairing active. Until upgraded, revoke that pairing in Connect on the host. With 0.10.0, signing out the matching **DSH Connect** entry under **Device management** revokes that pairing across tabs. Other logins are independent. Existing grants appear when the device reconnects.
- Existing relays and pairings work without migration. This release also improves online compatibility with DSH 0.4.1-alpha.2. Offline support stays limited to verified builds.

## 与 DSH 原生远程连接整合

- 在主机上的 DSH Web 打开「设置 → 远程连接 → DSH Connect」，可按需配置中继并生成邀请。新装的标准 Web 配置可直接在此接入中继，无需手改文件。已有 `CONNECT_DIR` 请保持原路径。
- Desktop 继续在「插件 → DSH Connect → 设置」配置中继，在「主机 → 连接到本机」生成邀请。手机只需一次性邀请。DSH 登录二维码用系统相机扫描，Connect 邀请用「添加主机」扫描。
- **撤销配对需更新主机插件。** 0.9.0 及更早版本在 DSH 里注销浏览器后，Connect 配对仍可能有效。升级前请在主机的 Connect 设置中撤销。升级后，在「设备管理」对相应的 **DSH Connect** 条目点「退出登录」，将撤销这份配对并断开共用它的所有标签页。其他登录独立保留。旧配对重连后自动登记。
- 已有中继和配对无需迁移。改进了与 DSH 0.4.1-alpha.2 的在线兼容性，离线支持仍限于已校验的构建。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.10.0.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.10.0.tgz` | Plugin with the compiled Desktop client and settings | 插件和已构建的桌面客户端与设置界面 |
| `dsh-connect-web-0.10.0.zip` | Static Web client for an HTTPS site or project directory | 支持根目录和项目目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
