// Keep DSH's own layout, theme, locale, and sidebar mounted while the
// host-side configForms and uiWorkspace services appear and disappear.
// Only the resident modules get isolated service names. Every other module
// consumes the unmodified services from the active DSH host.
function formBridge(ctx, id) {
  const empty = { value: undefined };
  const language = id === "locale" ? window.__DSH_VIEW__.language : undefined;
  let source;
  const listeners = new Set();
  const publish = () => {
    for (const fn of listeners) fn();
  };
  if (language)
    ctx.effect(() => language.subscribe(publish), "browser language");
  ctx.inject(["configForms"], (owner) => {
    const current = owner.configForms.get(id);
    source = current;
    const off = current.subscribe(publish);
    publish();
    owner.effect(
      () => () => {
        off();
        if (current === source) {
          source = undefined;
          publish();
        }
      },
      "release settings",
    );
  });
  return {
    getSnapshot() {
      const settings = source?.getSnapshot();
      if (language && !settings?.value?.preference)
        return language.getSnapshot();
      return settings ?? empty;
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set: (...args) => source?.set(...args),
    mutate: (...args) => source?.mutate(...args),
  };
}
export function resident(id, plugin) {
  const sidebar = id.endsWith("-ui-sidebar");
  const hidden = sidebar ? ["uiWorkspace"] : ["remote", "configForms"];
  return {
    ...plugin,
    inject: plugin.inject.filter((key) => !hidden.includes(key)),
    apply(ctx, ...args) {
      const scoped = ctx.isolate(sidebar ? "uiWorkspace" : "configForms");
      if (sidebar) {
        let workspace;
        ctx.inject(["uiWorkspace"], (owner) => {
          workspace = owner.uiWorkspace;
          owner.effect(
            () => () => {
              workspace = undefined;
            },
            "release workspace",
          );
        });
        scoped.provide("uiWorkspace", {
          startSession: (...args) =>
            workspace
              ? workspace.startSession(...args)
              : window.__DSH_CONNECT__.open(),
        });
      } else {
        scoped.provide("configForms", { get: (key) => formBridge(ctx, key) });
      }
      return plugin.apply(scoped, ...args);
    },
  };
}
