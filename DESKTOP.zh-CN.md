# 连接正在使用的 DeepSeek Harness Desktop

[English](DESKTOP.md) · 简体中文

要让手机和电脑使用同一份会话、工作区、模型与工具，请把插件装进现有 Desktop 的配置。Desktop 继续作为唯一的 DSH 主机。Web 和中继可以一起部署在 Cloudflare 上，也可[自建 Node 服务](README.zh-CN.md)。

> 配对的浏览器将获得完整的 DSH 所有者权限，能访问文件并执行终端命令。请先阅读[安全边界](SECURITY.zh-CN.md)。为 Web 客户端使用你信任的独立 HTTPS 站点。站点发布者有能力更改处理密钥的代码。

## 用带作用域的 npm 组合包安装

适用于包含 Desktop 设置面板的修复版。npm 的 0.7.1 只在日志中提示缺少主机配置，即使组件显示「运行中」也不会在 Desktop 提供设置。升级只需要更换插件。0.7.1 的 Web 和中继可以继续使用。

1. 在「插件 → 添加插件」旁的菜单选择「安装第三方插件」。输入发布说明里的完整带作用域包名，或输入已校验的**带作用域 npm 组合包** `.tgz` 文件的绝对路径。用本地文件时请把它放在固定位置。macOS 在 Finder 选中文件按 ⌥⌘C 即可复制路径。无需解压或手改 `cordis.patch.yml`。
2. 安装后点击「立即启用」。在「插件 → DSH Connect → 设置」、DSH 的「设置 → DSH Connect」或侧栏「主机与设备」中打开同一面板。
3. **首次使用**时，在「连接这台电脑」中填写本机名称、Web 地址与中继注册密钥。Web 与中继同站时留空中继地址。分开部署时填写中继的 WSS 或 HTTPS 地址。先确认这些地址属于你的部署，再输入部署时的 64 位小写十六进制 `RELAY_SECRET`。请勿将密钥发给他人或输入公开 Web 页面。
4. 点击「核对地址」，确认后选择「连接并保存」。注册成功后，使用「本机授权 → 生成邀请」，用手机扫码并核对主机指纹。默认私有目录是 `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.dsh-connect`。请将它单独备份，避免同步或公开分享。启用插件本身不会为新用户生成身份或连接中继。

**已有主机**请沿用原身份。确保其他使用同一身份的进程已经退出，在 `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.env` 中设置 `CONNECT_DIR` 为原有私有目录的绝对路径，然后重启。这个路径优先于默认目录。目录已有内容或文件不完整时不要重新初始化。卸载 npm 组合包时可使用插件页的卸载操作，另行妥善保管或停用私有身份。

### 修改已连接或离线主机

打开「插件 → DSH Connect → 设置 → 本机授权」的「连接设置」。侧栏「主机与设备」也能打开同一表单。只有本机 Desktop 所有者可以修改。

- **Web 地址**决定邀请链接和打开的站点。**中继地址**留空时跟随 Web 地址，填入 HTTPS 或 WSS 地址就固定到该服务。面板同时显示最终的 WebSocket 目标。更换 Web 站点前先单独验证新站点，插件只检查 Web 地址格式。
- **注册密钥**始终留空显示。中继目标不变时，留空保留当前密钥。更换密钥前，先让中继接受新密钥。表单只更新这台电脑，不修改服务器或 `server.json`。改名、固定或取消固定同一中继、更新同一中继的密钥都可保留在线连接。
- **切换中继**须重新输入目标中继的密钥。若中继跟随 Web，修改 Web 也可能触发切换。先关闭正在通过中继访问这台电脑的远程页面，再核对两个地址并确认。更改任一实际地址前，请先撤销尚未使用的邀请或等待它过期。已有设备仍获授权。
- **手机**保留原中继地址。切换后点「生成邀请」，用原来的手机浏览器扫码打开，核对主机指纹后确认配对。当前 Web 客户端会新增一条设备授权。新 Web 站点无法读取原站点的设备凭据和缓存。确认新连接可用后，可在本机撤销不用的旧设备。保留原地址和原密钥，切回时在同一表单填写并确认。
- **保存失败**时继续使用原配置。若正式切换过程中出错，主机会自动重连原中继。原服务不可用时仍可在离线状态下更正设置。配置由 `HOST_RELAY` 或 `DIRECT_ONLY=1` 接管时，请先清除覆盖并重启 Desktop。

以下步骤只适用于 GitHub Release 中名为 `dsh-connect-0.7.2.tgz` 的原版文件包。两种安装方式只选一种。

## 原版文件包的准备工作

- 先对照[版本说明](RELEASE.zh-CN.md)核对版本和构建。以下命令适用于 macOS 默认安装位置。离线冷启动已固定校验所列 npm 与 macOS Apple 芯片版的代码，其他 Desktop 构建需要单独验证。
- 如果从未启动过 Desktop，先启动一次。完全退出 Desktop 和后台进程。分别备份原 DSH 主目录和 Connect 私有目录。沿用原来的系统账号、DSH 主目录、配置、数据目录以及浏览器站点地址。停止使用同一主机身份的其他进程，并关闭它们的自动重启。
- 已有 Web 地址和中继时请沿用。首次部署时，按照[说明](README.zh-CN.md)完成 Web 和中继配置，**跳过独立主机步骤**。不要同时运行 `npm run host`、`start.js` 或 `dsh web`。
- 从同一版本下载插件安装包和 SHA-256 校验文件，核对摘要。包管理器会记录本地文件依赖，请将安装包放在应用和配置目录以外的固定位置。管理命令需要 Node.js 24.22.3 及以上的 24.x 版本，或 26.13.1 及以上版本。

## 安装到原有配置

在已验证的安装包所在目录打开终端。使用自定义主目录时，先设置与应用相同的 `DSH_HOME`。以下两项检查如有失败，请先定位已有的应用和配置目录。

```sh
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
PROFILE="${DSH_HOME:-$HOME/.dsh}/profiles/desktop"
test -x "$DSH_CLI" && test -f "$PROFILE/package.json" &&
  "$DSH_CLI" plugin --profile desktop add "$PWD/dsh-connect-0.7.2.tgz"
MANAGE="$PROFILE/node_modules/dsh-connect/manage.js"
```

Desktop 自带的启动器可以管理保留的 `desktop` 配置，全局安装的 npm CLI 没有这个权限。安装时可能提示这是没有 `dsh.bundle` 的普通依赖，继续按下列步骤显式启用插件。

1. 将 `CONNECT_DIR` 指向**项目、应用和 node_modules 以外的私有目录，使用绝对路径**。已配对时，请沿用包含 `host.json` 和 `devices.json` 的原目录。每次在终端运行管理命令都要导出同一个值。下例适用于新目录。

   ```sh
   export CONNECT_DIR="$HOME/.dsh-connect"
   ```

   在 `$PROFILE/.env` 里只新增或更新一行 `CONNECT_DIR=<绝对路径>`，将占位符替换成展开后的实际路径。路径含空格时加引号。保留所有其他配置。进程继承的环境变量优先。不要将中继注册密钥写入补丁或 Web 客户端。

2. **仅在创建全新主机身份时**初始化一次。使用已有中继时，请通过安全方式将该中继的注册密钥放入环境变量 `RELAY_SECRET`，格式为 64 位小写十六进制。缺少该密钥会导致新主机无法在原中继注册。刚使用同一私有目录完成 Cloudflare 初始化时，请跳过这一步。

   ```sh
   node "$MANAGE" init https://app.example.org Studio
   unset RELAY_SECRET
   ```

   替换成自己的 Web 站点地址。中继单独部署时，再用实际地址执行 `node "$MANAGE" set relay wss://relay.example.org`。生成的 `plugin.yml` 供独立 Web 启动器使用，Desktop 只需配置下方补丁。

3. 将以下一项合并到 `$PROFILE/cordis.patch.yml` 的顶层 YAML 数组中，保留其他项。空数组 `[]` 可直接替换成下列内容。升级时只保留一份 `dsh-connect`。

   ```yaml
   - insert:
       - id: dsh-connect
         name: dsh-connect
   ```

4. 正常启动 Desktop，确认看到原工作区。已配对设备应能通过原 HTTPS 站点重连。新设备可在「本机授权」中生成邀请。可以在两端核对会话 ID，确认打开的是同一个会话。请勿公开这些标识。

## 管理授权

Desktop 通过桌面应用自己的登录验证本机所有者。进入「主机与设备 → 本机授权」可以生成或撤销邀请、查看并撤销设备。也可在原版文件包中使用下列命令。命令不会启动第二个 DSH 进程。

```sh
node "$MANAGE" list
node "$MANAGE" invite --no-print
node "$MANAGE" revoke invite
node "$MANAGE" revoke DEVICE_PUBLIC_KEY
```

只运行需要的那一条。邀请会在 `CONNECT_DIR` 中写入 `pair.png` 和 `invite.txt`。请核对指纹，十分钟内使用一次，然后删除这两个文件。新邀请会使旧邀请失效。iOS 上先将不含邀请的首页添加到主屏幕，再在安装后的应用内粘贴邀请。撤销会阻止新的认证访问。已保存在离线设备上的副本可能留存到该设备再次联系主机或显示缓存到期。

## 升级和回退

完全退出 Desktop，保留原私有目录、Web 站点和配置。使用同一条 `plugin --profile desktop add` 命令安装新版，或用上一版已验证的安装包回退。保留旧安装包并重新启动 Desktop。不要在两个运行中的实例之间复制同一主机身份。卸载时先完全退出 Desktop，只从补丁移除 Connect 项，再执行 `"$DSH_CLI" plugin --profile desktop remove dsh-connect`。妥善保管私有备份，或在确认不再需要时停用该身份。
