import { spawn } from "node:child_process";
import { configDir as dir, text, report } from "./scripts/cli.js";
import fs from "node:fs";
const here = process.env.PROJECT || process.cwd();
if (!fs.existsSync(dir + "/plugin.yml")) {
  report(
    text("Run node manage.js init first.", "请先运行 node manage.js init。"),
  );
  process.exit(1);
}
const directPort = process.env.DIRECT_PORT;
if (
  directPort &&
  (!/^[0-9]{1,5}$/.test(directPort) || +directPort < 1 || +directPort > 65535)
) {
  report(
    text(
      "Set DIRECT_PORT to a port from 1 to 65535.",
      "DIRECT_PORT 须为 1 至 65535 的端口号。",
    ),
  );
  process.exit(1);
}
if (!directPort) {
  const file = dir + "/host.json";
  if (fs.existsSync(file)) {
    let cfg;
    try {
      cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      report(
        text(
          "Cannot read host.json. Check CONNECT_DIR.",
          "无法读取 host.json，请检查 CONNECT_DIR。",
        ),
      );
      process.exit(1);
    }
    // A host with its only relay removed can still start for local setup.
    if (
      (cfg?.relay === null && cfg.direct) ||
      process.env.DIRECT_ONLY === "1"
    ) {
      report(
        text(
          "Set DIRECT_PORT to the loopback port behind the direct WebSocket endpoint.",
          "请用 DIRECT_PORT 指定直连 WebSocket 代理所用的回环监听端口。",
        ),
      );
      process.exit(1);
    }
  }
}
const child = spawn(
  process.env.DSH_BIN || "dsh",
  [
    "web",
    "--patch",
    dir + "/plugin.yml",
    "--no-open",
    "--host",
    "127.0.0.1",
    "--port",
    process.env.DSH_PORT || "3080",
  ],
  { cwd: here, env: { ...process.env, CONNECT_DIR: dir }, stdio: "inherit" },
);
child.on("error", () =>
  report(
    text(
      "Cannot start dsh. Check DSH_BIN and PROJECT.",
      "无法启动 dsh，请检查 DSH_BIN 和 PROJECT。",
    ),
  ),
);
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => child.kill(s));
