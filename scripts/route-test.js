// Run a direct-only DSH behind a loopback WebSocket. The trusted Web app
// comes from a separate fixture. No relay or signaling process is started
// for this host. Exercise the real image decoder and desktop-style codes.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import QR from "qrcode";
import {
  dir,
  hostConfig,
  launch,
  command,
  mobile,
  paired,
  deviceFor,
} from "./browser.js";
assert.equal(process.env.CONNECT_TEST_FIXTURE, "1");
const host = hostConfig(dir);
assert(!host.url && !host.token && !host.relay && host.direct);
assert(!existsSync(join(dir, "server.json")));
const origin = hostConfig(process.env.SECOND_CONNECT_DIR).url;
const browser = await launch();
const context = await browser.newContext(mobile);
const page = await context.newPage();
const sockets = [],
  errors = [];
const devices = () => JSON.parse(readFileSync(join(dir, "devices.json")));
const settings = page.locator("[data-connect-settings]");
const state = () =>
  page.evaluate(() => {
    const { phase, route, hosts } = window.__DSH_CONNECT__.getSnapshot();
    return { phase, route, count: hosts.length };
  });
page.on("websocket", (ws) =>
  sockets.push(ws.url() === host.direct ? "direct" : "unexpected"),
);
page.on("pageerror", (error) => errors.push(error.name));
page.setDefaultTimeout(15000);
async function scan(update = false) {
  const before = sockets.length;
  command(dir, "invite", "--no-print");
  await page.locator("#dsc-start").click();
  if (update) await settings.locator(".dsc-add").click();
  if (!update) {
    // A native DSH browser login QR must neither redeem the code nor
    // prevent a subsequent Connect pairing in the same dialog.
    const login = "https://login.example.org/?login=qr#example";
    let requests = 0;
    await page.route("https://login.example.org/**", (route) => {
      requests++;
      return route.abort();
    });
    await settings.locator("input[type=file]").setInputFiles({
      name: "login.png",
      mimeType: "image/png",
      buffer: await QR.toBuffer(login),
    });
    await settings
      .getByRole("alert")
      .filter({ hasText: "浏览器登录" })
      .waitFor();
    assert.equal(await settings.locator("textarea").inputValue(), "");
    assert.equal(await settings.locator("#dsc-confirm").count(), 0);
    assert.equal(requests, 0);
    assert.equal(sockets.length, before);
    assert(devices().invite);
  }
  await settings
    .locator("input[type=file]")
    .setInputFiles(join(dir, "pair.png"));
  const button = settings.locator("#dsc-confirm");
  await button.waitFor();
  assert.equal(await button.innerText(), update ? "更新主机" : "确认配对");
  assert.equal(sockets.length, before);
  assert(!(await settings.locator("[name=connection]").count()));
  await button.click();
  await paired(page);
  assert.deepEqual(await state(), {
    phase: "connected",
    route: "direct",
    count: 1,
  });
  const id = await deviceFor(page);
  const db = devices();
  assert(!db.invite && id && Object.hasOwn(db.allowed, id));
  assert.equal(Object.keys(db.allowed).length, 1);
  return id;
}
async function home() {
  await page.evaluate(() => window.__DSH_CONNECT__.stop());
  await page.locator("#dsc-start").waitFor();
}
try {
  await page.goto(origin);
  const id = await scan();
  await page.reload();
  await paired(page);
  assert.equal(await deviceFor(page), id);
  assert.deepEqual(sockets, ["direct", "direct"]);
  const original = devices().allowed[id];
  await home();
  assert.equal(await scan(true), id);
  assert.deepEqual(devices().allowed[id], original);
  assert.deepEqual(sockets, ["direct", "direct", "direct"]);
  await home();
  command(dir, "revoke", id);
  // Check over the authenticated link first. When the old key is no longer
  // authorized, a fresh key alone may claim the new one-use invitation.
  const fresh = await scan(true);
  assert.notEqual(fresh, id);
  assert(!Object.hasOwn(devices().allowed, id));
  assert.deepEqual(sockets, Array(5).fill("direct"));
  assert.deepEqual(errors, []);
  console.log(
    "Direct-only mobile QR and reload, update in place, fresh key after revocation. No relay sockets.",
  );
} finally {
  await browser.close();
  command(dir, "revoke", "all");
}
