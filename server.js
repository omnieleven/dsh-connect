import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";
import {
  assetBody,
  assetHeaders,
  upgrade,
  upgradeLimiter,
  limits,
  relayAssets,
  forward,
} from "./routes.js";
const rooms = new Map();
const allow = upgradeLimiter();
const ws = new WebSocketServer({
  noServer: true,
  maxPayload: limits.wire,
  perMessageDeflate: false,
});
const assets =
  process.env.RELAY_ONLY === "1"
    ? relayAssets
    : JSON.parse(readFileSync("dist/assets.json"));
const hash =
  process.env.HOST_HASH ||
  JSON.parse(
    readFileSync((process.env.CONNECT_DIR || ".private") + "/server.json"),
  ).hash;
export const server = http.createServer((req, res) => {
  const item = assets[req.url.split("?")[0]];
  if (!Array.isArray(item)) return res.writeHead(404).end();
  res.writeHead(
    200,
    assetHeaders(item, new URL(req.url, "http://localhost").searchParams),
  );
  res.end(assetBody(item));
});
server.on("upgrade", async (req, socket, head) => {
  socket.on("error", () => {});
  const deny = () =>
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  const who = await upgrade(
    "http://local" + req.url,
    req.headers.authorization,
    hash,
    timingSafeEqual,
    socket.remoteAddress || "unknown",
    allow,
  ).catch(() => null);
  if (who?.status === 429)
    return socket.end(
      "HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nRetry-After: " +
        limits.period +
        "\r\n\r\n",
    );
  if (!who || who.status) return deny();
  const { room, host } = who;
  const existing = rooms.get(room);
  if (
    !host &&
    (existing?.get("host")?.readyState !== 1 || existing.size > limits.clients)
  )
    return deny();
  ws.handleUpgrade(req, socket, head, (s) => {
    const id = host ? "host" : crypto.randomUUID();
    // Only an authenticated, successful host upgrade replaces a room.
    // A late close from its predecessor must not drop the new generation.
    const peers = host ? new Map() : existing;
    if (host) {
      rooms.set(room, peers);
      for (const old of existing?.values() ?? []) old.close(4000, "offline");
    }
    peers.set(id, s);
    s.on("message", (data, binary) => {
      if (rooms.get(room) !== peers) return;
      try {
        if (binary) throw Error();
        forward(id, data.toString(), (k) => {
          const dest = peers.get(k);
          if (dest?.bufferedAmount > 32 * 1024 * 1024) throw Error();
          return dest;
        });
      } catch {
        s.terminate();
      }
    });
    s.on("error", () => s.terminate());
    s.on("close", () => {
      if (rooms.get(room) !== peers) return;
      peers.delete(id);
      if (host) {
        rooms.delete(room);
        for (const other of peers.values()) other.close(4000, "offline");
      } else peers.get("host")?.send(id);
    });
  });
});
server.listen(
  Number(process.env.PORT || 3000),
  process.env.BIND || "127.0.0.1",
);
