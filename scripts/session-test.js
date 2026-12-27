// Run with scripts/e2e.js. Both temporary hosts use a local model that can
// only answer with a test marker. Never open the owner's DSH profile.
import assert from "node:assert/strict";
import {
  dir,
  issue,
  paired,
  deviceFor,
  dismissIntro,
  command,
  openHosts,
} from "./browser.js";
import {
  browser,
  context,
  errors,
  origin,
  sample,
  tab,
  waitForResult,
} from "./chats.js";

const other = process.env.SECOND_CONNECT_DIR;
const installed = process.env.TEST_WEB_MODE !== "browser";
const devices = new Map();
let page;
const chat = () => page.locator("[data-conversation-scroll]");
const editor = () =>
  page.locator('[data-composer-input][contenteditable="true"]:visible').first();
const actions = () =>
  page
    .locator("[data-sidebar-drawer]")
    .getByRole("button", { name: /^(新建会话|New session)$/ });
const row = (id) => page.locator('[data-row-key="session:' + id + '"]');
async function connected(folder) {
  await paired(page, folder);
  devices.set(folder, await deviceFor(page, folder));
  await dismissIntro(page);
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
  await drawer();
  await row(id).tap();
  await read(id, text);
}
// An existing nonempty chat must be replaced. DSH can reuse a previous
// blank session, so checking only the number of sessions would be wrong.
async function create(entry, marker) {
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
  await button.tap();
  await page
    .locator("[data-sidebar-drawer][data-sidebar-collapsed]")
    .waitFor({ timeout: 10000 });
  await page.waitForFunction(
    (previous) => {
      const { byId } = dshTest.get("sessions").list.getSnapshot();
      return Object.keys(byId).some(
        (id) =>
          id !== previous && byId[id].retainedBy?.mainView && byId[id].blank,
      );
    },
    prior,
    { timeout: 14000 },
  );
  await editor().waitFor();
  assert.equal(await page.locator("[data-message-bubble]:visible").count(), 0);
  const id = await selected();
  const prompt = "connect-test-" + marker;
  await editor().tap();
  await page.keyboard.insertText(prompt);
  await page.getByRole("button", { name: /^(发送消息|Send message)$/ }).tap();
  await read(id, "Fixture reply " + prompt);
  await chat().getByText(prompt, { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log(entry, "opened a distinct blank session and received", marker);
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
  await page.goto(origin, { waitUntil: "domcontentloaded" });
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
try {
  page = await tab(installed);
  await page.goto(issue(), { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => {
    __DSH_CONNECT__.mode("relay");
    __DSH_CONNECT__.previewMode("resume");
  });
  await page.locator("#dsc-confirm").tap();
  await connected(dir);
  await sample(page, 3, "Original chat", "ORIGINAL");
  const original = await selected();
  const first = await create("sidebar", "alpha");
  await select(original, "ORIGINAL");
  await select(first, "Fixture reply connect-test-alpha");
  await restore(first, "Fixture reply connect-test-alpha");
  const next = await create("sidebar", "bravo");
  await select(first, "Fixture reply connect-test-alpha");
  await select(next, "Fixture reply connect-test-bravo");
  const epoch = await page.evaluate(() => performance.timeOrigin);
  await openHosts(page);
  await page.getByRole("button", { name: "添加主机", exact: true }).tap();
  await page.locator('textarea[aria-label="邀请链接"]').fill(issue(other));
  await page.getByRole("button", { name: "下一步" }).tap();
  await page.locator("#dsc-confirm").tap();
  await connected(other);
  await sample(page, 3, "Second host", "SECOND");
  const second = await create("sidebar", "charlie");
  await create("workspace", "delta");
  await select(second, "Fixture reply connect-test-charlie");
  await openHosts(page);
  await page.locator(".dsc-choose:enabled").first().tap();
  await page.getByRole("button", { name: "确认切换" }).tap();
  await paired(page);
  assert.equal(await page.evaluate(() => performance.timeOrigin), epoch);
  await select(next, "Fixture reply connect-test-bravo");
  assert.equal(await row(second).count(), 0);
  const final = await create("brand", "echo");
  await page.reload({ waitUntil: "domcontentloaded" });
  await paired(page);
  await select(final, "Fixture reply connect-test-echo");
  await select(original, "ORIGINAL");
  assert.deepEqual(errors, []);
  console.log(
    "A → B → A on one page, correct hosts, persisted history, no page errors",
  );
} finally {
  try {
    for (const [folder, id] of devices) if (id) command(folder, "revoke", id);
  } finally {
    await browser.close();
  }
}
