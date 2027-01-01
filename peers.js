import { randomBytes, randomUUID } from "node:crypto";
import { acceptDevice, readDevices, updateDevices } from "./devices.js";

const issuer = "dsh-connect";
const header = "x-dsh-connect-request";

// DSH 0.4 renamed the authentication sub-service.
export function authentication(ctx) {
  return (
    ctx.get("connection:authentication") ?? ctx.get("connection.authentication")
  );
}

// A grant survives disconnects and Host restarts. A Peer lasts for exactly
// one authenticated Noise session. A loopback ticket covers just one request.
export function connectPeers(ctx, db) {
  const active = new Set();
  const tickets = new Map();
  let hub;

  // Use DSH's normal HTTP/upgrade admission, including its Host/Origin checks,
  // routing, size limits and middleware. Never acquire a browser login cookie.
  authentication(ctx).register({
    authenticate({ headers, socket, url, method, signal }) {
      const key = headers[header];
      const entry = tickets.get(key);
      if (!entry) return;
      tickets.delete(key);
      const host = "127.0.0.1:" + ctx.webServer.port;
      if (
        signal?.aborted ||
        socket?.destroyed ||
        (socket?.remoteAddress !== "127.0.0.1" &&
          socket?.remoteAddress !== "::ffff:127.0.0.1") ||
        headers.host !== host ||
        headers.origin !== "http://" + host ||
        method !== entry.method ||
        typeof url !== "string" ||
        entry.peer.signal.aborted
      )
        return;
      const target = URL.parse(url);
      if (!target || target.pathname + target.search !== entry.path) return;
      return entry.peer;
    },
  });

  // The directory is optional. Its history is bounded and can be reloaded
  // independently, so the grant store remains the authority for offline keys.
  ctx.inject(["deviceHub"], (scope) => {
    const directory = scope.deviceHub;
    directory.registerLogoutProvider(issuer, {
      mode: "revoke",
      ownsDevice(id) {
        if (typeof id !== "string" || !id) return false;
        const row = directory.get(id);
        if (row) return row.kind === issuer;
        return Object.values(readDevices(db).allowed).some(
          (d) => d.hubId === id,
        );
      },
      async revokeDevice(id) {
        if (typeof id !== "string" || !id) return { state: "failed" };
        // Delete the specific grant before disconnecting every tab and
        // transport. A subsequent pairing has a fresh ID, even for the same key.
        updateDevices(db, ({ allowed }) => {
          const device = Object.keys(allowed).find(
            (k) => allowed[k].hubId === id,
          );
          if (!device) return false; // Already revoked by the CLI or Desktop.
          delete allowed[device];
        });
        const closing = [];
        for (const row of active) {
          if (row.identity.id !== id) continue;
          row.refuse();
          closing.push(row.dispose());
        }
        if (!closing.length) return { state: "revoked" };
        // Match DSH Remote's default close deadline. A stuck Peer must
        // neither hold up Device Hub nor turn a partial logout into success.
        const deadline = Promise.withResolvers();
        const timer = setTimeout(deadline.resolve, 3000);
        try {
          const results = await Promise.race([
            Promise.all(closing),
            deadline.promise,
          ]);
          return { state: results?.every(Boolean) ? "revoked" : "partial" };
        } finally {
          clearTimeout(timer);
        }
      },
      onLogoutFailed() {
        ctx.logger.warn("DSH Connect could not complete device logout");
      },
    });
    scope.effect(() => {
      hub = directory;
      return () => {
        if (hub === directory) hub = undefined;
      };
    }, "dsh-connect: device directory");
    for (const row of active) directory.bind(row.peer, row.identity);
  });

  return function admit(device, message, { close, refuse }) {
    const accepted = updateDevices(db, (state) => {
      const before = state.invite?.id;
      if (!acceptDevice(state, device, message)) return false;
      const grant = state.allowed[device];
      // Assign a public directory UUID lazily, including to pre-existing
      // pairings. Keep the device key out of DSH's directory ID.
      grant.hubId ??= randomUUID();
      return { grant, consumed: before && !state.invite ? before : undefined };
    });
    if (!accepted) return;
    const { grant, consumed } = accepted;
    const identity = {
      id: grant.hubId,
      kind: issuer,
      model: [
        "DSH Connect",
        String(grant.name || "")
          .replace(/[\p{Cc}\p{Cf}]/gu, "")
          .trim()
          .slice(0, 32),
        device.slice(0, 10),
      ]
        .filter(Boolean)
        .join(" · "),
      loginAt: Date.now(),
      secure: false, // DSH records TLS on its listener. Noise terminates here.
    };
    const peer = ctx.connection.createPeer({ principal: { kind: "owner" } });
    const row = { identity, peer, refuse, dispose };
    active.add(row);
    let released;
    function dispose() {
      if (!active.delete(row)) return released;
      peer.signal.removeEventListener("abort", close);
      for (const [key, ticket] of tickets) {
        if (ticket.peer === peer) tickets.delete(key);
      }
      // Transport close is synchronous and may have no caller to await us.
      released = peer.dispose().then(
        () => true,
        () => {
          ctx.logger.warn("DSH Connect could not release a peer");
          return false;
        },
      );
      return released;
    }
    try {
      hub?.notifyDeviceCredentialsChanged(issuer, identity.id);
      hub?.bind(peer, identity);
      peer.signal.throwIfAborted();
      // Provider reload and shutdown are disconnects, not revocations.
      peer.signal.addEventListener("abort", close, { once: true });
    } catch (error) {
      dispose();
      throw error;
    }
    return {
      id: identity.id,
      consumed,
      dispose,
      request(method, path, open) {
        peer.signal.throwIfAborted();
        if (!active.has(row) || path.startsWith("/__connect"))
          throw Error("Unavailable DSH route");
        const key = randomBytes(32).toString("base64url");
        tickets.set(key, { peer, method, path });
        const clear = () => tickets.delete(key);
        try {
          const request = open({ [header]: key });
          request.once("close", clear);
          return request;
        } catch (error) {
          clear();
          throw error;
        }
      },
    };
  };
}
