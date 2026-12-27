// Installed Web app using a disposable DSH account. Standalone is simulated;
// touch input is dispatched through Chromium, no physical iOS claim.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { webkit, firefox } from "playwright-core";
import {
  launch,
  mobile,
  dir,
  issue,
  paired,
  deviceFor,
  dismissIntro,
  command,
  hostConfig,
} from "./browser.js";
const engine = process.env.TEST_ENGINE || "chromium";
assert(["chromium", "webkit", "firefox"].includes(engine));
const browser =
  engine === "webkit"
    ? await webkit.launch({ executablePath: webkit.executablePath() })
    : engine === "firefox"
      ? await firefox.launchPersistentContext("", {
          ...mobile,
          isMobile: false,
          executablePath: firefox.executablePath(),
        })
      : await launch();
const context =
  engine === "firefox" ? browser : await browser.newContext(mobile);
const errors = [];
let received = 0,
  device,
  page;
const host = hostConfig(dir).publicKey;
const origin = process.env.TEST_CLIENT || hostConfig(dir).url;
async function tab(installed = true) {
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => (received += payload.length)),
  );
  if (installed)
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "standalone", {
        value: true,
        configurable: true,
      }),
    );
  return p;
}
async function swipe(from, to, y = 365, delta = 1) {
  if (engine !== "chromium") {
    // These engines have no CDP touch driver. Exercise the same handlers
    // with synthetic touch events; native OS gesture priority is untested.
    await page.evaluate(
      ({ from, to, y, delta }) => {
        const target = document.elementFromPoint(from, y);
        for (let i = 0; i <= 6; i++) {
          const pt = {
            identifier: 1,
            clientX: from + ((to - from) * i) / 6,
            clientY: y + (delta * i) / 6,
          };
          const e = new Event(
            !i ? "touchstart" : i === 6 ? "touchend" : "touchmove",
            { bubbles: true, cancelable: true },
          );
          Object.assign(e, {
            touches: i === 6 ? [] : [pt],
            changedTouches: [pt],
          });
          target.dispatchEvent(e);
        }
      },
      { from, to, y, delta },
    );
    return;
  }
  const cdp = await context.newCDPSession(page);
  // Use a 175 ms gesture even when a busy CI host pauses between CDP calls.
  let time = Date.now() / 1000 - 0.2;
  const touch = (type, x, y) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      timestamp: (time += 0.025),
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
  try {
    await touch("touchStart", from, y);
    for (let i = 1; i <= 6; i++)
      await touch(
        "touchMove",
        from + (i * (to - from)) / 6,
        y + (i * delta) / 6,
      );
    await touch("touchEnd");
  } finally {
    await cdp.detach();
  }
}
const check = (selector) =>
  page.locator(selector).first().waitFor({ state: "attached", timeout: 5500 });
const closed = "[data-sidebar-drawer][data-sidebar-collapsed]";
const expanded = "[data-sidebar-drawer]:not([data-sidebar-collapsed])";
const right = "[data-sidebar-drawer][data-rightbar-fullscreen]";
async function records() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("dsh.connect.cache.v1");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      if (!db.objectStoreNames.contains("sealed")) return { total: 0 };
      const store = db.transaction("sealed").objectStore("sealed");
      const keys = store.getAllKeys(),
        rows = store.getAll();
      await new Promise((resolve) => {
        store.transaction.oncomplete = resolve;
      });
      return {
        total: keys.result.length,
        sealed: rows.result.every(
          (r) => r.box instanceof ArrayBuffer && r.iv.length === 12,
        ),
        preview: keys.result.some((k) => k.endsWith("/preview")),
        modules: keys.result.filter((k) => k.includes("/sha256-")).length,
      };
    } finally {
      db.close();
    }
  });
}
async function waitForCache(predicate) {
  const deadline = Date.now() + 6000;
  let result;
  do {
    result = await records();
    if (predicate(result)) return result;
    await delay(80);
  } while (Date.now() < deadline);
  assert.fail(
    "Timed out waiting for encrypted records: " + JSON.stringify(result),
  );
}
try {
  page = await tab(false);
  await page.goto(origin);
  await page.locator("#dsc-start").waitFor();
  await check(closed);
  await swipe(6, 128);
  await check(closed);
  assert.equal(await page.locator("html[data-connect-app]").count(), 0);
  await page.close();
  page = await tab();
  await page.goto(origin);
  await page.locator("html[data-connect-app] #dsc-start").waitFor();
  await check(closed);
  await swipe(6, 128);
  await check(expanded);
  await swipe(180, 24);
  await check(closed);
  await swipe(6, 30, 360, 100);
  await swipe(140, 245);
  // These edge targets own horizontal touch input even inside a PWA.
  for (const kind of ["editor", "scroll"]) {
    await page.evaluate((kind) => {
      const target = document.createElement("div");
      target.id = "test-edge";
      target.style.cssText =
        "position:fixed;z-index:10000;inset:0;overflow:auto";
      if (kind === "editor") target.contentEditable = "true";
      else target.innerHTML = '<div style="width:200vw;height:100%"></div>';
      document.querySelector("[data-sidebar-drawer]").append(target);
    }, kind);
    await swipe(6, 125);
    await check(closed);
    await page.evaluate(() => {
      document.getElementById("test-edge").remove();
      window.getSelection()?.removeAllRanges();
    });
  }
  await check(closed);
  await page.locator("#dsc-start").tap();
  await page.locator("[data-connect-settings]").waitFor();
  await swipe(8, 125);
  await check(closed);
  await page.keyboard.press("Escape");
  console.log(
    "touch: left drawer, close, regular tab, scroll, editor, vertical, interior and modal",
  );
  await page.goto(issue());
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => window.__DSH_CONNECT__.mode("relay"));
  const start = Date.now();
  await page.locator("#dsc-confirm").click();
  await paired(page);
  const cold = received,
    coldTime = Date.now() - start;
  device = await deviceFor(page);
  await dismissIntro(page);
  await page.waitForFunction(
    () =>
      !document.querySelector(
        "[role=dialog]:not([data-shortcut-modal=sidebar])",
      ),
    null,
    { timeout: 10000 },
  );
  await check(closed);
  console.log("First pairing to interactive DSH", {
    receivedBytes: cold,
    elapsedMs: coldTime,
    cache: await records(),
  });
  await swipe(384, 220);
  await check(right);
  await swipe(6, 152);
  await check("[data-sidebar-drawer]:not([data-rightbar-fullscreen])");
  await swipe(8, 123);
  await check(expanded);
  await page.locator("[data-connect-trigger=sidebar]").tap();
  await page.locator("[data-preview-mode]").waitFor();
  assert.equal(
    await page.locator("[data-preview-mode]").inputValue(),
    "recent",
  );
  await page.locator("[data-preview-mode]").selectOption("messages");
  await page.keyboard.press("Escape");
  const prepared = () =>
    page.evaluate(async () => {
      const key = (await caches.keys()).find((k) =>
        k.startsWith("dsh.connect.shell."),
      );
      return key && (await (await caches.open(key)).keys()).length === 4;
    });
  const deadline = Date.now() + 12000;
  while (!(await prepared()) && Date.now() < deadline) await delay(100);
  assert(await prepared(), "missing versioned offline resources");
  const stored = await waitForCache((s) => s.preview);
  assert(stored.sealed && stored.modules > 10 && stored.preview);
  console.log(
    "touch: right sidebar, dismiss, host selector, app shell prepared",
  );
  await page.close();
  await context.setOffline(true);
  page = await tab();
  const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await page.locator("[data-connect-local]").waitFor({ timeout: 20000 });
  await page.locator("[data-conversation-scroll]").waitFor();
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 0);
  assert.equal(
    await page.evaluate(
      () => window.__DSH_CONNECT__.getSnapshot().preview.host,
    ),
    host,
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert(
    await page.evaluate(async () => {
      const names = await caches.keys();
      const keys = (
        await Promise.all(
          names.map(async (name) => (await caches.open(name)).keys()),
        )
      ).flat();
      return (
        keys.length === 4 &&
        keys.every((req) =>
          /^\/(client\.js|dsh\.js|shell\.js|dsh\.css)\?v=[0-9a-f]{20}$/.test(
            req.url.slice(location.origin.length),
          ),
        )
      );
    }),
  );
  console.log(
    "offline restart: only public versioned code cached, no live editor",
  );
  await page.locator("[data-connect-local] button").last().tap();
  await page.locator("[data-connect-settings]").waitFor();
  received = 0;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const choice = await page.evaluate(() => {
    const { open, phase } = window.__DSH_CONNECT__.getSnapshot();
    return { open, phase };
  });
  assert.deepEqual(choice, { open: true, phase: "recovering" });
  assert.equal(received, 0);
  const resumeAt = Date.now();
  await page.keyboard.press("Escape");
  await paired(page);
  console.log("network recovery respected the open host picker");
  const warm = received;
  // The previous document was closed. This includes activating the rest
  // of DSH after offline launch, not just resuming a mounted connection.
  console.log("Offline restart to interactive DSH after closing picker", {
    receivedBytes: warm,
    elapsedMs: Date.now() - resumeAt,
    stagesMs: await page.evaluate(() => {
      const at = (name) =>
        performance.getEntriesByName("dsh-connect:" + name).at(-1)?.startTime;
      return Object.fromEntries(
        ["authorized", "manifest", "modules", "plugins", "live"].map((name) => [
          name,
          Math.round(at(name) - at("dial")),
        ]),
      );
    }),
  });
  if (engine === "chromium" || cold)
    assert(warm < cold * 0.6, "module cache did not lower encrypted traffic");
  assert.equal(await page.locator("[data-connect-local]").count(), 0);
  assert.equal(await deviceFor(page), device);
  await page.evaluate(() => window.__DSH_CONNECT__.previewMode("off"));
  await page.waitForFunction(
    () => window.__DSH_CONNECT__.getSnapshot().previewMode === "off",
  );
  await waitForCache((s) => !s.preview);
  await page.evaluate((id) => window.__DSH_CONNECT__.forget(id), host);
  await page.locator("#dsc-start").waitFor();
  await waitForCache((s) => s.total === 0);
  assert.equal(await deviceFor(page), undefined);
  assert.deepEqual(errors, []);
  console.log("no local history after opt-out, no private cache after removal");
} catch (error) {
  if (!page.isClosed())
    console.log(
      "diagnosis",
      await page
        .evaluate(() => ({
          phase: window.__DSH_CONNECT__?.getSnapshot()?.phase,
          message: window.__DSH_CONNECT__?.getSnapshot()?.message,
          dialogs: document.querySelectorAll("[role=dialog]").length,
          frame: document
            .querySelector("[data-sidebar-drawer]")
            ?.getAttributeNames(),
          preview: !!window.__DSH_CONNECT__?.getSnapshot()?.preview,
        }))
        .catch(() => null),
      errors,
      await records().catch(() => null),
    );
  throw error;
} finally {
  if (!device && !page.isClosed())
    device = await deviceFor(page).catch(() => undefined);
  if (device) command(dir, "revoke", device);
  await browser.close();
}
