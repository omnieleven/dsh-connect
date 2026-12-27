// Device typography on a standalone-sized client with two disposable hosts.
// Use real Markdown, the native Settings slot and a full offline page restart.
import assert from "node:assert/strict";
import {
  browser,
  context,
  tab,
  origin,
  sample,
  seat,
  same,
  errors,
} from "./chats.js";
import {
  dir,
  issue,
  deviceFor,
  command,
  dismissIntro,
  paired,
  openHosts,
} from "./browser.js";

const other = process.env.SECOND_CONNECT_DIR;
assert(other && other !== dir);
const devices = new Map();
const narrow = { width: 320, height: 568 };
const title = "检查小屏幕上的长标题、阅读位置和离线会话".repeat(4);
const address = "https://example.org/" + "long-url-segment".repeat(14);
const markdown =
  "\n\nUse `lineHeight` to check the size.\n\n```js\nconst sentence = 'readable lines on a phone, with horizontal code scrolling';\n```";
let page;

async function metrics(text, code, connected = true, phone = true) {
  const pane = page.locator("[data-conversation-scroll]");
  await pane.locator("pre code").first().waitFor({ timeout: 16000 });
  const result = await page.evaluate(() => {
    const root = document.querySelector("[data-conversation-scroll]");
    const box = (sel) => {
      const element = root.querySelector(sel);
      if (!element) return;
      const style = getComputedStyle(element);
      return {
        px: parseFloat(style.fontSize),
        height: parseFloat(style.lineHeight),
      };
    };
    const composer = document.querySelector("[data-composer-input]");
    return {
      text: box("p"),
      list: box("li"),
      inline: box("p code"),
      code: box("pre code"),
      user: box('[data-chat-flow-kind="user"] [data-message-bubble]'),
      input: composer && parseFloat(getComputedStyle(composer).fontSize),
      scale: visualViewport.scale,
      scroll: document.documentElement.scrollWidth - innerWidth,
      width: root.scrollWidth - root.clientWidth,
      raw: dshTest.get("theme")?.getTheme()?.fontSizes,
    };
  });
  console.log("Typography", JSON.stringify(result));
  assert.equal(result.text.px, text);
  assert(result.text.height >= text * 1.35);
  assert.equal(result.list.px, text);
  assert(Math.abs(result.inline.px - text * 0.875) < 0.1);
  assert.equal(result.user.px, text);
  assert.equal(result.code.px, code);
  if (connected && phone) assert(result.input >= 16);
  assert.equal(result.scale, 1);
  assert(result.scroll <= 1 && result.width <= 1);
  if (connected)
    assert.deepEqual(result.raw, { text: 14, code: 11, terminal: 13 });
}
async function change(value, offline = false) {
  if (offline) await page.locator("[data-connect-local] button").last().click();
  else await openHosts(page);
  const select = page.locator("[data-connect-settings] [data-reading-size]");
  await select.waitFor();
  assert(
    await page.evaluate(() =>
      [".dsc-modal", ".dsc-scroll", ".dsc-reading"].every((name) => {
        const el = document.querySelector(name);
        return el && el.scrollWidth <= el.clientWidth + 1;
      }),
    ),
  );
  await select.selectOption(value);
  assert.equal(await select.inputValue(), value);
  await page.evaluate(() => __DSH_CONNECT__.hide());
  await page.locator("[data-connect-settings]").waitFor({ state: "hidden" });
  const mask = page.locator("[data-sidebar-mask]");
  // The closed drawer keeps its transparent mask in the DOM on WebKit.
  // Opening settings from the offline composer never opens the drawer.
  const open = page.locator(
    "[data-sidebar-drawer]:not([data-sidebar-collapsed])",
  );
  if (await open.isVisible()) {
    const rect = await mask.boundingBox();
    await mask.click({
      position: { x: rect.width - 6, y: rect.height / 2 },
      timeout: 5000,
    });
    await open.waitFor({ state: "hidden", timeout: 5000 });
  }
  await page.waitForTimeout(420);
}
async function reopen(label) {
  const viewport = page.viewportSize();
  await page.waitForTimeout(850);
  await page.close();
  await context.setOffline(true);
  page = await tab();
  await page.setViewportSize(viewport);
  const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await page.locator("[data-connect-local]").waitFor({ timeout: 22000 });
  await page
    .locator("[data-conversation-scroll]")
    .getByText(label, { exact: false })
    .first()
    .waitFor();
  await page.waitForTimeout(540);
  assert.equal(await page.locator("[data-composer-input]:visible").count(), 0);
}
async function resume(folder) {
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await paired(page, folder);
  await page.waitForTimeout(400);
}
async function keyboard(show) {
  await page.evaluate((show) => {
    const vp = window.visualViewport;
    if (show) {
      document
        .querySelector("[data-composer-input]")
        .focus({ preventScroll: true });
      Object.defineProperty(vp, "height", { value: 288, configurable: true });
      Object.defineProperty(vp, "offsetTop", { value: 22, configurable: true });
    } else {
      document.activeElement?.blur();
      delete vp.height;
      delete vp.offsetTop;
    }
    vp.dispatchEvent(new Event("resize"));
  }, show);
  await page.waitForTimeout(480);
  const result = await page.evaluate(() => {
    const editor = document
      .querySelector("[data-composer-input]")
      .getBoundingClientRect();
    const viewport = visualViewport;
    return {
      active: document.documentElement.hasAttribute("data-connect-keyboard"),
      visible:
        editor.top >= viewport.offsetTop - 1 &&
        editor.bottom <= viewport.offsetTop + viewport.height + 1,
      available: document.querySelector("[data-conversation-scroll]")
        .clientHeight,
      extra: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.equal(result.active, show);
  assert(
    result.visible && result.available > 0 && result.extra <= 1,
    JSON.stringify(result),
  );
}
async function smallPhone() {
  const selection = () =>
    page.evaluate(() => {
      const list = dshTest.get("sessions").list.getSnapshot();
      const id = list.ids.find((key) => list.byId[key].retainedBy?.mainView);
      return { id, title: list.byId[id]?.title };
    });
  await page.setViewportSize(narrow);
  await page.waitForTimeout(480);
  await change("22");
  await metrics(22, 16);
  const pane = page.locator("[data-conversation-scroll]");
  await pane
    .getByText(address, { exact: true })
    .first()
    .waitFor({ timeout: 6000 });
  await pane.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
  await page.waitForTimeout(600);
  const position = await seat(page);
  assert(position.key && position.distance > 500);
  await keyboard(true);
  same(position, await seat(page));
  await keyboard(false);
  same(position, await seat(page));
  // Opening an imported session can normalize its original title. Compare
  // the actual DSH model across the restart, including the full stored title.
  const current = await selection();
  assert(current.id && current.title?.length >= 20);
  assert(title.startsWith(current.title));
  await reopen("设备 B");
  await metrics(22, 16, false);
  same(position, await seat(page));
  assert.deepEqual(await selection(), current);
  await page.locator("[data-sidebar-opener]").first().tap();
  // The native layout elides long labels to fit the available row width.
  const row = page.locator(`[data-row-key="session:${current.id}"]`).first();
  await row.waitFor({ timeout: 8000 });
  await page.waitForTimeout(350);
  assert((await row.innerText()).includes(title.slice(0, 8)));
  assert(
    await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.left >= -1 &&
        r.right <= innerWidth + 1 &&
        el.querySelector('[data-available="true"]') !== null
      );
    }),
  );
  await row.tap();
  await resume(other);
  assert.deepEqual(await selection(), current);
  same(position, await seat(page));
  await change("auto");
  await metrics(16, 14);
  await page.setViewportSize({ width: 1200, height: 860 });
  await page.waitForTimeout(600);
  await metrics(14, 11, true, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(460);
  console.log(
    "320 px, 22 px text, long Chinese title, URL, code, list, keyboard, offline restore and wide layout passed",
  );
}
try {
  page = await tab();
  await page.goto(issue(), { waitUntil: "domcontentloaded" });
  await page.locator("#dsc-confirm").waitFor();
  await page.evaluate(() => __DSH_CONNECT__.mode("relay"));
  const policy = page.locator("[data-preview-mode]");
  assert.equal(await policy.inputValue(), "recent");
  await policy.selectOption("resume");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("dsh.connect.preview")),
    null,
  );
  await page.locator("#dsc-confirm").click();
  await paired(page);
  devices.set(dir, await deviceFor(page));
  await dismissIntro(page);
  await sample(page, 5, "Local reading", "设备 A", true, markdown);
  await page.waitForTimeout(700);
  await metrics(16, 14);
  await page
    .locator("[data-conversation-scroll]")
    .evaluate((el) => (el.scrollTop = 920));
  await page.waitForTimeout(450);
  const before = await seat(page);
  await change("18");
  await metrics(18, 16);
  same(before, await seat(page));
  await reopen("设备 A");
  await metrics(18, 16, false);
  same(before, await seat(page));
  await change("17", true);
  await metrics(17, 15, false);
  await resume(dir);
  await metrics(17, 15);
  same(before, await seat(page));
  await change("host");
  await metrics(14, 11);
  await change("20");
  await metrics(20, 16);
  await page.evaluate((invite) => {
    window.testBeforeSwitch = document.getElementById("root");
    __DSH_CONNECT__.inspect(invite);
    __DSH_CONNECT__.accept();
  }, issue(other));
  await paired(page, other);
  devices.set(other, await deviceFor(page, other));
  await dismissIntro(page);
  assert(
    await page.evaluate(
      () => testBeforeSwitch === document.getElementById("root"),
    ),
  );
  await sample(
    page,
    4,
    title,
    "设备 B",
    true,
    markdown +
      "\n\n- " +
      address +
      "\n- " +
      "中文列表换行".repeat(8) +
      "\n\n```txt\n" +
      "0123456789".repeat(13) +
      "\n```",
  );
  await metrics(20, 16);
  await reopen("设备 B");
  assert(
    !(await page.locator("[data-conversation-scroll]").innerText()).includes(
      "设备 A",
    ),
  );
  await metrics(20, 16, false);
  await resume(other);
  await smallPhone();
  const opener = page.locator("[data-sidebar-opener]").first();
  if (await opener.isVisible()) await opener.click();
  await page.locator('[data-slot="sidebar.settings"] button').first().click();
  await page
    .getByText(/^(设置|Settings)$/)
    .last()
    .click();
  const reader = page.locator("[data-reading-size]").first();
  await reader.selectOption("19", { timeout: 12000 });
  assert.equal(await reader.inputValue(), "19");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("dsh.connect.readingSize")),
    "19",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Native General and Connect use one local reading size across hosts, cold starts and offline reading",
  );
} finally {
  for (const [folder, id] of devices) if (id) command(folder, "revoke", id);
  await browser.close();
}
