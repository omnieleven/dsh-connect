import { updateDevices } from "./devices.js";
import {
  endpoint,
  relayAddress,
  relayPrefix,
  parseRelayCode,
} from "./ui/config.js";
import { createInvite } from "./admin.js";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import QR from "qrcode";
import { hostName, localHost, newHost, writeNewHost } from "./host-config.js";
import path from "node:path";
import { text, configDir as dir, report, help } from "./scripts/cli.js";

process.umask(0o077);
const [, , action, arg, extra] = process.argv;
const file = path.join(dir, "host.json");
const db = path.join(dir, "devices.json");
const server = path.join(dir, "server.json");
const patch = path.join(dir, "plugin.yml");
const save = (p, obj) => {
  fs.writeFileSync(p + ".tmp", JSON.stringify(obj, null, 2), { mode: 0o600 });
  fs.renameSync(p + ".tmp", p);
};
const read = (p) => JSON.parse(fs.readFileSync(p));
const rand = () => randomBytes(32).toString("hex");
class UsageError extends Error {}
function invalid(en, zh) {
  throw new UsageError(text(en, zh));
}
function name(value) {
  try {
    return hostName(value);
  } catch {
    invalid(
      "Use a host name of 1–100 printable characters.",
      "主机名须为 1 至 100 个可显示字符。",
    );
  }
}
function address(value, field) {
  try {
    return endpoint(value, field === "url" ? "web" : field);
  } catch {
    invalid(
      "Invalid address. Use HTTPS for the web origin and WSS or HTTPS for transport. Plain HTTP or WS is limited to loopback.",
      "地址无效。Web 站点请使用 HTTPS，连接地址请使用 WSS 或 HTTPS。仅回环地址可使用 HTTP 或 WS。",
    );
  }
}
function createHost() {
  if (fs.existsSync(db) || fs.existsSync(server))
    invalid(
      "Incomplete host directory. Restore the missing host.json before continuing.",
      "主机目录不完整。请先恢复缺失的 host.json。",
    );
  if (arg === "--direct") {
    writeNewHost(
      dir,
      localHost(name(process.argv[5] ?? "DSH"), address(extra, "direct")),
    );
    return;
  }
  const token = process.env.RELAY_SECRET || rand();
  if (!/^[a-f0-9]{64}$/.test(token))
    invalid(
      "RELAY_SECRET must be 64 lowercase hexadecimal characters.",
      "RELAY_SECRET 须为 64 位小写十六进制字符。",
    );
  const relayOnly = arg === "--relay";
  const url = relayOnly ? "" : address(arg ?? "http://127.0.0.1:3000", "url");
  writeNewHost(
    dir,
    newHost({
      name: name((relayOnly ? process.argv[5] : extra) ?? "DSH"),
      url,
      relay: relayOnly ? address(extra, "relay") : url,
      token,
    }),
  );
}
function update(cfg) {
  if (
    !["url", "relay", "name", "direct", "rtc", "stun"].includes(arg) ||
    extra === undefined
  )
    invalid(
      "Provide a field and value. See node manage.js --help.",
      "请提供配置项和值。使用 node manage.js --help 查看帮助。",
    );
  if (arg === "relay" && cfg.relay === null) {
    const token = process.env.RELAY_SECRET;
    if (!/^[a-f0-9]{64}$/.test(token || ""))
      invalid(
        "Set RELAY_SECRET before enabling a relay.",
        "开启中继前请设置 RELAY_SECRET。",
      );
    cfg.token = token;
  }
  if (arg === "direct" && !extra && !relayAddress(cfg) && !cfg.lan)
    invalid(
      "Add a relay before removing the only direct route.",
      "移除唯一直连地址前请先设置中继。",
    );
  if (arg !== "relay") cfg.relay = relayAddress(cfg);
  if (!extra && ["direct", "stun"].includes(arg)) delete cfg[arg];
  else if (!extra && arg === "url") cfg.url = "";
  else if (arg === "name") cfg.name = name(extra);
  else if (arg === "rtc") {
    if (!["on", "off"].includes(extra))
      invalid("Use rtc on or rtc off.", "请使用 rtc on 或 rtc off。");
    cfg.rtc = extra === "on";
  } else if (arg === "stun") {
    if (!/^stun:(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(extra))
      invalid(
        "Use a STUN URI such as stun:stun.example.org:3478.",
        "请填写 STUN 地址，例如 stun:stun.example.org:3478。",
      );
    cfg.stun = extra;
  } else cfg[arg] = address(extra, arg);
  save(file, cfg);
}
function writePatch() {
  fs.writeFileSync(
    patch,
    "- insert:\n    - id: dsh-connect\n      name: " +
      JSON.stringify(path.join(import.meta.dirname, "plugin.js")) +
      "\n" +
      (process.env.DOCUMENTS_DIR
        ? "- id: workspace-controller\n  config:\n    documentsDirectory: " +
          JSON.stringify(path.resolve(process.env.DOCUMENTS_DIR)) +
          "\n"
        : ""),
    { mode: 0o600 },
  );
}
async function run() {
  if (!action || ["--help", "help", "-h"].includes(action))
    return console.log(help());
  if (
    !["init", "set", "invite", "list", "revoke", "relay-code"].includes(action)
  )
    throw new UsageError(help());
  if (action === "init" && !fs.existsSync(file)) createHost();
  if (!fs.existsSync(file) || !fs.existsSync(db))
    invalid(
      "Run node manage.js init or check CONNECT_DIR.",
      "请运行 node manage.js init 或检查 CONNECT_DIR。",
    );
  const cfg = read(file);
  if (action === "init" || action === "set") {
    if (action === "set") update(cfg);
    if (!fs.existsSync(patch) || action === "init") writePatch();
    console.log(cfg.name, relayAddress(cfg) || cfg.direct || "", cfg.url || "");
  } else if (action === "relay-code") {
    // The owner must explicitly pipe this to a private destination. Standard
    // setup, invitations, deployment logs and command arguments never print it.
    if (
      process.stdout.isTTY ||
      arg ||
      process.env.DIRECT_ONLY === "1" ||
      !relayAddress(cfg)
    )
      invalid(
        "Requires a relay. Pipe the private setup code to a clipboard or private file.",
        "需要已配置的中继。请将私有配置码通过管道传入剪贴板或私有文件。",
      );
    const payload = {
      type: "relay-registration",
      relay: relayAddress(cfg),
      token: cfg.token,
      url: cfg.url || "",
    };
    const code =
      relayPrefix + Buffer.from(JSON.stringify(payload)).toString("base64url");
    parseRelayCode(code);
    process.stdout.write(code + "\n");
  } else if (action === "invite") {
    const ttl = Number(process.env.INVITE_SECONDS || 600);
    if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > 86400)
      invalid(
        "INVITE_SECONDS must be an integer from 1 to 86400.",
        "INVITE_SECONDS 须为 1 到 86400 之间的整数。",
      );
    const { link, until } = createInvite(cfg, db, ttl);
    const qr = path.join(dir, "pair.png");
    const png =
      !cfg.direct && (cfg.relay === null || process.env.DIRECT_ONLY === "1")
        ? undefined
        : await QR.toBuffer(link, { scale: 7, margin: 4 }).catch(
            () => undefined,
          );
    if (png) fs.writeFileSync(qr, png, { mode: 0o600 });
    else fs.rmSync(qr, { force: true });
    fs.writeFileSync(path.join(dir, "invite.txt"), link + "\n", {
      mode: 0o600,
    });
    console.log(
      text(
        "Single use. Grants full control. Keep private. Expires",
        "仅限使用一次，持有者拥有完整控制权。请保密。到期时间",
      ),
      new Date(until).toISOString(),
    );
    if (arg !== "--no-print") console.log(link);
  } else if (action === "list")
    console.log(JSON.stringify(read(db).allowed, null, 2));
  else {
    updateDevices(db, (devices) => {
      if (arg === "all") {
        devices.allowed = {};
        delete devices.invite;
      } else if (arg === "invite") delete devices.invite;
      else if (Object.hasOwn(devices.allowed, arg)) delete devices.allowed[arg];
      else
        invalid(
          "Run node manage.js list to find device keys.",
          "请运行 node manage.js list 查看设备公钥。",
        );
    });
    if (arg === "all" || arg === "invite") {
      for (const item of ["invite.txt", "pair.png"])
        fs.rmSync(path.join(dir, item), { force: true });
    }
    console.log(text("Revoked.", "已撤销。"));
  }
}
try {
  await run();
} catch (error) {
  // Never print a command argument, parsed JSON, or a private path on failure.
  report(
    error instanceof UsageError
      ? error.message
      : text(
          "Operation failed. Check the private configuration and permissions.",
          "操作失败，请检查私有配置和文件权限。",
        ),
  );
}
