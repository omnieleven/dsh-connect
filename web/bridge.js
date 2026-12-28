// A socket is pinned to its original session even during an overlapping switch.
export function gateway(session, url) {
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
        if (m.t === "data" && this.readyState === 1)
          this.dispatchEvent(new MessageEvent("message", { data: m.data }));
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
