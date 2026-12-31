// End-to-end tests must never consume a real invitation or user account.
// Each fixture has its own HOME, workspace, room, login, and temporary files.
import { spawn, execFileSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  openSync,
  closeSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const splitTest = "scripts/split-test.js";
const sessionTest = "scripts/session-test.js";
const desktopTest = "scripts/desktop-session-test.js";
const languageTest = "scripts/language-test.js";
const routeTest = "scripts/route-test.js";
const suite = [
  routeTest,
  splitTest,
  desktopTest,
  sessionTest,
  "scripts/app-test.js",
  "scripts/resume-test.js",
  "switch-test.js",
  "plugin-test.js",
  "integration.js",
  "scripts/lifecycle-test.js",
  "rtc-smoke.js",
  languageTest,
  "scripts/library-test.js",
  "scripts/reading-test.js",
  "scripts/paging-test.js",
  "scripts/continuity-test.js",
];
const args = process.argv.slice(2);
const upgrade = args[0] === "--web-archive";
if (upgrade)
  assert(
    args.length === 3 && args[1] && args[2],
    "Pass the 0.7.0, 0.7.2, 0.7.3 or 0.8.0 Web ZIP and candidate release directory",
  );
const selected = upgrade ? [sessionTest] : args;
for (const name of selected)
  assert(suite.includes(name), "Choose a script in the browser suite");
const root = mkdtempSync(join(tmpdir(), "dsh-connect-"));
const processes = new Set();
const ports = new Set();
const env = Object.fromEntries(
  [
    "PATH",
    "TMPDIR",
    "SystemRoot",
    "TEMP",
    "TMP",
    "CHROMIUM",
    "TEST_ENGINE",
    "LD_LIBRARY_PATH",
    "PLAYWRIGHT_BROWSERS_PATH",
    "DSH_BIN",
    "LANG",
  ].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])),
);
async function freePort() {
  for (;;) {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address();
    await new Promise((resolve) => server.close(resolve));
    if (!ports.has(port)) {
      ports.add(port);
      return String(port);
    }
  }
}
function start(script, cfg, stdout = "inherit") {
  const child = spawn(process.execPath, [script], {
    env: cfg,
    stdio: ["ignore", stdout, stdout],
  });
  processes.add(child);
  child.once("exit", () => processes.delete(child));
  return child;
}
function terminate() {
  for (const child of processes) child.kill();
}
process.once("SIGTERM", terminate);
process.once("SIGINT", terminate);
async function fixture(
  label,
  direct,
  model,
  app,
  { directOnly = false, split = false } = {},
) {
  const dir = join(root, label + (app ? "-app" : split ? "-split" : ""));
  const relay = await freePort();
  const second = app
    ? process.env.SECOND_DESKTOP_DSH_BIN
    : process.env.SECOND_DSH_BIN;
  const cfg = {
    ...env,
    ...((direct || ((app || split) && label === "Office")) && second
      ? { DSH_BIN: second }
      : {}),
    HOME: join(dir, "home"),
    CONNECT_DIR: dir,
    DSH_TELEMETRY_DISABLED: "1",
    PROJECT: join(dir, "work"),
    DOCUMENTS_DIR: join(dir, "work"),
    DSH_PORT: await freePort(),
  };
  for (const p of [cfg.HOME, cfg.PROJECT]) mkdirSync(p, { recursive: true });
  const origin = "http://127.0.0.1:" + relay;
  const manage = (...args) =>
    execFileSync(process.execPath, ["manage.js", ...args], { env: cfg });
  if (directOnly) {
    cfg.DIRECT_PORT = await freePort();
    manage(
      "init",
      "--direct",
      "ws://127.0.0.1:" + cfg.DIRECT_PORT + "/",
      label,
    );
  } else if (app || split) {
    if (split) cfg.RELAY_ONLY = "1";
    manage("init", "--relay", origin, label);
    manage("set", "rtc", "off");
  } else manage("init", origin, label);
  if (model) {
    cfg.CONNECT_TEST_FIXTURE = "1";
    cfg.CONNECT_TEST_HOST = label;
    if (app) {
      cfg.CONNECT_TEST_TRACE = join(dir, "test-trace");
      mkdirSync(cfg.CONNECT_TEST_TRACE);
    }
    // Give the fixture its own package. Otherwise DSH can discover the
    // checkout's client entry before the plugin under test is even loaded.
    const fixture = join(dir, "provider");
    mkdirSync(fixture);
    const plugin = join(fixture, "model.mjs");
    copyFileSync(join(import.meta.dirname, "session-model.js"), plugin);
    writeFileSync(
      join(fixture, "package.json"),
      JSON.stringify({
        name: "dsh-local-test-model",
        private: true,
        type: "module",
      }),
    );
    appendFileSync(
      join(dir, "plugin.yml"),
      [
        "- insert:",
        "    - id: connect-test-model",
        "      name: " + JSON.stringify(plugin),
        "- id: agent-default-model",
        "  config:",
        "    provider: connect-test",
        "    model: local",
        "",
      ].join("\n"),
    );
  }
  if (direct) {
    cfg.DIRECT_PORT = await freePort();
    manage("set", "direct", "ws://127.0.0.1:" + cfg.DIRECT_PORT + "/");
  }
  const server = !directOnly && start("server.js", { ...cfg, PORT: relay });
  const log = join(dir, "web.log");
  const fd = openSync(log, "w", 0o600);
  const host = start("start.js", cfg, fd);
  closeSync(fd);
  for (let i = 0; i < 300; i++) {
    if (!processes.has(host) || (server && !processes.has(server)))
      throw Error("Fixture exited. Check DSH_BIN, Node.js and DSH versions.");
    const s = readFileSync(log, "utf8");
    if (
      directOnly &&
      s.includes("?token=") &&
      s.includes("DSH Connect · direct")
    )
      return cfg;
    if (/DSH Connect · (online|已上线)/.test(s) && s.includes("?token=")) {
      const r = await fetch(origin + "/health");
      assert.deepEqual(await r.json(), { protocol: 1 });
      console.log(label, "is ready");
      return cfg;
    }
    await delay(250);
  }
  throw Error(
    "Timed out waiting for DSH. Check DSH_BIN and the supported release list.",
  );
}
async function run(scripts, model, app = false) {
  if (!scripts.length) return;
  const split = scripts.includes(splitTest);
  const a = await fixture(model ? "Mobile" : "Studio", false, model, app, {
    split,
  });
  const b = await fixture(
    model ? "Office" : "Laptop",
    !app && !split,
    model,
    app,
    { split },
  );
  const testEnv = {
    ...a,
    TEST_WEB_MODE: process.env.TEST_WEB_MODE || "standalone",
    CONNECT_TEST_FIXTURE: "1",
    SECOND_CONNECT_DIR: b.CONNECT_DIR,
    ...(upgrade
      ? {
          WEB_BASELINE: args[1],
          WEB_RELEASE: args[2],
          WEB_PROFILE: join(root, "browser"),
        }
      : {}),
    ...(process.env.SECOND_DSH_BIN ? { MIXED_DSH: "1" } : {}),
  };
  for (const script of scripts) {
    // DSH persists an explicit locale on the host. Run that UI test on
    // its own profile so a later Chinese client still follows the browser.
    const host =
      script === languageTest
        ? await fixture("Language", false, false, false)
        : script === routeTest
          ? await fixture("Direct", false, false, false, { directOnly: true })
          : a;
    const child = start(script, { ...testEnv, ...host });
    const [status] = await once(child, "exit");
    assert.equal(status, 0, script + " failed");
    for (const cfg of [host, b]) {
      const devices = JSON.parse(
        readFileSync(join(cfg.CONNECT_DIR, "devices.json")),
      );
      assert.deepEqual(
        Object.keys(devices.allowed),
        [],
        "leftover test device",
      );
    }
  }
}
try {
  const tests = selected.length ? selected : suite;
  // Keep the synthetic model and the conversations it creates out of every
  // other test, including tests of an unconfigured DSH account.
  await run(
    tests.filter(
      (name) =>
        name !== sessionTest && name !== desktopTest && name !== splitTest,
    ),
    false,
  );
  if (tests.includes(splitTest)) await run([splitTest], true);
  if (tests.includes(sessionTest)) await run([sessionTest], true);
  // The older 0.3 Web fixture cannot run an in-app workspace. Test mixed
  // Desktop builds separately with SECOND_DESKTOP_DSH_BIN.
  if (tests.includes(desktopTest)) await run([desktopTest], true, true);
} finally {
  const done = Array.from(processes, (child) => once(child, "exit"));
  terminate();
  await Promise.allSettled(done);
  rmSync(root, { recursive: true, force: true });
}
