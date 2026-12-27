// The CLI and the plugin can update the same store. Use SQLite only for
// cross-process exclusion so a crash releases the lock and v1 JSON stays valid.
import { DatabaseSync } from "node:sqlite";
import { timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
export const readDevices = (file) => JSON.parse(readFileSync(file, "utf8"));
export function updateDevices(file, change) {
  const lock = new DatabaseSync(file + ".lock");
  try {
    lock.exec("PRAGMA busy_timeout=1500; BEGIN IMMEDIATE");
    const state = readDevices(file);
    const result = change(state);
    if (result === false) return false;
    writeFileSync(file + ".next", JSON.stringify(state, null, 2), {
      mode: 0o600,
    });
    renameSync(file + ".next", file);
    return result;
  } finally {
    lock.close();
  }
}
export function acceptDevice(state, id, message) {
  if (Object.hasOwn(state.allowed, id)) return true;
  if (
    !state.invite ||
    !Number.isSafeInteger(state.invite.until) ||
    state.invite.until <= Date.now() ||
    typeof message.invite !== "string" ||
    typeof state.invite.key !== "string" ||
    !/^[0-9a-f]{64}$/.test(message.invite) ||
    !/^[0-9a-f]{64}$/.test(state.invite.key) ||
    !timingSafeEqual(
      Buffer.from(state.invite.key, "hex"),
      Buffer.from(message.invite, "hex"),
    )
  )
    return false;
  state.allowed[id] = {
    name: String(message.name || "Browser").slice(0, 70),
    since: new Date().toISOString(),
  };
  delete state.invite;
  return true;
}
