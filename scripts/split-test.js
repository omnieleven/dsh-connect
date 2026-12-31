// One static origin, two independent browser profiles, two relay-only origins.
// All network listeners and DSH profiles belong to the isolated e2e harness.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { webkit } from "playwright-core";
import { assetHeaders } from "../routes.js";
import {
  command,
  dir,
  deviceFor,
  dismissIntro,
  hostConfig,
  issue,
  launch,
  mobile,
  paired,
  revoke,
} from "./browser.js";
assert.equal(process.env.CONNECT_TEST_FIXTURE, "1");
const other = process.env.SECOND_CONNECT_DIR;
const hosts = [dir, other].map(hostConfig);
assert(hosts.every((h) => !h.url && h.relay && !h.direct));
assert(hosts[0].relay !== hosts[1].relay);
const assets = JSON.parse(readFileSync("dist/assets.json"));
const { version } = JSON.parse(readFileSync("package.json"));
const pages = process.env.TEST_WEB_MODE === "pages";
const prefix = pages ? "/dsh-connect" : "";
const requests = [];
const staticSite = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  requests.push({
    method: req.method,
    path: url.pathname.startsWith(prefix + "/")
      ? url.pathname.slice(prefix.length)
      : null,
    query: url.search,
    auth: !!req.headers.authorization,
  });
  const route = requests.at(-1).path;
  if (!route || !Object.hasOwn(assets, route)) return res.writeHead(404).end();
  const asset = assets[route];
  const path =
    route === "/" ? (pages ? "/welcome.html" : "/index.html") : route;
  // Pages serves files directly. No Worker, custom headers or SPA fallback.
  res.writeHead(
    200,
    pages
      ? { "content-type": asset[0] }
      : assetHeaders(asset, url.searchParams),
  );
  res.end(readFileSync("dist/public" + path));
});
staticSite.on("upgrade", (_, socket) => {
  requests.push({ method: "upgrade" });
  socket.destroy();
});
staticSite.listen(0, "127.0.0.1");
await once(staticSite, "listening");
const origin = "http://127.0.0.1:" + staticSite.address().port;
const site = origin + prefix + "/";
const browser =
  process.env.TEST_ENGINE === "webkit"
    ? await webkit.launch({ executablePath: webkit.executablePath() })
    : await launch();
const clients = [];
async function firstVisit() {
  const profile = await browser.newContext({ ...mobile, locale: "en-US" });
  try {
    const page = await profile.newPage();
    let sockets = 0;
    page.on("websocket", () => sockets++);
    await page.goto(site);
    const enter = page.locator("#connect-host");
    await enter.waitFor();
    assert.equal((await enter.innerText()).trim(), "Connect to a host");
    await page.locator("#welcome-language").tap();
    assert.equal((await enter.innerText()).trim(), "连接主机");
    assert.equal(
      await page.evaluate(() => window.__DSH_CONNECT__ !== undefined),
      false,
    );
    assert(requests.every(({ path }) => !/\.(js|css)$/.test(path)));
    const launched = await page.evaluate(() => {
      window.fixtureWelcome = true;
      return navigator.serviceWorker
        .getRegistrations()
        .then((list) => list.length);
    });
    assert.equal(launched, 0);
    await enter.tap();
    const scan = page.locator("[data-connect-settings] input[type=file]");
    await scan.waitFor({ state: "attached" });
    assert(await page.evaluate(() => window.fixtureWelcome));
    assert.equal(await page.locator("#welcome").count(), 0);
    await page.reload();
    await scan.waitFor({ state: "attached" });
    assert.equal(await page.locator("#welcome").count(), 0);
    assert.equal(page.url(), site);
    assert.equal(sockets, 0);
    console.log(
      "First visit, language switch, on-demand pairing and unpaired reload passed",
    );
  } finally {
    await profile.close();
  }
}
async function connect(folder, second) {
  const profile = await browser.newContext(mobile);
  const page = await profile.newPage();
  const client = { page, folder, errors: [], sockets: [] };
  clients.push(client);
  const host = hostConfig(folder);
  const target = new URL(host.relay);
  assert.equal(target.hostname, "127.0.0.1");
  assert.notEqual(target.origin, origin);
  assert.equal((await fetch(target.origin + "/")).status, 404);
  assert.equal((await fetch(target.origin + "/client.js")).status, 404);
  target.protocol = "ws:";
  target.pathname = "/v1/join/" + host.room;
  page.on("pageerror", (e) => client.errors.push(e.name));
  page.on("websocket", (s) => client.sockets.push(s.url() === target.href));
  if (second) {
    await page.goto(site);
    command(folder, "invite", "--no-print");
    await page.locator(pages ? "#connect-host" : "#dsc-start").tap();
    await page
      .locator("[data-connect-settings] input[type=file]")
      .setInputFiles(folder + "/pair.png");
  } else {
    command(folder, "set", "url", site);
    const invitation = issue(folder);
    assert(invitation.startsWith(site + "#") && new URL(invitation).hash);
    await page.goto(invitation);
  }
  const approve = page.locator("#dsc-confirm");
  await approve.waitFor();
  assert.equal(await page.locator("#welcome").count(), 0);
  assert(page.url() === site && !client.sockets.length);
  await approve.tap();
  await paired(page, folder);
  assert(await deviceFor(page, folder));
  assert(!(await deviceFor(page, second ? dir : other)));
  await dismissIntro(page);
  const prompt = "connect-test-" + host.name;
  const reply = page
    .locator("[data-conversation-scroll]")
    .getByText("Fixture reply " + prompt + " from " + host.name, {
      exact: false,
    })
    .first();
  await page
    .locator('[data-composer-input][contenteditable="true"]:visible')
    .first()
    .tap();
  await page.keyboard.insertText(prompt);
  await page.getByRole("button", { name: /^(发送消息|Send message)$/ }).tap();
  await reply.waitFor({ timeout: 30000 });
  const installed = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration(
      location.href,
    );
    const manifest = document.querySelector('link[rel="manifest"]').href;
    const app = await (await fetch(manifest)).json();
    return {
      scope: registration.scope,
      worker: navigator.serviceWorker.controller.scriptURL,
      start: new URL(app.start_url, manifest).href,
      appScope: new URL(app.scope, manifest).href,
      assets: [
        ...document.head.querySelectorAll(
          "link[rel=icon],link[rel=stylesheet],link[rel=manifest]",
        ),
      ].map((tag) => tag.href),
    };
  });
  assert.equal(installed.scope, site);
  assert.equal(installed.worker, site + "connect-sw.js?v=" + version);
  assert.equal(installed.start, site);
  assert.equal(installed.appScope, site);
  assert(
    installed.assets.every(
      (url) => url.startsWith(site) && !url.includes("/_dsh/"),
    ),
  );
  const device = await deviceFor(page, folder);
  await page.reload();
  await paired(page, folder);
  assert.equal(await page.locator("#welcome").count(), 0);
  await reply.waitFor();
  assert(device === (await deviceFor(page, folder)));
  assert(!(await deviceFor(page, second ? dir : other)));
  assert(client.sockets.length >= 2 && client.sockets.every(Boolean));
  assert.deepEqual(client.errors, []);
}
try {
  if (pages) await firstVisit();
  await connect(dir, false);
  await connect(other, true);
  for (const { page, folder } of clients) {
    await paired(page, folder);
    const serialized = await page.evaluate(() => JSON.stringify(localStorage));
    assert(!hosts.some((h) => serialized.includes(h.token)));
  }
  if (pages) {
    const { page, folder } = clients[0];
    await page.waitForFunction(async () => {
      const key = (await caches.keys()).find((k) =>
        k.startsWith("dsh-site:/dsh-connect/:dsh.connect.shell."),
      );
      return key && (await (await caches.open(key)).keys()).length === 4;
    });
    await page.context().setOffline(true);
    const offline = await page.context().newPage();
    const response = await offline.goto(site, {
      waitUntil: "domcontentloaded",
    });
    assert.equal(response.status(), 200);
    await offline.locator("[data-connect-local]").waitFor({ timeout: 30000 });
    assert(await deviceFor(offline, folder));
    await offline.close();
    console.log(
      "Pages subpath, scoped service worker, installed app and offline restart passed",
    );
  }
  assert(requests.length > 0);
  assert(
    requests.every(
      ({ method, path, auth, query }) =>
        method === "GET" &&
        !auth &&
        Object.hasOwn(assets, path) &&
        !path.startsWith("/v1/") &&
        !path.startsWith("/_dsh/") &&
        (!query ||
          (path === "/connect-sw.js"
            ? query === "?v=" + version
            : query === "?v=" + assets[path]?.[2] && !!assets[path]?.[2])),
    ),
  );
  console.log(
    "Two isolated users on one static site, independent relay-only hosts, link and QR pairing, replies and reload passed",
  );
} finally {
  for (const { page, folder } of clients)
    await revoke(page, folder).catch(() => {});
  await browser.close();
  staticSite.close();
  staticSite.closeAllConnections();
}
