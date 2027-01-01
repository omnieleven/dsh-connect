import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { connectPeers } from "../peers.js";
import { readDevices, updateDevices } from "../devices.js";

const token = () => randomBytes(32).toString("hex");

// Exercise the public Host plugin contracts with an independently reloadable
// Device Hub. The browser suite also checks the real Cordis implementation.
function peerFixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), "connect-peers-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const db = join(root, "devices.json");
  const first = token(),
    second = token();
  fs.writeFileSync(
    db,
    JSON.stringify({
      allowed: {
        [first]: { name: "Tablet", since: "2026-01-01" },
        [second]: { name: "Laptop", since: "2026-01-02" },
      },
    }),
  );
  const peers = [];
  const warnings = [];
  let verifier, mount, unmount, hub;
  const ctx = {
    logger: { warn: (message) => warnings.push(message) },
    get(key) {
      if (key === "deviceHub") return hub;
      if (key === "connection:authentication")
        return {
          register(provider) {
            verifier = provider.authenticate;
          },
        };
    },
    webServer: { port: 3210 },
    connection: {
      createPeer({ principal }) {
        const controller = new AbortController();
        const peer = {
          principal,
          signal: controller.signal,
          async dispose() {
            controller.abort();
          },
        };
        peers.push(peer);
        return peer;
      },
    },
    inject(keys, run) {
      assert.deepEqual(keys, ["deviceHub"]);
      mount = run;
    },
  };
  const admit = connectPeers(ctx, db);
  function open(device, message = {}) {
    const stats = { closed: 0, refused: 0 };
    const result = admit(device, message, {
      close() {
        stats.closed++;
        result.dispose();
      },
      refuse() {
        stats.refused++;
        result.dispose();
      },
    });
    return result && { ...result, stats };
  }
  function reload() {
    unmount?.();
    const rows = new Map();
    hub = {
      get: (id) => rows.get(id),
      bind(peer, identity) {
        rows.set(identity.id, identity);
      },
      registerLogoutProvider(name, provider) {
        assert.equal(name, "dsh-connect");
        assert.equal(provider.mode, "revoke");
        this.provider = provider;
      },
      notifyDeviceCredentialsChanged(name, id) {
        assert.equal(
          readDevices(db).allowed[first]?.hubId === id ||
            readDevices(db).allowed[second]?.hubId === id,
          true,
        );
      },
    };
    mount({
      deviceHub: hub,
      effect(run) {
        unmount = run();
      },
    });
    return hub;
  }
  return {
    db,
    first,
    second,
    open,
    reload,
    peers,
    warnings,
    verifier,
  };
}

test("Loopback admission binds one request to one verified live Peer", async (t) => {
  const { first, open, verifier, peers } = peerFixture(t);
  assert.equal(open(token()), undefined);
  assert.equal(peers.length, 0);
  const session = open(first);
  const peer = peers[0];
  assert.deepEqual(peer.principal, { kind: "owner" });
  const request = () => {
    let headers;
    const dispatch = session.request("POST", "/api/example?q=1", (ticket) => {
      headers = {
        ...ticket,
        host: "127.0.0.1:3210",
        origin: "http://127.0.0.1:3210",
      };
      return new EventEmitter();
    });
    assert(!headers.cookie);
    return {
      headers,
      method: "POST",
      url: "http://x/api/example?q=1",
      socket: { remoteAddress: "127.0.0.1" },
      dispatch,
    };
  };
  const once = request();
  assert.equal(verifier(once), peer);
  assert.equal(verifier(once), undefined);
  for (const change of [
    (r) => (r.headers.origin = "https://untrusted.invalid"),
    (r) => (r.headers.host = "127.0.0.1:3211"),
    (r) => (r.socket.remoteAddress = "192.0.2.2"),
    (r) => (r.socket.destroyed = true),
    (r) => (r.method = "GET"),
    (r) => (r.url = "invalid"),
    (r) => (r.url += "2"),
    (r) => r.dispatch.emit("close"),
  ]) {
    const r = request();
    change(r);
    assert.equal(verifier(r), undefined);
  }
  assert.throws(() =>
    session.request("POST", "/__connect", () => new EventEmitter()),
  );
  const outstanding = request();
  await peer.dispose();
  assert.deepEqual(session.stats, { closed: 1, refused: 0 });
  assert.equal(verifier(outstanding), undefined);
  assert.throws(request);
});

test("Native logout revokes all tabs of one pairing even after Hub reload or eviction", async (t) => {
  const { db, first, second, open, reload, peers } = peerFixture(t);
  const a = open(first);
  const hub = reload();
  const b = open(first);
  assert.equal(a.id, b.id);
  assert.notEqual(peers[0], peers[1]);
  assert.equal(
    hub.get(a.id).model,
    "DSH Connect · Tablet · " + first.slice(0, 10),
  );
  assert.notEqual(a.id, first);
  assert.equal(hub.get(a.id).kind, "dsh-connect");
  const c = open(second);
  const next = reload();
  assert.equal(next.get(a.id).kind, "dsh-connect");
  assert.equal(next.get(c.id).kind, "dsh-connect");
  assert(next.provider.ownsDevice(a.id));
  assert(!next.provider.ownsDevice("unknown"));
  assert.deepEqual(await next.provider.revokeDevice(a.id), {
    state: "revoked",
  });
  assert(!Object.hasOwn(readDevices(db).allowed, first));
  assert.equal(open(first), undefined);
  for (const tab of [a, b])
    assert.deepEqual(tab.stats, { refused: 1, closed: 0 });
  assert.equal(c.stats.refused, 0);
  await c.dispose();
  const empty = reload();
  assert.equal(empty.get(c.id), undefined);
  assert(empty.provider.ownsDevice(c.id));
  assert.deepEqual(await empty.provider.revokeDevice(c.id), {
    state: "revoked",
  });
  assert(!empty.provider.ownsDevice(c.id));
  assert.deepEqual(readDevices(db).allowed, {});
  const invite = token();
  updateDevices(db, (state) => {
    state.invite = { id: "fresh", key: invite, until: Date.now() + 60000 };
  });
  const fresh = open(first, { invite });
  assert.equal(fresh.consumed, "fresh");
  assert.notEqual(fresh.id, a.id);
  await empty.provider.revokeDevice(a.id);
  assert.equal(readDevices(db).allowed[first].hubId, fresh.id);
  assert.equal(fresh.stats.refused, 0);
  await fresh.dispose();
});

test("Native logout reports partial cleanup without restoring access or blocking other tabs", async (t) => {
  const { first, open, reload, peers, warnings } = peerFixture(t);
  const hub = reload();
  const firstTab = open(first);
  const secondTab = open(first);
  peers[0].dispose = async () => {
    throw Error("test cleanup failure");
  };
  assert.deepEqual(await hub.provider.revokeDevice(firstTab.id), {
    state: "partial",
  });
  assert.equal(warnings.length, 1);
  assert.equal(open(first), undefined);
  assert.equal(secondTab.stats.refused, 1);
  assert(peers[1].signal.aborted);
});
