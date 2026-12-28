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
import { bundleHost, newHost, writeNewHost } from "../host-config.js";
import { applyBundle } from "../plugin.js";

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

function fixture(t, version = "0.4") {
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
    applyBundle({
      get: (id) => services[id],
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
    });
  }
  async function post({
    peer = owner,
    headers = {},
    ip = "127.0.0.1",
    setup,
    res = new EventEmitter(),
  } = {}) {
    const body = setup === undefined ? "" : JSON.stringify(setup);
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      method: "POST",
      socket: { remoteAddress: ip },
      headers: {
        host: "127.0.0.1:23456",
        cookie: credential,
        "x-connect-local": "1",
        ...(body
          ? { "x-connect-setup": "1", "content-type": "application/json" }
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
      url: "https://app.example.org",
      token: token(),
    };
    for (const [change, reason] of [
      [{ name: " " }, "invalidName"],
      [{ name: "bad\nname" }, "invalidName"],
      [{ token: "short" }, "invalidToken"],
      [{ url: "http://example.org" }, "invalidAddress"],
      [{ url: "https://example.org/?query" }, "invalidAddress"],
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
        url: "http://127.0.0.1:" + server.address().port,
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
