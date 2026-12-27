import {
  launch,
  mobile,
  dir,
  issue,
  paired,
  deviceFor,
  command,
  revoke,
} from "./scripts/browser.js";
import assert from "node:assert/strict";
const browser = await launch();
const page = await browser.newPage(mobile);
let trace;
const errors = [];
page.on("pageerror", (err) => errors.push(err.name));
page.on("response", (res) => {
  if (res.status() >= 500) errors.push(res.status());
});
await page.addInitScript(() => {
  // Collect counts only. No payloads, tokens or message contents are logged.
  const counts = (window.testActivity = { sent: 0, incoming: 0, requests: 0 });
  const dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (e) {
    if (
      this.readyState === 1 &&
      e.type === "message" &&
      typeof e.data === "string" &&
      !(this instanceof WebSocket)
    )
      counts.incoming++;
    return dispatch.call(this, e);
  };
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (...args) {
    if (args[0]?.t === "data") counts.sent++;
    return post.apply(this, args);
  };
  const http = window.fetch;
  window.fetch = async (...args) => {
    const r = await http(...args);
    if (r.ok && r.url.includes("/api/")) counts.requests++;
    return r;
  };
});
try {
  const link = issue();
  async function accept(tab) {
    await tab.goto(link, { waitUntil: "domcontentloaded" });
    await tab.locator("#dsc-confirm").waitFor();
    assert.equal(new URL(tab.url()).hash, "");
    assert.equal(await tab.locator("iframe").count(), 0);
    await tab.locator("#dsc-confirm").click();
  }
  await accept(page);
  const app = await paired(page);
  await app.waitForFunction(
    () => testActivity.sent && testActivity.incoming && testActivity.requests,
    null,
    { timeout: 42000 },
  );
  trace = await app.evaluate(() => testActivity);
  console.log("gateway and API", trace);
  const device = await deviceFor(page);
  const replay = await browser.newPage(mobile);
  await accept(replay);
  await replay
    .locator(".dsc-empty [role=status]")
    .filter({ hasText: /已使用|撤销/ })
    .waitFor({ timeout: 35000 });
  await replay.close();
  console.log("one-time invitation rejected on replay");
  // Simulate a browser upgraded from 0.2, where this key was absent.
  await page.evaluate(() => localStorage.removeItem("dsh.connect.last"));
  await page.reload();
  await paired(page);
  assert.equal(await deviceFor(page), device);
  console.log("existing v1 pairing reconnected without manual host selection");
  // Hold a browser request in flight without contacting another endpoint.
  // Revocation must cancel it even if the calling module has no abort signal.
  await page.evaluate(() => {
    const original = window.fetch;
    try {
      window.fetch = (_url, init) =>
        new Promise((resolve, reject) => {
          const signal = init?.signal;
          if (!signal || signal.aborted) return resolve("missing live signal");
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        });
      window.testHeldRequest = window.__DSH_TRANSPORT__
        .fetch("api/test-held-request")
        .catch((e) => e.name);
    } finally {
      window.fetch = original;
    }
  });
  command(dir, "revoke", device);
  await page.locator("#dsc-start").waitFor({ timeout: 11000 });
  assert.equal(
    await page.evaluate(() =>
      Promise.race([
        window.testHeldRequest,
        new Promise((resolve) => setTimeout(() => resolve("timeout"), 2000)),
      ]),
    ),
    "AbortError",
  );
  console.log("revocation cancelled in-flight HTTP");
  await page.locator(".dsc-empty").click();
  await page
    .locator(".dsc-empty [role=status]")
    .filter({ hasText: /已使用|撤销/ })
    .waitFor({ timeout: 32000 });
  console.log("revocation terminated connection and denied the next handshake");
  assert.deepEqual(errors, []);
} finally {
  await revoke(page);
  await browser.close();
}
