import { desktopRelease, workspaceModules } from "../web/releases.js";

// Only the installed Desktop's own DSH code runs in the remote work area.
// Do not use a peer's bundle URL, dependency declarations, bootstrap batch,
// injected globals, registration code or HTML. In particular there is no
// desktop picker, browser guest, plugin manager, HMR or dynamic runner here.
const prefix = "@deepseek-ai/dsh-";
const allowed = new Set(
  `
api-gateway api-job-controller api-remote-access api-remotes api-session-controller
api-terminal-controller api-workspace-controller api-workspace-files client-commands
client-connection client-file-upload client-input-trigger client-locale client-modules
client-resources client-shortcuts client-ui-action-cards client-ui-agent-preset
client-ui-agent-team client-ui-approval client-ui-attachment client-ui-brand-official
client-ui-chat client-ui-code-viewer client-ui-commands client-ui-context-menu
client-ui-conversation client-ui-deliverables client-ui-device-info client-ui-directory-picker-browse
client-ui-dockkit client-ui-file-drag client-ui-goal client-ui-input-trigger
client-ui-jobs client-ui-layout client-ui-model-selection client-ui-permission-presets
client-ui-plan client-ui-primitives client-ui-react client-ui-reference client-ui-renderer
client-ui-responsive client-ui-secret-mask client-ui-session client-ui-session-panel
client-ui-session-status client-ui-settings client-ui-settings-general client-ui-shortcuts
client-ui-sidebar client-ui-sidebar-documentpreview client-ui-sidebar-files
client-ui-sidebar-right client-ui-sidebar-terminal client-ui-skill client-ui-slots
client-ui-subagent client-ui-theme client-ui-tool client-ui-trajectory
client-ui-user-questions client-ui-workspace device-hub host-directory-picker-auto message-quotes typert-registry
`
    .trim()
    .split(/\s+/)
    .map((id) => prefix + id),
);

export function localEntries(local) {
  if (
    !desktopRelease(local?.release) ||
    !Array.isArray(local.entries) ||
    local.entries.length > 1024 ||
    new Set(local.entries.map((row) => row?.id)).size !== local.entries.length
  )
    throw Error("version");
  return local.entries
    .filter((row) => allowed.has(row?.id))
    .map(({ id, rev, url, inject, external, immediately, isolation }) => {
      if (
        isolation?.script ||
        typeof rev !== "string" ||
        !/^[a-f0-9]{12}$/.test(rev) ||
        url !== "plugins/??" + id + "/client.js&rev=" + rev
      )
        throw Error("version");
      return { id, rev, url, inject, external, immediately };
    });
}

// SyncedConfig needs a nonempty schema for these entries. Use fixed
// defaults for limits and recovery. Never inherit Desktop account, paths,
// preferences, URL handlers or a peer's arbitrary configuration object.
const defaults = {
  "client-connection": {
    recovery: {
      backoffBaseMs: 500,
      backoffFactor: 2,
      backoffMaxMs: 10000,
      generationReadyWarnMs: 3000,
      generationReadyTimeoutMs: 15000,
      followBrowserNetwork: true,
    },
  },
  "client-ui-context-menu": { resolutionTimeoutMs: 1000 },
  "client-shortcuts": { stopSequenceMs: 500 },
  "client-ui-sidebar-documentpreview": {
    office: {
      maxCachedEntries: 8,
      maxCachedBytes: 67108864,
      maxPending: 8,
      maxReaders: 32,
    },
    excel: { maxBytes: 16777216, maxCells: 250000, timeoutMs: 15000 },
    newFilePreview: false,
  },
  "client-ui-settings": { enabled: true },
  "client-ui-workspace": {
    recentViewLimit: 10,
    searchRetryMs: 2000,
    searchRetryMaxMs: 30000,
  },
  "client-ui-conversation": { busyEnter: "queue", maxConcurrentFileUploads: 2 },
  "client-ui-theme": {
    preference: "system",
    fontSize: 14,
    codeFontSize: 11,
    terminalFontSize: 13,
    textFontFamily: "",
    codeFontFamily: "",
    terminalFontFamily: "",
  },
  "client-ui-chat": {
    collapseTiming: "completion",
    foldedReplies: "all",
    performanceUsage: "detailed",
    linkOpening: "sidebar",
  },
};

function presentation(id, values) {
  const key = id.slice(prefix.length);
  if (!Object.hasOwn(defaults, key)) return;
  const config = { ...defaults[key] };
  if (key === "client-ui-theme") {
    if (["light", "dark", "system"].includes(values?.preference))
      config.preference = values.preference;
    for (const k of ["fontSize", "codeFontSize", "terminalFontSize"])
      if (Number.isInteger(values?.[k]) && values[k] >= 10 && values[k] <= 32)
        config[k] = values[k];
  }
  if (key === "client-ui-settings" && values?.enabled === false)
    config.enabled = false;
  if (
    key === "client-ui-conversation" &&
    ["steer", "queue"].includes(values?.busyEnter)
  )
    config.busyEnter = values.busyEnter;
  return config;
}

export const guestId = "dsh-connect-guest";
export function guestGraph({ rows, release }, remote) {
  if (
    !desktopRelease(release) ||
    !desktopRelease(remote?.release) ||
    !Array.isArray(remote.entries) ||
    remote.entries.length > 1024 ||
    remote.entries.some((row) => typeof row?.id !== "string")
  )
    throw Error("version");
  const peers = new Map(remote.entries.map((row) => [row.id, row]));
  if (!peers.has("dsh-connect") || peers.size !== remote.entries.length)
    throw Error("version");
  const entries = rows
    .filter(({ id }) => peers.has(id) && !peers.get(id).isolation?.script)
    .map((row) => {
      const config = presentation(row.id, peers.get(row.id).config);
      return config === undefined ? row : { ...row, config };
    });
  for (const id of workspaceModules)
    if (!entries.some((row) => row.id === id)) throw Error("version");
  entries.push({
    id: guestId,
    rev: "1",
    url: "./remote-client.js",
    inject: [
      "client-connection",
      "client-ui-renderer",
      "client-ui-react",
      "client-ui-workspace",
    ].map((id) => prefix + id),
  });
  return {
    rev: "desktop",
    // The guest executes the installed client's code, even on a mixed pair.
    release: { version: release.version, commit: release.commit },
    entries,
    batches: [
      {
        phase: "bootstrap",
        rev: "desktop",
        url: "./desktop.js",
        entries: entries.map((row) => row.id),
      },
    ],
  };
}

// The parent forwards only DSH RPC and the one multiplexed socket. Neither a
// URI nor a port supplied by the guest can name a local service or a new peer.
export function permitted(message) {
  if (!message || typeof message.path !== "string") return false;
  if (message.socket === true)
    return message.path === "/api/remote.mux" && message.body === undefined;
  return (
    message.method === "POST" &&
    /^\/api\/[a-zA-Z0-9_$-]+(?:\/[a-zA-Z0-9_$-]+)*$/.test(message.path) &&
    message.path.length <= 1024 &&
    message.body instanceof ArrayBuffer &&
    message.body.byteLength <= 32 * 1024 * 1024
  );
}

// The loader only asks for siblings of a reviewed *local* entry: e.g. a
// syntax grammar or the terminal. Never resolve a URL supplied by a peer.
export function localChunk(rows, path) {
  if (typeof path !== "string" || path.length > 300) return;
  const hit =
    /^plugins\/(@deepseek-ai\/dsh-[a-z0-9-]+)\/(client\.[A-Za-z0-9_-]+\.js)\?rev=([a-f0-9]{12})$/.exec(
      path,
    );
  if (
    !hit ||
    !allowed.has(hit[1]) ||
    !rows.some((row) => row.id === hit[1] && row.rev === hit[3])
  )
    return;
  return "/" + path;
}
