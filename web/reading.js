// Reading size belongs to this Web origin. Leave DSH's own inline values
// intact: the host owns those settings and can change them while connected.
import { readingSizes } from "../ui/model.js";
import { align, positionOf } from "./position.js";

export function typeScale(choice, mobile, body, code) {
  if (choice === "host" || (choice === "auto" && !mobile)) return;
  if (choice === "auto") {
    const px = (s, min, max) =>
      /^\d{2}px$/.test(s) ? Math.max(min, Math.min(max, parseInt(s, 10))) : min;
    return [px(body, 16, 22), px(code, 14, 16)];
  }
  if (!readingSizes.includes(choice)) return;
  return [Number(choice), Math.min(16, Math.max(13, Number(choice) - 2))];
}
export function installReading(api) {
  const root = document.documentElement;
  const mobile = matchMedia(
    "(max-width: 760px), (pointer: coarse) and (max-height: 540px)",
  );
  const host = document.body.style;
  let last;
  const update = () => {
    const scale = typeScale(
      api.getSnapshot().readingSize,
      mobile.matches,
      host.getPropertyValue("--dsh-content-font-size").trim(),
      host.getPropertyValue("--dsh-code-font-size").trim(),
    );
    const key = scale?.join("/") ?? "host";
    if (key === last) return;
    last = key;
    // A size choice can reflow the whole conversation. Keep the same message
    // visible, or follow the tail if already there, without polling the DOM.
    const pane = [
      ...document.querySelectorAll("[data-conversation-scroll]"),
    ].find((el) => el.clientHeight);
    const position = positionOf(pane);
    root.toggleAttribute("data-connect-reading", !!scale);
    for (const [i, name] of [
      "--dsc-reading-body",
      "--dsc-reading-code",
    ].entries()) {
      if (scale) root.style.setProperty(name, scale[i] + "px");
      else root.style.removeProperty(name);
    }
    if (pane) align(pane, position);
  };
  api.subscribe(update);
  new MutationObserver(update).observe(document.body, {
    attributes: true,
    attributeFilter: ["style"],
  });
  mobile.addEventListener("change", update);
  update();
}
