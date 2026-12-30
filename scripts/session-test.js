// Run with scripts/e2e.js. Both temporary hosts use a local model that can
// only answer with a test marker. Never open the owner's DSH profile.
import assert from "node:assert/strict";
import { serveArchives } from "./web-archive.js";
import {
  dir,
  issue,
  paired,
  deviceFor,
  hostConfig,
  dismissIntro,
  command,
  openHosts,
} from "./browser.js";
import {
  browser,
  context,
  restartBrowser,
  errors,
  origin,
  sample,
  tab,
  waitForResult,
} from "./chats.js";

const other = process.env.SECOND_CONNECT_DIR;
const installed = process.env.TEST_WEB_MODE !== "browser";
const devices = new Map();
let page,
  site,
  step = "first-host";
const address = () => site?.origin ?? origin;
const chat = () => page.locator("[data-conversation-scroll]");
const editor = () =>
  page.locator('[data-composer-input][contenteditable="true"]:visible').first();
const actions = () =>
  page
    .locator("[data-sidebar-drawer]")
    .getByRole("button", { name: /^(新建会话|New session)$/ });
const row = (id) => page.locator('[data-row-key="session:' + id + '"]');
async function accept(folder) {
  // Confirm the reviewed host and observe the actual start of this switch.
  // Never return either identity to the log, even on a failed assertion.
  const host = hostConfig(folder).publicKey;
  await page.locator("#dsc-confirm").waitFor();
  assert(
    await page.evaluate(
      (id) => window.__DSH_CONNECT__.getSnapshot().review?.host === id,
      host,
    ),
    "Unexpected host in pairing review",
  );
  step = folder === dir ? "accept-first" : "accept-second";
  await page.locator("#dsc-confirm").tap();
  await page.waitForFunction(
    (id) => window.__DSH_CONNECT__.getSnapshot().current?.host === id,
    host,
    { timeout: 10000 },
  );
  step = folder === dir ? "link-first" : "link-second";
  await paired(page, folder);
  devices.set(folder, await deviceFor(page, folder));
  step = folder === dir ? "intro-first" : "intro-second";
  await dismissIntro(page);
}
// A successful switch must also release the previous DSH connection.
async function rememberConnection() {
  await page.evaluate(() => {
    const generation = dshTest.get("connection").generation;
    if (!generation.getSnapshot()) throw Error("Expected a live workspace");
    window.previousConnection = { generation, remote: dshTest.get("remote") };
  });
}
async function releasedConnection() {
  assert(
    await page.evaluate(() => {
      const old = window.previousConnection.generation;
      const next = dshTest.get("connection").generation;
      const released =
        old !== next && old.getSnapshot() === undefined && !!next.getSnapshot();
      if (released) delete window.previousConnection;
      return released;
    }),
    "Previous DSH connection still active after switch",
  );
}
async function sameShell() {
  assert(
    await page.evaluate(() => {
      const prior = window.savedShell;
      return (
        prior?.document === document &&
        prior.loader === window.__ModuleLoader__ &&
        prior.root === document.querySelector("#root").firstElementChild &&
        prior.sidebar ===
          document.querySelector("[data-connect-trigger=sidebar]")
      );
    }),
    "Host switch replaced the document or native shell",
  );
}
async function checkPairings() {
  await paired(page);
  await savedDevices();
}
async function savedDevices() {
  assert.equal(new URL(page.url()).origin, address());
  for (const [folder, id] of devices)
    assert(
      id && id === (await deviceFor(page, folder)),
      "Device pairing changed",
    );
}
async function drawer() {
  await page.locator("[data-sidebar-opener]").first().tap();
  await page
    .locator("[data-sidebar-drawer]:not([data-sidebar-collapsed])")
    .waitFor();
}
async function selected() {
  return page.evaluate(() => {
    const { byId } = dshTest.get("sessions").list.getSnapshot();
    return Object.keys(byId).find((id) => byId[id].retainedBy?.mainView);
  });
}
async function read(id, text) {
  await chat()
    .getByText(text, { exact: false })
    .first()
    .waitFor({ timeout: 18000 });
  assert.equal(await selected(), id);
}
async function select(id, text) {
  if ((await selected()) !== id) {
    await drawer();
    await row(id).tap();
  }
  await read(id, text);
}
// An existing nonempty chat must be replaced. DSH can reuse a previous
// blank session, so checking only the number of sessions would be wrong.
async function create(entry, marker, host = "Mobile") {
  step = marker + "-prior";
  const prior = await selected();
  assert(prior);
  await chat().locator("[data-message-bubble]").first().waitFor();
  await drawer();
  const button =
    entry === "workspace"
      ? page
          .locator(
            '[data-row-key^="workspace:"] button[aria-label*="新建会话"]',
          )
          .first()
      : entry === "brand"
        ? actions().first()
        : actions().last();
  // Observe the real RPC and its response. A returned blank may have existed
  // already. It must be the session the user sees when sending the first turn.
  await page.evaluate(() => {
    const rpc = window.__DSH_TRANSPORT__.rpc;
    const original = rpc.call;
    const observation = (window.createObservation = {
      count: 0,
      ids: [],
      restore() {
        rpc.call = original;
      },
    });
    rpc.call = async function (channel, method, ...args) {
      if (channel !== "/api" || method !== "session/create")
        return original.call(this, channel, method, ...args);
      observation.count++;
      const result = await original.call(this, channel, method, ...args);
      if (result.ok) observation.ids.push(result.value.sessionId);
      return result;
    };
  });
  step = marker + "-tap";
  await button.tap();
  await page
    .locator("[data-sidebar-drawer][data-sidebar-collapsed]")
    .waitFor({ timeout: 10000 });
  step = marker + "-selection";
  await page.waitForFunction(
    (previous) => {
      const { byId } = dshTest.get("sessions").list.getSnapshot();
      const selected = Object.keys(byId).filter(
        (id) => byId[id].retainedBy?.mainView,
      );
      const id = selected[0];
      return (
        selected.length === 1 &&
        id !== previous &&
        byId[id].blank &&
        window.createObservation.ids[0] === id
      );
    },
    prior,
    { timeout: 14000 },
  );
  // DSH publishes selection before React commits the blank conversation.
  // Require both, and check the RPC result again after the first reply.
  step = marker + "-blank";
  const messages = page.locator("[data-message-bubble]:visible");
  await messages.first().waitFor({ state: "hidden", timeout: 10000 });
  await editor().waitFor();
  assert.equal(await messages.count(), 0);
  const id = await selected();
  assert(id && id !== prior);
  step = marker + "-send";
  const prompt = "connect-test-" + marker;
  await editor().tap();
  await page.keyboard.insertText(prompt);
  await page.getByRole("button", { name: /^(发送消息|Send message)$/ }).tap();
  step = marker + "-reply";
  await read(id, "Fixture reply " + prompt + " from " + host);
  step = marker + "-rpc";
  assert(
    await page.evaluate((id) => {
      const record = window.createObservation;
      record.restore();
      return (
        record.count === 1 && record.ids.length === 1 && record.ids[0] === id
      );
    }, id),
    "Expected a single successful session/create for the active chat",
  );
  await chat().getByText(prompt, { exact: true }).first().waitFor();
  step = marker + "-errors";
  assert.deepEqual(errors, []);
  console.log(
    entry,
    "opened a distinct blank session and received",
    marker,
    "from",
    host,
  );
  return id;
}
async function restore(id, marker) {
  await waitForResult(
    page,
    async () => {
      const key = (await caches.keys()).find((k) =>
        k.startsWith("dsh.connect.shell."),
      );
      return !!key && (await (await caches.open(key)).keys()).length === 4;
    },
    null,
    { timeout: 20000, message: "missing installed DSH shell" },
  );
  // Allow the debounced conversation snapshot to reach IndexedDB.
  await page.waitForTimeout(1500);
  await page.close();
  await context.setOffline(true);
  page = await tab(installed);
  await page.goto(address(), { waitUntil: "domcontentloaded" });
  await page.locator("[data-connect-local]").waitFor({ timeout: 26000 });
  await read(id, marker);
  assert.equal(await editor().count(), 0);
  await drawer();
  assert.equal(await actions().count(), 0);
  await page.locator("[data-sidebar-toggle]").first().tap();
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await paired(page);
  await read(id, marker);
  console.log(
    "offline reading, no creation permission, reconnected to original conversation",
  );
}
// Let the real Service Worker update its four cached startup files. Never
// clear storage, unregister a worker, pair again or force an update.
async function waitForInstall(allowWaiting = false) {
  await waitForResult(
    page,
    async ({ cache, startup, allowWaiting }) => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      // WebKit can leave an installed update waiting for the last tab to
      // close. Only the intermediate step may return before activation.
      if (allowWaiting && registration?.waiting?.state === "installed")
        return true;
      if (
        registration?.active?.state !== "activated" ||
        registration.installing ||
        registration.waiting ||
        navigator.serviceWorker.controller !== registration.active
      )
        return false;
      // WebKit may discard Cache Storage on tab close. The app also stores a
      // verified startup set in IndexedDB. Require all four ZIP content hashes
      // from one store under the right version, regardless of storage policy.
      let bytes;
      if (await caches.has(cache)) {
        const entries = await (await caches.open(cache)).matchAll();
        if (entries.length === startup.length)
          bytes = await Promise.all(entries.map((res) => res.arrayBuffer()));
      }
      if (!bytes) {
        const db = await new Promise((resolve) => {
          const req = indexedDB.open("dsh.connect.static.v1");
          req.onupgradeneeded = () => req.transaction.abort();
          req.onerror = () => resolve(null);
          req.onsuccess = () => resolve(req.result);
        });
        if (!db) return false;
        try {
          bytes = await new Promise((resolve) => {
            const req = db
              .transaction("public")
              .objectStore("public")
              .get(cache.split(".").at(-1));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
          });
        } finally {
          db.close();
        }
      }
      if (bytes?.length !== startup.length) return false;
      const actual = await Promise.all(
        bytes.map(async (row) => {
          const hash = await crypto.subtle.digest("SHA-256", row);
          return btoa(String.fromCharCode(...new Uint8Array(hash)));
        }),
      );
      return actual.sort().every((sum, i) => sum === startup[i]);
    },
    { ...site.current.install, allowWaiting },
    {
      timeout: 40000,
      message: "Verified startup files missing after activation",
    },
  );
}
async function client() {
  return page.evaluate(() =>
    new URL(
      document.querySelector('script[src*="/client.js?v="]').src,
    ).searchParams.get("v"),
  );
}
async function installedVersion() {
  await waitForInstall();
  assert.equal(await client(), site.current.client);
  assert.equal(
    await page.evaluate(() => navigator.serviceWorker.controller.scriptURL),
    site.origin + "/connect-sw.js?v=" + site.current.version,
    "The active worker must match the installed Web ZIP",
  );
}
async function transition(phase) {
  step = phase;
  // A cached launch checks for new bytes at the old worker URL. Once the
  // updated document opens, it registers the same bytes at its versioned
  // URL. Either worker can wait for the last WebKit tab to close. Allow
  // one close per distinct transition, never retry a stuck registration.
  const handled = new Set();
  let restart = true;
  for (;;) {
    await page.close();
    if (restart) await restartBrowser();
    page = await tab(installed);
    await page.goto(site.origin, { waitUntil: "domcontentloaded" });
    // The first document can still be the cached version. Its worker may
    // retire while serving DSH modules. Verify its stored identities now
    // and require a live DSH connection on the fully activated version.
    await savedDevices();
    await waitForInstall(true);
    const waiting = await page.evaluate(
      async () =>
        (await navigator.serviceWorker.getRegistration("/"))?.waiting
          ?.scriptURL,
    );
    if (!waiting && (await client()) === site.current.client) break;
    const reason = waiting || "cached document";
    assert(
      handled.size < 3 && !handled.has(reason),
      "Web ZIP update did not progress after closing the last tab",
    );
    handled.add(reason);
    restart = Boolean(waiting);
    console.log(
      phase,
      waiting
        ? "closing the browser for a waiting worker"
        : "reopening the cached document",
    );
  }
  await checkPairings();
  await installedVersion();
  console.log(phase, "loaded the expected Web ZIP with unchanged pairings");
}
try {
  if (process.env.WEB_BASELINE) {
    site = await serveArchives(
      process.env.WEB_BASELINE,
      process.env.WEB_RELEASE,
    );
    assert.notEqual(site.origin, origin);
  }
  page = await tab(installed);
  const invitation = new URL(issue());
  await page.goto(address() + "/" + invitation.hash, {
    waitUntil: "domcontentloaded",
  });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => {
    __DSH_CONNECT__.mode("relay");
    __DSH_CONNECT__.previewMode("resume");
  });
  await accept(dir);
  await sample(page, 3, "Original chat", "ORIGINAL");
  const original = await selected();
  if (site) {
    await installedVersion();
    await read(original, "ORIGINAL");
    console.log("Baseline connected with an existing conversation");
    site.upgrade();
    await transition("Upgrade");
    await select(original, "ORIGINAL");
  }
  const first = await create("sidebar", "alpha");
  if (site) {
    step = "first-refresh";
    await page.reload({ waitUntil: "domcontentloaded" });
    await checkPairings();
    await installedVersion();
    await select(first, "Fixture reply connect-test-alpha from Mobile");
    console.log("First reply persisted after refresh");
  }
  await select(original, "ORIGINAL");
  await select(first, "Fixture reply connect-test-alpha");
  if (!site) await restore(first, "Fixture reply connect-test-alpha");
  const next = await create("sidebar", "bravo");
  await select(first, "Fixture reply connect-test-alpha");
  await select(next, "Fixture reply connect-test-bravo");
  step = "add-second";
  if (site) {
    page.on("pageerror", (error) => {
      // Report only known components of an uncaught browser error. Its
      // actual message and stack may include a session URL.
      const detail = String(error.message) + " " + String(error.stack);
      const tags = [
        "abort",
        "cancel",
        "remote",
        "gateway",
        "connection",
        "workspace",
        "storage",
        "socket",
        "unavailable",
        "undefined",
        "dispose",
        "session",
      ].filter((word) => detail.toLowerCase().includes(word));
      console.log("Web ZIP diagnostic", step, "exception", ...tags);
    });
  }
  // Retain the actual objects, including the native sidebar that handles
  // the next tap. Navigation timestamps cannot detect a remounted shell.
  await page.evaluate(() => {
    window.savedShell = {
      document,
      loader: window.__ModuleLoader__,
      root: document.querySelector("#root").firstElementChild,
      sidebar: document.querySelector("[data-connect-trigger=sidebar]"),
    };
  });
  await openHosts(page);
  await page.getByRole("button", { name: "添加主机", exact: true }).tap();
  await page
    .locator('textarea[aria-label="配对码或邀请链接"]')
    .fill(issue(other));
  await page.getByRole("button", { name: "下一步" }).tap();
  step = "review-second";
  await rememberConnection();
  await accept(other);
  step = "second-release";
  await releasedConnection();
  step = "second-shell";
  await sameShell();
  step = "second-isolation";
  assert.equal(await row(next).count(), 0);
  step = "import-second";
  await sample(page, 3, "Second host", "SECOND");
  const second = await create("sidebar", "charlie", "Office");
  await create("workspace", "delta", "Office");
  await select(second, "Fixture reply connect-test-charlie");
  step = "switch-back";
  await openHosts(page);
  await page.locator(".dsc-choose:enabled").first().tap();
  await rememberConnection();
  await page.getByRole("button", { name: "确认切换" }).tap();
  step = "return-link";
  await checkPairings();
  step = "return-release";
  await releasedConnection();
  step = "return-shell";
  await sameShell();
  step = "return-history";
  await select(next, "Fixture reply connect-test-bravo");
  step = "return-isolation";
  assert.equal(await row(second).count(), 0);
  step = "return-errors";
  assert.deepEqual(errors, []);
  const final = await create("brand", "echo");
  step = "final-refresh";
  await page.reload({ waitUntil: "domcontentloaded" });
  await checkPairings();
  await select(final, "Fixture reply connect-test-echo from Mobile");
  await select(original, "ORIGINAL");
  if (site) {
    await installedVersion();
    site.rollback();
    await transition("Rollback");
    await select(first, "Fixture reply connect-test-alpha from Mobile");
    await select(final, "Fixture reply connect-test-echo from Mobile");
    await select(original, "ORIGINAL");
    console.log("Original and new conversations readable after rollback");
  }
  assert.deepEqual(errors, []);
  console.log(
    "A → B → A on one page, correct hosts, persisted history, no page errors",
  );
} catch (error) {
  // Never print the URL, host identity, browser text or an invitation in CI.
  // Only fixed diagnostic labels may pass through the release log filter.
  if (site && page && !page.isClosed()) {
    const state = await page
      .evaluate(() => {
        const model = window.__DSH_CONNECT__?.getSnapshot();
        const known = (values, current) =>
          values.split(" ").find((v) => v === current);
        // Earlier hosts can have reached "live" on this same document.
        const marks = performance
          .getEntriesByType("mark")
          .map((row) => row.name);
        const recent = marks.slice(
          Math.max(0, marks.lastIndexOf("dsh-connect:dial")),
        );
        const reached =
          "boot dial socket handshake authorized manifest modules core-ready plugins live"
            .split(" ")
            .filter((stage) => recent.includes("dsh-connect:" + stage));
        const phase = known(
          "idle dialing loading connected recovering",
          model?.phase,
        );
        const status = known(
          "loadFailed permissions unreachable identity refused secureFailed version unsupported unpaired " +
            "timedOut loadTimeout noDirect saveKey upgradeHost directLost address timeout interrupted " +
            "invalidInvite missingHost unreadable networkLost storageRequired cacheExpired",
          model?.message,
        );
        // A host can authenticate while DSH still waits on the old gateway.
        // Only report public lifecycle states, never entry names or URLs.
        const ctx = window.dshTest;
        const modules = ctx?.modules;
        const previous = window.previousConnection;
        const streams = previous?.remote?.streams;
        const kept = (name) =>
          modules?.manifest.modules.some(
            (row) => row.id === "@deepseek-ai/dsh-" + name,
          );
        const entries = [...(ctx?.get("loader")?.entries() ?? [])];
        const busy = (name) =>
          entries.some(
            (entry) =>
              entry.options.name === "@deepseek-ai/dsh-" + name &&
              entry.fiber?.inertia,
          );
        return [
          phase || "unknown",
          status || (model?.message ? "other" : "none"),
          model?.review ? "review" : "closed",
          navigator.serviceWorker?.controller ? "controlled" : "uncontrolled",
          model?.hosts?.length === 2 ? "two-hosts" : "single-host",
          ...reached,
          document.hidden ? "hidden" : "visible",
          document.querySelector("#root")?.inert ? "inert" : "interactive",
          modules?.entries.state.getSnapshot().syncing ? "syncing" : "settled",
          modules?.manifest.modules.length ===
          window.__DSH_BOOT__?.entries.length
            ? "shell"
            : "expanded",
          ...["api-remotes", "api-gateway", "client-connection"]
            .filter(kept)
            .map((name) => "kept-" + name),
          ...(previous
            ? [
                previous.generation.getSnapshot()
                  ? "previous-live"
                  : "previous-off",
                previous.remote?.events?.activeGeneration
                  ? "events-open"
                  : "events-off",
                streams?.disposed ? "disposed" : "pending",
                streams?.socketClosures?.size ? "sockets-open" : "sockets-off",
                previous.remote?.namespaces?.size
                  ? "namespaces-open"
                  : "namespaces-off",
              ]
            : []),
          ...[
            "api-remotes",
            "client-connection",
            "api-gateway",
            "cordis-client-runner",
          ].filter(busy),
        ].join(" ");
      })
      .catch(() => "unavailable");
    const kind = ["TimeoutError", "TypeError", "AssertionError"].find(
      (name) => name === error.name,
    );
    const pageError = [
      "AbortError",
      "Error",
      "TypeError",
      "ReferenceError",
      "InvalidStateError",
      "SecurityError",
      "NetworkError",
      "RangeError",
      "NotFoundError",
    ].find((name) => name === errors[0]);
    console.log(
      "Web ZIP diagnostic",
      step,
      kind || "failure",
      errors.length ? "page-" + (pageError || "error") : "page-clean",
      state,
    );
  }
  throw error;
} finally {
  try {
    for (const [folder, id] of devices) if (id) command(folder, "revoke", id);
  } finally {
    site?.close();
    await browser.close();
  }
}
