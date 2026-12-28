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
    async apply(ctx, ...args) {
      const scoped = ctx.isolate(sidebar ? "uiWorkspace" : "configForms");
      if (sidebar) {
        // The native sidebar reads uiWorkspace during apply(). Cordis only
        // exposes services from active fibers, so start this bridge first.
        // Resolve the actual workspace on every click, including after a swap.
        await scoped.plugin({
          name: "connect-workspace-navigation",
          apply(owner) {
            owner.provide("uiWorkspace", {
              startSession: (...args) =>
                ctx.get("uiWorkspace")?.startSession(...args),
            });
          },
        });
      } else {
        scoped.provide("configForms", { get: (key) => formBridge(ctx, key) });
      }
      return plugin.apply(scoped, ...args);
    },
  };
}

// Loading each official dictionary invalidates all visible message rows.
// Notify React once after a graph expansion. Controllers still receive every
// update and the user can keep scrolling during link establishment.
export function notifications() {
  const waiting = new Set();
  let batch = false,
    expanding = false;
  const gate = {
    begin(hasWorkspace) {
      batch = true;
      expanding = hasWorkspace;
    },
    end() {
      expanding = batch = false;
      const pending = [...waiting];
      waiting.clear();
      for (const fn of pending) fn();
    },
    // React also reads external snapshots during unrelated renders. While
    // expanding an existing view, keep its last dictionary revision stable.
    // Otherwise every arriving dictionary gives every message new labels.
    locale(source) {
      let snapshot;
      return {
        bind: source.bind.bind(source),
        getSnapshot() {
          if (!expanding || !snapshot) snapshot = source.getSnapshot();
          return snapshot;
        },
        subscribe(fn) {
          // A row mounted after the last change needs the final revision too.
          if (expanding) waiting.add(fn);
          return gate.listen((next) => source.subscribe(next), fn);
        },
      };
    },
    listen(subscribe, fn, root = false) {
      const off = subscribe(() =>
        (root ? expanding : batch) ? waiting.add(fn) : fn(),
      );
      return () => {
        waiting.delete(fn);
        off();
      };
    },
  };
  return gate;
}
