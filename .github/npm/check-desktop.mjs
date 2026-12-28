// Run against the *installed* npm artifact. A valid Cordis patch alone says
// nothing about whether the Desktop user gets an accessible setup panel.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(process.argv[2]);
const read = (file) => readFileSync(join(root, file), "utf8");
const pkg = JSON.parse(read("package.json"));
const inner = JSON.parse(read("plugin/package.json"));
for (const key of [
  "CONNECT_DIR",
  "HOST_RELAY",
  "DIRECT_PORT",
  "DIRECT_ONLY",
  "CONNECT_PROXY",
])
  delete process.env[key];

const profile = mkdtempSync(join(tmpdir(), "dsh-first-run-"));
try {
  const plugin = await import(pathToFileURL(join(root, pkg.main)));
  let route;
  plugin.apply({
    effect: (fn) => fn(),
    get: (name) =>
      name === "profileContext" ? { name: "desktop", dir: profile } : undefined,
    webServer: {
      register: (value) => {
        route = value;
      },
    },
  });
  assert.equal(route?.path, "/__connect");
  assert.equal(route.auth, "required");
  assert.deepEqual(readdirSync(profile), []);
} finally {
  rmSync(profile, { recursive: true, force: true });
}

function slotsFor(url, framed = false) {
  let module;
  const isolated = {
    location: new URL(url),
    dshDesktopBoot: { ready() {} },
    localStorage: { getItem: () => null },
    __ModuleLoader__: {
      load(value) {
        module = value;
      },
    },
  };
  const context = {
    window: isolated,
    top: framed ? {} : isolated,
    location: isolated.location,
  };
  runInNewContext(read(join("plugin", inner.exports["./client"])), context);
  assert.equal(module.id, "dsh-connect");
  const slots = new Map();
  // Component rendering is covered in the browser suite. Exercise the real
  // client entry's activation with Desktop's origin and the DSH slot contract.
  module
    .factory(() => ({}))
    .apply({
      effect: (fn) => fn(),
      locale: { register() {} },
      slots: {
        inject: (_, run) => run(),
        register(options, component) {
          assert.equal(typeof component, "function");
          slots.set(options.name, options);
        },
      },
    });
  return slots;
}
for (const origin of ["dsh-app://app/", "http://127.0.0.1:3000/"]) {
  const slots = slotsFor(origin);
  for (const slot of ["plugins.bundle.config", "plugins.bundle.activation"])
    assert.equal(slots.get(slot)?.key, pkg.name, slot);
  for (const slot of ["sidebar.footer.action", "settings.section"])
    assert.equal(slots.get(slot)?.id, "dsh-connect", slot);
  assert.equal(
    slots.get("plugins.bundle.config").inject().api.getSnapshot().local,
    true,
  );
}
assert.equal(slotsFor("dsh-app://shell/").size, 0);
assert.equal(slotsFor("dsh-app://app/", true).size, 0);
assert.equal(slotsFor("https://app.example.org/").size, 0);
console.log(
  "Installed npm host, Desktop activation and settings slots verified",
);
