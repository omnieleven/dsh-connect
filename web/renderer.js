// Use DSH's renderer at all times, including the gap between two live session
// providers. During that gap the shell has no current session or permissions.
import { createElement, useState, useEffect } from "react";
import { SlotRegistry as BaseSlots } from "@deepseek-ai/dsh-client-ui-renderer/src/client/registry.ts";
import { createSlotRenderer } from "@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx";
import { UiRenderer } from "@deepseek-ai/dsh-client-ui-renderer/src/client/renderer.ts";
// Extend the existing Chat position store for its initial read only.
// The native reader still owns following the tail and subsequent scrolling.
export class SlotRegistry extends BaseSlots {
  register(options, component) {
    if (
      options.name === "conversation.view" &&
      options.id === "chat" &&
      options.inject
    ) {
      const inject = options.inject;
      options = {
        ...options,
        inject(...args) {
          const result = inject.apply(this, args);
          const store = result.chatScroll;
          if (!store?.read) return result;
          return {
            ...result,
            loadOlder() {
              if (!window.__DSH_VIEW__.restoreHistory(args[0]))
                return result.loadOlder();
            },
            chatScroll: {
              ...store,
              read: () => window.__DSH_VIEW__.position(args[0], store.read()),
            },
          };
        },
      };
    }
    return super.register(options, component);
  }
}
const constant = (value) => ({
  getSnapshot: () => value,
  subscribe: () => () => {},
});
const none = constant({
  key: undefined,
  hooks: {},
  keyedHooks: {},
  props: { sessionId: undefined },
});
const absent = {
  current: none,
  bindingSource: () => none,
  renderArea: () => null,
};
const emptySessions = constant({ byId: {} });
const denied = constant(false);
const deny = () => denied;
function steady(host, gate) {
  let last, result;
  const root = {
    subscribe: (fn) =>
      gate.listen((next) => host.root.subscribe(next), fn, true),
    getSnapshot() {
      const current = host.root.getSnapshot();
      if (current !== last) {
        last = current;
        result = {
          ...current,
          hooks: { sessions: emptySessions, ...current.hooks },
          keyedHooks: { remoteAccess: deny, ...current.keyedHooks },
        };
      }
      return result;
    },
  };
  const resultHost = Object.assign(Object.create(host), {
    root,
    subscribe: (name, fn) =>
      gate.listen((next) => host.subscribe(name, next), fn),
    subscribeFactory: (name, fn) =>
      gate.listen((next) => host.subscribeFactory(name, next), fn),
    scope: (name) => host.scope(name) ?? absent,
  });
  const locales = new WeakMap();
  Object.defineProperty(resultHost, "locale", {
    get() {
      const raw = host.locale;
      if (!raw) return;
      if (!locales.has(raw))
        locales.set(raw, {
          bind: raw.bind.bind(raw),
          getSnapshot: () => raw.getSnapshot(),
          subscribe: (fn) => gate.subscribe(raw, fn),
        });
      return locales.get(raw);
    },
  });
  return resultHost;
}
// Loading each official dictionary invalidates all visible message rows.
// Notify React once after a graph expansion. Controllers still receive every
// update and the user can keep scrolling during link establishment.
function notifications() {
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
    subscribe(source, fn) {
      return gate.listen((next) => source.subscribe(next), fn);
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
// Skip mounting the welcome panel for a few frames when a local DSH
// workspace is already opening. A blocked database must not hide the UI.
function FirstFrame({ opening, children }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const start = () => {
      if (live) setReady(true);
    };
    const timer = setTimeout(start, 2000);
    opening.then(start, start);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [opening]);
  return ready ? children : null;
}
export const inject = ["modules"];
export function apply(ctx) {
  const slots = new SlotRegistry(ctx);
  const gate = (window.__DSH_VIEW__.notifications = notifications());
  const original = createSlotRenderer();
  slots.install({
    renderRoot(host, props) {
      const root = original.renderRoot(steady(host, gate), props);
      const { opening } = window.__DSH_VIEW__;
      return opening ? createElement(FirstFrame, { opening }, root) : root;
    },
  });
  const renderer = new UiRenderer(ctx);
  ctx.effect(function* () {
    yield ctx.effect(
      () => () => renderer.dispose(),
      "ui-renderer: application lifetime",
    );
    yield ctx.reflect.provide("uiRenderer", renderer);
  }, "ui-renderer: service lifetime");
}
