// A socket is pinned to its original session even during an overlapping switch.
export function gateway(session, url, readFrame) {
  class TunnelSocket extends EventTarget {
    readyState = 0;
    constructor(url) {
      super();
      const u = new URL(url);
      const path = u.pathname.slice(session.prefix.length - 1);
      if (!u.pathname.startsWith(session.prefix) || path !== "/api/remote.mux")
        throw Error("unexpected DSH socket");
      const channel = new MessageChannel();
      this.port = channel.port1;
      this.port.onmessage = ({ data: m }) => {
        if (this.readyState >= 2) return;
        if (m.t === "open" && this.readyState === 0) {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
        }
        if (m.t === "closed") this.finish();
        if (m.t === "data" && this.readyState === 1) {
          const data = readFrame ? readFrame(m.data) : m.data;
          this.dispatchEvent(new MessageEvent("message", { data }));
        }
      };
      if (session.localMode) {
        this.pending = channel.port2;
        return;
      }
      this.wire = session.link?.signal;
      if (!this.wire || this.wire.aborted) {
        this.pending = channel.port2;
        this.close();
        return;
      }
      this.wire.addEventListener("abort", this.finish, { once: true });
      session.request({
        data: { sid: session.sid, path, socket: true },
        ports: [channel.port2],
      });
    }
    send(data) {
      if (this.readyState !== 1) throw Error("socket offline");
      this.port.postMessage({ t: "data", data });
    }
    finish = () => {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.wire?.removeEventListener("abort", this.finish);
      this.pending?.close();
      this.port.close();
      this.dispatchEvent(new CloseEvent("close", { code: 1000 }));
    };
    close() {
      if (this.readyState >= 2) return;
      this.readyState = 2;
      if (!this.pending) this.port.postMessage({ t: "closed" });
      // DSH awaits the close event for every logical socket on teardown.
      // Notify the peer, but do not depend on its reply to release this port.
      queueMicrotask(this.finish);
    }
  }
  return new TunnelSocket(url);
}

// Desktop runs its own installed client against the selected Host. DSH
// 0.4.1 reads capabilities.sessionDelete even on 0.4.0 workspace snapshots.
// Older Hosts cannot delete sessions. Never infer or override a permission.
export function desktopWorkspaceFrame(text) {
  if (typeof text !== "string" || !text.includes('"archivedSessionIds"'))
    return text;
  try {
    const frame = JSON.parse(text);
    const event = frame?.value;
    const state = event?.value;
    if (
      frame?.type === "item" &&
      typeof frame.streamId === "string" &&
      (event?.type === "baseline" || event?.type === "replace") &&
      state &&
      !Object.hasOwn(state, "capabilities") &&
      Array.isArray(state.items) &&
      Array.isArray(state.environments) &&
      Array.isArray(state.archivedSessionIds) &&
      Array.isArray(state.pinnedSessionIds)
    ) {
      state.capabilities = { sessionDelete: false };
      return JSON.stringify(frame);
    }
  } catch {}
  return text;
}
