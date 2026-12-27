// Keep the package-local client identity stable for already deployed Web apps.
import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { apply as start } from "./plugin.js";
import { text } from "./scripts/cli.js";
export { name, inject } from "./plugin.js";

export function apply(ctx) {
  // DSH enables new bundle layers immediately. Do not initialize a host,
  // read a different profile or open a connection until explicitly configured.
  const dir = process.env.CONNECT_DIR;
  if (!dir || !isAbsolute(dir) ||
      !["host.json", "devices.json"].every((f) => existsSync(join(dir, f)))) {
    console.warn(text(
      "DSH Connect is inactive. Set an absolute CONNECT_DIR and initialize the host.",
      "DSH Connect 尚未启用。请设置绝对路径 CONNECT_DIR 并初始化主机。",
    ));
    return;
  }
  return start(ctx);
}
