import assert from "node:assert/strict";
import {
  launch,
  mobile,
  dir,
  issue,
  paired,
  deviceFor,
  revoke,
  dismissIntro,
  openHosts,
  hostConfig,
} from "./scripts/browser.js";
const other = process.env.SECOND_CONNECT_DIR;
if (!other || other === dir)
  throw Error("Two isolated CONNECT_DIR and SECOND_CONNECT_DIR paths required");
const browser = await launch();
const page = await browser.newPage(mobile);
const errors = [];
const sockets = [];
let navigations = 0,
  scripts = 0;
page.on("request", (r) => {
  if (r.isNavigationRequest()) navigations++;
  if (r.url().includes("/plugins/??")) scripts++;
});
async function sameDocument() {
  assert.equal(navigations, 1);
  assert.equal(
    await page.evaluate(() => window.__DSH_CONNECT__.getSnapshot().updated),
    false,
    "configuration edits must not require a code reload",
  );
  assert.equal(
    await page.evaluate(() => {
      const t = window.testShell;
      return (
        t &&
        t.time === performance.timeOrigin &&
        t.loader === window.__ModuleLoader__ &&
        t.root === document.querySelector("#root").firstElementChild &&
        t.frame === document.querySelector("[data-shell-bottom]") &&
        t.trigger === document.querySelector("[data-connect-trigger=sidebar]")
      );
    }),
    true,
  );
  assert.equal(await page.locator("iframe#dsh").count(), 0);
}
const composer = page
  .locator("[data-composer-input][contenteditable=true]")
  .first();
const draft = "Private draft on A";
const collision = "dsh.conversation.same-session-id";

page.on("websocket", (ws) => sockets.push(new URL(ws.url()).origin));
page.on("pageerror", (e) => errors.push(e.name));
page.on("response", (r) => {
  if (r.status() >= 500)
    errors.push(
      r.status() +
        " " +
        new URL(r.url()).pathname.split("/").slice(3, 5).join("/"),
    );
});
try {
  const url = issue();
  await page.goto(new URL(url).origin);
  await page.locator("#dsc-start").waitFor();
  await page.evaluate(() => {
    const root = document.querySelector("#root").firstElementChild;
    const frame = document.querySelector("[data-shell-bottom]");
    const trigger = document.querySelector("[data-connect-trigger=sidebar]");
    if (!root || !frame || !trigger) throw Error("missing native shell");
    window.testShell = {
      time: performance.timeOrigin,
      loader: window.__ModuleLoader__,
      root,
      frame,
      trigger,
    };
  });
  assert.equal(
    await page
      .locator("iframe,[role=dialog]:visible,[data-connect-settings],#stage")
      .count(),
    0,
  );
  assert.equal(
    await page.evaluate(() =>
      window.__DSH_BOOT__.entries.some(
        (e) => e.id === "@deepseek-ai/dsh-client-ui-layout",
      ),
    ),
    true,
  );
  assert.deepEqual(sockets, []);
  assert.equal(
    await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth),
    true,
  );
  await page.locator("[data-sidebar-opener]").first().tap();
  await page.locator("[data-connect-trigger=sidebar]").waitFor();
  assert.equal(await page.locator(".dsc-side-list").count(), 0);
  await page.locator("[data-connect-trigger=sidebar]").tap();
  await page.locator("[data-connect-settings]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("[data-connect-settings]").waitFor({ state: "hidden" });
  await page.keyboard.press("Escape");
  console.log(
    "offline DSH sidebar and plugin, no interstitial or host traffic",
  );
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#dsc-start").tap();
  const landscape = page.locator(".dsc-scroll");
  await landscape.waitFor();
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".dsc-scroll");
      return el && el.scrollHeight <= el.clientHeight + 1;
    },
    null,
    { timeout: 5000 },
  );
  await page.setViewportSize(mobile.viewport);
  await page.locator('textarea[aria-label="配对码或邀请链接"]').fill(url);
  await page.getByRole("button", { name: "下一步" }).click();
  assert.deepEqual(sockets, []);
  await page.locator("#dsc-confirm").click();
  let app = await paired(page);
  await dismissIntro(app);
  await sameDocument();
  await composer.waitFor({ timeout: 12000 });
  await composer.click();
  await page.keyboard.insertText(draft);
  await page.waitForFunction(
    (text) =>
      Object.keys(localStorage).some(
        (k) =>
          k.startsWith("dsh.conversation.") &&
          localStorage.getItem(k)?.includes(text),
      ),
    draft,
    { timeout: 10000 },
  );
  const first = await page.evaluate((key) => {
    localStorage.setItem(key, "A");
    return document.baseURI;
  }, collision);
  const loaded = scripts;
  assert(loaded > 0);
  await openHosts(app);
  console.log("phone sidebar opens native host picker");
  await app.getByRole("button", { name: "添加主机", exact: true }).click();
  await app
    .locator('textarea[aria-label="配对码或邀请链接"]')
    .fill(issue(other));
  await app.getByRole("button", { name: "下一步" }).click();
  await app.locator("#dsc-confirm").click();
  await page.waitForFunction(
    (host) => window.__DSH_CONNECT__.getSnapshot().current?.host === host,
    hostConfig(other).publicKey,
  );
  app = await paired(page, other);
  await dismissIntro(app);
  await sameDocument();
  const afterSecond = scripts;
  if (process.env.MIXED_DSH) assert(afterSecond > loaded);
  else assert.equal(afterSecond, loaded);
  assert.equal(
    await composer.innerText().then((s) => s.includes(draft)),
    false,
  );
  const second = await page.evaluate(
    async ({ key, first }) => {
      const a = localStorage.getItem(key);
      localStorage.setItem(key, "B");
      return {
        a,
        base: document.baseURI,
        status: (await fetch(new URL("api/expired", first))).status,
      };
    },
    { key: collision, first },
  );
  assert.equal(second.a, null);
  assert.notEqual(first, second.base);
  assert.equal(second.status, 410);
  console.log(
    "same document, isolated draft, stale URL rejected, shared code fetched only once",
  );

  assert.equal(
    await page.evaluate(
      () => Object.keys(JSON.parse(localStorage["dsh.connect.v1"])).length,
    ),
    2,
  );
  if (hostConfig(other).direct) {
    assert.equal(
      await page.evaluate(() => window.__DSH_CONNECT__.getSnapshot().route),
      "direct",
    );
    assert(sockets.includes(new URL(hostConfig(other).direct).origin));
  }
  console.log("paired two hosts from native UI");
  assert.equal(await app.locator("[data-connect-trigger]").count(), 1);
  await openHosts(app);
  await app.locator(".dsc-choose:enabled").first().click();
  await app.getByRole("button", { name: "确认切换" }).click();
  await page.waitForFunction(
    (host) => window.__DSH_CONNECT__.getSnapshot().current?.host === host,
    hostConfig(dir).publicKey,
  );
  app = await paired(page);
  await dismissIntro(app);
  await sameDocument();
  assert.equal(scripts, afterSecond);
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), collision),
    "A",
  );
  await page.waitForFunction(
    (text) =>
      document
        .querySelector("[data-composer-input]")
        ?.textContent.includes(text),
    draft,
    { timeout: 10000 },
  );
  console.log(
    "A to B to A preserved the DSH root, sidebar, loader and original draft",
  );
  await page.reload();
  app = await paired(page);
  await dismissIntro(app);
  console.log("intentional refresh restored the last host");
  await openHosts(app);
  await app.getByRole("button", { name: "断开", exact: true }).click();
  await app.getByRole("button", { name: "确认断开" }).click();
  await page.locator("#dsc-start").waitFor({ timeout: 8000 });
  await page.reload();
  await page.locator("#dsc-start").waitFor();
  assert.equal(await page.locator("iframe").count(), 0);
  assert.equal(
    await page.evaluate(() => window.__DSH_CONNECT__.getSnapshot().phase),
    "idle",
  );
  assert((await deviceFor(page)) && (await deviceFor(page, other)));
  console.log("switch and explicit disconnect survived refresh");
  assert.deepEqual(errors, []);
} finally {
  await revoke(page);
  await revoke(page, other);
  await browser.close();
}
