// Run through scripts/e2e.js. Use the plugin's real loopback client as the
// repeatable CI entry point. The native installer requires a separate GUI run.
import {
  prepareCollision,
  interleave,
  checkHostHistory,
} from "./desktop-interleave.js";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  launch,
  dir,
  ownerURL,
  command,
  hostConfig,
  dismissIntro,
  openHosts,
} from "./browser.js";
import { DESKTOP_STORE } from "../ui/model.js";

assert.equal(process.env.CONNECT_TEST_FIXTURE, "1");
const other = process.env.SECOND_CONNECT_DIR;
const host = hostConfig(other);
assert(!host.url && !host.direct && !host.rtc);
const files = join(other, "work", "deepseek-harness", "default-workspace");
mkdirSync(files, { recursive: true });
writeFileSync(join(files, "office-only.txt"), "Office synthetic workspace");
const browser = await launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 850 },
  locale: "en-US",
});
const p = await context.newPage();
p.setDefaultTimeout(25000);
const iframe = p.locator("iframe[data-connect-workspace]");
const reply = "Fixture reply connect-test-inapp from Office";
let joins = 0;
p.on("websocket", (ws) => {
  if (new URL(ws.url()).pathname.startsWith("/v1/join/")) joins++;
});
await p.addInitScript(() => {
  const Native = window.WebSocket;
  window.WebSocket = class extends Native {
    constructor(...args) {
      super(...args);
      if (new URL(this.url).pathname.startsWith("/v1/join/"))
        window.fixtureRelay = this;
    }
  };
});
const composer = (f) =>
  f.locator("[data-composer-input][contenteditable=true]:visible").first();
async function view() {
  await iframe.waitFor();
  const f = await (await iframe.elementHandle()).contentFrame();
  await composer(f).waitFor();
  assert.equal(context.pages().length, 1);
  assert(await p.evaluate(() => document.querySelector("#root").inert));
  return f;
}
async function select() {
  await openHosts(p);
  await p.locator(".dsc-choose").filter({ hasText: "Office" }).click();
  const f = await view();
  await f
    .locator("[data-conversation-scroll]")
    .getByText(reply)
    .first()
    .waitFor();
  return f;
}
async function local(f) {
  await f.locator("[data-connect-trigger=sidebar]").click();
  await p.locator("[data-connect-local]").click();
  await iframe.waitFor({ state: "detached" });
  assert(!(await p.evaluate(() => document.querySelector("#root").inert)));
  assert(!(await p.locator("#root").innerText()).includes(reply));
}
try {
  await p.goto(ownerURL(dir), { waitUntil: "domcontentloaded" });
  await p.locator("[data-connect-trigger=sidebar]").waitFor();
  await dismissIntro(p);
  await openHosts(p);
  assert.equal(await p.locator("[data-connect-trigger]").count(), 1);
  await p.getByRole("dialog", { name: "Add host" }).waitFor();
  assert.equal(await p.locator("[data-connect-setup], .dsc-add").count(), 0);
  command(other, "invite", "--no-print");
  const code = readFileSync(join(other, "invite.txt"), "utf8").trim();
  assert(code.startsWith("dsh-connect:"));
  await p.locator("[data-connect-settings] textarea").fill(code);
  await p.locator("[data-connect-settings] form [type=submit]").click();
  assert.equal(await p.locator("[data-connect-settings] select").count(), 0);
  await p.locator("#dsc-confirm").click();
  const f = await view();
  assert.equal(joins, 1);
  await composer(f).fill("connect-test-inapp");
  await composer(f).press("Enter");
  await f
    .locator("[data-conversation-scroll]")
    .getByText(reply)
    .first()
    .waitFor();
  console.log(
    "In-app chat answered on a second isolated DSH, relay only, no Web URL",
  );
  await f.getByRole("button", { name: "Open right sidebar" }).click();
  await f.getByText("Workspace files", { exact: true }).click();
  await f.getByText("office-only.txt", { exact: true }).first().click();
  await f
    .getByText("Office synthetic workspace", { exact: false })
    .first()
    .waitFor();
  const draft = "unsent fixture";
  await composer(f).fill(draft);
  await p.evaluate(() => window.fixtureRelay.close());
  await p.waitForFunction(
    () =>
      performance.getEntriesByName("dsh-connect:authorized").length >= 2 &&
      document.querySelector("iframe[data-connect-workspace]")?.inert === false,
  );
  assert.equal(joins, 2);
  assert((await composer(f).innerText()).includes(draft));
  await composer(f).fill("");
  await local(f);
  const second = await select();
  assert(f !== second);
  await local(second);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator("[data-connect-trigger=sidebar]").waitFor();
  await dismissIntro(p);
  assert.equal(await iframe.count(), 0);
  await local(await select());
  const localView = await prepareCollision(p);
  const guest = await select();
  const prior = await guest.evaluate(
    () => JSON.parse(localStorage.getItem("dsh.sessions.current")).sessionId,
  );
  await guest
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click();
  await guest.waitForFunction((id) => {
    const selected = JSON.parse(
      localStorage.getItem("dsh.sessions.current") || "{}",
    ).sessionId;
    return (
      !!selected &&
      id !== selected &&
      !document.querySelector(
        "[data-conversation-scroll] [data-message-bubble]",
      )
    );
  }, prior);
  const remoteView = await prepareCollision(guest);
  await interleave({
    p,
    f: guest,
    local: localView,
    remote: remoteView,
    localTrace: join(dir, "test-trace"),
    remoteTrace: join(other, "test-trace"),
    returnLocal: local,
    returnRemote: async () => {
      await openHosts(p);
      await p.locator("[data-connect-local]:disabled").waitFor();
      await p.locator(".dsc-choose").filter({ hasText: "Office" }).click();
      return view();
    },
  });

  checkHostHistory(join(dir, "home", ".dsh"), localView.session, false);
  checkHostHistory(join(other, "home", ".dsh"), remoteView.session, true);
  console.log(
    "Host session logs confirm A=0, B=1 with exactly one response and no sent draft",
  );
  const device = await p.evaluate(
    ({ store, host }) => JSON.parse(localStorage.getItem(store))[host]?.device,
    { store: DESKTOP_STORE, host: host.publicKey },
  );
  assert(
    device &&
      Object.hasOwn(
        JSON.parse(readFileSync(join(other, "devices.json"))).allowed,
        device,
      ),
  );
  command(other, "revoke", device);
  console.log(
    "Isolated file read, reconnect, unsent draft, Local switch and session selection survived",
  );
} finally {
  await browser.close();
}
