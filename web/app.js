import { appWorker, sitePath } from "./site.js";

// A standalone window has no browser chrome to expose Reload or the
// current site. Its launch target is always the clean root of the app.
export function installWindow() {
  const standalone = window.matchMedia("(display-mode: standalone)");
  const viewport = window.visualViewport;
  const root = document.documentElement;
  const resize = () => {
    const installed = standalone.matches || navigator.standalone === true;
    root.toggleAttribute("data-connect-app", installed);
    // On iOS the keyboard can shrink or pan just the visual viewport.
    // Don't resize for pinch zoom or interfere with the ordinary browser.
    const keyboard =
      installed &&
      viewport &&
      viewport.scale === 1 &&
      innerHeight - viewport.height > 110;
    root.toggleAttribute("data-connect-keyboard", Boolean(keyboard));
    if (keyboard) {
      root.style.setProperty("--dsc-window-height", viewport.height + "px");
      root.style.setProperty("--dsc-window-top", viewport.offsetTop + "px");
    } else {
      root.style.removeProperty("--dsc-window-height");
      root.style.removeProperty("--dsc-window-top");
    }
  };
  resize();
  standalone.addEventListener?.("change", resize);
  window.addEventListener("resize", resize);
  window.addEventListener("pageshow", resize);
  viewport?.addEventListener("resize", resize);
  viewport?.addEventListener("scroll", resize);
}

let registration;
export function ensureWorker() {
  // A controlled, already-installed window can use the active tunnel
  // immediately, including when launched offline. Check updates separately.
  if (appWorker(navigator.serviceWorker.controller)) {
    if (!registration && navigator.onLine !== false)
      registration = register(true).catch(() => {
        registration = undefined;
      });
    return Promise.resolve();
  }
  // Install even on an unpaired first visit. A transient failure must
  // remain retryable when the user later selects a host.
  return (registration ??= register().catch((error) => {
    registration = undefined;
    throw error;
  }));
}
async function register(check = false) {
  const scope = sitePath();
  const url = scope + "connect-sw.js?v=" + __CONNECT_RELEASE__;
  const api = navigator.serviceWorker;
  // A cache-first launch can still run yesterday's client. Updating the
  // active registration explicitly avoids waiting for a duplicate register
  // job or for the next browser-scheduled check.
  if (
    check &&
    api.controller?.scriptURL === new URL(url, location.origin).href
  ) {
    const current = await api.getRegistration(scope);
    if (current?.active && appWorker(api.controller)) {
      if (!current.installing && !current.waiting) await current.update();
      return;
    }
  }
  // A network navigation may already have the new release. Changing
  // the URL updates a recently checked, older controller too.
  const sw = await api.register(url, {
    scope,
    updateViaCache: "none",
  });
  const worker = sw.installing || sw.waiting;
  if (worker)
    await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state === "activated") resolve();
        else if (worker.state === "redundant")
          reject(Error("Worker installation failed"));
        else return;
        worker.removeEventListener("statechange", check);
      };
      worker.addEventListener("statechange", check);
      check();
    });
  if (!appWorker(api.controller))
    await new Promise((resolve, reject) => {
      const claimed = () => {
        if (appWorker(api.controller)) finish();
      };
      const timeout = setTimeout(
        () => finish(Error("App worker not controlling this page")),
        10000,
      );
      function finish(error) {
        clearTimeout(timeout);
        api.removeEventListener("controllerchange", claimed);
        if (error) reject(error);
        else resolve();
      }
      api.addEventListener("controllerchange", claimed);
      claimed();
    });
}

// A newly claimed worker may still be migrating its startup cache. This
// also applies on rollback to a worker that predates shared cache writes.
export function cachePreparation(api, allowed) {
  let waiting;
  function prepare() {
    const worker = api?.controller;
    if (!worker || !allowed()) return;
    if (worker.state === "activating") {
      if (waiting === worker) return;
      waiting = worker;
      worker.addEventListener(
        "statechange",
        () => {
          if (waiting !== worker) return;
          waiting = undefined;
          if (api.controller === worker) prepare();
        },
        { once: true },
      );
      return;
    }
    if (worker.state !== "activated") return;
    try {
      worker.postMessage({ type: "connect:prepare" });
    } catch {
      // A controller being replaced can already be redundant.
    }
  }
  return prepare;
}
