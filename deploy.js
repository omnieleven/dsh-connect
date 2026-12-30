import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { text, configDir, report } from "./scripts/cli.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
function run(args, pipe = false) {
  const p = spawnSync(process.execPath, args, {
    cwd: import.meta.dirname,
    env: { ...process.env, CONNECT_DIR: configDir },
    stdio: ["inherit", pipe ? "pipe" : "inherit", "inherit"],
    encoding: "utf8",
  });
  if (p.stdout) process.stdout.write(p.stdout);
  if (p.status !== 0) process.exit(1);
  return stripVTControlCharacters(p.stdout || "");
}
function deploy() {
  if (args.some((arg) => arg !== "--dry-run")) {
    return report(
      text(
        "Use npm run deploy or npm run deploy -- --dry-run.",
        "请使用 npm run deploy 或 npm run deploy -- --dry-run。",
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
    if (!/^[a-f0-9]{64}$/.test(server.hash))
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
  run(["build.js"]);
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
    run(["manage.js", "set", "url", "https://" + domain]);
  } else console.log(text("Web address unchanged", "已保留 Web 地址"), cfg.url);
}
try {
  deploy();
} catch {
  report(
    text(
      "Check CONNECT_DIR and run node manage.js init first.",
      "请检查 CONNECT_DIR 并先运行 node manage.js init。",
    ),
  );
}
