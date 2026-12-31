// Resolve against the original document or worker URL. During a connection
// DSH's <base> changes to a private tunnel and must never affect app URLs.
export function sitePath(href = globalThis.location?.href) {
  if (!href) return "/";
  const path = new URL(".", href).pathname;
  if (!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/.test(path))
    throw Error("Unsupported site path");
  return path;
}

// Keep the root site's existing keys and update path. Namespacing stops
// accidental collisions. Only separate origins isolate untrusted sites.
export function siteKey(key, path = sitePath()) {
  return path === "/" ? key : "dsh-site:" + path + ":" + key;
}

export function appWorker(worker) {
  if (!worker?.scriptURL) return false;
  const url = new URL(worker.scriptURL);
  return (
    url.origin === location.origin &&
    url.pathname === sitePath() + "connect-sw.js"
  );
}
