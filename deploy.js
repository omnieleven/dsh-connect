import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { text, configDir, report } from "./scripts/cli.js";
import { desktopDestination } from "./scripts/provision.js";
import { relayAddress, relayOrigin, webAddress } from "./ui/config.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const link = args.includes("--connect-desktop");
const copy = args.includes("--copy");
function run(args, pipe = false) {
  const env = { ...process.env, CONNECT_DIR: configDir };
  // Only the initializer needs the original secret, never the build or cf CLI.
  if (args[0] !== "manage.js" || args[1] !== "init") delete env.RELAY_SECRET;
  const p = spawnSync(process.execPath, args, {
    cwd: import.meta.dirname,
    env,
    stdio: ["inherit", pipe ? "pipe" : "inherit", "inherit"],
    encoding: "utf8",
  });
  if (p.stdout) process.stdout.write(p.stdout);
  if (p.status !== 0) process.exit(1);
  return stripVTControlCharacters(p.stdout || "");
}
async function finish(cfg) {
  const relay = relayAddress(cfg);
  const web = webAddress(cfg.url);
  if (web) console.log(text("Web App", "网页入口"), web);
  if (!relay) return;
  console.log(text("Relay", "中继站点"), relay);
  console.log(
    text(
      "Copy private relay address: node manage.js relay-address --copy",
      "复制私有接入地址请运行 node manage.js relay-address --copy",
    ),
  );
  if (link) return run(["manage.js", "connect-desktop"]);
  if (copy) return run(["manage.js", "relay-address", "--copy"]);
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI) return;
  const local = desktopDestination();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const choice = await rl.question(
      local
        ? text(
            "Set up this computer's Desktop plugin [Enter], copy private address [c], or skip [s]? ",
            "回车接入本机桌面插件，输入 c 复制私有接入地址，输入 s 跳过。",
          )
        : text(
            "Copy the private address for another host [c] or finish [Enter]? ",
            "输入 c 复制私有接入地址以添加其他主机，回车完成。",
          ),
    );
    if (choice.trim().toLowerCase() === "c")
      run(["manage.js", "relay-address", "--copy"]);
    else if (local && !choice.trim()) run(["manage.js", "connect-desktop"]);
  } finally {
    rl.close();
  }
}
async function deploy() {
  if (args.length > 1 || (args.length && !dry && !link && !copy)) {
    return report(
      text(
        "Use npm run deploy with at most one of --dry-run, --copy or --connect-desktop.",
        "npm run deploy 可选一个参数 --dry-run、--copy 或 --connect-desktop。",
      ),
    );
  }
  const path = join(configDir, "host.json");
  // A dry run must not read, create or modify the user's registration.
  let cfg;
  if (dry) {
    process.env.HOST_HASH = randomBytes(32).toString("hex");
    process.env.RELAY_NAME = "dsh-connect-preview";
  } else {
    if (!existsSync(path)) run(["manage.js", "init"]);
    cfg = JSON.parse(readFileSync(path));
    const server = JSON.parse(readFileSync(join(configDir, "server.json")));
    if (
      !/^[a-f0-9]{64}$/.test(cfg.token) ||
      server.hash !== createHash("sha256").update(cfg.token).digest("hex")
    )
      return report(text("Invalid server configuration.", "服务端配置无效。"));
    // Earlier installations derived a stable Worker name from the room.
    process.env.RELAY_NAME =
      process.env.RELAY_NAME ||
      server.worker ||
      "dsh-connect-" + cfg.room.slice(0, 10);
    process.env.HOST_HASH = server.hash;
  }
  const name = process.env.RELAY_NAME;
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name))
    return report(
      text(
        "Check RELAY_NAME. Use lowercase letters, numbers and hyphens.",
        "请检查 RELAY_NAME，仅使用小写字母、数字和连字符。",
      ),
    );
  const cli = "node_modules/cf/bin/cf";
  if (!dry && !process.env.CLOUDFLARE_API_TOKEN && !process.env.SKIP_LOGIN)
    run([cli, "auth", "login"]);
  const output = run([cli, "deploy", ...(dry ? ["--dry-run"] : [])], true);
  if (dry)
    return console.log(
      text(
        "Dry run complete. No deployment was made.",
        "构建预演完成，未部署到云端。",
      ),
    );
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(cfg.url)) {
    const domain = output.match(
      new RegExp("\\b" + name + "\\.[a-z0-9-]+\\.workers\\.dev\\b"),
    )?.[0];
    if (!domain)
      return report(
        text(
          "Deployment completed. Run node manage.js set relay with your relay origin. Use node manage.js set url for optional browser links.",
          "部署完成。请用 node manage.js set relay 设置中继地址。需要网页邀请链接时可用 node manage.js set url 设置站点。",
        ),
      );
    if (!cfg.relay || cfg.relay === cfg.url)
      run(["manage.js", "set", "relay", "https://" + domain]);
    run([
      "manage.js",
      "set",
      "url",
      process.env.RELAY_ONLY === "1" ? "" : "https://" + domain,
    ]);
  } else if (
    process.env.RELAY_ONLY === "1" &&
    cfg.url &&
    new URL(cfg.url).pathname === "/" &&
    relayOrigin(cfg.url) === relayOrigin(relayAddress(cfg))
  ) {
    // Don't issue links to the Web origin just removed. Keep external sites.
    run(["manage.js", "set", "url", ""]);
  }
  await finish(JSON.parse(readFileSync(path)));
}
try {
  await deploy();
} catch {
  report(
    text(
      "Check CONNECT_DIR and run node manage.js init first.",
      "请检查 CONNECT_DIR 并先运行 node manage.js init。",
    ),
  );
}
