// Only navigation and local recovery controls remain available while the
// native view is detached. Never queue input or proxy offline actions.
export function navigation(event) {
  const target = event.target;
  if (!target?.closest) return false;
  if (target.closest("[data-connect-recover],[data-connect-trigger]"))
    return true;
  if (event.type === "keydown") {
    if (
      [
        "Tab",
        "PageUp",
        "PageDown",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
        "Escape",
      ].includes(event.key) ||
      ((event.ctrlKey || event.metaKey) && event.key === "c")
    )
      return true;
    if (
      !["Enter", " "].includes(event.key) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return false;
  } else if (event.type !== "click") return false;
  const control = target.closest(
    "[data-conversation-scroll] button[aria-label]",
  );
  if (control) {
    const label = control.getAttribute("aria-label");
    if (["回到底部", "Back to bottom"].includes(label)) return true;
    if (
      ["复制", "复制消息", "Copy", "Copy message"].includes(label) &&
      control.closest("[data-chat-anchor-key]")
    )
      return true;
  }
  if (
    target.closest(
      "[data-sidebar-opener],[data-sidebar-toggle],[data-sidebar-mask]",
    )
  )
    return true;
  const item = target.closest("[data-row-key]");
  if (!item || !item.closest("[data-sidebar-scrollport]")) return false;
  const button = target.closest("button,a,[role=button]");
  return (
    (!button || button === item) &&
    /^(session|workspace|overflow):/.test(item.dataset.rowKey)
  );
}
export function lock(api, inspect) {
  window.addEventListener("pointerdown", inspect, {
    capture: true,
    passive: true,
  });
  function guard(event) {
    inspect();
    const state = api.getSnapshot();
    if (state.phase !== "recovering" && !state.preview) return;
    if (
      state.open &&
      event.target.closest?.(
        ".dsc-modal,.dsc-scroll,[data-connect-settings],[role='dialog']",
      )
    )
      return;
    if (navigation(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  for (const type of [
    "click",
    "auxclick",
    "beforeinput",
    "submit",
    "keydown",
    "paste",
    "drop",
    "cut",
    "dragstart",
    "dblclick",
    "contextmenu",
  ])
    window.addEventListener(type, guard, true);
  api.subscribe(() => {
    const { phase, preview } = api.getSnapshot();
    const html = document.documentElement;
    html.toggleAttribute(
      "data-connect-paused",
      phase === "recovering" || !!preview,
    );
    html.toggleAttribute("data-connect-cached", !!preview && !preview.warm);
    html.toggleAttribute(
      "data-connect-missing",
      !!preview && !preview.warm && !preview.available,
    );
  });
}
