// A real DSH import and a browser-owned network failure in the disposable
// test workspace. No account login, model request or existing data required.
import { zipSync, strToU8 } from "fflate";
import assert from "node:assert/strict";

import { chromium, webkit, firefox } from "playwright-core";
import {
  launch,
  mobile,
  dir,
  hostConfig,
  browserExecutable,
} from "./browser.js";
assert.equal(process.env.CONNECT_TEST_FIXTURE, "1", "Run with scripts/e2e.js");
const engine = process.env.TEST_ENGINE || "chromium";
assert(["chromium", "webkit", "firefox"].includes(engine));
// An installed app retains its profile across browser restarts. The
// archive runner supplies a separate, disposable path under its temp root.
const profile = process.env.WEB_PROFILE;
const regular = Boolean(profile) || engine === "firefox";
async function openBrowser() {
  if (regular) {
    const type = { chromium, webkit, firefox }[engine];
    return type.launchPersistentContext(profile || "", {
      ...mobile,
      isMobile: engine !== "firefox",
      executablePath:
        engine === "chromium" ? browserExecutable() : type.executablePath(),
    });
  }
  if (engine === "webkit")
    return webkit.launch({ executablePath: webkit.executablePath() });
  return launch();
}
export let browser = await openBrowser();
export let context = regular ? browser : await browser.newContext(mobile);
export async function restartBrowser() {
  assert(profile, "A disposable browser profile is required");
  await browser.close();
  browser = context = await openBrowser();
}

export const errors = [];

// waitForFunction treats a Promise as truthy before it resolves. Poll the
// resolved boolean for checks involving an RPC or an IndexedDB transaction.
export async function waitForResult(
  page,
  check,
  arg,
  { timeout, polling = 150, message },
) {
  const end = Date.now() + timeout;
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), timeout);
  });
  try {
    while (Date.now() < end) {
      const ready = await Promise.race([page.evaluate(check, arg), limit]);
      if (ready === true) return;
      await Promise.race([page.waitForTimeout(polling), limit]);
    }
    assert.fail(message);
  } finally {
    clearTimeout(timer);
  }
}

export const origin = process.env.TEST_CLIENT || hostConfig(dir).url;
export async function tab(standalone = true) {
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.name));
  await p.addInitScript((installed) => {
    Object.defineProperty(navigator, "standalone", { value: installed });
    Object.defineProperty(window, "__DSH_VIEW__", {
      configurable: true,
      set(value) {
        const register = value.register;
        value.register = (ctx, ...args) => {
          window.dshTest = ctx;
          return register(ctx, ...args);
        };
        Object.defineProperty(this, "__DSH_VIEW__", {
          value,
          configurable: true,
          writable: true,
        });
      },
    });
    const Base = window.WebSocket;
    window.WebSocket = class extends Base {
      constructor(...args) {
        super(...args);
        if (window.holdNext) this.held = [];
        window.dshTestLink = this;
      }
      get readyState() {
        return this.pendingClose ? 2 : super.readyState;
      }
      set onmessage(handle) {
        super.onmessage = (event) => {
          if (this.held) this.held.push(() => handle(event));
          else handle(event);
        };
      }
      releaseFrames() {
        const queue = this.held ?? [];
        this.held = null;
        queue.forEach((fn) => fn());
      }
    };
  }, standalone);
  return p;
}
export async function sample(
  page,
  n = 13,
  title = "在手机上继续上次对话",
  marker = "",
  open = true,
  detail = "",
) {
  const book = {};
  const date = "2026-10-12T09:30:00.000Z",
    id = "for-mobile-" + (marker || "position");
  const put = (name, body) => (book[name] = strToU8(JSON.stringify(body)));
  put("manifest.json", { export_format_version: 3 });
  put("chat_session_index.json", [{ id, inserted_at: date, updated_at: date }]);
  const messages = Array.from({ length: 2 * n }, (_, i) => ({
    id: i + 1,
    parent_id: i || null,
    role: i % 2 ? "ASSISTANT" : "USER",
    status: "FINISHED",
    inserted_at: date,
    fragments:
      i % 2
        ? [
            { type: "THINK", content: "PRIVATE_THOUGHT" },
            {
              type: "RESPONSE",
              content:
                marker +
                "第 " +
                (i + 1) / 2 +
                " 段。**阅读位置** 会跟着这条消息保留。\n\n" +
                "这一段展示了在手机上长时间阅读时，如何继续上次的对话。".repeat(
                  4,
                ) +
                "\n\n- 保留阅读位置\n- 联网同步后继续输入" +
                detail,
            },
          ]
        : [
            {
              type: "REQUEST",
              content: "问题 " + (i / 2 + 1) + "，可以回到这里吗？",
            },
          ],
  }));
  put("chat_sessions/" + id + ".json", {
    id,
    inserted_at: date,
    current_message_id: messages.length,
    title,
    messages,
  });
  await page.waitForFunction(
    () =>
      window.dshTest?.get("workspaces")?.list.getSnapshot().items.length > 0,
    null,
    { timeout: 10000 },
  );
  const answer = await page.evaluate(async (data) => {
    const workspaceId = dshTest.get("workspaces").list.getSnapshot()
      .items[0].workspaceId;
    const url = new URL(
      "api/deepseek-chat-import/archive?" +
        new URLSearchParams({ workspaceId }),
      document.baseURI,
    );
    const res = await __DSH_TRANSPORT__.fetch(url.href, {
      method: "POST",
      body: new Blob([data]),
      headers: { "content-type": "application/octet-stream" },
    });
    // A 200 can include progress lines followed by a failed or partial import.
    const last = (await res.text()).trim().split("\n").at(-1);
    const result = res.ok && JSON.parse(last).outcome;
    return {
      status: res.status,
      ids: result?.ok && result.value.sessionIds,
      skipped: result?.ok && result.value.skipped.length,
    };
  }, zipSync(book));
  assert.equal(answer.status, 200);
  assert.equal(answer.skipped, 0);
  assert.equal(answer.ids.length, 1);
  const sessionId = answer.ids[0];
  // The 0.3 and 0.4 importers keep at most 80 UTF-8 bytes, ending at a
  // code point boundary. Compare the full stored title, even for Chinese.
  const { read } = new TextEncoder().encodeInto(title, new Uint8Array(80));
  const importedTitle = title.slice(0, read).trimEnd();
  // DSH coalesces list requests. An in-flight refresh can predate the import.
  // Wait for both native indexes to settle and open in the same browser turn.
  // An extra round trip here could let a late startup refresh remove the row.
  await waitForResult(
    page,
    async ({ sessionId, title, open }) => {
      const sessions = dshTest.get("sessions");
      const listed = () =>
        sessions.list.getSnapshot().byId[sessionId]?.title === title;
      if (!listed()) await sessions.refresh();
      if (!listed()) return false;
      const workspaces = dshTest.get("workspaces").list.getSnapshot();
      if (
        workspaces.phase !== "ready" ||
        !workspaces.items.some((w) => w.sessionIds.includes(sessionId))
      )
        return false;
      if (open) dshTest.get("uiWorkspace").openSession(sessionId);
      return true;
    },
    { sessionId, title: importedTitle, open },
    {
      polling: 350,
      timeout: 20000,
      message: "Imported conversation did not reach both native indexes",
    },
  );
  if (!open) return;
  await page
    .locator(`[data-conversation-session="${sessionId}"] [data-message-bubble]`)
    .first()
    .waitFor({ timeout: 15000 });
}

export async function seat(page) {
  return page.evaluate(() => {
    const pane = document.querySelector("[data-conversation-scroll]");
    const top = pane.getBoundingClientRect().top;
    const selector =
      '[data-chat-anchor-key][data-chat-flow-kind="assistant-step"],[data-chat-anchor-key][data-chat-flow-kind="user"]';
    const rows = [...pane.querySelectorAll(selector)];
    const anchor = rows.find((el) => {
      const content = el.querySelector("[data-message-bubble]") || el;
      return (
        el.offsetHeight && content.getBoundingClientRect().bottom > top + 1
      );
    });
    return {
      key: anchor?.dataset.chatAnchorKey,
      offset: anchor?.getBoundingClientRect().top - top,
      distance: pane.scrollHeight - pane.clientHeight - pane.scrollTop,
      rows: rows.length,
      offsets: Object.fromEntries(
        rows.map((el) => [
          el.dataset.chatAnchorKey,
          el.getBoundingClientRect().top - top,
        ]),
      ),
    };
  });
}
export function same(a, b) {
  assert(
    a.key && Object.hasOwn(b.offsets, a.key),
    "lost message anchor at " + [a.key, a.offset, b.key, b.offset],
  );
  assert(
    Math.abs(a.offset - b.offsets[a.key]) < 3,
    "lost reading offset: " + [a.offset, b.offsets[a.key]],
  );
}
