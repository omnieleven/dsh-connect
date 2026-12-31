# DSH Connect v0.9.0

## Public Web and self-hosted relays

- Open the public Web client and choose **Connect to a host**. Scan a one-time invitation or paste it in the DSH pairing dialog. Direct invitation links, repeat visits and installed apps skip the introduction.
- Use [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/omnieleven/dsh-connect) for a personal site and relay or just the relay. Complete the one-time activation in your Worker settings. Keep the private relay address on the host.
- Host the static client at an HTTPS site root or project path. The optional welcome page and direct entry share one client. Existing pairings stay at the original address. A different site or path requires a new pairing.
- The public build is checked against the Web ZIP, tagged source and a file-by-file manifest. Only pair with a Web publisher and plugins you trust. See the [deployment and verification guide](https://github.com/omnieleven/dsh-connect/blob/v0.9.0/CONTRIBUTING.md#github-pages).

## 公共 Web 与自托管中继

- 首次打开公共 Web，点「连接主机」，在 DSH 原有的配对弹窗扫码或粘贴一次性邀请。邀请链接、再次访问和主屏幕应用跳过介绍。
- 可用 [Cloudflare 部署按钮](https://deploy.workers.cloudflare.com/?url=https://github.com/omnieleven/dsh-connect) 一起部署 Web 和中继，或只部署中继。首次在 Worker 设置里完成激活。私有接入地址只交给主机插件。
- 静态 Web 支持 HTTPS 根目录和项目子目录。介绍页与直接入口共用同一客户端。原地址保留已有配对，换站点或目录需要重新配对。
- 公共站点支持按标签源码、Web ZIP 和清单逐文件核验。请只信任可靠的网页发布者和插件。详见[部署和独立核验](https://github.com/omnieleven/dsh-connect/blob/v0.9.0/CONTRIBUTING.zh-CN.md#github-pages)。

## Downloads · 下载

| File | Use | 用途 |
| --- | --- | --- |
| `dsh-connect-0.9.0.zip` | Source, lockfile and deployment instructions | 源码、锁文件和部署说明 |
| `dsh-connect-0.9.0.tgz` | Plugin with the compiled Desktop client and settings | 插件和已构建的桌面客户端与设置界面 |
| `dsh-connect-web-0.9.0.zip` | Static Web client for an HTTPS site or project directory | 支持根目录和项目目录的静态前端 |
| `SHA256SUMS` | Checksums for these three files | 上述三个文件的校验值 |

Verify the named assets with `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. GitHub also generates its own source archives. The checksums below apply to the named uploads.

在 Linux 上运行 `sha256sum -c SHA256SUMS`，在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`。请核对上表中带版本号的附件。GitHub 自动生成的源码归档采用独立的打包方式。

MIT license. Bundled third-party materials retain their own licenses. See `LICENSE` and `THIRD_PARTY_NOTICES.txt`.
