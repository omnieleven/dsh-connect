// A socket is pinned to its original session even during an overlapping switch.
export function gateway(session, url) {
  class TunnelSocket extends EventTarget {
    readyState = 0;
    constructor(url) {
      super();
      const channel = new MessageChannel();
      this.port = channel.port1;
      this.port.onmessage = ({ data: m }) => {
        if (m.t === "open") {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
        }
        if (m.t === "closed") {
          this.readyState = 3;
          this.dispatchEvent(new CloseEvent("close", { code: 1000 }));
          this.port.close();
        }
        if (m.t === "data")
          this.dispatchEvent(new MessageEvent("message", { data: m.data }));
      };
      const u = new URL(url);
      const path = u.pathname.slice(session.prefix.length - 1);
      if (!u.pathname.startsWith(session.prefix) || path !== "/api/remote.mux")
        throw Error("unexpected DSH socket");
      if (session.localMode) {
        this.pending = channel.port2;
        return;
      }
      session.request({
        data: { sid: session.sid, path, socket: true },
        ports: [channel.port2],
      });
    }
    send(data) {
      if (this.readyState !== 1) throw Error("socket offline");
      this.port.postMessage({ t: "data", data });
    }
    close() {
      this.readyState = 2;
      if (this.pending) {
        this.pending.close();
        this.port.close();
        this.readyState = 3;
        queueMicrotask(() =>
          this.dispatchEvent(new CloseEvent("close", { code: 1000 })),
        );
        return;
      }
      this.port.postMessage({ t: "closed" });
    }
  }
  return new TunnelSocket(url);
}
