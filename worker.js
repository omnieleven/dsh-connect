import { DurableObject } from "cloudflare:workers";
import assets from "./dist/assets.json";
import {
  assetBody,
  assetHeaders,
  admission,
  limits,
  forward,
} from "./routes.js";
const reject = () => new Response(null, { status: 403 });
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const item = assets[url.pathname];
    if (Array.isArray(item))
      return new Response(assetBody(item), {
        headers: assetHeaders(item, url.searchParams),
      });
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return reject();
    const who = await admission(
      req.url,
      req.headers.get("authorization"),
      env.HOST_HASH,
      (a, b) => crypto.subtle.timingSafeEqual(a, b),
    );
    if (!who) return reject();
    return env.ROOM.getByName(who.room).fetch(
      "https://room/" + (who.host ? "host" : "join"),
      { headers: { Upgrade: "websocket" } },
    );
  },
};
export class Room extends DurableObject {
  fetch(req) {
    const host = new URL(req.url).pathname === "/host";
    // Only the authenticated registration route can replace a host.
    // A closed TCP connection can remain in the hibernation API until its
    // close event is delivered. Retire its whole session before accepting.
    const peers = this.ctx.getWebSockets();
    if (host) {
      for (const old of peers) this.retire(old);
    } else if (
      !this.find("host") ||
      peers.filter((s) => s.readyState === 1).length > limits.clients
    )
      return reject();
    const id = host ? "host" : crypto.randomUUID();
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b, [id]);
    b.serializeAttachment(id);
    return new Response(null, { status: 101, webSocket: a });
  }
  retire(socket) {
    if (socket.readyState !== 1) return;
    socket.serializeAttachment(null);
    socket.close(4000, "offline");
  }
  find(id) {
    return this.ctx
      .getWebSockets(id)
      .find((s) => s.readyState === 1 && s.deserializeAttachment() === id);
  }
  webSocketMessage(ws, msg) {
    try {
      const id = ws.deserializeAttachment();
      if (!id || ws.readyState !== 1) return;
      forward(id, msg, (id) => this.find(id));
    } catch {
      ws.close(4002, "bad frame");
    }
  }
  webSocketClose(ws) {
    const id = ws.deserializeAttachment();
    if (!id) return;
    if (id === "host") {
      const active = this.find("host");
      if (active && active !== ws) return;
      for (const s of this.ctx.getWebSockets()) if (s !== ws) this.retire(s);
    } else this.find("host")?.send(id);
  }
  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
