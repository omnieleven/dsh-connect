// Temporary data only. Access two chats out of seven before going offline.
import assert from "node:assert/strict";
import {
  dir,
  issue,
  paired,
  deviceFor,
  dismissIntro,
  command,
} from "./browser.js";
import {
  browser,
  context,
  tab,
  errors,
  origin,
  sample,
  seat,
  same,
} from "./chats.js";
let page, device;
const title = ["山路上的日出", "沿海旅行计划", "未打开的笔记"];
const bodies = ["山路正文", "沿海正文", "笔记正文"];
const row = (n) =>
  page.locator('[data-row-key^="session:"]').filter({ hasText: title[n] });
const chat = () => page.locator("[data-conversation-scroll]");
const status = () => page.locator("[data-connect-local]");
const live = async (n) => {
  await paired(page);
  await chat()
    .getByText(bodies[n], { exact: false })
    .first()
    .waitFor({ timeout: 15000 });
  await page.waitForTimeout(840);
};
async function drawer() {
  await page.locator("[data-sidebar-opener]").first().tap({ timeout: 9000 });
  await page
    .locator("[data-sidebar-drawer]:not([data-sidebar-collapsed])")
    .waitFor({ timeout: 6000 });
  await page.waitForTimeout(250);
  // DSH initially shows a limited number of rows per workspace. Expand
  // using the real navigation button, including when the transport is down.
  const more = page
    .locator('[data-row-key^="overflow:"][aria-expanded="false"]')
    .first();
  for (let i = 0; i < 10 && (await more.isVisible()); i++) {
    await more.tap({ timeout: 5500 });
    await page.waitForTimeout(250);
  }
}
async function select(n) {
  await row(n).tap({ timeout: 4500 });
  await page
    .locator("[data-sidebar-drawer][data-sidebar-collapsed]")
    .waitFor({ timeout: 7000 });
}
async function offline(n, evict = false) {
  if (evict) {
    // Simulate a browser which discards Cache Storage on tab close. Only
    // the four public startup files have a second, verified local copy.
    const backedUp = () =>
      page.evaluate(async () => {
        const key = (await caches.keys()).find((k) =>
          k.startsWith("dsh.connect.shell."),
        );
        if (!key) return false;
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open("dsh.connect.static.v1");
          req.onsuccess = () => resolve(req.result);
          req.onupgradeneeded = () => req.transaction.abort();
          req.onerror = () => reject(req.error);
        }).catch(() => null);
        if (!db) return false;
        try {
          const count = db
            .transaction("public")
            .objectStore("public")
            .count(key.split(".").at(-1));
          return await new Promise((resolve) => {
            count.onsuccess = () => resolve(count.result === 1);
          });
        } finally {
          db.close();
        }
      });
    const deadline = Date.now() + 18000;
    while (!(await backedUp())) {
      assert(Date.now() < deadline, "missing public backup");
      await page.waitForTimeout(200);
    }
    await page.evaluate(async () => {
      for (const key of await caches.keys())
        if (key.startsWith("dsh.connect.shell.")) await caches.delete(key);
    });
  }
  await page.close();
  await context.setOffline(true);
  page = await tab();
  if (evict) {
    // WebKit can report a failed Resource Load on the first local
    // module request when the previous page's process is retiring.
    await page.addInitScript(() => {
      const append = HTMLHeadElement.prototype.append;
      const loads = (window.nativeLoads = []);
      HTMLHeadElement.prototype.append = function (...nodes) {
        const el = nodes[0];
        if (el?.src?.endsWith("/plugins/connect-initial.js")) {
          loads.push([el.src, el.integrity]);
          if (loads.length === 1) {
            queueMicrotask(() => el.dispatchEvent(new Event("error")));
            return;
          }
        }
        return append.apply(this, nodes);
      };
    });
  }
  const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await status().waitFor({ timeout: 26000 });
  await shows(n);
  if (evict) {
    const attempts = await page.evaluate(() => window.nativeLoads);
    assert(attempts.length >= 2 && attempts.length <= 3);
    assert.match(attempts[0][1], /^sha256-/);
    for (const attempt of attempts) assert.deepEqual(attempt, attempts[0]);
  }
}
async function shows(n, missing = n === 2) {
  await page.waitForFunction(
    (title) => {
      const s = dshTest.get("sessions").list.getSnapshot();
      return Object.values(s.byId).some(
        (r) => r.title === title && r.retainedBy?.mainView,
      );
    },
    title[n],
    { timeout: 6000 },
  );
  if (!missing)
    await chat()
      .getByText(bodies[n], { exact: false })
      .first()
      .waitFor({ timeout: 6500 });
  await page.waitForTimeout(430);
  assert.equal(await status().count(), 1);
  assert.equal(await chat().count(), 1);
  assert.equal(await page.locator("#dsc-start,iframe#dsh").count(), 0);
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 0);
  const text = await chat().innerText();
  assert(!text.includes("PRIVATE_THOUGHT"));
  for (let i = 0; i < bodies.length; i++)
    assert.equal(text.includes(bodies[i]), i === n && !missing);
  assert.equal(
    await page.locator("html[data-connect-missing]").count(),
    +missing,
  );
  assert.equal(await page.locator("[data-connect-empty]").count(), +missing);
}
async function online(n, interrupt = false, held = interrupt) {
  await page.evaluate((interrupt) => {
    window.offlineScroll = document.querySelector("[data-conversation-scroll]");
    window.offlineSessions = dshTest.get("sessions");
    if (interrupt) {
      // Interrupt the first proved carrier after receipt of its manifest,
      // before the rest of the application can finish loading.
      const observer = new PerformanceObserver((list) => {
        if (!list.getEntries().some((e) => e.name === "dsh-connect:manifest"))
          return;
        observer.disconnect();
        window.testInterrupted = true;
        dshTestLink.close();
      });
      observer.observe({ entryTypes: ["mark"] });
    }
  }, interrupt);
  if (held) {
    await page.evaluate(() => {
      window.holdNext = false;
      dshTestLink.releaseFrames();
    });
  } else {
    await context.setOffline(false);
    await page.evaluate(() => dispatchEvent(new Event("online")));
  }
  await live(n);
  if (interrupt)
    assert(
      await page.evaluate(
        () =>
          window.testInterrupted &&
          performance.getEntriesByName("dsh-connect:manifest").length >= 2,
      ),
    );
  assert.equal(await status().count(), 0);
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 1);
  assert(
    await page.evaluate(
      () =>
        offlineScroll ===
          document.querySelector("[data-conversation-scroll]") &&
        offlineSessions === dshTest.get("sessions"),
    ),
  );
}
async function scroll(top) {
  await chat().evaluate((el, top) => (el.scrollTop = top), top);
  await page.waitForTimeout(620);
  return seat(page);
}
try {
  page = await tab();
  await page.goto(issue(), { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => {
    __DSH_CONNECT__.mode("relay");
    __DSH_CONNECT__.previewMode("resume");
  });
  await page.locator("#dsc-confirm").click();
  await paired(page);
  device = await deviceFor(page);
  await dismissIntro(page);
  for (let i = 0; i < 4; i++)
    await sample(page, 1, "时间表" + i, "行程" + i, false);
  for (const n of [2, 0, 1]) await sample(page, 7, title[n], bodies[n], false);
  await drawer();
  await select(0);
  await live(0);
  const first = await scroll(1170);
  await drawer();
  await select(1);
  await live(1);
  const second = await scroll(830);
  await offline(1, true);
  same(second, await seat(page));
  await drawer();
  for (let i = 0; i < 3; i++) {
    assert.equal(await row(i).count(), 1);
    assert.equal(
      await row(i).locator("[data-available]").getAttribute("data-available"),
      String(i !== 2),
    );
  }
  await select(0);
  await shows(0);
  same(first, await seat(page));
  const moved = await scroll(1390);
  assert(moved.distance > 16, "leave the tail before testing an anchor");
  await drawer();
  await select(2);
  await shows(2);
  await drawer();
  await select(0);
  await shows(0);
  same(moved, await seat(page));
  await offline(0);
  same(moved, await seat(page));
  await online(0);
  same(moved, await seat(page));
  console.log(
    "native histories survived cache eviction, offline selection, scrolling, reload and authentication",
  );
  // Lose a live transport while keeping the full DSH UI in memory.
  await context.setOffline(true);
  await page.evaluate(() => {
    if (__DSH_CONNECT__.getSnapshot().phase === "connected")
      dshTestLink.close();
    dispatchEvent(new Event("offline"));
  });
  await page.waitForFunction(
    () => __DSH_CONNECT__.getSnapshot().phase === "recovering",
    null,
    { timeout: 12000 },
  );
  await drawer();
  await select(1);
  await shows(1);
  same(second, await seat(page));
  await online(1);
  same(second, await seat(page));
  console.log("a backgrounded live tab can also select a different local chat");

  await offline(1);
  // Browsers can restore two copies on startup. Keep the first one offline
  // while the reader chooses a different chat in a new window.
  const earlier = page;
  await earlier.evaluate(() =>
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => false,
    }),
  );
  page = await tab();
  const restored = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(restored.status(), 200);
  await status().waitFor({ timeout: 26000 });
  await shows(1);
  same(second, await seat(page));
  await drawer();
  await select(0);
  await shows(0);
  same(moved, await seat(page));
  const later = page;
  page = earlier;
  await page.bringToFront();
  await drawer();
  await select(0);
  await shows(0);
  await drawer();
  await select(1);
  await shows(1);
  // An explicit return to an older window must let it save again.
  page = await tab();
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await status().waitFor({ timeout: 26000 });
  await shows(1);
  same(second, await seat(page));
  await page.close();
  page = later;
  await page.bringToFront();
  await drawer();
  await select(1);
  await shows(1);
  console.log("active reading can move back and forth across offline windows");
  // The network returns, but the host is still authenticating. Navigate
  // the real drawer before allowing a single response through. The last
  // choice must survive the failed first carrier and the second handshake.
  await page.evaluate(() => {
    window.holdNext = true;
  });
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await page.waitForFunction(() => window.dshTestLink?.held?.length > 0, null, {
    timeout: 10000,
  });
  await drawer();
  await select(0);
  await shows(0);
  same(moved, await seat(page));
  await drawer();
  await select(2);
  await shows(2);
  await online(2, true);
  console.log(
    "an uncached selection fetched its own body on reconnect in the same DSH view",
  );

  // The late handshake must never replace the active tab's saved selection.
  // Foreground the earlier document without selecting or scrolling anything.
  await earlier.bringToFront();
  await earlier.evaluate(() => {
    delete navigator.onLine;
    dispatchEvent(new Event("online"));
  });
  await paired(earlier);
  await earlier
    .locator("[data-conversation-scroll]")
    .getByText(bodies[1], { exact: false })
    .first()
    .waitFor({ timeout: 15000 });
  await earlier.waitForTimeout(840);
  await earlier.close();

  // A normal launch reports online even when the host is slow. Hold its
  // very first response and check the first displayed UI, not just the final
  // DOM. The previously missing chat should now be available locally.
  await page.close();
  page = await tab();
  await page.addInitScript(() => {
    window.holdNext = true;
    window.firstSurface = null;
    function check() {
      const visible = (selector) =>
        document.querySelector(selector)?.getBoundingClientRect().height > 0;
      if (visible("#dsc-start")) window.firstSurface = "welcome";
      else if (visible("[data-conversation-scroll] [data-message-bubble]")) {
        window.firstSurface = "conversation";
        window.firstChatAt = Math.round(performance.now());
      } else requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  });
  const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await page.waitForFunction(
    () => window.firstSurface && window.dshTestLink?.held?.length,
    null,
    { timeout: 18000 },
  );
  await shows(2, false);
  console.log(
    "Launch to cached conversation before any response (ms)",
    await page.evaluate(() => window.firstChatAt),
  );
  assert.deepEqual(
    await page.evaluate(() => [
      navigator.onLine,
      firstSurface,
      performance.getEntriesByName("dsh-connect:authorized").length,
    ]),
    [true, "conversation", 0],
  );
  console.log("a passive tab connecting later kept the active tab's choice");
  await drawer();
  await select(0);
  await shows(0);
  same(moved, await seat(page));
  await online(0, false, true);
  same(moved, await seat(page));
  assert.deepEqual(errors, []);
  console.log(
    "normal online launch showed cached DSH first and switched chats before the first host reply",
  );
} finally {
  if (device) command(dir, "revoke", device);
  await browser.close();
}
