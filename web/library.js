// The local index contains a small recent slice of the native workspace
// list. Bodies are populated only from a Session the user actually opened.
import { PREVIEW_AGE } from "../ui/model.js";
import { readReading } from "./position.js";
import { descriptor } from "./core.js";

const COUNT = 8,
  TITLES = 48,
  MAX = 320 * 1024;
const token = (value) =>
  typeof value === "string" &&
  /^[\w:.-]{1,192}$/.test(value) &&
  !Object.hasOwn(Object.prototype, value);
const clean = (value, n) =>
  typeof value === "string"
    ? value
        .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim()
        .slice(0, n)
    : "";
const label = (name) =>
  clean(name?.split?.(/[\\/]/).filter(Boolean).at(-1), 80);
const fresh = (at, now) =>
  Number.isSafeInteger(at) && at > 0 && at <= now && now - at < PREVIEW_AGE;
export const maxTitles = (mode) => (mode === "resume" ? TITLES : 5);
export function indexOf(list, workspaces, current, mode, previous) {
  const archived = new Set(workspaces?.archivedSessionIds),
    pinned = new Set(workspaces?.pinnedSessionIds);
  const rows = list.ids
    .map((id) => list.byId[id])
    .filter(
      (row) =>
        row &&
        token(row.id) &&
        !row.parentId &&
        !["side", "subagent"].includes(row.origin) &&
        !archived.has(row.id) &&
        (!row.blank || row.id === current?.id),
    );
  const visited = new Set(
    mode === "resume" && previous?.mode === mode
      ? previous.books.map((b) => b.session)
      : [],
  );
  const rank = (row) =>
    row.id === current?.id
      ? 3
      : visited.has(row.id)
        ? 2
        : pinned.has(row.id)
          ? 1
          : 0;
  rows.sort((a, b) => rank(b) - rank(a) || b.updatedAt - a.updatedAt);
  return rows.slice(0, maxTitles(mode)).map((row) => {
    const w = workspaces?.items?.find((item) =>
      item.sessionIds?.includes(row.id),
    );
    return {
      id: row.id,
      title: clean(row.title, 120),
      blank: !!row.blank,
      pinned: pinned.has(row.id),
      updated: Math.max(0, Math.trunc(row.updatedAt) || 0),
      group: token(w?.workspaceId) ? w.workspaceId : "",
      workspace: label(w?.title) || label(row.cwd),
    };
  });
}
export function library(view, list, workspaces, current, mode, previous, core) {
  const rows = indexOf(list, workspaces, current, mode, previous);
  const id = rows.find((r) => r.id === current?.id)?.id;
  const known = new Set(rows.filter((row) => !row.blank).map((row) => row.id));
  const book = { at: view.at, mode, rows, selected: id, books: [], core };
  if (id && known.has(id) && view.reading) {
    if (view.reading.session === id)
      book.books.push({ ...view.reading, at: view.at });
  }
  if (mode === "resume" && previous?.mode === mode) {
    for (const item of previous.books) {
      if (book.books.length >= COUNT) break;
      if (
        known.has(item.session) &&
        item.session !== id &&
        fresh(item.at, view.at)
      )
        book.books.push(item);
    }
  }
  return budget(book);
}
// The same 80-message, 240 KiB per-host ceiling now covers several chats.
// Give the current chat more space and keep a contiguous range around each
// saved reading position. Never discard an anchor to keep a distant message.
export function budget(book) {
  let space = 240 * 1024,
    left = 80;
  const slots = book.books.map((item) => {
    const rows = item.rows || [];
    const pos = rows.findIndex((r) => r.key === item.position?.anchorKey);
    const center = pos >= 0 ? pos : rows.length - 1;
    let start = center,
      end = center,
      stop = !rows.length;
    return {
      take() {
        if (stop || !left) return false;
        const before =
          start > 0 && (end === rows.length || center - start < end - center);
        const next = before ? start - 1 : end;
        if (next < 0 || next >= rows.length) {
          stop = true;
          return false;
        }
        const cost = encode(rows[next]).length + 1;
        if (cost > space) {
          stop = true;
          return false;
        }
        if (before) start--;
        else end++;
        left--;
        space -= cost;
        return true;
      },
      done() {
        if (!item.rows) return item;
        return {
          ...item,
          rows: rows.slice(start, end),
          more: !!item.more || end < rows.length,
        };
      },
    };
  });
  const cycle = [...slots, ...Array(3).fill(slots[0])].filter(Boolean);
  while (left) {
    let progress = false;
    for (const slot of cycle) if (slot.take()) progress = true;
    if (!progress) break;
  }
  return { ...book, books: slots.map((v) => v.done()) };
}
export function decode(data, mode, now = Date.now()) {
  if (mode === "off" || !data || data.byteLength > MAX) return;
  try {
    const raw = JSON.parse(new TextDecoder().decode(data));
    if (!fresh(raw.at, now)) return;
    // Older clients stored just one session id. Migrate the seat, never
    // synthesize a workspace id or use the old preview as executable state.
    if (
      raw.mode === undefined &&
      Array.isArray(raw.recent) &&
      Array.isArray(raw.messages)
    ) {
      const reading = readReading(raw.reading, mode);
      if (!reading || !token(reading.session)) return;
      const id = reading.session;
      return {
        at: raw.at,
        mode,
        selected: id,
        rows: [
          {
            id,
            title: clean(raw.title, 120),
            workspace: clean(raw.workspace, 80),
          },
        ],
        books: [{ ...reading, at: raw.at }],
      };
    }
    if (
      raw.mode !== mode ||
      !Array.isArray(raw.rows) ||
      !Array.isArray(raw.books)
    )
      return;
    const rows = [],
      books = [],
      ids = new Set(),
      seen = new Set();
    for (const v of raw.rows.slice(0, maxTitles(mode))) {
      if (!token(v.id) || ids.has(v.id)) return;
      ids.add(v.id);
      rows.push({
        id: v.id,
        title: clean(v.title, 120),
        blank: v.blank === true,
        pinned: v.pinned === true,
        updated: Number.isSafeInteger(v.updated) ? v.updated : 0,
        group: token(v.group) ? v.group : "",
        workspace: clean(v.workspace, 80),
      });
    }
    if (!rows.length) return;
    for (const item of raw.books.slice(0, mode === "resume" ? COUNT : 1)) {
      if (
        !fresh(item.at, now) ||
        item.at > raw.at ||
        seen.has(item.session) ||
        !ids.has(item.session)
      )
        continue;
      const reading = readReading(item, mode === "messages" ? "resume" : mode);
      if (!reading) continue;
      if (mode === "messages")
        reading.rows = reading.rows
          ?.slice(-5)
          .map((r) => ({ ...r, text: r.text.slice(0, 701) }));
      seen.add(item.session);
      books.push({ ...reading, at: item.at });
    }
    return budget({
      at: raw.at,
      mode,
      rows,
      selected: ids.has(raw.selected) ? raw.selected : undefined,
      books,
      core: descriptor(raw.core),
    });
  } catch {}
}
export const encode = (book) => new TextEncoder().encode(JSON.stringify(book));
export function viewOf(book, id) {
  const row = book.rows.find((r) => r.id === id);
  const reading = book.books.find((item) => item.session === id) ?? {
    session: id,
    position: null,
  };
  return { at: book.at, title: row?.title, workspace: row?.workspace, reading };
}
export function titles(book) {
  return {
    ok: true,
    value: {
      items: book.rows.map((row) => ({
        sessionId: row.id,
        updatedAt: row.updated,
        agentAvailable: false,
        running: false,
        blank: row.blank,
        projections: {
          kind: "cached",
          asOfSeq: -1,
          values: {
            title: row.title || null,
            sessionListMetadata: { blank: row.blank, lastPromptAt: null },
          },
        },
      })),
    },
  };
}
export function groups(book) {
  const items = new Map();
  for (const { id, group, workspace } of book.rows) {
    if (!group) continue;
    if (!items.has(group))
      items.set(group, {
        workspaceId: group,
        title: workspace,
        path: "",
        sessionIds: [],
        defaultEnvironmentId: group,
      });
    items.get(group).sessionIds.push(id);
  }
  return {
    items: [...items.values()],
    environments: [],
    archivedSessionIds: [],
    pinnedSessionIds: book.rows.filter((r) => r.pinned).map((r) => r.id),
  };
}
// Project sanitized messages into the native Conversation display source.
// No journal positions from this projection are ever used for synchronization.
export function projection(rows) {
  const out = [];
  let turn,
    step,
    pending = [];
  const push = (type, data, time) =>
    out.push({
      type: "event",
      event: {
        type,
        data,
        seq: out.length,
        time,
        ...(type.endsWith("/message") ? { surfaceOp: "append" } : {}),
      },
    });
  function end(time) {
    if (step !== undefined) push("step/end", { turn, step }, time);
    if (turn !== undefined)
      push("turn/end", { turn, reason: { kind: "completed" } }, time);
    step = turn = undefined;
  }
  function start(t, s, time) {
    if (turn !== t) {
      end(time);
      turn = t;
      push("turn/start", { turn }, time);
    } else if (step !== undefined) push("step/end", { turn, step }, time);
    step = s;
    push("step/start", { turn, step }, time);
    for (const { key, text, time: stamp } of pending) {
      push(
        "user/message",
        {
          id: key.slice("13:input-message".length),
          role: "user",
          content: [{ type: "text", text }],
          source: { kind: "user" },
        },
        stamp || time,
      );
    }
    pending = [];
  }
  for (const row of rows) {
    if (row.user) {
      pending.push(row);
      continue;
    }
    const match = /^14:assistant-step(\d+):(\d+)$/.exec(row.key);
    if (
      !match ||
      !Number.isSafeInteger(+match[1]) ||
      !Number.isSafeInteger(+match[2])
    )
      continue;
    const time = row.time || 0;
    start(+match[1], +match[2], pending[0]?.time || time);
    // Do not resolve embedded images from cached Markdown before login.
    const text = row.text
      .replace(/!\[/g, "\\![")
      .replace(/<(img|image|svg|object|iframe|source)\b/gi, "&lt;$1");
    const message = {
      id: "cache-" + row.seq,
      role: "assistant",
      content: [{ type: "text", text }],
      source: { kind: "model", provider: "", model: "" },
    };
    push("assistant/message", { turn, step, message, stream: [] }, time);
  }
  if (pending.length) start((turn ?? 0) + 1, 1, pending[0]?.time || 0);
  end(rows.at(-1)?.time || 0);
  return out;
}
