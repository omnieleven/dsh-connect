// Private host onboarding. The plaintext is never a process argument,
// deployment log entry, browser response or device invitation.
import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { newHost, writeNewHost } from "../host-config.js";
import { parseRelayCode, relayAccessAddress } from "../ui/config.js";

export async function copyAddress(value) {
  // Never resolve an executable via a project-controlled PATH. Pass ASCII
  // text over stdin and keep clipboard helpers' output out of all logs.
  const windows = process.env.SystemRoot;
  const env = {};
  for (const key of [
    "SystemRoot",
    "HOME",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "TMPDIR",
    "DISPLAY",
    "XAUTHORITY",
    "WAYLAND_DISPLAY",
    "XDG_RUNTIME_DIR",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const programs =
    process.platform === "darwin"
      ? [["/usr/bin/pbcopy"]]
      : process.platform === "win32"
        ? windows && isAbsolute(windows)
          ? [[join(windows, "System32", "clip.exe")]]
          : []
        : [
            ...(process.env.WAYLAND_DISPLAY ? [["/usr/bin/wl-copy"]] : []),
            ...(process.env.DISPLAY
              ? [
                  ["/usr/bin/xclip", "-selection", "clipboard"],
                  ["/usr/bin/xsel", "--clipboard", "--input"],
                ]
              : []),
          ];
  for (const [command, ...args] of programs) {
    if (!existsSync(command)) continue;
    const written = await new Promise((resolve) => {
      const child = spawn(command, args, {
        env,
        stdio: ["pipe", "ignore", "ignore"],
        windowsHide: true,
        timeout: 4000,
      });
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
      child.stdin.on("error", () => resolve(false));
      child.stdin.end(value);
    });
    if (written) return true;
  }
  return false;
}

function ownedDirectory(path) {
  const stat = lstatSync(path);
  return (
    stat.isDirectory() &&
    (process.getuid === undefined ||
      (stat.uid === process.getuid() && !(stat.mode & 0o022)))
  );
}

// Opt in only for the local user's installed Desktop bundle. Never search
// other users, bootstrap a DSH profile, or take over a configured host.
export function desktopDestination() {
  try {
    const home = process.env.DSH_HOME || join(homedir(), ".dsh");
    if (
      !isAbsolute(home) ||
      process.env.HOST_RELAY ||
      process.env.DIRECT_PORT ||
      process.env.DIRECT_ONLY === "1"
    )
      return;
    const profiles = join(home, "profiles");
    const profile = join(profiles, "desktop");
    if (![home, profiles, profile].every(ownedDirectory)) return;
    for (const path of [home, profile]) {
      const env = join(path, ".env");
      if (
        existsSync(env) &&
        /\b(?:CONNECT_DIR|HOST_RELAY|DIRECT_PORT|DIRECT_ONLY)\s*=/.test(
          readFileSync(env, "utf8"),
        )
      )
        return;
    }
    const manifest = JSON.parse(
      readFileSync(join(profile, "package.json"), "utf8"),
    );
    const installed = manifest.dsh?.profile?.bundles?.some((pkg) => {
      if (
        typeof pkg !== "string" ||
        !/^@[a-z0-9][a-z0-9._-]*\/dsh-connect$/.test(pkg) ||
        !Object.hasOwn(manifest.dependencies || {}, pkg)
      )
        return false;
      const path = join(profile, "node_modules", pkg);
      const meta = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
      return (
        meta.name === pkg &&
        meta.main === "./plugin/entry.js" &&
        meta.dsh?.bundle?.patch === "./cordis.patch.yml" &&
        existsSync(join(path, "plugin/entry.js")) &&
        existsSync(join(path, "cordis.patch.yml"))
      );
    });
    if (!installed) return;
    const dir = join(profile, ".dsh-connect");
    const existing = lstatSync(dir, { throwIfNoEntry: false });
    if (
      existing &&
      (!ownedDirectory(dir) || existing.mode & 0o077 || readdirSync(dir).length)
    )
      return;
    return dir;
  } catch {
    return;
  }
}

export function connectDesktop(cfg, name) {
  const dir = desktopDestination();
  if (!dir) return false;
  const settings = parseRelayCode(relayAccessAddress(cfg));
  // Share just relay access. A second host needs its own room, key pair and
  // empty device store even if the deployment directory also runs a host.
  const local = newHost({ ...settings, name });
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
  if (
    !ownedDirectory(dir) ||
    lstatSync(dir).mode & 0o077 ||
    readdirSync(dir).length
  )
    return false;
  writeNewHost(dir, local);
  return true;
}
