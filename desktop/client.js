// Keep the Desktop's native transport, credentials, plugins and local UI in
// their original context. A selection owns its own frame, key and carrier.
import { createLink, routeTimers, unavailable } from "../web/link.js";
import { createModel, DESKTOP_STORE, readStore } from "../ui/model.js";
import { guestGraph } from "./graph.js";
import {
  prepareWorkspace,
  openWorkspace,
  releaseWorkspace,
} from "./workspace.js";

export { desktopVersion } from "../web/releases.js";

const retryable = new Set([
  "interrupted",
  "unreachable",
  "directLost",
  "timedOut",
  "timeout",
  "noDirect",
  "loadTimeout",
]);
export function desktopClient(storage, allowLan = false) {
  let active;
  const model = createModel({
    local: true,
    allowLan,
    storage,
    connect,
    reconnect: () => active?.retry(true),
    disconnect: () => active?.dispose(),
  });
  const { api } = model;
  function connect(info, mode, manual) {
    const sid = crypto.randomUUID().replaceAll("-", "");
    const session = (active = {
      sid,
      allowLan,
      timers: routeTimers(storage, info.host, mode, manual),
      dispose,
      retry,
    });
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const live = () => active === session;
    let workspace,
      link,
      route,
      local,
      timer,
      failures = 0,
      graphId,
      selection;
    function paired() {
      try {
        const current = readStore(storage, false, DESKTOP_STORE)[info.host];
        return (
          current &&
          current.device === info.device &&
          current.room === info.room &&
          current.relay === info.relay &&
          current.direct === info.direct &&
          current.lan?.address === info.lan?.address &&
          current.lan?.port === info.lan?.port &&
          current.secret === info.secret
        );
      } catch {
        return false;
      }
    }
    function dispose() {
      if (!live()) return;
      active = undefined;
      clearTimeout(timer);
      lifetime.abort();
      link?.dispose();
      workspace?.close();
      document.documentElement.removeAttribute("data-connect-remote");
      document.getElementById("root")?.removeAttribute("inert");
    }
    function fail(reason) {
      if (!live()) return;
      link?.dispose();
      link = undefined;
      if (session.mounted && retryable.has(reason) && paired()) {
        session.recovering = true;
        model.recovering(navigator.onLine === false);
        retry();
        return;
      }
      dispose();
      model.offline(reason);
      api.open();
    }
    function retry(manual = false) {
      if (!live() || !session.recovering || link) return;
      if (manual) {
        clearTimeout(timer);
        timer = undefined;
        failures = 0;
      }
      if (timer || document.hidden) return;
      if (failures >= 5 || (!manual && navigator.onLine === false)) {
        model.recovering(true);
        return;
      }
      timer = setTimeout(
        () => {
          timer = undefined;
          if (!live() || document.hidden) return;
          if (!paired()) return fail("unpaired");
          failures++;
          model.recovering(false);
          dial();
        },
        failures ? Math.min(8000, 600 * 2 ** (failures - 1)) : 0,
      );
    }
    // DSH's generation only becomes ready once the remote event stream has
    // attached. Keep the old workspace inert until that has actually happened.
    function ready() {
      if (
        !live() ||
        !link?.admitted ||
        (session.mounted && !session.recovering)
      )
        return;
      session.mounted = true;
      session.recovering = false;
      failures = 0;
      link.ready();
      document.documentElement.setAttribute("data-connect-remote", "");
      model.ready(route);
    }
    function request(e) {
      if (!live() || !link?.admitted) return unavailable(e);
      const { path, socket, body } = e.data;
      link.request({
        data: {
          sid,
          path,
          socket: socket === true,
          method: "POST",
          body,
          headers: { "content-type": "application/json" },
        },
        ports: e.ports,
      });
    }
    function dial() {
      const current = () => live() && link === carrier;
      const carrier = (link = createLink(session, info, mode, {
        authenticated(next) {
          if (!current()) return;
          if (info.secret && !paired()) return fail("unpaired");
          if (!session.mounted) selection = model.authenticated(next);
          info = next;
        },
        loading(label) {
          if (current() && !session.mounted) model.loading(label);
        },
        tryDirect() {
          if (current() && !session.mounted) model.message("tryingDirect");
        },
        changed() {
          if (current()) model.changed();
        },
        settings() {
          if (current()) model.changed();
        },
        closed(reason) {
          if (current()) fail(reason);
        },
        manifest(m, label) {
          if (!current()) return;
          try {
            const graph = guestGraph(local, m.graph);
            const id = graph.entries.map((row) => row.id).join(",");
            if (workspace && id !== graphId) return fail("loadDesktop");
            graphId = id;
            route = label;
            carrier.admit();
            if (workspace) return workspace.reconnect();
            workspace = openWorkspace(local, graph, info.name, {
              request,
              ready,
              selection,
              remember(id) {
                if (live()) model.remember(info, id);
              },
              failed: () => fail("loadDesktop"),
              picker() {
                if (live() && session.mounted) api.open();
              },
            });
          } catch (e) {
            fail(e.message === "version" ? "versionDesktop" : "loadDesktop");
          }
        },
      }));
      try {
        carrier.start();
      } catch {
        fail("address");
      }
    }
    function resume() {
      if (document.hidden || !live()) return;
      if (session.mounted && !paired()) return fail("unpaired");
      if (session.recovering) retry(true);
      else link?.probe();
    }
    window.addEventListener("online", resume, { signal });
    window.addEventListener(
      "storage",
      (event) => {
        if (event.key === DESKTOP_STORE || event.key === null) resume();
      },
      { signal },
    );
    document.addEventListener("visibilitychange", resume, { signal });
    session.render = () => {
      if (!session.mounted) return;
      const blocked = api.getSnapshot().open || session.recovering;
      document.getElementById("root")?.setAttribute("inert", "");
      workspace.render(!!blocked);
    };
    // Verify the installed UI before consuming an invitation. The local
    // scripts are shared across selections, never the workspace or its data.
    prepareWorkspace()
      .then((value) => {
        if (!live()) return;
        local = value;
        dial();
      })
      .catch((e) =>
        fail(e.message === "version" ? "versionDesktop" : "loadDesktop"),
      );
  }
  const off = api.subscribe(() => active?.render());
  model.boot();
  return {
    api,
    dispose() {
      off();
      active?.dispose();
      releaseWorkspace();
    },
  };
}
