import { WebSocket } from "ws";
import { limits } from "./routes.js";
import { once } from "node:events";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
// Dedicated random room, never touches existing sessions.
export async function checkRelay(origin, token) {
  const endpoint = new URL(origin);
  assert.equal(endpoint.hostname, "127.0.0.1");
  endpoint.protocol = "ws:";
  const room = randomBytes(16).toString("hex");
  const sockets = [];
  async function join(role, credential = token) {
    const s = new WebSocket(endpoint.origin + "/v1/" + role + "/" + room, {
      headers: role === "host" ? { authorization: "Bearer " + credential } : {},
    });
    sockets.push(s);
    await once(s, "open");
    return s;
  }
  async function burst(role) {
    // A fixed window may reset once mid-test. No production addresses are
    // accepted by this fixture, and all room identifiers are disposable.
    for (let i = 0; i <= limits.upgrades * 2; i++) {
      const response = await new Promise((resolve, reject) => {
        const s = new WebSocket(endpoint.origin + "/v1/" + role + "/" + room, {
          headers: { "X-Forwarded-For": "192.0.2." + (1 + (i % 200)) },
        });
        s.once("error", reject);
        s.once("open", () => {
          s.terminate();
          reject(Error("upgrade unexpectedly allowed"));
        });
        s.once("unexpected-response", (_, res) => {
          res.resume();
          resolve(res);
        });
      });
      if (response.statusCode === 429) {
        assert.equal(response.headers["retry-after"], String(limits.period));
        return;
      }
      assert.equal(response.statusCode, 403);
    }
    assert.fail("Upgrade budget was not enforced");
  }
  const timer = setTimeout(() => {
    console.error("relay test timeout");
    process.exit(1);
  }, 35000);
  try {
    const first = await join("host");
    const heartbeat = once(first, "pong");
    first.ping();
    await heartbeat;
    const old = await join("join");
    await assert.rejects(join("host", randomBytes(32).toString("hex")), /403/);
    assert.equal(first.readyState, WebSocket.OPEN);
    assert.equal(old.readyState, WebSocket.OPEN);
    const gone = Promise.all([once(first, "close"), once(old, "close")]);
    const second = await join("host");
    await gone;
    const next = await join("join");
    next.send("test");
    const [msg] = await once(second, "message");
    assert.equal(msg.toString().slice(36), "test");
    second.send(msg.toString());
    const [reply] = await once(next, "message");
    assert.equal(reply.toString(), "test");
    console.log(
      "registration, stale session retirement and frame round trip passed",
    );
    for (let i = 1; i < limits.clients; i++) await join("join");
    await assert.rejects(join("join"), /403/);
    await burst("host");
    await burst("join");
    const live = once(second, "message");
    next.send("still online");
    assert.equal((await live)[0].toString().slice(36), "still online");
    const reconnect = await join("host");
    assert.equal(reconnect.readyState, WebSocket.OPEN);
    console.log(
      "Room cap, upgrade throttling, live channel and independent host reconnect passed",
    );
  } finally {
    clearTimeout(timer);
    for (const s of sockets) s.terminate();
  }
}
