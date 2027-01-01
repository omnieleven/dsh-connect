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

const extension = "settings.remoteConnection.extensions";
function slotsFor(url, framed = false, version = "0.4.0-rc.2", late) {
  let module;
  const isolated = {
    location: new URL(url),
    dshDesktopBoot: { ready() {} },
    __DSH_BOOT__: { release: { version } },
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
    queueMicrotask,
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
        inject(name, run) {
          if (late && name === extension) {
            late.mount = run;
            return () => late.remove?.();
          }
          const stop = run();
          if (late && name === "settings.section") late.stop = stop;
          return stop;
        },
        register(options, component) {
          assert.equal(typeof component, "function");
          assert(!slots.has(options.name), "duplicate " + options.name);
          slots.set(options.name, options);
          return () => slots.delete(options.name);
        },
      },
    });
  return slots;
}
for (const version of ["0.4.0-rc.1", "0.4.0-rc.2", "0.4.0-rc.3", "0.4.1"]) {
  const desktop = slotsFor("dsh-app://app/", false, version);
  for (const slot of ["plugins.bundle.config", "plugins.bundle.activation"])
    assert.equal(desktop.get(slot)?.key, pkg.name, slot);
  const loopback = slotsFor("http://127.0.0.1:3000/", false, version);
  for (const slots of [desktop, loopback]) {
    const entry = slots.get("sidebar.footer.action");
    assert.equal(entry?.id, "dsh-connect");
    assert.equal(entry.inject().api.getSnapshot().local, true);
    assert.equal(entry.inject().api.getSnapshot().desktop, true);
    assert(!slots.has("conversation.hero.options"));
    assert.equal(slots.has("settings.section"), false);
    assert.equal(slots.has("settings.section.icon"), false);
    assert.equal(slots.has("settings.remoteConnection.content"), false);
    assert.equal(slots.has(extension), slots === loopback);
    assert.equal(slots.has("plugins.bundle.config"), slots === desktop);
  }
}
for (const version of ["0.4.0-rc.0", "0.5.0-rc.1", "0.5.0"]) {
  const outside = slotsFor("dsh-app://app/", false, version);
  assert(!outside.has("sidebar.footer.action"));
}
const late = {};
const legacy = slotsFor("http://127.0.0.1:3000/", false, "0.3.0-rc.5", late);
assert.equal(legacy.get("settings.section")?.id, "dsh-connect");
assert(!legacy.has("sidebar.footer.action"));
late.remove = late.mount();
assert.equal(legacy.get(extension)?.id, "dsh-connect");
assert(!legacy.has("settings.section") && !legacy.has("settings.section.icon"));
late.remove();
await Promise.resolve();
assert(!legacy.has(extension));
assert(legacy.has("settings.section") && legacy.has("settings.section.icon"));
late.remove = late.mount();
late.stop();
await Promise.resolve();
assert.equal(legacy.size, 0);
assert.equal(slotsFor("dsh-app://shell/").size, 0);
assert.equal(slotsFor("dsh-app://app/", true).size, 0);
assert.equal(slotsFor("https://app.example.org/").size, 0);
console.log(
  "Installed npm host, Desktop activation and settings slots verified",
);
