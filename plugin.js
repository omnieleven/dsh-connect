import { createHash, randomBytes } from "node:crypto";
import { delta, follow, pageFrame } from "./history.js";
const digest = (data) => createHash("sha256").update(data).digest("hex");
import { relayAddress, lanEndpoint } from "./ui/config.js";
import { interfaces, availableLan, openLan } from "./lan.js";
import { text } from "./scripts/cli.js";
import { updateDevices, readDevices } from "./devices.js";
import { connectPeers } from "./peers.js";
import { installAdmin, pendingInvite } from "./admin.js";
import {
  bundleHost,
  currentHost,
  connectionChange,
  localHost,
  stageHost,
  writeNewHost,
} from "./host-config.js";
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
function local(origin, url, options, access) {
  return new Promise((resolve, reject) => {
    const u = new URL(url, origin);
    if (
      u.origin !== origin ||
      u.username ||
      u.password ||
      u.pathname.startsWith("/__connect")
    )
      return reject(Error("invalid destination"));
    const r = access.request(options.method, u.pathname + u.search, (ticket) =>
      http.request(
        u,
        {
          ...options,
          headers: { ...options.headers, ...ticket },
          timeout: 90000,
        },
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
      ),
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
  const dir = path.resolve(process.env.CONNECT_DIR || base + "/.private");
  const db = path.join(dir, "devices.json");
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, "host.json")));
  installHost(ctx, ctx.get("profileContext"), { cfg, db, standaloneDir: dir });
}

// The scoped npm bundle can be enabled before the host exists. Keep its
// settings route alive without starting a transport or creating an identity.
export function applyBundle(ctx) {
  const profile = ctx.get("profileContext");
  installHost(ctx, profile, bundleHost(profile));
}

function installHost(ctx, profile, host) {
  const lifetime = new AbortController();
  ctx.effect(() => () => lifetime.abort(), "dsh-connect: stop settings");
  let runtime,
    revision = crypto.randomUUID();
  function start(cfg, registration, lan) {
    runtime = startHost(ctx, cfg, host.db, registration, lan);
    host.lan = runtime.lan;
    host.cfg = cfg;
    host.online = runtime.online;
    delete host.setup;
  }
  if (host.cfg) start(host.cfg);

  const managed = () =>
    !!process.env.HOST_RELAY || process.env.DIRECT_ONLY === "1";
  const desktop = profile?.name === "desktop" && !host.standaloneDir;
  if (
    (desktop || profile?.name === "web") &&
    (host.cfg || host.setup === "newHost")
  ) {
    // The renderer receives only public endpoints and an opaque concurrency
    // guard. In particular, nothing here is derived from the stored key.
    if (desktop)
      host.pairing = () => ({
        enabled: !!host.cfg?.lan,
        active: runtime?.lan(),
        lastPaired: runtime?.lastPaired(),
        interfaces: managed()
          ? []
          : interfaces().map(({ address, name }) => ({ name, address })),
        managed: managed(),
        revision,
      });
    host.settings = () => ({
      lan: runtime?.lan() ? true : undefined,
      revision,
      relay: relayAddress(host.cfg),
      managed: managed(),
    });
    // LAN consent belongs to the owner, never to an invitation recipient.
    // No address supplied by a client is used as a bind target. Look it up
    // among local interfaces and recheck before persisting the selected one.
    async function configureLan(input, signal) {
      const { lanAddress: address, confirmLan, name } = input;
      if (
        Object.keys(input).some(
          (k) =>
            ![
              "lanAddress",
              "confirmLan",
              "name",
              "revision",
              "expectedInvite",
            ].includes(k),
        ) ||
        address !== confirmLan ||
        (address === null && !host.cfg?.lan)
      )
        return "invalidSetup";
      const existing = host.cfg;
      if (existing && name !== undefined) return "invalidSetup";
      let binding, staged;
      try {
        const next = existing ? { ...existing } : localHost(name);
        if (address === null) delete next.lan;
        else {
          const selected = interfaces().find((i) => i.address === address);
          if (!selected || runtime?.lan()) return "lanUnavailable";
          const port =
            existing?.lan?.address === address ? existing.lan.port : undefined;
          binding = await openLan({ ...selected, port }, signal);
          if (!binding.live() || !availableLan(binding.bound))
            return "lanUnavailable";
          next.lan = binding.bound;
        }
        if (signal.aborted) return "setupCancelled";
        if (existing) {
          if (!currentHost(profile, host)) return "setupChanged";
          staged = stageHost(host.db, next);
          // A newly issued invite must not be cancelled by an old dialog.
          const changed = updateDevices(host.db, (state) => {
            const pending = pendingInvite(state);
            if (pending && pending.id !== input.expectedInvite) return false;
            delete state.invite;
            return true;
          });
          if (!changed) return "pendingAddress";
          staged.commit();
          staged = undefined;
          runtime.changeLan(next, binding);
          host.cfg = next;
        } else {
          const current = bundleHost(profile);
          if (current.setup !== "newHost" || current.dir !== host.dir)
            return "setupChanged";
          writeNewHost(host.dir, next);
          start(next, undefined, binding);
        }
        binding = undefined;
        revision = crypto.randomUUID();
      } catch (error) {
        if (signal.aborted) return "setupCancelled";
        return ["lanUnavailable", "invalidName"].includes(error.message)
          ? error.message
          : "setupWrite";
      } finally {
        staged?.discard();
        binding?.stop();
      }
    }
    host.configure = async (input, request) => {
      // Environment-managed routing must not leave a previously enabled
      // LAN port open without a way for its owner to close it.
      if (managed() && !(host.cfg?.lan && input.lanAddress === null))
        return "managedRelay";
      if (host.cfg && input.revision !== revision) return "staleSettings";
      const signal = AbortSignal.any([request, lifetime.signal]);
      if (signal.aborted) return "setupCancelled";
      if (
        Object.hasOwn(input, "lanAddress") ||
        Object.hasOwn(input, "confirmLan") ||
        Object.hasOwn(input, "expectedInvite")
      )
        return desktop ? configureLan(input, signal) : "invalidSetup";
      let change;
      try {
        change = connectionChange(host.cfg, input);
      } catch (error) {
        return [
          "invalidName",
          "invalidToken",
          "newKeyRequired",
          "confirmTarget",
        ].includes(error.message)
          ? error.message
          : "invalidAddress";
      }
      const { cfg, plan } = change;
      if (!host.cfg) {
        // The initial connection *is* the new room. Adopt it once.
        const registration = await register(cfg, signal);
        const { socket, error } = registration;
        if (error) return error;
        try {
          if (signal.aborted || socket.readyState !== WebSocket.OPEN)
            return "setupCancelled";
          const current = bundleHost(profile);
          if (current.setup !== "newHost" || current.dir !== host.dir)
            return "setupChanged";
          writeNewHost(host.dir, cfg);
          start(cfg, registration);
          return;
        } catch {
          return "setupWrite";
        } finally {
          if (!runtime) socket.terminate();
        }
      }

      // A second registration of the real room would evict every client.
      // Even a replacement key at the current address uses a disposable room.
      const verify = !!input.token;
      const check = () => {
        if (signal.aborted) return "setupCancelled";
        if (managed() || !currentHost(profile, host)) return "setupChanged";
        if (plan.relayChanged && runtime.inUse()) return "relayInUse";
        if (
          (plan.webChanged || plan.relayChanged) &&
          pendingInvite(readDevices(host.db))
        )
          return "pendingAddress";
      };
      let staged;
      try {
        let error = check();
        if (error) return error;
        if (verify) {
          const probe = await register(
            { ...cfg, room: randomBytes(16).toString("hex") },
            signal,
          );
          if (probe.error) return probe.error;
          probe.socket.terminate();
          error = check();
          if (error) return error;
        }
        staged = stageHost(host.db, cfg);
        const commit = () => {
          const error = check();
          if (error) return error;
          staged.commit();
          staged = undefined;
          host.cfg = cfg;
          revision = crypto.randomUUID();
        };
        return await runtime.reconfigure(
          cfg,
          plan.relayChanged,
          verify,
          signal,
          commit,
        );
      } catch {
        return "setupWrite";
      } finally {
        staged?.discard();
      }
    };
  }
  installAdmin(ctx, host);
}

// Require a live peer, not just a 101 immediately followed by a close. Relay
// hosts already use WebSocket ping/pong for their normal heartbeat.
async function register(cfg, signal) {
  if (signal.aborted) return { error: "setupCancelled" };
  let socket;
  try {
    socket = openRelay(cfg, relayAddress(cfg));
    // A reconnecting phone may send its first frame between the WebSocket
    // upgrade and the heartbeat. Buffer at most 24 opening frames,
    // then replay through the normal handler only after a successful commit.
    const frames = [];
    const hold = (frame) => {
      if (frames.length >= 24 || frame.length > 36 + 192)
        return socket.terminate();
      frames.push(frame);
    };
    const error = await new Promise((resolve) => {
      const stop = () => done("setupCancelled");
      const failed = () => done("relayUnavailable");
      const ready = () => done();
      const denied = (_, res) => {
        done(
          [401, 403].includes(res.statusCode)
            ? "registrationDenied"
            : "relayUnavailable",
        );
        res.destroy();
      };
      const timeout = setTimeout(failed, 12000);
      function done(reason) {
        clearTimeout(timeout);
        signal.removeEventListener("abort", stop);
        socket
          .off("close", failed)
          .off("error", failed)
          .off("pong", ready)
          .off("unexpected-response", denied);
        resolve(reason);
      }
      // terminate() on a pending upgrade fires an asynchronous error.
      socket.on("error", () => {});
      socket.once("unexpected-response", denied);
      socket.once("error", failed).once("close", failed);
      socket.on("message", hold);
      socket.once("open", () => socket.ping());
      socket.once("pong", ready);
      signal.addEventListener("abort", stop, { once: true });
    });
    if (!error && !signal.aborted && socket.readyState === WebSocket.OPEN)
      return { socket, frames, hold };
    await retire(socket);
    return {
      error: signal.aborted ? "setupCancelled" : error || "relayUnavailable",
    };
  } catch {
    socket?.terminate();
    return { error: "relayUnavailable" };
  }
}

async function retire(socket) {
  if (!socket || socket.readyState === WebSocket.CLOSED) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => socket.terminate(), 1500);
    socket.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.close();
  });
}

function openRelay(
  cfg,
  endpoint = process.env.HOST_RELAY || relayAddress(cfg),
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
    followRedirects: false,
    headers: { authorization: "Bearer " + cfg.token },
    perMessageDeflate: false,
    maxPayload: 51000,
    handshakeTimeout: 12000,
  });
}

function startHost(ctx, cfg, db, initial, initialLan) {
  const manifest = manifestReader(ctx.clientModules);
  const admit = connectPeers(ctx, db);
  const read = () => JSON.parse(fs.readFileSync(db));
  const key = {
    publicKey: bytes(cfg.publicKey),
    secretKey: bytes(cfg.secretKey),
  };
  let running = true,
    lastPaired,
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
      access,
      origin,
      pc,
      dc,
      active = false,
      dead = false,
      watching,
      previousGraph,
      historyEnabled = false,
      checked = false,
      authorizing = false,
      draining;
    function finish() {
      if (sessions.get(id) !== session) return;
      sessions.delete(id);
      clearTimeout(draining);
      pc?.close().catch(() => {});
      end();
    }
    const close = (flush = false) => {
      if (dead) return;
      dead = true;
      clearTimeout(timeout);
      abort.abort();
      access?.dispose();
      for (const ws of sockets.values()) ws.terminate();
      // Access ends immediately. On RTC, closing the peer connection now
      // discards the final authenticated refusal. Drain the ordered channel
      // before closing its signalling socket, even with the picker open.
      if (flush === true && active && dc?.readyState === "open") {
        draining = setTimeout(finish, 1500);
        try {
          dc.close();
          return;
        } catch {}
      }
      finish();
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
    function refuse() {
      send({ t: "refused" });
      close(true);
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
            if (active && s === "closed") {
              if (draining) finish();
              else close();
            }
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
        const s = access.request(
          "GET",
          m.path,
          (headers) =>
            new WebSocket(origin.replace("http:", "ws:") + m.path, {
              origin,
              headers,
              handshakeTimeout: 15000,
              maxPayload: 32 * 1024 * 1024,
            }),
        );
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
      const headers = { origin, "accept-encoding": "identity" };
      for (const k of [
        "accept",
        "content-type",
        "range",
        "accept-language",
        "user-agent",
      ])
        if (m.headers[k]) headers[k] = m.headers[k];
      const { res, data } = await local(
        origin,
        m.path,
        {
          method: m.method,
          headers,
          signal: abort.signal,
          body: m.body ? Buffer.from(m.body, "base64") : undefined,
        },
        access,
      );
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
      origin = "http://127.0.0.1:" + ctx.webServer.port;
      access = admit(device, m, { close, refuse });
      if (!access) return refuse();
      if (access.consumed) lastPaired = access.consumed;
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
          // Only the authenticated key owner can ask about their own
          // authorization. Check at most once and do not consume a code.
          if (!checked && m.t === "checkDevice") {
            checked = true;
            send({
              t: "deviceStatus",
              known: Object.hasOwn(read().allowed, device),
            });
            return;
          }
          if (checked !== (m.renew === 1)) throw Error();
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
      usingRelay: () => !dead && !isDirect && (auth || authorizing),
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
        if (auth && s.allowed[device]?.hubId !== access.id) refuse();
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
  function dial(registration) {
    if (!running || !relayAddress(cfg) || process.env.DIRECT_ONLY === "1")
      return;
    const s = (relay = registration?.socket || openRelay(cfg));
    alive = true;
    s.on("open", () => {
      if (s !== relay) return;
      delay = 1000;
      console.log(text("DSH Connect · online", "DSH Connect · 已上线"));
    }).on("pong", () => {
      if (s === relay) alive = true;
    });
    s.on("error", (e) =>
      console.warn(
        "Connect",
        e.code || text("relay unavailable", "中继不可用"),
      ),
    );
    function receive(b) {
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
    }
    if (registration) s.off("message", registration.hold);
    s.on("message", receive);
    if (registration) {
      for (const frame of registration.frames) receive(frame);
      registration.frames.length = 0;
    }
    s.on("close", () => {
      if (s !== relay) return;
      for (const [id, p] of sessions) if (!id.startsWith("local")) p.close();
      if (running) {
        retry = setTimeout(dial, delay + Math.random() * 500);
        delay = Math.min(30000, delay * 2);
      }
    });
  }
  function acceptDirect(s) {
    if (!running || sessions.size >= 24) return s.terminate();
    const peer = start(
      "local" + crypto.randomUUID(),
      (x) => {
        if (s.bufferedAmount > 48000000 || s.readyState !== WebSocket.OPEN)
          throw Error();
        s.send(x);
      },
      () => s.close(),
      true,
    );
    s.on("message", (b, binary) =>
      binary ? peer.close() : peer.receive(b.toString()),
    )
      .on("error", peer.close)
      .on("close", peer.close);
  }
  let direct, lanServer;
  let lanLifetime = new AbortController();
  function changeLan(next, binding) {
    lanLifetime.abort();
    lanLifetime = new AbortController();
    lanServer?.stop();
    cfg = next;
    lanServer = binding;
    binding?.install(acceptDirect);
  }
  const lan = () =>
    lanServer?.live() ? lanEndpoint(lanServer.bound) : undefined;
  if (initialLan) changeLan(cfg, initialLan);
  else if (cfg.lan && ctx.get?.("profileContext")?.name === "desktop") {
    const signal = lanLifetime.signal;
    // Never substitute another interface or a different port on restart.
    Promise.resolve()
      .then(() => openLan(cfg.lan, signal))
      .then((listener) => {
        if (!running || signal.aborted) return listener.stop();
        lanServer = listener;
        listener.install(acceptDirect);
      })
      .catch(() => {
        /* Owner can re-enable it on a trusted interface. */
      });
  }
  if (process.env.DIRECT_PORT) {
    direct = new WebSocketServer({
      host: "127.0.0.1",
      port: +process.env.DIRECT_PORT,
      maxPayload: 50000,
    });
    direct.on("connection", acceptDirect);
    direct.on("listening", () =>
      console.log("DSH Connect · direct (loopback)"),
    );
  }
  if (process.env.DIRECT_ONLY !== "1") dial(initial);
  let networkCheck = 0;
  const timer = setInterval(() => {
    if (lanServer?.live() && ++networkCheck >= 5) {
      networkCheck = 0;
      try {
        if (!availableLan(lanServer.bound)) lanServer.stop();
      } catch {
        lanServer.stop();
      }
    }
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
      lanLifetime.abort();
      lanServer?.stop();
      for (const p of sessions.values()) p.close();
    },
    "dsh-connect",
  );
  const online = () => relay?.readyState === WebSocket.OPEN;
  const inUse = () =>
    [...sessions.values()].some((session) => session.usingRelay());
  async function detach() {
    clearTimeout(retry);
    const previous = relay;
    relay = undefined;
    if (!previous || previous.readyState === WebSocket.CLOSED) return;
    // No new frames can enter after detaching. Only unauthenticated relay
    // peers can remain here. Direct connections have their own transport.
    for (const [id, session] of sessions)
      if (!id.startsWith("local")) session.close();
    await retire(previous);
  }
  async function reconfigure(next, migrate, verified, signal, commit) {
    if (!migrate && (!verified || online())) {
      const error = commit();
      if (!error) cfg = next;
      return error;
    }
    // Keep an authenticated phone session intact, even when two different
    // origins could be aliases for one physical relay. Never overlap rooms.
    if (inUse()) return "relayInUse";
    let candidate;
    try {
      await detach();
      if (!running || signal.aborted) return "setupCancelled";
      if (!relayAddress(next)) {
        const error = commit();
        if (!error) cfg = next;
        return error;
      }
      const result = await register(next, signal);
      if (result.error) return result.error;
      candidate = result.socket;
      if (!running || signal.aborted || candidate.readyState !== WebSocket.OPEN)
        return "setupCancelled";
      const error = commit();
      if (error) return error;
      cfg = next;
      delay = 1000;
      dial(result);
      candidate = undefined;
    } finally {
      if (candidate) await retire(candidate);
      // A late admission/rename failure uses the untouched old configuration
      // and its normal bounded backoff. A disposed plugin must stay stopped.
      if (running && !relay) {
        delay = 1000;
        dial();
      }
    }
  }
  return {
    online,
    inUse,
    reconfigure,
    lan,
    changeLan,
    lastPaired: () => lastPaired,
  };
}
