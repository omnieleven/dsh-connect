import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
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
  waitForResult,
} from "./chats.js";
let page, device;
const position = () => seat(page);
const log = () => page.locator("[data-connect-local]");
const ready = async () => {
  await paired(page);
  await page
    .locator("[data-message-bubble]")
    .first()
    .waitFor({ timeout: 20000 });
  await page.waitForTimeout(650);
};
async function offline() {
  await page.close();
  await context.setOffline(true);
  page = await tab();
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await log().waitFor({ timeout: 18000 });
  await page.waitForFunction(
    () => performance.getEntriesByName("dsh-connect:cache-position").length > 0,
  );
  await page.waitForTimeout(420);
  const chat = page.locator("[data-conversation-scroll]");
  assert.equal(await chat.count(), 1);
  assert(
    await page.evaluate(() => {
      window.offlineScroll = document.querySelector(
        "[data-conversation-scroll]",
      );
      window.offlineSessions = dshTest.get("sessions");
      return (
        !!offlineScroll.closest("[data-conversation-session]") &&
        !!offlineScroll.querySelector("[data-chat-anchor-key]")
      );
    }),
  );
  // DSH owns its persisted draft and the hidden editor. It must never
  // appear in the visible transcript or in the encrypted display rows.
  const text =
    (await chat.innerText()) +
    (await chat.locator("[data-chat-flow]").first().textContent()) +
    (await page.evaluate(() =>
      JSON.stringify(
        dshTest
          .get("sessions")
          .binding(
            offlineScroll.closest("[data-conversation-session]").dataset
              .conversationSession,
          )
          .eventSource.getSnapshot().entries,
      ),
    ));
  assert(!text.includes("PRIVATE_THOUGHT") && !text.includes("DRAFT_ONLY"));
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 0);
}
async function online() {
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}
try {
  page = await tab();
  await page.goto(issue(), { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => {
    window.__DSH_CONNECT__.mode("relay");
    window.__DSH_CONNECT__.previewMode("resume");
  });
  await page.locator("#dsc-confirm").click();
  await paired(page);
  device = await deviceFor(page);
  await dismissIntro(page);
  await sample(page);
  await page.waitForTimeout(900);
  const input = page
    .locator("[data-composer-input][contenteditable=true]")
    .first();
  await input.focus();
  await page.keyboard.insertText("DRAFT_ONLY");
  await page.evaluate(() => {
    window.testScroller = document.querySelector("[data-conversation-scroll]");
    window.testEditor = document.querySelector("[data-composer-input]");
    window.testSessions = dshTest.get("sessions");
    window.testGeneration = dshTest
      .get("connection")
      .generation.getSnapshot().id;
    testEditor.blur();
    testScroller.scrollTop = 1390;
  });
  await page.waitForTimeout(840);
  const saved = await position();
  assert(saved.rows > 10 && saved.key);
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await page.waitForFunction(
    () => performance.getEntriesByName("dsh-connect:pong").length > 0,
    null,
    { timeout: 7000 },
  );
  assert(
    await page.evaluate(
      () =>
        dshTest.get("connection").generation.getSnapshot().id ===
        testGeneration,
    ),
  );
  await page.evaluate(() => window.dshTestLink.close());
  await page.waitForFunction(
    () =>
      window.__DSH_CONNECT__.getSnapshot().phase === "connected" &&
      dshTest.get("connection").generation.getSnapshot()?.id > testGeneration,
    null,
    { timeout: 25000 },
  );
  await page.waitForFunction(
    () => performance.getEntriesByName("dsh-connect:history-delta").length > 0,
    null,
    { timeout: 12000 },
  );
  // These durations measure one still-mounted workspace. DNS, network and
  // device speed all matter. Never treat them as a cold-start guarantee.
  console.log(
    "Live recovery after transport loss (ms)",
    await page.evaluate(() => {
      const time = (stage) =>
        performance.getEntriesByName("dsh-connect:" + stage).at(-1)?.startTime;
      return Object.fromEntries(
        ["dial", "authorized", "resumed", "history-delta"].map((name) => [
          name,
          Math.round(time(name) - time("link-lost")),
        ]),
      );
    }),
  );
  await page.waitForTimeout(850);
  assert(
    await page.evaluate(
      () =>
        testScroller === document.querySelector("[data-conversation-scroll]") &&
        testEditor === document.querySelector("[data-composer-input]") &&
        testSessions === dshTest.get("sessions"),
    ),
  );
  assert((await input.innerText()).includes("DRAFT_ONLY"));
  same(saved, await position());
  // A delayed live link can still win. Hold both carriers long enough for
  // the parallel attempt, then release the authenticated original first.
  await page.evaluate(() => {
    window.wakeTest = () => {
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    };
    window.oldWire = dshTestLink;
    window.beforeProbe = dshTest.get("connection").generation.getSnapshot();
    window.holdNext = true;
    oldWire.held = [];
    wakeTest();
  });
  await page.waitForFunction(
    () =>
      dshTestLink !== oldWire &&
      oldWire.held.length > 0 &&
      dshTestLink.held?.length > 0,
    null,
    { timeout: 6000 },
  );
  await page.evaluate(() => {
    window.holdNext = false;
    window.spareWire = dshTestLink;
    oldWire.releaseFrames();
    spareWire.releaseFrames();
  });
  await page.waitForFunction(
    () =>
      spareWire.readyState === 3 &&
      performance.getEntriesByName("dsh-connect:probe-kept").length === 1,
    null,
    { timeout: 7000 },
  );
  assert(
    await page.evaluate(
      () =>
        oldWire.readyState === 1 &&
        __DSH_CONNECT__.getSnapshot().phase === "connected" &&
        dshTest.get("connection").generation.getSnapshot() === beforeProbe,
    ),
  );
  // If the old wire never answers, only the proved replacement may carry
  // DSH subscriptions. Late packets on the retired wire cannot reach them.
  await page.evaluate(() => {
    oldWire.held = [];
    wakeTest();
  });
  await page.waitForFunction(
    () =>
      performance.getEntriesByName("dsh-connect:probe-replaced").length === 1 &&
      __DSH_CONNECT__.getSnapshot().phase === "connected" &&
      performance.getEntriesByName("dsh-connect:history-delta").length >= 2,
    null,
    { timeout: 13000 },
  );
  await page.evaluate(() => oldWire.releaseFrames());
  await page.waitForTimeout(550);
  assert(
    await page.evaluate(
      () =>
        oldWire.readyState === 3 &&
        dshTestLink.readyState === 1 &&
        dshTest.get("connection").generation.getSnapshot().id >
          beforeProbe.id &&
        testScroller === document.querySelector("[data-conversation-scroll]") &&
        testEditor === document.querySelector("[data-composer-input]"),
    ),
  );
  assert((await input.innerText()).includes("DRAFT_ONLY"));
  same(saved, await position());
  console.log(
    "delayed original and silent original both selected a single authenticated carrier",
  );
  console.log(
    "same live editor, draft, session store, cursor and scroll after carrier replacement",
  );
  // CLOSING may be reported several seconds before a close event. An
  // attempted edit must be blocked immediately. Without any user action
  // the visible window must also retire that carrier on its own.
  for (const inputEvent of [true, false]) {
    const paused = await page.evaluate((inputEvent) => {
      window.testStart = performance.now();
      window.badPipe = dshTestLink;
      badPipe.pendingClose = true;
      if (!inputEvent) return true;
      return (
        !testEditor.dispatchEvent(
          new InputEvent("beforeinput", {
            bubbles: true,
            cancelable: true,
            data: "CANCELLED",
          }),
        ) && __DSH_CONNECT__.getSnapshot().phase === "recovering"
      );
    }, inputEvent);
    assert(paused);
    await page.waitForFunction(
      () =>
        performance.getEntriesByName("dsh-connect:link-lost").at(-1)
          ?.startTime >= testStart,
      null,
      { timeout: 3200 },
    );
    await page.waitForFunction(
      () =>
        dshTestLink !== badPipe &&
        __DSH_CONNECT__.getSnapshot().phase === "connected" &&
        performance.getEntriesByName("dsh-connect:history-delta").at(-1)
          ?.startTime >= testStart,
      null,
      { timeout: 16000 },
    );
    assert(
      await page.evaluate(
        () =>
          testEditor === document.querySelector("[data-composer-input]") &&
          testScroller === document.querySelector("[data-conversation-scroll]"),
      ),
    );
    assert((await input.innerText()).includes("DRAFT_ONLY"));
    same(saved, await position());
  }
  console.log(
    "CLOSING without an event recovered on input and from the visible page's local check",
  );
  // A genuinely silent open link also recovers using the existing encrypted
  // heartbeat, without an offline event, a focus change or any interaction.
  await page.evaluate(() => {
    window.testStart = performance.now();
    window.badPipe = dshTestLink;
    badPipe.held = [];
  });
  await page.waitForFunction(
    () =>
      performance.getEntriesByName("dsh-connect:probe-replaced").at(-1)
        ?.startTime >= testStart &&
      __DSH_CONNECT__.getSnapshot().phase === "connected" &&
      performance.getEntriesByName("dsh-connect:history-delta").at(-1)
        ?.startTime >= testStart,
    null,
    { timeout: 41000 },
  );
  await page.evaluate(() => badPipe.releaseFrames());
  assert((await input.innerText()).includes("DRAFT_ONLY"));
  same(saved, await position());
  console.log(
    "silent foreground socket recovered after an unanswered heartbeat without a wake event",
  );

  // Lose the browser network and continue reading in the actual mounted
  // conversation. A later process loss must not roll back this adjustment.
  await context.setOffline(true);
  await page.evaluate(() => {
    // Engine implementations differ on whether offline emulation also
    // closes already established sockets. Force only that physical event.
    if (__DSH_CONNECT__.getSnapshot().phase === "connected")
      dshTestLink.close();
  });
  await page.waitForFunction(
    () => __DSH_CONNECT__.getSnapshot().phase === "recovering",
    null,
    { timeout: 8000 },
  );
  const blocked = await page.evaluate(() => {
    testScroller.scrollTop += 365;
    return !testEditor.dispatchEvent(
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        data: "DO_NOT_SEND",
      }),
    );
  });
  assert(blocked);
  await page.waitForTimeout(800);
  const moved = await position();
  assert.notEqual(saved.key, moved.key);
  assert(
    await page.evaluate(
      () => testEditor === document.querySelector("[data-composer-input]"),
    ),
  );
  await offline();
  same(moved, await position());
  console.log("offline scroll in the live workspace survived a new document");
  await page
    .locator("[data-conversation-scroll]")
    .evaluate((el) => (el.scrollTop += 411));
  await page.waitForTimeout(690);
  const advanced = await position();
  assert.notEqual(advanced.key, moved.key);
  await offline();
  same(advanced, await position());
  await online();
  await ready();
  assert(
    await page.evaluate(
      () =>
        offlineScroll ===
          document.querySelector("[data-conversation-scroll]") &&
        offlineSessions === dshTest.get("sessions"),
    ),
  );
  assert.equal(await log().count(), 0);
  assert(
    (
      await page.locator("[data-composer-input]:visible").first().innerText()
    ).includes("DRAFT_ONLY"),
  );
  assert.equal(await deviceFor(page), device);

  same(advanced, await position());
  assert(
    await page.evaluate(
      () => performance.getEntriesByName("dsh-connect:text-delta").length > 0,
    ),
  );
  console.log(
    "encrypted offline reading, updated position, live handoff and text delta",
  );
  await offline();
  command(dir, "revoke", device);
  device = undefined;
  await online();
  await page.waitForFunction(
    () => window.__DSH_CONNECT__.getSnapshot().message === "refused",
    null,
    { timeout: 18000 },
  );
  await log().waitFor({ state: "detached" });
  await waitForResult(
    page,
    async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("dsh.connect.cache.v1");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const read = db.transaction("sealed").objectStore("sealed").count();
        await new Promise((resolve, reject) => {
          read.transaction.oncomplete = resolve;
          read.transaction.onabort = () => reject(read.transaction.error);
        });
        return read.result === 0;
      } finally {
        db.close();
      }
    },
    null,
    { timeout: 6000, message: "Encrypted records remained after revocation" },
  );
  assert.deepEqual(errors, []);
  console.log(
    "revoked while offline: native conversation cleared and encrypted records removed",
  );
} finally {
  if (device) command(dir, "revoke", device);
  await browser.close();
}
