import { siteKey } from "./site.js";
import { languageKey } from "./language.js";
import { STORE } from "../ui/model.js";

// The public site has a single URL, history entry and Service Worker scope.
// A host invitation must go to the normal review screen, never a new parser.
function welcome() {
  const view = document.getElementById("welcome");
  const button = document.getElementById("connect-host");
  const language = document.getElementById("welcome-language");
  const retry = document.getElementById("welcome-retry");
  const started = siteKey("dsh.connect.started");
  const preference = siteKey(languageKey);
  let paired = false,
    known = false,
    loading = false,
    locale,
    storage;
  try {
    // Connect installs a project-scoped view once it boots. Keep using the
    // original storage here so a project prefix is never applied twice.
    storage = window.localStorage;
    known = storage.getItem(started) === "1";
    paired = siteKey(STORE) in storage;
    locale = storage.getItem(preference);
  } catch {
    // DSH itself reports a blocked or unavailable device store.
  }
  let zh =
    locale === "zh" || (locale !== "en" && /^zh/i.test(navigator.language));
  const translate = () => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    language.setAttribute(
      "aria-label",
      zh ? "Switch to English" : "切换至中文",
    );
  };
  translate();
  language.onclick = () => {
    zh = !zh;
    translate();
    try {
      storage.setItem(preference, zh ? "zh" : "en");
    } catch {}
  };
  retry.onclick = () => location.reload();

  function insert(element) {
    return new Promise((resolve, reject) => {
      element.onload = resolve;
      element.onerror = reject;
      document.head.append(element);
    });
  }
  async function enter(pair) {
    if (loading) return;
    loading = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    language.disabled = true;
    window.removeEventListener("hashchange", visit);
    const resources = document.getElementById("welcome-resources");
    const sheet = resources.content.querySelector("link");
    const scripts = Array.from(
      resources.content.querySelectorAll("script"),
      (original) => {
        const script = document.createElement("script");
        script.async = false;
        script.type = original.type;
        script.integrity = original.integrity;
        script.src = new URL(original.getAttribute("src"), location.href).href;
        return script;
      },
    );
    const [client, shell, kernel] = scripts;
    // Start fetching the module now, but only run it when its dependencies
    // have loaded with their original integrity checks. A broken stylesheet
    // must not leave a half-mounted workspace over the retry button.
    const preload = document.createElement("link");
    preload.rel = "modulepreload";
    preload.href = kernel.src;
    preload.integrity = kernel.integrity;
    document.head.append(preload);
    sheet.media = "not all";
    sheet.href = new URL(sheet.getAttribute("href"), location.href).href;
    try {
      await Promise.all([insert(sheet), insert(client), insert(shell)]);
      const api = window.__DSH_CONNECT__;
      if (!api || !window.__DSH_BOOT__) throw Error("Incomplete DSH entry");
      if (pair && !api.getSnapshot().current && !api.getSnapshot().review)
        api.open();
      sheet.media = "all";
      await insert(kernel);
      try {
        storage.setItem(started, "1");
      } catch {}
      if (document.title === "DSH Connect") document.title = "DeepSeek Harness";
      document.getElementById("welcome-style").remove();
      view.remove();
      resources.remove();
    } catch {
      sheet.remove();
      view.hidden = false;
      view.dataset.failed = "";
      retry.focus();
    } finally {
      preload.remove();
    }
  }
  const visit = () => {
    if (location.hash) enter(false);
  };
  const standalone =
    matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (location.hash || paired || known || standalone) {
    enter(!location.hash && !paired);
    return;
  }
  view.hidden = false;
  window.addEventListener("hashchange", visit);
  button.onclick = () => enter(true);
}

if (window.top === window) welcome();
else document.body.replaceChildren();
