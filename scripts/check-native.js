// Audit immutable code from pristine published DSH packages and optional Desktop bundles.
import { reviewedReleases } from "../web/releases.js";
import { nativeCore } from "../web/core.js";
import { gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";

const packages = [
  "client-ui-brand-official",
  "client-ui-chat",
  "client-ui-workspace",
  "client-ui-conversation",
  "client-ui-session",
  "client-ui-session-status",
  "client-ui-sidebar-right",
  "client-ui-dockkit",
  "client-resources",
  "client-ui-file-drag",
  "client-ui-responsive",
  "client-ui-context-menu",
  "client-ui-settings",
  "api-session-controller",
  "api-workspace-controller",
  "api-remote-access",
  "client-file-upload",
  "api-remotes",
  "api-gateway",
  "typert-registry",
  "client-connection",
];
const read = (file) => readFileSync(file, "utf8");
const output = new URL("../web/pins.json", import.meta.url);
const update = process.argv.includes("--write");
// All comparisons happen on the maintainer's machine. The browser never
// normalizes code. Desktop may only differ by generated CSS module prefixes.
function compareCss(name, npm, desktop) {
  const css = /(?<![\w-])(_?[\w-]{6})_([a-zA-Z][\w-]*)/g;
  const other = desktop.matchAll(css);
  const prefixes = new Map();
  const mapped = npm.replace(css, (token, before, suffix) => {
    const next = other.next().value;
    assert(next && next[2] === suffix, name + ": unexpected token");
    if (!prefixes.has(before)) prefixes.set(before, next[1]);
    assert.equal(prefixes.get(before), next[1], name + ": ambiguous token");
    return next[0];
  });
  assert.equal(new Set(prefixes.values()).size, prefixes.size);
  assert(other.next().done && mapped === desktop, name + ": code changed");
}
const existing = JSON.parse(read(output));
const args = process.argv.slice(2);
const desktop = new Map();
const npm = new Map();
function register(root, builds) {
  assert(root && !root.startsWith("-"), "Expected node_modules/@deepseek-ai");
  const dir = join(root, "dsh-client-modules");
  const { version } = JSON.parse(read(join(dir, "package.json")));
  const commit = read(join(dir, "lib/index.js")).match(
    /const commit = "([0-9a-f]+)"/,
  )?.[1];
  assert(
    reviewedReleases.some((r) => r.version === version && r.commit === commit),
    "Unknown DSH release",
  );
  assert(!builds.has(version), "Duplicate release");
  builds.set(version, root);
}
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--write") continue;
  if (args[i] === "--mac-arm64") register(args[++i], desktop);
  else register(args[i], npm);
}
assert(
  npm.size && [...desktop.keys()].every((v) => npm.has(v)),
  "Pass the npm package root for each release before --mac-arm64 <desktop package root>",
);
function canonical(root, version, name) {
  const dir = join(root, "dsh-" + name);
  const pkg = JSON.parse(read(join(dir, "package.json")));
  assert.equal(pkg.name, "@deepseek-ai/dsh-" + name);
  assert.equal(pkg.version, version);
  // Match the combo provider before its installation-specific map directive.
  const code = read(join(dir, pkg.exports["./client"].default)).replace(
    /(?:\r?\n)?\/\/# sourceMappingURL=[^\r\n]*(?:\r?\n)?$/,
    "",
  );
  return (code.endsWith("\n") ? code : code + "\n") + ";\n";
}
const sha = (code) => createHash("sha256").update(code).digest("base64");
// Exercise both the per-module fallback and the prepared launch path with
// exact distribution bytes, including rejection of cross-build splices.
async function exercise(version, select, expected) {
  const rev = "abcdef123456";
  const cache = new Map();
  const files = packages.map((name) => {
    const code = canonical(select(name), version, name);
    const source =
      code +
      "//# sourceMappingURL=??@deepseek-ai/dsh-" +
      name +
      "/client.js.map&rev=" +
      rev +
      "\n";
    const sri = "sha256-" + sha(source);
    cache.set(sri, Buffer.from("\0" + source));
    return [rev, sri];
  });
  const { promise, resolve } = Promise.withResolvers();
  const initial = await nativeCore(
    {
      read: (key) => cache.get(key),
      write(key, bytes) {
        assert.equal(key, "profile");
        resolve(bytes);
      },
    },
    { version, files },
  );
  if (!expected) return assert.equal(initial, undefined);
  const profile = await promise;
  const restored = await nativeCore(
    {
      read(key) {
        assert.equal(key, "profile");
        return profile;
      },
    },
    { version, files },
  );
  for (const core of [initial, restored]) {
    assert(core);
    const { body, zip } = core.payload;
    assert.equal(core.integrity[core.url], expected);
    assert.equal("sha256-" + sha(zip ? gunzipSync(body) : body), expected);
  }
}
const result = {};
for (const [version, root] of npm) {
  const mac = desktop.get(version);
  const modules = {},
    changed = {};
  const normal = createHash("sha256"),
    native = createHash("sha256");
  for (const name of packages) {
    const code = canonical(root, version, name);
    modules[name] = sha(code);
    normal.update(code);
    if (!mac) continue;
    const built = canonical(mac, version, name);
    native.update(built);
    if (built === code) continue;
    compareCss(name, code, built);
    changed[name] = sha(built);
  }
  const pin = { modules, integrity: "sha256-" + normal.digest("base64") };
  if (mac && Object.keys(changed).length)
    pin.macArm64 = {
      modules: changed,
      integrity: "sha256-" + native.digest("base64"),
    };
  if (update) {
    assert(
      !existing[version]?.macArm64 || mac,
      "Include the Desktop build when updating pins",
    );
    result[version] = pin;
  } else {
    const { macArm64, ...standard } = existing[version];
    assert.deepEqual(pin, mac ? existing[version] : standard);
    assert.deepEqual(Object.keys(standard.modules), packages);
    await exercise(version, () => root, pin.integrity);
    if (pin.macArm64) {
      await exercise(version, () => mac, pin.macArm64.integrity);
      const names = Object.keys(changed);
      if (names.length > 1)
        await exercise(version, (name) => (name === names[0] ? mac : root));
    }
  }
  console.log(
    version,
    packages.length,
    "npm modules",
    ...(mac
      ? [
          "/",
          packages.length,
          "Desktop modules,",
          Object.keys(changed).length,
          "CSS variants",
        ]
      : []),
  );
}
if (update) {
  assert.equal(npm.size, reviewedReleases.length, "Include all reviewed releases");
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
}
