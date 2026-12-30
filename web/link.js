import {
  follow,
  expand,
  historyBase,
  pageFrame,
  recordsOf,
} from "../history.js";
import { Buffer } from "buffer";
import { lanEndpoint } from "../ui/config.js";
import { noise, bytes, hex, channel, keypair } from "../channel.js";

// Avoid a round trip through the newest 50 messages when a reader is
// looking at an earlier excerpt. Ask for the same number of messages as
// DSH's own jump loader, preserving all limits, stream IDs and cursors.
// No cached record or sequence is asserted to be part of the live journal.
export function openingWindow(text, job) {
  const reading = job?.view.reading;
  if (
    !reading?.more ||
    typeof text !== "string" ||
    text.length > 8192 ||
    !text.includes("session/follow")
  )
    return text;
  const anchor = job.position()?.anchorKey;
  if (!anchor || !reading.rows?.some((row) => row.key === anchor)) return text;
  try {
    const message = JSON.parse(text);
    const request = message.payload?.args?.request;
    if (
      message.type === "open" &&
      message.endpoint === "session/follow" &&
      typeof message.streamId === "string" &&
      request?.address?.sessionId === reading.session &&
      request.maxMessages === 500 &&
      request.turnWindow?.minMessages === 50 &&
      request.turnWindow.minTurns === 2 &&
      request.beforeSeq === undefined &&
      request.throughSeq === undefined
    ) {
      request.turnWindow.minMessages = 200;
      return JSON.stringify(message);
    }
  } catch {}
  return text;
}

// Repeated automatic opens should not wait the full timeout on a known
// failing path. Still attempt it, and periodically give it the full budget.
// A manual choice or Direct only never shortens negotiation.
export function routeTimers(storage, host, mode, manual = false) {
  const key = (kind) => "dsh.host." + host + ".dsh.transport." + kind;
  const recent = (kind, now) => {
    if (mode !== "auto" || manual) return false;
    try {
      const last = Number(storage.getItem(key(kind)));
      return last > 0 && now >= last && now - last < 10 * 60 * 1000;
    } catch {
      return false;
    }
  };
  return {
    wait(kind, stun = false, now = Date.now()) {
      if (kind === "lan") return recent(kind, now) ? 450 : 900;
      return recent(kind, now)
        ? kind === "rtc" && stun
          ? 2000
          : 1100
        : kind === "rtc"
          ? 3500
          : 3000;
    },
    expired(kind, now = Date.now()) {
      if (mode === "auto" && !recent(kind, now)) {
        try {
          storage.setItem(key(kind), String(now));
        } catch {}
      }
    },
    success(kind) {
      try {
        storage.removeItem(key(kind));
      } catch {}
    },
  };
}

// A workspace can survive multiple encrypted links. Only one link owns
// its ciphers, RTC negotiation, logical sockets and in-flight HTTP requests.
// A dropped link rejects every outstanding request. Never queue user work.
export function unavailable(event) {
  const port = event.ports[0];
  if (!port) return;
  port.postMessage({
    t: "closed",
    status: 503,
    headers: { "cache-control": "no-store" },
    body: new ArrayBuffer(0),
  });
  port.close();
}
export function mark(stage) {
  // Bound diagnostics on long-lived desktop and home-screen windows.
  const key = "dsh-connect:" + stage;
  if (performance.getEntriesByName?.(key, "mark").length >= 48)
    performance.clearMarks?.(key);
  performance.mark?.(key);
}
// Route choice is local to a dial. Start at most one authenticated
// connection, never race a one-use code or replay it after an auth failure.
export function dialPlan(info, mode, allowLan = false) {
  const paths = [];
  if (mode !== "relay") {
    if (allowLan && info.lan) {
      const { address, port } = lanEndpoint(info.lan);
      paths.push({
        type: "lan",
        url: "ws://" + address + ":" + port + "/v1/direct",
      });
    }
    if (info.direct) paths.push({ type: "direct", url: info.direct });
  }
  // A direct-only preference permits RTC signaling. A relay-free
  // invitation has no signaling route, even when Web and relay coexisted.
  if (info.relay) paths.push({ type: "relay", url: info.relay });
  return paths;
}
export function createLink(self, info, mode, events) {
  const prior = info.prior || info;
  let pair = prior.secret
    ? { publicKey: bytes(prior.device), secretKey: bytes(prior.secret) }
    : keypair();
  let checking;
  const { sid } = self;
  const paths = dialPlan(info, mode, self.allowLan);
  let active = true,
    admitted = false,
    loading = true,
    pushed = false,
    historyEnabled = false,
    route,
    manifested = false;
  const controller = new AbortController();
  let ws,
    pc,
    dc,
    secure,
    viaRTC = false,
    started = false,
    next = 1,
    rtcTimer,
    deadline,
    tick,
    monitor,
    quiet,
    probeTimer,
    grace,
    probePending = false,
    last = Date.now();
  const ports = new Map();

  // Keep a hung load bounded, but don't throw away an authenticated link
  // while DSH is still registering the finite, verified module graph.
  function progress() {
    if (!active || !loading || !started) return;
    clearTimeout(deadline);
    deadline = setTimeout(() => close("loadTimeout"), 60000);
  }
  function close(reason) {
    if (active) events.closed(reason);
  }
  function dispose() {
    if (!active) return;
    active = false;
    clearTimeout(grace);
    clearTimeout(probeTimer);
    clearTimeout(deadline);
    clearTimeout(rtcTimer);
    clearInterval(tick);
    clearInterval(monitor);
    clearTimeout(quiet);
    controller.abort();
    for (const port of ports.values()) {
      port.cancelTimeout?.();
      unavailable({ ports: [port] });
    }
    ports.clear();
    ws?.close();
    pc?.close();
  }
  // An unusable socket may spend seconds in CLOSING before an event is
  // delivered. Check its local state before input and while the workspace is
  // visible. The check never sends a frame or dials an additional route.
  function inspect() {
    if (
      !active ||
      !admitted ||
      !self.mounted ||
      self.recovering ||
      document.hidden
    )
      return;
    if (viaRTC ? dc.readyState !== "open" : ws.readyState !== 1) {
      mark("carrier-closing");
      close(viaRTC ? "directLost" : "interrupted");
    }
  }
  function watchPipe() {
    clearInterval(monitor);
    if (active && !document.hidden) monitor = setInterval(inspect, 1000);
  }
  function probe() {
    if (!active || !admitted || !self.mounted || probeTimer) return;
    clearTimeout(quiet);
    self.suspended = false;
    last = Date.now();
    mark("probe");
    probePending = true;
    // A silent carrier is common after an OS wake or a network change.
    // Give the existing link a head start. The hard deadline still bounds
    // recovery if the host cannot accept a second connection.
    grace = setTimeout(() => {
      if (active && probeTimer) events.stalled?.();
    }, 550);
    probeTimer = setTimeout(() => close("timedOut"), 3500);
    send({ t: "ping" });
  }
  function write(frame) {
    const pipe = viaRTC ? dc : ws;
    if (
      !active ||
      (viaRTC ? pipe.readyState !== "open" : pipe.readyState !== 1) ||
      pipe.bufferedAmount > 48000000
    )
      throw Error();
    pipe.send(frame);
  }
  function send(m) {
    try {
      secure.send(m);
    } catch {
      close("interrupted");
    }
  }
  async function request(e) {
    const data = e.data;
    if (!active || !admitted || data?.sid !== sid || !e.ports[0])
      return unavailable(e);
    const i = next++,
      port = e.ports[0];
    ports.set(i, port);
    if (data.socket) {
      port.following = new Map();
      port.onmessage = ({ data }) => {
        if (!active || !ports.has(i) || !["data", "closed"].includes(data?.t))
          return;
        const target =
          historyEnabled &&
          data.t === "data" &&
          port.following.size < 16 &&
          follow(data.data);
        let have;
        if (target) {
          const offer =
            self.history?.session === target.session ? self.history : undefined;
          port.following.set(target.stream, { session: target.session, offer });
          have = offer?.hint;
        }
        const payload =
          data.t === "data"
            ? openingWindow(data.data, self.landing)
            : data.data;
        send({ t: data.t, data: payload, i, have });
      };
      send({ t: "socket", i, path: data.path });
    } else {
      if (
        data.method === "GET" &&
        data.destination === "script" &&
        self.modules &&
        !data.headers.range
      ) {
        const hit = await self.modules.lookup(data.path);
        if (!active || !ports.has(i)) return;
        if (hit) {
          port.postMessage(hit, [hit.body]);
          ports.delete(i);
          port.close();
          return;
        }
        port.modulePath = data.path;
      }
      if (data.body.byteLength > 32 * 1024 * 1024) {
        port.postMessage({
          status: 413,
          headers: {},
          body: new ArrayBuffer(0),
        });
        ports.delete(i);
        port.close();
        return;
      }
      const timer = setTimeout(() => {
        ports.delete(i);
        port.close();
      }, 95000);
      port.cancelTimeout = () => clearTimeout(timer);
      send({
        t: "http",
        i,
        path: data.path,
        method: data.method,
        headers: data.headers,
        body: Buffer.from(data.body).toString("base64"),
      });
    }
  }

  function start(label) {
    if (started || !active) return;
    started = true;
    clearTimeout(deadline);
    clearTimeout(rtcTimer);
    tick = setInterval(() => {
      if (self.suspended && !document.hidden && navigator.onLine !== false)
        return probe();
      if (Date.now() - last > 65000) return close("timedOut");
      if (probeTimer) return;
      // Reuse the ordinary heartbeat to notice a black hole even when the
      // OS never reports a network transition. Only verify an unanswered
      // heartbeat in the visible workspace. Any authenticated reply cancels it.
      if (admitted && self.mounted && !self.recovering && !document.hidden) {
        clearTimeout(quiet);
        quiet = setTimeout(() => {
          if (active && !document.hidden && navigator.onLine !== false) probe();
        }, 5000);
      }
      send({ t: "ping" });
    }, 20000);
    if (label !== "relay") self.timers.success(label);
    route = label;
    events.loading(label);
    if (!active) return;
    progress();
    if (!pushed) send({ t: "manifest" });
  }
  function fallback() {
    if (started || viaRTC || !active) return;
    pc?.close();
    if (mode === "direct") return close("noDirect");
    start("relay");
  }
  async function offer(m) {
    if (!active || started || !pc) return;
    await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    if (pc.iceGatheringState !== "complete")
      await new Promise(
        (r) =>
          (pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === "complete") r();
          }),
      );
    if (started || !active) return;
    if (!pc.localDescription.sdp.includes("a=candidate:")) return fallback();
    send({ t: "answer", sdp: pc.localDescription.sdp });
  }
  function dispatch(m, direct) {
    if (m.t === "refused") return close("refused");
    if (checking) {
      if (m.t !== "deviceStatus" || typeof m.known !== "boolean")
        throw Error("invalid device status");
      const resume = checking;
      checking = undefined;
      return resume(m.known);
    }
    if (m.t === "ready") {
      if (started || pc) throw Error("duplicate auth");
      info = {
        ...info,
        device: hex(pair.publicKey),
        secret: hex(pair.secretKey),
        name: m.name,
      };
      delete info.invite;
      delete info.canUpdate;
      delete info.prior;
      try {
        mark("authorized");
        events.authenticated(info);
      } catch {
        return close("saveKey");
      }

      if (!active) return;
      if (m.manifest !== 1) return close("upgradeHost");
      pushed = m.bootstrap === 1;
      historyEnabled = m.history === 1;
      if (direct) return start(direct);
      if (mode === "relay" || !m.rtc || !window.RTCPeerConnection)
        return fallback();
      events.tryDirect();
      try {
        pc = new RTCPeerConnection({
          iceServers: m.stun ? [{ urls: m.stun }] : [],
        });
      } catch {
        return fallback();
      }
      pc.ondatachannel = (e) => {
        if (started || !active) return;
        dc = e.channel;
        dc.onmessage = (e) => receive(e.data, true);
        dc.onclose = () => {
          if (viaRTC) close("directLost");
        };
        const switchToRTC = () => {
          if (started || !active) return;
          clearTimeout(rtcTimer);
          send({ t: "switch" });
          viaRTC = true;
        };
        if (dc.readyState === "open") switchToRTC();
        else dc.onopen = switchToRTC;
      };
      rtcTimer = setTimeout(
        () => {
          if (!active || started || viaRTC) return;
          self.timers.expired("rtc");
          fallback();
        },
        self.timers.wait("rtc", !!m.stun),
      );
      send({ t: "rtc" });
    }
    if (m.t === "offer") offer(m).catch(fallback);
    if (m.t === "direct" && viaRTC) start("rtc");
    if (m.t === "fallback") fallback();

    if (!active) return;
    if (m.t === "settings" && manifested) return events.settings(m);
    if (m.t === "manifestChanged") return events.changed();
    if (m.t === "manifest" && started && !manifested) {
      manifested = true;
      mark("manifest");
      events.manifest(m, route);
      return;
    }
    const port = ports.get(m.i);
    if (!port) return;
    if (m.t === "response") {
      const b = new Uint8Array(Buffer.from(m.body, "base64"));
      if (port.modulePath) self.modules?.capture(port.modulePath, m, b);
      port.postMessage({ ...m, body: b.buffer }, [b.buffer]);
      ports.delete(m.i);
      port.cancelTimeout?.();
      port.close();
    } else {
      if (m.t === "data" && (m.delta || port.following?.size)) {
        const frame = pageFrame(m.data);
        const target = port.following?.get(frame?.streamId);
        if (m.delta) {
          m.data = expand(frame, m.delta, target?.offer);
          mark(
            target.offer.hint.kind === "prefix"
              ? "history-delta"
              : "text-delta",
          );
        }
        if (target) {
          port.following.delete(frame.streamId);
          const rows = recordsOf(frame);
          if (rows) {
            mark("history");
            const generation = (self.historyJob = Symbol());
            // Only the last opening window lives in this workspace. This
            // in-memory base is never stored as part of the offline view.
            historyBase(target.session, rows)
              .then((base) => {
                if (active && self.historyJob === generation)
                  self.history = base;
              })
              .catch(() => {});
          }
        }
      }
      port.postMessage(m);
      if (m.t === "closed") {
        ports.delete(m.i);
        port.close();
      }
    }
  }
  function receive(x, rtc = false, direct = false) {
    if (!active) return;
    try {
      if (viaRTC !== rtc) throw Error();
      const msg = secure.receive(x);
      if (quiet) {
        clearTimeout(quiet);
        quiet = undefined;
      }
      if (probeTimer) {
        clearTimeout(grace);
        clearTimeout(probeTimer);
        probeTimer = undefined;
        if (msg?.t !== "refused") events.alive?.();
      }
      last = Date.now();
      if (msg?.t === "pong" && probePending) {
        probePending = false;
        mark("pong");
      }
      if (msg) dispatch(msg, direct);
    } catch (err) {
      console.error(err.message);
      close("secureFailed");
    }
  }

  function dial() {
    const path = paths.shift();
    if (!path) return close(mode === "relay" ? "noRelay" : "noDirect");
    const direct = path.type === "relay" ? false : path.type;
    const canFallback = () => direct && !secure && paths.length > 0;
    const addr = new URL(path.url);
    if (!direct) addr.pathname = "/v1/join/" + info.room;
    if (addr.protocol === "https:") addr.protocol = "wss:";
    if (addr.protocol === "http:") addr.protocol = "ws:";
    if (
      direct !== "lan" &&
      addr.protocol !== "wss:" &&
      !(
        addr.protocol === "ws:" &&
        ["127.0.0.1", "localhost"].includes(addr.hostname)
      )
    )
      throw Error();
    let s;
    try {
      s = ws =
        direct === "lan"
          ? new WebSocket(addr, "dsh-connect-v1")
          : new WebSocket(addr);
    } catch {
      if (canFallback()) return dial();
      return close("address");
    }
    const n = noise(pair, info.room, bytes(info.host));
    let t;
    const fail = () => {
      if (!active || ws !== s) return;
      if (canFallback()) {
        ws = null;
        s.close();
        dial();
      } else close("unreachable");
    };
    if (direct)
      t = setTimeout(() => {
        if (!active || ws !== s || secure) return;
        self.timers.expired(direct);
        fail();
      }, self.timers.wait(direct));
    s.onclose = () => {
      clearTimeout(t);
      fail();
    };
    s.onopen = () => {
      if (active && ws === s) {
        mark("socket");
        s.send(hex(n.send()));
      }
    };
    s.onmessage = (e) => {
      if (!active || ws !== s) return;
      if (secure) return receive(e.data, false, direct);
      try {
        n.recv(bytes(e.data));
        secure = channel(n, write);
        mark("handshake");
        clearTimeout(t);
        const authenticate = () =>
          send({
            t: "auth",
            ...(info.prior && { renew: 1 }),
            invite: info.invite,
            name: navigator.platform,
            bootstrap: mode === "relay" || direct ? 1 : 2,
            history: 1,
            previous: self.manifestTag,
          });
        if (!info.prior) return authenticate();
        // An explicit update checks the old device *before* sending its
        // single-use code. A revoked key cannot be reinstated. Use a new
        // key on this same verified path, without trying any other route.
        checking = (known) => {
          if (known) return authenticate();
          info = { ...info };
          delete info.prior;
          pair = keypair();
          secure = ws = undefined;
          s.close();
          paths.splice(0, paths.length, path);
          dial();
        };
        send({ t: "checkDevice" });
      } catch {
        close("identity");
      }
    };
  }

  return {
    signal: controller.signal,
    request,
    inspect,
    probe,
    dispose,
    get admitted() {
      return active && admitted;
    },
    get probing() {
      return !!probeTimer;
    },
    progress,
    admit() {
      if (active && manifested) {
        admitted = true;
        progress();
      }
    },
    ready() {
      loading = false;
      clearTimeout(deadline);
      document.addEventListener("visibilitychange", watchPipe, {
        signal: controller.signal,
      });
      watchPipe();
    },
    start() {
      mark("dial");
      deadline = setTimeout(
        () => close("timeout"),
        self.mounted ? 12000 : 25000,
      );
      dial();
    },
  };
}
