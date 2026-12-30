# 在 DeepSeek Harness Desktop 里连接和共享主机

[English](DESKTOP.md) · 简体中文

用一个 DSH 插件管理远端连接，也可以选择共享本机。中继和 Web App 可独立部署。配对设备具有主机所有者权限，包括文件与终端操作。

> 配对的浏览器将获得完整的 DSH 所有者权限，能访问文件并执行终端命令。请先阅读[安全边界](SECURITY.zh-CN.md)。为 Web 客户端使用你信任的独立 HTTPS 站点。站点发布者有能力更改处理密钥的代码。

## 在 Desktop 中安装

1. 在「插件 → 添加插件」旁的菜单选择「安装第三方插件」。输入发布说明中的完整 npm 包名（含作用域），也可以填写已验证的带作用域 npm 组合包 `.tgz` 的绝对路径。使用本地文件时，请保留原压缩包并放在固定位置。macOS 在 Finder 选中文件后按 ⌥⌘C 可以复制路径。
2. 点「立即启用」，从左侧栏底部进入「主机」。如果 0.7.1 只显示「运行中」，请在原配置中升级带作用域的插件包。

### 连接另一台电脑

打开「主机 → 添加主机」，粘贴另一台电脑生成的一次性配对码或邀请链接。首次打开即可粘贴。与对方屏幕上的主机指纹核对一致后再确认。接收端无需填写中继、注册密钥或 Web App 地址。Desktop 启动时默认使用本机，每个配对分别记住会话。断网期间暂停输入。主动切换前请保存工作。

桌面内连接支持两端都运行 DSH 0.4.0-rc.1、构建 `ffc697b`。远端工作区在隔离环境中使用本机的官方 DSH 界面模块。第三方远端界面、远端插件安装和本机原生目录选择器不在支持范围。Web App 是独立客户端，另有自己的设备授权。

### 让其他设备连接到本机

1. **同一可信局域网的两台电脑**可以直接配对。在「主机 → 连接到本机」选择可信的 IPv4 网络，开启局域网直连。在同一子网的另一台 DSH Desktop 粘贴配对码。无需部署中继或网站。只安装和启用插件不会开放局域网端口。
2. **手机或跨网络连接**通常需要在「插件 → DSH Connect → 设置 → 中继」粘贴部署方提供的私有配置码。也可以填写中继地址，再输入对应的注册密钥。核对实际目标后保存。macOS 可在已配置中继的部署目录中运行 `node manage.js relay-code | pbcopy` 复制配置码。它包含长期注册密钥，请私下传递、用后清空剪贴板，切勿发给手机。
3. 打开「主机 → 连接到本机」。手机先打开可信的 HTTPS Web App，在「添加主机」里扫码或从图片识别，核对指纹后确认。只有希望系统相机扫码直接打开指定网站，才需要在邀请里带上站点地址。已有链接仍可用。请保持 Desktop 运行。可以在同一入口关闭局域网直连。连接和重连时先试可用的直连路径，再按配置回退到加密中继。

### 升级与更改地址

- 保留 `${DSH_HOME:-$HOME/.dsh}/profiles/desktop/.dsh-connect`。已设置的绝对路径 `CONNECT_DIR` 优先。原目录在别处时，把它写入 Desktop 配置目录的 `.env` 并重启。不要重复初始化，也不要同时以同一身份运行多个主机。
- 旧配置只有 Web 地址时，插件按原地址连接中继，首次保存编辑时明确写入该中继地址。更改或清空 Web 地址只改变今后的邀请。原主机身份、设备授权和当前中继连接都会保留。原 Web 站点上的手机可以照常使用。换到新站点需要重新配对。旧版网页快捷方式没有设备密钥，首次在 Desktop 内连接需要另发邀请。
- 保留原中继时无需重复填密钥。更换中继前，先断开使用它的客户端并撤销未使用的邀请。核对新目标和密钥。验证失败时保留原配置。每台设备需用新邀请获取新地址。在原客户端或原站点选择「更新主机」可沿用有效授权，已撤销的密钥不会恢复。请保留原地址和密钥以备回退。
- 回退前备份私有目录。需要中继和 Web 地址的旧版本无法读取纯局域网配置，请使用匹配版本的备份和原可信站点。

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
   node "$MANAGE" init --relay wss://relay.example.org Studio
   unset RELAY_SECRET
   ```

   使用自己的中继地址。如需浏览器邀请链接，可执行 `node "$MANAGE" set url https://app.example.org` 设置独立的 Web 地址。

3. 将以下一项合并到 `$PROFILE/cordis.patch.yml` 的顶层 YAML 数组中，保留其他项。空数组 `[]` 可直接替换成下列内容。升级时只保留一份 `dsh-connect`。

   ```yaml
   - insert:
       - id: dsh-connect
         name: dsh-connect
   ```

4. 正常启动 Desktop，确认看到原工作区。已配对设备应能通过原 HTTPS 站点重连。要配对新设备，可在「设置 → DSH Connect」生成邀请。可以在两端核对会话 ID，确认打开的是同一个会话。请勿公开这些标识。

## 管理授权

Desktop 用自己的登录验证本机所有者。带作用域的 npm 组合包在「主机 → 连接到本机」签发邀请，在「插件 → DSH Connect → 设置」查看或撤销授权。原版文件包通过「设置 → DSH Connect」管理邀请和设备，也可以执行下列命令，无需启动第二个 DSH 进程。

```sh
node "$MANAGE" list
node "$MANAGE" invite --no-print
node "$MANAGE" revoke invite
node "$MANAGE" revoke DEVICE_PUBLIC_KEY
```

只运行需要的命令。CLI 会写入 `invite.txt`，可供网页使用且能放入二维码的邀请还会生成 `pair.png`。用后删除这些文件。新邀请会使旧邀请失效。iOS 主屏应用请在安装后从应用内配对。撤销会阻止新的访问，离线设备上的缓存可能保留至过期。

## 升级和回退

完全退出 Desktop，保留原私有目录、Web 站点和配置。使用同一条 `plugin --profile desktop add` 命令安装新版，或用上一版已验证的安装包回退。保留旧安装包并重新启动 Desktop。不要在两个运行中的实例之间复制同一主机身份。卸载时先完全退出 Desktop，只从补丁移除 Connect 项，再执行 `"$DSH_CLI" plugin --profile desktop remove dsh-connect`。妥善保管私有备份，或在确认不再需要时停用该身份。
