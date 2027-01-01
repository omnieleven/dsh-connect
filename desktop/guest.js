// This file runs only in an opaque, script-only frame. The authenticated
// carrier, device key and host list never enter this realm.
import { desktopWorkspaceFrame, gateway } from "../web/bridge.js";

function memoryStorage(persistent) {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    getItem(key) {
      return map.get(String(key)) ?? null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
      if (
        persistent &&
        key === "dsh.sessions.current" &&
        typeof value === "string" &&
        value.length < 4096
      ) {
        try {
          const id = JSON.parse(value)?.sessionId;
          if (typeof id === "string")
            parentPort.postMessage({ kind: "selection", id });
        } catch {}
      }
    },
    removeItem(key) {
      map.delete(String(key));
    },
    clear() {
      map.clear();
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
  };
}
for (const key of ["localStorage", "sessionStorage"])
  Object.defineProperty(window, key, {
    value: memoryStorage(key === "localStorage"),
  });

// DSH needs a URL to parse channel paths. This never resolves to a service.
const nonce = document.currentScript.nonce;
const base = "https://dsh.invalid/";
const session = {
  prefix: "/",
  link: new AbortController(),
  request({ data, ports }) {
    parentPort.postMessage(data, ports);
  },
};
const { port1: parentPort, port2: offer } = new MessageChannel();
async function call(input, init = {}) {
  const url = new URL(input, base);
  if (
    url.origin !== new URL(base).origin ||
    url.search ||
    url.hash ||
    !url.pathname.startsWith("/api/") ||
    init.method !== "POST" ||
    typeof init.body !== "string"
  )
    throw Error("Unsupported request");
  const body = new TextEncoder().encode(init.body).buffer;
  const signal = AbortSignal.any([
    session.link.signal,
    AbortSignal.timeout(90000),
    ...(init.signal ? [init.signal] : []),
  ]);
  const { port1, port2 } = new MessageChannel();
  try {
    const data = await new Promise((resolve, reject) => {
      signal.throwIfAborted();
      signal.onabort = () => reject(signal.reason);
      port1.onmessage = (e) => resolve(e.data);
      parentPort.postMessage({ path: url.pathname, method: "POST", body }, [
        body,
        port2,
      ]);
    });
    const { status, headers, zip } = data;
    let stream = new Blob([data.body]).stream();
    if (zip) stream = stream.pipeThrough(new DecompressionStream("gzip"));
    return new Response([204, 205, 304].includes(status) ? null : stream, {
      status,
      headers,
    });
  } finally {
    signal.onabort = null;
    port1.close();
  }
}

function install(source, module = false) {
  const el = document.createElement("script");
  if (module) el.type = "module";
  el.nonce = nonce;
  el.textContent = source;
  document.head.append(el);
  el.remove();
}
function setup(event) {
  if (event.data?.kind !== "connect-guest") return;
  parentPort.onmessage = null;
  const { graph, name, language } = event.data;
  const tell = (kind) => parentPort.postMessage({ kind });
  const pick = () => tell("picker");
  try {
    if (
      window === window.top ||
      window.origin !== "null" ||
      window.dshDesktopBoot ||
      window.__DSH_HOST_PATHS__ ||
      window.__DSH_DIRECTORY_PICKER__
    )
      throw Error("Isolation required");
    document.documentElement.lang = language;
    if (event.data.selection)
      localStorage.setItem(
        "dsh.sessions.current",
        JSON.stringify({ sessionId: event.data.selection }),
      );
    window.__DSH_LOCALE__ = {
      read: async () => ({
        languages: [language],
        preference: language.split("-")[0],
      }),
      onChange() {},
    };
    window.__DSH_BOOT__ = graph;
    window.__DSH_TRANSPORT__ = {
      streamBaseUrl: base,
      fetch: call,
      createWebSocket: (url) => gateway(session, url, desktopWorkspaceFrame),
      async loadBundle(url) {
        const { port1, port2 } = new MessageChannel();
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            port1.close();
            reject(Error("Chunk timeout"));
          }, 15000);
          port1.onmessage = ({ data }) => {
            clearTimeout(timer);
            port1.close();
            if (typeof data !== "string")
              return reject(Error("Unsupported DSH chunk"));
            install(data);
            resolve();
          };
          parentPort.postMessage({ kind: "chunk", url }, [port2]);
        });
      },
      resolveAsset: () => "data:,",
    };
    window.__CONNECT_GUEST__ = {
      name,
      pick,
      observe(ctx) {
        parentPort.onmessage = ({ data }) => {
          if (data?.kind === "reconnect") ctx.connection.reconnect();
        };
        const done = () => {
          const generation = ctx.connection.generation.getSnapshot();
          if (generation)
            setTimeout(() => {
              if (ctx.connection.generation.getSnapshot() === generation)
                tell("ready");
            }, 0);
        };
        ctx.effect(() => ctx.connection.generation.subscribe(done));
        done();
      },
    };
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest?.("a[href]")) e.preventDefault();
      },
      true,
    );
    document.addEventListener("drop", (e) => e.preventDefault(), true);
    document.addEventListener("submit", (e) => e.preventDefault(), true);
    window.addEventListener(
      "keydown",
      (e) => {
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === "KeyH") {
          e.preventDefault();
          pick();
        }
      },
      true,
    );
    for (const source of event.data.scripts) install(source);
    install(event.data.kernel, true);
    window.__DSH_BOOT_READY__.resolve();
  } catch {
    tell("failed");
  }
}
window.__DSH_BOOT_READY__ = Promise.withResolvers();
parentPort.onmessage = setup;
parent.postMessage({ kind: "connect-init", nonce }, "*", [offer]);
