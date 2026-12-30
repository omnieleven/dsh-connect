# DSH Connect v0.7.3

## DSH 0.4 compatibility

- Fixes the installation block on DSH 0.4.0-rc.2. Desktop rc.1 and rc.2 can connect in either direction. Web uses rc.2 and still accepts rc.1 and 0.3.0-rc.5 hosts.
- Later 0.4.x releases can install the plugin. Connections check required modules. Offline startup still requires an audited set of module digests. This release adds rc.2 digests for npm and Apple silicon Desktop.
- In **Install a third-party plugin**, update the scoped package in the same profile. Keep the existing private directory and device grants. Update self-hosted Web clients at their original origin. The relay address and keys stay the same.

## DSH 0.4 兼容性

- 修复 DSH 0.4.0-rc.2 拒绝安装插件的问题。Desktop rc.1 和 rc.2 可以互连。Web 升级至 rc.2，仍可连接 rc.1 和 0.3.0-rc.5 主机。
- 后续 0.4.x 可安装，连接时检查工作区所需模块。离线启动仍需完整匹配已核验的摘要。本次新增 rc.2 的 npm 和 Apple 芯片版 Desktop 摘要。
- 在原配置中通过「安装第三方插件」更新带作用域的插件包。保留原私有目录和设备授权。自托管 Web 客户端需在原站点更新。中继地址和密钥无需更改。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.7.3.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.7.3.tgz` | Plugin with the compiled Desktop client and settings | 插件和已构建的桌面客户端与设置界面 |
| `dsh-connect-web-0.7.3.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
