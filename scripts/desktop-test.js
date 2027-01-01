// Run by node --test in a separate process. All credentials, hosts, ports,
// and files belong to this test process. No installed DSH or user data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter, once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { WebSocketServer } from "ws";
import {
  bundleHost,
  localHost,
  newHost,
  writeNewHost,
} from "../host-config.js";
import { applyBundle } from "../plugin.js";
import { installAdmin } from "../admin.js";
import { connectionPlan, relayOrigin, parseRelayCode } from "../ui/config.js";

for (const key of [
  "CONNECT_DIR",
  "HOST_RELAY",
  "DIRECT_PORT",
  "DIRECT_ONLY",
  "CONNECT_PROXY",
])
  delete process.env[key];

const token = () => randomBytes(32).toString("hex");
const cookie = () =>
  "dsh-desktop-session=" + randomBytes(32).toString("base64url");

function fixture(t, version = "0.4", admin) {
  const root = fs.mkdtempSync(join(tmpdir(), "connect-profile-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = { name: "desktop", dir: root };
  const dir = join(root, ".dsh-connect");
  const owner = { principal: { kind: "owner" } };
  const credential = cookie();
  const services = {
    profileContext: profile,
    [version === "0.4"
      ? "connection:authentication"
      : "connection.authentication"]: {
      register() {},
      authenticate({ headers }) {
        return headers.cookie === credential
          ? { peer: owner }
          : { rejection: 401 };
      },
    },
  };
  const cleanups = [];
  let route;
  function stop() {
    while (cleanups.length) cleanups.pop()();
  }
  t.after(stop);
  function enable() {
    const ctx = {
      get: (id) => services[id],
      inject() {},
      effect: (fn) => cleanups.push(fn()),
      clientModules: { onGraphChanged: () => () => {} },
      webServer: {
        port: 23456,
        register: (value) => {
          assert(!route);
          assert.equal(value.path, "/__connect");
          assert.equal(value.auth, "required");
          route = value;
          return () => {
            route = undefined;
          };
        },
      },
    };
    if (admin) installAdmin(ctx, admin.host, admin.copy);
    else applyBundle(ctx);
  }
  async function post({
    peer = owner,
    headers = {},
    ip = "127.0.0.1",
    setup,
    update,
    res = new EventEmitter(),
  } = {}) {
    const body =
      update === undefined && setup === undefined
        ? ""
        : JSON.stringify(update ?? setup);
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      method: "POST",
      socket: { remoteAddress: ip },
      headers: {
        host: "127.0.0.1:23456",
        cookie: credential,
        "x-connect-local": "1",
        ...(body
          ? {
              [update === undefined ? "x-connect-setup" : "x-connect-update"]:
                "1",
              "content-type": "application/json",
            }
          : {}),
        ...headers,
      },
    });
    let status = 200;
    let data;
    const output = {};
    Object.assign(res, {
      setHeader(key, value) {
        output[key] = value;
      },
      writeHead(code) {
        status = code;
        return res;
      },
      end(body) {
        if (body) data = JSON.parse(body);
      },
    });
    await route.handler(req, res, peer);
    assert.equal(output["cache-control"], "no-store");
    return { status, data };
  }
  return { profile, dir, credential, stop, enable, post };
}

test(
  "Desktop activation exposes setup without creating an identity or trusting a missing Origin",
  { timeout: 15000 },
  async (t) => {
    for (const version of ["0.4", "0.3"]) {
      const { dir, credential, post, enable } = fixture(t, version);
      enable();
      assert.deepEqual(await post(), {
        status: 200,
        data: { setup: "newHost" },
      });
      const web = { origin: "http://127.0.0.1:23456", cookie: undefined };
      assert.deepEqual((await post({ headers: web })).data, {
        setup: "setupCLI",
      });
      for (const input of [
        { peer: { principal: { kind: "guest" } } },
        { peer: { principal: { kind: "owner" } } },
        { ip: "::1" },
        { headers: { cookie: undefined } },
        { headers: { cookie: cookie() } },
        { headers: { cookie: credential + "; other=1" } },
        { headers: { host: "localhost:23456" } },
        { headers: { origin: "dsh-app://app" } },
        { headers: { origin: "null" } },
        { headers: { origin: "https://example.org" } },
        { headers: { "x-connect-local": undefined } },
        { headers: web, setup: {} },
        { headers: { "content-type": "text/plain" }, setup: {} },
        { headers: { "x-issue-invite": "1" }, setup: {} },
      ])
        assert.equal((await post(input)).status, 403);
      assert(!fs.existsSync(dir));
    }
  },
);

test(
  "Desktop setup validates input before dialing or writing anything",
  { timeout: 15000 },
  async (t) => {
    const { enable, post, dir } = fixture(t);
    enable();
    const values = {
      name: "Computer",
      relay: "https://relay.example.org",
      url: "https://app.example.org",
      token: token(),
    };
    for (const [change, reason] of [
      [{}, "confirmTarget"],
      [
        { confirmWeb: values.url, confirmRelay: "wss://other.example.org" },
        "confirmTarget",
      ],
      [{ name: " " }, "invalidName"],
      [{ name: "bad\nname" }, "invalidName"],
      [{ token: "short" }, "invalidToken"],
      [{ url: "http://example.org" }, "invalidAddress"],
      [{ url: "https://example.org/?query" }, "invalidAddress"],
      [{ relay: "" }, "invalidAddress"],
      [{ relay: undefined }, "invalidAddress"],
      [{ relay: "ws://relay.example.org" }, "invalidAddress"],
      [{ relay: "https://user@relay.example.org" }, "invalidAddress"],
      [{ dir: "other" }, "invalidSetup"],
      [{ name: "x".repeat(9000) }, "invalidSetup"],
    ]) {
      const { data } = await post({ setup: { ...values, ...change } });
      assert.deepEqual(data, { setup: "newHost", error: reason });
    }
    assert(!fs.existsSync(dir));
  },
);

test(
  "Only an authenticated relay upgrade commits the host, and a repeat or restart preserves paired devices",
  { timeout: 15000 },
  async (t) => {
    const { dir, enable, post, stop } = fixture(t);
    const key = token();
    const server = createServer();
    const ws = new WebSocketServer({ noServer: true });
    const accepted = Promise.withResolvers();
    let dials = 0;
    server.on("upgrade", (request, socket, head) => {
      dials++;
      if (request.headers.authorization !== "Bearer " + key)
        return socket.end(
          "HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n",
        );
      const finish = () => ws.handleUpgrade(request, socket, head, () => {});
      if (dials === 2) accepted.resolve(finish);
      else finish();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      stop();
      for (const client of ws.clients) client.terminate();
      ws.close();
      server.close();
    });
    const input = {
      name: "Studio",
      url: "https://example.org",
      relay: "ws://127.0.0.1:" + server.address().port,
      confirmWeb: "https://example.org",
      confirmRelay: "ws://127.0.0.1:" + server.address().port,
      token: key,
    };
    enable();
    assert.equal(dials, 0);
    const denied = await post({ setup: { ...input, token: token() } });
    assert.equal(denied.data.error, "registrationDenied");
    assert(!fs.existsSync(dir));
    const saved = post({ setup: input });
    const ready = await accepted.promise;
    assert.equal((await post({ setup: input })).data.error, "setupBusy");
    assert(!fs.existsSync(dir));
    ready();
    const { data } = await saved;
    assert.equal(data.online, true);
    assert.equal(data.host.name, "Studio");
    assert.equal(data.host.relay, input.relay);
    assert.equal(data.host.url, input.url);
    assert(!JSON.stringify(data).includes(key));
    const file = join(dir, "host.json");
    const cfg = JSON.parse(fs.readFileSync(file));
    assert(cfg.token === key && !JSON.stringify(data).includes(cfg.secretKey));
    if (process.platform !== "win32") {
      assert.equal(fs.statSync(dir).mode & 0o077, 0);
      for (const file of ["devices.json", "host.json", "server.json"])
        assert.equal(fs.statSync(join(dir, file)).mode & 0o077, 0);
    }
    const invite = (await post({ headers: { "x-issue-invite": "1" } })).data
      .invite;
    assert(
      invite.link.startsWith(input.url + "/#") &&
        invite.png.startsWith("data:image/"),
    );
    assert(!(await post()).data.invite);
    const device = token();
    const devices = {
      allowed: { [device]: { name: "Phone", since: new Date().toISOString() } },
    };
    fs.writeFileSync(join(dir, "devices.json"), JSON.stringify(devices));
    await post({ setup: { ...input, name: "Different" } });
    assert.equal(dials, 2);
    assert(JSON.parse(fs.readFileSync(file)).publicKey === cfg.publicKey);
    assert.throws(() => writeNewHost(dir, newHost(input)), { code: "EEXIST" });
    stop();
    enable();
    let resumed;
    const limit = AbortSignal.timeout(5000);
    do {
      await setImmediate(undefined, { signal: limit });
      resumed = (await post()).data;
    } while (!resumed.online);
    assert.equal(dials, 3);
    assert.deepEqual(resumed.host, data.host);
    assert.deepEqual(resumed.devices, devices.allowed);
    assert.deepEqual(
      (await post({ headers: { "x-revoke-device": device } })).data.devices,
      {},
    );
  },
);

test(
  "Unloading while the relay is pending cancels setup without writing files",
  { timeout: 15000 },
  async (t) => {
    const { dir, enable, post, stop } = fixture(t);
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    const received = once(server, "upgrade");
    enable();
    const task = post({
      setup: {
        name: "Studio",
        relay: "http://127.0.0.1:" + server.address().port,
        confirmWeb: "",
        confirmRelay: "ws://127.0.0.1:" + server.address().port,
        token: token(),
      },
    });
    const [, socket] = await received;
    stop();
    assert.equal((await task).data.error, "setupCancelled");
    socket.destroy();
    assert(!fs.existsSync(dir));
  },
);

test("Missing, partial and unrelated profiles never take over a Desktop identity", (t) => {
  const { profile, dir } = fixture(t);
  const resolve = (env) => bundleHost(profile, env);
  assert.equal(
    bundleHost({ name: "web", dir: profile.dir }, {}).setup,
    "setupCLI",
  );
  assert.equal(resolve({ CONNECT_DIR: "relative" }).setup, "setupPath");
  assert.equal(
    resolve({ HOST_RELAY: "https://other.example.org" }).setup,
    "setupCLI",
  );
  const cfg = newHost({
    name: "Original",
    relay: "https://example.org",
    url: "https://example.org",
    token: token(),
  });
  writeNewHost(dir, cfg);
  assert(resolve({}).cfg.publicKey === cfg.publicKey);
  const explicit = join(profile.dir, "separate");
  const env = { CONNECT_DIR: explicit };
  assert.equal(resolve(env).dir, explicit);
  fs.mkdirSync(explicit);
  fs.writeFileSync(join(explicit, "devices.json"), "partial");
  assert.equal(resolve(env).setup, "setupRepair");
  assert.throws(() => writeNewHost(explicit, cfg), { code: "EEXIST" });
  assert.deepEqual(fs.readdirSync(explicit), ["devices.json"]);
  assert.equal(
    fs.readFileSync(join(explicit, "devices.json"), "utf8"),
    "partial",
  );
  fs.writeFileSync(join(dir, "host.json"), "malformed");
  assert.equal(resolve({}).setup, "setupRepair");
  assert.equal(fs.readFileSync(join(dir, "host.json"), "utf8"), "malformed");
});

const confirm = (input) => ({
  ...input,
  confirmWeb: input.url ? new URL(input.url).origin : "",
  confirmRelay: relayOrigin(input.relay),
});

async function until(check) {
  const signal = AbortSignal.timeout(5000);
  while (!(await check())) await setImmediate(undefined, { signal });
}

// Each server records which rooms, if any, were authorized. Never print
// credentials, including on assertion failure.
async function fakeRelay(t, shared = new Set()) {
  const server = createServer();
  const ws = new WebSocketServer({ noServer: true });
  const sockets = new Set();
  const relay = { key: token(), visits: [], duplicate: false, ws };
  server.on("upgrade", (req, socket, head) => {
    const room = req.url.split("/").at(-1);
    const accepted = req.headers.authorization === "Bearer " + relay.key;
    relay.visits.push({ room, accepted });
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    const finish = () => {
      if (socket.destroyed) return;
      if (!accepted || room === relay.reject)
        return socket.end(
          "HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n",
        );
      ws.handleUpgrade(req, socket, head, (client) => {
        if (shared.has(room)) relay.duplicate = true;
        shared.add(room);
        relay.onAccepted?.(client, room);
        client.on("close", () => shared.delete(room));
        client.on("error", () => {});
      });
    };
    if (relay.onRegister)
      return relay.onRegister({ room, finish, socket, req });
    finish();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  relay.url = "http://127.0.0.1:" + server.address().port;
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    ws.close();
    server.close();
  });
  return relay;
}

async function configured(
  t,
  { offline = false, version, overrides = {} } = {},
) {
  const f = fixture(t, version);
  const shared = new Set();
  const a = await fakeRelay(t, shared);
  const b = await fakeRelay(t, shared);
  const cfg = {
    ...newHost({ name: "Studio", url: a.url, relay: a.url, token: a.key }),
    direct: "wss://direct.example.org/connect",
    rtc: false,
    extra: { untouched: true },
  };
  // rc.5 used the Web origin as its implicit relay. Load it unchanged.
  delete cfg.relay;
  if (offline) a.key = token();
  writeNewHost(f.dir, cfg);
  const file = join(f.dir, "host.json");
  const read = () => JSON.parse(fs.readFileSync(file));
  const db = join(f.dir, "devices.json");
  const devices = {
    allowed: { [token()]: { name: "Phone", since: new Date().toISOString() } },
  };
  fs.writeFileSync(db, JSON.stringify(devices));
  const backup = () =>
    [file, db, join(f.dir, "server.json")].map((path) =>
      fs.readFileSync(path, "utf8"),
    );
  const original = backup();
  Object.assign(process.env, overrides);
  t.after(() => {
    for (const k of Object.keys(overrides)) delete process.env[k];
  });
  f.enable();
  const state = async () => (await f.post()).data;
  if (!offline && !overrides.DIRECT_ONLY)
    await until(async () => (await state()).online);
  else if (offline) await until(() => a.visits.length > 0);
  const base = (await state()).connection;
  const update = (changes = {}) => ({
    name: cfg.name,
    url: cfg.url,
    relay: base.relay,
    revision: base.revision,
    ...changes,
  });
  function unchanged(identityOnly = false) {
    const now = backup();
    assert(
      now
        .slice(+identityOnly)
        .every((v, i) => v === original[i + +identityOnly]),
    );
    assert(!fs.readdirSync(f.dir).some((f) => f.endsWith(".tmp")));
    if (identityOnly) {
      const got = read();
      for (const key of [
        "room",
        "publicKey",
        "secretKey",
        "rtc",
        "direct",
        "extra",
      ])
        assert(JSON.stringify(got[key]) === JSON.stringify(cfg[key]));
    }
  }
  return { ...f, state, a, b, cfg, read, file, db, base, update, unchanged };
}

test("Desktop compares canonical WebSocket origins and preserves explicit pins", () => {
  const current = { url: "https://App.example.org:443/" };
  assert.deepEqual(
    connectionPlan(current, {
      url: "https://app.example.org",
      relay: "wss://APP.Example.org:443/",
    }),
    {
      url: "https://app.example.org",
      relay: "wss://app.example.org",
      target: "wss://app.example.org",
      webChanged: false,
      relayChanged: false,
    },
  );
  for (const [url, relay, webChanged, relayChanged] of [
    ["https://b.example.org", "https://app.example.org", true, false],
    ["", "https://app.example.org", true, false],
    ["https://app.example.org", "wss://app.example.org:8443", false, true],
    ["https://app.example.org", "https://relay.example.org", false, true],
  ]) {
    const plan = connectionPlan(current, { url, relay });
    assert.equal(plan.webChanged, webChanged);
    assert.equal(plan.relayChanged, relayChanged);
  }
});

test("Only a Desktop owner can edit the Desktop profile. No secret is returned", async (t) => {
  const { post, state, a, b, cfg, update, unchanged, credential } =
    await configured(t);
  const web = { origin: "http://127.0.0.1:23456", cookie: undefined };
  const webState = await post({ headers: web });
  assert.equal(webState.status, 200);
  assert(!webState.data.connection);
  const initial = await state();
  assert.equal(initial.connection.relay, a.url);
  const edit = confirm(update({ url: b.url, relay: b.url, token: b.key }));
  for (const options of [
    { peer: { principal: { kind: "guest" } } },
    { peer: { principal: { kind: "owner" } } },
    { ip: "127.0.0.2" },
    { headers: web },
    { headers: { cookie: cookie() } },
    { headers: { cookie: credential + "; other=1" } },
    { headers: { origin: "null" } },
    { headers: { "x-connect-setup": "1" } },
    { headers: { "x-revoke-invite": "yes" } },
    { headers: { "x-issue-invite": "1" } },
    { headers: { "x-revoke-device": "yes" } },
    { headers: { "x-connect-cancel": "test" } },
    { headers: { "content-type": "text/plain" } },
  ])
    assert.equal((await post({ update: edit, ...options })).status, 403);
  for (const [change, error] of [
    [{ room: cfg.room }, "invalidSetup"],
    [{ url: "x".repeat(9000) }, "invalidSetup"],
    [{ token: null }, "invalidToken"],
    [{ token: "xx" }, "invalidToken"],
    [{ token: "" }, "newKeyRequired"],
    [{ relay: a.url, confirmWeb: a.url }, "confirmTarget"],
    [{ confirmRelay: a.url }, "confirmTarget"],
    [{ revision: "old" }, "staleSettings"],
    [{ url: "http://example.org" }, "invalidAddress"],
    [{ relay: "https://user:pass@example.org" }, "invalidAddress"],
  ]) {
    const result = (await post({ update: { ...edit, ...change } })).data;
    assert.equal(result.error, error);
    for (const value of [a.key, b.key, cfg.secretKey, cfg.room])
      assert(!JSON.stringify([initial, webState, result]).includes(value));
  }
  assert.equal(b.visits.length, 0);
  assert.equal(a.visits.length, 1);
  unchanged();
});

test("A Web profile accepts relay setup only from its local browser and never exports a key or opens LAN", async (t) => {
  const { profile, post, enable, stop } = fixture(t);
  profile.name = "web";
  profile.dir = join(profile.dir, "web");
  const dir = join(profile.dir, ".dsh-connect");
  const a = await fakeRelay(t);
  const b = await fakeRelay(t);
  const headers = {
    origin: "http://127.0.0.1:23456",
    cookie: "browser-session=" + token(),
    "sec-fetch-site": "same-origin",
  };
  const setup = confirm({ name: "Web", url: "", relay: a.url, token: a.key });
  enable();
  assert.deepEqual((await post({ headers })).data, { setup: "newHost" });
  for (const extra of [
    { cookie: undefined },
    { host: "localhost:23456" },
    { origin: "https://example.org" },
    { "x-forwarded-for": "192.0.2.1" },
    { forwarded: "for=192.0.2.1" },
    { "sec-fetch-site": "cross-site" },
    { "x-dsh-connect-request": token() },
    { "x-connect-pair": "1" },
  ])
    assert.equal(
      (await post({ headers: { ...headers, ...extra }, setup })).status,
      403,
    );
  assert.equal((await post({ headers, setup, ip: "192.0.2.1" })).status, 403);
  assert.equal(
    (await post({ headers, setup, peer: { principal: { kind: "guest" } } }))
      .status,
    403,
  );
  assert.equal(a.visits.length, 0);
  assert(!fs.existsSync(dir));
  const { data } = await post({ headers, setup });
  assert.equal(data.online, true);
  assert.equal(data.connection.relay, a.url);
  const saved = () => JSON.parse(fs.readFileSync(join(dir, "host.json")));
  const first = saved();
  assert(first.token === a.key && !JSON.stringify(data).includes(a.key));
  assert(!JSON.stringify(data).includes(first.secretKey));
  const revision = data.connection.revision;
  assert.equal(
    (await post({ headers: { ...headers, "x-connect-copy-relay": revision } }))
      .status,
    403,
  );
  assert.equal(
    (await post({ headers, update: { revision, lanAddress: "192.0.2.1" } }))
      .data.error,
    "invalidSetup",
  );
  assert.equal(
    (await post({ headers: { ...headers, "x-connect-pair": "1" } })).data.local,
    undefined,
  );
  const next = confirm({ ...setup, relay: b.url, token: b.key, revision });
  assert.equal(
    (await post({ headers, update: { ...next, token: token() } })).data.error,
    "registrationDenied",
  );
  assert(saved().token === a.key);
  assert.equal((await post({ headers, update: next })).data.host.relay, b.url);
  assert.equal(
    (await post({ headers, update: next })).data.error,
    "staleSettings",
  );
  assert(saved().publicKey === first.publicKey && saved().token === b.key);
  stop();
  enable();
  const restarted = (await post({ headers })).data;
  assert.equal(restarted.connection.relay, b.url);
  assert(!JSON.stringify(restarted).includes(b.key));
  stop();
});

test("Edit names, pin equivalent origins and change only Web without a new host socket", async (t) => {
  const { post, state, a, b, cfg, base, update, read, file, unchanged } =
    await configured(t, { version: "0.3" });
  const [socket] = a.ws.clients;
  const pinned = relayOrigin(cfg.url);
  const edit = update({ name: "Desk B", relay: pinned + "/" });
  const saved = (await post({ update: edit })).data;
  assert.equal(saved.error, undefined);
  assert.equal(saved.host.name, "Desk B");
  assert.notEqual(saved.connection.revision, base.revision);
  assert.equal(saved.connection.relay, pinned);
  assert.equal(read().relay, pinned);
  assert.equal((await post({ update: edit })).data.error, "staleSettings");
  const webEdit = update({
    url: b.url,
    relay: pinned,
    revision: saved.connection.revision,
  });
  assert.equal((await post({ update: webEdit })).data.error, "confirmTarget");
  const web = (await post({ update: confirm(webEdit) })).data;
  assert.equal(web.error, undefined);
  assert.equal(web.host.url, b.url);
  assert.equal(web.host.relay, pinned);
  assert(read().token === cfg.token);
  const missing = update({
    url: b.url,
    relay: "",
    revision: web.connection.revision,
  });
  assert.equal((await post({ update: missing })).data.error, "invalidAddress");
  const clear = confirm(
    update({ url: "", relay: pinned, revision: web.connection.revision }),
  );
  const cleared = (await post({ update: clear })).data;
  assert(!cleared.error);
  assert.equal(cleared.host.url, "");
  assert.equal(cleared.host.relay, pinned);
  assert.equal(a.visits.length, 1);
  assert.equal(b.visits.length, 0);
  assert(a.ws.clients.has(socket));
  assert((await state()).online);
  if (process.platform !== "win32")
    assert.equal(fs.statSync(file).mode & 0o077, 0);
  unchanged(true);
});

test("Credential replacement checks a disposable room, preserves the current connection and survives restart", async (t) => {
  const { post, state, a, cfg, update, read, unchanged, enable, stop } =
    await configured(t);
  const [socket] = a.ws.clients;
  const change = token();
  assert.equal(
    (await post({ update: confirm(update({ token: change })) })).data.error,
    "registrationDenied",
  );
  assert(a.ws.clients.has(socket));
  unchanged();
  a.key = change;
  const saved = (await post({ update: confirm(update({ token: change })) }))
    .data;
  assert(!saved.error && saved.online);
  assert(read().token === change);
  assert(!JSON.stringify(saved).includes(change));
  assert(a.ws.clients.has(socket));
  assert.equal(new Set(a.visits.map((v) => v.room)).size, 3);
  assert.equal(a.visits.filter((v) => v.room === cfg.room).length, 1);
  unchanged(true);
  stop();
  await until(() => !a.ws.clients.size);
  enable();
  await until(async () => (await state()).online);
  assert(a.visits.at(-1).accepted && a.visits.at(-1).room === cfg.room);
  assert.equal(a.visits.length, 4);
  unchanged(true);
});

test("A relay move requires a supplied key and an exact confirmation and can be moved back", async (t) => {
  const { post, a, b, cfg, update, read, unchanged } = await configured(t);
  const input = update({ relay: b.url });
  const [original] = a.ws.clients;
  assert.equal(
    (await post({ update: confirm(input) })).data.error,
    "newKeyRequired",
  );
  assert.equal(
    (await post({ update: { ...input, token: b.key } })).data.error,
    "confirmTarget",
  );
  assert.equal(b.visits.length, 0);
  const failed = (await post({ update: confirm({ ...input, token: token() }) }))
    .data;
  assert.equal(failed.error, "registrationDenied");
  assert(a.ws.clients.has(original));
  assert.notEqual(b.visits[0].room, cfg.room);
  unchanged();
  const saved = (await post({ update: confirm({ ...input, token: b.key }) }))
    .data;
  assert(saved.online && !saved.error);
  assert.equal(saved.connection.relay, b.url);
  assert.equal(read().relay, b.url);
  assert(read().token === b.key);
  assert.equal(a.ws.clients.size, 0);
  assert.equal(b.visits.length, 3);
  assert.equal(b.visits.filter((v) => v.room === cfg.room).length, 1);
  assert.equal(b.duplicate, false);
  unchanged(true);
  const revert = update({ revision: saved.connection.revision, token: a.key });
  const restored = (await post({ update: confirm(revert) })).data;
  assert(!restored.error && restored.online);
  assert.equal(restored.connection.relay, a.url);
  assert.equal(read().relay, a.url);
  assert(read().token === a.key);
  assert.equal(a.duplicate, false);
  unchanged(true);
});

test("A failed real admission after successful probing restores the old relay without touching disk", async (t) => {
  const { post, state, a, b, cfg, update, unchanged } = await configured(t);
  b.reject = cfg.room;
  const rejected = (
    await post({ update: confirm(update({ relay: b.url, token: b.key })) })
  ).data;
  assert.equal(rejected.error, "registrationDenied");
  assert.equal(b.visits.length, 2);
  assert.notEqual(b.visits[0].room, cfg.room);
  assert.equal(b.visits[1].room, cfg.room);
  await until(async () => (await state()).online);
  assert.equal(a.visits.length, 2);
  assert.equal(a.duplicate || b.duplicate, false);
  unchanged();
});

test("Offline hosts can edit locally and repair registration immediately without an extra retry", async (t) => {
  const { post, state, a, cfg, update, unchanged } = await configured(t, {
    offline: true,
  });
  assert(!(await state()).online);
  const changed = (await post({ update: update({ name: "Desk Offline" }) }))
    .data;
  assert(!changed.online && !changed.error);
  assert.equal(a.visits.length, 1);
  const saved = (
    await post({
      update: confirm(
        update({ token: a.key, revision: changed.connection.revision }),
      ),
    })
  ).data;
  assert(!saved.error && saved.online);
  assert.equal(a.visits.filter((v) => v.room === cfg.room).length, 2);
  assert.equal(a.visits.length, 3);
  unchanged(true);
});

test("No redirect follow, no old credential sent to a new endpoint, and unused invites block address changes", async (t) => {
  const { post, a, b, update, unchanged } = await configured(t);
  const input = confirm(update({ relay: b.url, token: b.key }));
  const {
    data: { invite },
  } = await post({ headers: { "x-issue-invite": "1" } });
  assert.equal((await post({ update: input })).data.error, "pendingAddress");
  assert.equal(b.visits.length, 0);
  await post({ headers: { "x-revoke-invite": invite.id } });
  let sentOld = false;
  b.onRegister = ({ socket, req }) => {
    sentOld = req.headers.authorization === "Bearer " + a.key;
    socket.end(
      "HTTP/1.1 302 Found\r\nLocation: " +
        a.url +
        "/redirect\r\nConnection: close\r\n\r\n",
    );
  };
  assert.equal((await post({ update: input })).data.error, "relayUnavailable");
  assert(!sentOld);
  assert.equal(b.visits.length, 1);
  assert.equal(a.visits.length, 1);
  assert((await post()).data.online);
});

test("Only the originating operation can cancel. A stale external change wins during a probe", async (t) => {
  const { post, a, b, update, file, read, unchanged } = await configured(t);
  const [socket] = a.ws.clients;
  const input = confirm(update({ relay: b.url, token: b.key }));
  const wait = Promise.withResolvers();
  b.onRegister = wait.resolve;
  const id = token();
  const body = { update: input, headers: { "x-connect-operation": id } };
  const saving = post(body);
  await wait.promise;
  assert.equal((await post({ update: input })).data.error, "setupBusy");
  await post({ headers: { "x-connect-cancel": token() } });
  assert.equal(
    (
      await post({
        headers: { origin: "http://127.0.0.1:23456", "x-connect-cancel": id },
      })
    ).status,
    403,
  );
  assert.equal((await post({ update: input })).data.error, "setupBusy");
  await post({ headers: { "x-connect-cancel": id } });
  assert.equal((await saving).data.error, "setupCancelled");
  assert(a.ws.clients.has(socket));
  unchanged();
  const res = new EventEmitter();
  const held = Promise.withResolvers();
  b.onRegister = held.resolve;
  const changing = post({ ...body, res });
  await held.promise;
  res.emit("close");
  assert.equal((await changing).data.error, "setupCancelled");
  unchanged();
  b.onRegister = ({ finish }) => {
    fs.writeFileSync(
      file,
      JSON.stringify({ ...read(), name: "Changed by CLI" }),
    );
    finish();
  };
  assert.equal((await post({ update: input })).data.error, "setupChanged");
  assert.equal(read().name, "Changed by CLI");
  assert(a.ws.clients.has(socket));
  assert.equal(b.visits.length, 3);
});

test("Desktop refuses edits when the relay is forced by the environment", async (t) => {
  const { post, state, b, update, unchanged } = await configured(t, {
    overrides: { DIRECT_ONLY: "1" },
  });
  assert((await state()).connection.managed);
  const edit = confirm(update({ url: b.url, relay: b.url, token: b.key }));
  assert.equal((await post({ update: edit })).data.error, "managedRelay");
  assert.equal(b.visits.length, 0);
  unchanged();
});

test("A staging write failure leaves the live room untouched. A failed atomic rename restores it", async (t) => {
  const { post, a, b, update, state, unchanged, file } = await configured(t);
  const [socket] = a.ws.clients;
  const newRelay = confirm(update({ relay: b.url, token: b.key }));
  const open = fs.openSync;
  const staging = t.mock.method(fs, "openSync", function (path, ...args) {
    if (
      typeof path === "string" &&
      path.startsWith(file + ".") &&
      path.endsWith(".tmp")
    )
      throw Error("no space");
    return open(path, ...args);
  });
  assert.equal((await post({ update: newRelay })).data.error, "setupWrite");
  staging.mock.restore();
  assert(a.ws.clients.has(socket));
  assert.equal(a.visits.length, 1);
  assert.equal(b.visits.length, 1);
  unchanged();
  const move = fs.renameSync;
  const late = t.mock.method(fs, "renameSync", function (from, to) {
    if (to === file) throw Error("read only");
    return move(from, to);
  });
  assert.equal((await post({ update: newRelay })).data.error, "setupWrite");
  late.mock.restore();
  await until(async () => (await state()).online);
  assert.equal(b.ws.clients.size, 0);
  assert.equal(a.visits.length, 2);
  assert(!a.duplicate && !b.duplicate);
  unchanged();
});

test(
  "Cancellation during handoff returns to the previous relay and plugin disposal cannot resurrect a host",
  { timeout: 10000 },
  async (t) => {
    const { post, stop, a, b, cfg, update, state, unchanged } =
      await configured(t);
    for (const unload of [false, true]) {
      const started = Promise.withResolvers();
      b.onRegister = ({ finish, room }) =>
        room === cfg.room ? started.resolve() : finish();
      const id = token();
      const pending = post({
        update: confirm(update({ relay: b.url, token: b.key })),
        headers: { "x-connect-operation": id },
      });
      await started.promise;
      if (unload) stop();
      else await post({ headers: { "x-connect-cancel": id } });
      assert.equal((await pending).data.error, "setupCancelled");
      unchanged();
      if (!unload) await until(async () => (await state()).online);
    }
    assert.equal(a.visits.length, 2);
    assert.equal(a.ws.clients.size, 0);
    assert(!a.duplicate && !b.duplicate);
  },
);

test("A dropped relay and a symlinked host file cannot replace the old host", async (t) => {
  const { post, a, b, file, update, unchanged } = await configured(t);
  const [socket] = a.ws.clients;
  b.onRegister = ({ socket }) => socket.destroy();
  const edit = confirm(update({ url: b.url, relay: b.url, token: b.key }));
  assert.equal((await post({ update: edit })).data.error, "relayUnavailable");
  if (process.platform !== "win32") {
    fs.renameSync(file, file + ".original");
    fs.symlinkSync(file + ".original", file);
    assert.equal((await post({ update: edit })).data.error, "setupChanged");
    assert(fs.lstatSync(file).isSymbolicLink());
  }
  assert.equal(b.visits.length, 1);
  assert(a.ws.clients.has(socket));
  unchanged();
});

test(
  "Relay migration notifies an unpaired client that sent its first frame before heartbeat admission",
  { timeout: 5000 },
  async (t) => {
    const { post, b, cfg, update, unchanged } = await configured(t);
    const response = Promise.withResolvers();
    const id = crypto.randomUUID();
    b.onAccepted = (socket, room) => {
      if (room !== cfg.room) return;
      // A malformed opener must take the ordinary session rejection path,
      // including if it arrived immediately after HTTP upgrade.
      socket.on("message", (msg) => response.resolve(msg.toString()));
      socket.send(id + "?");
    };
    const result = (
      await post({ update: confirm(update({ relay: b.url, token: b.key })) })
    ).data;
    assert(!result.error && result.online);
    assert.equal(await response.promise, id);
    unchanged(true);
  },
);

test("A relay-only Desktop can invite without a Web origin and keeps the device database on later Web changes", async (t) => {
  const { dir, post, enable, stop } = fixture(t);
  const relay = await fakeRelay(t);
  enable();
  const setup = confirm({ name: "Studio", relay: relay.url, token: relay.key });
  const out = (await post({ setup })).data;
  assert(!out.error && out.online);
  assert.equal(out.host.url, "");
  assert.equal(out.host.relay, relay.url);
  const snapshot = () => JSON.parse(fs.readFileSync(join(dir, "host.json")));
  const original = snapshot();
  assert(original.token === relay.key);
  const { invite } = (await post({ headers: { "x-issue-invite": "1" } })).data;
  assert(
    invite.link.startsWith("dsh-connect:") &&
      invite.png.startsWith("data:image/png"),
  );
  const info = JSON.parse(Buffer.from(invite.link.slice(12), "base64url"));
  assert.equal(info.canUpdate, 1);
  assert.deepEqual(Object.keys(info).sort(), [
    "canUpdate",
    "host",
    "invite",
    "name",
    "relay",
    "room",
  ]);
  assert(
    info.host === original.publicKey &&
      info.room === original.room &&
      info.relay === relay.url &&
      info.invite !== relay.key,
  );
  assert(!(await post()).data.invite);
  await post({ headers: { "x-revoke-invite": invite.id } });
  const add = confirm({
    ...out.host,
    name: "Studio",
    url: "https://web.example.org",
    revision: out.connection.revision,
  });
  delete add.publicKey;
  const edited = (await post({ update: add })).data;
  assert(!edited.error);
  assert.equal(edited.host.url, add.url);
  assert(
    edited.host.publicKey === original.publicKey &&
      snapshot().token === original.token,
  );
  assert.equal(relay.visits.length, 1);
  const next = (await post({ headers: { "x-issue-invite": "1" } })).data.invite;
  assert(
    next.link.startsWith(add.url + "/#") && next.png.startsWith("data:image/"),
  );
  assert(
    JSON.parse(Buffer.from(new URL(next.link).hash.slice(1), "base64url"))
      .relay === relay.url,
  );
  stop();
});

test("LAN consent is Desktop only. An invalid interface or guessed consent never creates a host", async (t) => {
  const { enable, post, dir } = fixture(t);
  enable();
  const headers = { "x-connect-pair": "1" };
  const ip = "127.0.0.1";
  const input = { lanAddress: ip, confirmLan: ip, name: "DSH" };
  const web = {
    ...headers,
    origin: "http://127.0.0.1:23456",
    cookie: undefined,
  };
  assert.equal((await post({ headers: web, setup: input })).status, 403);
  assert(!(await post({ headers: web })).data.local);
  assert(!(await post()).data.local);
  assert(Array.isArray((await post({ headers })).data.local.interfaces));
  for (const change of [
    {},
    { confirmLan: "" },
    { lanAddress: null, confirmLan: null },
    { token: token() },
    { relay: null },
    { lanAddress: "0.0.0.0", confirmLan: "0.0.0.0" },
  ]) {
    const out = await post({ headers, setup: { ...input, ...change } });
    assert(out.data.error);
    assert(!fs.existsSync(dir));
  }
});

test("Only an explicit owner pairing action issues an invite. Reopening never rotates or re-displays a pending secret", async (t) => {
  const { dir, enable, post } = fixture(t);
  const host = localHost("Studio", "wss://direct.example.org/socket");
  writeNewHost(dir, host);
  enable();
  const open = { "x-connect-pair": "1", "x-issue-invite": "new" };
  const file = join(dir, "devices.json");
  const before = fs.readFileSync(file, "utf8");
  for (const headers of [
    {},
    { "x-connect-pair": "1" },
    { "x-issue-invite": "new" },
    { ...open, origin: "http://127.0.0.1:23456", cookie: undefined },
  ]) {
    const data = (await post({ headers })).data;
    assert(!data.pending && !data.invite);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  }
  const issued = (await post({ headers: open })).data;
  assert(issued.invite.png.startsWith("data:image/png"));
  assert(!issued.host.relay && !issued.host.url);
  const current = fs.readFileSync(file, "utf8");
  for (const headers of [open, {}, { "x-connect-pair": "1" }]) {
    const out = (await post({ headers })).data;
    assert.equal(out.pending.id, issued.pending.id);
    assert(
      !out.invite &&
        !JSON.stringify(out).includes(JSON.parse(current).invite.key),
    );
    assert.equal(fs.readFileSync(file, "utf8"), current);
  }
  await post({ headers: { "x-revoke-invite": issued.pending.id } });
  const replacement = (await post({ headers: open })).data;
  assert(replacement.invite && replacement.pending.id !== issued.pending.id);
});

test("A stale LAN dialog cannot invalidate a newer code or clear an unrelated address", async (t) => {
  const { dir, enable, post } = fixture(t);
  const host = localHost("Studio", "wss://direct.example.org/socket");
  // Unavailable synthetic interface. No real port is opened by this test.
  host.lan = {
    address: [10, 40, 50, 60].join("."),
    port: 3456,
    name: "absent-test-interface",
    prefix: 24,
  };
  writeNewHost(dir, host);
  enable();
  const headers = { "x-connect-pair": "1" };
  const first = (await post({ headers: { ...headers, "x-issue-invite": "1" } }))
    .data;
  assert(first.local.enabled && !first.local.active);
  const changed = (
    await post({ headers: { ...headers, "x-issue-invite": "1" } })
  ).data;
  const update = {
    revision: first.local.revision,
    lanAddress: null,
    confirmLan: null,
    expectedInvite: first.pending.id,
  };
  assert.equal((await post({ update })).data.error, "invalidSetup");
  const stale = await post({ headers, update });
  assert.equal(stale.data.error, "pendingAddress");
  assert.equal(stale.data.pending.id, changed.pending.id);
  assert(stale.data.local.enabled);
  update.expectedInvite = changed.pending.id;
  const done = (await post({ headers, update })).data;
  assert(!done.error && !done.pending && !done.local.enabled);
  const cfg = JSON.parse(fs.readFileSync(join(dir, "host.json")));
  assert(
    !cfg.lan && cfg.direct === host.direct && cfg.publicKey === host.publicKey,
  );
  assert(!fs.existsSync(join(dir, "server.json")));
});

test("Only a local Desktop owner can copy a current private address. It never enters the admin response", async (t) => {
  const relay = "https://relay.example.org";
  const cfg = newHost({ relay, url: relay, token: token(), name: "Studio" });
  const revision = crypto.randomUUID();
  let managed = false;
  const host = {
    cfg,
    online: () => true,
    settings: () => ({ revision, managed, relay }),
  };
  let copied;
  let result = true;
  let count = 0;
  const { dir, post, enable } = fixture(t, "0.4", {
    host,
    copy: async (value) => {
      copied = value;
      count++;
      if (result instanceof Error) throw result;
      return result;
    },
  });
  writeNewHost(dir, cfg);
  host.db = join(dir, "devices.json");
  enable();
  const before = fs.readFileSync(host.db, "utf8");
  const header = "x-connect-copy-relay";
  const headers = { [header]: revision };
  for (const extra of [
    { cookie: cookie() },
    { origin: "http://127.0.0.1:23456" },
    { host: "localhost:23456" },
    { "x-connect-pair": "1" },
    { "x-issue-invite": "1" },
    { "x-issue-invite": "new" },
    { "x-revoke-invite": "any" },
    { "x-revoke-device": "any" },
    { "x-connect-cancel": "any" },
    { "x-connect-update": "1" },
    { "x-connect-setup": "1" },
    { [header]: "" },
  ])
    assert.equal(
      (await post({ headers: { ...headers, ...extra } })).status,
      403,
    );
  assert.equal(
    (await post({ headers, peer: { principal: { kind: "guest" } } })).status,
    403,
  );
  assert.equal((await post({ headers, ip: "::1" })).status, 403);
  assert.equal(
    (await post({ headers: { [header]: "old" } })).data.error,
    "staleSettings",
  );
  managed = true;
  assert.equal((await post({ headers })).data.error, "staleSettings");
  managed = false;
  host.cfg = undefined;
  assert.equal((await post({ headers })).status, 403);
  host.cfg = localHost("Study");
  assert.equal((await post({ headers })).status, 403);
  host.cfg = { ...cfg, token: token() };
  assert.equal((await post({ headers })).data.error, "staleSettings");
  host.cfg = cfg;
  assert.equal(count, 0);
  const ok = await post({ headers });
  assert.equal(ok.status, 200);
  assert(!ok.data.error);
  assert.equal(ok.data.relayCopied, true);
  assert.deepEqual(parseRelayCode(copied), {
    relay,
    url: relay,
    token: cfg.token,
  });
  const clean = (response) => {
    const text = JSON.stringify(response);
    for (const secret of [copied, cfg.token, cfg.secretKey, cfg.room])
      assert(!text.includes(secret));
  };
  clean(ok);
  assert.equal(count, 1);
  for (result of [false, new Error(copied)]) {
    const response = await post({ headers });
    clean(response);
    assert.equal(response.data.error, "copyRelayFailed");
    assert(!response.data.relayCopied);
  }
  const deferred = Promise.withResolvers();
  result = deferred.promise;
  const pending = post({ headers });
  assert.equal((await post({ headers })).data.error, "setupBusy");
  assert.equal((await post({ update: { revision } })).data.error, "setupBusy");
  deferred.resolve(true);
  clean(await pending);
  assert.equal(count, 4);
  assert.equal(fs.readFileSync(host.db, "utf8"), before);
});
