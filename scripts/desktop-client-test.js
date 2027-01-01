import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createModel,
  parseLink,
  DESKTOP_STORE,
  SHORTCUTS,
  STORE,
} from "../ui/model.js";
import {
  guestGraph,
  localEntries,
  localChunk,
  permitted,
} from "../desktop/graph.js";
import { shellRelease } from "../web/releases.js";
import { desktopWorkspaceFrame } from "../web/bridge.js";

test("A newer Desktop can read old workspace snapshots without enabling deletion", () => {
  const baseline = {
    items: [{ name: "Studio" }],
    environments: [],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  };
  const item = (type, value) =>
    JSON.stringify({ type: "item", streamId: "1", value: { type, value } });
  for (const type of ["baseline", "replace"]) {
    const old = item(type, baseline);
    const normalized = desktopWorkspaceFrame(old);
    assert.equal(
      normalized,
      item(type, { ...baseline, capabilities: { sessionDelete: false } }),
    );
    const supported = item(type, {
      ...baseline,
      capabilities: { sessionDelete: true },
    });
    assert.equal(desktopWorkspaceFrame(supported), supported);
  }
  for (const other of [
    item("archived", baseline),
    item("baseline", { archivedSessionIds: [] }),
    "invalid",
  ]) {
    assert.equal(desktopWorkspaceFrame(other), other);
  }
});

const key = () => randomBytes(32).toString("hex");
const invitation = () => ({
  host: key(),
  room: key().slice(0, 32),
  relay: "wss://relay.example.org",
  invite: key(),
  name: "工作室",
});
const payload = (info) =>
  Buffer.from(JSON.stringify(info)).toString("base64url");

test("Desktop and Web accept code, bare payload and legacy invitations without following the wrapper", () => {
  const info = invitation();
  for (const url of [
    "http://127.0.0.1:3000/?token=example",
    "https://app.example.org/dsh/?login=qr#" + payload(info),
  ])
    assert.throws(() => parseLink(url), /nativeLogin/);
  const raw = payload({
    ...info,
    token: key(),
    secret: key(),
    device: key(),
    url: "https://other.example.org",
  });
  for (const link of [
    raw,
    "dsh-connect:" + raw,
    "https://web.example.org/#" + raw,
    "https://web.example.org/?mode=relay#" + raw,
  ]) {
    assert.deepEqual(parseLink(link), info);
  }
  for (const link of [
    "https://web.example.org/",
    "http://remote.example.org/#" + raw,
    "https://user@web.example.org/#" + raw,
    "blob:https://app.example.org/x#" + raw,
    "dsh-connect:" + payload({ ...info, relay: "" }),
    payload({ ...info, name: "X\u202E" }),
    payload({ ...info, invite: undefined }),
  ])
    assert.throws(() => parseLink(link));
});

test("A client-only Desktop keeps device grants and the selected session per peer, never a registration key or invitation", () => {
  const records = new Map();
  const storage = {
    getItem: (k) => records.get(k) ?? null,
    setItem: (k, v) => records.set(k, v),
  };
  const a = invitation(),
    b = invitation(),
    dials = [];
  const legacy = JSON.stringify({ [a.host]: { ...a, invite: undefined } });
  storage.setItem(SHORTCUTS, legacy);
  storage.setItem(
    STORE,
    JSON.stringify({ [a.host]: { ...a, device: key(), secret: key() } }),
  );
  const boot = () => {
    const model = createModel({
      local: true,
      storage,
      disconnect() {},
      connect(info, mode) {
        dials.push({ info, mode });
      },
    });
    model.boot();
    return model;
  };
  const model = boot();
  const { api } = model;
  assert.equal(api.getSnapshot().hosts.length, 0);
  const connect = (target, format) => {
    api.inspect(format + payload(target));
    assert(!JSON.stringify(api.getSnapshot()).includes(target.invite));
    api.mode("relay");
    api.accept();
    api.accept();
    assert.equal(dials.at(-1).mode, "relay");
    const other = { ...target, device: key(), secret: key() };
    delete other.invite;
    assert.equal(model.authenticated(other), undefined);
    model.loading("relay");
    model.ready();
    return other;
  };
  const first = connect(a, "dsh-connect:");
  model.remember(first, "session-a");
  const second = connect(b, "https://web.example.org/#");
  model.remember(first, "stale");
  model.remember(second, "session-b");
  model.remember(second, "/bad");
  api.stop();
  assert.equal(storage.getItem(SHORTCUTS), legacy);
  assert(!storage.getItem(DESKTOP_STORE).includes(a.invite));
  const restored = boot();
  assert.equal(dials.length, 2);
  assert.equal(restored.api.getSnapshot().current, null);
  assert.equal(restored.api.getSnapshot().hosts.length, 2);
  for (const hidden of [
    first.secret,
    second.secret,
    first.device,
    "session-a",
    "session-b",
  ])
    assert(!JSON.stringify(restored.api.getSnapshot()).includes(hidden));
  restored.api.choose(a.host);
  assert(dials.at(-1).info.secret === first.secret);
  assert.equal(restored.authenticated(first), "session-a");
  restored.api.choose(b.host);
  assert(dials.at(-1).info.secret === second.secret);
  assert.equal(restored.authenticated(second), "session-b");
  restored.api.forget(b.host);
  assert.equal(restored.api.getSnapshot().current, null);
  assert(!storage.getItem(DESKTOP_STORE).includes("session-b"));
  restored.api.inspect(payload({ ...a, invite: key() }));
  restored.api.accept();
  assert.equal(
    restored.authenticated({ ...first, device: key(), secret: key() }),
    undefined,
  );
  assert(!storage.getItem(DESKTOP_STORE).includes("session-a"));
});

test("The CLI pins old implicit relay origins and can start a new host without Web", (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "connect-relay-only-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const execute = (...args) =>
    spawnSync(process.execPath, ["manage.js", ...args], {
      env: { PATH: process.env.PATH, CONNECT_DIR: dir },
      encoding: "utf8",
    });
  const read = (name) => fs.readFileSync(join(dir, name), "utf8");
  const cfg = () => JSON.parse(read("host.json"));
  const relay = "https://relay.example.org";
  assert.equal(execute("init", "--relay", relay, "Host").status, 0);
  assert.equal(cfg().url, "");
  assert.equal(cfg().relay, relay);
  assert.equal(execute("invite", "--no-print").status, 0);
  assert(
    fs
      .readFileSync(join(dir, "pair.png"))
      .subarray(1, 4)
      .equals(Buffer.from("PNG")),
  );
  const code = read("invite.txt").trim();
  assert(code.startsWith("dsh-connect:"));
  assert.equal(parseLink(code).relay, relay);
  assert.equal(execute("revoke", "invite").status, 0);
  const previous = cfg();
  fs.writeFileSync(
    join(dir, "host.json"),
    JSON.stringify({ ...previous, relay: undefined, url: relay }),
  );
  assert.equal(execute("set", "url", "https://app.example.org").status, 0);
  assert.equal(cfg().relay, relay);
  assert.equal(execute("set", "relay", "").status, 1);
  assert.equal(execute("set", "url", "").status, 0);
  assert.deepEqual(cfg(), previous);
});

const prefix = "@deepseek-ai/dsh-";
const rev = "0123456789ab";
function entry(suffix) {
  const id = prefix + suffix;
  return {
    id,
    rev,
    url: "plugins/??" + id + "/client.js&rev=" + rev,
    config: { private: "LOCAL_ONLY" },
  };
}
const local = {
  release: shellRelease,
  entries: [
    "client-modules",
    "client-connection",
    "client-ui-renderer",
    "client-ui-workspace",
    "client-ui-chat",
    "api-remotes",
    "api-gateway",
    "api-session-controller",
    "client-ui-react",
    "device-hub",
    "client-ui-device-info",
    "client-remote-connection",
    "client-ui-theme",
    "client-ui-plugins",
    "desktop-host",
  ].map(entry),
};
test("The Desktop graph accepts only reviewed local entries and revision-bound lazy chunks", () => {
  const source = { rows: localEntries(local), release: local.release };
  assert.throws(() =>
    localEntries({ ...local, entries: [...local.entries, local.entries[0]] }),
  );
  assert.throws(() =>
    localEntries({
      ...local,
      entries: [{ ...local.entries[0], rev: [local.entries[0].rev] }],
    }),
  );
  const remote = {
    release: shellRelease,
    entries: [
      ...local.entries.map((row) => ({
        ...row,
        url: "https://untrusted.invalid/x",
        inject: ["untrusted"],
        config: {
          preference: "dark",
          fontSize: 18,
          private: "REMOTE_ONLY",
          textFontFamily: "untrusted",
        },
      })),
      { id: "dsh-connect" },
      { id: "external-plugin" },
    ],
  };
  const graph = guestGraph(source, remote);
  assert(graph.entries.some((row) => row.id === prefix + "device-hub"));
  assert(
    graph.entries.some((row) => row.id === prefix + "client-ui-device-info"),
  );
  assert(
    !graph.entries.some(
      (row) => row.id === prefix + "client-remote-connection",
    ),
  );
  const earlier = { version: "0.4.0-rc.1", commit: "ffc697b" };
  const next = { version: "0.4.0-rc.3", commit: "1a2b3c4" };
  for (const client of [shellRelease, earlier, next]) {
    const rows = localEntries({ ...local, release: client });
    for (const host of [shellRelease, earlier, next])
      assert.deepEqual(
        guestGraph({ rows, release: client }, { ...remote, release: host })
          .release,
        client,
      );
  }
  assert(
    !/untrusted|external-plugin|LOCAL_ONLY|REMOTE_ONLY|desktop-host|client-ui-plugins/.test(
      JSON.stringify(graph),
    ),
  );
  assert.equal(
    graph.entries.find((x) => x.id.endsWith("ui-theme")).config.fontSize,
    18,
  );
  const chunk =
    "plugins/" +
    prefix +
    "client-ui-react/client.react-jsx-runtime.js?rev=" +
    rev;
  assert.equal(localChunk(graph.entries, chunk), "/" + chunk);
  for (const path of [
    chunk + "&more",
    chunk.split("?")[0],
    chunk.replace("react-jsx-runtime", "../x"),
    chunk.replace("client-ui-react", "desktop-host"),
    "https://untrusted.invalid/" + chunk,
    chunk.replace(rev, "a".repeat(12)),
  ])
    assert.equal(localChunk(graph.entries, path), undefined);
  assert.throws(() =>
    localEntries({ ...local, release: { ...shellRelease, commit: "other" } }),
  );
  assert.throws(() =>
    localEntries({
      ...local,
      entries: [{ ...entry("client-modules"), url: "/owner" }],
    }),
  );
  for (const manifest of [
    null,
    {},
    { ...remote, release: { version: "0.4.0" } },
    { ...remote, release: { ...next, version: "0.5.0-rc.1" } },
    { ...remote, release: { ...earlier, commit: shellRelease.commit } },
    { ...remote, release: { version: "0.3.0-rc.5", commit: "2166715" } },
    { ...remote, entries: remote.entries.slice(1) },
    { ...remote, entries: [...remote.entries, remote.entries[0]] },
  ])
    assert.throws(() => guestGraph(source, manifest));
});

test("Guest ports cannot choose another origin, target the local owner, or load scripts", () => {
  const req = {
    method: "POST",
    path: "/api/session/create",
    body: new ArrayBuffer(1),
  };
  assert(permitted(req));
  assert(permitted({ path: "/api/remote.mux", socket: true }));
  for (const path of [
    "/__connect",
    "/plugins/client.js",
    "/api/../__connect",
    "/api/%2e%2e/x",
    "//localhost/api/session/create",
    "/api//x",
    "/api/x?redirect=1",
    "/api/x#fragment",
    "/api/remote.mux",
    "https://app.invalid/api/x",
    "/api/file\\x",
  ])
    assert(!permitted({ ...req, path }));
  for (const message of [
    null,
    {},
    { ...req, method: "GET" },
    { ...req, socket: true },
    { ...req, body: "{}" },
    { path: "/api/remote.mux/", socket: true },
  ])
    assert(!permitted(message));
});

test("One host has multiple ordered routes. A LAN address is never a Web route or an arbitrary URL", async () => {
  const { dialPlan } = await import("../web/link.js");
  const { lanEndpoint, privateAddress } = await import("../ui/config.js");
  const { acceptsLan, interfaces } = await import("../lan.js");
  const ipv4 = (...parts) => parts.join(".");
  const lan = { address: ipv4(192, 168, 6, 8), port: 42312 };
  const info = { ...invitation(), lan, direct: "wss://direct.example.org/ws" };
  const types = (obj, allow, mode = "auto") =>
    dialPlan(obj, mode, allow).map((x) => x.type);
  assert.deepEqual(types(info, true), ["lan", "direct", "relay"]);
  assert.deepEqual(types(info, false), ["direct", "relay"]);
  assert.deepEqual(types(info, true, "relay"), ["relay"]);
  assert.deepEqual(types({ ...info, relay: null }, true), ["lan", "direct"]);
  assert.deepEqual(types({ ...info, relay: null }, false), ["direct"]);
  assert.deepEqual(
    types({ ...info, relay: null, direct: undefined }, false),
    [],
  );
  assert.deepEqual(parseLink(payload({ ...info, relay: null })).relay, null);
  assert.throws(() => parseLink(payload({ ...invitation(), relay: null })));
  for (const address of [
    "localhost",
    "127.0.0.1",
    ipv4(8, 8, 8, 8),
    ipv4(169, 254, 0, 1),
    ipv4(172, 32, 1, 2),
    ipv4(10, "01", 2, 3),
    ipv4(10, 1, 2, 256),
    lan.address + "/",
    "example.org",
    "::1",
    0,
  ]) {
    assert(!privateAddress(address));
    assert.throws(() =>
      parseLink(payload({ ...info, lan: { ...lan, address } })),
    );
  }
  for (const port of [0, 80, 443, 1.2, "3333", 65536])
    assert.throws(() => lanEndpoint({ ...lan, port }));
  assert(acceptsLan(ipv4(192, 168, 6, 7), { ...lan, prefix: 24 }));
  assert(!acceptsLan(ipv4(192, 168, 8, 7), { ...lan, prefix: 24 }));
  const row = {
    family: "IPv4",
    address: lan.address,
    cidr: lan.address + "/24",
  };
  assert.deepEqual(
    interfaces({
      eth: [row, { ...row, internal: true }, { ...row, family: "IPv6" }],
    }),
    [{ address: lan.address, name: "eth", prefix: 24 }],
  );
  let web = createModel({
    storage: {
      getItem() {
        return null;
      },
    },
  });
  web.boot();
  assert.throws(
    () => web.api.inspect(payload({ ...info, relay: null, direct: undefined })),
    /desktopOnly/,
  );
  web.api.inspect(payload(info));
  assert.equal(web.api.getSnapshot().review.lan, undefined);
  assert.equal(web.api.getSnapshot().review.relay, info.relay);
});

test("A direct-only CLI host needs no registration or web origin. A private relay code cannot be used as an invite", async (t) => {
  const { parseRelayCode, relayPrefix } = await import("../ui/config.js");
  const dir = fs.mkdtempSync(join(tmpdir(), "dsh-direct-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const token = key();
  const run = (...args) =>
    spawnSync(process.execPath, ["manage.js", ...args], {
      env: { PATH: process.env.PATH, CONNECT_DIR: dir, RELAY_SECRET: token },
      encoding: "utf8",
    });
  const read = (name) => fs.readFileSync(join(dir, name), "utf8").trim();
  const direct = "wss://direct.example.org/socket";
  const relay = "https://relay.example.org";
  assert.equal(run("init", "--direct", direct, "Study").status, 0);
  const orig = JSON.parse(read("host.json"));
  assert(
    !orig.url &&
      !orig.relay &&
      !orig.token &&
      !fs.existsSync(join(dir, "server.json")),
  );
  assert.equal(run("relay-code").status, 1);
  assert.equal(run("invite", "--no-print").status, 0);
  const invite = read("invite.txt");
  const first = parseLink(invite);
  assert.equal(first.relay, null);
  assert.equal(first.direct, direct);
  assert(!JSON.stringify(first).includes(token));
  assert.throws(() => parseRelayCode(invite));
  assert.equal(run("set", "relay", relay).status, 0);
  const code = run("relay-code").stdout.trim();
  assert(code.startsWith(relayPrefix));
  assert.throws(() => parseLink(code));
  assert.throws(() => parseLink(code.slice(relayPrefix.length)));
  const settings = parseRelayCode(code);
  assert(settings.token === token && settings.relay === relay && !settings.url);
  assert.equal(run("invite", "--no-print").status, 0);
  const next = parseLink(read("invite.txt"));
  assert.equal(next.host, first.host);
  assert.equal(next.room, first.room);
  assert.equal(next.direct, first.direct);
  assert.equal(next.relay, relay);
  assert(!JSON.stringify(next).includes(token));
});

test("An invitation only reuses the local grant after approval for the same host and room", () => {
  const a = invitation();
  const device = { ...a, device: key(), secret: key() };
  delete device.invite;
  const local = new Map([
    [DESKTOP_STORE, JSON.stringify({ [a.host]: device })],
  ]);
  const storage = {
    getItem: (k) => local.get(k) ?? null,
    setItem: (k, v) => local.set(k, v),
  };
  const calls = [];
  const model = createModel({
    local: true,
    storage,
    disconnect() {},
    connect(v) {
      calls.push(v);
    },
  });
  const api = model.api;
  model.boot();
  const forged = { device: key(), secret: key() };
  api.inspect(payload({ ...a, canUpdate: 1, prior: forged }));
  assert.equal(api.getSnapshot().review.renew, true);
  assert.equal(calls.length, 0);
  assert(!JSON.stringify(api.getSnapshot()).includes(device.secret));
  api.accept();
  assert(
    calls[0].prior.device === device.device &&
      calls[0].prior.secret === device.secret,
  );
  assert(!JSON.stringify(api.getSnapshot()).includes(device.secret));
  for (const v of [
    a,
    { ...a, room: key().slice(0, 32), canUpdate: 1 },
    { ...a, host: key(), canUpdate: 1 },
  ]) {
    api.inspect(payload({ ...v, prior: forged }));
    api.accept();
    assert.equal(calls.at(-1).prior, undefined);
  }
  api.inspect(payload({ ...a, canUpdate: 1 }));
  local.delete(DESKTOP_STORE);
  api.accept();
  assert.equal(api.getSnapshot().message, "unpaired");
  api.accept();
  assert.equal(calls.length, 4);
});

test("Private relay addresses carry exactly one registration, never an invitation or host identity", async () => {
  const { parseRelayCode, relayAccessAddress } =
    await import("../ui/config.js");
  const token = key();
  const relay = "https://relay.example.org";
  const web = "https://web.example.org";
  for (const [address, url] of [
    [relay, relay],
    [relay, ""],
    [relay, web],
    [relay + ":444", web],
    ["wss://relay.example.org", web],
    ["wss://relay.example.org", ""],
    ["https://[::1]:3443", "https://[::1]:3443"],
    ["ws://localhost:3099", "http://localhost:3080"],
    ["http://127.0.0.1:3080", "http://127.0.0.1:3080"],
  ]) {
    const settings = { relay: address, url, token };
    const input = { ...invitation(), ...settings, secretKey: key() };
    const code = relayAccessAddress(input);
    assert(code.startsWith("dsh-relay://" + new URL(address).host + "#"));
    assert(!code.includes(input.secretKey) && !code.includes(input.invite));
    assert(!code.includes(input.room) && !code.includes(input.host));
    assert.deepEqual(parseRelayCode(code), settings);
    assert.deepEqual(
      parseRelayCode(
        "dsh-relay:" +
          payload({
            type: "relay-registration",
            ...settings,
          }),
      ),
      settings,
    );
    assert.throws(() => parseLink(code));
  }
  const base = "dsh-relay://relay.example.org#";
  assert(relayAccessAddress({ url: relay, token }) === base + token);
  assert.throws(() => relayAccessAddress({ relay: null, token }));
  assert.throws(() => relayAccessAddress({ relay, token: key().slice(1) }));
  for (const code of [
    relay,
    token,
    "dsh-connect:" + payload(invitation()),
    base,
    base + token.slice(1),
    base + token + "a",
    base + token + "&scheme=http",
    base + token + "&scheme=ws",
    base + token + "&scheme=https",
    base + token + "&scheme=wss&scheme=wss",
    base + token + "&web=&web=",
    base + token + "&web=%FF",
    base + token + "&web=" + encodeURIComponent("https://user@web.example.org"),
    base + token + "&web=" + encodeURIComponent(web + "/path/.."),
    base + token + "&web=" + encodeURIComponent("http://web.example.org"),
    base + token + "&token=" + token,
    base + token + "#more",
    base + token + "?more",
    ...[
      "a@",
      "a:b@",
      "a/",
      "a?",
      "a\\",
      "a:",
      "a%40",
      "a#",
      "a ",
      "[abcd]:",
    ].map((extra) => "dsh-relay://" + extra + "relay.example.org#" + token),
    "dsh-relay:" +
      payload({
        type: "relay-registration",
        relay,
        url: web,
        token,
        extra: true,
      }),
    "dsh-relay:" +
      payload({
        type: "relay-registration",
        relay,
        url: web,
        token,
        invite: key(),
      }),
    "dsh-relay:" +
      payload({ type: "relay-registration", relay, url: web, token }).repeat(
        100,
      ),
  ])
    assert.throws(() => parseRelayCode(code), {
      message: "invalid relay code",
    });
});

function installFixture(profile, pkg) {
  const module = join(profile, "node_modules", pkg);
  fs.mkdirSync(join(module, "plugin"), { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    join(module, "package.json"),
    JSON.stringify({
      name: pkg,
      main: "./plugin/entry.js",
      dsh: { bundle: { patch: "./cordis.patch.yml" } },
    }),
  );
  fs.writeFileSync(join(module, "plugin", "entry.js"), "");
  fs.writeFileSync(join(module, "cordis.patch.yml"), "");
}

test("Deployment exports only on request and can provision a clean local Desktop without sharing host identity", (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "connect-deploy-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = join(root, ".dsh");
  const profile = join(home, "profiles", "desktop");
  const dir = join(profile, ".dsh-connect");
  const deploy = join(root, "service");
  const token = key();
  const env = {
    PATH: process.env.PATH,
    DSH_HOME: home,
    CONNECT_DIR: deploy,
    RELAY_SECRET: token,
  };
  const run = (...args) => {
    const result = spawnSync(process.execPath, ["manage.js", ...args], {
      env,
      encoding: "utf8",
    });
    assert(!result.stderr.includes(token));
    if (!(args[0] === "relay-address" && result.status === 0))
      assert(!result.stdout.includes(token));
    return result;
  };
  const read = (folder, file) =>
    JSON.parse(fs.readFileSync(join(folder, file + ".json"), "utf8"));
  const relay = "https://relay.example.org";
  assert.equal(run("init", relay, "Personal").status, 0);
  assert.equal(run("invite", "--no-print").status, 0);
  const source = read(deploy, "host");
  const devices = read(deploy, "devices");
  assert(devices.invite);
  assert(
    run("relay-address").stdout.trim() ===
      "dsh-relay://relay.example.org#" + token,
  );
  const standalone = join(root, "standalone");
  const importHost = (input) => {
    const proc = spawnSync(
      process.execPath,
      ["manage.js", "init", "--relay-address", "Secondary"],
      {
        env: { PATH: process.env.PATH, CONNECT_DIR: standalone },
        encoding: "utf8",
        input,
      },
    );
    assert(!proc.stdout.includes(token) && !proc.stderr.includes(token));
    return proc.status;
  };
  const privateAddress = run("relay-address").stdout;
  for (const raw of [
    relay,
    token,
    privateAddress + privateAddress,
    privateAddress.repeat(80),
  ]) {
    assert.equal(importHost(raw), 1);
    assert(!fs.existsSync(standalone));
  }
  assert.equal(importHost(privateAddress), 0);
  const other = read(standalone, "host");
  assert(
    other.token === token &&
      other.url === relay &&
      other.relay === relay &&
      other.name === "Secondary",
  );
  assert(other.publicKey !== source.publicKey && other.room !== source.room);
  assert.equal(importHost(privateAddress), 1);
  assert.deepEqual(read(standalone, "host"), other);
  assert.equal(run("relay-address", "unrecognized").status, 1);
  assert.equal(run("relay-address", "--copy", "extra").status, 1);
  assert.equal(run("relay-code", "--copy").status, 1);
  env.DIRECT_ONLY = "1";
  assert.equal(run("relay-address").status, 1);
  delete env.DIRECT_ONLY;
  const connect = () => run("connect-desktop").status;
  assert.equal(connect(), 1);
  assert(!fs.existsSync(home));
  const pkg = "@example/dsh-connect";
  const module = join(profile, "node_modules", pkg);
  fs.mkdirSync(module, { recursive: true, mode: 0o700 });
  const manifest = join(profile, "package.json");
  const meta = {
    dependencies: { [pkg]: "1" },
    dsh: { profile: { bundles: [pkg] } },
  };
  fs.writeFileSync(manifest, JSON.stringify(meta));
  assert.equal(connect(), 1);
  fs.writeFileSync(join(module, "package.json"), JSON.stringify({ name: pkg }));
  assert.equal(connect(), 1);
  installFixture(profile, pkg);
  fs.writeFileSync(manifest, JSON.stringify({ ...meta, dependencies: {} }));
  assert.equal(connect(), 1);
  fs.writeFileSync(manifest, JSON.stringify(meta));
  for (const loc of [home, profile]) {
    const path = join(loc, ".env");
    fs.writeFileSync(path, "export CONNECT_DIR = managed\n");
    assert.equal(connect(), 1);
    fs.writeFileSync(path, "UNRELATED_SETTING=ok\n");
  }
  env.HOST_RELAY = "wss://relay.example.org";
  assert.equal(connect(), 1);
  delete env.HOST_RELAY;
  if (process.platform !== "win32") {
    const target = join(root, "target");
    fs.mkdirSync(target, { mode: 0o700 });
    fs.symlinkSync(target, dir);
    assert.equal(connect(), 1);
    assert.deepEqual(fs.readdirSync(target), []);
    fs.unlinkSync(dir);
    fs.mkdirSync(dir, { mode: 0o700 });
    fs.chmodSync(dir, 0o755);
    assert.equal(connect(), 1);
    fs.chmodSync(dir, 0o700);
  } else fs.mkdirSync(dir);
  const marker = join(dir, "unrelated");
  fs.writeFileSync(marker, "preserve");
  assert.equal(connect(), 1);
  assert.equal(fs.readFileSync(marker, "utf8"), "preserve");
  fs.unlinkSync(marker);
  assert.equal(connect(), 0);
  const local = read(dir, "host");
  assert(local.token === token && local.url === relay && local.relay === relay);
  assert(local.room !== source.room && local.secretKey !== source.secretKey);
  assert(local.publicKey !== source.publicKey);
  assert.deepEqual(read(dir, "devices"), { allowed: {} });
  assert.equal(connect(), 1);
  assert.deepEqual(read(dir, "host"), local);
  assert.deepEqual(read(deploy, "host"), source);
  assert.deepEqual(read(deploy, "devices"), devices);
  if (process.platform !== "win32")
    for (const file of ["host", "server", "devices"])
      assert.equal(fs.statSync(join(dir, file + ".json")).mode & 0o777, 0o600);
});

test("Cloudflare onboarding never prints the private address and never modifies Desktop in CI without opt-in", (t) => {
  // The fake CLI runs in a separate temporary checkout with no account or
  // network client. Only the deploy coordinator and host management are real.
  const root = fs.mkdtempSync(join(tmpdir(), "connect-onboard-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const here = new URL("../", import.meta.url);
  const file = (name, content) => {
    fs.writeFileSync(join(root, name), content);
  };
  fs.mkdirSync(join(root, "node_modules/cf/bin"), { recursive: true });
  file("package.json", JSON.stringify({ type: "module" }));
  file(
    "manage.js",
    "import " + JSON.stringify(new URL("manage.js", here).href),
  );
  const deploy = fs.readFileSync(new URL("deploy.js", here), "utf8");
  file("deploy.js", deploy.replaceAll('from "./', 'from "' + here.href));
  const check =
    "if(process.env.RELAY_SECRET || !/^[a-f0-9]{64}$/.test(process.env.HOST_HASH))process.exit(1);";
  file("build.js", check);
  file(
    "node_modules/cf/bin/cf",
    check +
      'if(process.argv[2]!=="deploy")process.exit(1);' +
      'console.log(process.env.RELAY_NAME+".test."+"workers.dev")',
  );
  const dir = join(root, "deployment"),
    home = join(root, ".dsh");
  const profile = join(home, "profiles", "desktop");
  const pkg = "@example/dsh-connect";
  fs.mkdirSync(join(profile, "node_modules", pkg), {
    recursive: true,
    mode: 0o700,
  });
  fs.writeFileSync(
    join(profile, "package.json"),
    JSON.stringify({
      dsh: { profile: { bundles: [pkg] } },
      dependencies: { [pkg]: "1" },
    }),
  );
  installFixture(profile, pkg);
  const token = key();
  const env = {
    PATH: process.env.PATH,
    CI: "1",
    SKIP_LOGIN: "1",
    DSH_HOME: home,
    RELAY_NAME: "personal",
    CONNECT_DIR: dir,
    RELAY_SECRET: token,
  };
  const run = (...args) => {
    const proc = spawnSync(process.execPath, ["deploy.js", ...args], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    const output = proc.stdout + proc.stderr;
    assert(!output.includes(token) && !output.includes("dsh-relay:"));
    return proc;
  };
  assert.equal(run("--copy", "--dry-run").status, 1);
  assert.equal(run("--unknown").status, 1);
  assert.equal(run("--dry-run").status, 0);
  assert(!fs.existsSync(dir));
  const first = run();
  assert.equal(first.status, 0);
  assert(first.stdout.includes("relay-address --copy"));
  const host = join(profile, ".dsh-connect", "host.json");
  assert(!fs.existsSync(host));
  const config = JSON.parse(fs.readFileSync(join(dir, "host.json")));
  assert(
    config.token === token &&
      config.url === config.relay &&
      config.url === "https://" + "personal.test." + "workers.dev",
  );
  assert.equal(run("--connect-desktop").status, 0);
  const saved = fs.readFileSync(host, "utf8");
  const linked = JSON.parse(saved);
  assert(
    linked.token === token &&
      linked.relay === config.relay &&
      linked.room !== config.room,
  );
  assert.equal(run("--connect-desktop").status, 1);
  assert(saved === fs.readFileSync(host, "utf8"));
  fs.writeFileSync(join(dir, "server.json"), JSON.stringify({ hash: key() }));
  assert.equal(run().status, 1);
  assert.equal(run("--dry-run").status, 0);
  assert(saved === fs.readFileSync(host, "utf8"));
});
