import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relayAccessAddress } from "./ui/config.js";
import { webkit } from "playwright-core";
import {
  launch,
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
assert.equal(process.env.CONNECT_TEST_FIXTURE, "1");
const browser =
  process.env.TEST_ENGINE === "webkit"
    ? await webkit.launch({ executablePath: webkit.executablePath() })
    : await launch();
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
  const panel = p.locator('[data-slot="settings.remoteConnection.extensions"]');
  await panel.getByRole("heading", { name: "DSH Connect" }).waitFor();
  assert.equal(await p.getByText("DSH Connect", { exact: true }).count(), 1);
  await p.getByRole("heading", { name: "访问地址" }).waitFor();
  await p.getByRole("heading", { name: "配对申请" }).waitFor();
  await panel.getByRole("heading", { name: "设备管理" }).waitFor();
  const sharing = p.locator("[data-connect-settings=sharing]");
  assert.equal(await sharing.locator(".dsc-choose, .dsc-add").count(), 0);
  console.log(
    "one native Remote connection panel retains login, approvals and device management",
  );
  const original = hostConfig(dir);
  const other = hostConfig(process.env.SECOND_CONNECT_DIR);
  const relay = sharing.locator("[data-connect-relay]");
  await relay.getByText("中继在线").waitFor({ timeout: 8000 });
  assert.equal(await sharing.locator("input").count(), 0);
  async function editRelay(target, cancel = false) {
    await relay.getByRole("button", { name: "编辑中继" }).click();
    const field = sharing.getByRole("textbox", { name: "中继接入地址" });
    await field.fill(relayAccessAddress(target));
    await sharing.getByRole("button", { name: "核对地址" }).click();
    assert.equal(await field.inputValue(), target.relay);
    assert(!(await sharing.innerHTML()).includes(target.token));
    assert(
      !(
        await p.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage, location.href]),
        )
      ).includes(target.token),
    );
    await sharing
      .getByRole("button", { name: cancel ? "取消" : "确认并保存" })
      .click();
    await relay.getByText("中继在线").waitFor({ timeout: 8000 });
    const current = hostConfig(dir);
    assert.equal(current.publicKey, original.publicKey);
    assert.equal(current.relay, cancel ? original.relay : target.relay);
    assert.equal(await sharing.locator("input").count(), 0);
  }
  await editRelay(other, true);
  await editRelay(other);
  await editRelay(original);
  console.log(
    "local Web owner can cancel and switch relays without returning credentials or replacing the host",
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
  await picker
    .locator("textarea")
    .fill("https://example.org/?login=qr#example");
  await picker.getByRole("alert").filter({ hasText: "浏览器登录" }).waitFor();
  assert.equal(await picker.locator("textarea").inputValue(), "");
  assert.equal(await picker.locator("#dsc-confirm").count(), 0);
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
  const deviceRow = (id) =>
    panel.getByRole("listitem").filter({ hasText: id.slice(0, 10) });
  const signOut = async (id) => {
    const target = deviceRow(id);
    await target.getByRole("button", { name: /退出登录/ }).click();
    await p.getByRole("button", { name: "退出登录", exact: true }).click();
    await target.waitFor({ state: "detached" });
    assert(
      !Object.hasOwn(
        JSON.parse(readFileSync(dir + "/devices.json")).allowed,
        id,
      ),
    );
  };
  await deviceRow(desktopDevice).getByText("离线", { exact: true }).waitFor();
  assert.equal(await sharing.locator(".dsc-grants").count(), 0);
  await signOut(desktopDevice);
  console.log(
    "the local DSH owner revoked an offline in-app pairing in Device management",
  );
  const remote = await browser.newContext({
    viewport: { width: 1280, height: 850 },
    locale: "zh-CN",
  });
  web = await remote.newPage();
  await web.goto(issue(), { waitUntil: "domcontentloaded" });
  await web.locator("#dsc-confirm").waitFor();
  assert.equal(new URL(web.url()).hash, "");
  await web.locator("#dsc-confirm").click();
  const frame = await paired(web);
  await dismissIntro(frame);
  const device = await deviceFor(web);
  const row = deviceRow(device);
  await row.getByText("在线", { exact: true }).waitFor();
  assert.match(await row.innerText(), /DSH Connect/);
  const signOutTip = sharing.getByText(/^在「设备管理」/);
  await signOutTip.waitFor();
  assert.equal(await sharing.locator(".dsc-grants").count(), 0);
  console.log("the paired device has one native directory row");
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
  const tab = await web.context().newPage();
  await tab.goto(web.url(), { waitUntil: "domcontentloaded" });
  await paired(tab);
  assert.equal(await deviceFor(tab), device);
  assert.equal(await row.count(), 1);
  await signOut(device);
  await signOutTip.waitFor({ state: "detached" });
  assert.equal(await sharing.locator(".dsc-grants").count(), 0);
  for (const page of [web, tab]) {
    await page.waitForFunction(
      () => window.__DSH_CONNECT__.getSnapshot().message === "refused",
    );
  }
  await p.getByRole("heading", { name: "设备管理" }).waitFor();
  console.log(
    "DSH sign-out revoked the grant and closed both tabs, preserving the local owner",
  );
} finally {
  if (web) await revoke(web);
  await browser.close();
}
