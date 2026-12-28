import { createHash } from "node:crypto";
import { delta, follow, pageFrame } from "./history.js";
const digest = (data) => createHash("sha256").update(data).digest("hex");
import { text } from "./scripts/cli.js";
import { updateDevices, acceptDevice } from "./devices.js";
// Cordis Host plugin. Only the Host can read the native DSH login URL and cookie.
import { installAdmin } from "./admin.js";
import { bundleHost, newHost, writeNewHost } from "./host-config.js";
import { HttpsProxyAgent } from "https-proxy-agent";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { gzipSync } from "node:zlib";
import { WebSocket, WebSocketServer } from "ws";
import { bytes, hex, noise, channel } from "./channel.js";
export const name = "dsh-connect";
export const inject = ["webServer", "connection", "clientModules"];
const base = path.dirname(fileURLToPath(import.meta.url));
function local(origin, url, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url, origin);
    if (
      u.origin !== origin ||
      u.username ||
      u.password ||
      u.pathname.startsWith("/__connect")
    )
      return reject(Error("invalid destination"));
    const r = http.request(
      u,
      { ...options, headers: options.headers, timeout: 90000 },
      (res) => {
        const parts = [];
        let size = 0;
        res.on("data", (b) => {
          if ((size += b.length) > 32 * 1024 * 1024)
            res.destroy(Error("file too large"));
          else parts.push(b);
        });
        res
          .on("error", reject)
          .on("end", () => resolve({ res, data: Buffer.concat(parts) }));
      },
    );
    r.on("timeout", () => r.destroy(Error("timeout"))).on("error", reject);
    r.end(options.body);
  });
}
// A DSH revision is a filesystem fingerprint, not a content digest. Ask
// DSH for the exact immutable bytes served by its module route. Reuse this
// work for all devices while the registry graph stays unchanged.
export function manifestReader(registry) {
  const snapshots = new WeakMap();
  return async function read() {
    const graph = registry.graph();
    // DSH preserves batches when only the synced configuration changes.
    const generation = graph.batches ?? graph;
    let task = snapshots.get(generation);
    if (!task) {
      task = Promise.all(
        graph.entries
          .filter((row) => !row.isolation?.script)
          .map(async (row) => {
            if (!row.url.startsWith("plugins/??"))
              throw Error("Invalid DSH module URL");
            const response = await registry.fetchBundle(
              new Request(new URL(row.url, "http://localhost/")),
            );
            if (!response.ok) throw Error("DSH module unavailable");
            const digest = createHash("sha256")
              .update(new Uint8Array(await response.arrayBuffer()))
              .digest("base64");
            return [row.url, "sha256-" + digest];
          }),
      ).then((rows) => Object.fromEntries(rows));
      snapshots.set(generation, task);
    }
    try {
      return { graph, integrity: await task };
    } catch (error) {
      if (snapshots.get(generation) === task) snapshots.delete(generation);
      throw error;
    }
  };
}
// A graph revision includes user preferences. Only changes to the release or
// the code roster require fresh imports. Configuration can sync in place.
const codePlan = (graph) =>
  JSON.stringify([
    graph.release,
    graph.entries.map(({ config, ...module }) => module),
  ]);
export function manifestUpdate(previous, current) {
  if (previous === current || previous.rev === current.rev) return;
  if (codePlan(previous) !== codePlan(current)) return { t: "manifestChanged" };
  return {
    t: "settings",
    rev: current.rev,
    values: Object.fromEntries(
      current.entries
        .filter((row) => row.config !== undefined)
        .map((row) => [row.id, row.config]),
    ),
  };
}
export function apply(ctx) {
  const dir = process.env.CONNECT_DIR || base + "/.private";
  const db = path.join(dir, "devices.json");
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, "host.json")));
  installAdmin(ctx, { cfg, db, online: startHost(ctx, cfg, db) });
}

// The scoped npm bundle can be enabled before the host exists. Keep its
// settings route alive without starting a transport or creating an identity.
export function applyBundle(ctx) {
  const profile = ctx.get("profileContext");
  const host = bundleHost(profile);
  if (host.cfg) host.online = startHost(ctx, host.cfg, host.db);
  if (host.setup === "newHost") {
    const lifetime = new AbortController();
    ctx.effect(() => () => lifetime.abort(), "dsh-connect: stop setup");
    let busy = false;
    host.create = async (input, request) => {
      if (busy) return "setupBusy";
      if (host.cfg) return;
      let cfg;
      try {
        cfg = newHost(input);
      } catch (error) {
        if (["invalidName", "invalidToken"].includes(error.message))
          return error.message;
        return "invalidAddress";
      }
      const signal = AbortSignal.any([request, lifetime.signal]);
      busy = true;
      let socket;
      try {
        if (signal.aborted) return "setupCancelled";
        try {
          // Register the new room once. Hand the live socket to the normal
          // host only after successful admission and exclusive persistence.
          socket = openRelay(cfg, cfg.relay || cfg.url);
          const error = await waitForRelay(socket, signal);
          if (error) return error;
          if (signal.aborted || socket.readyState !== WebSocket.OPEN)
            return "setupCancelled";
        } catch {
          return "relayUnavailable";
        }
        const current = bundleHost(profile);
        if (current.setup !== "newHost" || current.dir !== host.dir)
          return "setupChanged";
        try {
          writeNewHost(host.dir, cfg);
        } catch {
          return "setupWrite";
        }
        host.online = startHost(ctx, cfg, host.db, socket);
        host.cfg = cfg;
        delete host.setup;
        socket = undefined;
      } finally {
        socket?.terminate();
        busy = false;
      }
    };
  }
  installAdmin(ctx, host);
}

function waitForRelay(socket, signal) {
  return new Promise((resolve) => {
    const stop = () => resolve("setupCancelled");
    const failed = () => resolve("relayUnavailable");
    const opened = () => {
      signal.removeEventListener("abort", stop);
      socket.off("close", failed);
      socket.off("error", failed);
      socket.off("unexpected-response", rejected);
      resolve();
    };
    const rejected = (_, response) => {
      resolve(
        [401, 403].includes(response.statusCode)
          ? "registrationDenied"
          : "relayUnavailable",
      );
      response.destroy();
    };
    socket.once("open", opened);
    socket.once("error", failed);
    socket.once("close", failed);
    socket.once("unexpected-response", rejected);
    signal.addEventListener("abort", stop, { once: true });
    socket.once("close", () => signal.removeEventListener("abort", stop));
  });
}

function openRelay(
  cfg,
  endpoint = process.env.HOST_RELAY || cfg.relay || cfg.url,
) {
  const u = new URL("/v1/host/" + cfg.room, endpoint);
  u.protocol =
    u.protocol === "https:" || u.protocol === "wss:" ? "wss:" : "ws:";
  if (u.protocol === "ws:" && !["localhost", "127.0.0.1"].includes(u.hostname))
    throw Error(text("Relay requires TLS", "远程中继需要 TLS 加密。"));
  const agent =
    process.env.CONNECT_PROXY && u.protocol === "wss:"
      ? new HttpsProxyAgent(process.env.CONNECT_PROXY)
      : undefined;
  return new WebSocket(u, {
    agent,
    headers: { authorization: "Bearer " + cfg.token },
    perMessageDeflate: false,
    maxPayload: 51000,
    handshakeTimeout: 12000,
  });
}

function startHost(ctx, cfg, db, initial) {
  const manifest = manifestReader(ctx.clientModules);
  const read = () => JSON.parse(fs.readFileSync(db));
  const key = {
    publicKey: bytes(cfg.publicKey),
    secretKey: bytes(cfg.secretKey),
  };
  let running = true,
    relay,
    retry,
    alive = true;
  const sessions = new Map();
  function start(id, write, end, isDirect = false) {
    const n = noise(key, cfg.room);
    const sockets = new Map(),
      abort = new AbortController();
    let device,
      secure,
      auth = false,
      cookie,
      origin,
      pc,
      dc,
      active = false,
      dead = false,
      watching,
      previousGraph,
      historyEnabled = false,
      authorizing = false;
    const close = () => {
      if (dead) return;
      dead = true;
      clearTimeout(timeout);
      abort.abort();
      sessions.delete(id);
      for (const ws of sockets.values()) ws.terminate();
      pc?.close().catch(() => {});
      end();
    };
    const timeout = setTimeout(close, 18000);
    function send(m) {
      if (dead) return;
      try {
        secure.send(m);
      } catch {
        close();
      }
    }
    async function rpc(m) {
      const { i, t } = m;
      if (t === "manifest") {
        const snapshot = await manifest();
        const tag = digest(JSON.stringify(snapshot));
        send(
          previousGraph === tag
            ? { t: "manifest", unchanged: tag }
            : { t: "manifest", tag, ...snapshot },
        );
        watching = snapshot.graph;
        session.changed();
        return;
      }
      if (t === "rtc") {
        if (!cfg.rtc || pc || isDirect || active) return;
        try {
          const { RTCPeerConnection } = await import("werift");
          if (dead) return;
          pc = new RTCPeerConnection({
            iceServers: cfg.stun ? [{ urls: cfg.stun }] : [],
            iceUseDefaultStunServer: false,
            iceStunGatherTimeout: 1200,
          });
          dc = pc.createDataChannel("dsh", { ordered: true });
          dc.onMessage.subscribe((d) => receive(d, true));
          dc.stateChanged.subscribe((s) => {
            if (active && s === "closed") close();
          });
          await pc.setLocalDescription(await pc.createOffer());
          send({ t: "offer", sdp: pc.localDescription.sdp });
        } catch {
          send({ t: "fallback" });
        }
        return;
      }
      if (t === "answer") {
        await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
        return;
      }
      if (t === "switch") {
        if (!dc || active) throw Error();
        for (
          let wait = 0;
          !dead && dc.readyState === "connecting" && wait < 20;
          wait++
        )
          await new Promise((done) => setTimeout(done, 50));
        if (dead || dc.readyState !== "open") throw Error();
        active = true;
        send({ t: "direct" });
        return;
      }
      if (t === "ping") {
        send({ t: "pong" });
        return;
      }
      if (t === "socket") {
        if (m.path !== "/api/remote.mux" || sockets.size >= 8 || sockets.has(i))
          throw Error("unknown socket");
        const s = new WebSocket(origin.replace("http:", "ws:") + m.path, {
          origin,
          headers: { cookie },
          maxPayload: 32 * 1024 * 1024,
        });
        sockets.set(i, s);
        s.offers = new Map();
        s.on("open", () => send({ t: "open", i })).on("message", (b) => {
          const data = b.toString();
          if (s.offers.size) {
            const frame = pageFrame(data);
            const hint = s.offers.get(frame?.streamId);
            if (hint) {
              s.offers.delete(frame.streamId);
              const update = delta(frame, hint, digest);
              if (update) {
                send({ t: "data", i, ...update });
                return;
              }
            }
          }
          send({ t: "data", i, data });
        });
        s.on("error", () => s.terminate()).on("close", () => {
          sockets.delete(i);
          send({ t: "closed", i });
        });
        return;
      }
      if (t === "data") {
        const socket = sockets.get(i);
        if (historyEnabled && m.have && socket && socket.offers.size < 16) {
          const target = follow(m.data);
          if (target && JSON.stringify(m.have).length < 2048)
            socket.offers.set(target.stream, m.have);
        }
        socket?.send(m.data);
        return;
      }
      if (t === "closed") {
        sockets.get(i)?.close();
        return;
      }
      if (
        t !== "http" ||
        !/^\/(?!\/)/.test(m.path) ||
        !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(m.method)
      )
        throw Error();
      const headers = { cookie, origin, "accept-encoding": "identity" };
      for (const k of [
        "accept",
        "content-type",
        "range",
        "accept-language",
        "user-agent",
      ])
        if (m.headers[k]) headers[k] = m.headers[k];
      const { res, data } = await local(origin, m.path, {
        method: m.method,
        headers,
        signal: abort.signal,
        body: m.body ? Buffer.from(m.body, "base64") : undefined,
      });
      const out = { "cache-control": "no-store" };
      for (const k of [
        "content-type",
        "content-disposition",
        "content-range",
        "accept-ranges",
        "content-language",
      ])
        if (res.headers[k]) out[k] = res.headers[k];
      const zip =
        data.length > 2048 &&
        /javascript|text|json|svg|wasm/.test(out["content-type"]);
      send({
        t: "response",
        i,
        status: res.statusCode,
        headers: out,
        zip,
        body: (zip ? gzipSync(data, { level: 3 }) : data).toString("base64"),
      });
    }
    async function authorize(m) {
      if (m.t !== "auth") throw Error();
      if (!acceptDevice(read(), device, m)) {
        send({ t: "refused" });
        throw Error();
      }
      const web = ctx.webServer;
      origin = "http://127.0.0.1:" + web.port;
      const entries = [];
      ctx.emit(web, "webserver/entry-url", origin + "/", entries);
      const url = entries.find((e) => e.label === "dsh web")?.url;
      if (!url) throw Error("DSH login provider unavailable");
      const { res } = await local(origin, url);
      cookie = res.headers["set-cookie"]
        ?.map((c) => c.split(";")[0])
        .join("; ");
      if (!cookie || dead) throw Error("DSH admission failed");
      if (!updateDevices(db, (state) => acceptDevice(state, device, m))) {
        send({ t: "refused" });
        throw Error();
      }
      auth = true;
      historyEnabled = m.history === 1;
      if (typeof m.previous === "string" && /^[a-f0-9]{64}$/.test(m.previous))
        previousGraph = m.previous;
      const push = m.bootstrap === 1 || (m.bootstrap === 2 && !cfg.rtc);
      clearTimeout(timeout);
      send({
        t: "ready",
        manifest: 1,
        ...(historyEnabled ? { history: 1 } : {}),
        ...(push ? { bootstrap: 1 } : {}),
        name: cfg.name,
        rtc: cfg.rtc && !isDirect,
        stun: cfg.stun,
      });
      if (push) await rpc({ t: "manifest" });
    }
    function receive(frame, rtc = false) {
      if (dead) return;
      try {
        if (!secure) {
          if (frame.length !== 192) throw Error();
          n.recv(bytes(frame));
          device = hex(n.rs);
          write(hex(n.send()));
          secure = channel(n, (x) => {
            if (active) {
              if (dc.bufferedAmount > 48000000) throw Error();
              dc.send(x);
            } else write(x);
          });
          return;
        }
        if (active !== rtc) throw Error("unexpected carrier");
        if (!auth && frame.length > 4096) throw Error();
        const m = secure.receive(frame);
        if (!m && !auth) throw Error();
        if (!m) return;
        if (!auth) {
          if (authorizing) throw Error();
          authorizing = true;
          authorize(m).catch(() => close());
          return;
        }
        rpc(m).catch(() => {
          if (m.t === "http")
            send({ t: "response", i: m.i, status: 502, headers: {}, body: "" });
          else close();
        });
      } catch {
        close();
      }
    }
    const session = {
      close,
      receive,
      changed: () => {
        if (!auth || !watching) return;
        const next = ctx.clientModules.graph();
        const update = manifestUpdate(watching, next);
        watching = update?.t === "manifestChanged" ? undefined : next;
        if (update) send(update);
      },
      check: (s) => {
        if (auth && !s.allowed[device]) {
          send({ t: "refused" });
          close();
        }
      },
    };
    sessions.set(id, session);
    return session;
  }
  ctx.effect(
    () =>
      ctx.clientModules.onGraphChanged(() => {
        for (const session of sessions.values()) session.changed();
      }),
    "dsh-connect: notify about host plugin changes",
  );
  let delay = 1000;
  function dial() {
    const s = (relay = initial || openRelay(cfg));
    initial = undefined;
    alive = true;
    s.on("open", () => {
      delay = 1000;
      console.log(text("DSH Connect · online", "DSH Connect · 已上线"));
    }).on("pong", () => {
      alive = true;
    });
    s.on("error", (e) =>
      console.warn(
        "Connect",
        e.code || text("relay unavailable", "中继不可用"),
      ),
    );
    s.on("message", (b) => {
      if (!running || relay !== s) return;
      const id = b.toString("utf8", 0, 36),
        frame = b.toString("utf8", 36);
      if (!/^[a-f0-9-]{36}$/.test(id)) return;
      if (!frame) return sessions.get(id)?.close();
      const write = (x) => {
        if (s.bufferedAmount > 48000000 || s.readyState !== 1) throw Error();
        s.send(id + x);
      };
      if (!sessions.has(id) && sessions.size >= 24) return;
      const sess =
        sessions.get(id) ||
        start(id, write, () => {
          if (s.readyState === 1) s.send(id);
        });
      sess.receive(frame);
    });
    s.on("close", () => {
      for (const [id, p] of sessions) if (!id.startsWith("local")) p.close();
      if (running) {
        retry = setTimeout(dial, delay + Math.random() * 500);
        delay = Math.min(30000, delay * 2);
      }
    });
  }
  let direct;
  if (process.env.DIRECT_PORT) {
    direct = new WebSocketServer({
      host: "127.0.0.1",
      port: +process.env.DIRECT_PORT,
      maxPayload: 50000,
    });
    direct.on("connection", (s) => {
      if (sessions.size >= 24) return s.terminate();
      const peer = start(
        "local" + crypto.randomUUID(),
        (x) => s.send(x),
        () => s.close(),
        true,
      );
      s.on("message", (b) => peer.receive(b.toString()))
        .on("error", peer.close)
        .on("close", peer.close);
    });
  }
  if (process.env.DIRECT_ONLY !== "1") dial();
  const timer = setInterval(() => {
    let state;
    try {
      state = read();
    } catch {
      state = { allowed: {} };
    }
    for (const p of sessions.values()) p.check(state);
  }, 1000);
  const heart = setInterval(() => {
    if (relay?.readyState === 1) {
      if (!alive) relay.terminate();
      else {
        alive = false;
        relay.ping();
      }
    }
  }, 25000);
  ctx.effect(
    () => () => {
      running = false;
      clearTimeout(retry);
      clearInterval(timer);
      clearInterval(heart);
      relay?.terminate();
      direct?.close();
      for (const p of sessions.values()) p.close();
    },
    "dsh-connect",
  );
  return () => relay?.readyState === WebSocket.OPEN;
}
