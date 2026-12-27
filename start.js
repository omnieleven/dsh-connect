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
