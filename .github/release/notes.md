# DSH Connect v0.7.2

## Desktop setup

The scoped npm bundle now opens the setup panel when enabled. **Plugins → DSH Connect → Settings**, DSH settings and the sidebar share the same controls. Enter the Web origin and relay registration key on Desktop, then create a one-use invitation. Verified relay admission precedes saving a new identity. Existing `CONNECT_DIR` settings and paired devices are preserved.

From 0.7.1, update only the host plugin. Use the npm bundle with the repository owner’s scope when available. The unscoped registry name belongs to another project. The original GitHub file package below still uses the manual procedure in `DESKTOP.md`.

## Desktop 首次启用

带作用域的 npm 组合包启用后直接显示设置面板。「插件 → DSH Connect → 设置」、DSH 设置和侧栏共用同一面板。填写 Web 地址和中继注册密钥，通过注册验证后保存主机身份，即可生成一次性邀请。已有 `CONNECT_DIR` 和配对继续有效。

从 0.7.1 升级只需更新主机插件。npm 版发布后请使用仓库所有者作用域下的组合包。npm 上不带作用域的名称属于其他项目。下方原版 GitHub 文件包仍使用 `DESKTOP.zh-CN.md` 中的手动接入流程。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.7.2.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.7.2.tgz` | Host plugin with compiled settings UI | 主机插件和已构建的设置界面 |
| `dsh-connect-web-0.7.2.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
