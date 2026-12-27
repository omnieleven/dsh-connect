// An early reading position sits beyond both DSH's first 50 messages and
// its larger 200-message jump window. A transient auto-page must not pin
// an unrelated later message after the jump has landed.
import assert from "node:assert/strict";
import {
  dir,
  issue,
  paired,
  deviceFor,
  dismissIntro,
  command,
} from "./browser.js";
import {
  browser,
  context,
  tab,
  errors,
  origin,
  sample,
  seat,
  same,
} from "./chats.js";
const title = "阅读位置与历史分页";
const pane = "[data-conversation-scroll]";
let page, device;
async function offline() {
  await page.close();
  await context.setOffline(true);
  page = await tab();
  const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await page.locator("[data-connect-local]").waitFor({ timeout: 30000 });
  await page.waitForFunction(
    () => performance.getEntriesByName("dsh-connect:cache-position").length > 0,
    null,
    { timeout: 20000 },
  );
  await page.waitForTimeout(540);
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 0);
  assert(!(await page.locator(pane).innerText()).includes("PRIVATE_THOUGHT"));
}
try {
  page = await tab();
  await page.goto(issue(), { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => {
    __DSH_CONNECT__.mode("relay");
    __DSH_CONNECT__.previewMode("resume");
  });
  await page.locator("#dsc-confirm").click();
  await paired(page);
  device = await deviceFor(page);
  await dismissIntro(page);
  await sample(page, 116, title);
  const counts = await page.evaluate(async (title) => {
    const sessions = dshTest.get("sessions");
    const id = Object.values(sessions.list.getSnapshot().byId).find(
      (s) => s.title === title,
    ).id;
    const binding = sessions.binding(id);
    const count = () => binding.eventSource.getSnapshot().entries.length;
    const before = count();
    await binding.session.loadThrough(2);
    return [before, count()];
  }, title);
  assert(counts[0] < counts[1]);
  await page.waitForFunction(
    () => document.querySelectorAll("[data-chat-anchor-key]").length > 230,
    null,
    { timeout: 24000 },
  );
  await page.waitForTimeout(1100);
  await page.locator(pane).evaluate((el) => (el.scrollTop = 1390));
  await page.waitForTimeout(1300);
  const start = await seat(page);
  assert(start.rows > 200 && start.distance > 10000);
  await offline();
  const local = await seat(page);
  assert(local.rows > 20 && local.rows <= 80);
  same(start, local);
  await page.locator(pane).evaluate((el) => {
    window.initialScroll = el;
    el.scrollTop += 326;
  });
  await page.waitForTimeout(590);
  const moved = await seat(page);
  assert.notEqual(moved.key, start.key);
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await paired(page);
  await page.waitForTimeout(1100);
  assert(
    await page.locator(pane).evaluate((el) => window.initialScroll === el),
  );
  same(moved, await seat(page));
  console.log(
    "the selected early turn stayed in the same DSH view after paging beyond the opening window",
  );
  await offline();
  same(moved, await seat(page));
  assert.deepEqual(errors, []);
  console.log(
    "reloading offline preserved the updated long-conversation anchor",
  );
} finally {
  if (device) command(dir, "revoke", device);
  await browser.close();
}
