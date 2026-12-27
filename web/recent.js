// Observe only the native current Session. No background Session opens, RPCs
// or serialized event logs. The only private durable record is a projection.
import { positionOf, readingRows, scroller, laterText } from "./position.js";
import { library, encode } from "./library.js";
import { locate, nativeCore } from "./core.js";

export function selected(list, archived = new Set()) {
  return Object.values(list.byId).find(
    (row) =>
      !row.parentId && row.retainedBy?.mainView > 0 && !archived.has(row.id),
  );
}
export function capture(id, mode, entries, pane) {
  const position = pane ? positionOf(pane) : null;
  const item = { session: id, position };
  if (mode === "recent") return item;
  const rows = readingRows(
    entries,
    mode === "resume" ? position?.anchorKey : undefined,
    mode === "messages" ? 5 : undefined,
  );
  if (mode === "messages") {
    item.rows = rows.map((row) => ({
      ...row,
      text: row.text.length > 700 ? row.text.slice(0, 700) + "…" : row.text,
    }));
  } else {
    item.rows = rows;
    item.more = !!position && laterText(entries, rows.at(-1));
  }
  return item;
}
export function watchPreview(ctx, session) {
  const sessions = ctx.get("sessions"),
    workspaces = ctx.get("workspaces")?.list,
    list = sessions?.list;
  if (!list || !session.cache) return;
  const core = locate(session.accepted, session.integrity);
  const signal = session.leaving.signal;
  let events,
    release,
    timer,
    last,
    sequence = 0,
    preparing = false;
  const pending = () =>
    signal.aborted || session.recovering || !session.mounted || session.landing;
  function update() {
    clearTimeout(timer);
    timer = undefined;
    const mode = session.previewMode();
    if (pending() || mode === "off" || !session.writer.current()) return;
    const state = list.getSnapshot(),
      catalog = workspaces?.getSnapshot();
    if (state.phase !== "ready" || catalog?.phase !== "ready") return;
    const current = selected(state, new Set(catalog.archivedSessionIds));
    const binding = current && sessions.binding(current.id);
    const source = binding?.eventSource;
    if (source !== events) {
      release?.();
      events = source;
      release = source?.subscribe(() => {
        const change = source.getSnapshot().change;
        if (
          change?.kind !== "append" ||
          change.entries.some((row) => row.type === "event")
        )
          schedule();
      });
    }
    const value = { at: Date.now() };
    if (current && !current.blank) {
      const pane = scroller(current.id);
      if (
        !source ||
        !pane ||
        binding.session.getSnapshot().openState !== "open" ||
        !pane.querySelector("[data-chat-flow]")
      )
        return;
      const entries = source.getSnapshot().entries;
      if (!entries.length) return;
      value.reading = capture(current.id, mode, entries, pane);
    }
    const next = library(
      value,
      state,
      catalog,
      current,
      mode,
      session.book,
      core,
    );
    const signature = JSON.stringify([
      next.selected,
      next.rows,
      value.reading,
      next.books.map((b) => b.session),
    ]);
    if (last === signature) return;
    last = signature;
    session.book = next;
    const ticket = ++sequence;
    if (core && !preparing) {
      preparing = true;
      void nativeCore(
        session.cache,
        core,
        () => !signal.aborted && session.paired("preview"),
        true,
      ).catch(() => {
        preparing = false;
      });
    }
    if (!next.rows.length) return void session.cache.delete("preview");
    void session.cache.write(
      "preview",
      encode(next),
      () =>
        ticket === sequence &&
        session.previewMode() === mode &&
        session.writer.current(),
    );
  }
  function schedule() {
    if (!timer && !signal.aborted) timer = setTimeout(update, 220);
  }
  function scroll(e) {
    if (
      !timer &&
      !pending() &&
      session.previewMode() !== "off" &&
      e.target?.matches?.("[data-conversation-scroll]")
    )
      timer = setTimeout(update, 140);
  }
  const visibility = () => {
    if (document.hidden) update();
  };
  const switching = (e) => {
    if (e.target?.closest?.("[data-row-key^='session:']") && !pending())
      update();
  };
  const off = list.subscribe(schedule),
    offWorkspaces = workspaces?.subscribe(schedule);
  session.resnapshot = () => {
    last = undefined;
    sequence++;
    release?.();
    events = release = undefined;
    schedule();
  };
  session.capture = update;
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("click", switching, true);
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      release?.();
      off();
      offWorkspaces?.();
      document.removeEventListener("click", switching, true);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("scroll", scroll, true);
      session.capture = session.resnapshot = undefined;
    },
    { once: true },
  );
  schedule();
}
