// Only for two disposable DSH instances using the gated local test provider.
// Exercise UI selection with colliding labels. Do not inject app state.
import assert from "node:assert/strict";
import { zstdDecompressSync } from "node:zlib";
import { globSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const composer = (f) =>
  f.locator("[data-composer-input][contenteditable=true]:visible").first();
const chat = (f) => f.locator("[data-conversation-scroll]");
const sessions = (f) => f.locator('[data-row-key^="session:"]');
const current = (f) =>
  f.evaluate(
    () => JSON.parse(localStorage.getItem("dsh.sessions.current"))?.sessionId,
  );
const first = "First part from Office";
const full = first + " and second part from Office.";
const prompt = "connect-test-splitOnce";
const draft = "connect-test-onlyDraft";
const events = (dir) =>
  existsSync(join(dir, "events"))
    ? readFileSync(join(dir, "events"), "utf8").trim().split("\n")
    : [];
async function send(f, text) {
  await composer(f).fill(text);
  await composer(f).press("Enter");
}
export async function prepareCollision(f) {
  await send(f, "connect-test-sameTitle");
  await chat(f).getByText("Shared session", { exact: true }).first().waitFor();
  const row = sessions(f).filter({ hasText: "Shared session" });
  await row.first().waitFor();
  const session = await current(f);
  const workspace = await f
    .locator('[data-row-key^="workspace:"]')
    .first()
    .innerText();
  assert(session && workspace);
  return { session, workspace };
}

export async function interleave({
  p,
  f,
  local,
  remote,
  localTrace,
  remoteTrace,
  returnLocal,
  returnRemote,
}) {
  assert.notEqual(local.session, remote.session);
  assert.equal(local.workspace, remote.workspace);
  const count = await sessions(f).count();
  await send(f, prompt);
  await chat(f).getByText(first, { exact: true }).first().waitFor();
  assert.deepEqual(events(remoteTrace), ["Office received", "Office paused"]);
  assert.deepEqual(events(localTrace), []);
  console.log(
    "Equal workspace and session labels, different IDs. B paused after the first visible delta",
  );
  await returnLocal(f);
  assert.equal(await current(p), local.session);
  const editor = composer(p);
  await editor.fill(draft);
  await editor.focus();
  const localState = async () => {
    assert.equal(await current(p), local.session);
    assert.equal(await editor.innerText(), draft);
    assert(
      await editor.evaluate(
        (el) =>
          el === document.activeElement || el.contains(document.activeElement),
      ),
    );
    assert.equal(await p.locator("iframe[data-connect-workspace]").count(), 0);
    assert.equal(
      await p
        .locator("[data-connect-trigger=sidebar]")
        .getAttribute("aria-label"),
      "Hosts",
    );
    const text = await p.locator("#root").innerText();
    for (const remoteText of [prompt, first, "second part from Office"])
      assert(!text.includes(remoteText));
  };
  await localState();
  writeFileSync(join(remoteTrace, "release"), "go", {
    flag: "wx",
    mode: 0o600,
  });
  const deadline = Date.now() + 20000;
  while (!events(remoteTrace).includes("Office finished")) {
    if (Date.now() > deadline) throw Error("Host did not finish in background");
    await p.waitForTimeout(100);
  }
  await p.waitForTimeout(450);
  await localState();
  console.log(
    "B completed in background. A retained the focused draft, Local identity and original session",
  );
  const restored = await returnRemote();
  await chat(restored).getByText(full, { exact: true }).first().waitFor();
  assert.equal(await current(restored), remote.session);
  assert.equal(await sessions(restored).count(), count);
  const text = await chat(restored).innerText();
  for (const unique of [prompt, first, "second part from Office"])
    assert.equal(text.split(unique).length - 1, 1);
  assert(!text.includes(draft));
  assert.equal((await composer(restored).innerText()).includes(draft), false);
  await returnLocal(restored);
  assert.equal(await current(p), local.session);
  assert.equal(await editor.innerText(), draft);
  assert.deepEqual(events(remoteTrace), [
    "Office received",
    "Office paused",
    "Office finished",
  ]);
  assert.deepEqual(events(localTrace), []);
  console.log(
    "Returned to the same B session. One prompt, one complete answer, no new row. Host receipts A=0, B=1",
  );
}

// Check the canonical host-side events as well as provider receipts. Other
// records (e.g. the inbox queue) can refer to the same prompt a second time.
export function checkHostHistory(home, selected, isRemote) {
  const logs = globSync("sessions/*/*/session.v4.jsonl.zstd", { cwd: home });
  let matched = 0;
  for (const path of logs) {
    const rows = zstdDecompressSync(readFileSync(join(home, path)))
      .toString("utf8")
      .trim()
      .split("\n")
      .map(JSON.parse);
    const active = rows[0].id === selected;
    if (active) {
      matched++;
      assert.equal(
        rows.findLast((r) => r.type === "session/title")?.data.title,
        "Shared session",
      );
    }
    const count = (type, value) =>
      rows.filter(
        (r) =>
          r.type === type &&
          (r.data.message ?? r.data).content?.some(
            (block) => block.text === value,
          ),
      ).length;
    assert.equal(count("user/message", draft), 0);
    assert.equal(count("user/message", prompt), active && isRemote ? 1 : 0);
    assert.equal(count("assistant/message", full), active && isRemote ? 1 : 0);
  }
  assert.equal(matched, 1);
}
