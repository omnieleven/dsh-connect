import {
  preserve,
  recover,
  staticResponse,
  networkFallback,
} from "./shell-store.js";
import { offlinePage } from "./offline.js";
import { siteKey, sitePath } from "./site.js";
// Only the requesting tab can serve its own per-connection URLs. No
// host selection, private response cache or keys live in the worker.
const root = sitePath();
const appDocument = (path) => path === root || path === root + "index.html";
const belongs = (url) =>
  url.origin === location.origin && appDocument(url.pathname);
const assetURL = (path) => location.origin + root + path.slice(1);
self.addEventListener("install", (e) => {
  if (self.registration.scope !== location.origin + root)
    return e.waitUntil(Promise.reject(Error("Invalid application scope")));
  e.waitUntil(self.skipWaiting());
});
const app = __CONNECT_APP__;
const cachePrefix = siteKey("dsh.connect.shell.", root);
const cacheName = cachePrefix + app.id;
const files = new Map(app.files);
async function upgrade() {
  const older = (await caches.keys()).filter(
    (name) => name.startsWith(cachePrefix) && name !== cacheName,
  );
  if (!older.length) return;
  await prepare();
  await Promise.all(older.map((name) => caches.delete(name)));
}
self.addEventListener("activate", (e) => {
  e.waitUntil(Promise.all([self.clients.claim(), upgrade().catch(() => {})]));
});
async function complete() {
  if (!(await caches.has(cacheName))) return false;
  const cache = await caches.open(cacheName);
  const urls = new Set((await cache.keys()).map((r) => r.url));
  return app.files.every(([path]) => urls.has(assetURL(path)));
}
// Claiming a tab during activation can immediately trigger connect:prepare.
// WebKit can append both concurrent addAll results to the same cache.
let preparing, filling;
function prepare() {
  return (filling ??= fillCache().finally(() => {
    filling = undefined;
  }));
}
async function fillCache() {
  const cache = await caches.open(cacheName);
  if (!(await complete()))
    await cache.addAll(
      app.files.map(
        ([path, integrity]) =>
          new Request(assetURL(path), {
            integrity,
            credentials: "omit",
            redirect: "error",
          }),
      ),
    );
  // WebKit can retire this worker during the first disk read after a
  // memory-heavy document closes. Keep only the verified public resources
  // in the warm worker. After a restart the same checks run on disk.
  if (!recovered) recovered = await preserve(app, cache).catch(() => recovered);
}
self.addEventListener("message", (event) => {
  if (
    event.data?.type !== "connect:prepare" ||
    !event.source?.url ||
    !belongs(new URL(event.source.url))
  )
    return;
  preparing ??= prepare()
    .catch(() => (self.navigator.onLine === false ? undefined : prepare()))
    .then(upgrade)
    .catch(() => {})
    .finally(() => {
      preparing = undefined;
    });
  event.waitUntil(preparing);
});
// A browser may evict Cache Storage even during a navigation. When this
// happens, serve verified static bytes for this worker's lifetime.
let recovered, restoring;
async function restore(finalAttempt = false) {
  if (recovered) return recovered;
  restoring ??= recover(app)
    .then((value) => (recovered ||= value))
    .catch(() => false)
    .finally(() => {
      restoring = undefined;
    });
  // Restricted or unavailable storage must not hold up a network request.
  let timer;
  try {
    return await Promise.race([
      restoring,
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve(false),
          finalAttempt || self.navigator.onLine === false ? 5000 : 2500,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function asset(request, path) {
  if (recovered) return staticResponse(path, recovered.get(path));
  const hit = await caches.match(request, { cacheName }).catch(() => undefined);
  if (hit) return hit;
  const fallback = await restore();
  if (fallback) return staticResponse(path, fallback.get(path));
  return (
    (await networkFallback(
      () => fetch(request),
      async () => {
        const disk = await restore(true);
        return disk && staticResponse(path, disk.get(path));
      },
    )) || Response.error()
  );
}
async function navigate(request, url) {
  // The shell, unlike the encrypted transport, has no dependency on the
  // network. A new worker installs its full matching asset set on upgrade.
  const cached =
    !url.search &&
    (recovered || (await complete().catch(() => false)) || (await restore()));
  const shell = () => new Response(app.html, { headers: app.headers });
  // Honor an explicit browser reload. Normal launches use the app already
  // on disk, and a failed reload can still return a complete cached shell.
  if (cached && !["reload", "no-cache"].includes(request.cache)) return shell();
  return (
    (await networkFallback(
      () => fetch(request),
      async () => {
        if (cached) return shell();
        if (url.search) return;
        return (await restore(true)) && shell();
      },
    )) || offlinePage(self.navigator.language)
  );
}
async function route(event, u) {
  const { request, clientId } = event;
  const [, sid, ...parts] = u.pathname.slice(root.length).split("/");
  if (!clientId || !/^[a-f0-9]{32}$/.test(sid))
    return new Response(null, { status: 404 });
  const parent = await self.clients.get(clientId);
  if (!parent || !belongs(new URL(parent.url)))
    return new Response(null, { status: 410 });
  const p = "/" + parts.join("/") + u.search;
  const bodyIn = await request.arrayBuffer();
  if (bodyIn.byteLength > 32 * 1024 * 1024)
    return new Response(null, { status: 413 });
  const result = await new Promise((resolve, reject) => {
    const pair = new MessageChannel();
    const timer = setTimeout(() => {
      pair.port1.close();
      reject(Error("timeout"));
    }, 90000);
    pair.port1.onmessage = (e) => {
      clearTimeout(timer);
      pair.port1.close();
      resolve(e.data);
    };
    try {
      const body = bodyIn;
      parent.postMessage(
        {
          sid,
          path: p,
          body,
          method: request.method,
          destination: request.destination,
          headers: Object.fromEntries(request.headers),
        },
        [pair.port2, body],
      );
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
  const { status, headers, body, zip } = result;
  if ([204, 205, 304].includes(status) || request.method === "HEAD")
    return new Response(null, { status, headers });
  let stream = new Blob([body]).stream();
  if (zip) stream = stream.pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream, { status, headers });
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(root)) return;
  const path = u.pathname.slice(root.length - 1);
  if (
    appDocument(u.pathname) &&
    e.request.mode === "navigate" &&
    e.request.method === "GET"
  ) {
    e.respondWith(navigate(e.request, u));
  } else if (e.request.method === "GET" && files.has(path + u.search)) {
    e.respondWith(asset(e.request, path + u.search));
  } else if (path.startsWith("/_dsh/")) {
    e.respondWith(route(e, u).catch(() => new Response(null, { status: 502 })));
  }
});
