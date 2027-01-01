import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { keypair, hex } from "./channel.js";
import {
  connectionPlan,
  endpoint,
  relayAddress,
  webAddress,
  validate,
} from "./ui/config.js";
import { readDevices } from "./devices.js";

const validToken = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function hostName(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 100 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(value)
  )
    throw Error("invalidName");
  return value.trim();
}

// CLI and local settings use the same identity format. Only the CLI can choose
// to mint a new registration credential when deploying a relay of its own.
export function localHost(name, direct) {
  const pair = keypair();
  return {
    name: hostName(name),
    url: "",
    relay: null,
    ...(direct ? { direct: endpoint(direct, "direct") } : {}),
    room: randomBytes(16).toString("hex"),
    publicKey: hex(pair.publicKey),
    secretKey: hex(pair.secretKey),
    rtc: true,
  };
}
export function newHost({ name, url, relay, token }) {
  if (!validToken(token)) throw Error("invalidToken");
  ({ url, relay } = connectionPlan(null, { url, relay }));
  return { ...localHost(name), url, relay, token };
}

// Construct a replacement from the trusted host. Never merge an untrusted
// request into the identity, authorization database, or transport options.
export function connectionChange(current, input) {
  const name = hostName(input.name);
  const { token = "" } = input;
  if (typeof token !== "string" || (token && !validToken(token)))
    throw Error("invalidToken");
  const plan = connectionPlan(current, input);
  const { url, relay, target, relayChanged, webChanged } = plan;
  if (!relay && token) throw Error("invalidToken");
  if (relay && !token && (!current || relayChanged))
    throw Error(current ? "newKeyRequired" : "invalidToken");
  if (
    (!current || webChanged || relayChanged || token) &&
    (input.confirmWeb !== url || input.confirmRelay !== target)
  )
    throw Error("confirmTarget");
  if (!current) return { cfg: newHost({ name, url, relay, token }), plan };
  const cfg = { ...current, name, url, relay };
  if (!relay) delete cfg.token;
  else if (token) cfg.token = token;
  return { cfg, plan };
}

// Leave devices.json and the relay deployment's server.json alone. Write a
// private sibling first, so a full disk fails before any live handoff.
export function stageHost(db, cfg) {
  const file = join(dirname(db), "host.json");
  const tmp = file + "." + randomBytes(12).toString("hex") + ".tmp";
  const fd = fs.openSync(tmp, "wx", 0o600);
  const discard = () => fs.rmSync(tmp, { force: true });
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(cfg, null, 2));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    discard();
    throw error;
  }
  return { commit: () => fs.renameSync(tmp, file), discard };
}

// Recheck after every asynchronous verification. Refuse to overwrite an
// externally edited profile or replace a link used to share a host file.
export function currentHost(profile, host) {
  const current = bundleHost(
    profile,
    host.standaloneDir ? { CONNECT_DIR: host.standaloneDir } : process.env,
  );
  if (
    host.db !== current.db ||
    !current.cfg ||
    !isDeepStrictEqual(current.cfg, host.cfg)
  )
    return false;
  const file = join(dirname(host.db), "host.json");
  const stat = fs.lstatSync(file);
  return stat.isFile() && stat.nlink === 1;
}

export function writeNewHost(dir, cfg) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Exclusive creation also serializes concurrent CLI and local setup.
  // A partial directory requires recovery, never automatic regeneration.
  const created = [];
  function write(name, data) {
    const file = join(dir, name);
    const fd = fs.openSync(file, "wx", 0o600);
    created.push(file);
    try {
      fs.writeFileSync(fd, JSON.stringify(data, null, 2));
    } finally {
      fs.closeSync(fd);
    }
  }
  try {
    write("host.json", cfg);
    if (cfg.token)
      write("server.json", {
        hash: createHash("sha256").update(cfg.token).digest("hex"),
        worker: "dsh-connect-" + randomBytes(6).toString("hex"),
      });
    write("devices.json", { allowed: {} });
  } catch (error) {
    for (const file of created.reverse()) fs.rmSync(file, { force: true });
    throw error;
  }
}

// Never infer another profile's identity. Only a standard Web profile can
// use its own directory by default. Explicit CONNECT_DIR always wins.
export function bundleHost(profile, env = process.env) {
  const desktop = profile?.name === "desktop" && isAbsolute(profile.dir || "");
  const web =
    profile?.name === "web" &&
    isAbsolute(profile.dir || "") &&
    basename(profile.dir) === "web";
  const dir =
    env.CONNECT_DIR ?? ((desktop || web) && join(profile.dir, ".dsh-connect"));
  if (!dir || !isAbsolute(dir))
    return { setup: env.CONNECT_DIR === undefined ? "setupCLI" : "setupPath" };
  try {
    const db = join(dir, "devices.json");
    const file = join(dir, "host.json");
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!env.CONNECT_DIR && stat?.isSymbolicLink())
      return { setup: "setupRepair" };
    if (!stat || (stat.isDirectory() && fs.readdirSync(dir).length === 0)) {
      // Do not send a newly entered credential to a different destination.
      if (
        (!desktop && profile?.name !== "web") ||
        env.HOST_RELAY ||
        env.DIRECT_PORT ||
        env.DIRECT_ONLY === "1"
      )
        return { setup: "setupCLI" };
      return { setup: "newHost", dir, db };
    }
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    webAddress(cfg.url);
    validate(
      {
        name: cfg.name,
        host: cfg.publicKey,
        room: cfg.room,
        relay: relayAddress(cfg),
        direct: cfg.direct,
        lan: cfg.lan,
      },
      "identity",
    );
    const { allowed } = readDevices(db);
    if (
      (cfg.relay === null ? cfg.token !== undefined : !validToken(cfg.token)) ||
      !validToken(cfg.secretKey) ||
      !allowed ||
      typeof allowed !== "object" ||
      Array.isArray(allowed)
    )
      throw Error("invalid host");
    return { cfg, db };
  } catch {
    return { setup: "setupRepair" };
  }
}
