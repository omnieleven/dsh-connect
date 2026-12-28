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
    "To read offline, select Chats & reading positions under My hosts → On reopen.",
    "如需离线阅读，可在「我的主机 → 再次打开时」选择「恢复会话和阅读位置」。",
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
  hostDevices: ["Hosts & devices", "主机与设备"],
  manageHosts: ["Manage hosts", "管理主机"],
  connection: ["Host connection", "主机连接"],
  chooseHost: ["Choose host", "选择主机"],
  addHost: ["Add host", "添加主机"],
  startChat: ["Connect to a host to start a chat", "连接主机后即可开始对话"],
  cancelConnection: ["Cancel connection", "取消连接"],
  retry: ["Reconnect to {name}", "重新连接 {name}"],
  myHosts: ["My hosts", "我的主机"],
  useInvite: ["Use invite link", "使用邀请链接"],
  pairHost: ["Pair a new host", "配对新主机"],
  mode: ["Connection", "连接方式"],
  "mode.auto": ["Auto · Prefer direct", "自动 · 优先直连"],
  "mode.direct": ["Direct only", "仅直连"],
  "mode.relay": ["Relay only", "仅中继"],
  "hint.auto": [
    "Try a direct connection first. Use the encrypted relay if needed.",
    "优先直连，无法直连时自动使用加密中继。",
  ],
  "hint.direct": [
    "Data goes directly to the host. Setup may still use the relay.",
    "仅通过直连传输数据，协商仍可能使用中继。",
  ],
  "hint.relay": [
    "Send session data through the encrypted relay.",
    "使用加密中继传输会话数据。",
  ],
  modeNext: [
    "Changes apply the next time you connect.",
    "更改连接方式将在下次连接生效。",
  ],
  fingerprint: ["Host fingerprint", "主机指纹"],
  relay: ["Relay", "中继"],
  direct: ["Direct", "直连"],
  rtc: ["WebRTC", "WebRTC"],
  verifyHost: [
    "Check the fingerprint on your host. Pairing grants this browser access to files and the terminal. Only connect to trusted hosts and plugins.",
    "请在主机上核对指纹。配对后，浏览器可以访问主机的文件和终端。仅连接你信任的主机及插件。",
  ],
  switchWarning: [
    "Continuing disconnects the current host.",
    "继续将断开当前主机。",
  ],
  cancel: ["Cancel", "取消"],
  continueWeb: ["Continue on the web", "前往 Web 端确认"],
  pair: ["Confirm pairing", "确认配对"],
  invalidLink: [
    "Paste the full invite link from your host.",
    "无法识别邀请，请粘贴完整的邀请链接。",
  ],
  removeShortcut: [
    "This only removes the shortcut from this device.",
    "仅删除本机保存的快捷方式。",
  ],
  removeHint: [
    "Remove this pairing and its drafts from this browser? You’ll need a new invite to reconnect. Revoke access separately on the host.",
    "将移除本浏览器的配对和该主机的本地草稿。再次连接需要新邀请，主机端授权需单独撤销。",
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
    "In the host’s DSH sidebar, open Hosts & devices → Local access. Create an invite, then scan the code or paste the link.",
    "在主机的 DSH 侧栏打开「主机与设备 → 本机授权」，生成邀请后扫码或粘贴链接。",
  ],
  iosInstall: [
    "For a Home Screen app, use Share → Add to Home Screen first. Open the app and paste your invite there. Safari may keep a separate pairing.",
    "如需从主屏幕使用，请先点「分享 → 添加到主屏幕」，再打开主屏应用粘贴邀请。Safari 和主屏应用可能需要分别配对。",
  ],
  inviteLink: ["Invite link", "邀请链接"],
  invitePlaceholder: ["Paste the full invite link", "粘贴完整邀请链接"],
  back: ["Back", "返回"],
  next: ["Next", "下一步"],
  shortcut: [
    "Shortcuts stay on this device. Finish pairing in the web app.",
    "快捷方式保存在本机，在 Web 端完成配对。",
  ],
  online: ["Relay online", "中继在线"],
  offline: ["Relay offline", "中继未连接"],
  regenerate: ["New invite", "重新生成"],
  generate: ["Create invite", "生成邀请"],
  openWeb: ["Open web app", "打开 Web 端"],
  qr: ["Single-use invitation QR code", "一次性邀请二维码"],
  copied: ["Copied", "已复制"],
  copyFailed: ["Copy failed. Scan the code instead.", "复制失败，请扫码"],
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
  setupTitle: ["Connect this computer", "连接这台电脑"],
  setupIntro: [
    "Use your Web app and relay to pair a phone with this Desktop.",
    "填写自己的 Web 地址与注册密钥，连接后即可用手机扫码配对。",
  ],
  deployGuide: ["Deployment guide", "部署指南"],
  connectionSettings: ["Connection settings", "连接设置"],
  changeToken: ["Replace registration key (optional)", "更换注册密钥（可选）"],
  keepKey: ["Leave blank to keep current key", "留空保留现有密钥"],
  existingKey: [
    "Use a key the relay already accepts. Saving here only updates this computer.",
    "更换时请填写中继已接受的密钥。保存只会更新这台电脑的配置。",
  ],
  keyCleared: [
    "The address changed. Enter the key again for this destination.",
    "地址已修改。为防止发往错误的中继，请重新输入密钥。",
  ],
  newKeyRequired: [
    "Enter the key for the new relay. The saved key stays with the original relay.",
    "请填写新中继的注册密钥。原密钥不会自动发送到新地址。",
  ],
  relayTarget: ["Relay destination", "中继目标"],
  followWeb: ["Relay follows Web", "中继跟随 Web 地址"],
  saveChanges: ["Save changes", "保存修改"],
  reviewConnection: ["Review addresses", "核对地址"],
  confirmChanges: ["Confirm and save", "确认并保存"],
  settingsSaved: ["Connection settings saved.", "连接设置已保存。"],
  confirmTarget: [
    "Check the Web and relay addresses before saving.",
    "请先核对 Web 和中继地址，再确认保存。",
  ],
  webChange: [
    "The new Web site cannot read the old site’s pairing or cache. Pair on the new site to use it.",
    "新网站不能读取原网站的配对和缓存。使用新网站时，请在该站点重新配对。",
  ],
  relayChange: [
    "Phones keep the old relay. Close remote pages before switching. Afterwards, choose Create invite and scan it on the phone. Keep the previous addresses and key to switch back.",
    "手机仍保存着原中继地址。请先关闭远程页面，切换后点「生成邀请」并用手机扫码。请保留原地址和密钥，以便切回。",
  ],
  updatePhone: ["Phone still using the old address?", "手机还在使用旧地址？"],
  pairAfterMove: [
    "Choose Create invite. Open the QR link in the phone browser you use for DSH, check the fingerprint and confirm. Pairing adds a device. Once the new connection works, revoke the old entry if you no longer need it.",
    "点击「生成邀请」，用原来的手机浏览器扫码打开，核对主机指纹后确认配对。重新配对会新增一条设备授权。确认新连接可用后，可撤销不用的旧授权。",
  ],
  sameRelay: [
    "The relay stays the same. This change keeps your current connection.",
    "中继地址不变，当前连接会保留。",
  ],
  environmentRelay: ["Set by the environment", "由环境变量控制"],
  managedRelay: [
    "HOST_RELAY or DIRECT_ONLY controls this host. Clear the override and restart Desktop to edit the saved addresses here.",
    "当前由 HOST_RELAY 或 DIRECT_ONLY 控制连接。清除覆盖设置并重启 Desktop 后，即可在此编辑已保存的地址。",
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
  setupUrl: ["Web app address", "Web 地址"],
  setupRelay: ["Relay address (optional)", "中继地址（可选）"],
  sameSite: ["Leave blank to use the Web address", "留空跟随 Web 地址"],
  setupToken: ["Relay registration key", "中继注册密钥"],
  tokenHint: ["64 lowercase hex characters", "64 位小写十六进制字符"],
  privateToken: [
    "Check the address. RELAY_SECRET goes to this relay and is saved only in the private host directory.",
    "请核对地址。RELAY_SECRET 会发送给指定的中继，仅保存在本机私有目录。",
  ],
  reuseHost: ["Already paired this computer?", "这台电脑以前配对过？"],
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
    "Use an HTTPS site without a path, query or fragment. The relay also accepts WSS. Plain HTTP is for loopback only.",
    "请填写不含路径、参数或片段的 HTTPS 站点地址。中继也可使用 WSS。仅本机回环地址可用 HTTP。",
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
  localAccess: ["Local access", "本机授权"],
  confirmHost: ["Verify host", "确认主机"],
  close: ["Close", "关闭"],
  dialing: ["Establishing an encrypted connection…", "正在建立加密连接…"],
  launched: [
    "Opened in the web app. Shortcut saved on this device.",
    "已在 Web 端打开。快捷方式保存在本机。",
  ],
  saveRecord: [
    "Couldn’t update the saved hosts. Check browser storage.",
    "无法更新主机列表，请检查浏览器存储。",
  ],
  saveMode: [
    "Couldn’t save the connection mode. Check browser storage.",
    "无法保存连接方式，请检查浏览器存储。",
  ],
  saveStop: [
    "Disconnected. Couldn’t save this choice, so DSH may reconnect next time.",
    "已断开。无法保存断开状态，下次打开时可能自动重连。",
  ],
  invalidInvite: [
    "Invalid invite link. Get a new one from your host.",
    "邀请链接无效，请重新获取。",
  ],
  missingHost: [
    "This browser hasn’t paired with that host. Get a new invite.",
    "此浏览器还没有保存该主机，请使用新邀请。",
  ],
  unreadable: [
    "Can’t read pairings. Check browser storage.",
    "配对记录无法读取，请检查浏览器存储。",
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
    "This DSH build is unsupported. Check the host and Web compatibility list.",
    "DSH 版本不一致，当前 Web 暂不支持这个构建。请核对主机和 Web 的兼容版本。",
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
