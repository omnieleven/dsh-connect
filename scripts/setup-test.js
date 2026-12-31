// Exercise first activation on a disposable local Worker. Both the browser
// clipboard and Cloudflare control plane are simulated. No account is needed.
import { Miniflare } from "miniflare";
import { chromium, webkit } from "playwright-core";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { workerOptions } from "./worker-fixture.js";
import { browserExecutable, mobile } from "./browser.js";
import { parseRelayCode } from "../ui/config.js";

const browser =
  process.env.TEST_ENGINE === "webkit"
    ? await webkit.launch({ executablePath: webkit.executablePath() })
    : await chromium.launch({ executablePath: browserExecutable() });
async function verify(separate) {
  const mf = new Miniflare(workerOptions({ HOST_HASH: "" }));
  const context = await browser.newContext({
    ...mobile,
    locale: separate ? "en-US" : "zh-CN",
  });
  try {
    const origin = (await mf.ready).origin;
    const page = await context.newPage();
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (s) => {
            window.testClipboard = s;
          },
        },
      }),
    );
    const requests = [],
      errors = [];
    page.on("request", (r) =>
      requests.push([r.url(), r.method(), r.headers(), r.postData()]),
    );
    page.on("pageerror", (error) => errors.push(error.name));
    page.setDefaultTimeout(12000);
    await page.goto(origin + "/#untrusted");
    await page.waitForFunction(() => document.querySelector("#value")?.value);
    assert.equal(page.url(), origin + "/");
    assert(
      (await page.locator("html").getAttribute("lang")).startsWith(
        separate ? "en" : "zh",
      ),
    );
    await page.locator("#language").click();
    assert(
      (await page.locator("html").getAttribute("lang")).startsWith(
        separate ? "zh" : "en",
      ),
    );
    await page.locator("#language").click();
    const only = process.env.RELAY_ONLY === "1";
    assert.equal(await page.locator("#separate").isDisabled(), only);
    if (separate) {
      if (!only) await page.locator("#separate").check();
      const pending = page.waitForEvent("download");
      await page.click("#backup");
      const qrOnly = readFileSync(await (await pending).path(), "utf8").trim();
      assert.equal(parseRelayCode(qrOnly).url, "");
      for (const rejected of [
        origin,
        "http://app.example.org",
        "https://app.example.org/path//nested",
        "https://app.example.org/a/%2e%2e",
        "https://app.example.org/..",
        "https://wrong@app.example.org",
        "https://app.example.org/?site=1",
        "https://app.example.org/#invitation",
      ]) {
        await page.fill("#web", rejected);
        assert(await page.locator("#copy").isDisabled());
      }
      await page.fill("#web", "https://APP.example.org/dsh-connect/");
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    const code = await page.locator("#value").inputValue();
    assert(code.startsWith(separate ? "relay:" : "web:"));
    await page.click("#copy");
    assert(await page.evaluate((s) => window.testClipboard === s, code));
    const save = page.waitForEvent("download");
    await page.click("#backup");
    const download = await save;
    const address = readFileSync(await download.path(), "utf8").trim();
    const info = parseRelayCode(address);
    assert(
      info.relay === origin &&
        info.url ===
          (separate ? "https://app.example.org/dsh-connect" : origin),
    );
    assert(
      createHash("sha256").update(info.token).digest("hex") ===
        code.split(":")[1],
    );
    await page.click("#check");
    await page.locator("#status.error").waitFor();
    assert(await page.locator("#ready").isHidden());
    // Reload the local runtime with the value that would go into the Secret.
    await mf.setOptions(workerOptions({ HOST_HASH: "", CONNECT_SETUP: code }));
    if (separate) {
      await page.click("#copy");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    } else await page.click("#check");
    await page.locator("#ready").waitFor();
    await page.locator("#address").click();
    assert(await page.evaluate((s) => window.testClipboard === s, address));
    assert.equal(await page.locator("#open").isVisible(), !separate);
    assert(
      await page.evaluate(
        () => localStorage.length === 0 && sessionStorage.length === 0,
      ),
    );
    const trace = JSON.stringify(requests);
    assert(![info.token, code, address].some((item) => trace.includes(item)));
    assert(
      requests.every(
        ([url, method]) =>
          new URL(url).origin === origin && ["GET", "HEAD"].includes(method),
      ),
    );
    assert(!(await page.content()).includes(info.token));
    assert.deepEqual(errors, []);
    console.log(
      "Verified setup",
      separate ? "relay only" : "Web and relay",
      "local key generation, private backup, activation and address import",
    );
  } finally {
    await context.close();
    await mf.dispose();
  }
}
try {
  if (process.env.RELAY_ONLY !== "1") await verify(false);
  await verify(true);
} finally {
  await browser.close();
}
