import { updateDevices, readDevices } from "./devices.js";
import { authentication } from "./peers.js";
import { randomBytes } from "node:crypto";
import QR from "qrcode";
import {
  relayAddress,
  relayAccessAddress,
  webAddress,
  validate,
} from "./ui/config.js";
import { currentHost } from "./host-config.js";
import { copyAddress } from "./scripts/provision.js";

export function createInvite(cfg, db, seconds = 600, onlyIfIdle = false) {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400)
    throw Error("invalid invite lifetime");
  const invite = {
    id: randomBytes(12).toString("hex"),
    key: randomBytes(32).toString("hex"),
    until: Date.now() + 1000 * seconds,
  };
  const web = webAddress(cfg.url);
  const client = validate({
    host: cfg.publicKey,
    room: cfg.room,
    name: cfg.name,
    relay: process.env.DIRECT_ONLY === "1" ? null : relayAddress(cfg),
    direct: cfg.direct,
    lan: cfg.lan,
    invite: invite.key,
    canUpdate: 1,
  });
  const payload = Buffer.from(JSON.stringify(client)).toString("base64url");
  if (payload.length > 5000) throw Error("invalid invitation length");
  const link =
    web && (client.relay || client.direct)
      ? web + "/#" + payload
      : "dsh-connect:" + payload;
  // CLI and Desktop may issue concurrently. Opening a local share sheet
  // must not replace a code that another operation just created.
  const issued = updateDevices(db, (state) => {
    if (onlyIfIdle && pendingInvite(state)) return false;
    state.invite = invite;
    return true;
  });
  if (!issued) return;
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
  // Verify the isolated credential against the route's authenticated peer.
  return (
    authentication(ctx)?.authenticate({ headers: { cookie } })?.peer === peer
  );
}

// DSH already authenticated the owner. Only a direct, same-origin browser
// on the Web host may change its relay. A native browser login elsewhere,
// an encrypted tunnel or a Desktop profile is never a Web settings session.
function localBrowser(ctx, req) {
  const host = "127.0.0.1:" + ctx.webServer.port;
  const h = req.headers;
  return (
    h.host === host &&
    h.origin === "http://" + host &&
    ["127.0.0.1", "::ffff:127.0.0.1"].includes(req.socket?.remoteAddress) &&
    (!h["sec-fetch-site"] || h["sec-fetch-site"] === "same-origin") &&
    !Object.keys(h).some((key) =>
      /^(forwarded$|x-forwarded-|x-real-ip$|cf-connecting-ip$|x-dsh-connect-request$)/i.test(
        key,
      ),
    )
  );
}

async function setupInput(req, updating) {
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
      (k) =>
        !(updating && (k === "revision" || k === "expectedInvite")) &&
        ![
          "url",
          "name",
          "relay",
          "token",
          "confirmWeb",
          "confirmRelay",
          "lanAddress",
          "confirmLan",
        ].includes(k),
    )
  )
    throw Error("invalid");
  return value;
}

export function installAdmin(ctx, host, copy = copyAddress) {
  // An Electron protocol request may outlive its renderer. Permit an explicit
  // cancellation only from a local settings session for its operation.
  let pendingChange;
  let copying = false;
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
          if (!desktop && !localBrowser(ctx, req)) {
            res.writeHead(403).end();
            return;
          }
          const settingsOwner =
            desktop ||
            (ctx.get?.("profileContext")?.name === "web" &&
              !!req.headers.cookie);
          res.setHeader("content-type", "application/json");
          const reply = (data) => res.end(JSON.stringify(data));
          const device = req.headers["x-revoke-device"];
          const revoke = req.headers["x-revoke-invite"];
          const pairing = desktop && req.headers["x-connect-pair"] === "1";
          const fresh = pairing && req.headers["x-issue-invite"] === "new";
          const issue = fresh || req.headers["x-issue-invite"] === "1";
          const setup = req.headers["x-connect-setup"] === "1";
          const update = req.headers["x-connect-update"] === "1";
          const cancel = req.headers["x-connect-cancel"];
          const copyRevision = req.headers["x-connect-copy-relay"];
          let error;
          // A local owner can transfer access to another computer. Never
          // return this credential to a renderer, even on the owner route.
          if (copyRevision !== undefined) {
            if (
              !desktop ||
              !host.cfg ||
              !host.settings ||
              !copyRevision ||
              req.headers["x-connect-pair"] !== undefined ||
              req.headers["x-issue-invite"] !== undefined ||
              device !== undefined ||
              revoke !== undefined ||
              setup ||
              update ||
              cancel !== undefined ||
              process.env.DIRECT_ONLY === "1" ||
              process.env.HOST_RELAY ||
              !relayAddress(host.cfg)
            ) {
              res.writeHead(403).end();
              return;
            }
            const settings = host.settings();
            if (
              settings.managed ||
              settings.revision !== copyRevision ||
              !currentHost(ctx.get("profileContext"), host)
            )
              error = "staleSettings";
            else if (pendingChange || copying) error = "setupBusy";
            else {
              copying = true;
              try {
                if (!(await copy(relayAccessAddress(host.cfg))))
                  error = "copyRelayFailed";
              } catch {
                error = "copyRelayFailed";
              } finally {
                copying = false;
              }
            }
          }
          if (setup || update || cancel !== undefined) {
            if (
              !settingsOwner ||
              (!desktop && req.headers["x-connect-pair"] !== undefined) ||
              req.headers["x-issue-invite"] !== undefined ||
              device !== undefined ||
              revoke !== undefined ||
              Number(setup) + Number(update) + Number(cancel !== undefined) !==
                1 ||
              (cancel === undefined &&
                req.headers["content-type"] !== "application/json")
            ) {
              res.writeHead(403).end();
              return;
            }
            if (cancel !== undefined) {
              if (cancel && cancel === pendingChange?.id)
                pendingChange.controller.abort();
              return reply({});
            }
            if (pendingChange || copying) error = "setupBusy";
            else if (
              !host.configure ||
              (update && !host.cfg) ||
              (setup && host.setup !== "newHost")
            )
              error = "staleSettings";
            else {
              const controller = new AbortController();
              const abort = () => controller.abort();
              if (res.destroyed) return;
              res.once("close", abort);
              pendingChange = {
                id: req.headers["x-connect-operation"],
                controller,
              };
              try {
                const input = await setupInput(req, update);
                if (
                  !pairing &&
                  ["lanAddress", "confirmLan", "expectedInvite"].some((k) =>
                    Object.hasOwn(input, k),
                  )
                )
                  error = "invalidSetup";
                else error = await host.configure(input, controller.signal);
              } catch {
                error = "invalidSetup";
              } finally {
                pendingChange = undefined;
                res.off("close", abort);
              }
              if (res.destroyed) return;
            }
          }
          if (host.setup)
            return reply({
              error,
              ...(pairing && host.pairing ? { local: host.pairing() } : {}),
              setup:
                !settingsOwner && host.setup === "newHost"
                  ? "setupCLI"
                  : host.setup,
            });
          const { db } = host;
          if (device)
            updateDevices(db, (state) => {
              delete state.allowed[device];
            });
          if (revoke) revokeInvite(db, revoke);
          const cfg = host.cfg;
          const relay =
            process.env.DIRECT_ONLY === "1" ? null : relayAddress(cfg);
          const lan = host.lan?.();
          const route = !!(relay || cfg.direct || lan);
          let invite;
          if (issue && !route) error = "noRoute";
          if (issue && route) {
            const info = createInvite({ ...cfg, lan }, db, 600, fresh);
            if (info)
              invite = {
                ...info,
                png:
                  !relay && !cfg.direct
                    ? undefined
                    : await QR.toDataURL(info.link, {
                        scale: 6,
                        margin: 4,
                      }).catch(() => undefined),
              };
          }
          const { online } = host;
          const data = readDevices(db);
          const pending = pendingInvite(data);
          return reply({
            error,
            relayCopied:
              copyRevision !== undefined && !error ? true : undefined,
            connection: settingsOwner ? host.settings?.() : undefined,
            ...(pairing && host.pairing ? { local: host.pairing() } : {}),
            devices: data.allowed,
            online: online(),
            pending,
            invite: pending?.id === invite?.id ? invite : undefined,
            host: {
              name: cfg.name,
              publicKey: cfg.publicKey,
              url: webAddress(cfg.url),
              relay,
              ...(cfg.direct ? { direct: cfg.direct } : {}),
            },
          });
        },
      }),
    "connect: local device administration",
  );
}
