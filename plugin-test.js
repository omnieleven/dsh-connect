import assert from "node:assert/strict";
import {
  launch,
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
  console.log("native DSH settings registration passed");
  await p.keyboard.press("Escape");
  await p
    .locator("[data-connect-settings]")
    .waitFor({ state: "hidden", timeout: 4500 });
  await openHosts(p);
  await p.getByRole("button", { name: "生成邀请" }).click();
  await p.locator(".dsc-qr img").waitFor({ timeout: 6000 });
  console.log("local management, QR ok");
  const link = issue();
  await p.getByRole("button", { name: "我的主机" }).click();
  await p.locator('select[aria-label="连接方式"]').selectOption("relay");
  await p.locator('textarea[aria-label="邀请链接"]').fill(link);
  await p.getByRole("button", { name: "下一步" }).click();
  [web] = await Promise.all([
    p.context().waitForEvent("page"),
    p.locator("#dsc-confirm").click(),
  ]);
  await web.locator("#dsc-confirm").waitFor();
  assert.equal(
    await web.locator('select[aria-label="连接方式"]').inputValue(),
    "relay",
  );
  assert.equal(new URL(web.url()).hash, "");
  assert(
    !/invite|secret/.test(
      await p.evaluate(() => localStorage["dsh.connect.shortcuts"]),
    ),
  );
  await web.locator("#dsc-confirm").click();
  const frame = await paired(web);
  await dismissIntro(frame);
  const device = await deviceFor(web);
  await p.getByRole("button", { name: "本机授权" }).click();
  await p.getByRole("button", { name: "刷新设备" }).click();
  await p
    .locator("[data-connect-settings]")
    .getByText(new RegExp(device.slice(0, 10)))
    .waitFor({ timeout: 5500 });
  console.log("device listed after pairing via native plugin");
  await openSettings(frame);
  assert.equal(
    await frame.getByRole("button", { name: "本机授权" }).count(),
    0,
  );
  assert.equal(
    await frame.getByRole("button", { name: "生成邀请" }).count(),
    0,
  );
  assert.equal(await frame.locator(".dsc-choose").count(), 1);
  console.log("embedded remote settings available with no owner actions");
} finally {
  if (web) await revoke(web);
  await browser.close();
}
