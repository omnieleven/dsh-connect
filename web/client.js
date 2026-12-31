import { scanImage, scanCamera } from "./scan.js";
import { ensureWorker, installWindow, cachePreparation } from "./app.js";
import { forgetStorage, readingWriter, siteStorage } from "./storage.js";
import { appWorker, siteKey, sitePath } from "./site.js";
import { browserLanguage } from "./language.js";
import { browserRuntime } from "./runtime.js";
import { createWebConnectionRpc } from "@deepseek-ai/dsh-client-connection/src/client/rpc.ts";
import { createLink, mark, unavailable, routeTimers } from "./link.js";
import {
  createModel,
  STORE,
  PREVIEW,
  READING_SIZE,
  readStore,
  previewMode,
} from "../ui/model.js";
import { clearPreviews, pairingCache, removeCache } from "./cache.js";
import { decode } from "./library.js";
import { serve } from "./core.js";
import { lock } from "./guard.js";
import { installReading } from "./reading.js";
function main() {
  mark("boot");
  const root = sitePath();
  const fragment = location.hash.slice(1);
  const mode = new URL(location.href).searchParams.get("mode");
  if (location.hash || location.search || location.pathname !== root)
    history.replaceState(null, "", root);
  installWindow();
  let worker;
  try {
    worker = navigator.serviceWorker;
  } catch {
    /* Storage may be disabled for this origin. */
  }
  if (worker) ensureWorker().catch(() => {});
  let session, resumeHost, lastAttempt, onlineTimer;
  function stopResume() {
    clearTimeout(onlineTimer);
    resumeHost = undefined;
  }
  const links = new Map();
  let storage;
  try {
    storage = siteStorage(window.localStorage, root);
    if (root !== "/")
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        enumerable: true,
        get: () => storage,
      });
  } catch {}
  const language = browserLanguage(storage, window, root);
  const runtime = browserRuntime(language, createWebConnectionRpc);
  const model = createModel({
    storage,
    fragment,
    mode,
    connect,
    reconnect() {
      session?.retry(true);
    },
    disconnect() {
      lastAttempt = undefined;
      stopResume();
      session?.close();
    },
    async onPreviewChange() {
      if (session) {
        session.skipLocal = true;
        if (session.history?.hint?.kind === "text") session.history = undefined;
        if (
          session.localMode ||
          session.seedWorkspace ||
          session.localReading?.projected?.()
        )
          session.expire();
        else {
          session.book = undefined;
          session.localReading?.stop();
          session.localReading = undefined;
          session.landing = undefined;
        }
      }
      // A more restrictive policy must retire all pre-existing snippets
      // before scheduling a replacement from any currently active session.
      await clearPreviews();
      session?.resnapshot?.();
    },
    forget(id) {
      removeCache(id);
      runtime
        .idle()
        .then(() => forgetStorage(storage, id))
        .catch(() => {});
    },
  });
  model.api.scanImage = scanImage;
  model.api.scanCamera = scanCamera;
  window.__DSH_CONNECT__ = model.api;
  installReading(model.api);
  lock(model.api, () => session?.link?.inspect());
  // Ignore automatic scrolling during hydration, layout changes and focus
  // on a restored background tab. Coalesce continuous wheel/key events.
  let lastInput = -Infinity;
  function readingInput(event) {
    if (
      !event.isTrusted ||
      document.hidden ||
      !session?.writer ||
      !event.target?.closest?.(
        "[data-conversation-session],[data-sidebar-scrollport]",
      ) ||
      (event.type === "keydown" &&
        (event.repeat || (event.key.length === 1 && event.key !== " ")))
    )
      return;
    const now = performance.now();
    if (event.type === "wheel" && now - lastInput < 500) return;
    if (!session.paired("preview")) return;
    lastInput = now;
    if (session.writer.claim()) void session.takeReading();
  }
  for (const type of ["pointerdown", "keydown", "wheel"])
    window.addEventListener(type, readingInput, {
      capture: true,
      passive: true,
    });
  const prepareShell = cachePreparation(
    worker,
    () =>
      appWorker(worker.controller) &&
      navigator.onLine !== false &&
      model.api.getSnapshot().hosts.length > 0,
  );
  worker?.addEventListener("controllerchange", prepareShell);
  let choosing = false;
  model.api.subscribe(() => {
    const { open, review, hosts } = model.api.getSnapshot();
    if (resumeHost && !hosts.some((row) => row.host === resumeHost))
      stopResume();
    // A recovered network must not dismiss the host picker mid-choice.
    // Preserve the pending retry until the picker closes or a host is chosen.
    const busy = Boolean(open || review);
    if (choosing && !busy && (resumeHost || session?.recovering))
      queueMicrotask(comeBack);
    choosing = busy;
  });
  window.addEventListener("hashchange", () => {
    const hash = location.hash.slice(1);
    if (!hash) return;
    history.replaceState(null, "", root);
    model.visit(hash);
  });
  window.addEventListener("storage", (e) => {
    if (
      e.key !== siteKey(STORE, root) &&
      e.key !== siteKey(PREVIEW, root) &&
      e.key !== siteKey(READING_SIZE, root) &&
      e.key !== null
    )
      return;
    if (e.key === null || (e.key === siteKey(STORE, root) && !e.newValue))
      removeCache();
    const current = model.api.getSnapshot().current;
    try {
      model.refresh();
    } catch {
      return;
    }
    if (
      current &&
      (!model.api.getSnapshot().hosts.some((h) => h.host === current.host) ||
        (session?.paired && !session.paired("code")))
    ) {
      session?.close("unpaired");
      runtime
        .idle()
        .then(() => forgetStorage(storage, current.host))
        .catch(() => {});
    }
  });
  worker?.addEventListener("message", (e) => {
    if (!appWorker(e.source) || e.source !== worker.controller) return;
    if (e.data?.sid && links.has(e.data.sid)) links.get(e.data.sid).request(e);
    else if (e.data?.sid && e.ports[0]) {
      e.ports[0].postMessage({
        status: 410,
        headers: {},
        body: new ArrayBuffer(0),
      });
      e.ports[0].close();
    }
  });
  function sleepConnection() {
    if (session?.mounted) session.suspended = true;
  }
  function comeBack() {
    clearTimeout(onlineTimer);
    if (document.hidden) return;
    session?.localReading?.prune();
    if (choosing && (resumeHost || session?.recovering)) return;
    if (navigator.onLine === false) {
      // Some engines update onLine without dispatching an online event
      // after an offline launch. Check only the flag, never poll the relay.
      if ((resumeHost && !session) || session?.recovering)
        onlineTimer = setTimeout(comeBack, 2500);
      return;
    }
    const host = resumeHost;
    stopResume();
    if (session?.recovering) session.retry();
    else if (session?.suspended) session.link?.probe();
    else if (!session && host) model.resume(host);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) sleepConnection();
    else comeBack();
  });
  window.addEventListener("offline", () => {
    sleepConnection();
    if (
      session?.mounted &&
      !session.recovering &&
      navigator.onLine === false &&
      model.api.getSnapshot().route === "relay"
    )
      session.close("interrupted");
  });
  window.addEventListener("online", () => {
    prepareShell();
    comeBack();
  });
  window.addEventListener("focus", comeBack);
  window.addEventListener("pagehide", (e) => {
    if (
      e.persisted &&
      (session?.mounted || session?.localMode || session?.seedWorkspace)
    ) {
      sleepConnection();
      return;
    }
    stopResume();
    session?.capture?.();
    session?.localReading?.sample();
    lastAttempt = undefined;
    session?.close();
  });
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    if (session?.mounted || session?.localMode || session?.seedWorkspace) {
      try {
        model.refresh();
      } catch {}
      if (!session?.paired("code")) return session?.close("unpaired");
      comeBack();
    } else model.boot();
  });
  model.boot();
  // Restore directly into the native screen on first launch. Later host
  // switches never unmount the resident layout.
  window.__DSH_VIEW__.opening = session?.restoring;
  prepareShell();
  async function connect(info, mode, manual) {
    stopResume();
    runtime.showHome();
    if (!worker || !crypto.randomUUID) return model.offline("unsupported");
    const sid = crypto.randomUUID().replaceAll("-", "");

    let timer,
      failures = 0,
      lastRoute;
    const self = (session = {
      close,
      retry,
      timers: routeTimers(storage, info.host, mode, manual),
      request(e) {
        if (serve(self.core, e)) return;
        if (self.localMode && (e.data.socket || !self.accepted))
          return unavailable(e);
        if (self.link) return self.link.request(e);
        unavailable(e);
      },
      sid,
      prefix: root + "_dsh/" + sid + "/",
      host: info.host,
      leaving: new AbortController(),
      requests: new AbortController(),
      previewMode: () => model.api.getSnapshot().previewMode,
    });
    const attempt = (lastAttempt = Symbol());
    function useCache(device, restore) {
      self.paired = (kind) => {
        try {
          return (
            lastAttempt === attempt &&
            readStore(storage)[device.host]?.device === device.device &&
            (kind !== "preview" ||
              (self.previewMode() !== "off" &&
                self.previewMode() === previewMode(storage)))
          );
        } catch {
          return false;
        }
      };
      self.cache = pairingCache(device, self.paired);
      self.writer = readingWriter(storage, device.host);
      let turn = 0;
      self.takeReading = async () => {
        // A different tab may have read other chats since we last held
        // the saved position. Read its authenticated record before moving
        // our seat. A pending older move must still pass the IV check.
        const ticket = ++turn;
        const mode = self.previewMode();
        const data = await self.cache.read("preview");
        if (
          ticket !== turn ||
          session !== self ||
          mode !== self.previewMode() ||
          !self.paired("preview") ||
          !self.writer.current()
        )
          return;
        const latest = decode(data, mode);
        if (latest) {
          if (self.localReading) self.localReading.adopt(latest);
          else if (self.mounted && !self.landing) self.book = latest;
        }
        self.resnapshot?.();
      };
      self.hideLocal = () => {
        if (session === self) model.clearPreview();
      };
      self.expire = () => {
        if (session !== self) return;
        self.cache.discardReadPreview();
        if (!self.mounted || self.localReading?.projected?.())
          close("cacheExpired");
        else {
          self.localReading?.stop();
          self.localReading = undefined;
          self.landing = self.book = undefined;
          self.hideLocal();
        }
      };
      self.notice = (current, available, local) => {
        if (session !== self || !self.book || !self.paired("preview")) return;
        const warm = self.mounted && !local;
        const { at, books } = self.book;
        model.preview(device, {
          at,
          available,
          warm,
          selected: current.id,
          blank: current.blank,
          localIds: books.filter((b) => b.rows?.length).map((b) => b.session),
        });
      };
      if (restore && self.paired("preview")) {
        const mode = self.previewMode();
        const profile = self.cache.read("profile", 8000);
        self.restoring = Promise.all([
          self.cache.read("preview"),
          ensureWorker(),
        ])
          .then(async ([data]) => {
            if (
              !data ||
              self.skipLocal ||
              !self.paired("preview") ||
              self.previewMode() !== mode
            )
              return;
            self.book = decode(data, mode);
            if (!self.book) return self.cache.discardReadPreview();
            mark("cache-index");
            await runtime.restore(self, profile);
          })
          .catch(() => mark("cache-miss"))
          .finally(() => {
            self.loaded = true;
          });
      }
    }
    if (info.secret) useCache(info, true);
    links.set(sid, self);

    let alternate,
      checking = false;
    function cancelAlternate() {
      checking = false;
      alternate?.dispose();
      alternate = undefined;
    }
    function close(reason = "") {
      if (session !== self) return;
      cancelAlternate();
      const lost = [
        "interrupted",
        "unreachable",
        "directLost",
        "timedOut",
        "timeout",
        "noDirect",
        "loadTimeout",
      ].includes(reason);
      if (
        lost &&
        self.restoring &&
        !self.loaded &&
        !self.mounted &&
        !self.accepted
      ) {
        const ended = self.link;
        ended?.dispose();
        return void self.restoring.then(() => {
          if (self.link === ended) close(reason);
        });
      }
      if (
        (self.mounted || self.localMode || self.seedWorkspace) &&
        lost &&
        self.paired("code")
      ) {
        // A second loss can interrupt the first authenticated handoff. The
        // next attempt needs a complete manifest until activation succeeds.
        if (!self.mounted) self.manifestTag = undefined;
        // Hold the existing client, never the failed transport. The next
        // authentication must prove the same device, host and code graph.
        self.capture?.();
        self.recovering = true;
        self.suspended = false;
        model.recovering(navigator.onLine === false);
        runtime.pause(self);
        self.link?.dispose();
        self.link = undefined;
        clearTimeout(timer);
        timer = undefined;
        mark("link-lost");
        retry();
        return;
      }
      if (
        info.secret &&
        (lost || reason === "cacheExpired") &&
        navigator.onLine === false
      )
        resumeHost = self.host;
      if (
        ["refused", "identity", "unpaired", "secureFailed"].includes(reason)
      ) {
        lastAttempt = undefined;
        if (info.secret) removeCache(self.host);
      }
      session = null;
      clearTimeout(timer);
      self.leaving.abort();
      const leaving = runtime.detach(self);
      leaving.catch((e) => console.error("detach failed", e)).finally(finish);
      if (reason || !self.mounted || self.recovering) finish();
      else setTimeout(finish, 3500);
      document.title = "DeepSeek Harness";
      model.offline(
        resumeHost && navigator.onLine === false ? "networkLost" : reason,
      );
      if (resumeHost) queueMicrotask(comeBack);
    }
    function finish() {
      if (self.aborted) return;
      self.aborted = true;
      self.requests.abort();
      links.delete(sid);
      self.link?.dispose();
    }
    function retry(manual = false) {
      if (session !== self || !self.recovering || self.link) return;
      if (manual) {
        failures = 0;
        clearTimeout(timer);
        timer = undefined;
      }
      if (timer || choosing || document.hidden) return;
      if (!manual && navigator.onLine === false) {
        clearTimeout(onlineTimer);
        onlineTimer = setTimeout(comeBack, 2500);
        return;
      }
      if (failures >= 6) {
        model.recovering(true);
        return;
      }
      const delay = failures ? Math.min(12000, 700 * 2 ** (failures - 1)) : 0;
      timer = setTimeout(() => {
        timer = undefined;
        if (session !== self || choosing || document.hidden) return;
        if (!manual && navigator.onLine === false) return retry();
        if (!self.paired("code")) return close("unpaired");
        failures++;
        model.recovering(false);
        dial();
      }, delay);
    }
    function dial(racing = false) {
      // A fresh connection may be on a better network. Only a standby
      // probe must stick to the one authenticated WebSocket it is testing.
      const selected = racing ? lastRoute : mode;
      const live = () => session === self && self.link === link;
      const pending = () => session === self && alternate === link;
      const link = createLink(self, info, selected, {
        stalled() {
          // Race only a paired WebSocket on its proven route. Neither an
          // invitation nor a peer-connection negotiation may be duplicated.
          if (
            !live() ||
            checking ||
            self.recovering ||
            !self.mounted ||
            !["relay", "direct"].includes(lastRoute) ||
            !info.secret ||
            info.invite ||
            document.hidden ||
            choosing ||
            navigator.onLine === false ||
            !self.paired("code")
          )
            return;
          checking = true;
          mark("probe-slow");
          model.recovering(false);
          dial(true);
        },
        alive() {
          if (!live() || !checking) return;
          cancelAlternate();
          mark("probe-kept");
          model.ready(lastRoute);
        },
        authenticated(next) {
          if (!live()) return;
          if (info.secret && !self.paired("code")) return close("unpaired");
          info = next;
          if (!self.recovering || !self.mounted) model.authenticated(info);
          if (!self.cache) {
            useCache(info, false);
            prepareShell();
          }
        },
        tryDirect() {
          if (live() && !self.recovering) model.message("tryingDirect");
        },
        loading(label) {
          if (live() && !self.mounted) model.loading(label);
        },
        settings(m) {
          if (!live()) return;
          self.manifestTag = undefined;
          runtime.configure(self, m).catch(() => {
            if (live()) model.changed();
          });
        },
        changed() {
          if (!live()) return;
          self.manifestTag = undefined;
          if (live()) model.changed();
        },
        closed(reason) {
          if (live()) return close(reason);
          if (!pending()) return;
          // An authenticated rejection covers this device, even if the
          // suspended socket has not yet delivered the revocation.
          if (reason === "refused") return close(reason);
          alternate = undefined;
          link.dispose();
        },
        manifest(m, route) {
          if (pending()) {
            if (!self.paired("code")) return close("unpaired");
            const old = self.link;
            if (
              !checking ||
              !old?.probing ||
              document.hidden ||
              choosing ||
              navigator.onLine === false ||
              route !== lastRoute ||
              (m.unchanged
                ? self.manifestTag !== m.unchanged
                : !runtime.matches(self, m.graph, m.integrity))
            ) {
              alternate = undefined;
              link.dispose();
              return;
            }
            // Only the winner ever sees a DSH request. Atomically retire
            // pending work on the old carrier before admitting the new one.
            checking = false;
            alternate = undefined;
            self.recovering = true;
            self.suspended = false;
            self.link = link;
            old.dispose();
            mark("probe-replaced");
          }
          if (!live()) return;
          const hot = self.recovering && self.mounted;
          if (m.unchanged && (!hot || self.manifestTag !== m.unchanged))
            return close("loadFailed");
          if (
            hot &&
            !m.unchanged &&
            !runtime.matches(self, m.graph, m.integrity)
          ) {
            // A different plugin set cannot inherit this client. Selecting
            // the same paired host creates a fresh scope and aborts the old one.
            return model.api.choose(self.host);
          }
          self.manifestTag = m.unchanged || m.tag;
          link.admit();
          const task = hot
            ? runtime.reconnect(self, link.signal)
            : runtime.attach(self, m.graph, m.integrity, link.signal);
          task
            .then(() => {
              if (!live()) return;
              link.ready();
              self.mounted = true;
              self.recovering = false;
              failures = 0;
              lastRoute = route;
              mark(hot ? "resumed" : "live");
              model.ready(route);
              if (!hot) prepareShell();
              else self.resnapshot?.();
              document.title = info.name + " · DeepSeek Harness";
            })
            .catch((error) => {
              if (!live()) return;
              console.error("attach failed", error);
              close(error.message === "DSH_VERSION" ? "version" : "loadFailed");
            });
        },
      });
      if (racing) alternate = link;
      else self.link = link;
      link.start();
    }
    try {
      await ensureWorker();
      if (
        info.secret &&
        navigator.onLine === false &&
        !manual &&
        !(info.direct && mode !== "relay")
      )
        return close("unreachable");
      if (session === self) dial();
    } catch (e) {
      console.error(e.message);
      close("permissions");
    }
  }
}

// Static hosts such as GitHub Pages cannot send a frame-ancestors header.
// In a frame, never read stored pairings, parse an invite or dial a host.
if (window.top === window) main();
else {
  window.stop();
  document.body.replaceChildren();
}
