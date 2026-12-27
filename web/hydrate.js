// The transport is dormant until a fresh encrypted handshake and a compatible
// host manifest. Local data is only ever fed to DSH's *display* sources.
import {
  budget,
  groups,
  projection,
  titles,
  viewOf,
  encode,
} from "./library.js";
import { selected, capture } from "./recent.js";
import {
  scroller,
  align,
  positionOf,
  land,
  extendWindow,
  holdPosition,
} from "./position.js";
import { mark } from "./link.js";
import { historyBase } from "../history.js";
import { PREVIEW_AGE } from "../ui/model.js";

export function localRpc(session, channel, endpoint) {
  if (channel === "/api" && endpoint === "session/list")
    return titles(session.book);
  // Let the native settings mirror use defaults until connection/reset.
  if (channel === "/api" && endpoint === "settings/describe")
    return {
      ok: false,
      error: { code: "gateway/carrier-lost", message: "Offline" },
    };
  throw new DOMException("Disconnected", "AbortError");
}
export const activeItem = (sessions) => selected(sessions.list.getSnapshot());
export function offer(session, view) {
  const { session: id, rows } = view.reading;
  if (!rows?.length || session.history?.session === id) return;
  const pairs = rows
    .filter((r) => r.text.length >= 80 && !r.text.endsWith("…"))
    .map((r) => [r.seq, r.text]);
  if (!pairs.length) return;
  historyBase(id, pairs, "text")
    .then((base) => {
      if (
        session.landing?.view === view &&
        session.paired("preview") &&
        session.history?.session !== id
      )
        session.history = base;
    })
    .catch(() => {});
}
const current = (session, job) =>
  session.landing === job && !session.leaving.signal.aborted;

// DSH intentionally waits for an open journal before following its tail.
// While its real opening is pending, align this same scrollport once.
function place(session, job) {
  const { session: id, rows } = job.view.reading;
  let attempt = 0;
  function frame() {
    if (!current(session, job) || !job.local || job.moved) return;
    const pane = scroller(id);
    const ready =
      pane?.clientHeight && pane.querySelector("[data-chat-anchor-key]");
    if (ready) {
      const position = job.position();
      if (!align(pane, position)) align(pane, null);
      if (!job.placed) mark("cache-position");
      job.placed = true;
    }
    if (++attempt < (ready ? 3 : 90)) requestAnimationFrame(frame);
  }
  if (rows?.length) requestAnimationFrame(frame);
}
function save(session, job, position) {
  const book = session.book;
  if (
    !book ||
    !current(session, job) ||
    !session.writer.current() ||
    !session.paired("preview") ||
    book.at + PREVIEW_AGE <= Date.now()
  )
    return;
  const id = job.view.reading.session;
  if (!book.rows.some((row) => row.id === id)) return;
  if (book.selected === id && position === undefined) return;
  const next = {
    ...book,
    selected: id,
    books: book.books.map((b) =>
      b.session === id && position !== undefined ? { ...b, position } : b,
    ),
  };
  session.book = next;
  void session.cache.move(
    encode(next),
    () =>
      session.book === next &&
      session.writer.current() &&
      session.paired("preview") &&
      book.at + PREVIEW_AGE > Date.now(),
  );
}

export function watchReading(ctx, session, cold) {
  const sessions = ctx.get("sessions");
  const signal = session.leaving.signal;
  const filled = new Map();
  const initial = activeItem(sessions)?.id;
  let stopped = false,
    timer,
    expires,
    disposeHistory,
    leading;
  const live = () => !signal.aborted && !stopped && session.paired("preview");
  // A suspended live tab keeps its full native history. Persist any reading
  // changes there using the authenticated snapshot's original expiration.
  function warmSample(job) {
    if (
      cold ||
      job?.projected ||
      session.link?.admitted ||
      !session.writer.current()
    )
      return;
    const id = job?.view.reading.session ?? initial;
    const pane = id && scroller(id);
    const record = session.book?.books.find((b) => b.session === id);
    if (
      !record ||
      !pane?.querySelector("[data-chat-anchor-key]") ||
      !pane.clientHeight
    )
      return;
    const pos = positionOf(pane);
    if (JSON.stringify(pos) === JSON.stringify(record.position)) return;
    const rows = sessions.binding(id)?.eventSource.getSnapshot().entries;
    if (!rows?.length) return;
    const prev = session.book;
    const reading = capture(id, prev.mode, rows, pane);
    const next = budget({
      ...prev,
      selected: id,
      books: [
        { ...reading, at: record.at },
        ...prev.books.filter((b) => b !== record),
      ],
    });
    if (job) job.offset = pos;
    session.book = next;
    void session.cache.move(
      encode(next),
      () =>
        session.book === next &&
        session.writer.current() &&
        session.paired("preview") &&
        next.at + PREVIEW_AGE > Date.now(),
    );
  }
  const sample = () => {
    clearTimeout(timer);
    const job = session.landing;
    if (!live()) return;
    if (!job?.local) return warmSample(job);
    if (!job.placed) return;
    const pane = scroller(job.view.reading.session);
    if (!pane?.clientHeight || !pane.querySelector("[data-chat-anchor-key]"))
      return;
    const pos = positionOf(pane, job.position());
    if (!pos && job.view.reading.more) return;
    if (JSON.stringify(pos) === JSON.stringify(job.position())) return;
    job.offset = pos;
    job.moved = true;
    save(session, job, pos);
  };
  const scroll = (e) => {
    const job = session.landing;
    if (
      (cold && !job?.placed) ||
      !e.target?.matches?.("[data-conversation-scroll]")
    )
      return;
    clearTimeout(timer);
    timer = setTimeout(sample, 100);
  };
  function refresh() {
    if (!live()) return;
    const current = activeItem(sessions);
    if (!current) return;
    const id = current.id;
    const binding = sessions.binding(id);
    if (!binding || session.landing?.binding === binding) return;
    sample();
    disposeHistory?.();
    const view = viewOf(session.book, id);
    const rows = view.reading.rows;
    const existing = binding.eventSource.getSnapshot().entries;
    const projected = filled.get(id) === binding;
    const pending = binding.session.getSnapshot().openState !== "open";
    const local = pending && (!existing.length || projected);
    if (!cold && id === initial && !local && !session.landing) {
      if (leading !== binding) {
        leading = binding;
        session.notice?.(current, !!existing.length, false);
      }
      return;
    }
    const job = (session.landing = {
      view,
      binding,
      projected: local,
      offset: view.reading.position,
      position: () => job.offset,
      local,
    });
    if (!local) {
      const pane = scroller(id);
      if (pane) job.offset = positionOf(pane);
    } else if (rows?.length && !projected) {
      binding.eventSource.replace(projection(rows), false);
      filled.set(id, binding);
    }
    if (local) {
      const seed = binding.eventSource.getSnapshot().entries;
      const page = () => {
        if (live() && session.landing === job && session.link?.admitted)
          extendWindow(job);
      };
      let release;
      const offSession = binding.session.subscribe(page);
      const offEntries = binding.eventSource.subscribe(() => {
        if (binding.eventSource.getSnapshot().entries === seed || !job.local)
          return;
        // React has not committed the replacement yet. The old visible seat
        // remains authoritative even during the last frame before synchronization.
        sample();
        job.local = false;
        release = holdPosition(job);
        queueMicrotask(page);
      });
      disposeHistory = () => {
        offSession();
        offEntries();
        release?.();
      };
      offer(session, view);
      place(session, job);
    }
    save(session, job);
    session.notice?.(
      current,
      !!(local ? rows?.length : existing.length),
      local,
    );
  }
  function prune() {
    clearTimeout(expires);
    if (!live()) return;
    const now = Date.now(),
      book = session.book;
    const active = book.books.filter(
      (b) => b.at <= now && b.at + PREVIEW_AGE > now,
    );
    if (book.at > now || book.at + PREVIEW_AGE <= now) return session.expire();
    if (active.length !== book.books.length) {
      for (const item of book.books) {
        if (active.includes(item)) continue;
        const binding = filled.get(item.session);
        if (binding?.session.getSnapshot().openState !== "open")
          binding?.eventSource.replace([], false);
        filled.delete(item.session);
        if (
          session.history?.session === item.session &&
          session.history.hint.kind === "text"
        )
          session.history = undefined;
      }
      session.book = { ...book, books: active };
      session.landing = undefined;
      refresh();
    }
    expires = setTimeout(
      prune,
      Math.max(
        1,
        Math.min(book.at, ...active.map((b) => b.at)) + PREVIEW_AGE - now + 1,
      ),
    );
  }
  const visibility = () => {
    if (document.hidden) sample();
    else prune();
  };
  const off = sessions.list.subscribe(() => queueMicrotask(refresh));
  const stop = () => {
    if (stopped) return;
    sample();
    stopped = true;
    off();
    disposeHistory?.();
    clearTimeout(timer);
    clearTimeout(expires);
    document.removeEventListener("scroll", scroll, true);
    document.removeEventListener("visibilitychange", visibility);
    signal.removeEventListener("abort", stop);
    filled.clear();
  };
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  document.addEventListener("visibilitychange", visibility);
  signal.addEventListener("abort", stop, { once: true });
  session.localReading = {
    refresh,
    stop,
    prune,
    sample,
    adopt(latest) {
      if (!live()) return;
      const job = session.landing;
      const id = activeItem(sessions)?.id;
      if (!id || !latest.rows.some((row) => row.id === id)) return;
      session.book = latest;
      prune();
      if (!job || job.view.reading.session !== id) return;
      // The fresher copy may have trimmed this part of the chat. Never
      // restore a missing body or assign a position outside the new window.
      const next = latest.books.find((b) => b.session === id);
      const pos = job.position();
      const fits = !pos || next?.rows?.some((row) => row.key === pos.anchorKey);
      save(session, job, job.placed && fits ? pos : undefined);
    },
    projected: () => filled.size > 0,
  };
  prune();
  refresh();
}

export async function hydrate(ctx, session) {
  const sessions = ctx.get("sessions"),
    workspaces = ctx.get("workspaces");
  const book = session.book;
  if (!workspaces.model?.replaceBaseline)
    throw Error("Workspace adapter unavailable");
  // Select a known row before making the Workspace ready. This also prevents
  // the native new-workspace policy from trying to create a blank remotely.
  await sessions.refresh();
  session.leaving.signal.throwIfAborted();
  const target = book.selected ?? book.rows[0].id;
  if (!sessions.list.getSnapshot().byId[target])
    throw Error("Invalid local index");
  ctx.get("uiWorkspace").openSession(target);
  workspaces.model.replaceBaseline(groups(book));
  session.seedWorkspace = workspaces.list.getSnapshot();
  watchReading(ctx, session, true);
  mark("cached");
}

// On a migration or a cache miss for the scripts, the authenticated native
// controllers can still recover the saved selection. Wait for both real
// indexes so an obsolete local record cannot reopen a deleted chat.
export async function restoreLive(ctx, session, signal) {
  const book = session.book;
  const id = book?.selected;
  if (
    !id ||
    book.rows.find((r) => r.id === id)?.blank ||
    !session.paired("preview")
  )
    return;
  const sessions = ctx.get("sessions"),
    workspaces = ctx.get("workspaces");
  const end = performance.now() + 6000;
  while (performance.now() < end) {
    signal.throwIfAborted();
    const list = sessions.list.getSnapshot(),
      ws = workspaces.list.getSnapshot();
    if (list.phase !== "ready" || ws.phase !== "ready") {
      await new Promise((resolve) => setTimeout(resolve, 48));
      continue;
    }
    if (
      session.book !== book ||
      book.at + PREVIEW_AGE <= Date.now() ||
      !session.paired("preview") ||
      !list.byId[id] ||
      ws.archivedSessionIds.includes(id)
    )
      return;
    const current = activeItem(sessions);
    const view = viewOf(book, id);
    session.landing = { view, position: () => view.reading.position };
    offer(session, view);
    if (current?.id !== id) ctx.get("uiWorkspace").openSession(id);
    return;
  }
}

// Reconcile the last *local* selection against fresh host lists. Never fetch
// an archived session by reopening it after a reset. No offline send is saved.
export async function synchronize(ctx, session, signal) {
  const sessions = ctx.get("sessions"),
    workspaces = ctx.get("workspaces");
  const deadline = performance.now() + 15000;
  const wait = () => new Promise((resolve) => setTimeout(resolve, 32));
  let confirmed = false;
  while (performance.now() < deadline) {
    signal.throwIfAborted();
    const ws = workspaces.list.getSnapshot();
    if (
      session.seedWorkspace &&
      (!session.confirmedIds ||
        ws === session.seedWorkspace ||
        ws.phase !== "ready")
    ) {
      await wait();
      continue;
    }
    if (session.seedWorkspace && !confirmed) {
      confirmed = true;
      const valid = (id) =>
        session.confirmedIds.has(id) && !ws.archivedSessionIds.includes(id);
      const old = session.book;
      const rows = old.rows.filter((row) => valid(row.id));
      if (rows.length !== old.rows.length) {
        const next = {
          ...old,
          rows,
          books: old.books.filter((b) => valid(b.session)),
          selected: valid(old.selected) ? old.selected : undefined,
        };
        session.book = next;
        if (!rows.length) void session.cache.discardReadPreview();
        else
          void session.cache.move(
            encode(next),
            () => session.book === next && session.paired("preview"),
          );
      }
      if (session.landing && !valid(session.landing.view.reading.session))
        session.landing = undefined;
    }
    const current = activeItem(sessions);
    // The native navigation controller releases an archived main reference
    // itself. A cleared selection is a valid, fully synchronized workspace.
    if (!current) {
      session.landing = undefined;
      break;
    }
    const id = current.id;
    if (
      session.seedWorkspace &&
      (!session.confirmedIds.has(id) || ws.archivedSessionIds.includes(id))
    ) {
      const ui = ctx.get("uiWorkspace");
      if (typeof ui.clearMain !== "function") throw Error("Stale selection");
      ui.clearMain();
      session.landing = undefined;
      break;
    }
    const binding = sessions.binding(id);
    if (!binding || binding.session.getSnapshot().openState === "loading") {
      await wait();
      continue;
    }
    if (binding.session.getSnapshot().openState !== "open") {
      if (session.landing?.local) binding.eventSource.replace([], false);
      session.landing = undefined;
    }
    break;
  }
  signal.throwIfAborted();
  if (session.seedWorkspace && (!confirmed || session.landing?.local))
    throw Error("Session could not synchronize");
  session.seedWorkspace = session.confirmedIds = undefined;
  session.localReading?.stop();
  session.localReading = undefined;
  session.hideLocal?.();
  if (session.landing) {
    const release = holdPosition(session.landing);
    try {
      await wait();
      await land(ctx, session);
    } finally {
      release?.();
    }
    session.landing = undefined;
    mark("restored");
  }
}
