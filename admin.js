import { updateDevices, readDevices } from "./devices.js";
import { randomBytes } from "node:crypto";
import QR from "qrcode";

export function createInvite(cfg, db, seconds = 600) {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400)
    throw Error("invalid invite lifetime");
  const invite = {
    id: randomBytes(12).toString("hex"),
    key: randomBytes(32).toString("hex"),
    until: Date.now() + 1000 * seconds,
  };
  updateDevices(db, (state) => {
    state.invite = invite;
  });
  const client = {
    host: cfg.publicKey,
    room: cfg.room,
    name: cfg.name,
    relay: cfg.relay || cfg.url,
    direct: cfg.direct,
    invite: invite.key,
  };
  const link =
    new URL(cfg.url).origin +
    "/#" +
    Buffer.from(JSON.stringify(client)).toString("base64url");
  return { id: invite.id, link, until: invite.until };
}
// Only the issuing response contains a pairing capability. A later
// refresh can show or revoke the current invitation by an unrelated ID.
export function pendingInvite(state, now = Date.now()) {
  const invitation = state.invite;
  if (!invitation || !(invitation.until > now)) return;
  return {
    id: invitation.id ?? String(invitation.until),
    until: invitation.until,
  };
}
export function revokeInvite(db, id) {
  return updateDevices(db, (state) => {
    if (!id || pendingInvite(state)?.id !== id) return false;
    delete state.invite;
    return true;
  });
}
export function installAdmin(ctx, cfg, db, online) {
  // Local owner panel. Tunnel requests cannot set this custom header.
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: "exact",
        path: "/__connect",
        auth: "required",
        async handler(req, res, peer) {
          if (
            peer?.principal?.kind !== "owner" ||
            req.headers["x-connect-local"] !== "1" ||
            req.method !== "POST" ||
            req.headers.origin !== "http://127.0.0.1:" + ctx.webServer.port
          ) {
            res.writeHead(403).end();
            return;
          }
          res.setHeader("cache-control", "no-store");
          res.setHeader("content-type", "application/json");
          const device = req.headers["x-revoke-device"];
          if (device)
            updateDevices(db, (state) => {
              delete state.allowed[device];
            });
          const revoke = req.headers["x-revoke-invite"];
          if (revoke) revokeInvite(db, revoke);
          let invite;
          if (req.headers["x-issue-invite"] === "1") {
            const info = createInvite(cfg, db);
            invite = {
              ...info,
              png: await QR.toDataURL(info.link, { width: 340 }),
            };
          }
          const data = readDevices(db);
          const pending = pendingInvite(data);
          res.end(
            JSON.stringify({
              devices: data.allowed,
              online: online(),
              pending,
              invite: pending?.id === invite?.id ? invite : undefined,
              host: {
                name: cfg.name,
                publicKey: cfg.publicKey,
                url: cfg.url,
                relay: cfg.relay || cfg.url,
              },
            }),
          );
        },
      }),
    "connect: local device administration",
  );
}
