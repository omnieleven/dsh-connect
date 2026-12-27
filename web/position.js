import { chatMessage } from "../history.js";

const token = /^[\w:.-]{1,192}$/;
const valid = (s) => typeof s === "string" && token.test(s);
const MAX_ROWS = 80,
  MAX_LENGTH = 16000;
const MAX_BYTES = 240 * 1024;
const encoder = new TextEncoder();
const safeText = (value) =>
  value.replace(
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/g,
    "",
  );
const size = (row) => encoder.encode(JSON.stringify(row)).length + 1;
const stamp = (n) => Number.isSafeInteger(n) && n > 1e11 && n < 1e14;
const seq = (n) => Number.isSafeInteger(n) && n >= 0;

// Limit data to completed, visible chat text. Anchor keys follow the DSH
// input-message / assistant-step definitions in the supported web releases.
function anchor(row) {
  const data = chatMessage(row);
  if (!data || !seq(row.event.seq)) return;
  const user = data.role === "user";
  const { turn, step } = row.event.data;
  const key =
    user && valid(data.id)
      ? "13:input-message" + data.id
      : !user && seq(turn) && seq(step)
        ? "14:assistant-step" + turn + ":" + step
        : "";
  if (valid(key)) return { key, user, data };
}
function message(row) {
  const info = anchor(row);
  if (!info) return;
  const { key, user, data } = info;
  let text = "";
  for (const piece of data.content) {
    if (piece?.type !== "text" || typeof piece.text !== "string") continue;
    text += (text ? "\n" : "") + piece.text.slice(0, MAX_LENGTH + 1);
    if (text.length > MAX_LENGTH) break;
  }
  text = safeText(text);
  if (!text.trim()) return;
  if (text.length > MAX_LENGTH) text = text.slice(0, MAX_LENGTH - 1) + "…";
  const { time } = row.event;
  return {
    key,
    seq: row.event.seq,
    user,
    text,
    ...(stamp(time) ? { time } : {}),
  };
}
// Detect an omitted tail without re-encoding another full window on every
// scroll. Ignore trailing tool output and private or empty message parts.
export function laterText(entries, last) {
  if (!last) return false;
  for (
    let i = entries.length - 1;
    i >= Math.max(0, entries.length - 12000);
    i--
  ) {
    const row = entries[i];
    if (row?.event?.seq <= last.seq) return false;
    const visible = message(row);
    if (visible) return visible.seq > last.seq;
  }
  return false;
}
export function readingRows(entries, anchorKey, limit = MAX_ROWS) {
  // Work outwards from the reader rather than always retaining the tail.
  // Cap both the search and output, including encoded multibyte text.
  const start = Math.max(0, entries.length - 12000);
  let center = entries.length - 1;
  if (anchorKey) {
    for (let i = center; i >= start; i--) {
      if (anchor(entries[i])?.key === anchorKey) {
        center = i;
        break;
      }
    }
  }
  const rows = [],
    keys = new Set();
  let budget = MAX_BYTES;
  for (
    let d = 0;
    rows.length < Math.min(limit, MAX_ROWS) &&
    (center - d >= start || center + d < entries.length);
    d++
  ) {
    for (const i of d ? [center - d, center + d] : [center]) {
      if (i < start || i >= entries.length) continue;
      const item = message(entries[i]);
      if (!item || keys.has(item.key)) continue;
      const cost = size(item);
      if (cost > budget) return rows;
      budget -= cost;
      keys.add(item.key);
      if (i <= center) rows.unshift(item);
      else rows.push(item);
      if (rows.length === Math.min(limit, MAX_ROWS)) break;
    }
  }
  return rows;
}
export function readPosition(value) {
  if (
    !valid(value?.anchorKey) ||
    ![value.anchorTop, value.scrollTop].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 4e7,
    )
  )
    return null;
  return {
    anchorKey: value.anchorKey,
    anchorTop: value.anchorTop,
    scrollTop: Math.max(0, value.scrollTop),
  };
}
export function readReading(value, mode) {
  if (!valid(value?.session) || mode === "off") return;
  const position = readPosition(value.position);
  const result = { session: value.session, position };
  if (mode !== "resume" || !Array.isArray(value.rows)) return result;
  const rows = [];
  const seen = new Set();
  let budget = MAX_BYTES;
  for (const raw of value.rows.slice(0, MAX_ROWS)) {
    if (
      !valid(raw?.key) ||
      !seq(raw.seq) ||
      seen.has(raw.seq) ||
      typeof raw.user !== "boolean" ||
      typeof raw.text !== "string"
    )
      return;
    if (
      !(raw.user
        ? /^13:input-message[\w:.-]+$/.test(raw.key)
        : /^14:assistant-step\d{1,15}:\d{1,15}$/.test(raw.key))
    )
      return;
    const row = {
      key: raw.key,
      seq: raw.seq,
      user: raw.user,
      text: safeText(raw.text.slice(0, MAX_LENGTH)),
    };
    if (stamp(raw.time)) row.time = raw.time;
    budget -= size(row);
    if (budget < 0) return;
    seen.add(row.seq);
    rows.push(row);
  }
  return { ...result, rows, more: value.more === true };
}
export function scroller(id) {
  return Array.from(document.querySelectorAll("[data-conversation-session]"))
    .find(
      (node) =>
        node.dataset.conversationSession === id && node.getClientRects().length,
    )
    ?.querySelector("[data-conversation-scroll]");
}
const liveRows = (pane) =>
  pane.querySelectorAll(
    '[data-chat-anchor-key][data-chat-flow-kind="user"],[data-chat-anchor-key][data-chat-flow-kind="assistant-step"]',
  );
// Exclude controls from both measurements. Preserve partially visible text
// exactly, but ignore a one-pixel remnant when another line is in view.
const edge = 1;
const textBounds = (item, rect) =>
  item.querySelector("[data-message-bubble]")?.getBoundingClientRect() ?? rect;
export function positionOf(pane, prior) {
  if (
    !pane ||
    !pane.clientHeight ||
    pane.scrollHeight - pane.clientHeight - pane.scrollTop < 16
  )
    return null;
  const top = pane.getBoundingClientRect().top;
  const anchors = liveRows(pane);
  // During hydration, spacing may change enough to expose the last few
  // pixels of the preceding message. This isn't a new reading position.
  if (prior) {
    const saved = Array.from(anchors).find(
      (n) => n.dataset.chatAnchorKey === prior.anchorKey,
    );
    if (
      saved &&
      Math.abs(saved.getBoundingClientRect().top - top - prior.anchorTop) <= 1
    )
      return prior;
  }
  let partial = null;
  for (const item of anchors) {
    const rect = item.getBoundingClientRect();
    if (rect.top >= top + pane.clientHeight && rect.height > 0) break;
    if (rect.height > 0 && rect.bottom > top) {
      // Timestamp and reaction controls have different heights when offline.
      // A few pixels of those alone do not identify the text being read.
      const text = textBounds(item, rect);
      if (text.bottom <= top || !text.height) continue;
      const candidate = readPosition({
        anchorKey: item.dataset.chatAnchorKey,
        anchorTop: rect.top - top,
        scrollTop: pane.scrollTop,
      });
      if (!candidate) continue;
      if (text.bottom - top > edge) return candidate;
      // If there is no other visible chat text, keep this fragment rather
      // than interpreting an intervening tool card as the end of the chat.
      partial ??= candidate;
    }
  }
  return partial;
}
export function align(pane, position) {
  if (!position) {
    pane.scrollTop = pane.scrollHeight;
    return true;
  }
  const rows = liveRows(pane);
  const anchor = Array.from(rows).find(
    (el) =>
      el.dataset.chatAnchorKey === position.anchorKey &&
      el.getClientRects().length,
  );
  if (!anchor) return false;
  const rect = anchor.getBoundingClientRect();
  // If a wider viewport made this message much shorter, keep its last
  // line in sight instead of scrolling entirely past the saved message.
  const end = textBounds(anchor, rect).bottom - rect.top;
  const offset =
    position.anchorTop + end > edge
      ? position.anchorTop
      : Math.max(position.anchorTop, Math.min(0, 18 - end));
  const shift = rect.top - pane.getBoundingClientRect().top - offset;
  if (Math.abs(shift) > 0.9) pane.scrollTop += shift;
  return true;
}

// Once the live history starts replacing local text, more plugins can
// contribute controls to every row. Keep the requested reading line until
// that reflow finishes, unless the reader takes over first.
export function holdPosition(job) {
  const pane = scroller(job.view.reading.session);
  if (!pane || job.steered || !job.position()) return;
  const flow = pane.querySelector("[data-chat-flow]");
  const observer = new ResizeObserver(() => {
    if (!job.steered && pane.isConnected && pane.clientHeight)
      align(pane, job.position());
  });
  observer.observe(pane);
  if (flow) observer.observe(flow);
  const inputs = ["wheel", "touchmove", "pointerdown", "keydown"];
  function done() {
    observer.disconnect();
    for (const type of inputs) pane.removeEventListener(type, interact, true);
  }
  function interact(event) {
    if (
      event.type === "keydown" &&
      ![
        "Home",
        "End",
        "PageUp",
        "PageDown",
        "ArrowUp",
        "ArrowDown",
        " ",
      ].includes(event.key)
    )
      return;
    if (
      event.type === "pointerdown" &&
      event.target !== pane &&
      !event.target.closest?.("button")
    )
      return;
    job.steered = true;
    done();
  }
  for (const type of inputs)
    pane.addEventListener(type, interact, { capture: true, passive: true });
  return done;
}

// DSH normally preserves the first visible row when it automatically loads
// older history. On a cold opening that row can be 100s of messages newer
// than the one we want. Use the native jump loader as soon as the real
// opening exists, before automatic paging can claim that temporary anchor.
export function extendWindow(job, binding = job?.binding) {
  if (!job || job.local || job.steered || !binding) return false;
  const position = job.position();
  if (!position) return false;
  const target = job.view.reading.rows?.find(
    (row) => row.key === position.anchorKey,
  )?.seq;
  const model = binding.session;
  if (!Number.isSafeInteger(target) || !model?.loadThrough) return false;
  const state = model.getSnapshot();
  if (state.openState !== "open") {
    job.startedAt = undefined;
    return false;
  }
  if (!state.hasMore || state.historyLoadStatus === "error") return false;
  const first = binding.eventSource.getSnapshot().entries[0]?.event?.seq;
  if (!(first > target)) return false;
  if (!state.loadingOlder && job.startedAt !== first) {
    job.startedAt = first;
    void model.loadThrough(target).catch(() => {});
  }
  return true;
}

// One handoff per authenticated mount. Use the Host's current selection,
// never open an archived session or resurrect an obsolete local selection.
export async function land(ctx, session) {
  const job = session.landing;
  if (!job) return;
  const signal = session.leaving.signal;
  const { session: id } = job.view.reading;
  const sessions = ctx.get("sessions");
  if (!sessions) return;
  const now = () => performance.now();
  let end = now() + 6500;
  let stable = 0,
    previous,
    loading = false;
  const step = () => new Promise((resolve) => setTimeout(resolve, 36));
  while (
    !signal.aborted &&
    !job.steered &&
    session.landing === job &&
    now() < end
  ) {
    const list = sessions.list.getSnapshot();
    const item = list.byId[id];
    if (
      list.phase === "ready" &&
      (!item ||
        item.blank ||
        ctx
          .get("workspaces")
          ?.list.getSnapshot()
          ?.archivedSessionIds?.includes(id))
    )
      return;
    if (item?.retainedBy?.mainView) {
      const pane = scroller(id);
      const position = job.position();
      if (pane?.clientHeight && pane.querySelector("[data-chat-anchor-key]")) {
        if (!position) {
          align(pane, null);
          return;
        }
        // Check the existing geometry first. Repeating the same correction
        // does not prove stability if the controller undoes it next frame.
        const before = pane.scrollTop;
        const found = align(pane, position);
        if (found) {
          const sig = [
            position.anchorKey,
            position.anchorTop,
            pane.scrollTop,
            pane.scrollHeight,
          ].join("/");
          stable =
            before === pane.scrollTop && previous === sig ? stable + 1 : 0;
          previous = sig;
          if (stable >= 2) return;
        } else if (extendWindow(job, sessions.binding(id))) {
          if (!loading) {
            loading = true;
            end = now() + 10000;
          }
          stable = 0;
        } else if (++stable > 12) return;
      }
    } else if (
      list.phase === "ready" &&
      Object.values(list.byId).some((row) => row.retainedBy?.mainView)
    )
      return;
    await step();
  }
}
