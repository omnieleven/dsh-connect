// DSH resolves the language and re-renders slots whenever it changes.
// The wire protocol, browser storage and model only use language-neutral IDs.
const copy = {
  "hero.headline": ["Into the Unknown", "探索未至之境"],
  "hero.preview": ["Preview", "预览版"],
  language: ["Language", "语言"],
  automatic: ["Browser default", "跟随浏览器"],
  readingSize: ["Reading size on this device", "本机阅读字号"],
  autoSize: ["Automatic", "自动"],
  hostSize: ["Use host size", "跟随主机"],
  autoSizeHint: [
    "At least 16 px for text and 14 px for code on phones. Other screens use the host size.",
    "手机上正文至少 16 px，代码至少 14 px。大屏跟随主机。",
  ],
  hostSizeHint: [
    "Uses the host’s shared font settings when connected.",
    "连上后使用主机共享的字号设置。",
  ],
  localSizeHint: [
    "Applies to all hosts in this web app. Your desktop settings stay the same.",
    "仅用于此 Web App 中的所有主机，不影响桌面。",
  ],
  saveSize: ["Couldn’t save the size on this device.", "无法在本机保存字号。"],
  offHint: [
    "Keep only host information. Remove cached conversations on this device.",
    "只保留主机信息，清除本机的缓存会话。",
  ],
  previewMode: ["On reopen", "再次打开时"],
  "preview.off": ["Host only", "仅显示主机"],
  "preview.recent": ["Recent titles", "最近会话标题"],
  "preview.messages": ["Titles and five messages", "标题和最近 5 条消息"],
  "preview.resume": ["Chats & reading positions", "恢复会话和阅读位置"],
  resumeHint: [
    "Keep up to 48 titles and text from 8 opened chats on this device for 24 hours, with reading positions and up to 80 messages in total. No reasoning, tool output or attachments. Host only clears local conversations.",
    "在本机加密保留最多 48 个标题、最近打开的 8 个会话的文字和阅读位置，合计最多 80 条文字消息，有效期 24 小时。不含思考过程、工具输出和附件。选择「仅显示主机」可清除缓存会话。",
  ],
  previewHint: [
    "Keep up to 5 titles for 24 hours, optionally with the last 5 messages. Choose Chats & reading positions to read multiple chats offline.",
    "加密保存最近 5 个标题，最多 24 小时，可另存当前会话最近 5 条消息。想离线阅读多个会话，请选「恢复会话和阅读位置」。",
  ],
  savedHere: ["Available offline", "本机可读"],
  requiresHost: ["Requires connection", "需要连接主机"],
  noLink: ["Offline", "主机未连接"],
  loadingBody: ["Connecting…", "正在连接主机"],
  missingBody: ["This chat isn’t saved on this device", "此会话尚未缓存在本机"],
  titlesOnly: ["This device saves titles only", "本机当前只保留会话标题"],
  enableBodies: [
    "To read offline, select Chats & reading positions under Hosts → On reopen.",
    "如需离线阅读，可在「主机 → 再次打开时」选择「恢复会话和阅读位置」。",
  ],
  waitingBody: [
    "Messages will load automatically when the host connects.",
    "连上主机后会自动加载消息。",
  ],
  blankWait: ["Connect to start a chat", "连接后即可开始对话"],
  offlineText: ["Offline · Saved messages", "离线 · 已缓存消息"],
  syncText: ["Saved messages · Syncing…", "已缓存 · 正在同步"],
  cacheExpired: [
    "Local history unavailable. Reconnect to continue.",
    "本机缓存已失效，请重新连接。",
  ],
  networkLost: [
    "Waiting for the network to reconnect.",
    "网络恢复后将自动重连。",
  ],
  paused: ["Offline · Read only", "离线，只读"],
  restoring: ["Reconnecting · Read only", "正在重连，只读"],
  previewRetry: ["Retry", "重试"],
  savePreview: [
    "Couldn’t save this device’s storage preference. Check browser storage.",
    "无法保存缓存设置，请检查浏览器存储。",
  ],
  switchHost: ["{name} · Switch host", "{name} · 切换主机"],
  hosts: ["Hosts", "主机"],
  pairedHosts: ["Paired hosts", "已配对主机"],
  connection: ["Host connection", "主机连接"],
  chooseHost: ["Choose host", "选择主机"],
  addHost: ["Add host", "添加主机"],
  startChat: ["Connect to a host to start a chat", "连接主机后即可开始对话"],
  cancelConnection: ["Cancel connection", "取消连接"],
  retry: ["Reconnect to {name}", "重新连接 {name}"],
  "mode.direct": ["Direct only", "仅直连"],
  "mode.relay": ["Relay only", "仅中继"],
  resetRoute: ["Use automatic routing", "恢复自动连接"],
  lan: ["Local network", "局域网直连"],
  desktopOnly: [
    "This invitation only works in DSH Desktop on the same local network. Ask the host for a relay or WSS invitation to use Web.",
    "此邀请仅适用于同一局域网内的 DSH Desktop。用手机或网页时，请先在主机配置中继或 WSS 直连，再生成邀请。",
  ],
  noRelay: [
    "This host has no relay. Restore automatic routing to connect directly.",
    "此主机没有中继。请恢复自动连接后直连。",
  ],
  noRoute: [
    "This computer isn't sharing yet. Enable LAN access or set up a relay.",
    "本机尚未开启共享。请开启局域网直连或配置中继。",
  ],
  connectHere: ["Connect to this computer", "连接到本机"],
  defaultComputer: ["My computer", "我的电脑"],
  privateCodeError: [
    "That’s a private relay address. Use a one-time device invite here.",
    "这是中继接入地址，请保密。这里需要一次性配对码。",
  ],
  scan: ["Scan QR code", "扫码配对"],
  stopScan: ["Stop camera", "关闭相机"],
  openQr: ["Choose QR image", "从图片识别"],
  cameraFailed: [
    "Camera unavailable. Choose a QR image or paste the invitation.",
    "相机不可用。请选择二维码图片，或粘贴配对码。",
  ],
  imageFailed: [
    "No readable code. Choose a clear QR image or paste the invitation.",
    "未识别到二维码。请换一张清晰图片或粘贴配对码。",
  ],
  paired: ["Device paired.", "设备已配对。"],
  scanHelp: [
    "In the Web App, select Add host → Scan QR code.",
    "在 Web App 的「添加主机」里点「扫码配对」。",
  ],
  webQrHelp: [
    "Scan with the phone camera or inside the Web App.",
    "用手机相机或 Web App 扫码。",
  ],
  enableLan: ["Enable", "开启"],
  disableLan: ["Turn off", "关闭"],
  lanOn: [
    "Available to DSH Desktop on this network · {address}",
    "同一网络的桌面端可以直连 · {address}",
  ],
  lanConsent: [
    "Allow DSH Desktop on this subnet to connect to {address}. This opens a separate encrypted port and stays enabled after restart. Only use trusted networks.",
    "允许同一子网的 DSH Desktop 连接到 {address}。将开启独立的加密端口，重启后仍启用。仅在可信网络中开启。",
  ],
  interface: ["Network", "网络"],
  confirmLanOn: ["Enable and create code", "开启并生成配对码"],
  confirmLanOff: ["Turn off LAN access", "确认关闭"],
  lanStop: [
    "This ends current LAN connections. Paired devices stay authorized.",
    "关闭会断开当前局域网直连，已有设备仍保留授权。",
  ],
  lanInviteChange: [
    "This will invalidate the unused invitation.",
    "未使用的旧邀请将失效。",
  ],
  lanUnavailable: [
    "Local address not available. Check this network. If it changed, turn LAN access off and enable it again.",
    "局域网地址不可用。请检查网络。如已换网，请关闭再开启局域网直连。",
  ],
  noLan: [
    "No supported private network was found. Connect to a trusted IPv4 LAN to use Desktop without a relay.",
    "未找到可用的局域网。连上可信的 IPv4 局域网后，桌面端可以免中继连接。",
  ],
  mobileSetup: [
    "For phones or other networks, configure a relay in Plugins → DSH Connect → Settings.",
    "手机或跨网络访问，可在「插件 → DSH Connect → 设置」中配置中继。",
  ],
  noRelayConfigured: ["Relay off", "未配置中继"],
  whereInvite: [
    "To pair another device, use Hosts → Connect to this computer.",
    "配对新设备请打开侧栏「主机 → 连接到本机」。",
  ],
  relayPlaceholder: ["Paste the private relay address", "粘贴私有中继接入地址"],
  moreSettings: ["More options", "更多选项"],
  codeLoaded: [
    "Private address recognized. Check the destination before saving.",
    "已识别私有接入地址，保存前请核对目标。",
  ],
  needAccess: [
    "A public address alone cannot register a host. Run node manage.js relay-address --copy in the deployment directory, or enter a key under More options.",
    "公开地址无法注册主机。在部署目录运行 node manage.js relay-address --copy 复制私有地址，或在「更多选项」中填写注册密钥。",
  ],
  copyRelay: ["Copy private relay address", "复制中继接入地址"],
  confirmCopyRelay: ["Copy address", "确认复制"],
  copyRelayWarning: [
    "Anyone with this address can register hosts on your relay. Use it only on your own computers. To connect a phone, use the pairing QR code.",
    "拿到此地址的人可以在你的中继上注册主机。仅用于自己的电脑，连接手机请用配对二维码。",
  ],
  relayCopied: [
    "Private address copied. Clear your clipboard after use.",
    "已复制私有接入地址。用后请清空剪贴板。",
  ],
  copyRelayFailed: [
    "Clipboard unavailable. Use node manage.js relay-address on your deployment computer.",
    "剪贴板不可用。可在部署目录用 node manage.js relay-address 导出。",
  ],
  badRelayCode: ["Invalid private relay address.", "私有中继接入地址无效。"],
  addressOnly: [
    "Paste your private relay address. Use Hosts for device invitations.",
    "请粘贴私有中继接入地址。配对邀请请粘贴到「主机」。",
  ],
  trustWeb: [
    "Only use a trusted Web App. It can access the invitation and the paired session.",
    "请确认信任此 Web App，它可以读取邀请和配对后的会话。",
  ],
  relayAdded: [
    "New invitations will include this relay. Existing pairings stay authorized.",
    "新邀请将包含这个中继。已配对的设备继续保留授权。",
  ],
  removeRelay: [
    "Disconnect the relay and remove its saved key. Local access and device grants are kept.",
    "断开中继并移除保存的注册密钥。保留局域网设置和设备授权。",
  ],
  off: ["Off", "关闭"],
  fingerprint: ["Host fingerprint", "主机指纹"],
  relay: ["Relay", "中继"],
  direct: ["Direct", "直连"],
  rtc: ["WebRTC", "WebRTC"],
  verifyHost: [
    "Match this fingerprint with the host. Pairing grants this device access to its files and terminal. Only pair with trusted hosts.",
    "请在主机上核对指纹。配对后，此设备能访问该主机的文件和终端。只与信任的主机配对。",
  ],
  switchWarning: [
    "Continuing disconnects the current host.",
    "继续将断开当前主机。",
  ],
  cancel: ["Cancel", "取消"],
  localComputer: ["Local", "本机"],
  inUse: ["Current host", "当前主机"],
  savedHost: ["Paired · {id}", "已配对 · {id}"],
  returnLocal: ["Return to this computer", "切回这台电脑"],
  pair: ["Confirm pairing", "确认配对"],
  updateHost: ["Update host", "更新主机"],
  updatePaths: [
    "This host is saved. Confirm to replace its connection addresses.",
    "此主机已保存。确认后将更新连接地址。",
  ],
  invalidLink: [
    "Paste the full invitation code or link.",
    "请粘贴完整的配对码或邀请链接。",
  ],
  nativeLogin: [
    "This signs you in to DSH in a browser. To add this host, use the invite from DSH Connect.",
    "这是 DSH 的浏览器登录凭据。添加主机请使用 DSH Connect 生成的邀请。",
  ],
  removeHint: [
    "Remove this pairing and any drafts on this device? You’ll need a new invite. Revoke access on the host separately.",
    "将移除此设备上的配对和本地草稿。再次连接需要新邀请，主机端授权需单独撤销。",
  ],
  switchHint: [
    "Switching disconnects the current host. Save your work first.",
    "切换将断开当前主机。请先保存尚未提交的内容。",
  ],
  disconnectHint: [
    "Keep this pairing and choose a host manually the next time you open DSH.",
    "断开后将保留配对。下次打开 DSH 时手动选择主机。",
  ],
  "confirm.remove": ["Remove host", "确认移除"],
  "confirm.switch": ["Switch host", "确认切换"],
  "confirm.disconnect": ["Disconnect host", "确认断开"],
  updated: [
    "Host plugins have changed. Save your work and reconnect to apply the update.",
    "主机插件已更新。保存未提交的内容后，重新连接以应用更改。",
  ],
  reconnect: ["Reconnect", "重新连接"],
  encrypted: ["{route} · End-to-end encrypted", "{route} · 端到端加密"],
  disconnect: ["Disconnect", "断开"],
  remove: ["Remove", "移除"],
  pairHelp: [
    "Get an invite on the host. In Desktop, open Hosts → Connect to this computer. In DSH Web, open Settings → Remote connection → DSH Connect.",
    "在主机上生成邀请。桌面端打开「主机 → 连接到本机」，DSH Web 打开「设置 → 远程连接 → DSH Connect」。",
  ],
  iosInstall: [
    "For a Home Screen app, use Share → Add to Home Screen first. Open the app to scan or paste the invitation. Safari may keep a separate pairing.",
    "如需从主屏幕使用，请先点「分享 → 添加到主屏幕」，再打开主屏应用扫码或粘贴邀请。Safari 和主屏应用可能需要分别配对。",
  ],
  inviteLink: ["Invite code or link", "配对码或邀请链接"],
  otherCode: [
    "Paste the code or link from the other computer",
    "粘贴另一台电脑的配对码或邀请链接",
  ],
  invitePlaceholder: [
    "Paste a code or invitation link",
    "粘贴配对码或邀请链接",
  ],
  back: ["Back", "返回"],
  next: ["Next", "下一步"],
  online: ["Relay online", "中继在线"],
  offline: ["Relay offline", "中继未连接"],
  regenerate: ["New invite", "重新生成"],
  generate: ["Create invite", "生成邀请"],
  connectInvite: [
    "Scan or paste an invite in DSH Connect for end-to-end encrypted access, direct or via relay.",
    "在另一台设备的 DSH Connect 中扫码或粘贴邀请。直连和中继均为端到端加密。",
  ],
  privateInvite: [
    "Pair with DSH Connect for end-to-end encrypted access without exposing the DSH web address.",
    "无需公开上方地址。用另一台设备扫码或粘贴邀请，即可端到端加密连接。",
  ],
  signOutPairing: [
    "Signing out a DSH Connect device in Device management removes its pairing.",
    "在「设备管理」中对 DSH Connect 设备点「退出登录」即可撤销配对。",
  ],
  otherGrants: ["Pairings outside Device management", "未列入设备管理的配对"],
  qr: ["Single-use invitation QR code", "一次性邀请二维码"],
  copied: ["Copied", "已复制"],
  copyFailed: [
    "Select the invitation above to copy it",
    "请选中上方的邀请手动复制",
  ],
  copy: ["Copy invite", "复制邀请"],
  expires: [
    "Single use. Expires at {time}. Anyone with this invite gets full control of this host.",
    "仅限使用一次，{time} 到期。持有者可完全控制此主机。",
  ],
  revokeInvite: ["Revoke invite", "撤销邀请"],
  activeInvite: [
    "An unused invite is valid until {time}. Creating a new one invalidates it.",
    "有一份邀请在 {time} 前有效。生成新邀请后，原邀请将失效。",
  ],
  authorized: ["Authorized devices", "已授权设备"],
  refresh: ["Refresh devices", "刷新设备"],
  noDevices: ["No authorized devices", "暂无已授权设备"],
  revokePrompt: [
    "Disconnect {name} and revoke its access?",
    "断开并撤销 {name} 的权限？",
  ],
  confirmRevoke: ["Revoke access", "确认撤销"],
  revoke: ["Revoke", "撤销"],
  ownerLogin: [
    "Sign in as the local owner and try again.",
    "请在本机以所有者身份登录后重试。",
  ],
  pasteCode: [
    "Paste this code in Add host on the other device.",
    "在另一台设备的「添加主机」中粘贴配对码。",
  ],
  copyCode: ["Copy pairing code", "复制配对码"],
  webHint: [
    "Only use a trusted site. Clear this to issue app-only QR codes.",
    "仅填写可信站点。清空后，二维码仅供应用内扫描。",
  ],
  webTarget: ["Web App", "Web App"],
  versionDesktop: [
    "Check that both devices use a compatible DSH 0.4 release with the required workspace modules.",
    "请确认两端均使用兼容的 DSH 0.4 版本，且已加载远端工作区所需模块。",
  ],
  loadDesktop: [
    "Couldn’t start the isolated workspace. Check the DSH version and reconnect.",
    "无法启动隔离的远端工作区，请检查 DSH 版本并重新连接。",
  ],
  disconnectedDesktop: [
    "Remote connection closed. Select a host to continue.",
    "远端连接已断开，请选择主机继续。",
  ],
  setupTitle: ["Relay · Optional", "中继（可选）"],
  configureRelay: ["Set up relay", "配置中继"],
  editRelay: ["Edit relay", "编辑中继"],
  webRelayOptional: [
    "A relay lets you pair across networks without exposing the DSH address. Skip it if you only use DSH’s browser login.",
    "通过中继跨网络配对，无需公开上方的 DSH 地址。只用原生登录时可跳过。",
  ],
  webRelayHelp: [
    "Paste the private address from your relay deployment. Only the public address is shown after pasting.",
    "粘贴部署时获得的私有中继接入地址。粘贴后只显示公开地址。",
  ],
  webRelayMoved: [
    "Create a new invitation here for each paired device to update its address.",
    "请在此为每台已配对的设备生成新邀请，以更新连接地址。",
  ],
  relayConfigured: [
    "Only the public site is shown here. To add another computer, copy the private address under More options.",
    "这里只显示公开站点。要接入另一台电脑，请在「更多选项」里复制私有地址。",
  ],
  setupIntro: [
    "For remote access, paste the private address from your deployment. For LAN access, use Hosts → Connect to this computer.",
    "跨网络访问请粘贴部署时获得的私有地址。同一局域网内的桌面端可直接用「主机 → 连接到本机」。",
  ],
  deployGuide: ["Deployment guide", "部署指南"],
  connectionSettings: ["Connection settings", "连接设置"],
  changeToken: ["Replace registration key (optional)", "更换注册密钥（可选）"],
  keepKey: ["Leave blank to keep current key", "留空保留现有密钥"],
  existingKey: [
    "Set the new key on the relay before updating it here.",
    "更换前请先在中继端配置新密钥。",
  ],
  keyCleared: [
    "The relay address changed. Enter the key for the new relay.",
    "中继地址已更改，请重新输入对应的注册密钥。",
  ],
  newKeyRequired: [
    "Enter the new relay’s key. The saved key stays with the original relay.",
    "请填写新中继的注册密钥。原密钥不会自动发送到新地址。",
  ],
  relayTarget: ["Relay destination", "中继目标"],
  saveChanges: ["Save changes", "保存修改"],
  reviewConnection: ["Review addresses", "核对地址"],
  confirmChanges: ["Confirm and save", "确认并保存"],
  settingsSaved: ["Connection settings saved.", "连接设置已保存。"],
  confirmTarget: [
    "Review the destinations before saving.",
    "请先核对地址，再确认保存。",
  ],
  webChange: [
    "This only changes future invitations. A different Web App has separate pairings and cache.",
    "此修改只影响今后的邀请。不同 Web 站点的配对和缓存互相独立。",
  ],
  relayChange: [
    "Close remote clients before switching. Send a new invitation to each device after the switch. Keep the previous relay address and key in case you need to switch back.",
    "请先断开各客户端，切换后向每台设备发送新邀请。保留原中继地址和密钥，方便切回。",
  ],
  updatePhone: ["How to update a paired device", "如何更新已配对的设备"],
  pairAfterMove: [
    "On this computer, open Hosts → Connect to this computer. Scan the new invitation on each device to update its addresses.",
    "在「主机 → 连接到本机」为每台设备生成新邀请。用原设备扫码或粘贴配对码，即可更新地址。",
  ],
  sameRelay: [
    "The relay stays the same. This change keeps your current connection.",
    "中继地址不变，当前连接会保留。",
  ],
  environmentRelay: ["Set by the environment", "由环境变量控制"],
  managedRelay: [
    "HOST_RELAY or DIRECT_ONLY controls this host. Clear the override and restart DSH to edit the saved addresses here.",
    "当前由 HOST_RELAY 或 DIRECT_ONLY 控制连接。清除覆盖设置并重启 DSH 后，即可在此编辑已保存的地址。",
  ],
  pendingAddress: [
    "Revoke the unused invitation or wait for it to expire before changing addresses. Paired devices will stay authorized.",
    "请先撤销尚未使用的邀请，或等它过期后再改地址。已配对的设备会保留授权。",
  ],
  relayInUse: [
    "A device is connected. Close the remote app or tab before switching relays. Your connection is unchanged.",
    "当前有设备正在使用中继。请先关闭远程应用或标签页，再切换中继。原连接已保留。",
  ],
  staleSettings: [
    "The settings changed in another window. Review the current values and try again.",
    "其他窗口已修改配置，请核对当前设置后重试。",
  ],
  setupName: ["Computer name", "本机名称"],
  setupUrl: ["Web App address (optional)", "Web App 地址（可选）"],
  setupRelay: ["Relay access address", "中继接入地址"],
  setupToken: ["Relay registration key", "中继注册密钥"],
  tokenHint: ["64 lowercase hex characters", "64 位小写十六进制字符"],
  privateToken: [
    "The key is sent only to this relay and saved privately on this computer.",
    "密钥仅发往此中继，并保存在本机私有目录。",
  ],
  reuseHost: ["Reuse an existing setup", "沿用已有配置"],
  existingHost: [
    "Set CONNECT_DIR in the profile’s .env to the original absolute directory containing host.json and devices.json. Restart DSH without initializing again.",
    "请在当前配置目录的 .env 中将 CONNECT_DIR 指向原来包含 host.json 和 devices.json 的绝对路径，然后重启 DSH。无需重新初始化。",
  ],
  verifying: ["Checking relay…", "正在验证中继…"],
  saveConnect: ["Connect and save", "连接并保存"],
  setupCLI: [
    "Set CONNECT_DIR to an absolute private directory. Initialize a new host with manage.js and restart DSH. In Desktop, clear any relay overrides to use the setup form.",
    "请将 CONNECT_DIR 设置为私有目录的绝对路径，使用 manage.js 初始化新主机后重启 DSH。Desktop 用户可清除中继覆盖设置后使用配置表单。",
  ],
  setupPath: [
    "CONNECT_DIR must be an absolute path. Correct it and restart DSH.",
    "CONNECT_DIR 必须是绝对路径，请更正后重启 DSH。",
  ],
  setupRepair: [
    "The private directory is incomplete or unreadable. Check the path and restore the original files before restarting. Nothing was replaced.",
    "私有目录不完整或无法读取。请检查路径，恢复原文件后重启。已有文件未被覆盖。",
  ],
  setupBusy: [
    "A setup request is already running. Try again shortly.",
    "正在处理另一项配置请求，请稍后重试。",
  ],
  setupChanged: [
    "The host directory changed. Restart Desktop to load it.",
    "主机目录已变更，请重启 Desktop 重新加载。",
  ],
  setupWrite: [
    "Could not save the private files. Check the directory and its permissions.",
    "无法保存私有文件，请检查目录和写入权限。",
  ],
  setupCancelled: [
    "Cancelled. No changes were saved.",
    "已取消，未保存任何修改。",
  ],
  invalidName: [
    "Use 1–100 printable characters for the name.",
    "本机名称须为 1 至 100 个可显示字符。",
  ],
  invalidToken: [
    "The registration key must be 64 lowercase hex characters.",
    "注册密钥须为 64 位小写十六进制字符。",
  ],
  invalidAddress: [
    "Use an HTTPS or WSS relay address without a path. Only loopback may use HTTP or WS.",
    "中继请使用不带路径的 HTTPS 或 WSS 地址。仅本机回环可用 HTTP 或 WS。",
  ],
  invalidSetup: ["Check the setup fields and try again.", "请检查配置后重试。"],
  relayUnavailable: [
    "Can’t reach the relay. Check the address and network, then re-enter the key. Nothing was saved.",
    "无法连接中继。请检查地址和网络，重新输入密钥。配置尚未保存。",
  ],
  registrationDenied: [
    "The relay refused registration. Check the relay address and key. Nothing was saved.",
    "中继拒绝注册。请核对中继地址和注册密钥。配置尚未保存。",
  ],
  loadingHost: ["Reading local settings…", "正在读取本机设置…"],
  hostUnavailable: [
    "The local Connect service is unavailable. Re-enable the plugin or restart DSH.",
    "本机 Connect 服务不可用。请重新启用插件或重启 DSH。",
  ],
  confirmHost: ["Verify host", "确认主机"],
  close: ["Close", "关闭"],
  dialing: ["Establishing an encrypted connection…", "正在建立加密连接…"],
  saveRecord: [
    "Couldn’t update the saved hosts. Check device storage.",
    "无法更新主机列表，请检查设备存储。",
  ],
  saveMode: [
    "Couldn’t save the connection mode. Check device storage.",
    "无法保存连接方式，请检查设备存储。",
  ],
  saveStop: [
    "Disconnected. Couldn’t save this choice, so DSH may reconnect next time.",
    "已断开。无法保存断开状态，下次打开时可能自动重连。",
  ],
  invalidInvite: [
    "Invalid invitation. Get a new one from the host.",
    "邀请无效，请从主机获取新邀请。",
  ],
  missingHost: [
    "This browser hasn’t paired with that host. Get a new invite.",
    "此浏览器还没有保存该主机，请使用新邀请。",
  ],
  unreadable: [
    "Can’t read pairings. Check device storage.",
    "无法读取配对信息，请检查设备存储。",
  ],
  storageRequired: [
    "Allow this site to store pairings, then reload.",
    "请允许此站点保存配对信息，然后刷新页面。",
  ],
  loading: ["Loading workspace…", "正在载入工作区…"],
  unpaired: [
    "This pairing was removed in another tab.",
    "此主机的配对信息已从其他标签页移除。",
  ],
  unsupported: [
    "Use a secure browser that supports service workers.",
    "请使用支持 Service Worker 的安全浏览器。",
  ],
  interrupted: ["Connection lost. Please reconnect.", "连接中断，请重新连接。"],
  timedOut: [
    "Connection timed out. Please reconnect.",
    "连接超时，请重新连接。",
  ],
  loadTimeout: [
    "DSH took too long to load. Check the host and plugin versions.",
    "DSH 加载超时，请检查主机和插件版本。",
  ],
  noDirect: ["No direct connection is available.", "没有可用的直连路径。"],
  refused: [
    "This invite has expired or was used, or access was revoked. Get a new invite.",
    "邀请过期、已使用或设备已撤销。请获取新邀请。",
  ],
  saveKey: [
    "Can’t save the device key. Check browser storage and get a new invite.",
    "无法保存设备密钥，请检查浏览器存储并获取新邀请。",
  ],
  upgradeHost: [
    "Update dsh-connect on the host and try again.",
    "请升级主机端 dsh-connect 插件后重试。",
  ],
  tryingDirect: [
    "Authenticated. Trying a direct connection…",
    "已认证，正在尝试直连…",
  ],
  directLost: [
    "Direct connection lost. Please reconnect.",
    "直连中断，请重新连接。",
  ],
  version: [
    "Check that the host runs a supported DSH version with the required workspace modules.",
    "请确认主机的 DSH 版本在兼容范围内，且已加载工作区所需模块。",
  ],
  loadFailed: [
    "Couldn’t load host plugins. Check versions and your connection.",
    "无法加载主机插件，请确认版本和网络。",
  ],
  secureFailed: [
    "The encrypted session failed and was closed.",
    "加密会话异常，连接已关闭。",
  ],
  address: [
    "Can’t reach this address. Check your network and browser permissions.",
    "连接地址不可用，请检查网络或浏览器权限。",
  ],
  unreachable: [
    "Can’t connect. Check that the host is online and try again.",
    "无法连接主机，请确认主机在线并重试。",
  ],
  identity: ["Couldn’t verify the host’s identity.", "主机身份验证失败。"],
  timeout: [
    "Connection timed out. Check your network and host.",
    "连接超时，请检查网络和主机。",
  ],
  permissions: [
    "Can’t start the connection. Check browser permissions.",
    "无法启动连接，请检查浏览器权限。",
  ],
};
const dictionary = (index) =>
  Object.fromEntries(
    Object.entries(copy).map(([key, translations]) => [
      key,
      translations[index],
    ]),
  );
export const messages = { en: dictionary(0), zh: dictionary(1) };
