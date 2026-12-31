import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { readFileSync, accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import assert from "node:assert/strict";
export const mobile = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: "zh-CN",
};
export const dir = process.env.CONNECT_DIR;
export const hostConfig = (folder) =>
  JSON.parse(readFileSync(folder + "/host.json", "utf8"));
// Prefer an explicit path, then a system browser on PATH. When neither
// exists, Playwright resolves the browser it installed for this version.
export function browserExecutable(env = process.env) {
  if (env.CHROMIUM) return env.CHROMIUM;
  const names =
    process.platform === "win32"
      ? ["chrome.exe", "chromium.exe"]
      : [
          "chromium",
          "chromium-browser",
          "google-chrome",
          "google-chrome-stable",
        ];
  for (const folder of (env.PATH || "").split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const candidate = join(folder, name);
      try {
        accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {}
    }
  }
}
export const launch = async () => {
  if (!dir) throw Error("Set CONNECT_DIR to an isolated host for these tests.");
  return chromium.launch({
    executablePath: browserExecutable(),
  });
};
export const ownerURL = (folder) =>
  readFileSync(folder + "/web.log", "utf8").match(
    /http:\/\/127.0.0.1:\d+\/\?token=\S+/,
  )[0];
export function command(folder, ...args) {
  return execFileSync(process.execPath, ["manage.js", ...args], {
    env: { ...process.env, CONNECT_DIR: folder },
    encoding: "utf8",
  }).trim();
}
export function issue(folder = dir) {
  const url = new URL(command(folder, "invite").split("\n").at(-1));
  return (
    (process.env.TEST_CLIENT
      ? process.env.TEST_CLIENT + "/"
      : url.origin + url.pathname) + url.hash
  );
}
export async function deviceFor(page, folder = dir) {
  const host = hostConfig(folder).publicKey;
  return page.evaluate(
    (host) => JSON.parse(localStorage["dsh.connect.v1"] || "{}")[host]?.device,
    host,
  );
}
export async function revoke(page, folder = dir) {
  const id = await deviceFor(page, folder);
  if (
    id &&
    Object.hasOwn(
      JSON.parse(readFileSync(folder + "/devices.json")).allowed,
      id,
    )
  )
    command(folder, "revoke", id);
}
export async function paired(page, folder = dir) {
  const expected = hostConfig(folder).publicKey;
  await page.waitForFunction(
    (host) => {
      const state = window.__DSH_CONNECT__?.getSnapshot();
      return state?.phase === "connected" && state.current?.host === host;
    },
    expected,
    { timeout: 80000 },
  );
  await page
    .locator("[data-connect-trigger=sidebar]")
    .waitFor({ state: "attached", timeout: 20000 });
  await page
    .locator("[data-composer-input]")
    .first()
    .waitFor({ state: "attached", timeout: 30000 });
  assert.equal(await page.locator("#root").count(), 1);
  assert.equal(await page.locator("#root").isVisible(), true);
  assert.equal(
    await page.locator("iframe#dsh,body>nav,#stage,#back,#dsc-start").count(),
    0,
  );
  const rect = await page.locator("#root").boundingBox();
  assert.equal(rect.y, 0);
  assert.equal(rect.height, page.viewportSize().height);
  const state = await page.evaluate(() => {
    const { phase, route, current } = window.__DSH_CONNECT__.getSnapshot();
    return { phase, route, id: current?.host };
  });
  assert.equal(state.phase, "connected");
  assert.equal(state.id, hostConfig(folder).publicKey);
  assert(state.route);
  console.log("native DSH, full viewport, encrypted", state.route);
  return page;
}
// DSH's own introductory dialogs belong to the isolated test profile.
// Only dismiss them in the test account, never modify model credentials.
export async function dismissIntro(frame) {
  const notice = frame
    .getByRole("dialog")
    .filter({ hasText: /预览版说明|Preview Notice/ })
    .first();
  await notice.waitFor({ timeout: 5000 }).catch(() => {});
  if (await notice.isVisible())
    await notice.getByRole("button", { name: /继续|Continue/ }).click();
  const firstUse = frame
    .getByRole("dialog")
    .filter({ hasText: /开始使用|Get started/ })
    .first();
  // The account view arrives over a different RPC after workspace startup.
  // A cold, unauthenticated host can show this prompt after the shell is ready.
  await firstUse.waitFor({ timeout: 15000 }).catch(() => {});
  if (await firstUse.isVisible()) {
    await firstUse
      .getByRole("button", { name: /关闭|Close/ })
      .first()
      .click();
    await firstUse.waitFor({ state: "hidden" });
  }
}
export async function openHosts(frame) {
  const button = frame.locator("[data-connect-trigger=sidebar]");
  const opener = frame
    .locator("[data-shell-leading] [data-sidebar-opener]")
    .first();
  if (await opener.isVisible()) await opener.click();
  await button.click({ timeout: 9000 });
  await frame
    .locator("[data-connect-settings=hosts]")
    .waitFor({ timeout: 6000 });
}
export async function openSettings(frame) {
  await frame
    .locator('[data-slot="sidebar.settings"] button')
    .first()
    .click({ timeout: 9000 });
  await frame
    .getByText(/^(设置|Settings)$/)
    .last()
    .click({ timeout: 7000 });
  await frame
    .getByText("DSH Connect", { exact: true })
    .first()
    .click({ timeout: 8000 });
  await frame
    .locator("[data-connect-settings=sharing]")
    .waitFor({ timeout: 8000 });
}
