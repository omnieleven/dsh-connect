// This module is served only by a fresh, locked Worker. There is no setup
// database. The only authority to register a verifier is the Cloudflare account.
import { relayAccessAddress, webAddress } from "./config.js";

const $ = (id) => document.getElementById(id);
const relay = location.origin;
const only = document.body.dataset.web !== "true";
const hex = (bytes) =>
  Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
const hash = async (value) =>
  hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  );
let zh = navigator.language.toLowerCase().startsWith("zh");
let active = false;
function language() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  const title = active
    ? zh
      ? "中继已激活"
      : "Your relay is active"
    : zh
      ? "激活你的中继"
      : "Activate your relay";
  $("title").textContent = title;
  $("language").textContent = zh ? "English" : "中文";
  $("language").lang = zh ? "en" : "zh-CN";
  document.title = title + " · DSH Connect";
  $("status").textContent = "";
}
$("language").onclick = () => {
  zh = !zh;
  language();
};
function message(en, cn, error = false) {
  $("status").classList.toggle("error", error);
  $("status").textContent = zh ? cn : en;
}
language();
history.replaceState(null, "", "/");
$("origin").textContent = relay;
$("combined").hidden = only;
$("separate").checked = only;
$("separate").disabled = only;
const token = hex(crypto.getRandomValues(new Uint8Array(32)));
const verifier = await hash(token);
let address;
let checkOnReturn = false;
function configure() {
  checkOnReturn = false;
  const separate = $("separate").checked;
  $("extra").hidden = !separate;
  message("", "");
  address = null;
  try {
    const input = separate ? $("web").value.trim() : relay;
    const url = webAddress(input);
    if (
      separate &&
      url &&
      (new URL(url).origin === relay || !url.startsWith("https://"))
    )
      throw Error();
    address = relayAccessAddress({ relay, token, url });
  } catch {
    message(
      "Use a different HTTPS site or project directory, without a query or fragment.",
      "请填写另一个 HTTPS 站点或项目目录的地址，不含参数或片段。",
      true,
    );
  }
  $("value").value = address ? (separate ? "relay:" : "web:") + verifier : "";
  for (const id of ["check", "copy", "backup"]) $(id).disabled = !address;
}
$("separate").onchange = configure;
$("web").oninput = configure;
configure();

$("value").onclick = () => $("value").select();
$("value").oncopy = () => (checkOnReturn = true);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("value").value);
    checkOnReturn = true;
    message(
      "Copied. Paste into CONNECT_SETUP in the Worker settings.",
      "已复制。请粘贴到 Worker 设置中的 CONNECT_SETUP。",
    );
  } catch {
    $("value").select();
    message(
      "Copy the selected value manually.",
      "请手动复制选中的校验值。",
      true,
    );
  }
};
$("backup").onclick = $("download").onclick = () => {
  if (!address) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([address + "\n"], { type: "text/plain" }),
  );
  link.download = "relay-access.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  message(
    "Keep this file private. Do not upload it to Cloudflare.",
    "请妥善保管文件，不要上传到 Cloudflare。",
  );
};
$("address").onclick = async () => {
  if (!active) return;
  try {
    await navigator.clipboard.writeText(address);
    message(
      "Private address copied. Paste it only into DSH Connect on your host.",
      "私有地址已复制。请只粘贴到本机 DSH Connect 设置。",
    );
  } catch {
    message(
      "Clipboard unavailable. Save the private backup instead.",
      "无法使用剪贴板，请下载备份。",
      true,
    );
  }
};
// Check once on return from the dashboard. Manual retry covers propagation
// delays and browsers that suspend the tab or suppress focus events.
window.addEventListener("focus", () => {
  if (checkOnReturn) {
    checkOnReturn = false;
    check(true);
  }
});
$("check").onclick = () => check(false);
async function check(automatic) {
  if (!address || active || $("check").disabled) return;
  $("check").disabled = $("separate").disabled = $("web").disabled = true;
  if (!automatic) message("Checking this Worker…", "正在检查当前 Worker…");
  try {
    const result = await fetch("/_setup/check", {
      method: "HEAD",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { "X-Connect-Check": await hash($("value").value) },
    });
    if (result.status !== 204) throw Error();
    active = true;
    $("configure").hidden = $("activate").hidden = true;
    $("open").hidden = $("separate").checked;
    $("ready").hidden = false;
    language();
    $("address").focus();
  } catch {
    if (!automatic)
      message(
        "Not active yet. Check the Secret and deployment, then try again without refreshing.",
        "尚未激活。请核对机密和部署状态，稍后重试，勿刷新本页。",
        true,
      );
    $("check").disabled = $("web").disabled = false;
    $("separate").disabled = only;
  }
}
