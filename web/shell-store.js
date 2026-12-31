// Cache Storage can evict the app's four static files while IndexedDB
// survives. Keep one public, version-specific copy, never a navigation
// response, request headers, host code, conversation or device identifier.
import { siteKey, sitePath } from "./site.js";
const store = "public";
async function run(write, operation) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(siteKey("dsh.connect.static.v1"), 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, write ? "readwrite" : "readonly");
      const result = operation(tx.objectStore(store));
      tx.oncomplete = () => resolve(result.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function verifiedFiles(files, rows) {
  if (!Array.isArray(rows) || rows.length !== files.length) return false;
  const ok = await Promise.all(
    files.map(async ([path, integrity, length], i) => {
      if (!/^\/[a-z]+\.(?:js|css)\?v=[0-9a-f]{20}$/.test(path)) return false;
      if (!(rows[i] instanceof ArrayBuffer) || rows[i].byteLength !== length)
        return false;
      const digest = new Uint8Array(
        await crypto.subtle.digest("SHA-256", rows[i]),
      );
      return "sha256-" + btoa(String.fromCharCode(...digest)) === integrity;
    }),
  );
  return ok.every(Boolean);
}
export async function preserve(app, cache) {
  const saved = await recover(app).catch(() => false);
  if (saved) return saved;
  const rows = await Promise.all(
    app.files.map(async ([path]) =>
      (await cache.match(sitePath() + path.slice(1))).arrayBuffer(),
    ),
  );
  if (!(await verifiedFiles(app.files, rows))) return;
  await run(true, (s) => {
    s.clear();
    return s.put(rows, app.id);
  }).catch(() => {});
  return new Map(app.files.map(([path], i) => [path, rows[i]]));
}
export async function recover(app) {
  const rows = await run(false, (s) => s.get(app.id));
  if (!rows) return false;
  // Verify everything before installing even one response. Only the current
  // worker's fixed list of URLs, byte lengths and digests is trusted.
  if (!(await verifiedFiles(app.files, rows))) {
    await run(true, (s) => s.delete(app.id));
    return false;
  }
  return new Map(app.files.map(([path], i) => [path, rows[i]]));
}
export function staticResponse(path, body) {
  const headers = {
    "content-type":
      (path.includes(".css?") ? "text/css" : "text/javascript") +
      "; charset=utf-8",
    "cache-control": "public, max-age=31536000, immutable",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
  };
  return new Response(body, { headers });
}

// A worker can report "online" even after the page has lost its network.
// A short cache lookup budget should let the network win when available,
// never turn a slow local disk into a service-unavailable page. On a
// transport error or 5xx, give the verified local copy one last chance.
export async function networkFallback(load, retry) {
  let response;
  try {
    response = await load();
  } catch {}
  if (response && response.status < 500) return response;
  return (await retry()) || response;
}
