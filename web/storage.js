import { siteKey } from "./site.js";

// DSH persists sessions by session ID alone. Two workstations may have the
// same ID (e.g. a restored backup). Keep host data separate while retaining
// the user's browser-wide layout, shortcuts and Connect pairings.
const scoped = (key) =>
  key.startsWith("dsh.") &&
  !/^dsh\.(?:layout|keybindings|connect|host)\./.test(key);
const prefix = (host) => "dsh.host." + host + ".";
// A browser may restore more than one copy of a workspace, sometimes
// reporting all of them as visible. A late handshake is not a reading
// action. Only the last tab the reader used may replace the saved state.
// The marker contains no session id, text, time, or connection identifier.
export function readingWriter(raw, host) {
  const key = prefix(host) + "dsh.reader";
  let token;
  try {
    token = raw.getItem(key);
  } catch {}
  function current() {
    try {
      return raw.getItem(key) === token;
    } catch {
      return false;
    }
  }
  function claim() {
    const changed = !current();
    try {
      const next = crypto.randomUUID();
      raw.setItem(key, next);
      token = next;
      return changed;
    } catch {
      return false;
    }
  }
  return { current, claim };
}
export function hostStorage(raw, host) {
  const scope = prefix(host);
  return storageView(raw, scope, scoped);
}

export function siteStorage(raw, path) {
  return path === "/" ? raw : storageView(raw, siteKey("", path), () => true);
}

function storageView(raw, scope, useScope) {
  const key = (k) => (useScope(String(k)) ? scope + String(k) : String(k));
  function keys() {
    const result = [];
    for (let i = 0; i < raw.length; i++) {
      const k = raw.key(i);
      if (k === null) continue;
      if (k.startsWith(scope)) result.push(k.slice(scope.length));
      else if (
        !k.startsWith("dsh.host.") &&
        !k.startsWith("dsh-site:") &&
        !useScope(k)
      )
        result.push(k);
    }
    return result;
  }
  const methods = {
    getItem: (k) => raw.getItem(key(k)),
    setItem: (k, v) => raw.setItem(key(k), v),
    removeItem: (k) => raw.removeItem(key(k)),
    clear: () => keys().forEach((k) => raw.removeItem(key(k))),
    key: (i) => keys()[i] ?? null,
  };
  // Only this Web document sees this view. Do not modify Storage.prototype,
  // sessionStorage, the native DSH host or the storage of other tabs.
  const proto = Object.getPrototypeOf(raw);
  return new Proxy(Object.create(proto), {
    get(target, k) {
      if (k === "length") return keys().length;
      if (typeof k === "symbol") return raw[k];
      if (Object.hasOwn(methods, k)) return methods[k];
      if (k in proto) return raw[k];
      return methods.getItem(k) ?? undefined;
    },
    set(target, k, v) {
      methods.setItem(k, v);
      return true;
    },
    deleteProperty(target, k) {
      methods.removeItem(k);
      return true;
    },
    has(target, k) {
      return k in target || methods.getItem(k) !== null;
    },
    ownKeys: keys,
    getOwnPropertyDescriptor(target, k) {
      const value = methods.getItem(k);
      if (value !== null)
        return { value, writable: true, enumerable: true, configurable: true };
    },
  });
}
export function bindStorage(host) {
  const original = Object.getOwnPropertyDescriptor(window, "localStorage");
  const view = hostStorage(window.localStorage, host);
  Object.defineProperty(window, "localStorage", {
    get: () => view,
    configurable: true,
    enumerable: true,
  });
  return () => {
    if (original) Object.defineProperty(window, "localStorage", original);
    else delete window.localStorage;
  };
}
export function forgetStorage(raw, host) {
  for (let i = raw.length - 1; i >= 0; i--) {
    const key = raw.key(i);
    if (key?.startsWith(prefix(host))) raw.removeItem(key);
  }
}
