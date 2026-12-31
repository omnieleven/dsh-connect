import { DurableObject } from "cloudflare:workers";
import web from "virtual:connect-assets";
import { workerSettings, setupResponse } from "./cloudflare/setup.js";
import {
  assetBody,
  assetHeaders,
  upgrade,
  upgradeLimiter,
  limits,
  relayAssets,
  forward,
} from "./routes.js";
// Custom deployments upgrading only the script may still have the 0.7
// bindings. Give them a per-isolate limit until they add UPGRADES.
const localAllow = upgradeLimiter();
const reject = () => new Response(null, { status: 403 });
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const settings = workerSettings(env, !!web);
    if (!settings || url.pathname === "/_setup/check")
      return setupResponse(req, url, settings, !!web);
    const item = (settings.web ? web : relayAssets)[url.pathname];
    if (Array.isArray(item))
      return new Response(assetBody(item), {
        headers: assetHeaders(item, url.searchParams),
      });
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return reject();
    const who = await upgrade(
      req.url,
      req.headers.get("authorization"),
      settings.hash,
      (a, b) => crypto.subtle.timingSafeEqual(a, b),
      req.headers.get("CF-Connecting-IP") || "unknown",
      env.UPGRADES
        ? async (key) => (await env.UPGRADES.limit({ key })).success
        : localAllow,
    );
    if (who.status === 429)
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": String(limits.period) },
      });
    if (who.status) return reject();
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
