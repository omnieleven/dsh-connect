// Optional Desktop LAN listener. Bind only the interface the local owner
// selected. No discovery service, interface scanning, DSH HTTP or proxy.
import { networkInterfaces } from "node:os";
import { WebSocketServer } from "ws";
import { lanEndpoint, privateAddress } from "./ui/config.js";

export function interfaces(network = networkInterfaces()) {
  const list = [];
  for (const [name, rows] of Object.entries(network)) {
    for (const row of rows ?? []) {
      if (row.family !== "IPv4" || row.internal || !privateAddress(row.address))
        continue;
      const prefix = Number(row.cidr?.split("/")[1]);
      if (!Number.isInteger(prefix) || prefix < 8 || prefix > 30) continue;
      list.push({ name, address: row.address, prefix });
    }
  }
  return list;
}
export function availableLan(saved, items = interfaces()) {
  return items.some(
    (row) =>
      row.address === saved.address &&
      row.name === saved.name &&
      row.prefix === saved.prefix,
  );
}
export function acceptsLan(source, lan) {
  if (
    !privateAddress(source) ||
    !privateAddress(lan.address) ||
    !Number.isInteger(lan.prefix) ||
    lan.prefix < 8 ||
    lan.prefix > 30
  )
    return false;
  const subnet = (ip) =>
    ip.split(".").reduce((out, part) => (out << 8) | Number(part), 0) >>>
    (32 - lan.prefix);
  return subnet(source) === subnet(lan.address);
}

export function openLan(selected, signal) {
  if (!availableLan(selected) || signal.aborted) throw Error("lanUnavailable");
  if (selected.port !== undefined) lanEndpoint(selected);
  return new Promise((resolve, reject) => {
    const { address } = selected;
    let accept,
      bound,
      closed = false;
    const listener = new WebSocketServer({
      host: address,
      port: selected.port ?? 0,
      path: "/v1/direct",
      maxPayload: 50000,
      perMessageDeflate: false,
      verifyClient({ req, origin }) {
        return (
          !!accept &&
          !closed &&
          req.url === "/v1/direct" &&
          req.headers.host === address + ":" + bound.port &&
          req.headers["sec-websocket-protocol"] === "dsh-connect-v1" &&
          origin === "dsh-app://app" &&
          req.socket.localAddress === address &&
          acceptsLan(req.socket.remoteAddress, selected)
        );
      },
    });
    function stop() {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", stop);
      for (const client of listener.clients) client.terminate();
      listener.close();
      if (!bound) reject(Error("lanUnavailable"));
    }
    listener.on("error", stop);
    signal.addEventListener("abort", stop, { once: true });
    listener.on("connection", (s) => {
      if (!accept || closed) s.terminate();
      else accept(s);
    });
    listener.once("listening", () => {
      if (closed || signal.aborted) return stop();
      const port = listener.address().port;
      if (port < 1024) return stop();
      bound = { ...selected, port };
      resolve({
        bound,
        install(handler) {
          accept = handler;
        },
        live: () => !closed,
        stop,
      });
    });
  });
}
