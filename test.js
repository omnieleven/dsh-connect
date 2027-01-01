import test from "node:test";
import assert from "node:assert/strict";
import { keypair, noise, channel, hex } from "./channel.js";
import { admission, upgrade, upgradeLimiter, limits } from "./routes.js";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
function connected() {
  const host = keypair(),
    client = keypair();
  const a = noise(client, "room", host.publicKey),
    b = noise(host, "room");
  b.recv(a.send());
  a.recv(b.send());
  assert.equal(hex(b.rs), hex(client.publicKey));
  const frames = [];
  return [
    channel(a, (x) => frames.push(x)),
    channel(b, (x) => frames.push(x)),
    frames,
  ];
}
test("Noise IK mutual identity, bidirectional fragmentation and replay rejection", () => {
  const [a, b, frames] = connected();
  const msg = { data: "文件".repeat(50000) };
  a.send(msg);
  assert(frames.length > 1);
  assert.deepEqual(frames.map((x) => b.receive(x)).at(-1), msg);
  b.send({ ok: true });
  assert.equal(a.receive(frames.at(-1)).ok, true);
  assert.throws(() => a.receive(frames.at(-1)));
});
test("pinning and integrity", () => {
  const a = noise(keypair(), "room", keypair().publicKey);
  assert.throws(() => noise(keypair(), "room").recv(a.send()));
  const [client, host, frames] = connected();
  client.send({ request: "hello" });
  const bytes = Buffer.from(frames[0], "base64");
  bytes[1] ^= 1;
  assert.throws(() => host.receive(bytes.toString("base64")));
});
test("only the deployment credential can register a Host", async () => {
  const t = randomBytes(32).toString("hex"),
    h = createHash("sha256").update(t).digest("hex");
  const url = "https://test/v1/host/" + t.slice(0, 32);
  assert.equal(
    await admission(
      url,
      "Bearer " + t.split("").reverse().join(""),
      h,
      timingSafeEqual,
    ),
    null,
  );
  assert.equal(
    (await admission(url, "Bearer " + t, h, timingSafeEqual)).host,
    true,
  );
  for (const bad of [null, false, "", h.slice(0, -1), "z".repeat(64)])
    assert.equal(
      await admission(url, "Bearer " + t, bad, timingSafeEqual),
      null,
    );
});
import {
  endpoint,
  parseInvitation,
  parseRelayCode,
  relayAccessAddress,
  validate,
  webAddress,
} from "./ui/config.js";
import { siteKey, sitePath } from "./web/site.js";
import { acceptDevice, updateDevices, readDevices } from "./devices.js";
import { createInvite } from "./admin.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("only HTTPS, WSS or local loopback endpoints", () => {
  for (const u of [
    "http://example.org",
    "ws://example.org",
    "https://user@example.org",
    "https://example.org/?q=1",
    "javascript:foo",
    "file:///",
    "https://example.org/path",
  ])
    assert.throws(() => endpoint(u));
  assert.equal(endpoint("https://example.org/"), "https://example.org");
  assert.equal(
    endpoint("wss://example.org/direct", "direct"),
    "wss://example.org/direct",
  );
  assert.throws(() => endpoint("wss://example.org", "web"));
});
test("project invitations use the Web directory while host registration stays on the relay origin", (t) => {
  const web = "https://app.example.org/dsh-connect";
  const relay = "https://relay.example.org";
  assert.equal(webAddress(web + "/"), web);
  assert.equal(sitePath(web + "/index.html?x#invite"), "/dsh-connect/");
  assert.equal(sitePath(web + "/connect-sw.js?v=1"), "/dsh-connect/");
  assert.equal(siteKey(STORE, "/"), STORE);
  assert.notEqual(siteKey(STORE, "/a/"), siteKey(STORE, "/b/"));
  const cfg = { relay, token: "a".repeat(64), url: web };
  assert.deepEqual(parseRelayCode(relayAccessAddress(cfg)), cfg);
  assert.throws(() => endpoint(web));
  for (const invalid of [
    "//outside",
    "/a/..",
    "/%2fsecret",
    "/a?b",
    "/a#token",
    "/a/./b",
    "/x\\y",
  ]) {
    assert.throws(() => webAddress(web + invalid));
  }
  const dir = mkdtempSync(join(tmpdir(), "connect-pages-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = join(dir, "devices.json");
  writeFileSync(db, JSON.stringify({ allowed: {} }));
  const { link } = createInvite(
    { ...cfg, publicKey: "c".repeat(64), name: "Test", room: "f".repeat(32) },
    db,
  );
  assert(link.startsWith(web + "/#"));
  const fragment = new URL(link).hash.slice(1);
  assert.equal(parseInvitation(fragment).relay, relay);
  assert(!Buffer.from(fragment, "base64url").toString().includes(cfg.token));
});
test("invites are single-use and no credentials go into shortcuts", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dsh-test-")),
    file = join(dir, "devices.json");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(file, JSON.stringify({ allowed: {} }));
  const cfg = {
    url: "https://example.org",
    publicKey: "b".repeat(64),
    room: "a".repeat(32),
    name: "测试主机",
  };
  const issue = () =>
    parseInvitation(new URL(createInvite(cfg, file).link).hash.slice(1));
  const old = issue(),
    current = issue();
  assert.equal(current.name, cfg.name);
  assert.throws(() => validate({ ...old, invite: [old.invite] }));
  assert.throws(() => validate({ ...old, relay: "http://example.org" }));
  assert.throws(() => createInvite(cfg, file, Infinity));
  assert.equal(
    validate({ ...current, secret: "test" }, "shortcut").invite,
    undefined,
  );
  assert.equal(
    validate({ ...current, secret: "test" }, "shortcut").secret,
    undefined,
  );
  const admit = (id, msg) =>
    updateDevices(file, (s) => acceptDevice(s, id, msg));
  assert.equal(admit("a", old), false);
  assert.equal(admit("a", { invite: [current.invite] }), false);
  assert.equal(admit("a", { invite: current.invite.slice(0, -1) }), false);
  assert.equal(admit("a", current), true);
  assert.equal(admit("b", current), false);
  assert.equal(admit("a", {}), true);
  assert.equal(readDevices(file).invite, undefined);
  const entry = readDevices(file).allowed.a;
  const renewed = { ...issue(), renew: 1 };
  assert.equal(admit("a", { ...current, renew: 1 }), false);
  assert.equal(admit("b", renewed), false);
  assert(readDevices(file).invite);
  assert.equal(admit("a", renewed), true);
  assert.equal(admit("a", renewed), false);
  assert.deepEqual(readDevices(file).allowed, { a: entry });
  assert.equal(readDevices(file).invite, undefined);
  const afterRevocation = issue();
  updateDevices(file, (s) => {
    delete s.allowed.a;
  });
  assert.equal(admit("a", current), false);
  assert.equal(admit("a", { ...afterRevocation, renew: 1 }), false);
  assert.equal(admit("b", afterRevocation), true);
});

import {
  createModel,
  readStore,
  selectHost,
  STORE,
  LAST,
  SHORTCUTS,
} from "./ui/model.js";
import { assetHeaders } from "./routes.js";

function memory() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (k, v) => entries.set(k, v),
  };
}
const record = (n) => ({
  host: n.repeat(64),
  name: "主机 " + n,
  relay: "https://example.org",
  room: "1".repeat(32),
  device: "c".repeat(64),
  secret: "d".repeat(64),
});
test("first launch, v1 migration, explicit disconnect and host choice", () => {
  const a = record("a"),
    b = record("b");
  const storage = memory();
  assert.equal(selectHost({}, "", null), undefined);
  storage.setItem(STORE, JSON.stringify({ a, broken: { host: "bad" } }));
  const records = readStore(storage);
  assert.deepEqual(selectHost(records, "", null), a);
  assert.equal(selectHost(records, "", ""), undefined);
  records[b.host] = b;
  assert.equal(selectHost(records, "", null), undefined);
  assert.equal(selectHost(records, "", "__proto__"), undefined);
  assert.deepEqual(selectHost(records, "", b.host), b);
  assert.deepEqual(selectHost(records, "host=" + a.host, b.host), a);
  assert.equal(selectHost(records, "host=unknown", b.host), undefined);
  assert.equal(selectHost(records, "invite", b.host), undefined);
});
test("DSH only restores a host after its UI mounts, and never auto-replays an invitation", () => {
  const storage = memory(),
    attempts = [];
  const a = record("a");
  const secret = "f".repeat(64);
  const fragment = Buffer.from(
    JSON.stringify({ ...a, invite: secret }),
  ).toString("base64url");
  const options = {
    storage,
    disconnect: () => {},
    connect: (host, mode) => attempts.push({ host, mode }),
  };
  const model = createModel({ ...options, fragment });
  const { api } = model;
  model.boot();
  assert.equal(api.getSnapshot().open, true);
  assert.equal(attempts.length, 0);
  assert.equal(api.getSnapshot().review.name, a.name);
  assert(!JSON.stringify(api.getSnapshot()).includes(secret));
  api.mode("relay");
  api.accept();
  api.accept();
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].mode, "relay");
  assert.equal(attempts[0].host.invite, secret);
  model.authenticated(a);
  model.loading("relay");
  assert.equal(storage.getItem(LAST), null);
  model.ready();
  assert.equal(storage.getItem(LAST), a.host);
  assert(!JSON.stringify(api.getSnapshot()).includes(a.secret));
  assert(!storage.getItem(STORE).includes(secret));
  model.visit("host=" + "b".repeat(64));
  assert.equal(attempts.length, 1);
  api.stop();
  model.boot();
  assert.equal(api.getSnapshot().phase, "idle");
  assert.equal(api.getSnapshot().review, null);
  assert.equal(attempts.length, 1);
  api.choose(a.host);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].host.secret, a.secret);
  model.offline("offline");
  assert.equal(api.getSnapshot().retry.name, a.name);
  api.forget(a.host);
  assert.equal(api.getSnapshot().retry, null);
  assert.deepEqual(readStore(storage), {});
});
test("local host UI stores shortcuts separately and damaged records stay untouched", () => {
  const a = record("a"),
    storage = memory();
  storage.setItem(SHORTCUTS, JSON.stringify({ a }));
  const local = createModel({ storage, local: true });
  local.boot();
  assert.equal(local.api.getSnapshot().hosts.length, 1);
  assert(!JSON.stringify(local.api.getSnapshot()).includes(a.secret));
  assert.equal(storage.getItem(STORE), null);
  storage.setItem(STORE, "{");
  const broken = createModel({ storage });
  broken.boot();
  assert.equal(broken.api.getSnapshot().blocked, true);
  assert.equal(storage.getItem(STORE), "{");
});
test("cache only version-matched public shell resources", () => {
  const item = ["text/javascript", "payload", "abc"];
  assert.match(
    assetHeaders(item, new URLSearchParams("v=abc"))["cache-control"],
    /immutable/,
  );
  for (const query of ["", "v=other"])
    assert.equal(
      assetHeaders(item, new URLSearchParams(query))["cache-control"],
      "no-store",
    );
  const html = assetHeaders(["text/html", ""], new URLSearchParams("v=abc"));
  assert.equal(html["cache-control"], "no-store, no-transform");
  assert(!html["content-security-policy"].includes("'unsafe-eval'"));
});

test("manual disconnect closes an active transport even if storage becomes read-only", () => {
  const storage = memory();
  const a = record("a");
  storage.setItem(STORE, JSON.stringify({ a }));
  let active = false;
  const model = createModel({
    storage,
    connect: () => {
      active = true;
    },
    disconnect: () => {
      active = false;
    },
  });
  model.boot();
  model.loading("relay");
  model.ready();
  assert.equal(active, true);
  storage.setItem = () => {
    throw Error("read only");
  };
  model.api.stop();
  assert.equal(active, false);
  assert.equal(model.api.getSnapshot().phase, "idle");
  assert.equal(model.api.getSnapshot().message, "saveStop");
});

import {
  checkWorkspace,
  workspaceRegistration,
  consumersFirst,
  teardownGraphs,
  scriptKey,
  sessionRequests,
  withSettings,
} from "./web/runtime.js";
import {
  forgetStorage,
  hostStorage,
  readingWriter,
  siteStorage,
} from "./web/storage.js";
test("reading follows the last active tab, independently of automatic connections", () => {
  const raw = memory();
  const early = readingWriter(raw, "a");
  const active = readingWriter(raw, "a");
  const other = readingWriter(raw, "b");
  assert(early.current() && active.current() && other.current());
  assert.equal(active.claim(), false);
  assert(!early.current());
  assert(active.current() && other.current());
  // Another copy can reopen from the same record, then the reader scrolls
  // again in the original tab. Late network results must not win the race.
  const reopened = readingWriter(raw, "a");
  assert(reopened.current());
  active.claim();
  assert(!reopened.current());
  assert.equal(early.claim(), true);
  assert(early.current() && !active.current() && other.current());
  raw.setItem = () => {
    throw Error("unavailable");
  };
  assert.equal(active.claim(), false);
  assert(!active.current() && early.current());
  raw.getItem = () => {
    throw Error("unavailable");
  };
  assert(!early.current());
});
import { gateway } from "./web/bridge.js";
import { once } from "node:events";

function testSocket(t, localMode = false) {
  const link = new AbortController();
  const session = {
    sid: "test",
    prefix: "/_dsh/test/",
    link,
    localMode,
    request({ data, ports }) {
      assert.deepEqual(data, {
        sid: "test",
        path: "/api/remote.mux",
        socket: true,
      });
      this.peer = ports[0];
    },
  };
  const socket = gateway(
    session,
    "https://example.org/_dsh/test/api/remote.mux",
  );
  t.after(() => {
    link.abort();
    session.peer?.close();
    socket.close();
  });
  return { socket, session, link, peer: session.peer };
}

test(
  "closing a DSH socket releases the old workspace without a peer acknowledgement",
  { timeout: 3000 },
  async (t) => {
    const { socket, peer, link } = testSocket(t);
    const events = [];
    for (const type of ["open", "message", "close"])
      socket.addEventListener(type, () => events.push(type));
    const opened = once(socket, "open");
    peer.postMessage({ t: "open" });
    await opened;
    const notified = once(peer, "message");
    const finished = once(socket, "close");
    // The upstream gateway waits for every close event on disposal. Nothing
    // on the old carrier may reopen this socket or delay the next workspace.
    peer.postMessage({ t: "data", data: "late" });
    socket.close();
    socket.close();
    assert.equal(socket.readyState, 2);
    assert.throws(() => socket.send("late"), /offline/);
    await finished;
    assert.equal(socket.readyState, 3);
    assert.deepEqual(await notified, [{ t: "closed" }]);
    link.abort();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ["open", "close"]);
  },
);

test(
  "the old carrier closes only its own DSH socket, including during a handshake",
  { timeout: 3000 },
  async (t) => {
    const { socket, session, link, peer } = testSocket(t);
    const current = testSocket(t);
    session.link = current.link;
    let closed = 0;
    socket.addEventListener("close", () => closed++);
    const finished = once(socket, "close");
    peer.postMessage({ t: "open" });
    link.abort();
    await finished;
    socket.close();
    assert.equal(socket.readyState, 3);
    const opened = once(current.socket, "open");
    current.peer.postMessage({ t: "open" });
    await opened;
    assert.equal(current.socket.readyState, 1);
    const ended = once(current.socket, "close");
    current.peer.postMessage({ t: "closed" });
    await ended;
    current.link.abort();
    assert.equal(current.socket.readyState, 3);
    assert.equal(closed, 1);
  },
);

test(
  "an offline DSH socket stays local and closes exactly once",
  { timeout: 3000 },
  async (t) => {
    const { socket, session, link } = testSocket(t, true);
    assert.equal(session.peer, undefined);
    assert.equal(socket.readyState, 0);
    const finished = once(socket, "close");
    let closed = 0;
    socket.addEventListener("close", () => closed++);
    link.abort();
    assert.equal(socket.readyState, 0);
    socket.close();
    socket.close();
    await finished;
    assert.equal(closed, 1);
    assert.equal(socket.readyState, 3);
  },
);

import { manifestReader, manifestUpdate } from "./plugin.js";

test("private host requests cannot fall back to the static site without a controller", async () => {
  const requests = sessionRequests(
    { leaving: new AbortController(), requests: new AbortController() },
    () => ({}),
  );
  await assert.rejects(requests.fetch("api"), { name: "AbortError" });
});

test("host teardown waits for RPC decoding and blocks old follow-up reads", async () => {
  const session = {
    leaving: new AbortController(),
    requests: new AbortController(),
  };
  const decoded = Promise.withResolvers();
  const events = [];
  const old = sessionRequests(session, () => ({
    async call(_channel, endpoint, _payload, signal) {
      if (endpoint === "models/catalog") {
        await decoded.promise;
        assert(signal.aborted);
        return { ok: true };
      }
      assert.equal(endpoint, "dynamicCordisRunner/syncInspectManifest");
      return { ok: true };
    },
  }));
  // Like DSH's models page, start reading a second batch after the first
  // response body resolves. The original context must still be alive.
  const load = old.rpc.call("/api", "models/catalog").catch(async (error) => {
    assert.equal(error.name, "AbortError");
    events.push("discarded");
    await assert.rejects(old.rpc.call("/api", "credentials/describe"), {
      name: "AbortError",
    });
    events.push("cancelled");
  });
  session.leaving.abort();
  const dispose = old.drain().then(() => events.push("disposed"));
  setTimeout(() => decoded.resolve(), 15);
  await Promise.all([load, dispose]);
  assert.deepEqual(events, ["discarded", "cancelled", "disposed"]);
  const publish = () =>
    old.rpc.call("/api", "dynamicCordisRunner/syncInspectManifest");
  assert.deepEqual(await publish(), { ok: true });
  session.requests.abort();
  await assert.rejects(publish(), { name: "AbortError" });
});

test("DSH modules dispose clients before removing the gateways they call", () => {
  const input = [
    { id: "gateway" },
    { id: "api", inject: ["gateway"] },
    { id: "editor", external: ["api/client"] },
    { id: "extension", inject: ["editor"] },
  ];
  assert.deepEqual(
    consumersFirst(input).map((row) => row.id),
    ["extension", "editor", "api", "gateway"],
  );
  const cycle = [
    { id: "a", inject: ["b"] },
    { id: "b", inject: ["a", "not-installed"] },
  ];
  assert.equal(new Set(consumersFirst(cycle)).size, 2);
});
test("teardown keeps the old DSH gateway alive until all its consumers are gone", () => {
  const api = (name) => "@deepseek-ai/dsh-" + name;
  const connection = api("client-connection");
  const registry = api("typert-registry");
  const gateway = api("api-gateway");
  const remotes = api("api-remotes");
  const shell = { entries: [{ id: "dsh-connect" }, { id: "layout" }] };
  const boot = { entries: ["dsh-connect", "layout"] };
  for (const additions of [
    [connection, registry, remotes, "cached-chat", gateway, "live-plugin"],
    ["live-plugin", "cached-chat", remotes, gateway, registry, connection],
  ]) {
    const graph = {
      rev: "live",
      release: { version: "test" },
      entries: [...shell.entries, ...additions.map((id) => ({ id }))],
      batches: [boot, ...additions.map((id) => ({ entries: [id] }))],
    };
    const original = structuredClone(graph);
    const plan = teardownGraphs(graph, shell);
    const retained = [connection, registry, gateway, remotes];
    assert.equal(plan.length, 3);
    for (const stage of plan) {
      const expected = [...boot.entries, ...retained].sort();
      assert.deepEqual(stage.entries.map((row) => row.id).sort(), expected);
      assert.deepEqual(
        stage.batches.flatMap((b) => b.entries).sort(),
        expected,
      );
      assert.equal(stage.release, graph.release);
      assert.equal(stage.rev, graph.rev);
      assert(stage.entries.every((row) => graph.entries.includes(row)));
      retained.pop();
    }
    assert.deepEqual(graph, original);
  }
  assert.deepEqual(teardownGraphs(shell, shell), []);
});

test("script reuse requires authenticated data and a verified content digest", async () => {
  const url = "plugins/??@deepseek-ai/dsh-example/client.js&rev=0123456789ab";
  const graph = { entries: [{ url }, { isolation: { script: true } }] };
  let current = graph;
  let calls = 0;
  let body = "first";
  const read = manifestReader({
    graph: () => current,
    fetchBundle: (r) => {
      calls++;
      assert.equal(r.url, "http://localhost/" + url);
      return new Response(body);
    },
  });
  const [{ integrity }, same] = await Promise.all([read(), read()]);
  assert.equal(calls, 1);
  assert.equal(same.graph, graph);
  assert.equal(
    integrity[url],
    "sha256-" + createHash("sha256").update(body).digest("base64"),
  );
  assert.equal(
    scriptKey(url, integrity[url], "A"),
    scriptKey(url, integrity[url], "B"),
  );
  assert.notEqual(scriptKey(url, null, "A"), scriptKey(url, null, "B"));
  const custom = "plugins/??third-party/client.js&rev=0123456789ab";
  assert.notEqual(
    scriptKey(custom, integrity[url], "A"),
    scriptKey(custom, integrity[url], "B"),
  );
  current = { ...graph };
  body = "second";
  assert.notEqual(
    scriptKey(url, (await read()).integrity[url], "B"),
    scriptKey(url, integrity[url], "A"),
  );
  assert.equal(calls, 2);
  assert.throws(() => scriptKey(url, "invalid", "A"));
});
class Store {
  entries = new Map();
  key(i) {
    return Array.from(this.entries.keys())[i] ?? null;
  }
  get length() {
    return this.entries.size;
  }
  setItem(k, v) {
    this.entries.set(String(k), String(v));
  }
  getItem(k) {
    return this.entries.get(String(k)) ?? null;
  }
  removeItem(k) {
    this.entries.delete(k);
  }
}
test("project application storage keeps pairings, draft keys and deletion local to one install", () => {
  const raw = new Store();
  const one = siteStorage(raw, "/a/");
  const two = siteStorage(raw, "/b/");
  assert.equal(siteStorage(raw, "/"), raw);
  raw.setItem(STORE, "root");
  one[STORE] = "one";
  two.setItem(STORE, "two");
  hostStorage(one, "studio")["dsh.sessions.current"] = "draft";
  assert.equal(hostStorage(two, "studio")["dsh.sessions.current"], undefined);
  assert.equal(one.length, 2);
  assert.equal(two[STORE], "two");
  assert.equal(siteStorage(raw, "/a/")[STORE], "one");
  one.clear();
  assert.equal(one.length, 0);
  assert.equal(two.getItem(STORE), "two");
  assert.equal(raw.getItem(STORE), "root");
  const rootHost = hostStorage(raw, "studio");
  assert.deepEqual(Object.keys(rootHost), [STORE]);
  rootHost.clear();
  assert.equal(two.getItem(STORE), "two");
});
test("host data is isolated even for identical session IDs and across tabs", () => {
  const raw = new Store();
  const a = hostStorage(raw, "a"),
    b = hostStorage(raw, "b");
  const id = "dsh.conversation.clone";
  raw.setItem(id, "legacy");
  a.setItem(id, "A draft");
  a["dsh.sessions.current"] = "A session";
  b.setItem(id, "B draft");
  assert.equal(b.getItem("dsh.sessions.current"), null);
  assert.equal(a.getItem(id), "A draft");
  assert.equal(raw.getItem(id), "legacy");
  assert.equal(b[id], "B draft");
  assert.equal(b.key(0), id);
  assert.deepEqual(Object.keys(a), [id, "dsh.sessions.current"]);
  assert.deepEqual(Object.keys(b), [id]);
  a[STORE] = "pairings";
  b.setItem("dsh.layout.widths", "300");
  assert.equal(a.getItem("dsh.layout.widths"), "300");
  assert.equal(b.getItem(STORE), "pairings");
  readingWriter(raw, "a").claim();
  assert.match(a.getItem("dsh.reader"), /^[0-9a-f-]{36}$/);
  assert.equal(b.getItem("dsh.reader"), null);
  forgetStorage(raw, "a");
  assert.equal(a.getItem("dsh.reader"), null);
  assert.equal(a.getItem(id), null);
  assert.equal(b.getItem(id), "B draft");
  assert.equal(raw.getItem(STORE), "pairings");
  assert.equal(raw.getItem(id), "legacy");
});

test("ordinary synced settings never replace the plugin graph", () => {
  const code = { id: "example", rev: "first", url: "entry.js" };
  const first = {
    rev: "1",
    entries: [
      { ...code, config: { theme: "auto" } },
      { id: "legacy", config: { flag: 1 } },
    ],
  };
  const next = {
    rev: "2",
    entries: [{ ...code, config: { theme: "dark" } }, { id: "legacy" }],
  };
  assert.equal(manifestUpdate(first, first), undefined);
  const delta = manifestUpdate(first, next);
  assert.equal(delta.t, "settings");
  const local = {
    ...first,
    entries: [...first.entries, { id: "dsh-connect-page" }],
  };
  assert.deepEqual(withSettings(local, delta), {
    ...next,
    entries: [...next.entries, { id: "dsh-connect-page" }],
  });
  assert.equal(first.entries[0].config.theme, "auto");
  assert.equal(
    manifestUpdate(first, {
      rev: "3",
      entries: [{ ...code, rev: "other" }, first.entries[1]],
    }).t,
    "manifestChanged",
  );
  assert.equal(
    manifestUpdate(first, { rev: "3", entries: [code] }).t,
    "manifestChanged",
  );
});

import { messages } from "./ui/messages.js";
import { modes } from "./ui/model.js";
import { notifications } from "./web/stable.js";
import { browserLanguage, languageKey } from "./web/language.js";
import { commandLanguage } from "./scripts/cli.js";
import { installAdmin, pendingInvite, revokeInvite } from "./admin.js";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { offlinePage } from "./web/offline.js";
import { assetBody } from "./routes.js";

test("a mounted conversation sees just the final dictionary revision on handoff", () => {
  const gate = notifications();
  const listeners = new Set();
  let current = { revision: 1 };
  const source = {
    prefix: "dsh",
    bind(key) {
      return this.prefix + key;
    },
    getSnapshot: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  const next = () => {
    current = { revision: current.revision + 1 };
    for (const fn of listeners) fn();
  };
  const view = gate.locale(source);
  assert.equal(view.bind(".chat"), "dsh.chat");
  const seen = [];
  const off = view.subscribe(() => seen.push(view.getSnapshot().revision));
  next();
  const before = view.getSnapshot();
  gate.begin(true);
  for (let i = 0; i < 20; i++) {
    next();
    assert.equal(view.getSnapshot(), before);
  }
  let late,
    removed = false;
  const cancel = view.subscribe(() => {
    removed = true;
  });
  const release = view.subscribe(() => {
    late = view.getSnapshot();
  });
  cancel();
  assert.equal(source.getSnapshot().revision, 22);
  assert.deepEqual(seen, [2]);
  gate.end();
  assert.deepEqual(seen, [2, 22]);
  assert.equal(late, current);
  assert(!removed);
  release();
  next();
  assert.deepEqual(seen, [2, 22, 23]);
  gate.begin(false);
  next();
  assert.equal(view.getSnapshot(), current);
  gate.end();
  assert.deepEqual(seen, [2, 22, 23, 24]);
  off();
  assert.equal(listeners.size, 0);
});

test("DSH translations cover both locales, routes, modes and connection failures", () => {
  const { zh, en } = messages;
  assert.deepEqual(Object.keys(zh), Object.keys(en));
  const vars = (value) =>
    [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [key, value] of Object.entries(en)) {
    assert.ok(value?.trim() && zh[key]?.trim(), key);
    assert.deepEqual(vars(value), vars(zh[key]), key);
    assert.doesNotMatch(value, /\p{Script=Han}/u);
  }
  const used = [
    "relay",
    "direct",
    "rtc",
    "hero.headline",
    "hero.preview",
    "lan",
    "resetRoute",
    "cameraFailed",
    "imageFailed",
    "noRelay",
    "lanConsent",
    "connectHere",
    ...modes.filter((m) => m !== "auto").map((m) => "mode." + m),
  ];
  for (const file of ["ui/model.js", "web/client.js", "ui/plugin.jsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    if (file !== "ui/plugin.jsx")
      assert.doesNotMatch(source, /\p{Script=Han}/u);
    for (const match of source.matchAll(
      /(?:\b(?:t|close|offline|setError|message)\(\s*|message:\s*)"([a-zA-Z]+)"(?=[),} \n])/g,
    ))
      used.push(match[1]);
  }
  for (const key of used) assert(Object.hasOwn(en, key), key);
});
test("language changes stay within the active Pages project", () => {
  const events = new EventTarget();
  const site = browserLanguage(new Store(), events, "/project/");
  for (const path of ["/", "/other/", "/project/"]) {
    events.dispatchEvent(
      Object.assign(new Event("storage"), {
        key: siteKey(languageKey, path),
        newValue: "zh",
      }),
    );
    assert.equal(
      site.getSnapshot().value.preference,
      path === "/project/" ? "zh" : undefined,
    );
  }
});
test("browser language can reset, sync tabs and still work without storage", () => {
  const store = new Map();
  const storage = {
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
    getItem: (k) => store.get(k),
  };
  const tab = new EventTarget();
  const language = browserLanguage(storage, tab);
  let count = 0;
  const off = language.subscribe(() => count++);
  const current = () => language.getSnapshot().value.preference;
  assert.equal(current(), undefined);
  language.choose("en");
  assert.equal(current(), "en");
  assert.equal(browserLanguage(storage).getSnapshot().value.preference, "en");
  language.choose("other");
  language.choose("en");
  assert.equal(count, 1);
  language.choose("");
  assert.equal(current(), undefined);
  assert.equal(store.has(languageKey), false);
  tab.dispatchEvent(
    Object.assign(new Event("storage"), { key: languageKey, newValue: "zh" }),
  );
  assert.equal(current(), "zh");
  off();
  assert.equal(count, 3);
  const restricted = browserLanguage({
    getItem: () => {
      throw Error();
    },
    setItem: () => {
      throw Error();
    },
  });
  restricted.choose("zh");
  assert.equal(restricted.getSnapshot().value.preference, "zh");
});
test("background retry only resumes a known last host with an idle picker", () => {
  const a = record("a"),
    b = record("b");
  const storage = memory(),
    attempts = [];
  storage.setItem(STORE, JSON.stringify({ [a.host]: a, [b.host]: b }));
  const model = createModel({
    storage,
    disconnect: () => {},
    connect: (i) => attempts.push(i),
  });
  model.boot();
  model.api.choose(a.host);
  model.authenticated(a);
  model.loading("relay");
  model.ready();
  model.offline("interrupted");
  model.api.open();
  model.resume(a.host);
  model.api.hide();
  storage.setItem(LAST, "");
  model.resume(a.host);
  storage.setItem(LAST, b.host);
  model.resume(a.host);
  model.resume(b.host);
  assert.equal(attempts.length, 1);
  storage.setItem(LAST, a.host);
  model.resume(a.host);
  model.resume(a.host);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].invite, undefined);
  model.offline("interrupted");
  model.api.stop();
  model.resume(a.host);
  assert.equal(attempts.length, 2);
});
test("device administration requires a loopback Web owner and an intentional local POST", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "connect-admin-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const db = join(root, "devices.json");
  writeFileSync(db, '{"allowed":{"browser":{"name":"Tablet"}}}');
  let route;
  const ctx = {
    effect: (fn) => fn(),
    webServer: {
      port: 3210,
      register: (value) => {
        route = value;
      },
    },
  };
  installAdmin(ctx, {
    cfg: { name: "Studio", url: "https://example.org" },
    db,
    online: () => true,
  });
  assert.equal(route.auth, "required");
  const owner = { principal: { kind: "owner" } };
  const headers = {
    host: "127.0.0.1:3210",
    origin: "http://127.0.0.1:3210",
    "x-connect-local": "1",
    "x-revoke-device": "browser",
  };
  async function invoke(peer, change = {}, method = "POST") {
    let status = 200;
    const responseHeaders = {};
    const res = {
      setHeader(name, value) {
        responseHeaders[name] = value;
      },
      writeHead(code) {
        status = code;
        return res;
      },
      end() {},
    };
    await route.handler(
      {
        headers: { ...headers, ...change },
        socket: { remoteAddress: "127.0.0.1" },
        method,
      },
      res,
      peer,
    );
    if (status === 200) {
      assert.equal(responseHeaders["cache-control"], "no-store");
      assert.equal(responseHeaders["content-type"], "application/json");
    }
    return status;
  }
  for (const peer of [undefined, {}, { principal: { kind: "guest" } }])
    assert.equal(await invoke(peer), 403);
  for (const origin of [
    undefined,
    "null",
    "app://desktop",
    "https://example.org",
    "http://127.0.0.1:3220",
  ])
    assert.equal(await invoke(owner, { origin }), 403);
  assert.equal(await invoke(owner, { "x-connect-local": undefined }), 403);
  assert.equal(await invoke(owner, {}, "GET"), 403);
  assert.equal(readDevices(db).allowed.browser.name, "Tablet");
  assert.equal(await invoke(owner), 200);
  assert.deepEqual(readDevices(db).allowed, {});
});
test("local owner can revoke an unused invite without exposing it or revoking a newer invite", (t) => {
  const root = mkdtempSync(join(tmpdir(), "connect-owner-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const db = join(root, "devices.json");
  writeFileSync(db, '{"allowed":{}}');
  const cfg = {
    name: "Studio",
    publicKey: "a".repeat(64),
    room: "b".repeat(32),
    url: "https://example.org",
  };
  const one = createInvite(cfg, db);
  assert.deepEqual(pendingInvite(readDevices(db)), {
    id: one.id,
    until: one.until,
  });
  assert.equal(pendingInvite(readDevices(db), one.until), undefined);
  const two = createInvite(cfg, db);
  assert.equal(revokeInvite(db, one.id), false);
  assert.equal(pendingInvite(readDevices(db)).id, two.id);
  assert.equal(revokeInvite(db, two.id), true);
  assert.equal(pendingInvite(readDevices(db)), undefined);
  assert.deepEqual(readDevices(db), { allowed: {} });
});
test("localized CLI uses its requested directory without disclosing secrets on error", (t) => {
  const root = mkdtempSync(join(tmpdir(), "connect-cli-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(commandLanguage({ LC_ALL: "zh_TW.UTF-8", LANG: "en" }), "zh");
  assert.equal(commandLanguage({ DSH_CONNECT_LANG: "en", LANG: "zh" }), "en");
  assert.equal(commandLanguage({ LANG: "de_DE" }), "en");
  const run = (lang, ...args) =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, "manage.js"), ...args],
      {
        cwd: root,
        env: {
          ...process.env,
          CONNECT_DIR: "separate",
          RELAY_SECRET: "",
          DSH_CONNECT_LANG: lang,
          INVITE_SECONDS: "240",
        },
        encoding: "utf8",
      },
    );
  const path = (file) => join(root, "separate", file);
  assert.match(run("zh", "--help").stdout, /管理/);
  assert.match(run("en", "--help").stdout, /Manage/);
  assert.equal(existsSync(path("host.json")), false);
  assert.equal(run("en", "init", "https://example.org", "Host A").status, 0);
  const patch = readFileSync(path("plugin.yml"), "utf8");
  assert.match(patch, /- id: dsh-connect\n/);
  assert.doesNotMatch(patch, /trustedHosts|!!js|- id: connection\b/);
  const host = readFileSync(path("host.json"), "utf8");
  const marker = randomBytes(20).toString("hex");
  const failure = run(
    "zh",
    "set",
    "relay",
    "https://example.org/?key=" + marker,
  );
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /地址/);
  assert.equal(failure.stderr.includes(marker), false);
  for (const args of [
    ["set", "rtc", "wrong"],
    ["set", "name", ""],
    ["set", "url"],
  ])
    assert.equal(run("en", ...args).status, 1);
  assert.equal(readFileSync(path("host.json"), "utf8"), host);
  assert.equal(run("zh", "init").status, 0);
  assert.equal(readFileSync(path("host.json"), "utf8"), host);
  const issued = run("en", "invite", "--no-print");
  assert.equal(issued.status, 0);
  assert.match(issued.stdout, /Grants full control/);
  assert.equal(issued.stdout.includes("#"), false);
  assert.equal(existsSync(path("pair.png")), true);
  assert.equal(run("zh", "revoke", "invite").status, 0);
  assert.equal(existsSync(path("pair.png")), false);
  assert.equal(existsSync(path("invite.txt")), false);
  assert.deepEqual(JSON.parse(run("zh", "list").stdout), {});
});
test("offline retry is localized, uncacheable and contains no host data", async () => {
  for (const [language, copy] of [
    ["en-US", "Try again"],
    ["zh-Hans", "重试"],
    ["fr", "Try again"],
  ]) {
    const response = offlinePage(language);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const html = await response.text();
    assert(html.includes(copy));
    assert.doesNotMatch(html, /script|localStorage|https?:|#eyJ/);
  }
});
test("binary and textual assets are byte identical for Worker and Node responses", () => {
  const data = randomBytes(64);
  assert.deepEqual(
    Buffer.from(
      assetBody(["image/png", data.toString("base64"), "", "base64"]),
    ),
    data,
  );
  assert.equal(assetBody(["text/plain", "hello"]), "hello");
  assert.match(
    assetHeaders(["text/html"], new URLSearchParams())[
      "content-security-policy"
    ],
    /manifest-src 'self'/,
  );
});
test("mode migration leaves foreign keys alone and storage errors stay in the UI", () => {
  const storage = memory(),
    a = record("a");
  storage.setItem(STORE, JSON.stringify({ [a.host]: a }));
  storage.setItem("mode", "relay");
  storage.setItem(LAST, "");
  const model = createModel({ storage });
  model.boot();
  assert.equal(model.api.getSnapshot().mode, "relay");
  model.api.mode("direct");
  assert.equal(storage.getItem("mode"), "relay");
  assert.equal(storage.getItem("dsh.connect.mode"), "direct");
  const oldLink = createModel({ storage, mode: "relay" });
  oldLink.boot();
  assert.equal(oldLink.api.getSnapshot().mode, "direct");
  oldLink.api.mode("auto");
  const reset = createModel({ storage, mode: "relay" });
  reset.boot();
  assert.equal(reset.api.getSnapshot().mode, "auto");
  const set = storage.setItem;
  storage.setItem = () => {
    throw Error("storage disabled");
  };
  model.api.mode("relay");
  assert.equal(model.api.getSnapshot().message, "saveMode");
  model.api.forget(a.host);
  assert.equal(model.api.getSnapshot().message, "saveRecord");
  assert.equal(model.api.getSnapshot().hosts.length, 1);
  storage.setItem = set;
  model.api.forget(a.host);
  assert.equal(model.api.getSnapshot().hosts.length, 0);
  assert.equal(model.api.getSnapshot().message, "");
});

import {
  compatibleRelease,
  reviewedReleases,
  shellRelease,
  workspaceModules,
} from "./web/releases.js";
import { edgeAction, movement } from "./web/gestures.js";
import { capture, selected } from "./web/recent.js";
import {
  library,
  encode,
  decode,
  budget,
  titles,
  groups,
  projection,
  viewOf,
} from "./web/library.js";
import {
  approved,
  descriptor,
  nativeCore,
  serve,
  locate,
  compatibleCore,
} from "./web/core.js";
import pins from "./web/pins.json" with { type: "json" };
import pkg from "./package.json" with { type: "json" };
import satisfies from "semver/functions/satisfies.js";
import { moduleCache, officialModule } from "./web/cache.js";
import { previewModes } from "./ui/model.js";

test("DSH can install the plugin on 0.4 without opting into 0.5 previews", () => {
  const accepts = (version) =>
    satisfies(version, pkg.engines.dsh, { includePrerelease: true });
  for (const { version } of reviewedReleases) assert(accepts(version), version);
  for (const version of ["0.4.0-rc.3", "0.4.0", "0.4.1-alpha.1", "0.4.12"])
    assert(accepts(version), version);
  for (const version of [
    "0.3.0-rc.4",
    "0.3.1",
    "0.4.0-rc.0",
    "0.5.0-alpha.1",
    "0.5.0-rc.1",
    "0.5.0",
    "1.0.0",
  ])
    assert(!accepts(version), version);
});

test("DSH 0.4 upgrades can connect online without implicitly trusting offline code", () => {
  const previous = { version: "0.4.0-rc.1", commit: "ffc697b" };
  const current = { version: "0.4.0-rc.2", commit: "327753d" };
  const old = { version: "0.3.0-rc.5", commit: "2166715" };
  assert.deepEqual(shellRelease, current);
  assert.deepEqual(reviewedReleases, [current, previous, old]);
  assert.deepEqual(
    Object.keys(pins),
    reviewedReleases.map((r) => r.version),
  );
  for (const host of reviewedReleases)
    assert(compatibleRelease(shellRelease, host));
  for (const version of ["0.4.0-rc.3", "0.4.0", "0.4.1", "0.4.12-rc.1"]) {
    const release = { version, commit: "a123bcd" };
    assert(compatibleRelease(shellRelease, release));
    assert.equal(locate({ release, entries: [] }, {}), undefined);
    assert(!Object.hasOwn(pins, version));
    assert(!compatibleRelease(release, current));
  }
  for (const release of [
    null,
    {},
    { ...current, commit: previous.commit },
    { ...previous, commit: current.commit },
    { ...old, commit: undefined },
    { ...old, version: "0.3.0-rc.4" },
    ...[
      "0.4.0-alpha.3",
      "0.4.0-rc.0",
      "0.5.0-alpha.1",
      "0.5.0-rc.1",
      "0.5.0",
      "0.40.0",
      "1.0.0",
      "0.4.xx",
      "0.4.0-rc.",
      null,
      {},
    ].map((version) => ({ version, commit: "a123bcd" })),
    ...[undefined, [], "other", "abc123", "not-a-commit"].map((commit) => ({
      version: "0.4.0-rc.3",
      commit,
    })),
  ]) {
    assert(!compatibleRelease(shellRelease, release));
    assert(!compatibleRelease(release, old));
  }
  assert(!compatibleRelease(old, current));
});

test("online compatibility requires the workspace APIs and digest-bound modules", () => {
  const rev = "abcdef012345";
  const release = { version: "0.4.0-rc.3", commit: "123abcd" };
  const primitives = "@deepseek-ai/dsh-client-ui-primitives";
  const entries = [...workspaceModules, primitives].map((id) => ({
    id,
    rev,
    url: "plugins/??" + id + "/client.js&rev=" + rev,
  }));
  const integrity = Object.fromEntries(
    entries.map(({ url }) => [
      url,
      "sha256-" + Buffer.alloc(32).toString("base64"),
    ]),
  );
  const check = (rows, digests = integrity) =>
    checkWorkspace(shellRelease, { release, entries: rows }, digests);
  assert.throws(() => check(entries), /MISSING_PLUGIN/);
  entries.push({ id: "dsh-connect" });
  const ui = check(entries);
  assert.notEqual(ui.id, primitives);
  const core = entries.find((row) => row.id === primitives);
  assert.equal(ui.url, core.url);
  assert.throws(() => check(entries.filter((r) => r !== core)), /DSH_VERSION/);
  assert.throws(() => check([...entries, ui]), /DSH_VERSION/);
  for (const release of reviewedReleases) {
    assert.equal(
      checkWorkspace(shellRelease, { release, entries }, integrity),
      undefined,
    );
  }
  for (const bad of [
    undefined,
    [],
    [null],
    entries.slice(1),
    [...entries, entries[0]],
    [{ ...entries[0], isolation: { script: true } }, ...entries.slice(1)],
    [{ ...entries[0], url: entries[1].url }, ...entries.slice(1)],
    [{ ...entries[0], rev: [rev] }, ...entries.slice(1)],
    [{ ...entries[0], rev: "deadbeef1234" }, ...entries.slice(1)],
  ])
    assert.throws(() => check(bad), /DSH_VERSION|MISSING_PLUGIN/);
  for (const sri of [null, "bad", "sha256-short", [integrity[entries[0].url]]])
    assert.throws(
      () => check(entries, { ...integrity, [entries[0].url]: sri }),
      /DSH_VERSION/,
    );
});

test("Live DSH components follow the host without changing shell or cached factories", () => {
  const ui = { id: "host-ui" };
  const name = "@deepseek-ai/dsh-client-ui-primitives";
  const chunk = Object.freeze({ id: name, chunk: "client.blocks.js" });
  assert.deepEqual(workspaceRegistration(chunk, ui), { ...chunk, id: ui.id });
  assert.equal(workspaceRegistration(chunk), chunk);
  const consumer = Object.freeze({
    id: "conversation",
    factory(require) {
      return [
        require(name + "/client"),
        require("react"),
        require.asset("icon"),
      ];
    },
  });
  const resolve = Object.assign((id) => id, { asset: (path) => "/" + path });
  assert.deepEqual(workspaceRegistration(consumer, ui).factory(resolve), [
    ui.id,
    "react",
    "/icon",
  ]);
  assert.deepEqual(workspaceRegistration(consumer).factory(resolve), [
    name + "/client",
    "react",
    "/icon",
  ]);
});

test("edge gestures honor direction, reach, timing and panel availability", () => {
  const edge = { width: 390, left: false, right: false, canOpenRight: true };
  assert.deepEqual(edgeAction({ ...edge, x: 10 }), { side: "left", sign: 1 });
  assert.deepEqual(edgeAction({ ...edge, x: 380 }), {
    side: "right",
    sign: -1,
  });
  assert.equal(edgeAction({ ...edge, x: 300 }), undefined);
  assert.equal(edgeAction({ ...edge, x: 380, canOpenRight: false }), undefined);
  assert.deepEqual(edgeAction({ ...edge, x: 4, right: true }), {
    side: "right",
    sign: 1,
  });
  assert.equal(edgeAction({ ...edge, x: 381, right: true }), undefined);
  assert.equal(movement(25, 2, 1, 40), "tracking");
  assert.equal(movement(25, 44, 1, 50), "cancel");
  assert.equal(movement(65, 2, 1, 800), "cancel");
  assert.equal(movement(-75, 3, 1, 190), "cancel");
  assert.equal(movement(-75, 3, -1, 190), "commit");
});

test("the native history contains only selected durable text and never tool data, reasoning or hidden context", () => {
  const secret = "internal-private";
  let order = 0;
  const row = (role, kind, value) => {
    const seq = ++order;
    const msg = {
      role,
      id: String(seq),
      source: { kind, replayState: secret },
      content: [
        { type: "reasoning", text: secret },
        { type: "text", text: value },
        { type: "image", url: secret },
        { type: "tool_call", arguments: secret },
      ],
    };
    return {
      type: "event",
      event: {
        type: role + "/message",
        seq,
        data: role === "assistant" ? { message: msg, turn: seq, step: 1 } : msg,
      },
    };
  };
  const entries = [
    row("user", "user", "hello"),
    row("assistant", "model", "hi"),
    row("user", "workspace", secret),
    row("user", "user-question-reply", secret),
    row("developer", "user", secret),
    row("system", "system-prompt", secret),
    row("tool", "tool", secret),
    { ...row("assistant", "model", secret), type: "transient" },
  ];
  const reading = capture("A", "messages", entries);
  assert.deepEqual(
    reading.rows.map(({ user, text }) => [user, text]),
    [
      [true, "hello"],
      [false, "hi"],
    ],
  );
  assert.deepEqual(
    readingRows(projection(reading.rows)).map((r) => [r.key, r.text]),
    reading.rows.map((r) => [r.key, r.text]),
  );
  const clipped = capture(
    "A",
    "messages",
    Array.from({ length: 200 }, () =>
      row("assistant", "model", "a".repeat(800)),
    ),
  );
  assert.equal(clipped.rows.length, 5);
  assert.equal(clipped.rows[0].text.length, 701);
  const list = {
    ids: ["A", "B", "C", "D"],
    byId: {
      A: {
        id: "A",
        title: "Title",
        retainedBy: { mainView: 1 },
        cwd: "/private/project",
      },
      B: { id: "B", title: "Other" },
      C: { id: "C", title: secret, parentId: "B" },
      D: { id: "D", title: secret },
    },
  };
  const current = selected(list);
  const workspace = {
    items: [
      {
        sessionIds: ["B"],
        workspaceId: "one",
        path: "/private/project",
        title: "Wrong",
      },
      { sessionIds: ["A"], workspaceId: "two", path: "/private/project" },
    ],
    archivedSessionIds: ["D"],
    pinnedSessionIds: ["B"],
  };
  const view = library(
    { at: 100, reading },
    list,
    workspace,
    current,
    "messages",
  );
  assert.equal(view.rows[0].workspace, "project");
  assert.deepEqual(
    view.rows.map((r) => r.title),
    ["Title", "Other"],
  );
  assert.equal(groups(view).items[0].workspaceId, "two");
  assert.deepEqual(groups(view).pinnedSessionIds, ["B"]);
  assert.equal(titles(view).value.items.length, 2);
  assert.equal(viewOf(view, "B").reading.rows, undefined);
  assert(!JSON.stringify(view).includes(secret));
  assert(!JSON.stringify(view).includes("/private/"));
  const data = encode(view);
  assert.deepEqual(
    JSON.parse(JSON.stringify(decode(data, "messages", 100))),
    JSON.parse(JSON.stringify(view)),
  );
  for (const mode of ["off", "recent", "resume"])
    assert.equal(decode(data, mode, 110), undefined);
  assert.equal(decode(data, "messages", 100 + 86400000), undefined);
  assert.equal(decode(data, "messages", 50), undefined);
  assert.equal(decode(data.subarray(0, 15), "messages", 110), undefined);
  assert.equal(capture("A", "recent", entries).rows, undefined);
  workspace.archivedSessionIds.push("A");
  const archived = library(
    { at: 110 },
    list,
    workspace,
    selected(list, new Set(workspace.archivedSessionIds)),
    "resume",
    view,
  );
  assert.deepEqual(archived.books, []);
  assert.deepEqual(
    archived.rows.map((r) => r.id),
    ["B"],
  );
  for (const mode of previewModes)
    for (const locale of Object.values(messages))
      assert(locale["preview." + mode]);
});

test("preview cannot cross devices, Host switches, failed authentication, stop or ready", () => {
  const a = record("a"),
    b = record("b"),
    storage = memory();
  storage.setItem(STORE, JSON.stringify({ a, b }));
  const model = createModel({ storage, connect() {}, disconnect() {} });
  const { api } = model;
  const value = { at: 1000, selected: "A", available: true, localIds: ["A"] };
  const peek = () => api.getSnapshot().preview;
  model.boot();
  api.choose(a.host);
  model.preview({ ...a, device: b.host }, value);
  assert.equal(peek(), null);
  model.preview(a, value);
  assert.equal(peek().host, a.host);
  model.expirePreview(1001);
  assert(peek());
  model.expirePreview(1000 + 24 * 60 * 60 * 1000);
  assert.equal(peek(), null);
  model.preview(a, value);
  model.recovering(true);
  assert.equal(peek().host, a.host);
  model.offline("unreachable");
  assert.equal(peek(), null);
  api.choose(b.host);
  model.preview(a, value);
  assert.equal(peek(), null);
  api.choose(a.host);
  model.preview(a, value);
  model.offline("refused");
  model.preview(a, value);
  assert.equal(peek(), null);
  api.choose(a.host);
  model.preview(a, value);
  model.loading("relay");
  model.ready();
  model.preview(a, value);
  assert.equal(peek(), null);
  api.stop();
  model.preview(a, value);
  assert.equal(peek(), null);
  api.choose(a.host);
  model.preview(a, value);
  api.previewMode("off");
  model.preview(a, value);
  assert.equal(peek(), null);
});

test("only SRI-confirmed versioned DSH JavaScript may be reused after another login", async () => {
  const url =
    "plugins/??@deepseek-ai/dsh-client-ui-chat/client.js&rev=12345678abcd";
  const sri =
    "sha256-" + createHash("sha256").update("fixture").digest("base64");
  const stored = new Map();
  const cache = moduleCache(
    {
      prune() {},
      read: (k) => stored.get(k),
      write: (k, v) => stored.set(k, v),
      delete: (k) => stored.delete(k),
    },
    { [url]: sri },
  );
  const response = {
    status: 200,
    headers: { "content-type": "text/javascript" },
    zip: true,
  };
  assert(officialModule(url, sri));
  assert(!officialModule([url], sri));
  assert(!officialModule(url, [sri]));
  for (const path of [
    "/api/session",
    url + "&mode=1",
    url.replace("@deepseek-ai", "@other"),
    url.replace("client.js", "host.js"),
  ])
    assert(!officialModule(path, sri));
  assert(!officialModule(url, ""));
  assert.equal(await cache.lookup("/" + url), undefined);
  const buffer = Uint8Array.of(1, 2, 3);
  cache.capture("/" + url, response, buffer);
  assert.equal(stored.size, 0);
  cache.loaded(url);
  assert.equal(stored.size, 1);
  const hit = await cache.lookup("/" + url);
  assert(hit.zip);
  assert.deepEqual(new Uint8Array(hit.body), buffer);
  assert.equal(cache.failed(url), true);
  assert.equal(stored.size, 0);
  assert.equal(cache.failed(url), false);
  assert.equal(await cache.lookup("/" + url), undefined);
});

import {
  delta,
  expand,
  follow,
  historyBase,
  recordsOf,
  pageFrame,
} from "./history.js";
import {
  align,
  positionOf,
  readingRows,
  readReading,
  readPosition,
} from "./web/position.js";
test("a clipped prior reply and its controls do not outrank the next readable line", () => {
  const row = (key, y, height, textHeight) => ({
    dataset: { chatAnchorKey: key },
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: y, bottom: y + height, height }),
    querySelector: () =>
      textHeight
        ? {
            getBoundingClientRect: () => ({
              top: y,
              bottom: y + textHeight,
              height: textHeight,
            }),
          }
        : null,
  });
  let rows = [row("reply", -271, 272), row("next", 51, 80, 44)];
  const pane = {
    getBoundingClientRect: () => ({ top: 0 }),
    querySelectorAll: () => rows,
    clientHeight: 768,
    scrollHeight: 4000,
    scrollTop: 1390,
  };
  const saved = positionOf(pane);
  assert.deepEqual(saved, {
    anchorKey: "next",
    anchorTop: 51,
    scrollTop: 1390,
  });
  rows = [row("reply", -43, 80, 44), row("next", 51, 80, 44)];
  assert.deepEqual(positionOf(pane), saved);
  rows = [row("reply", -254, 272), row("next", 22, 80, 44)];
  assert.equal(align(pane, saved), true);
  assert.equal(pane.scrollTop, 1361);
  rows = [row("reply", -271, 272), row("next", 880, 80, 44)];
  assert.equal(positionOf(pane).anchorKey, "reply");
  // Narrow mobile viewport with 22px text. 13px of the user's bubble
  // remain visible. Hiding the following process row must not move it.
  rows = [row("user", -67, 122, 80), row("next", 124, 1716)];
  const narrow = positionOf(pane);
  assert.equal(narrow.anchorKey, "user");
  assert.equal(narrow.anchorTop, -67);
  rows = [row("user", -14, 122, 80), row("next", 124, 1716)];
  assert(align(pane, narrow));
  assert.equal(pane.scrollTop, 1361 + 53);
  // A shorter bubble after reflow needs a line restored, even if the
  // controls below the bubble would still intersect the viewport.
  rows = [row("user", -67, 90, 48), row("next", 60, 1716)];
  assert(align(pane, narrow));
  assert.equal(pane.scrollTop, 1361 + 53 - 37);
  rows = [row("reply", -270, 272), row("next", 51, 80, 44)];
  const clipped = positionOf(pane);
  assert.equal(clipped.anchorKey, "reply");
  assert(align(pane, clipped));
  assert.equal(pane.scrollTop, 1361 + 53 - 37);
  pane.scrollTop = pane.scrollHeight - pane.clientHeight;
  assert.equal(positionOf(pane), null);
});
const historyRow = (
  seq,
  user = false,
  body = "line " + seq + " " + "🪶".repeat(75),
) => {
  const item = {
    id: "item-" + seq,
    role: user ? "user" : "assistant",
    source: { kind: user ? "user" : "model" },
    content: [
      { type: "reasoning", text: "DO_NOT_STORE" },
      { type: "text", text: body },
      { type: "tool_call", arguments: "DO_NOT_STORE" },
    ],
  };
  return {
    type: "event",
    event: {
      seq,
      type: user ? "user/message" : "assistant/message",
      surfaceOp: "append",
      data: user ? item : { message: item, step: 1, turn: seq },
    },
  };
};
const testDigest = (s) => createHash("sha256").update(s).digest("hex");
const opening = (records) => ({
  type: "item",
  streamId: "reader",
  value: {
    type: "snapshot",
    cursor: records.length,
    assistantStream: { revision: 123 },
    projections: { status: "now" },
    hasMore: true,
    records,
  },
});
test("changed tail and fresh projections arrive without resending the opening history", async () => {
  const shared = [historyRow(1, true), historyRow(2)];
  const base = await historyBase("A", shared);
  const latest = opening([...shared, historyRow(3, true)]);
  const compressed = delta(structuredClone(latest), base.hint, testDigest);
  assert(compressed);
  assert.equal(recordsOf(pageFrame(compressed.data)).length, 1);
  assert.deepEqual(
    JSON.parse(expand(pageFrame(compressed.data), compressed.delta, base)),
    latest,
  );
  const changed = structuredClone(latest);
  changed.value.records[0].event.data.content[1].text = "edited";
  assert.equal(delta(changed, base.hint, testDigest), undefined);
  assert.equal(
    delta(opening(shared.slice(1)), base.hint, testDigest),
    undefined,
  );
  assert.throws(() => expand(pageFrame(compressed.data), "wrong", base));
  assert.throws(() =>
    expand(pageFrame(compressed.data), compressed.delta, undefined),
  );
  assert.equal(
    delta(latest, { ...base.hint, count: -2 }, testDigest),
    undefined,
  );
  assert.equal(await historyBase("A", []), undefined);
  assert.equal(await historyBase("A", Array(4097).fill({})), undefined);
  assert.deepEqual(
    follow(
      JSON.stringify({
        type: "open",
        endpoint: "session/follow",
        streamId: "x",
        payload: { args: { request: { address: { sessionId: "A" } } } },
      }),
    ),
    { session: "A", stream: "x" },
  );
  assert.equal(
    follow('{"type":"cancel","endpoint":"session/follow"}'),
    undefined,
  );
  assert.equal(pageFrame("{"), undefined);
});
test("disk resume omits only matched text fields and preserves the full live wire shape", async () => {
  const rows = [historyRow(1, true), historyRow(2), historyRow(3)];
  const texts = readingRows(rows).map((r) => [r.seq, r.text]);
  const base = await historyBase("A", texts, "text");
  assert(!JSON.stringify(base.hint).includes("line"));
  const latest = opening([...rows, historyRow(4)]);
  const zipped = delta(structuredClone(latest), base.hint, testDigest);
  assert(zipped && !zipped.data.includes("line 2"));
  assert(
    zipped.data.includes("line 4") && zipped.data.includes("DO_NOT_STORE"),
  );
  assert.deepEqual(
    JSON.parse(expand(pageFrame(zipped.data), zipped.delta, base)),
    latest,
  );
  assert.equal(
    delta(
      opening([rows[0], rows[1], historyRow(3, false, "different")]),
      base.hint,
      testDigest,
    ),
    undefined,
  );
  assert.equal(delta(opening(rows.slice(1)), base.hint, testDigest), undefined);
  assert.equal(
    delta(opening(rows), { ...base.hint, seqs: [1, 1, 2] }, testDigest),
    undefined,
  );
  assert.throws(() => expand(latest, zipped.delta, base));
});
test("local reading follows the selected anchor, not just the newest rows, with bounded plain text", () => {
  const history = Array.from({ length: 220 }, (_, i) =>
    historyRow(i + 1, i % 2 === 0),
  );
  history[9].event.surfaceOp = { op: "replace" };
  history[12].type = "transient";
  history[13].event.data.message.source.kind = "internal";
  const rows = readingRows(history, "14:assistant-step22:1");
  assert(rows.some((r) => r.seq === 22));
  assert(rows.length === 80 && rows.at(-1).seq < 100);
  assert(!rows.some((r) => [10, 13, 14].includes(r.seq)));
  assert(!JSON.stringify(rows).includes("DO_NOT_STORE"));
  assert.equal(readingRows(history).at(-1).seq, 220);
  const huge = readingRows(
    Array.from({ length: 80 }, (_, i) =>
      historyRow(i + 1, true, "汉".repeat(32000)),
    ),
  );
  assert(Buffer.byteLength(JSON.stringify(huge)) < 246000);
  assert(huge.every((row) => row.text.length <= 16000));
  const position = {
    anchorKey: "14:assistant-step22:1",
    anchorTop: -15.125,
    scrollTop: 1370,
  };
  const reading = { session: "A", rows, position, more: true };
  const body = {
    at: 55,
    mode: "resume",
    rows: [{ id: "A", title: "test" }],
    selected: "A",
    books: [{ ...reading, at: 55 }],
  };
  const data = encode(body);
  assert.deepEqual(
    viewOf(decode(data, "resume", 100), "A").reading,
    body.books[0],
  );
  assert.equal(decode(data, "resume", 55 + 86400000), undefined);
  for (const mode of ["recent", "messages", "off"])
    assert.equal(decode(data, mode, 80), undefined);
  assert.equal(readPosition({ ...position, anchorTop: Infinity }), null);
  assert.equal(
    readPosition({ ...position, anchorKey: "../../../config" }),
    null,
  );
  assert.equal(
    readReading({ ...reading, session: "file:///secret" }, "resume"),
    undefined,
  );
  assert.equal(
    readReading({ ...reading, rows: [...rows.slice(1), rows[1]] }, "resume"),
    undefined,
  );
});

import { routeTimers } from "./web/link.js";
test("automatic direct probes stay enabled and recover their full window after ten minutes", () => {
  const map = new Map(),
    now = 1700000000000;
  const storage = {
    getItem: (k) => map.get(k),
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const path = routeTimers(storage, "a", "auto");
  assert.equal(path.wait("rtc", false, now), 3500);
  path.expired("rtc", now);
  assert.equal(path.wait("rtc", false, now + 2000), 1100);
  assert.equal(path.wait("rtc", true, now + 2000), 2000);
  assert.equal(path.wait("direct", false, now + 2000), 3000);
  assert.equal(
    routeTimers(storage, "b", "auto").wait("rtc", false, now + 2000),
    3500,
  );
  assert.equal(
    routeTimers(storage, "a", "direct").wait("rtc", false, now + 2000),
    3500,
  );
  assert.equal(
    routeTimers(storage, "a", "auto", true).wait("rtc", false, now + 2000),
    3500,
  );
  path.expired("rtc", now + 599999);
  assert.equal(path.wait("rtc", false, now + 600000), 3500);
  path.success("rtc");
  assert.equal(map.size, 0);
});

test(
  "worker activation and a newly claimed tab share one startup cache write",
  { timeout: 5000 },
  async (t) => {
    const start = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const handlers = new Map();
    let rows = [];
    let writes = 0;
    const contents = "public";
    const integrity =
      "sha256-" + createHash("sha256").update(contents).digest("base64");
    const resources = ["client.js", "dsh.js", "shell.js", "dsh.css"].map(
      (file) => [
        "/" + file + "?v=" + "a".repeat(20),
        integrity,
        contents.length,
      ],
    );
    const cache = {
      keys: async () => rows,
      match: async () => new Response(contents),
      async addAll(requests) {
        writes++;
        start.resolve();
        await finish.promise;
        rows = requests;
      },
    };
    const origin = "https://example.org";
    let previous = true;
    const globals = {
      location: { origin },
      __CONNECT_APP__: { id: "test", files: resources },
      self: {
        navigator: { onLine: true },
        clients: { claim: async () => {} },
        addEventListener: (name, handle) => handlers.set(name, handle),
      },
      caches: {
        keys: async () => (previous ? ["dsh.connect.shell.previous"] : []),
        has: async () => true,
        open: async () => cache,
        delete: async () => {
          previous = false;
        },
      },
    };
    for (const [key, value] of Object.entries(globals)) {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      t.after(() => {
        if (old) Object.defineProperty(globalThis, key, old);
        else delete globalThis[key];
      });
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
    await import("./web/sw.js?concurrent");
    const dispatch = (name) => {
      let done;
      handlers.get(name)({
        data: { type: "connect:prepare" },
        source: { url: origin + "/" },
        waitUntil(task) {
          done = task;
        },
      });
      assert(done);
      return done;
    };
    const activation = dispatch("activate");
    await start.promise;
    const tab = dispatch("message");
    await new Promise((resolve) => setImmediate(resolve));
    finish.resolve();
    await Promise.all([activation, tab]);
    assert.equal(writes, 1);
    assert.equal(rows.length, 4);
    assert.equal(previous, false);
    // Eviction must still allow a later preparation to repopulate this cache.
    rows = [];
    await dispatch("message");
    assert.equal(writes, 2);
    assert.equal(rows.length, 4);
  },
);

import { cachePreparation } from "./web/app.js";

test("the tab waits for activation and only prepares its current, still eligible worker", () => {
  const messages = [];
  function installing() {
    const tab = new EventTarget();
    tab.state = "activating";
    tab.postMessage = (message) => messages.push([tab, message.type]);
    tab.activate = () => {
      tab.state = "activated";
      tab.dispatchEvent(new Event("statechange"));
    };
    return tab;
  }
  let paired = true;
  const first = installing();
  const api = { controller: first };
  const prepare = cachePreparation(api, () => paired);
  prepare();
  prepare();
  assert.equal(messages.length, 0);
  first.activate();
  assert.deepEqual(messages, [[first, "connect:prepare"]]);
  const old = (api.controller = installing());
  prepare();
  const current = (api.controller = installing());
  prepare();
  old.activate();
  paired = false;
  current.activate();
  assert.equal(messages.length, 1);
  paired = true;
  prepare();
  assert.deepEqual(messages.at(-1), [current, "connect:prepare"]);
  assert.equal(messages.length, 2);
});

test("a controlled app can launch offline and checks for an update once without delaying the live transport", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const release = Object.getOwnPropertyDescriptor(
    globalThis,
    "__CONNECT_RELEASE__",
  );
  const pending = Promise.withResolvers();
  const origin = Object.getOwnPropertyDescriptor(globalThis, "location");
  const checks = [];
  const fake = {
    onLine: false,
    serviceWorker: {
      controller: { scriptURL: "https://example.com/connect-sw.js?v=test" },
      async getRegistration(scope) {
        checks.push(scope);
        return {
          active: {},
          update() {
            checks.push("update");
            return pending.promise;
          },
        };
      },
    },
  };
  try {
    Object.defineProperty(globalThis, "navigator", {
      value: fake,
      configurable: true,
    });
    Object.defineProperty(globalThis, "__CONNECT_RELEASE__", {
      value: "test",
      configurable: true,
    });
    Object.defineProperty(globalThis, "location", {
      value: new URL("https://example.com/"),
      configurable: true,
    });
    const { ensureWorker } = await import("./web/app.js?controlled");
    await ensureWorker();
    assert.deepEqual(checks, []);
    fake.onLine = true;
    await Promise.all([ensureWorker(), ensureWorker()]);
    assert.deepEqual(checks, ["/", "update"]);
  } finally {
    pending.resolve();
    if (origin) Object.defineProperty(globalThis, "location", origin);
    else delete globalThis.location;
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else delete globalThis.navigator;
    if (release)
      Object.defineProperty(globalThis, "__CONNECT_RELEASE__", release);
    else delete globalThis.__CONNECT_RELEASE__;
  }
});

test("saved windows share one bounded budget, keep their own anchors and expire independently", () => {
  const list = { ids: [], byId: {} };
  const workspace = { items: [], archivedSessionIds: [], pinnedSessionIds: [] };
  for (let i = 0; i < 70; i++) {
    const id = "s" + i;
    list.ids.push(id);
    list.byId[id] = { id, title: "chat" + i, updatedAt: 5000 + i };
  }
  let book;
  for (let i = 0; i < 10; i++) {
    const id = "s" + i,
      at = 100 + i;
    const reading = capture(
      id,
      "resume",
      Array.from({ length: 44 }, (_, j) =>
        historyRow(j + 1, false, ("内容" + i).repeat(600)),
      ),
    );
    reading.position = {
      anchorKey: "14:assistant-step20:1",
      anchorTop: -16,
      scrollTop: 2012,
    };
    book = library(
      { at, reading },
      list,
      workspace,
      list.byId[id],
      "resume",
      book,
    );
  }
  assert.equal(book.rows.length, 48);
  assert.equal(book.books.length, 8);
  assert.equal(book.selected, "s9");
  assert.deepEqual(
    book.books.map((b) => b.session),
    Array.from({ length: 8 }, (_, i) => "s" + (9 - i)),
  );
  for (const b of book.books) {
    assert(b.rows.some((r) => r.key === b.position.anchorKey));
    assert(b.rows.every((r, i) => !i || r.seq === b.rows[i - 1].seq + 1));
  }
  const rows = book.books.flatMap((b) => b.rows);
  assert(rows.length <= 80);
  assert(encode(rows).length <= 240 * 1024 + 1);
  assert.deepEqual(budget(book), book);
  const copy = decode(
    encode({ ...book, selected: "s7" }),
    "resume",
    106 + 86400000,
  );
  assert.equal(copy.selected, "s7");
  assert.deepEqual(
    copy.books.map((b) => b.session),
    ["s9", "s8", "s7"],
  );
  assert(!JSON.stringify(copy).includes("DO_NOT_STORE"));
  const archived = library(
    { at: 132 },
    list,
    { ...workspace, archivedSessionIds: ["s8"] },
    null,
    "resume",
    book,
  );
  assert(!archived.books.some((b) => b.session === "s8"));
  const brief = library({ at: 133 }, list, workspace, null, "recent", archived);
  assert.equal(brief.rows.length, 5);
  assert.equal(brief.books.length, 0);
});
test("a restored index cannot carry DSH configuration, RPC addresses, arbitrary source or duplicate identities", async () => {
  const version = shellRelease.version,
    rev = "123456789abc";
  const ids = Object.keys(pins[version].modules);
  const integrity = {};
  const entries = ids.map((name) => {
    const id = "@deepseek-ai/dsh-" + name,
      url = "plugins/??" + id + "/client.js&rev=" + rev;
    integrity[url] = "sha256-" + Buffer.alloc(32).toString("base64");
    return { id, url, rev, config: { secret: "DO_NOT_STORE" } };
  });
  const graph = { entries, release: { version } },
    core = locate(graph, integrity);
  assert(core && descriptor(core));
  assert(!JSON.stringify(core).includes("DO_NOT_STORE"));
  assert.equal(
    locate({ ...graph, entries: entries.slice(1) }, integrity),
    undefined,
  );
  assert.equal(descriptor({ ...core, version: "toString" }), undefined);
  assert.equal(
    descriptor({
      ...core,
      files: [["x", core.files[0][1]], ...core.files.slice(1)],
    }),
    undefined,
  );
  assert(compatibleCore({ entries, version, integrity }, graph, integrity));
  assert(
    !compatibleCore({ entries, version, integrity }, graph, {
      ...integrity,
      [entries[0].url]: "changed",
    }),
  );
  assert.equal(
    await nativeCore({ read: async () => undefined }, core),
    undefined,
  );
  const book = {
    at: 55,
    mode: "resume",
    core,
    rows: [
      { id: "A", title: "A", config: "DO_NOT_STORE", url: "DO_NOT_STORE" },
    ],
    books: [],
  };
  const clean = decode(encode(book), "resume", 75);
  assert(clean);
  assert(!JSON.stringify(clean).includes("DO_NOT_STORE"));
  book.rows.push({ id: "A" });
  assert.equal(decode(encode(book), "resume", 75), undefined);
  book.rows = [{ id: "__proto__" }];
  assert.equal(decode(encode(book), "resume", 75), undefined);
});
import { gzipSync } from "node:zlib";
test("offline code requires an exact published browser bundle plus its verified SRI and deterministic trailer", async () => {
  const name = "client-connection",
    version = shellRelease.version,
    rev = "123456789abc";
  const body = readFileSync(
    new URL(
      "lib/client.browser.js",
      import.meta.resolve("@deepseek-ai/dsh-client-connection/package.json"),
    ),
    "utf8",
  ).replace(/(?:\r?\n)?\/\/# sourceMappingURL=[^\r\n]*(?:\r?\n)?$/, "");
  const url = "??@deepseek-ai/dsh-" + name + "/client.js.map&rev=" + rev;
  const text =
    (body.endsWith("\n") ? body : body + "\n") +
    ";\n//# sourceMappingURL=" +
    url +
    "\n";
  const digest = (text) =>
    "sha256-" + createHash("sha256").update(text).digest("base64");
  const raw = (text) => Buffer.concat([Buffer.of(0), Buffer.from(text)]);
  const zip = (text) => Buffer.concat([Buffer.of(1), gzipSync(text)]);
  for (const data of [raw(text), zip(text)]) {
    const verified = await approved(name, version, rev, data, digest(text));
    assert(verified);
    assert.equal(
      Buffer.from(verified).toString(),
      text.split("//# sourceMappingURL=")[0],
    );
  }
  for (const altered of [
    "// changed\n" + text,
    text + "\n",
    text.replace("sourceMappingURL", "sourceURL"),
    text.replace(url, "other"),
  ]) {
    assert.equal(
      await approved(name, version, rev, zip(altered), digest(altered)),
      undefined,
    );
  }
  assert.equal(
    await approved(name, version, rev, raw(text), digest("not the bundle")),
    undefined,
  );
  assert.equal(
    await approved("constructor", version, rev, raw(text), digest(text)),
    undefined,
  );
  const core = { url: "js", payload: { body: new Uint8Array(3) } };
  let sent = 0;
  const event = {
    ports: [{ postMessage: () => sent++, close() {} }],
    data: { destination: "script", path: "/js", method: "GET" },
  };
  for (const patch of [
    { method: "POST" },
    { path: "/api" },
    { destination: "image" },
  ]) {
    assert(!serve(core, { ...event, data: { ...event.data, ...patch } }));
  }
  assert(serve(core, event));
  assert.equal(sent, 1);
});

import {
  verifiedFiles,
  staticResponse,
  networkFallback,
} from "./web/shell-store.js";
test("static launch retries the verified local files only when the network is unavailable", async () => {
  const cached = new Response("saved");
  let requests = 0;
  const retry = async () => {
    requests++;
    return cached;
  };
  const offline = async () => {
    throw new TypeError("offline");
  };
  for (const status of [200, 404]) {
    const response = new Response("", { status });
    assert.equal(await networkFallback(async () => response, retry), response);
  }
  assert.equal(requests, 0);
  const unavailable = new Response("", { status: 503 });
  assert.equal(await networkFallback(async () => unavailable, retry), cached);
  assert.equal(await networkFallback(offline, retry), cached);
  assert.equal(requests, 2);
  assert.equal(await networkFallback(offline, async () => false), undefined);
  assert.equal(
    await networkFallback(
      async () => unavailable,
      async () => false,
    ),
    unavailable,
  );
});

test("static startup repair accepts exactly one complete version with matching URLs, lengths and SHA-256", async () => {
  const rows = ["client", "dsh", "shell", "style"].map(
    (s) => new TextEncoder().encode(s).buffer,
  );
  const files = rows.map((bytes, i) => [
    "/" +
      ["client.js", "dsh.js", "shell.js", "dsh.css"][i] +
      "?v=0123456789abcdef0123",
    "sha256-" +
      createHash("sha256").update(new Uint8Array(bytes)).digest("base64"),
    bytes.byteLength,
  ]);
  assert.equal(await verifiedFiles(files, rows), true);
  for (const broken of [
    rows.slice(1),
    [...rows, rows[0]],
    rows.toReversed(),
    [null, ...rows.slice(1)],
    [rows[0].slice(1), ...rows.slice(1)],
  ])
    assert.equal(await verifiedFiles(files, broken), false);
  for (const url of [
    "/",
    "/client.js",
    "//elsewhere/client.js?v=0123456789abcdef0123",
    "/_dsh/route.js?v=0123456789abcdef0123",
    files[0][0] + "&device=test",
  ]) {
    assert.equal(
      await verifiedFiles(
        [[url, ...files[0].slice(1)], ...files.slice(1)],
        rows,
      ),
      false,
    );
  }
  const changed = rows.map((b) => b.slice(0));
  new Uint8Array(changed[2])[2] ^= 1;
  assert.equal(await verifiedFiles(files, changed), false);
  for (const i of [0, 3]) {
    const response = staticResponse(files[i][0], rows[i]);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert(
      response.headers
        .get("content-type")
        .startsWith(i ? "text/css" : "text/javascript"),
    );
    assert.deepEqual(await response.arrayBuffer(), rows[i]);
  }
});
test("an older one-chat snapshot can seed a live selection without authorizing a cached script or a wider data preference", () => {
  const reading = {
    session: "roomA",
    position: { anchorKey: "13:input-message1", anchorTop: -1, scrollTop: 102 },
    rows: [{ key: "13:input-message1", seq: 1, user: true, text: "visible" }],
  };
  const old = {
    at: 120,
    recent: ["one"],
    messages: [],
    title: "one",
    reading,
    core: { version: "untrusted" },
  };
  assert.equal(decode(encode(old), "off", 121), undefined);
  assert.equal(decode(encode(old), "resume", 120 + 86400000), undefined);
  assert.equal(
    decode(
      encode({ ...old, reading: { ...reading, session: "__proto__" } }),
      "resume",
      121,
    ),
    undefined,
  );
  const recent = decode(encode(old), "recent", 121);
  assert.equal(recent.books[0].rows, undefined);
  const migrated = decode(encode(old), "resume", 121);
  assert.equal(migrated.selected, "roomA");
  assert.equal(migrated.core, undefined);
  assert.deepEqual(migrated.books[0].position, reading.position);
  assert.deepEqual(migrated.books[0].rows, reading.rows);
});

import { openingWindow } from "./web/link.js";
import { extendWindow } from "./web/position.js";
test("only an earlier saved excerpt can request a DSH jump-sized initial page for its own session", () => {
  const request = {
    address: { sessionId: "s1" },
    maxMessages: 500,
    turnWindow: { minMessages: 50, minTurns: 2 },
    assistantStream: true,
  };
  const wrap = (r) =>
    JSON.stringify({
      type: "open",
      endpoint: "session/follow",
      streamId: "t",
      payload: { args: { request: r } },
    });
  const reading = {
    session: "s1",
    more: true,
    rows: [{ key: "near", seq: 30 }],
  };
  const job = { position: () => ({ anchorKey: "near" }), view: { reading } };
  const data = wrap(request);
  assert.equal(
    openingWindow(data, job),
    wrap({ ...request, turnWindow: { minMessages: 200, minTurns: 2 } }),
  );
  assert.equal(openingWindow(data, undefined), data);
  assert.equal(openingWindow(data, { ...job, position: () => null }), data);
  assert.equal(
    openingWindow(data, {
      ...job,
      position: () => ({ anchorKey: "notSaved" }),
    }),
    data,
  );
  for (const text of [
    "not-json",
    data.replace("session/follow", "session/events"),
    data.replace("s1", "s2"),
    wrap({ ...request, beforeSeq: 10 }),
    wrap({ ...request, throughSeq: 11 }),
    wrap({ ...request, maxMessages: 5 }),
    wrap({ ...request, turnWindow: { minMessages: 10, minTurns: 2 } }),
  ]) {
    assert.equal(openingWindow(text, job), text);
  }
  reading.more = false;
  assert.equal(openingWindow(data, job), data);
});
test("the jump loader starts once on a real opening and yields to a new reading intent", () => {
  const calls = [];
  let state = { openState: "loading", hasMore: true };
  let seq = 150;
  const binding = {
    session: {
      getSnapshot: () => state,
      loadThrough: async (n) => calls.push(n),
    },
    eventSource: { getSnapshot: () => ({ entries: [{ event: { seq } }] }) },
  };
  const job = {
    view: { reading: { rows: [{ key: "a", seq: 19 }] } },
    binding,
    local: true,
    position: () => ({ anchorKey: "a" }),
  };
  assert.equal(extendWindow(job), false);
  job.local = false;
  assert.equal(extendWindow(job), false);
  state.openState = "open";
  assert(extendWindow(job));
  assert(extendWindow(job));
  assert.deepEqual(calls, [19]);
  seq = 10;
  assert.equal(extendWindow(job), false);
  seq = 150;
  state.openState = "loading";
  assert.equal(extendWindow(job), false);
  state.openState = "open";
  state.loadingOlder = true;
  assert(extendWindow(job));
  assert.deepEqual(calls, [19]);
  state.loadingOlder = false;
  assert(extendWindow(job));
  assert.deepEqual(calls, [19, 19]);
  seq = 78;
  job.steered = true;
  assert.equal(extendWindow(job), false);
  assert.deepEqual(calls, [19, 19]);
});

import { typeScale } from "./web/reading.js";
import { READING_SIZE, readingSize, readingSizes } from "./ui/model.js";
test("phone reading size follows larger host metrics and never persists a remote or invalid value", () => {
  const raw = memory();
  assert.equal(readingSize(raw), "auto");
  for (const bad of [
    "",
    "0",
    "19.2",
    "100",
    "22px",
    "NaN",
    "toString",
    "var(--other)",
  ]) {
    raw.setItem(READING_SIZE, bad);
    assert.equal(readingSize(raw), "auto");
    assert.equal(typeScale(bad, true), undefined);
  }
  assert.deepEqual(typeScale("auto", true, "14px", "11px"), [16, 14]);
  assert.deepEqual(typeScale("auto", true, "20px", "16px"), [20, 16]);
  assert.deepEqual(typeScale("auto", true, "99px", "-1px"), [22, 14]);
  assert.equal(typeScale("auto", false, "15px", "11px"), undefined);
  assert.equal(typeScale("host", true, "12px", "13px"), undefined);
  const model = createModel({ storage: raw });
  model.boot();
  for (const choice of readingSizes) {
    model.api.readingSize(choice);
    assert.equal(readingSize(raw), choice);
    if (!/^\d+$/.test(choice)) continue;
    const [body, code] = typeScale(choice, true, "10px", "10px");
    assert.equal(body, Number(choice));
    assert(code >= 13 && code <= 16);
  }
  model.api.readingSize("24");
  assert.equal(model.api.getSnapshot().readingSize, "22");
  const other = createModel({ storage: raw, local: true });
  other.boot();
  other.api.readingSize("17");
  assert.equal(readingSize(raw), "22");
  assert.equal(other.api.getSnapshot().readingSize, "host");
  const fail = createModel({
    storage: {
      ...raw,
      setItem() {
        throw Error("quota");
      },
    },
  });
  fail.boot();
  fail.api.readingSize("host");
  assert.equal(fail.api.getSnapshot().sizeError, true);
  assert.equal(fail.api.getSnapshot().readingSize, "22");
});

import { scanner } from "./scripts/release-safety.js";
test("release checks reject private markers, unreviewed endpoints, maps and encoded credentials without printing the match", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "connect-scan-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const deny = join(dir, "local.txt");
  const name = "sample-" + randomBytes(9).toString("hex");
  writeFileSync(deny, name);
  const root = join(dir, "checkout");
  const { inspectText } = scanner(root, deny);
  assert.throws(() => scanner(dir, deny), /outside/);
  for (const sample of [
    name.toUpperCase(),
    "https://" + name + ".dev",
    "wss://" + name + ".net/join",
    "https://" + "relay.sandbox" + ".dev",
    "stun:" + "test.invalidsite.com",
    "192." + "168.24.67",
    "db=" + randomBytes(16).toString("hex"),
    "secretKey: " + randomBytes(32).toString("hex"),
    "dsh-relay:" + randomBytes(80).toString("base64url"),
    "dsh-relay://relay.example.org#" + randomBytes(32).toString("hex"),
    "#" + "eyJ" + randomBytes(24).toString("base64url"),
    "//# sourceMappingURL=" + "app.js.map",
    "data:image/png;base64," + Buffer.alloc(40).toString("base64"),
    new Uint8Array([0xff, 0x00, 0x31]),
  ])
    assert.throws(
      () => inspectText("sample", sample),
      (error) => !error.message.toLowerCase().includes(name),
    );
  inspectText("docs", "https://relay.example.org and http://127.0.0.1");
});

test("an unreviewed gh-pages branch cannot authorize its own release artifacts", (t) => {
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
  const manifest = JSON.stringify({
    files: { "icon-192.png": createHash("sha256").update(image).digest("hex") },
  });
  for (const [file, bytes, expected] of [
    ["icon-192.png", image, /Non-text artifact/],
    ["version.json", manifest, /resource ID/],
    ["shell.js", "https://" + "unknown-origin.dev", /Unreviewed domain/],
  ]) {
    const dir = mkdtempSync(join(tmpdir(), "connect-pages-audit-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const git = (...args) => {
      const result = spawnSync("git", args, {
        cwd: dir,
        env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1" },
      });
      assert.equal(result.status, 0);
    };
    git("init", "-q", "-b", "gh-pages");
    writeFileSync(join(dir, file), bytes);
    git("add", file);
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      "Example",
    );
    assert.throws(() => scanner(dir).history(), expected);
  }
});

import { Context } from "@deepseek-ai/cordis";
import { resident } from "./web/stable.js";

test("the resident sidebar captures a live navigation bridge before the first host", async () => {
  const ctx = new Context();
  const calls = [];
  let start;
  const sidebar = await ctx.plugin(
    resident("dsh-client-ui-sidebar", {
      inject: ["uiWorkspace"],
      apply(scoped) {
        // Like DSH, read the service only once, during sidebar setup.
        const navigation = scoped.get("uiWorkspace");
        start = (workspaceId) => navigation.startSession(workspaceId);
      },
    }),
  );
  assert.equal(ctx.get("uiWorkspace"), undefined);
  start("standby");
  for (const name of ["first", "second"]) {
    const host = await ctx.plugin({
      apply(owner) {
        owner.provide("uiWorkspace", {
          startSession: (id) => calls.push([name, id]),
        });
      },
    });
    start(name + "-workspace");
    await host.dispose();
    start("detached");
  }
  await sidebar.dispose();
  assert.deepEqual(calls, [
    ["first", "first-workspace"],
    ["second", "second-workspace"],
  ]);
});

import { zipSync } from "fflate";
import { readSite, serveArchives } from "./scripts/web-archive.js";

test("the release fixture rejects changed, incomplete and unexpected ZIP entries", (t) => {
  const root = mkdtempSync(join(tmpdir(), "connect-web-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const code = Buffer.from("test bundle");
  const html = Buffer.from("/client.js?v=" + testDigest(code).slice(0, 20));
  const files = {
    "client.js": code,
    "index.html": html,
    "dsh.js": code,
    "dsh.css": code,
    "shell.js": code,
  };
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(root, name), body);
  const read = (entries, mode = 0o100644) =>
    readSite(zipSync(entries, { os: 3, attrs: mode << 16 }), true, root);
  assert.equal(read(files).client, testDigest(code).slice(0, 20));
  assert.throws(() => read({ "index.html": html }), /Incomplete/);
  assert.throws(
    () => read({ ...files, "client.js": Buffer.from("other") }),
    /differs/,
  );
  assert.throws(() => read({ ...files, "secret.txt": code }), /Unexpected/);
  assert.throws(() => read(files, 0o120777), /regular/);
  const stale = Buffer.from("no version");
  writeFileSync(join(root, "index.html"), stale);
  assert.throws(() => read({ ...files, "index.html": stale }), /Stale HTML/);
});

test("a different release cannot stand in for the published upgrade baseline", async () => {
  await assert.rejects(serveArchives("package.json", "."), /published 0.7.0/);
});

test("Upgrade throttling separates failed authentication, joins and host reconnects, even under IP churn", async () => {
  const token = randomBytes(32).toString("hex");
  const expected = createHash("sha256").update(token).digest("hex");
  const room = randomBytes(16).toString("hex");
  let now = 100;
  const allow = upgradeLimiter(1, () => now);
  const attempt = (role, source, auth = null) =>
    upgrade(
      "https://relay.example.org/v1/" + role + "/" + room,
      auth,
      expected,
      timingSafeEqual,
      source,
      allow,
    );
  for (let i = 0; i < limits.upgrades; i++) {
    assert.equal((await attempt("host", "a")).status, 403);
    assert.equal((await attempt("bad", "b" + i)).status, 403);
    assert((await attempt("join", "b" + i)).room === room);
  }
  assert.equal((await attempt("host", "a")).status, 429);
  assert.equal((await attempt("host", "new")).status, 429);
  assert.equal((await attempt("join", "new")).status, 429);
  assert.deepEqual(await attempt("host", "a", "Bearer " + token), {
    room,
    host: true,
  });
  now += limits.period * 1000 - 1;
  assert.equal((await attempt("host", "a")).status, 429);
  now++;
  assert.equal((await attempt("host", "a")).status, 403);
  assert.deepEqual(await attempt("join", "a"), { room, host: false });
});
