import { siteKey } from "./site.js";

// A browser preference fills in for the host only until the active DSH
// profile supplies a language. Selecting it must never write to a host.
export const languageKey = "dsh.connect.language";
const preference = (value) =>
  value === "zh" || value === "en" ? value : undefined;
export function browserLanguage(storage, target, path) {
  const eventKey = siteKey(languageKey, path);
  const listeners = new Set();
  let initial;
  try {
    initial = storage?.getItem(languageKey);
  } catch {}
  let current = { value: { preference: preference(initial) } };
  const update = (id) => {
    const next = preference(id);
    if (next === current.value.preference) return;
    current = { value: { preference: next } };
    for (const fn of listeners) fn();
  };
  target?.addEventListener("storage", (event) => {
    if (event.key === eventKey || event.key === null) update(event.newValue);
  });
  return {
    getSnapshot: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    choose(id) {
      if (id !== "" && !preference(id)) return;
      try {
        if (id) storage?.setItem(languageKey, id);
        else storage?.removeItem(languageKey);
      } catch {
        /* The tab can still change language if storage is disabled. */
      }
      update(id);
    },
  };
}
