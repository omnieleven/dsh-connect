// Read-only checks, including Chromium's native installability diagnostics.
// Emulated insets and an iOS standalone flag exercise the CSS, not a device.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import QR from "qrcode";
import { chromium } from "playwright-core";
import { browserExecutable, mobile, dir, hostConfig } from "./browser.js";
const origin = process.env.TEST_CLIENT || hostConfig(dir).url;
// Chromium rejects installation in an incognito context. An empty data
// directory requests a temporary regular profile managed by Playwright.
const context = await chromium.launchPersistentContext("", {
  executablePath: browserExecutable(),
  ...mobile,
  locale: "en-US",
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const errors = [];
page.on("pageerror", (e) => errors.push(e.name));
page.on("websocket", () => errors.push("unexpected websocket"));
const settings = page.locator("[data-connect-settings]");
const lang = page.locator(".dsc-language select");
const home = page.locator("#dsc-start");
const waitForLanguage = async (tag) => {
  await page.waitForFunction(
    (tag) => document.documentElement.lang === tag,
    tag,
  );
  await page
    .getByRole("button", {
      name: tag === "zh-CN" ? "添加主机" : "Add host",
      exact: true,
    })
    .waitFor();
};
try {
  await cdp.send("Page.enable");
  await page.goto(origin);
  await waitForLanguage("en");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const manifest = await cdp.send("Page.getAppManifest");
  assert.deepEqual(manifest.errors, []);
  const app = JSON.parse(manifest.data);
  const start = new URL(app.start_url, manifest.url);
  assert.equal(start.href, new URL("/", origin).href);
  assert.equal(new URL(app.scope, manifest.url).href, start.href);
  assert.equal(new URL(app.id ?? start, origin).href, start.href);
  assert.equal(app.display, "standalone");
  for (const icon of [
    ...app.icons,
    {
      src: await page
        .locator("link[rel=apple-touch-icon]")
        .getAttribute("href"),
      sizes: "180x180",
    },
  ]) {
    const url = new URL(icon.src, origin);
    assert.equal(url.origin, new URL(origin).origin);
    assert.equal(
      await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image.naturalWidth + "x" + image.naturalHeight;
      }, url.href),
      icon.sizes,
    );
  }
  const { installabilityErrors } = await cdp.send(
    "Page.getInstallabilityErrors",
  );
  assert.deepEqual(installabilityErrors, []);
  console.log(
    "installable manifest, working Apple touch, regular and maskable icons",
  );
  await lang.selectOption("zh");
  await waitForLanguage("zh-CN");
  await page.reload();
  await waitForLanguage("zh-CN");
  await lang.selectOption("");
  await waitForLanguage("en");
  await page.goto(origin + "/#invalid-invite");
  await settings.getByText(/Invalid invitation/).waitFor({ timeout: 5000 });
  const other = await context.newPage();
  await other.goto(origin);
  await other.locator(".dsc-language select").selectOption("zh");
  await settings.getByText(/邀请无效/).waitFor({ timeout: 5000 });
  await other.close();
  await page.keyboard.press("Escape");
  await lang.selectOption("en");
  await waitForLanguage("en");
  assert.equal(new URL(page.url()).hash, "");
  console.log(
    "language detection, persistence, reset and live cross-tab error translation",
  );

  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", {
      value: true,
      configurable: true,
    }),
  );
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 47, bottom: 34, left: 0, right: 0 },
  });
  await page.reload();
  await waitForLanguage("en");
  assert(await page.locator("html[data-connect-app]").count());
  // A camera stream made from local test pixels exercises the ordinary QR
  // decoder, including the iOS path without BarcodeDetector. No host access.
  await home.click();
  const secret = randomBytes(32).toString("hex");
  const privateCode =
    "dsh-relay:" +
    Buffer.from(
      JSON.stringify({
        type: "relay-registration",
        relay: origin,
        token: secret,
      }),
    ).toString("base64url");
  const input = settings.locator("textarea");
  for (const value of [
    privateCode,
    "dsh-relay://relay.example.org#" + secret,
  ]) {
    await input.fill(value);
    await settings.getByText(/private relay address/).waitFor();
    assert.equal(await input.inputValue(), "");
    assert(!(await settings.innerHTML()).includes(secret));
  }
  const code =
    "dsh-connect:" +
    Buffer.from(
      JSON.stringify({
        host: randomBytes(32).toString("hex"),
        room: randomBytes(16).toString("hex"),
        name: "Fixture QR",
        relay: origin,
        invite: randomBytes(32).toString("hex"),
      }),
    ).toString("base64url");
  const qr = await QR.toBuffer(code, { width: 480 });
  await settings
    .locator("input[type=file]")
    .setInputFiles({ name: "code.png", mimeType: "image/png", buffer: qr });
  await settings.getByText("Fixture QR").waitFor({ timeout: 6500 });
  assert.equal(
    await settings.getByRole("combobox", { name: "Connection" }).count(),
    0,
  );
  assert(!(await settings.innerText().then((v) => v.includes(code))));
  await settings.getByRole("button", { name: "Cancel" }).click();
  // Small code in a full desktop screenshot. Use integral modules like the
  // host's invitation dialog and require recognition even with margins.
  const still = await page.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const panel = document.createElement("canvas");
      panel.width = 1920;
      panel.height = 1200;
      const ctx = panel.getContext("2d");
      ctx.fillStyle = "#ccc";
      ctx.fillRect(0, 0, panel.width, panel.height);
      ctx.drawImage(
        img,
        Math.round((panel.width - img.width) / 2),
        Math.round((panel.height - img.height) / 2),
      );
      return panel.toDataURL().split(",")[1];
    },
    "data:image/png;base64," +
      (await QR.toBuffer(code, { scale: 3, margin: 4 })).toString("base64"),
  );
  await settings
    .locator("input[type=file]")
    .setInputFiles({
      name: "screenshot.png",
      mimeType: "image/png",
      buffer: Buffer.from(still, "base64"),
    });
  await settings.getByText("Fixture QR").waitFor({ timeout: 9000 });
  await settings.getByRole("button", { name: "Cancel" }).click();
  await page.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const frame = document.createElement("canvas");
      frame.width = frame.height = 480;
      window.cameraCalls = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.cameraCalls++;
        const stream = frame.captureStream(5);
        window.cameraTrack = stream.getVideoTracks()[0];
        frame.getContext("2d").drawImage(img, 0, 0);
        return stream;
      };
    },
    "data:image/png;base64," + qr.toString("base64"),
  );
  assert.equal(await page.evaluate(() => window.cameraCalls), 0);
  await settings.getByRole("button", { name: "Scan QR code" }).click();
  await settings.getByText("Fixture QR").waitFor({ timeout: 10000 });
  assert.deepEqual(
    await page.evaluate(() => [
      window.cameraCalls,
      window.cameraTrack.readyState,
      localStorage.getItem("dsh.connect.v1"),
    ]),
    [1, "ended", null],
  );
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  console.log(
    "File and camera QR verification stayed local. Camera stopped and no socket opened before consent.",
  );
  const bounds = await page.evaluate(() => {
    const node = [...document.querySelectorAll("#root *")].find(
      (e) => getComputedStyle(e).display === "grid",
    );
    const r = node.getBoundingClientRect();
    return [r.top, innerHeight - r.bottom];
  });
  assert.deepEqual(bounds, [47, 34]);
  await home.tap();
  await settings.waitFor();
  assert.equal(await page.locator(".dsc-install").count(), 0);
  assert.equal(
    await settings.locator("select, input[type=password]").count(),
    0,
  );
  assert.equal(await settings.locator("textarea").count(), 1);
  await page
    .getByRole("textbox", { name: "Invite code or link" })
    .fill("not an invitation");
  await page.getByRole("button", { name: "Next" }).click();
  await settings.getByText(/Paste the full invitation/).waitFor();
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction((width) => innerWidth === width, width);
    assert.equal(
      await page.evaluate(() => {
        const check = (el) => el.scrollWidth <= el.clientWidth + 1;
        return [
          document.documentElement,
          document.querySelector(".dsc-modal"),
          document.querySelector(".dsc-scroll"),
        ].every(check);
      }),
      true,
    );
  }
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    Object.defineProperty(viewport, "height", {
      value: 340,
      configurable: true,
    });
    Object.defineProperty(viewport, "offsetTop", {
      value: 74,
      configurable: true,
    });
    viewport.dispatchEvent(new Event("resize"));
  });
  const modal = await page.locator(".dsc-modal").boundingBox();
  assert(modal.y >= 74 && modal.y + modal.height <= 414);
  await page.evaluate(() => {
    delete window.visualViewport.height;
    delete window.visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("[data-connect-keyboard]").count(), 0);
  console.log(
    "standalone safe area, portrait, landscape and simulated keyboard viewport",
  );

  await context.setOffline(true);
  const response = await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 503);
  assert.equal(response.headers()["cache-control"], "no-store");
  const retry = page.getByRole("link", { name: "Try again" });
  await retry.waitFor({ timeout: 7500 });
  await context.setOffline(false);
  await retry.click();
  await waitForLanguage("en");
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  assert.deepEqual(errors, []);
  console.log(
    "offline launch and recovery without caching a host or a document",
  );
} finally {
  await context.close();
}
