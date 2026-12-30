import { WebSocket } from "ws";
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
  } finally {
    clearTimeout(timer);
    for (const s of sockets) s.terminate();
  }
}
