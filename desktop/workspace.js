import { localEntries, localChunk, permitted } from "./graph.js";
import { unavailable } from "../web/link.js";
let shell;
async function localShell() {
  const encoded = __CONNECT_DESKTOP__;
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const ui = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
  const boot = window.__DSH_BOOT__;
  const rows = localEntries(boot);
  const scripts = new Map();
  const signal = AbortSignal.timeout(30000);
  let index = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (index < rows.length) {
        const row = rows[index++];
        const response = await fetch("/" + row.url, {
          redirect: "error",
          signal,
        });
        if (!response.ok) throw Error("loadFailed");
        scripts.set(row.id, await response.text());
      }
    }),
  );
  return { ui, rows, scripts, release: boot.release };
}
function frameContent({ ui }, nonce) {
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'; connect-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:`;
  const script = (source) =>
    '<script nonce="' +
    nonce +
    '">' +
    source.replace(/<\/script/gi, "<\\/script") +
    "\n</script>";
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '"><meta name="referrer" content="no-referrer"><style>' +
    ui.css +
    '</style></head><body><div id="root"></div>' +
    script(ui.queue) +
    script(ui.guest) +
    "</body></html>"
  );
}

export function prepareWorkspace() {
  return (shell ??= localShell().catch((e) => {
    shell = undefined;
    throw e;
  }));
}
export function releaseWorkspace() {
  shell = undefined;
}

// A frame does not receive a capability just because a navigation finished.
// Only the original opaque document can present this boot nonce and port.
export function openWorkspace(
  local,
  graph,
  name,
  { request, ready, failed, picker, selection, remember },
) {
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute(
    "allow",
    "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; display-capture 'none'; usb 'none'; serial 'none'; hid 'none'",
  );
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("title", name);
  frame.dataset.connectWorkspace = "";
  frame.className = "dsc-workspace";
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let port,
    loaded = false;
  function receive(event) {
    const data = event.data;
    if (signal.aborted) return unavailable(event);
    if (data?.kind === "ready") return ready();
    if (data?.kind === "failed") return failed();
    if (data?.kind === "picker") return picker();
    if (data?.kind === "selection") return remember(data.id);
    if (event.ports.length !== 1) return;
    if (data?.kind === "chunk") {
      const answer = event.ports[0];
      const path = localChunk(graph.entries, data.url);
      const respond = (text) => {
        if (!signal.aborted) answer.postMessage(text);
        answer.close();
      };
      if (!path) return respond(null);
      fetch(path, { redirect: "error", signal })
        .then((r) => (r.ok ? r.text() : null))
        .catch(() => null)
        .then(respond);
      return;
    }
    if (!permitted(data)) return unavailable(event);
    request(event);
  }
  function accept(event) {
    if (
      port ||
      signal.aborted ||
      event.source !== frame.contentWindow ||
      event.origin !== "null" ||
      event.data?.kind !== "connect-init" ||
      event.data.nonce !== nonce ||
      event.ports.length !== 1
    )
      return;
    window.removeEventListener("message", accept);
    port = event.ports[0];
    port.onmessage = receive;
    const scripts = graph.entries
      .filter((row) => local.scripts.has(row.id))
      .map((row) => local.scripts.get(row.id));
    scripts.push(local.ui.entry);
    port.postMessage({
      kind: "connect-guest",
      graph,
      name,
      selection,
      scripts,
      kernel: local.ui.kernel,
      language: document.documentElement.lang || navigator.language,
    });
  }
  frame.onload = () => {
    if (loaded && !signal.aborted) failed();
    loaded = true;
  };
  frame.srcdoc = frameContent(local, nonce);
  window.addEventListener("message", accept, { signal });
  document.body.append(frame);
  return {
    render(blocked) {
      const previous = frame.inert;
      const initial = frame.hidden;
      frame.inert = blocked;
      frame.hidden = false;
      if (!blocked && (previous || initial)) frame.focus();
    },
    reconnect() {
      port?.postMessage({ kind: "reconnect" });
    },
    close() {
      lifetime.abort();
      port?.close();
      frame.remove();
    },
  };
}
