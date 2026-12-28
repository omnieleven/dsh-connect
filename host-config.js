import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { isAbsolute, join } from "node:path";
import { keypair, hex } from "./channel.js";
import { endpoint, validate } from "./ui/config.js";
import { readDevices } from "./devices.js";

const validToken = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function hostName(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 100 ||
    /\p{Cc}/u.test(value)
  )
    throw Error("invalidName");
  return value.trim();
}

// CLI and Desktop create exactly the same identity. Only the CLI can choose
// to mint a new registration credential when deploying a relay of its own.
export function newHost({ name, url, relay, token }) {
  name = hostName(name);
  if (!validToken(token)) throw Error("invalidToken");
  url = endpoint(url, "web");
  if (relay !== undefined && relay !== "") relay = endpoint(relay);
  const pair = keypair();
  return {
    name,
    url,
    ...(relay ? { relay } : {}),
    room: randomBytes(16).toString("hex"),
    token,
    publicKey: hex(pair.publicKey),
    secretKey: hex(pair.secretKey),
    rtc: true,
  };
}

export function writeNewHost(dir, cfg) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Exclusive creation also serializes concurrent CLI and Desktop setup.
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

// Only an explicit CONNECT_DIR or Desktop's own private subdirectory is
// eligible. Never fall back to a different profile or package-local identity.
export function bundleHost(profile, env = process.env) {
  const desktop = profile?.name === "desktop" && isAbsolute(profile.dir || "");
  const dir = env.CONNECT_DIR ?? (desktop && join(profile.dir, ".dsh-connect"));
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
        !desktop ||
        env.HOST_RELAY ||
        env.DIRECT_PORT ||
        env.DIRECT_ONLY === "1"
      )
        return { setup: "setupCLI" };
      return { setup: "newHost", dir, db };
    }
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    endpoint(cfg.url, "web");
    validate(
      {
        name: cfg.name,
        host: cfg.publicKey,
        room: cfg.room,
        relay: cfg.relay || cfg.url,
        direct: cfg.direct,
      },
      "shortcut",
    );
    const { allowed } = readDevices(db);
    if (
      !validToken(cfg.token) ||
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
