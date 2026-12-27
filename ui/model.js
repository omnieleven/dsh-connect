import { endpoint, parseInvitation, validate } from "./config.js";
export const STORE = "dsh.connect.v1";
export const LAST = "dsh.connect.last";
export const MODE = "dsh.connect.mode";
export const PREVIEW = "dsh.connect.preview";
export const READING_SIZE = "dsh.connect.readingSize";
export const readingSizes = [
  "auto",
  "host",
  ...Array.from({ length: 9 }, (_, i) => String(i + 14)),
];
export function readingSize(storage) {
  const value = storage.getItem(READING_SIZE);
  return readingSizes.includes(value) ? value : "auto";
}
export const PREVIEW_AGE = 24 * 60 * 60 * 1000;
export const previewModes = ["off", "recent", "messages", "resume"];
export function previewMode(storage) {
  const v = storage.getItem(PREVIEW);
  return previewModes.includes(v) ? v : "recent";
}
export const SHORTCUTS = "dsh.connect.shortcuts";
export const modes = ["auto", "direct", "relay"];
const validMode = (m) => modes.includes(m);
const display = (host) => validate(host, "shortcut");
export function parseLink(text) {
  const url = new URL(text.trim());
  endpoint(url.origin, "web");
  if (url.username || url.password) throw Error("invalid URL");
  return parseInvitation(url.hash.slice(1));
}
export function readStore(storage, local) {
  const rows = JSON.parse(storage.getItem(local ? SHORTCUTS : STORE) || "{}");
  const records = {};
  for (const value of Object.values(rows)) {
    try {
      const parsed = validate(value, local ? "shortcut" : "device");
      records[parsed.host] = parsed;
    } catch {
      /* One damaged record must not hide all healthy pairings. */
    }
  }
  return records;
}
export function selectHost(records, fragment, last) {
  if (fragment) {
    if (/^host=[0-9a-f]{64}$/.test(fragment)) return records[fragment.slice(5)];
    return undefined;
  }
  if (last !== null)
    return Object.hasOwn(records, last) ? records[last] : undefined;
  const all = Object.values(records);
  return all.length === 1 ? all[0] : undefined;
}

// State is shared by the native slot clients. Device private keys never appear in snapshots.
export function createModel({
  storage,
  local = false,
  fragment = "",
  mode,
  connect,
  disconnect,
  reconnect,
  forget,
  onPreviewChange,
}) {
  const subscribers = new Set();
  const key = local ? SHORTCUTS : STORE;
  let pending,
    records = {};
  let state = {
    local,
    updated: false,
    hosts: [],
    phase: "idle",
    current: null,
    route: "",
    previewMode: local ? "off" : undefined,
    preview: null,
    message: "",
    mode: "auto",
    readingSize: "auto",
    sizeError: false,
    open: false,
    review: null,
    retry: null,
  };
  function change(patch) {
    state = { ...state, ...patch };
    for (const sub of subscribers) sub();
  }
  function refresh() {
    const previous = records;
    records = readStore(storage, local);
    const mode = local ? "off" : previewMode(storage);
    const reset = state.previewMode !== undefined && mode !== state.previewMode;
    const dropped =
      state.preview &&
      (!records[state.preview.host] ||
        previous[state.preview.host]?.device !==
          records[state.preview.host].device);
    change({
      hosts: Object.values(records).map(display),
      readingSize: local ? "host" : readingSize(storage),
      previewMode: mode,
      ...(reset || dropped ? { preview: null } : {}),
      ...(state.retry && !records[state.retry.host] ? { retry: null } : {}),
    });
    if (reset) onPreviewChange?.(mode);
  }
  function storeRecord(host) {
    refresh();
    const value = validate(host, local ? "shortcut" : "device");
    storage.setItem(key, JSON.stringify({ ...records, [host.host]: value }));
    refresh();
  }
  function offline(message = "") {
    const retry =
      message && records[state.current?.host]
        ? display(records[state.current.host])
        : null;
    change({
      phase: "idle",
      updated: false,
      current: null,
      route: "",
      message,
      retry,
      preview: null,
    });
  }
  function start(info, manual = false) {
    if (local || !info || state.blocked) return;
    pending = undefined;
    disconnect();
    change({
      phase: "dialing",
      preview: null,
      current: display(info),
      open: false,
      review: null,
      retry: null,
      message: "dialing",
    });
    connect(info, state.mode, manual);
  }
  function review(info) {
    pending = validate(info);
    change({ review: display(pending), message: "" });
  }
  function localLaunch(info, origin) {
    const url = new URL(endpoint(origin, "web"));
    url.searchParams.set("mode", state.mode);
    if (info.invite) {
      url.hash = btoa(
        Array.from(new TextEncoder().encode(JSON.stringify(info)), (b) =>
          String.fromCharCode(b),
        ).join(""),
      )
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
    } else url.hash = "host=" + info.host;
    window.open(url.href, "_blank", "noopener,noreferrer");
    try {
      storeRecord(info);
      change({ review: null, message: "launched" });
    } catch {
      change({ review: null, message: "saveRecord" });
    }
  }
  const api = {
    getSnapshot: () => state,
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    reconnect() {
      if (state.phase === "recovering") reconnect?.();
    },
    open() {
      change({ open: true });
    },
    hide() {
      pending = undefined;
      change({ open: false, review: null });
    },
    cancel() {
      pending = undefined;
      change({ review: null });
    },
    inspect(text) {
      review(parseLink(text));
    },
    accept(origin) {
      if (!pending || state.blocked) return;
      const info = pending;
      pending = undefined;
      if (local) localLaunch(info, origin);
      else start(info);
    },
    choose(id, origin) {
      try {
        refresh();
      } catch {
        return change({ message: "unreadable" });
      }
      if (!Object.hasOwn(records, id)) return;
      if (local) localLaunch(records[id], origin);
      else start(records[id], true);
    },
    mode(value) {
      if (!validMode(value) || state.blocked) return;
      try {
        storage.setItem(MODE, value);
      } catch {
        return change({ message: "saveMode" });
      }
      change({
        mode: value,
        ...(state.message === "saveMode" ? { message: "" } : {}),
      });
    },
    readingSize(value) {
      if (local || state.blocked || !readingSizes.includes(value)) return;
      try {
        storage.setItem(READING_SIZE, value);
        change({ readingSize: value, sizeError: false });
      } catch {
        change({ sizeError: true });
      }
    },
    previewMode(value) {
      if (
        local ||
        !previewModes.includes(value) ||
        state.blocked ||
        value === state.previewMode
      )
        return;
      try {
        storage.setItem(PREVIEW, value);
        refresh();
        if (state.message === "savePreview") change({ message: "" });
      } catch {
        change({ message: "savePreview" });
      }
    },
    stop() {
      if (local) return;
      // A browser can revoke storage access during an active session.
      // The user must still be able to disconnect.
      let message = "";
      try {
        storage.setItem(LAST, "");
      } catch {
        message = "saveStop";
      }
      pending = undefined;
      disconnect();
      offline();
      change({ open: false, review: null, message });
    },
    forget(id) {
      try {
        refresh();
        if (!Object.hasOwn(records, id)) return;
        const next = { ...records };
        delete next[id];
        if (!local && storage.getItem(LAST) === id) storage.setItem(LAST, "");
        storage.setItem(key, JSON.stringify(next));
      } catch {
        return change({ message: "saveRecord" });
      }
      if (state.current?.host === id) api.stop();
      if (!local) forget?.(id);
      if (state.retry?.host === id) change({ retry: null, message: "" });
      else if (state.message === "saveRecord") change({ message: "" });
      refresh();
    },
  };
  function visit(hash, last) {
    if (local || state.blocked) return;
    if (hash && !hash.startsWith("host=")) {
      pending = undefined;
      try {
        review(parseInvitation(hash));
        api.open();
      } catch {
        change({
          message: "invalidInvite",
          review: null,
          open: true,
        });
      }
      return;
    }
    const selected = selectHost(records, hash, last);
    if (state.current) {
      // A link may open the picker but cannot silently switch a live workspace.
      if (hash) api.open();
    } else if (selected) start(selected);
    else if (hash)
      change({
        message: "missingHost",
        open: true,
      });
  }
  function boot() {
    let last;
    try {
      refresh();
      last = storage.getItem(LAST);
      const initial = validMode(mode)
        ? mode
        : (storage.getItem(MODE) ?? storage.getItem("mode"));
      if (validMode(initial)) change({ mode: initial });
    } catch (error) {
      const message =
        error instanceof SyntaxError ? "unreadable" : "storageRequired";
      return change({ message, blocked: true });
    }
    // Never replay a one-use invitation on a back/forward-cache restoration.
    const initial = fragment;
    fragment = "";
    visit(initial, last);
  }
  // A foreground retry is limited to the same, previously ready pairing.
  // In particular, never reuse an invitation or override a manual disconnect.
  function resume(host) {
    if (
      local ||
      state.phase !== "idle" ||
      state.open ||
      state.review ||
      state.blocked ||
      !host ||
      state.retry?.host !== host
    )
      return;
    try {
      if (storage.getItem(LAST) !== host) return;
      refresh();
    } catch {
      return;
    }
    if (Object.hasOwn(records, host)) start(records[host]);
  }
  function authenticated(info) {
    storeRecord(info);
    change({ current: display(info) });
  }
  function ready(route = state.route) {
    const hot = state.phase === "recovering";
    if (!hot && state.phase !== "loading") return;
    try {
      storage.setItem(LAST, state.current.host);
    } catch {}
    change({ phase: "connected", route, message: "", preview: null });
  }
  function expirePreview(now = Date.now()) {
    if (
      state.preview &&
      (state.preview.at > now || now - state.preview.at >= PREVIEW_AGE)
    )
      change({ preview: null });
  }
  function preview(info, data) {
    if (
      !data ||
      state.phase === "connected" ||
      state.previewMode === "off" ||
      records[info.host]?.device !== info.device ||
      state.current?.host !== info.host
    )
      return;
    change({ preview: { ...data, host: info.host } });
  }
  return {
    api,
    boot,
    visit,
    refresh,
    resume,
    authenticated,
    ready,
    preview,
    expirePreview,
    clearPreview: () => change({ preview: null }),
    changed: () => change({ updated: true }),
    offline,
    message: (message) => change({ message }),
    recovering: (offline) =>
      change({
        phase: "recovering",
        message: offline ? "paused" : "restoring",
      }),
    loading: (route) => change({ phase: "loading", route, message: "loading" }),
  };
}
