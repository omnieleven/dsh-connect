// Only our own messages are localized here. Child processes retain their
// native settings and the output of "list" remains machine-readable JSON.
import { resolve } from "node:path";
export function commandLanguage(env = process.env) {
  const tag =
    env.DSH_CONNECT_LANG ||
    env.LC_ALL ||
    env.LC_MESSAGES ||
    env.LANG ||
    Intl.DateTimeFormat().resolvedOptions().locale;
  return /^zh(?:[_.@-]|$)/i.test(tag) ? "zh" : "en";
}
export const configDir = resolve(
  process.env.CONNECT_DIR || resolve(import.meta.dirname, "..", ".private"),
);
export const text = (en, zh) => (commandLanguage() === "zh" ? zh : en);
export function report(message) {
  console.error("DSH Connect · " + message);
  process.exitCode = 1;
}
export function help() {
  return [
    text("Manage a DSH Connect host", "管理 DSH Connect 主机"),
    "",
    "node manage.js init [URL] [NAME]       " +
      text("Create a host or refresh its DSH patch", "创建主机或刷新 DSH 补丁"),
    "node manage.js init --relay URL [NAME] " +
      text("Share without a Web App address", "仅设置中继，无需 Web App 地址"),
    "node manage.js init --relay-address [NAME] " +
      text(
        "Read a private relay address from stdin for a new host",
        "从标准输入读取私有接入地址以创建新主机",
      ),
    "node manage.js init --direct URL [NAME] " +
      text("Direct WSS only, without a relay", "仅通过 WSS 直连，无需中继"),
    "node manage.js relay-address [--copy]  " +
      text(
        "Pipe the private relay address or copy it to the clipboard",
        "通过管道导出私有接入地址，或复制到剪贴板",
      ),
    "node manage.js connect-desktop         " +
      text(
        "Set up a new local Desktop host without copying credentials",
        "直接接入本机尚未配置的桌面插件",
      ),
    "node manage.js relay-code              " +
      text(
        "Export a private setup code for 0.7.x",
        "通过管道为 0.7.x 导出兼容的私有配置码",
      ),
    "node manage.js set FIELD VALUE         " +
      text(
        "Update a setting and restart the host to apply",
        "更改配置，重启主机后生效",
      ),
    "node manage.js invite [--no-print]     " +
      text(
        "Issue a one-time invitation and a QR code when supported",
        "生成一次性邀请，支持网页时附带二维码",
      ),
    "node manage.js list                    " +
      text("List authorized devices as JSON", "以 JSON 列出授权设备"),
    "node manage.js revoke KEY|invite|all   " +
      text(
        "Revoke one device, the invite, or all access",
        "撤销指定设备、未使用的邀请或全部授权",
      ),
    "",
    text("Fields", "配置项") +
      "   url · relay · direct · name · rtc (on/off) · stun",
    text(
      "Use CONNECT_DIR for a separate private directory.",
      "用 CONNECT_DIR 指定独立的私有目录。",
    ),
    text(
      "Set DSH_CONNECT_LANG to zh or en for command output.",
      "将 DSH_CONNECT_LANG 设为 zh 或 en 可切换命令行语言。",
    ),
  ].join("\n");
}
