// Exercise the real owner UI, the DSH language preference and one suspended
// WebSocket in an isolated DSH profile. No personal profile is required.
import assert from "node:assert/strict";
import {
  launch,
  dir,
  ownerURL,
  openHosts,
  openSettings,
  paired,
  dismissIntro,
  issue,
  revoke,
  deviceFor,
  command,
} from "./browser.js";

const browser = await launch();
const options = { viewport: { width: 1280, height: 850 }, locale: "en-US" };
const owner = await browser.newPage(options);
const web = await browser.newPage(options);
const errors = [];
for (const p of [owner, web]) {
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(e.name));
}
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).first();
const close = async (p) => {
  await p.keyboard.press("Escape");
  await p.locator("[data-connect-settings]").waitFor({ state: "hidden" });
};
const background = (hidden) =>
  web.evaluate((value) => {
    Object.defineProperty(document, "hidden", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
const status = (phase) =>
  web.waitForFunction(
    (phase) => window.__DSH_CONNECT__.getSnapshot().phase === phase,
    phase,
  );
let navigations = 0;
web.on("request", (req) => {
  if (req.isNavigationRequest()) navigations++;
});
await web.addInitScript(() => {
  Object.defineProperty(navigator, "standalone", { value: true });
  const Original = window.WebSocket;
  window.testSockets = [];
  window.WebSocket = class extends Original {
    constructor(...args) {
      super(...args);
      if (new URL(this.url).pathname.startsWith("/v1/join/"))
        window.testSockets.push(this);
    }
  };
});
try {
  await owner.goto(ownerURL(dir), { waitUntil: "domcontentloaded" });
  await owner
    .locator("[data-connect-trigger=sidebar]")
    .waitFor({ timeout: 45000 });
  await dismissIntro(owner);
  await openSettings(owner);
  await button(owner, "Create invite").click();
  await owner.getByAltText("Single-use invitation QR code").waitFor();
  await button(owner, "Revoke invite").click();
  await button(owner, "Create invite").waitFor();
  assert.equal(await owner.locator(".dsc-qr img").count(), 0);
  await close(owner);
  console.log("English owner UI issued and revoked an unused invite");

  await web.goto(issue(), { waitUntil: "domcontentloaded" });
  await web.locator("#dsc-confirm").waitFor();
  assert.equal(
    await web.getByRole("combobox", { name: "Connection" }).count(),
    0,
  );
  // Pin this transport fixture only. The default UI has no mode selector.
  await web.evaluate(() => window.__DSH_CONNECT__.mode("relay"));
  await button(web, "Confirm pairing").click();
  await paired(web);
  await dismissIntro(web);
  const device = await deviceFor(web);
  const original = await web.evaluate(() => document.baseURI);
  const composer = web
    .locator("[data-composer-input][contenteditable=true]")
    .first();
  const draft = "Preserve this text";
  await composer.click();
  await web.keyboard.insertText(draft);
  await web.waitForFunction(
    (text) =>
      Object.keys(localStorage).some(
        (k) =>
          k.startsWith("dsh.conversation.") &&
          localStorage.getItem(k)?.includes(text),
      ),
    draft,
  );
  await openHosts(web);
  await web
    .getByText("Relay · End-to-end encrypted", { exact: true })
    .waitFor();
  assert.equal(await web.locator("[data-connect-settings=sharing]").count(), 0);
  await owner.locator('[data-slot="sidebar.settings"] button').first().click();
  await owner.getByText("Settings", { exact: true }).last().click();
  const switchLanguage = async (from, to, lang, copy) => {
    await button(owner, from).click();
    await owner.getByText(to, { exact: true }).last().click();
    for (const p of [owner, web])
      await p.waitForFunction(
        (lang) => document.documentElement.lang === lang,
        lang,
      );
    await web.getByText(copy, { exact: true }).waitFor();
    assert.equal(await web.evaluate(() => document.baseURI), original);
    assert.equal(
      await web.evaluate(() => window.__DSH_CONNECT__.getSnapshot().updated),
      false,
    );
  };
  await switchLanguage("English", "中文", "zh-CN", "中继 · 端到端加密");
  await switchLanguage("中文", "English", "en", "Relay · End-to-end encrypted");
  await close(web);
  assert((await composer.innerText()).includes(draft));
  console.log(
    "DSH language changes updated both UIs live and preserved the draft and session",
  );

  await background(true);
  await background(false);
  await web.waitForFunction(() => window.testSockets.length === 1);
  assert.equal(await web.evaluate(() => document.baseURI), original);
  await background(true);
  await web.evaluate(() => window.testSockets[0].close());
  await status("recovering");
  await background(false);
  await paired(web);
  assert.equal(await deviceFor(web), device);
  assert.equal(await web.evaluate(() => window.testSockets.length), 2);
  assert.equal(await web.evaluate(() => document.baseURI), original);
  await web.waitForFunction(
    (text) =>
      document
        .querySelector("[data-composer-input]")
        ?.textContent.includes(text),
    draft,
  );
  console.log(
    "healthy wake retained the connection, dropped background socket resumed once",
  );
  await background(true);
  command(dir, "revoke", device);
  await status("idle");
  assert.equal(
    await web.evaluate(() => window.__DSH_CONNECT__.getSnapshot().message),
    "refused",
  );
  await background(false);
  assert.equal(await web.evaluate(() => window.testSockets.length), 2);
  assert.equal(navigations, 1);
  assert.deepEqual(errors, []);
  console.log(
    "revocation while suspended stayed disconnected with no navigation",
  );
} finally {
  try {
    await revoke(web);
  } finally {
    await browser.close();
  }
}
