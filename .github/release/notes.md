# DSH Connect v0.8.0

## One private relay address

- Paste the private `dsh-relay:` address in **Plugins → DSH Connect → Settings**. Verify the public origins before saving. Existing 0.7.x setup codes, relays, identities and pairings keep working.
- Copy from **More options** on a configured local Desktop or run `node manage.js relay-address --copy` in the deployment directory. A new local Desktop can be provisioned during deployment. Use only a one-time invite for phones.
- Keep this address private. It authorizes new hosts. Updating the relay adds separate upgrade limits for host registrations, joins and invalid attempts on Cloudflare Workers and self-hosted Node.

## 一条私有中继地址

- 在「插件 → DSH Connect → 设置」粘贴 `dsh-relay:` 私有接入地址并核对目标后保存。兼容 0.7.x 的配置码、中继、主机身份和设备授权。
- 在已有主机的「更多选项」里复制，或在原部署目录运行 `node manage.js relay-address --copy`。首次部署可选择直接配置本机的桌面插件。手机只使用一次性邀请。
- 私有地址可授权新主机，请妥善保管。中继升级后，Cloudflare Workers 和自托管 Node 都会分别限制主机注册、客户端接入和无效请求的频率。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.8.0.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.8.0.tgz` | Plugin with the compiled Desktop client and settings | 插件和已构建的桌面客户端与设置界面 |
| `dsh-connect-web-0.8.0.zip` | Static Web client for an HTTPS site root | 独立 HTTPS 站点根目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
