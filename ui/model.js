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
export const DESKTOP_STORE = "dsh.connect.desktop.devices.v1";
// Only the selected session ID crosses the guest storage boundary. It is
// removed with the pairing and is never reused by another device key.
const sessionId = (id) =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
export const SHORTCUTS = "dsh.connect.shortcuts";
export const modes = ["auto", "direct", "relay"];
const validMode = (m) => modes.includes(m);
const display = (host) => validate(host, "shortcut");

// Recognize DSH's own browser credentials locally. Do not follow, redeem or
// reinterpret a native QR token as a Connect invitation.
function loginURL(url) {
  return (
    ["http:", "https:"].includes(url.protocol) &&
    (url.searchParams.get("login") === "qr" || url.searchParams.has("token"))
  );
}
export function nativeLogin(text) {
  if (!/^\s*https?:/i.test(text)) return false;
  try {
    return loginURL(new URL(text));
  } catch {
    return false;
  }
}

export function parseLink(text) {
  const raw = text.trim();
  if (raw.length > 6200) throw Error("invalid invitation");
  if (raw.startsWith("dsh-connect:")) return parseInvitation(raw.slice(12));
  if (/^[A-Za-z0-9_-]+$/.test(raw)) return parseInvitation(raw);
  const url = new URL(raw);
  if (loginURL(url)) throw Error("nativeLogin");
  endpoint(url.origin, "web");
  if (!["http:", "https:"].includes(url.protocol)) throw Error("invalid URL");
  if (url.username || url.password) throw Error("invalid URL");
  return parseInvitation(url.hash.slice(1));
}
export function readStore(storage, local, key = local ? SHORTCUTS : STORE) {
  const rows = JSON.parse(storage.getItem(key) || "{}");
  const records = {};
  for (const value of Object.values(rows)) {
    try {
      const parsed = validate(value, local ? "shortcut" : "device");
      if (key === DESKTOP_STORE && sessionId(value.selection))
        parsed.selection = value.selection;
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
  allowLan = false,
  fragment = "",
  mode,
  connect,
  disconnect,
  reconnect,
  forget,
  onPreviewChange,
}) {
  const subscribers = new Set();
  const desktop = local && !!connect;
  const key = desktop ? DESKTOP_STORE : local ? SHORTCUTS : STORE;
  let pending,
    records = {};
  let state = {
    local,
    desktop,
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
    records = readStore(storage, local && !desktop, key);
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
    const value = validate(host, "device");
    const previous = records[host.host];
    if (desktop && previous?.device === value.device && previous.selection)
      value.selection = previous.selection;
    storage.setItem(key, JSON.stringify({ ...records, [host.host]: value }));
    refresh();
  }
  function remember(info, id) {
    if (!desktop || !sessionId(id) || state.current?.host !== info.host) return;
    try {
      const saved = readStore(storage, false, key);
      const record = saved[info.host];
      if (record?.device !== info.device || record.selection === id) return;
      record.selection = id;
      storage.setItem(key, JSON.stringify(saved));
    } catch {
      // A position is optional. A failed write must never interrupt a chat.
    }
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
    if (!connect || !info || state.blocked) return;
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
    const next = validate(info);
    if (!allowLan && next.lan) {
      if (!next.direct && !next.relay) throw Error("desktopOnly");
      delete next.lan;
    }
    pending = next;
    const saved = records[next.host];
    const renew =
      next.canUpdate === 1 && saved?.device && saved.room === next.room;
    change({
      review: { ...display(pending), ...(renew && { renew: true }) },
      message: "",
    });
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
    accept() {
      if (!pending || state.blocked) return;
      const info = pending;
      pending = undefined;
      // A fresh code may update this host's paths. Re-read the local grant
      // on confirmation, never from a QR or a UI snapshot.
      if (state.review?.renew) {
        try {
          const saved = readStore(storage, false, key)[info.host];
          if (!saved || saved.room !== info.room)
            return change({ message: "unpaired", review: null });
          info.prior = { device: saved.device, secret: saved.secret };
        } catch {
          return change({ message: "unreadable", review: null });
        }
      }
      start(info);
    },
    choose(id) {
      try {
        refresh();
      } catch {
        return change({ message: "unreadable" });
      }
      if (!Object.hasOwn(records, id)) return;
      start(records[id], true);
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
      if (local && !desktop) return;
      // A browser can revoke storage access during an active session.
      // The user must still be able to disconnect.
      let message = "";
      try {
        if (!local) storage.setItem(LAST, "");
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
      } catch (e) {
        change({
          message:
            e.message === "desktopOnly" ? "desktopOnly" : "invalidInvite",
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
      // An old deep link must never override a local transport restriction.
      const saved = storage.getItem(MODE) ?? storage.getItem("mode");
      const initial = validMode(saved) ? saved : mode;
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
    if (desktop) return records[info.host]?.selection;
  }
  function ready(route = state.route) {
    const hot = state.phase === "recovering";
    if (!hot && state.phase !== "loading") return;
    try {
      if (!local) storage.setItem(LAST, state.current.host);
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
    remember,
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
