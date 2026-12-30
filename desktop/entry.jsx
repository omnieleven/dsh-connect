// The guest renders the same selector as the owner. Selection, credentials
// and management remain in the parent. This entry can only open its picker.
import { HostEntry } from "../ui/trigger.jsx";
import { messages } from "../ui/messages.js";

export const inject = ["slots", "locale", "connection", "uiWorkspace"];
export function apply(ctx) {
  const { name, pick, observe } = window.__CONNECT_GUEST__;
  delete window.__CONNECT_GUEST__;
  const snapshot = { phase: "connected", current: { name } };
  const api = {
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    open: pick,
  };
  ctx.effect(() => ctx.locale.register("dsh-connect", messages));
  ctx.slots.inject("sidebar.footer.action", () =>
    ctx.slots.register(
      {
        name: "sidebar.footer.action",
        id: "dsh-connect",
        locale: "dsh-connect",
        inject: () => ({ api }),
        order: 10,
      },
      HostEntry,
    ),
  );
  observe(ctx);
}
