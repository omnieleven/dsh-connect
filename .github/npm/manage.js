#!/usr/bin/env node
import { isAbsolute } from "node:path";
import { text } from "./plugin/scripts/cli.js";

const arg = process.argv[2];
if (arg && !["help", "--help", "-h"].includes(arg) &&
    !isAbsolute(process.env.CONNECT_DIR || "")) {
  console.error(text(
    "Set CONNECT_DIR to an absolute path outside the package before running this command.",
    "请先将 CONNECT_DIR 设为软件包目录之外的绝对路径。",
  ));
  process.exitCode = 1;
} else {
  await import("./plugin/manage.js");
}
