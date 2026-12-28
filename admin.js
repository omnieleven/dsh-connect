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
// Desktop checks dsh-app://app in its main process, strips Origin, then
// forwards to loopback with a private cookie. An originless request alone
// (or an ordinary Web login plus a made-up cookie) is never sufficient.
function desktopOwner(ctx, req, peer) {
  const { cookie, host, origin } = req.headers;
  if (
    origin !== undefined ||
    host !== "127.0.0.1:" + ctx.webServer.port ||
    req.socket?.remoteAddress !== "127.0.0.1" ||
    ctx.get?.("profileContext")?.name !== "desktop" ||
    typeof cookie !== "string" ||
    !/^dsh-desktop-session=[A-Za-z0-9_-]{43}$/.test(cookie)
  )
    return false;
  // DSH 0.4 renamed this Cordis sub-service. Verify the isolated credential
  // against the same provider and peer as the authenticated route.
  const auth =
    ctx.get("connection:authentication") ??
    ctx.get("connection.authentication");
  return auth?.authenticate({ headers: { cookie } })?.peer === peer;
}

async function setupInput(req) {
  if (Number(req.headers["content-length"]) > 8192) throw Error("invalid");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw Error("invalid");
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.keys(value).some(
      (k) => !["url", "name", "relay", "token"].includes(k),
    )
  )
    throw Error("invalid");
  return value;
}

export function installAdmin(ctx, host) {
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: "exact",
        path: "/__connect",
        auth: "required",
        async handler(req, res, peer) {
          res.setHeader("cache-control", "no-store");
          if (
            peer?.principal?.kind !== "owner" ||
            req.headers["x-connect-local"] !== "1" ||
            req.method !== "POST"
          ) {
            res.writeHead(403).end();
            return;
          }
          const desktop = desktopOwner(ctx, req, peer);
          if (
            !desktop &&
            req.headers.origin !== "http://127.0.0.1:" + ctx.webServer.port
          ) {
            res.writeHead(403).end();
            return;
          }
          res.setHeader("content-type", "application/json");
          const reply = (data) => res.end(JSON.stringify(data));
          const device = req.headers["x-revoke-device"];
          const revoke = req.headers["x-revoke-invite"];
          const issue = req.headers["x-issue-invite"] === "1";
          if (req.headers["x-connect-setup"] === "1") {
            if (
              !desktop ||
              req.headers["content-type"] !== "application/json" ||
              issue ||
              device ||
              revoke
            ) {
              res.writeHead(403).end();
              return;
            }
            if (host.setup === "newHost") {
              let input;
              try {
                input = await setupInput(req);
              } catch {
                return reply({ setup: "newHost", error: "invalidSetup" });
              }
              const pending = new AbortController();
              const cancel = () => pending.abort();
              if (res.destroyed) return;
              res.once("close", cancel);
              try {
                const error = await host.create(input, pending.signal);
                if (error && !res.destroyed)
                  return reply({ setup: host.setup, error });
              } finally {
                res.off("close", cancel);
              }
              if (res.destroyed) return;
            }
          }
          if (host.setup)
            return reply({
              setup:
                !desktop && host.setup === "newHost" ? "setupCLI" : host.setup,
            });
          const { cfg, db, online } = host;
          if (device)
            updateDevices(db, (state) => {
              delete state.allowed[device];
            });
          if (revoke) revokeInvite(db, revoke);
          let invite;
          if (issue) {
            const info = createInvite(cfg, db);
            invite = {
              ...info,
              png: await QR.toDataURL(info.link, { width: 340 }),
            };
          }
          const data = readDevices(db);
          const pending = pendingInvite(data);
          return reply({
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
          });
        },
      }),
    "connect: local device administration",
  );
}
