// Only installed narrow Web apps participate. Let Safari, native title bars,
// editors and horizontally scrollable panes keep their normal gestures.
const ignore = [
  "input",
  "textarea",
  "select",
  "button",
  "a[href]",
  "[contenteditable]",
  "[role=slider]",
  "[role=separator]",
  "[draggable=true]",
  "video",
  "canvas",
  ".xterm",
  ".monaco-editor",
  ".cm-editor",
  "[data-no-edge-swipe]",
].join(",");
const modal =
  '[aria-modal="true"],dialog[open],[role=dialog],[role=menu],[role=listbox]';
function blocked(target) {
  if (target.closest(ignore) || !window.getSelection()?.isCollapsed)
    return true;
  for (
    let node = target;
    node && node !== document.body;
    node = node.parentElement
  ) {
    if (
      node.scrollWidth > node.clientWidth + 2 &&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowX)
    )
      return true;
  }
  return false;
}

export function edgeAction({ x, width, left, right, canOpenRight }) {
  // Use a narrow inset next to the physical edge; iOS reserves some starts.
  const edge = Math.min(28, width * 0.075);
  if (x < 0 || x > width) return;
  if (left) return { side: "left", sign: -1 };
  if (x <= edge) return { side: right ? "right" : "left", sign: 1 };
  if (!right && canOpenRight && x >= width - edge)
    return { side: "right", sign: -1 };
}

export function movement(dx, dy, sign, elapsed) {
  if (elapsed > 750 || dx * sign < -8) return "cancel";
  const across = dx * sign;
  const down = Math.abs(dy);
  if (down > 10 && across < down * 1.6) return "cancel";
  if (across < 9 || across < down * 1.6) return "pending";
  return across >= 52 ? "commit" : "tracking";
}

export function installGestures(ctx) {
  let touch;
  const stop = () => {
    touch = undefined;
    window.removeEventListener("touchmove", move, true);
  };
  function frame() {
    if (
      !document.documentElement.hasAttribute("data-connect-app") ||
      (window.visualViewport?.scale ?? 1) !== 1 ||
      [...document.querySelectorAll(modal)].some(
        (el) =>
          el.dataset.shortcutModal !== "sidebar" &&
          el.getClientRects().length &&
          getComputedStyle(el).visibility === "visible",
      )
    )
      return;
    return document.querySelector(
      "#root:not([inert]) [data-sidebar-drawer]:not([data-dragging])",
    );
  }
  function start(e) {
    stop();
    if (e.defaultPrevented || e.touches.length !== 1) return;
    const root = frame();
    if (!root || !root.contains(e.target)) return;
    const point = e.touches[0];
    const left = !root.hasAttribute("data-sidebar-collapsed");
    const rightbar = ctx.get("sidebarRight");
    const right = !!rightbar?.isExpanded();
    const target = rightbar?.commandTarget(null);
    const action = edgeAction({
      x: point.clientX,
      width: innerWidth,
      left,
      right,
      canOpenRight: target !== undefined,
    });
    if (!action || blocked(e.target) || (action.side === "right" && !target))
      return;
    touch = {
      ...action,
      root,
      left,
      right,
      rightbar,
      target,
      id: point.identifier,
      x: point.clientX,
      y: point.clientY,
      time: e.timeStamp,
    };
    window.addEventListener("touchmove", move, {
      passive: false,
      capture: true,
    });
  }
  function track(e, point) {
    if (!point || point.identifier !== touch.id) return "cancel";
    return movement(
      point.clientX - touch.x,
      point.clientY - touch.y,
      touch.sign,
      e.timeStamp - touch.time,
    );
  }
  function move(e) {
    if (!touch || e.touches.length !== 1 || e.defaultPrevented) return stop();
    const phase = track(e, e.touches[0]);
    if (phase === "cancel") return stop();
    if (phase !== "pending" && e.cancelable) e.preventDefault();
  }
  function finish(e) {
    if (!touch) return;
    const current = touch;
    const commit =
      !e.touches.length && track(e, e.changedTouches[0]) === "commit";
    stop();
    if (
      !commit ||
      frame() !== current.root ||
      current.left === current.root.hasAttribute("data-sidebar-collapsed") ||
      ctx.get("sidebarRight") !== current.rightbar ||
      !!current.rightbar?.isExpanded() !== current.right
    )
      return;
    if (current.side === "left") ctx.layout.toggleSidebar();
    else if (current.rightbar.isTargetCurrent(current.target))
      current.rightbar.toggleExpanded();
  }
  const events = {
    touchstart: start,
    touchend: finish,
    touchcancel: stop,
    pagehide: stop,
    blur: stop,
    resize: stop,
  };
  for (const [name, fn] of Object.entries(events))
    window.addEventListener(name, fn, { capture: true, passive: true });
  return () => {
    stop();
    for (const [name, fn] of Object.entries(events))
      window.removeEventListener(name, fn, true);
  };
}
