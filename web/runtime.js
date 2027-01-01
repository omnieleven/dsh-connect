import { extendWindow } from "./position.js";
import { nativeCore, compatibleCore } from "./core.js";
import {
  hydrate,
  localRpc,
  watchReading,
  synchronize,
  restoreLive,
} from "./hydrate.js";
import {
  compatibleRelease,
  reviewedReleases,
  workspaceModules,
} from "./releases.js";
import { bindStorage } from "./storage.js";
import { resident } from "./stable.js";
import { gateway } from "./bridge.js";
import { moduleCache, officialModule } from "./cache.js";
import { mark } from "./link.js";
import { watchPreview } from "./recent.js";
import { appWorker, sitePath } from "./site.js";

const prefix = "@deepseek-ai/dsh-";
const hmr = prefix + "client-hmr";
const runner = prefix + "cordis-client-runner";
const primitives = prefix + "client-ui-primitives";
const hostUI = "dsh-connect-host-primitives";
const join = (session, path) => {
  // A tunnel URL must never fall through to the static file host if this
  // document loses its controller or a different application takes over.
  if (!appWorker(navigator.serviceWorker?.controller)) throw stopped();
  const url = new URL(path, new URL(session.prefix, location.origin));
  if (
    url.origin !== location.origin ||
    !url.pathname.startsWith(session.prefix)
  )
    throw Error("unscoped host resource");
  return url.href;
};
const stopped = () => new DOMException("Host detached", "AbortError");
const ensure = (session) => {
  if (session.aborted || session.leaving.signal.aborted) throw stopped();
};

// DSH disposes entries in insertion order. Remove consumers first so the
// gateway is still available to plugins releasing their final subscriptions.
export function consumersFirst(rows) {
  const ordered = [],
    seen = new Set();
  const byId = new Map(rows.map((row) => [row.id, row]));
  function visit(id) {
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    const row = byId.get(id);
    for (const name of [...(row.inject ?? []), ...(row.external ?? [])])
      visit(name.replace(/\/client$/, ""));
    ordered.push(row);
  }
  for (const row of rows) visit(row.id);
  // The dynamic runner publishes its last provider list during disposal.
  // Let it finish before destroying the gateway that carries this request.
  return ordered
    .reverse()
    .sort((a, b) => Number(b.id === runner) - Number(a.id === runner));
}
// Cordis removes entries in the order they first mounted. When a cached
// workspace grows into a live one, its gateway predates the live plugins.
// Withdraw those consumers, then the remote namespaces, then the gateway.
// Each step only removes rows from the authenticated graph. The last sync
// to the resident shell releases the connection and type registry.
export function teardownGraphs(graph, shell) {
  if (!graph.entries.some((row) => row.id === prefix + "api-gateway"))
    return [];
  const keep = new Set([
    ...shell.entries.map((row) => row.id),
    prefix + "client-connection",
    prefix + "typert-registry",
    prefix + "api-gateway",
    prefix + "api-remotes",
  ]);
  const stages = [];
  let size = graph.entries.length;
  for (const remove of [null, "api-remotes", "api-gateway"]) {
    if (remove) keep.delete(prefix + remove);
    const entries = graph.entries.filter((row) => keep.has(row.id));
    if (entries.length < size) {
      stages.push({
        ...graph,
        entries,
        batches: graph.batches.filter((batch) =>
          batch.entries.every((id) => keep.has(id)),
        ),
      });
      size = entries.length;
    }
  }
  return stages;
}

export function scriptKey(url, sri, sid) {
  if (!sri) return sid + ":" + url;
  if (!/^sha256-[A-Za-z0-9+/]{43}=$/.test(sri))
    throw Error("Invalid DSH integrity");
  const shared = officialModule(url, sri);
  return (shared ? sri : sid) + ":" + url;
}
export function withSettings(graph, settings) {
  if (!settings) return graph;
  return {
    ...graph,
    rev: settings.rev,
    entries: graph.entries.map(({ config, ...entry }) =>
      Object.hasOwn(settings.values, entry.id)
        ? { ...entry, config: settings.values[entry.id] }
        : entry,
    ),
  };
}

// Only live authenticated graphs take this path. A local preview uses the
// separately audited code and digests in core.js, never a version range.
export function checkWorkspace(shell, graph, integrity) {
  if (
    !compatibleRelease(shell, graph?.release) ||
    !Array.isArray(graph.entries) ||
    graph.entries.length > 1024
  )
    throw Error("DSH_VERSION");
  const entries = new Map();
  for (const row of graph.entries) {
    if (!row?.id || typeof row.id !== "string" || entries.has(row.id))
      throw Error("DSH_VERSION");
    entries.set(row.id, row);
  }
  if (!entries.has("dsh-connect")) throw Error("MISSING_PLUGIN");
  const useHostUI = !reviewedReleases.some(
    (row) => row.version === graph.release.version,
  );
  if (entries.has(hostUI)) throw Error("DSH_VERSION");
  for (const id of useHostUI
    ? [...workspaceModules, primitives]
    : workspaceModules) {
    const row = entries.get(id);
    if (
      typeof row?.rev !== "string" ||
      row.isolation?.script ||
      row.url !== "plugins/??" + id + "/client.js&rev=" + row.rev ||
      !officialModule(row.url, integrity?.[row.url])
    )
      throw Error("DSH_VERSION");
  }
  if (useHostUI) return { ...entries.get(primitives), id: hostUI };
}

// Newer DSH conversations use components absent from the resident shell
// (e.g. UserMessageBubble.Group). Load their matching, integrity-checked
// primitives with the live workspace. Keep the original bootstrap module
// for the shell and never mutate registrations shared across host switches.
export function workspaceRegistration(reg, ui) {
  if (!ui) return reg;
  if (reg.id === primitives) return { ...reg, id: ui.id };
  return {
    ...reg,
    factory(require) {
      const scoped = (name) =>
        require(name === primitives + "/client" ? ui.id : name);
      return reg.factory(Object.assign(scoped, require));
    },
  };
}

// A fetch can finish well before DSH has read and decoded its response.
// Keep the old services alive while the official RPC caller settles, including
// follow-up reads queued by the models page during a connection reset.
export function sessionRequests(session, createRpc) {
  const pending = new Set();
  const send = (url, init) => fetch(join(session, url), init);
  const scopedSignal = (caller, final = false) => {
    const lifetime = (final ? session.requests : session.leaving).signal;
    if (session.localMode || (session.recovering && !session.link?.admitted))
      throw stopped();
    const wire = session.link?.signal;
    const signal =
      wire || caller
        ? AbortSignal.any([lifetime, caller, wire].filter(Boolean))
        : lifetime;
    signal.throwIfAborted();
    return signal;
  };
  const web = createRpc(send);
  const rpc = {
    async call(channel, endpoint, payload, caller) {
      // The runner publishes its final empty manifest on disposal. Nothing
      // else can start work on the outgoing host once a switch has begun.
      if (session.localMode) return localRpc(session, channel, endpoint);
      const final =
        channel === "/api" &&
        endpoint === "dynamicCordisRunner/syncInspectManifest";
      const signal = scopedSignal(caller, final);
      const task = web.call(channel, endpoint, payload, signal);
      pending.add(task);
      try {
        const result = await task;
        signal.throwIfAborted();
        if (
          session.seedWorkspace &&
          channel === "/api" &&
          endpoint === "session/list" &&
          result?.ok &&
          Array.isArray(result.value?.items)
        )
          session.confirmedIds = new Set(
            result.value.items.map((item) => item.sessionId),
          );
        return result;
      } finally {
        pending.delete(task);
      }
    },
  };
  async function drain() {
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), 800);
    });
    try {
      do {
        // Give the gateway's promise chain a turn to process cancellation
        // before Cordis withdraws its remote service. Never wait on a dead peer.
        const turn = Promise.allSettled([...pending]).then(
          () => new Promise((resolve) => setTimeout(() => resolve(true), 0)),
        );
        if (!(await Promise.race([turn, timeout]))) return;
      } while (pending.size);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async fetch(url, init) {
      return send(url, { ...init, signal: scopedSignal(init?.signal) });
    },
    rpc,
    drain,
  };
}
// Install once before the Web entry creates its ClientModuleSystem. Only
// browser-verified, versioned DSH factory registrations outlive a session.
export function browserRuntime(language, createRpc) {
  const boot = Promise.withResolvers();
  const scripts = new WeakMap();
  const cached = new Map();
  let target, base, active, context, sidebar, install, restoreStorage;
  let pending = Promise.resolve();
  const enqueue = (callback) => {
    const next = pending.then(callback);
    pending = next.catch(() => {});
    return next;
  };
  const link = document.createElement("base");
  const home = location.origin + sitePath();
  // Resolve the page's icons, manifest and stylesheet once, before DSH
  // redirects relative host requests to a session-specific base.
  for (const tag of document.head.querySelectorAll("link[href]"))
    if (tag.getAttribute("href") !== tag.href)
      tag.setAttribute("href", tag.href);
  link.href = home;
  document.head.prepend(link);
  const hooks = {
    loadBundle(url) {
      if (!active) throw stopped();
      const session = active;
      ensure(session);
      return registerBundle(session, url);
    },
    resolveAsset(path) {
      if (!active) return path;
      return join(active, path);
    },
  };
  window.__DSH_TRANSPORT__ = hooks;
  window.__DSH_VIEW__ = {
    language,
    resident,
    restoreHistory(id) {
      const job = active?.landing;
      return id === job?.view.reading.session && extendWindow(job);
    },
    position(id, fallback) {
      const job = active?.landing;
      return job?.view.reading.session === id ? job.position() : fallback;
    },
    register(ctx, first, create) {
      context = ctx;
      sidebar = first;
      install = create;
      target = window.__ModuleLoader__;
      base = window.__DSH_BOOT__;
      const load = target.load;
      target.load = function (reg) {
        const collecting = scripts.get(document.currentScript);
        if (collecting) collecting.push(reg);
        else load.call(target, reg);
      };
      mark("kernel");
      boot.resolve();
    },
  };
  async function script(session, url) {
    ensure(session);
    // Share only complete, browser-verified scripts. An in-flight script may
    // still fail when a previous connection is cancelled.
    const sri = session.integrity?.[url];
    const key = scriptKey(url, sri, session.sid);
    const cache = key.startsWith("sha256-") ? cached : session.local;
    if (cache.has(key)) return cache.get(key);
    if (session.loading.has(key)) return session.loading.get(key);
    const task = new Promise((resolve, reject) => {
      const registrations = [];
      // WebKit can cancel the first local script request when it rotates
      // processes. Retry only the pinned, display-only bundle. A failed
      // request cannot relax SRI, change its URL or start a host request.
      let retries = 0;
      function recoverLocal() {
        if (
          !sri ||
          !session.localMode ||
          session.core?.url !== url ||
          !session.core?.payload ||
          registrations.length ||
          retries >= 2
        )
          return false;
        mark("cache-script-retry");
        setTimeout(() => {
          if (
            session.aborted ||
            session.leaving.signal.aborted ||
            !session.localMode ||
            !session.paired("preview") ||
            !session.core?.payload
          )
            return reject(stopped());
          insert();
        }, ++retries * 120);
        return true;
      }
      function insert() {
        const el = document.createElement("script");
        scripts.set(el, registrations);
        if (sri) el.integrity = sri;
        el.src = join(session, url);
        el.async = true;
        el.onload = () => {
          el.remove();
          session.modules?.loaded(url);
          resolve(registrations);
        };
        el.onerror = () => {
          el.remove();
          if (!session.leaving.signal.aborted) {
            if (recoverLocal()) return;
            if (session.modules?.failed(url)) return insert();
          }
          reject(Error("DSH module load failed: " + url.slice(0, 88)));
        };
        document.head.append(el);
      }
      insert();
    });
    session.loading.set(key, task);
    try {
      const result = await task;
      ensure(session);
      if (cache.size >= 256) cache.delete(cache.keys().next().value);
      cache.set(key, result);
      return result;
    } finally {
      session.loading.delete(key);
    }
  }
  async function registerBundle(session, url) {
    // Official factory activation is sequential. A warm cache can make
    // the whole graph a single long microtask, starving scroll and input.
    if (session.activating && performance.now() - session.yielded > 46) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise((done) => setTimeout(done, 0));
      session.yielded = performance.now();
      ensure(session);
    }
    const rows = await script(session, url);
    ensure(session);
    for (const reg of rows)
      target.load(workspaceRegistration(reg, session.hostUI));
    if (session.activating && !session.localMode) session.link?.progress();
  }
  async function prepare(session, graph) {
    await boot.promise;
    ensure(session);
    if (session.cache && session.accepted)
      session.modules = moduleCache(session.cache, session.integrity);
    const core = new Set(base.entries.map((row) => row.id));
    // The upstream HMR plugin would replace the entire graph and remove
    // Connect's resident UI. Apply host roster changes on reconnect instead.
    const additions = graph.entries.filter(
      (row) => !core.has(row.id) && row.id !== hmr,
    );
    const resident = base.entries.map((row) => {
      const { config } =
        graph.entries.find((entry) => entry.id === row.id) ?? {};
      return config === undefined ? row : { ...row, config };
    });
    // DSH treats primitives as immediately available. Resolve them before
    // importing any host module that synchronously requires them.
    const ordered = consumersFirst(additions);
    const jobs = additions.filter((row) => !row.isolation?.script);
    if (session.hostUI) {
      ordered.unshift(session.hostUI);
      jobs.unshift(session.hostUI);
    }
    const entries = [...resident, ...ordered];
    const batches = [
      ...base.batches,
      ...jobs.map((row) => ({
        phase: "application",
        url: row.url,
        rev: row.rev,
        entries: [row.id],
      })),
    ];
    if (session.localMode) {
      // The combined response has an independent build-time SRI hash.
      // Only split registrations after the browser checked the whole file.
      const core = session.core;
      const rows = await script(session, core.url);
      ensure(session);
      if (
        rows.length !== core.entries.length ||
        rows.some((reg, i) => reg.id !== core.entries[i].id || reg.chunk)
      )
        throw Error("Unexpected native modules");
      for (const [i, reg] of rows.entries()) {
        const { url } = core.entries[i];
        const key = scriptKey(url, core.integrity[url], session.sid);
        if (cached.size >= 256) cached.delete(cached.keys().next().value);
        cached.set(key, [reg]);
      }
    }
    // Fetch concurrently while the current DSH home remains fully usable.
    let index = 0;
    await Promise.all(
      Array.from({ length: 12 }, async () => {
        while (index < jobs.length) {
          const row = jobs[index++];
          if (!session.integrity?.[row.url])
            throw Error("Missing DSH module digest");
          const registered = await script(session, row.url);
          ensure(session);
          const id = row.id === hostUI ? primitives : row.id;
          if (!registered.some((reg) => reg.id === id && !reg.chunk))
            throw Error("Missing registration: " + row.id);
        }
      }),
    );
    // This is the composite client graph, owned by the resident shell.
    // Keep the authenticated host release above separate from its identity.
    return { rev: graph.rev, release: base.release, entries, batches };
  }
  // Start fetching the remaining application bundles alongside the native
  // Session streams. Only an identical core may inherit this service scope.
  async function attach(session, graph, integrity, wire) {
    const signal = AbortSignal.any([session.leaving.signal, wire]);
    if (session.restoring) {
      if (!session.localMode) {
        let timer;
        try {
          await Promise.race([
            session.restoring,
            new Promise((done) => {
              timer = setTimeout(done, 700);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      if (session.localMode) await session.restoring;
      session.skipLocal = true;
    }
    ensure(session);
    await boot.promise;
    ensure(session);
    const ui = checkWorkspace(base.release, graph, integrity);
    signal.throwIfAborted();
    if (
      session.seedWorkspace &&
      (!compatibleCore(session.core, graph, integrity) ||
        (session.accepted && !matches(session, graph, integrity)))
    ) {
      // An upgrade, reinstall or plugin change always replaces the scope.
      await reset(session);
      ensure(session);
    }
    signal.throwIfAborted();
    const seeded = !!session.seedWorkspace;
    const previous = seeded
      ? context.get("connection").generation.getSnapshot()
      : undefined;
    session.accepted = graph;
    session.hostUI = ui;
    session.integrity = integrity;
    session.loading ??= new Map();
    session.local ??= new Map();
    if (seeded) {
      session.localMode = false;
      session.confirmedIds = undefined;
      session.localReading?.sample();
      context.get("connection").reconnect();
    }
    const next = await prepare(session, graph);
    signal.throwIfAborted();
    mark("modules");
    session.link?.progress();
    return enqueue(async () => {
      ensure(session);
      signal.throwIfAborted();
      if (!seeded) mount(session);
      session.graph = withSettings(next, session.settings);
      if (!seeded) await withdraw();
      else {
        await established(
          context.get("connection").generation,
          signal,
          previous,
        );
        mark("core-ready");
      }
      await activate(session);
      signal.throwIfAborted();
      session.link?.progress();
      if (!seeded) {
        await established(context.get("connection").generation, signal);
        ensure(session);
        context.get("layout").selectPanel(null);
        await restoreLive(context, session, signal);
      }
      if (seeded || session.landing)
        await synchronize(context, session, signal);
      ensure(session);
      session.core = undefined;
      watchPreview(context, session);
    });
  }
  async function restore(session, profile) {
    const core = await nativeCore(
      session.cache,
      session.book?.core,
      () => !session.skipLocal && session.paired("preview"),
      false,
      profile,
    );
    if (!core || session.skipLocal || !session.paired("preview")) return;
    ensure(session);
    mark("cache-verified");
    session.core = core;
    session.hostUI = undefined;
    session.localMode = true;
    session.integrity = core.integrity;
    session.loading = new Map();
    session.local = new Map();
    try {
      const next = await prepare(session, {
        entries: core.entries,
        rev: "resume",
      });
      mark("cache-modules");
      core.remember();
      core.payload = core.remember = undefined;
      await enqueue(async () => {
        ensure(session);
        if (!session.paired("preview")) throw stopped();
        mount(session);
        session.graph = next;
        await withdraw();
        await activate(session);
        await hydrate(context, session);
        ensure(session);
      });
    } catch (error) {
      if (!session.leaving.signal.aborted) {
        await reset(session);
        session.cache.delete("profile");
        mark("cache-fallback");
      }
    }
  }
  async function reset(session) {
    session.localReading?.stop();
    session.localReading = undefined;
    await detach(session);
    session.localMode = false;
    session.landing =
      session.seedWorkspace =
      session.core =
      session.confirmedIds =
        undefined;
    session.loading = session.local = session.accepted = undefined;
    session.hideLocal?.();
  }
  function pause(session) {
    if (
      active === session &&
      session.mounted &&
      !session.localReading &&
      session.book &&
      session.paired("preview")
    )
      watchReading(context, session, false);
  }
  function mount(session) {
    active = session;
    restoreStorage = bindStorage(session.host);
    link.href = location.origin + session.prefix;

    const { fetch, rpc, drain } = sessionRequests(session, createRpc);
    session.drain = drain;
    window.__DSH_TRANSPORT__ = {
      ...hooks,
      rpc,
      fetch,
      streamBaseUrl: link.href,
      createWebSocket: (url) => {
        ensure(session);
        return gateway(session, url);
      },
    };
  }
  async function withdraw() {
    showHome();
    await sidebar?.dispose();
    sidebar = undefined;
  }
  async function activate(session) {
    ensure(session);
    session.yielded = performance.now();
    session.activating = true;
    const gate = window.__DSH_VIEW__.notifications;
    gate.begin(Boolean(session.seedWorkspace));
    try {
      await context.modules.entries.sync(session.graph);
    } finally {
      session.activating = false;
      gate.end();
    }
    ensure(session);
    mark("plugins");
    const { failures } = context.modules.entries.state.getSnapshot();
    if (failures.length) throw Error("DSH module failures: " + failures.length);
    const generation = context.get("connection")?.generation;
    if (!generation || !context.get("uiWorkspace"))
      throw Error("Incomplete DSH client");
  }
  function matches(session, graph, integrity) {
    return (
      active === session &&
      !!session.accepted &&
      JSON.stringify(session.accepted) === JSON.stringify(graph) &&
      JSON.stringify(session.integrity) === JSON.stringify(integrity)
    );
  }
  async function reconnect(session, signal) {
    ensure(session);
    const connection = context.get("connection");
    const previous = connection.generation.getSnapshot();
    connection.reconnect();
    await established(
      connection.generation,
      AbortSignal.any([signal, session.leaving.signal]),
      previous,
    );
    if (session.localReading) {
      if (session.landing) await synchronize(context, session, signal);
      else {
        session.localReading.stop();
        session.localReading = undefined;
      }
    }
  }
  async function established(generation, signal, previous) {
    await new Promise((resolve, reject) => {
      let unsubscribe;
      function done() {
        unsubscribe?.();
        signal.removeEventListener("abort", check);
      }
      function check() {
        if (signal.aborted) {
          done();
          reject(stopped());
        } else if (
          generation.getSnapshot() !== undefined &&
          generation.getSnapshot() !== previous
        ) {
          done();
          resolve();
        }
      }
      signal.addEventListener("abort", check, { once: true });
      unsubscribe = generation.subscribe(check);
      check();
    });
    mark("generation");
  }
  function configure(session, settings) {
    session.settings = settings;
    return enqueue(async () => {
      if (
        active !== session ||
        !session.accepted ||
        session.localMode ||
        !session.mounted ||
        session.leaving.signal.aborted ||
        session.settings !== settings ||
        session.graph.rev === settings.rev
      )
        return;
      const next = withSettings(session.graph, settings);
      await context.modules.entries.sync(next);
      session.graph = next;
      session.accepted = withSettings(session.accepted, settings);
    });
  }
  async function drainInspect(session) {
    // The runner sends a final provider update on dispose. Keep its API
    // alive until that update has settled, but never block on a lost peer.
    if (
      session.mounted &&
      !session.aborted &&
      session.graph.entries.some((row) => row.id === runner)
    ) {
      const { entries, batches } = session.graph;
      await context.modules.entries.sync({
        ...session.graph,
        entries: entries.filter((row) => row.id !== runner),
        batches: batches.filter((batch) => !batch.entries.includes(runner)),
      });
      await session.drain();
    }
  }
  function detach(session) {
    return enqueue(async () => {
      if (active !== session) return;
      const root = document.querySelector("#root");
      root.inert = true;
      try {
        showHome();
        try {
          await session.drain?.();
          await drainInspect(session);
          if (session.mounted) {
            for (const stage of teardownGraphs(session.graph, base))
              await context.modules.entries.sync(stage);
          }
        } finally {
          await context.modules.entries.sync(base);
        }
      } finally {
        active = undefined;
        restoreStorage?.();
        restoreStorage = undefined;
        link.href = home;
        window.__DSH_TRANSPORT__ = hooks;
        root.inert = false;
        if (!sidebar) sidebar = await install();
      }
    });
  }
  function showHome() {
    // Selecting the main panel also closes DSH's narrow-screen drawer.
    context?.get("layout")?.selectPanel("dsh-connect");
  }
  return {
    attach,
    restore,
    pause,
    detach,
    reconnect,
    matches,
    configure,
    showHome,
    idle: () => pending,
  };
}
