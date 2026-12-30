import assert from "node:assert/strict";
import {
  launch,
  command,
  hostConfig,
  dir,
  ownerURL,
  openHosts,
  openSettings,
  dismissIntro,
  issue,
  paired,
  deviceFor,
  revoke,
} from "./scripts/browser.js";
const browser = await launch();
const p = await browser.newPage({
  viewport: { width: 1280, height: 850 },
  locale: "zh-CN",
});
let web;
try {
  await p.goto(ownerURL(dir), { waitUntil: "domcontentloaded" });
  await p.locator("[data-connect-trigger=sidebar]").waitFor({ timeout: 45000 });
  await dismissIntro(p);
  assert(
    await p.evaluate(() =>
      window.__DSH_BOOT__.entries.some((x) => x.id === "dsh-connect"),
    ),
  );
  assert.equal(await p.locator("#dsh-connect-panel,#toggle").count(), 0);
  await openSettings(p);
  assert(
    await p
      .locator("[data-connect-settings]")
      .getByText("DSH Connect", { exact: true })
      .isVisible(),
  );
  const sharing = p.locator("[data-connect-settings=sharing]");
  assert.equal(await sharing.locator(".dsc-choose, .dsc-add").count(), 0);
  console.log(
    "native settings show owner controls inline, without a host picker",
  );
  await p.getByRole("button", { name: "生成邀请" }).click();
  await p.locator(".dsc-qr img").waitFor({ timeout: 6000 });
  console.log("local management, QR ok");
  await p.getByRole("button", { name: "撤销邀请" }).click();
  await p.locator(".dsc-qr").waitFor({ state: "detached" });
  await p.keyboard.press("Escape");
  await sharing.waitFor({ state: "detached" });
  let ownerRequests = 0;
  const countOwner = (req) => {
    if (new URL(req.url()).pathname === "/__connect") ownerRequests++;
  };
  p.on("request", countOwner);
  await openHosts(p);
  const picker = p.locator("[data-connect-settings=hosts]");
  assert.equal(await p.locator("[data-connect-trigger]").count(), 1);
  assert.equal(
    await p.locator("[data-connect-trigger]").getAttribute("aria-label"),
    "主机",
  );
  await p.getByRole("dialog", { name: "添加主机" }).waitFor();
  assert.equal(await sharing.count(), 0);
  assert.equal(
    await picker.locator("input[type=password], .dsc-add").count(),
    0,
  );
  await picker.locator("textarea").fill("invalid");
  await picker.locator("button[type=submit]").click();
  await picker.locator("[role=alert]").waitFor();
  await p.keyboard.press("Escape");
  await openHosts(p);
  assert.equal(await picker.locator("textarea").inputValue(), "");
  const invitation = issue();
  await picker.locator("textarea").fill(invitation);
  await p.getByRole("button", { name: "下一步" }).click();
  assert.equal(await p.locator('select[aria-label="连接方式"]').count(), 0);
  assert.equal(await p.locator(".dsc-share").count(), 0);
  await p.locator("#dsc-confirm").click();
  const workspace = p.locator("iframe[data-connect-workspace]");
  await workspace.waitFor({ timeout: 40000 });
  assert.equal(p.context().pages().length, 1);
  const guest = await (await workspace.elementHandle()).contentFrame();
  await guest.locator("[data-connect-trigger=sidebar]").waitFor();
  assert.equal(await p.locator("#root").evaluate((root) => root.inert), true);
  assert(
    await guest.evaluate(() => {
      let denied = false;
      try {
        void parent.document;
      } catch {
        denied = true;
      }
      return (
        denied &&
        origin === "null" &&
        !window.dshDesktopBoot &&
        !window.__DSH_TRANSPORT__.ownsHost &&
        !localStorage.getItem("dsh.connect.desktop.devices.v1") &&
        !window.__DSH_BOOT__.entries.some((row) => row.id === "dsh-connect")
      );
    }),
  );
  const desktopDevice = await p.evaluate(
    (host) =>
      JSON.parse(localStorage["dsh.connect.desktop.devices.v1"])[host].device,
    hostConfig(dir).publicKey,
  );
  assert(desktopDevice);
  assert(
    !(await p.evaluate(() => localStorage.getItem("dsh.connect.shortcuts"))),
  );
  await guest.locator("[data-connect-trigger=sidebar]").click();
  await picker.locator(".dsc-choose[aria-current=true]").waitFor();
  assert.equal(await picker.getByRole("button", { name: "断开" }).count(), 0);
  await p.locator("[data-connect-local]").click();
  await workspace.waitFor({ state: "detached" });
  assert.equal(await p.locator("#root").evaluate((root) => root.inert), false);
  command(dir, "revoke", desktopDevice);
  console.log("isolated in-app workspace, no popup, return to local");
  await openHosts(p);
  await p.getByRole("dialog", { name: "主机", exact: true }).waitFor();
  assert.equal(await picker.locator(".dsc-choose").count(), 2);
  await picker.locator(".dsc-add").click();
  await p.getByRole("dialog", { name: "添加主机" }).waitFor();
  assert(
    await picker
      .locator("textarea")
      .evaluate((el) => document.activeElement === el),
  );
  await picker.getByRole("button", { name: "返回" }).click();
  await p.getByRole("dialog", { name: "主机", exact: true }).waitFor();
  await picker.getByRole("button", { name: "移除", exact: true }).click();
  await picker.getByRole("button", { name: "确认移除" }).click();
  await picker.locator("textarea").waitFor();
  assert.equal(await picker.locator(".dsc-choose").count(), 0);
  await p.keyboard.press("Escape");
  p.off("request", countOwner);
  assert.equal(
    ownerRequests,
    0,
    "picker must not query the local sharing route",
  );
  await openSettings(p);
  web = await browser.newPage({
    viewport: { width: 1280, height: 850 },
    locale: "zh-CN",
  });
  await web.goto(issue(), { waitUntil: "domcontentloaded" });
  await web.locator("#dsc-confirm").waitFor();
  assert.equal(new URL(web.url()).hash, "");
  await web.locator("#dsc-confirm").click();
  const frame = await paired(web);
  await dismissIntro(frame);
  const device = await deviceFor(web);
  await p.getByRole("button", { name: "刷新设备" }).click();
  await p
    .locator("[data-connect-settings]")
    .getByText(new RegExp(device.slice(0, 10)))
    .waitFor({ timeout: 5500 });
  console.log("device listed after pairing via native plugin");
  await openHosts(frame);
  assert.equal(
    await frame.locator("[data-connect-settings=sharing]").count(),
    0,
  );
  assert.equal(
    await frame.getByRole("button", { name: "生成邀请" }).count(),
    0,
  );
  assert.equal(await frame.locator(".dsc-choose").count(), 1);
  console.log("remote picker available without owner actions");
} finally {
  if (web) await revoke(web);
  await browser.close();
}
