// Exercise an incompatible connection, cancellation, and tab ownership in
// a disposable browser profile. No login or project data are required.
import assert from "node:assert/strict";
import {
  launch,
  dir,
  issue,
  mobile,
  hostConfig,
  paired,
  revoke,
  deviceFor,
  command,
} from "./browser.js";
const browser = await launch();
const context = await browser.newContext(mobile);
const page = await context.newPage();
const host = hostConfig(dir).publicKey;
let device,
  navigations = 0;
const errors = [];
page.on("pageerror", (err) => errors.push(err.name));
page.on("request", (req) => {
  if (req.isNavigationRequest()) navigations++;
});
try {
  const link = issue();
  await page.goto(link, { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  // Only the test browser's advertised release is changed. The running
  // host and its actual installed version are left untouched.
  const commit = await page.evaluate(() => {
    const release = window.__DSH_BOOT__.release;
    const current = release.commit;
    release.commit = "test-mismatch";
    window.testRoot = document.querySelector("#root").firstElementChild;
    return current;
  });
  await page.locator("#dsc-confirm").click();
  await page
    .getByText(/DSH 版本在兼容范围内/)
    .first()
    .waitFor({ timeout: 35000 });
  assert.equal(await page.locator("[data-composer-input]").count(), 0);
  device = await deviceFor(page);
  assert(device);
  await page.evaluate(
    (commit) => (window.__DSH_BOOT__.release.commit = commit),
    commit,
  );
  console.log(
    "incompatible release returned to the same shell and kept the pairing",
  );
  const started = page.waitForRequest((r) => r.url().includes("/plugins/??"), {
    timeout: 35000,
  });
  await page.locator(".dsc-empty").click();
  await started;
  await page.evaluate(() => window.__DSH_CONNECT__.stop());
  await page.waitForFunction(
    () => window.__DSH_CONNECT__.getSnapshot().phase === "idle",
  );
  await page.evaluate((host) => window.__DSH_CONNECT__.choose(host), host);
  await paired(page);
  assert.equal(await deviceFor(page), device);
  console.log("cancelled module loading and recovered on the same document");
  const base = await page.evaluate(() => document.baseURI);
  const peer = await context.newPage();
  await peer.goto(new URL(link).origin + "/#host=" + "0".repeat(64));
  await peer.waitForFunction(
    () => navigator.serviceWorker.controller && window.__DSH_CONNECT__,
  );
  const response = await peer.evaluate(
    async (base) => (await fetch(new URL("api/expired", base))).status,
    base,
  );
  assert.equal(response, 410);
  assert.equal(
    await peer.evaluate(() => window.__DSH_CONNECT__.getSnapshot().phase),
    "idle",
  );
  await page.evaluate(() =>
    localStorage.setItem("dsh.conversation.test", "draft"),
  );
  // Keep a response in its decoder after the HTTP headers arrive. Removing
  // the host in another tab must cancel it before its DSH services disappear.
  await page.evaluate(async () => {
    const original = window.fetch;
    const old = window.__DSH_TRANSPORT__;
    const reading = Promise.withResolvers();
    window.fetch = async (url, init) => {
      if (!url.endsWith("/api/fixture/decode")) return original(url, init);
      const response = Response.json({
        type: "server-response",
        rpcId: JSON.parse(init.body).rpcId,
        result: { ok: true, value: null },
      });
      const decode = response.json.bind(response);
      response.json = async () => {
        reading.resolve();
        await new Promise((resolve) =>
          init.signal.addEventListener("abort", resolve, { once: true }),
        );
        await new Promise((resolve) => setTimeout(resolve, 35));
        return decode();
      };
      return response;
    };
    try {
      window.testDecoding = old.rpc.call("/api", "fixture/decode", {}).then(
        () => "old response accepted",
        (error) => [error.name, old === window.__DSH_TRANSPORT__],
      );
      await reading.promise;
    } finally {
      window.fetch = original;
    }
  });
  await peer.evaluate((host) => window.__DSH_CONNECT__.forget(host), host);
  await page.waitForFunction(
    () =>
      window.__DSH_CONNECT__.getSnapshot().phase === "idle" &&
      !document.querySelector("#root").inert &&
      !document.baseURI.includes("/_dsh/"),
  );
  await page.locator("#dsc-start").waitFor();
  assert.deepEqual(await page.evaluate(() => window.testDecoding), [
    "AbortError",
    true,
  ]);
  console.log("cancelled a delayed RPC body before releasing the old context");
  assert.equal(
    await page.evaluate(
      () =>
        window.testRoot === document.querySelector("#root").firstElementChild,
    ),
    true,
  );
  assert.equal(
    await page.evaluate(() =>
      Object.keys(localStorage).some((k) =>
        k.endsWith(".dsh.conversation.test"),
      ),
    ),
    false,
  );
  assert.equal(await deviceFor(page), undefined);
  assert.equal(navigations, 1);
  assert.deepEqual(errors, []);
  console.log("tab-scoped gateway and cross-tab removal verified");
} finally {
  try {
    if (device) command(dir, "revoke", device);
    else await revoke(page);
  } finally {
    await browser.close();
  }
}
