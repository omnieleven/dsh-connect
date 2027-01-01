// One DSH client plugin. All visible controls are occupants of the host's
// Slots and use the React + UI primitives provided by that DSH generation.
import { useEffect, useState, useSyncExternalStore, useRef } from "react";
import {
  Button,
  Modal,
  IconChevronDownOutlineRegular,
  IconPlusOutlineRegular,
  IconCopyOutlineRegular,
  IconCheckOutlineRegular,
  IconRefreshOutlineRegular,
  IconLinkOutlineRegular,
} from "@deepseek-ai/dsh-client-ui-primitives/client";
import {
  createModel,
  nativeLogin,
  previewModes,
  readingSizes,
} from "./model.js";
import { desktopClient, desktopVersion } from "../desktop/client.js";
import { messages } from "./messages.js";
import { connectionPlan, parseRelayCode, relayPrefix } from "./config.js";
import { HostEntry, Device } from "./trigger.jsx";
export const inject = ["slots", "locale"];
const useConnect = (api) =>
  useSyncExternalStore(api.subscribe, api.getSnapshot);
const fp = (key) => key?.slice(0, 16);
const server = (url) => new URL(url).host;
function ScanIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="6.5" height="6.5" rx="1" />
      <rect x="14.5" y="3" width="6.5" height="6.5" rx="1" />
      <rect x="3" y="14.5" width="6.5" height="6.5" rx="1" />
      <path d="M14 13v4h3v4m0-8h4v4m-1 4h2m-9 0h1" />
    </svg>
  );
}
function Language({ language, t }) {
  const choice = useSyncExternalStore(language.subscribe, language.getSnapshot)
    .value.preference;
  return (
    <label className="dsc-language">
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </svg>
      <span aria-hidden="true">
        {choice === "zh" ? "中文" : choice === "en" ? "English" : t("language")}
      </span>
      <IconChevronDownOutlineRegular size={12} />
      <select
        aria-label={t("language")}
        value={choice ?? ""}
        onChange={(e) => language.choose(e.target.value)}
      >
        <option value="">{t("automatic")}</option>
        <option value="zh" lang="zh-CN">
          中文
        </option>
        <option value="en" lang="en">
          English
        </option>
      </select>
    </label>
  );
}
function LocalIcon({ available }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {available ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="m8 12 2.7 2.7L16 9.4" />
        </>
      ) : (
        <path d="M7 18h-1a4.5 4.5 0 0 1-.5-9A7 7 0 0 1 19 10.5a3.8 3.8 0 0 1-1 7.5H7z" />
      )}
    </svg>
  );
}
function LocalBadge({ sessionId, t, api }) {
  const { preview } = useConnect(api);
  if (!preview) return null;
  const available = preview.localIds.includes(sessionId);
  const label = t(available ? "savedHere" : "requiresHost");
  return (
    <span
      className="dsc-local-badge"
      data-available={available}
      aria-label={label}
      title={label}
      role="img"
    >
      <LocalIcon available={available} />
    </span>
  );
}
// A native conversation frame, preserving the scrollport and composer
// children even when no retained body is available for this session.
function Availability({ children, hero, api, t }) {
  const { preview, previewMode } = useConnect(api);
  const onlyTitles = previewMode === "recent";
  return (
    <>
      {children}
      {!hero &&
        preview &&
        !preview.warm &&
        !preview.blank &&
        !preview.available && (
          <div className="dsc-missing" role="status" data-connect-empty="">
            <LocalIcon available={false} />
            <strong>{t(onlyTitles ? "titlesOnly" : "missingBody")}</strong>
            <span>{t("waitingBody")}</span>
            {onlyTitles && <small>{t("enableBodies")}</small>}
          </div>
        )}
    </>
  );
}
function ReadStatus({ api, t }) {
  const { preview, phase, message } = useConnect(api);
  if (!preview) return null;
  const paused = phase === "recovering" && message === "paused";
  const label = preview.blank
    ? "blankWait"
    : !preview.available
      ? paused
        ? "noLink"
        : "loadingBody"
      : paused
        ? "offlineText"
        : "syncText";
  return (
    <div
      className="dsc-read-status"
      data-connect-recover=""
      data-connect-local=""
      role="status"
    >
      <span>
        {paused ? (
          <LocalIcon available={preview.available} />
        ) : (
          <i className="dsc-pulse" />
        )}
        {t(label)}
      </span>
      <div>
        {paused && (
          <button type="button" onClick={api.reconnect}>
            {t("previewRetry")}
          </button>
        )}
        <button type="button" onClick={api.open}>
          {t("hosts")}
        </button>
      </div>
    </div>
  );
}
// Use the native Session composer chain. DSH keeps the real input mounted
// in its normal seat while the temporary occupant is visible.
function localSlots(ctx, api) {
  ctx.slots.inject("conversation.composer", () => {
    let remove;
    function update() {
      const { preview } = api.getSnapshot();
      if (preview && !preview.warm) {
        remove ??= ctx.slots.register(
          {
            name: "conversation.composer",
            priority: 100,
            locale: "dsh-connect",
            select: () => true,
            inject: () => ({ api }),
          },
          ReadStatus,
        );
      } else if (remove) {
        remove();
        remove = undefined;
      }
    }
    const off = api.subscribe(update);
    update();
    return () => {
      off();
      remove?.();
    };
  });
}
function Home({ api, card, language, t }) {
  const state = useConnect(api);
  const { phase, hosts, current, blocked, message, retry } = state;
  const busy = phase === "dialing" || phase === "loading";
  const has = hosts.length > 0;
  const picking = !busy && !retry;
  const action = t(has ? "chooseHost" : "addHost");
  return (
    <section
      className="dsc-entry"
      data-phase={phase}
      aria-label={t("connection")}
    >
      <div className="dsc-home-row">
        {!picking && (
          <button
            type="button"
            id="dsc-start"
            aria-haspopup="dialog"
            onClick={api.open}
            disabled={blocked || busy}
          >
            <Device size={16} />
            <span>{busy ? current.name : action}</span>
            {!busy && <IconChevronDownOutlineRegular size={12} />}
          </button>
        )}
        <Language language={language} t={t} />
      </div>
      <button
        type="button"
        id={picking ? "dsc-start" : undefined}
        aria-label={picking ? action : undefined}
        aria-haspopup={picking ? "dialog" : undefined}
        className={card + " dsc-empty"}
        disabled={blocked}
        onClick={
          busy ? api.stop : retry ? () => api.choose(retry.host) : api.open
        }
      >
        <span role="status">{t(message || "startChat")}</span>
        <span className="dsc-home-action">
          {busy ? (
            <>
              <i className="dsc-pulse" />
              {t("cancelConnection")}
            </>
          ) : retry ? (
            <>
              <IconRefreshOutlineRegular size={16} />
              {t("retry", { name: retry.name })}
            </>
          ) : (
            <>
              {has ? (
                <Device size={16} />
              ) : (
                <IconLinkOutlineRegular size={16} />
              )}
              {action}
            </>
          )}
        </span>
      </button>
    </section>
  );
}
function HostList({ api, wide, t }) {
  const { hosts, phase } = useConnect(api);
  if (!wide || !hosts.length) return null;
  return (
    <div className="dsc-side-list">
      <div className="dsc-row">{t("pairedHosts")}</div>
      {hosts.map((item) => (
        <button
          key={item.host}
          className="dsc-trigger dsc-wide"
          disabled={phase !== "idle"}
          onClick={() => api.choose(item.host)}
        >
          <Device size={16} />
          <span className="dsc-name">{item.name}</span>
        </button>
      ))}
    </div>
  );
}
// Never silently loosen a previously saved direct-only or relay-only
// policy. New profiles do not have a transport control.
function SavedPolicy({ state, api, t }) {
  if (state.mode === "auto") return null;
  return (
    <div className="dsc-row">
      <small>{t("mode." + state.mode)}</small>
      <Button
        size="sm"
        disabled={state.blocked}
        onClick={() => api.mode("auto")}
      >
        {t("resetRoute")}
      </Button>
    </div>
  );
}
function ScanInvite({ api, inspect, t, disabled }) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const task = useRef();
  const camera = useRef();
  const file = useRef();
  useEffect(() => () => task.current?.abort(), []);
  function stop() {
    task.current?.abort();
    task.current = null;
    setReading(false);
  }
  async function scan(image) {
    stop();
    const run = (task.current = new AbortController());
    setError("");
    setReading(!image);
    try {
      const code = await (image
        ? api.scanImage(image)
        : api.scanCamera(camera.current, run.signal));
      if (!run.signal.aborted) {
        stop();
        inspect(code);
      }
    } catch {
      if (!run.signal.aborted) {
        stop();
        setError(image ? "imageFailed" : "cameraFailed");
      }
    }
  }
  return (
    <div className="dsc-scanner">
      <video
        playsInline
        muted
        ref={camera}
        hidden={!reading}
        aria-label={t("scan")}
      />
      <div className="dsc-row">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => (reading ? stop() : scan())}
          icon={!reading ? <ScanIcon /> : undefined}
        >
          {t(reading ? "stopScan" : "scan")}
        </Button>
        <input
          hidden
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
          aria-label={t("openQr")}
          onChange={(e) => {
            const image = e.target.files?.[0];
            e.target.value = "";
            if (image) scan(image);
          }}
        />
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          onClick={() => {
            stop();
            file.current.click();
          }}
        >
          {t("openQr")}
        </Button>
      </div>
      {error && <small role="alert">{t(error)}</small>}
    </div>
  );
}
function InstallHint({ state, t }) {
  return !state.local &&
    !state.hosts.length &&
    navigator.standalone === false &&
    !matchMedia("(display-mode: standalone)").matches ? (
    <small className="dsc-install">{t("iosInstall")}</small>
  ) : null;
}
function ReadingSize({ api, t }) {
  const { readingSize, sizeError, blocked } = useConnect(api);
  return (
    <label className="dsc-reading">
      <span>
        {t("readingSize")}
        <small>
          {t(
            readingSize === "auto"
              ? "autoSizeHint"
              : readingSize === "host"
                ? "hostSizeHint"
                : "localSizeHint",
          )}
        </small>
        {sizeError && <small role="alert">{t("saveSize")}</small>}
      </span>
      <select
        data-reading-size=""
        aria-label={t("readingSize")}
        disabled={blocked}
        value={readingSize}
        onChange={(e) => api.readingSize(e.target.value)}
      >
        {readingSizes.map((value) => (
          <option key={value} value={value}>
            {value === "auto"
              ? t("autoSize")
              : value === "host"
                ? t("hostSize")
                : value + " px"}
          </option>
        ))}
      </select>
    </label>
  );
}
function OnReopen({ value, onChange, t }) {
  return (
    <>
      <label className="dsc-row dsc-select">
        {t("previewMode")}
        <select
          data-preview-mode=""
          value={value}
          aria-label={t("previewMode")}
          onChange={(e) => onChange(e.target.value)}
        >
          {previewModes.map((id) => (
            <option key={id} value={id}>
              {t("preview." + id)}
            </option>
          ))}
        </select>
      </label>
      <small>
        {t(
          value === "resume"
            ? "resumeHint"
            : value === "off"
              ? "offHint"
              : "previewHint",
        )}
      </small>
    </>
  );
}
function Review({ state, api, t }) {
  const { review } = state;
  // Do not change an existing pairing's policy or save an unconfirmed choice.
  const [nextMode, setNextMode] = useState();
  const first = !state.local && !state.hosts.length;
  return (
    <div className="dsc-stack">
      <div className="dsc-identity">
        <Device size={22} />
        <strong>{review.name}</strong>
      </div>
      <dl className="dsc-facts">
        <dt>{t("fingerprint")}</dt>
        <dd>
          <code>{fp(review.host)}</code>
        </dd>
        {review.lan && (
          <>
            <dt>{t("lan")}</dt>
            <dd>{review.lan.address}</dd>
          </>
        )}
        {review.relay && (
          <>
            <dt>{t("relay")}</dt>
            <dd>{server(review.relay)}</dd>
          </>
        )}
        {review.direct && (
          <>
            <dt>{t("direct")}</dt>
            <dd>{server(review.direct)}</dd>
          </>
        )}
      </dl>
      <p>
        {t("verifyHost")}
        {review.renew && <> {t("updatePaths")}</>}
        {state.current && <> {t("switchWarning")}</>}
      </p>
      {state.message === "saveMode" && (
        <small role="alert">{t("saveMode")}</small>
      )}
      <InstallHint state={state} t={t} />
      <SavedPolicy api={api} state={state} t={t} />
      {first && (
        <OnReopen
          value={nextMode ?? state.previewMode}
          onChange={setNextMode}
          t={t}
        />
      )}
      {state.message === "savePreview" && (
        <small role="alert">{t("savePreview")}</small>
      )}
      <div className="dsc-actions">
        <Button onClick={api.cancel}>{t("cancel")}</Button>
        <Button
          variant="primary"
          id="dsc-confirm"
          disabled={state.blocked}
          onClick={() => {
            if (first && nextMode) {
              api.previewMode(nextMode);
              if (api.getSnapshot().previewMode !== nextMode) return;
            }
            api.accept();
          }}
        >
          {t(review.renew ? "updateHost" : "pair")}
        </Button>
      </div>
    </div>
  );
}
function privateSetup(value) {
  return (
    value.toLowerCase().includes(relayPrefix) ||
    /^[a-f0-9]{64}$/i.test(value.trim())
  );
}
function inviteWarning(value) {
  if (privateSetup(value)) return "privateCodeError";
  return nativeLogin(value) ? "nativeLogin" : "";
}
function Hosts({ api, state, pair, setAdding, share, t }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [action, setAction] = useState(null);
  function inspect(code) {
    try {
      api.inspect(code);
      setAdding(false);
      setText("");
      setError("");
    } catch (e) {
      setError(
        e.message === "desktopOnly"
          ? "desktopOnly"
          : inviteWarning(code) || "invalidLink",
      );
    }
  }
  const shareButton = share && (
    <Button
      type="button"
      className="dsc-share"
      variant="outline"
      icon={<ScanIcon />}
      onClick={share}
    >
      {t("connectHere")}
    </Button>
  );
  const localRow = state.local && (
    <div className="dsc-item" data-active={!state.current}>
      <button
        type="button"
        className="dsc-choose"
        data-connect-local=""
        aria-current={!state.current || undefined}
        disabled={!state.current}
        onClick={api.stop}
      >
        <Device />
        <span>
          <strong>{t("localComputer")}</strong>
          <small>{!state.current ? t("inUse") : t("returnLocal")}</small>
        </span>
        {!state.current && !share && <IconCheckOutlineRegular size={16} />}
      </button>
      {shareButton}
    </div>
  );
  const firstDesktop = !!share && !state.hosts.length;
  if (state.review) return <Review state={state} api={api} t={t} />;
  const selected = state.hosts.find((item) => item.host === action?.id);
  if (selected) {
    const { kind } = action;
    const prompt =
      kind === "remove"
        ? t("removeHint")
        : kind === "switch"
          ? t("switchHint")
          : t("disconnectHint");
    return (
      <div className="dsc-stack">
        <strong>{selected.name}</strong>
        <p>{prompt}</p>
        <div className="dsc-actions">
          <Button onClick={() => setAction(null)}>{t("cancel")}</Button>
          <Button
            variant="primary"
            onClick={() => {
              setAction(null);
              if (kind === "remove") api.forget(selected.host);
              if (kind === "switch") api.choose(selected.host);
              if (kind === "disconnect") api.stop();
            }}
          >
            {t("confirm." + kind)}
          </Button>
        </div>
      </div>
    );
  }
  const online =
    state.phase === "connected" ||
    state.phase === "recovering" ||
    !!state.preview;
  return (
    <div className="dsc-stack">
      {state.message &&
        (state.desktop || state.message !== "networkLost") &&
        (state.phase === "idle" ||
          ["saveRecord", "saveMode", "savePreview", "unreadable"].includes(
            state.message,
          )) && <small role="alert">{t(state.message)}</small>}
      {online && state.updated && !pair && (
        <div className="dsc-stack">
          <small role="status">{t("updated")}</small>
          <Button onClick={() => api.choose(state.current.host)}>
            {t("reconnect")}
          </Button>
        </div>
      )}
      {!pair && (
        <>
          <div className="dsc-list">
            {localRow}
            {state.hosts.map((item) => {
              const active = online && item.host === state.current.host;
              return (
                <div key={item.host} className="dsc-item" data-active={active}>
                  <button
                    type="button"
                    className="dsc-choose"
                    aria-current={active || undefined}
                    disabled={active}
                    onClick={() =>
                      online
                        ? setAction({ kind: "switch", id: item.host })
                        : api.choose(item.host)
                    }
                  >
                    <Device />
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {active
                          ? state.phase === "recovering" || !!state.preview
                            ? t(
                                state.message === "paused"
                                  ? "paused"
                                  : "restoring",
                              )
                            : t("encrypted", { route: t(state.route) })
                          : t("savedHost", { id: fp(item.host).slice(0, 8) })}
                      </small>
                    </span>
                    {active && state.desktop && (
                      <IconCheckOutlineRegular size={16} />
                    )}
                  </button>
                  {(!active || !state.desktop) && (
                    <Button
                      size="sm"
                      onClick={() =>
                        setAction({
                          id: item.host,
                          kind: active ? "disconnect" : "remove",
                        })
                      }
                    >
                      {active ? t("disconnect") : t("remove")}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="dsc-host-actions">
            <Button
              className="dsc-add"
              variant="outline"
              icon={<IconPlusOutlineRegular size={16} />}
              onClick={() => setAdding(true)}
            >
              {t("addHost")}
            </Button>
          </div>
        </>
      )}
      {firstDesktop && localRow}
      {pair && (
        <form
          className="dsc-stack"
          onSubmit={(e) => {
            e.preventDefault();
            inspect(text);
          }}
        >
          {firstDesktop ? (
            <strong>{t("addHost")}</strong>
          ) : (
            <p>{t("pairHelp")}</p>
          )}
          {!state.local && api.scanCamera && (
            <ScanInvite
              api={api}
              inspect={inspect}
              disabled={state.blocked}
              t={t}
            />
          )}
          <InstallHint state={state} t={t} />
          <textarea
            data-modal-autofocus=""
            autoFocus={state.hosts.length > 0}
            autoComplete="off"
            aria-label={t("inviteLink")}
            rows={3}
            spellCheck={false}
            maxLength={6000}
            value={text}
            onPaste={(e) => {
              const warning = inviteWarning(e.clipboardData.getData("text"));
              if (warning) {
                e.preventDefault();
                setText("");
                setError(warning);
              }
            }}
            onChange={(e) => {
              const value = e.target.value;
              const warning = inviteWarning(value);
              setError(warning);
              setText(warning ? "" : value);
            }}
            placeholder={t(firstDesktop ? "otherCode" : "invitePlaceholder")}
          />
          {error && <small role="alert">{t(error)}</small>}
          <div className="dsc-actions">
            {state.hosts.length > 0 && (
              <Button
                onClick={() => {
                  setAdding(false);
                  setText("");
                  setError("");
                }}
              >
                {t("back")}
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              disabled={!text.trim() || state.blocked}
              icon={<IconLinkOutlineRegular size={16} />}
            >
              {t("next")}
            </Button>
          </div>
        </form>
      )}
      {!pair && <SavedPolicy api={api} state={state} t={t} />}
      {!state.local && !pair && (
        <>
          <ReadingSize api={api} t={t} />
          <OnReopen
            value={state.previewMode}
            onChange={api.previewMode}
            t={t}
          />
        </>
      )}
    </div>
  );
}
// Replaced once when the npm publisher wraps the unscoped client. Plugin
// Manager keys bundle slots by the installed name, not by the client ID.
const npmPackage = "__DSH_CONNECT_NPM_PACKAGE__";
const desktop = () =>
  window === top &&
  location.protocol === "dsh-app:" &&
  location.host === "app" &&
  typeof window.dshDesktopBoot?.ready === "function";

function Activation({ onOpenDetails }) {
  useEffect(() => {
    onOpenDetails();
  }, []);
  return null;
}

async function ownerRequest(headers = {}, body) {
  const r = await fetch("/__connect", {
    method: "POST",
    headers: {
      "x-connect-local": "1",
      ...headers,
    },
    body,
    cache: "no-store",
    redirect: "error",
  });
  if (!r.ok)
    throw Error(
      [401, 403].includes(r.status) ? "ownerLogin" : "hostUnavailable",
    );
  return r.json();
}

// Keep the long-lived registration credential out of HTTP URLs, controlled
// inputs, browser storage, and the device pairing API.
function ConnectionSettings({ data, load, busy, onClose, t }) {
  const { host, connection } = data;
  const existing = !!host;
  const managed = connection?.managed;
  const secret = useRef(null);
  const imported = useRef(null);
  const operation = useRef(null);
  const target = useRef(null);
  const [name, setName] = useState(host?.name || t("defaultComputer"));
  const [url, setUrl] = useState(host?.url || "");
  const [relay, setRelay] = useState(connection?.relay || "");
  const [newKey, setNewKey] = useState(false);
  const [provisioned, setProvisioned] = useState(false);
  const [copying, setCopying] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState(data.error);
  const [notice, setNotice] = useState(data.notice);
  const fields = {
    name: name.trim(),
    url: url.trim(),
    relay: relay.trim() || (existing ? null : ""),
  };
  let plan;
  try {
    plan = connectionPlan(host, fields);
  } catch {}
  const required = !!plan?.relay && (!existing || plan.relayChanged);
  const changed =
    !existing ||
    newKey ||
    fields.name !== host.name ||
    fields.url !== host.url ||
    fields.relay !== connection.relay;
  const confirm = !existing || plan?.relayChanged || plan?.webChanged || newKey;
  const locked = busy || review || managed;
  function clearKey() {
    if (secret.current) secret.current.value = "";
    imported.current = null;
    setNewKey(false);
    setProvisioned(false);
  }
  function edit() {
    setError("");
    setNotice("");
    setCopying(false);
  }
  async function prepareCopy() {
    if (locked || changed || !connection?.relay) return;
    edit();
    const pending = {};
    setCopying(pending);
    // A hot upgrade can restart the owner route while Settings remains
    // mounted. Get the current revision *before* consent, never retry a copy.
    try {
      const fresh = await ownerRequest();
      if (
        !fresh.connection?.revision ||
        fresh.connection.managed ||
        fresh.host?.publicKey !== host.publicKey ||
        fresh.host.url !== host.url ||
        fresh.connection.relay !== connection.relay
      ) {
        setCopying(false);
        setError("staleSettings");
        await load();
        return;
      }
      setCopying((state) =>
        state === pending ? { revision: fresh.connection.revision } : state,
      );
    } catch {
      setCopying(false);
      setError("hostUnavailable");
    }
  }
  async function copyRelay() {
    if (locked || changed || !connection?.relay || !copying?.revision) return;
    setCopying(false);
    const result = await load({ "x-connect-copy-relay": copying.revision });
    if (result?.relayCopied) setNotice("relayCopied");
    else if (result) setError(result.error || "copyRelayFailed");
  }
  function address(value) {
    edit();
    const raw = value.trim();
    if (provisioned) setUrl(host?.url || "");
    if (newKey || secret.current?.value) {
      clearKey();
      setNotice("keyCleared");
    }
    if (raw.startsWith(relayPrefix)) {
      try {
        const code = parseRelayCode(raw);
        imported.current = code.token;
        setRelay(code.relay);
        setUrl(code.url);
        setNewKey(true);
        setProvisioned(true);
        setNotice("codeLoaded");
      } catch {
        setError("badRelayCode");
      }
      return;
    }
    // A device code or link has owner authority. Never render it here.
    if (
      privateSetup(raw) ||
      raw.includes("#") ||
      raw.toLowerCase().startsWith("dsh-connect:") ||
      raw.includes("?") ||
      raw.includes("@")
    ) {
      setError("addressOnly");
      return;
    }
    setRelay(raw);
  }
  function cancelPending() {
    if (!operation.current) return;
    fetch("/__connect", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      keepalive: true,
      headers: {
        "x-connect-local": "1",
        "x-connect-cancel": operation.current,
      },
    }).catch(() => {});
  }
  useEffect(
    () => () => {
      imported.current = null;
      cancelPending();
    },
    [],
  );
  useEffect(() => {
    if (review && target.current) {
      target.current.focus({ preventScroll: true });
      target.current.scrollIntoView({ block: "nearest" });
    }
  }, [review]);
  function reset() {
    if (busy) return cancelPending();
    clearKey();
    if (onClose) return onClose();
    setReview(false);
    setName(host?.name || t("defaultComputer"));
    setUrl(host?.url || "");
    setRelay(connection?.relay || "");
    edit();
  }
  async function save(event) {
    event.preventDefault();
    if (busy || operation.current || managed || !changed) return;
    edit();
    const token = imported.current ?? (secret.current?.value || "").trim();
    if (
      !plan ||
      !fields.name ||
      (required && !token) ||
      (token && !/^[a-f0-9]{64}$/.test(token))
    ) {
      clearKey();
      setReview(false);
      return setError(
        !plan
          ? "invalidAddress"
          : !fields.name
            ? "invalidName"
            : existing && required && !token
              ? "newKeyRequired"
              : "invalidToken",
      );
    }
    if (!review && (confirm || token)) {
      imported.current = token || null;
      setReview(true);
      return;
    }
    operation.current = crypto.randomUUID();
    clearKey();
    setReview(false);
    try {
      const result = await load(
        {
          [existing ? "x-connect-update" : "x-connect-setup"]: "1",
          "x-connect-operation": operation.current,
          "content-type": "application/json",
        },
        false,
        JSON.stringify({
          ...fields,
          token,
          revision: connection?.revision,
          ...(review && { confirmWeb: plan.url, confirmRelay: plan.target }),
        }),
      );
      setError(result?.error);
      if (result?.error) setUrl(host?.url || "");
    } finally {
      operation.current = null;
    }
  }
  const keyField = !managed && !!plan?.relay && !provisioned && (
    <label>
      {t(required ? "setupToken" : "changeToken")}
      <input
        ref={secret}
        type="password"
        aria-label={t(required ? "setupToken" : "changeToken")}
        autoComplete="new-password"
        spellCheck={false}
        required={required}
        maxLength={128}
        placeholder={t(required ? "tokenHint" : "keepKey")}
        onChange={(e) => {
          edit();
          setNewKey(!!e.target.value);
        }}
        disabled={locked}
      />
      <small>
        {t(
          !existing
            ? "privateToken"
            : required
              ? "newKeyRequired"
              : "existingKey",
        )}
      </small>
    </label>
  );
  return (
    <form
      className="dsc-stack dsc-setup"
      data-connect-setup={existing ? undefined : onClose ? "web" : "desktop"}
      data-connect-connection={
        existing ? (onClose ? "web" : "desktop") : undefined
      }
      onSubmit={(e) => (review ? e.preventDefault() : save(e))}
      noValidate
      autoComplete="off"
      aria-busy={busy}
    >
      <div>
        <div className="dsc-row">
          <strong>{t("setupTitle")}</strong>
          {npmPackage.startsWith("@") && (
            <a
              href={"https://github.com/" + npmPackage.slice(1) + "#readme"}
              target="_blank"
              rel="noreferrer"
            >
              {t("deployGuide")} ↗
            </a>
          )}
        </div>
        <p>
          {t(
            onClose
              ? "webRelayHelp"
              : connection?.relay && !managed && !changed
                ? "relayConfigured"
                : "setupIntro",
          )}
        </p>
      </div>
      <label>
        <input
          type="url"
          inputMode="url"
          maxLength={5100}
          aria-label={t("setupRelay")}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          autoFocus={!!onClose}
          required={!existing}
          placeholder={t("relayPlaceholder")}
          value={relay}
          disabled={locked}
          onDrop={(e) => {
            e.preventDefault();
            if (!locked) address(e.dataTransfer.getData("text/plain"));
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").trim();
            if (
              privateSetup(text) ||
              text.toLowerCase().startsWith("dsh-connect:") ||
              /[?#@]/.test(text)
            ) {
              e.preventDefault();
              if (!locked) address(text);
            }
          }}
          onChange={(e) => address(e.target.value)}
        />
      </label>
      {!managed && required && !newKey && !error && (
        <small role="status">{t("needAccess")}</small>
      )}
      {managed ? (
        <small>{t("managedRelay")}</small>
      ) : (
        <>
          {review && plan ? (
            <div
              className="dsc-confirm"
              ref={target}
              tabIndex={-1}
              data-connect-review=""
              role="group"
              aria-label={t("reviewConnection")}
            >
              <strong>{t("reviewConnection")}</strong>
              <dl className="dsc-facts">
                <dt>{t("setupName")}</dt>
                <dd>
                  <bdi>{fields.name}</bdi>
                </dd>
                <dt>{t("relayTarget")}</dt>
                <dd>
                  <bdi>{plan.target || t("off")}</bdi>
                </dd>
                {plan.url && (
                  <>
                    <dt>{t("webTarget")}</dt>
                    <dd>
                      <bdi>{plan.url}</bdi>
                    </dd>
                  </>
                )}
              </dl>
              {plan.url && (!existing || plan.webChanged) && (
                <p>{t("trustWeb")}</p>
              )}
              {plan.webChanged && <p>{t("webChange")}</p>}
              {plan.relayChanged && (
                <p>
                  {t(
                    plan.relay
                      ? host.relay
                        ? "relayChange"
                        : "relayAdded"
                      : "removeRelay",
                  )}
                </p>
              )}
              {newKey && <p>{t("privateToken")}</p>}
            </div>
          ) : (
            <details
              className="dsc-options"
              onToggle={(e) => {
                if (!e.currentTarget.open) setCopying(false);
              }}
            >
              <summary>{t("moreSettings")}</summary>
              <div className="dsc-stack">
                {!onClose &&
                  connection?.relay &&
                  !changed &&
                  (copying ? (
                    <div className="dsc-confirm">
                      <p>{t("copyRelayWarning")}</p>
                      <div className="dsc-row">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setCopying(false)}
                        >
                          {t("cancel")}
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={locked || !copying.revision}
                          onClick={copyRelay}
                        >
                          {t("confirmCopyRelay")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locked}
                      icon={<IconCopyOutlineRegular size={16} />}
                      onClick={prepareCopy}
                    >
                      {t("copyRelay")}
                    </Button>
                  ))}
                {!copying && (
                  <>
                    <label>
                      {t("setupName")}
                      <input
                        maxLength={100}
                        value={name}
                        disabled={locked}
                        onChange={(e) => {
                          edit();
                          if (privateSetup(e.target.value))
                            setError("badRelayCode");
                          else setName(e.target.value);
                        }}
                      />
                    </label>
                    {keyField}
                    {(!!host?.url || !!plan?.relay) && !provisioned && (
                      <label>
                        {t("setupUrl")}
                        <input
                          type="url"
                          inputMode="url"
                          maxLength={1024}
                          spellCheck={false}
                          autoCapitalize="none"
                          aria-label={t("setupUrl")}
                          value={url}
                          disabled={locked}
                          onChange={(e) => {
                            edit();
                            if (
                              privateSetup(e.target.value) ||
                              /[?#@]/.test(e.target.value)
                            )
                              setError("addressOnly");
                            else setUrl(e.target.value);
                          }}
                        />
                        <small>{t("webHint")}</small>
                      </label>
                    )}
                    {!existing && <small>{t("existingHost")}</small>}
                  </>
                )}
              </div>
            </details>
          )}
          {error && <p role="alert">{t(error)}</p>}
          {!copying && (
            <div className="dsc-row">
              {notice && <small role="status">{t(notice)}</small>}
              {(onClose ||
                (existing && changed) ||
                review ||
                operation.current ||
                error ||
                provisioned) && (
                <Button type="button" variant="outline" onClick={reset}>
                  {t("cancel")}
                </Button>
              )}
              {review ? (
                <Button
                  key="confirm"
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={save}
                >
                  {t(existing ? "confirmChanges" : "saveConnect")}
                </Button>
              ) : (
                <Button
                  key="edit"
                  type="submit"
                  variant={existing && !changed ? "outline" : "primary"}
                  disabled={
                    !changed ||
                    busy ||
                    (!existing && !fields.relay) ||
                    (required && !newKey)
                  }
                >
                  {t(
                    operation.current
                      ? "verifying"
                      : confirm
                        ? "reviewConnection"
                        : "saveChanges",
                  )}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </form>
  );
}
// Local DSH Web shares the Desktop editor but not its clipboard or LAN
// controls. A collapsed card has no credential field or pending edit.
function WebRelay({ data, load, busy, t }) {
  const [editing, setEditing] = useState(false);
  const button = useRef(null);
  const relay = data.host?.relay;
  const managed = data.connection?.managed;
  const canInvite = relay || data.host?.direct;
  if (editing && !managed)
    return (
      <ConnectionSettings
        data={data}
        load={load}
        busy={busy}
        onClose={() => {
          setEditing(false);
          requestAnimationFrame(() => button.current?.focus());
        }}
        t={t}
      />
    );
  return (
    <div className="dsc-stack dsc-web-relay" data-connect-relay="">
      <div className="dsc-row">
        <div>
          <span className={relay && data.online ? "dsc-success" : ""}>
            {t(relay ? (data.online ? "online" : "offline") : "setupTitle")}
          </span>
          {relay && <bdi title={relay}>{server(relay)}</bdi>}
        </div>
        {managed ? (
          <small>{t("environmentRelay")}</small>
        ) : (
          <Button
            ref={button}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            {t(relay ? "editRelay" : "configureRelay")}
          </Button>
        )}
      </div>
      {managed ? (
        <small>{t("managedRelay")}</small>
      ) : (
        !canInvite && <small>{t("webRelayOptional")}</small>
      )}
      {data.notice && <small role="status">{t(data.notice)}</small>}
      {data.moved && canInvite && Object.keys(data.devices).length > 0 && (
        <small>{t("webRelayMoved")}</small>
      )}
    </div>
  );
}
// This action belongs to the local owner. A paired host cannot make
// the computer start a listener or create a new local invitation.
function LocalAccess({ data, load, busy, t }) {
  const local = data.local;
  const [address, setAddress] = useState(local?.interfaces?.[0]?.address || "");
  const [confirm, setConfirm] = useState(false);
  if (!local || (local.managed && !local.enabled)) return null;
  const { enabled, active, interfaces } = local;
  const ready = !!(data.host?.relay || data.host?.direct);
  const first = !ready && !enabled;
  const changing = confirm || first;
  async function change(turnOn) {
    if (busy) return;
    const value = turnOn ? address : null;
    const out = await load(
      {
        [data.host ? "x-connect-update" : "x-connect-setup"]: "1",
        "x-connect-operation": crypto.randomUUID(),
        "content-type": "application/json",
      },
      false,
      JSON.stringify({
        ...(data.host
          ? {
              revision: local.revision,
              expectedInvite: data.pending?.id ?? null,
            }
          : { name: t("defaultComputer") }),
        lanAddress: value,
        confirmLan: value,
      }),
    );
    if (!out || out.error) return;
    setConfirm(false);
    if (turnOn) await load({ "x-issue-invite": "new" });
  }
  if (!enabled && !interfaces.length)
    return first ? <small>{t("noLan")}</small> : null;
  return (
    <div className={"dsc-lan dsc-stack" + (first ? " dsc-first-lan" : "")}>
      <div className="dsc-row">
        <strong>{t("lan")}</strong>
        {!changing && (
          <Button size="sm" disabled={busy} onClick={() => setConfirm(true)}>
            {t(enabled ? "disableLan" : "enableLan")}
          </Button>
        )}
      </div>
      {active && <small>{t("lanOn", { address: active.address })}</small>}
      {enabled && !active && <small role="alert">{t("lanUnavailable")}</small>}
      {changing && (
        <>
          {!enabled && interfaces.length > 1 && (
            <label className="dsc-row">
              {t("interface")}
              <select
                disabled={busy}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              >
                {interfaces.map((i) => (
                  <option value={i.address} key={i.address}>
                    {i.name} · {i.address}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>{t(enabled ? "lanStop" : "lanConsent", { address })}</p>
          {data.pending && <small>{t("lanInviteChange")}</small>}
          <div className="dsc-actions">
            {!first && (
              <Button disabled={busy} onClick={() => setConfirm(false)}>
                {t("cancel")}
              </Button>
            )}
            <Button
              variant="primary"
              disabled={busy || (!enabled && !address)}
              onClick={() => change(!enabled)}
            >
              {t(enabled ? "confirmLanOff" : "confirmLanOn")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
function Invitation({ data, busy, load, compact, t }) {
  const { invite, pending, host } = data;
  const [copied, setCopied] = useState(false);
  return (
    <>
      {host && (
        <div className="dsc-row dsc-host-heading">
          <div className="dsc-identity">
            <Device size={20} />
            <strong>{host.name}</strong>
          </div>
          {(!invite || !data.local) &&
            (host.relay ||
              host.direct ||
              data.local?.active ||
              data.connection?.lan) && (
              <Button
                variant="primary"
                size={compact ? "sm" : undefined}
                disabled={busy}
                onClick={() => {
                  setCopied(false);
                  load({ "x-issue-invite": "1" });
                }}
              >
                {t(pending ? "regenerate" : "generate")}
              </Button>
            )}
        </div>
      )}
      {host && (
        <dl className="dsc-facts">
          <dt>{t("fingerprint")}</dt>
          <dd>
            <code>{fp(host.publicKey)}</code>
          </dd>
        </dl>
      )}
      {host?.relay && !data.online && (data.local || !data.connection) && (
        <small>{t("offline")}</small>
      )}
      {pending && (
        <div className="dsc-qr">
          {invite && (
            <>
              {invite.png && (
                <img
                  src={invite.png}
                  alt={t("qr")}
                  onLoad={({ currentTarget: image }) => {
                    image.width = Math.round(image.naturalWidth / 2);
                  }}
                />
              )}
              <small>
                {t(
                  !invite.png
                    ? "pasteCode"
                    : invite.link.startsWith("dsh-connect:")
                      ? "scanHelp"
                      : "webQrHelp",
                )}
              </small>
              {copied === "failed" && (
                <textarea
                  aria-label={t("inviteLink")}
                  readOnly
                  rows={2}
                  value={invite.link}
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
              <Button
                size="sm"
                variant="outline"
                icon={
                  copied === true ? (
                    <IconCheckOutlineRegular size={16} />
                  ) : (
                    <IconCopyOutlineRegular size={16} />
                  )
                }
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite.link);
                    setCopied(true);
                  } catch {
                    setCopied("failed");
                  }
                }}
              >
                {copied === true
                  ? t("copied")
                  : copied
                    ? t("copyFailed")
                    : t(
                        invite.link.startsWith("dsh-connect:")
                          ? "copyCode"
                          : "copy",
                      )}
              </Button>
            </>
          )}
          <small role="status">
            {t(invite ? "expires" : "activeInvite", {
              time: new Date(pending.until).toLocaleTimeString(
                document.documentElement.lang,
              ),
            })}
          </small>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => load({ "x-revoke-invite": pending.id })}
          >
            {t("revokeInvite")}
          </Button>
        </div>
      )}
    </>
  );
}
function Owner({ data, load, busy, pairing, onBack, remote, t }) {
  const [revoke, setRevoke] = useState("");
  if (!data) return busy ? <p role="status">{t("loadingHost")}</p> : null;
  if (data.setup && data.setup !== "newHost")
    return (
      <div className="dsc-stack" data-connect-setup="manual">
        <strong>{t("setupTitle")}</strong>
        <p role="status">
          {t(data.setup === "newHost" ? "setupCLI" : data.setup)}
        </p>
        <small>{t("existingHost")}</small>
      </div>
    );
  if (pairing) {
    const routable = !!(
      data.host?.relay ||
      data.host?.direct ||
      data.local?.active
    );
    return (
      <div className="dsc-stack">
        {data.error && data.error !== "noRoute" && (
          <p role="alert">{t(data.error)}</p>
        )}
        {data.paired && (
          <p role="status" className="dsc-success">
            {t("paired")}
          </p>
        )}
        {routable && (
          <Invitation
            data={data}
            busy={busy}
            t={t}
            load={load}
            key={data.invite?.id || "none"}
          />
        )}
        <LocalAccess data={data} load={load} busy={busy} t={t} />
        {!data.host?.direct && !data.host?.relay && (
          <p className="dsc-pair-tip">{t("mobileSetup")}</p>
        )}
        <div className="dsc-actions">
          <Button onClick={onBack}>{t("back")}</Button>
        </div>
      </div>
    );
  }
  const Editor = desktop() ? ConnectionSettings : WebRelay;
  const settings = (data.setup || data.connection) && (
    <Editor
      key={data.connection?.revision || "new"}
      data={data}
      load={load}
      busy={busy}
      t={t}
    />
  );
  if (data.setup) return settings;
  const { host, devices, online } = data;
  const native = desktop() && npmPackage.startsWith("@") && data.connection;
  const listed = remote?.listed;
  // The local grant read and DSH's directory can finish in either order.
  // Never render a second copy while the two snapshots disagree.
  const synced = !remote?.loading && data.directory === remote?.revision;
  const all = Object.entries(devices);
  const grants = all.filter(([, d]) => !listed?.includes(d.hubId));
  return (
    <div className="dsc-stack">
      {native ? (
        <div className="dsc-owner-summary">
          <div className="dsc-row dsc-host-heading">
            <div className="dsc-identity">
              <Device size={20} />
              <strong>{host.name}</strong>
            </div>
            <small
              className={online || data.connection.lan ? "dsc-success" : ""}
            >
              {t(
                host.relay
                  ? online
                    ? "online"
                    : "offline"
                  : data.connection.lan
                    ? "lan"
                    : "noRelayConfigured",
              )}
            </small>
          </div>
          <p>{t("whereInvite")}</p>
          {data.pending && (
            <div className="dsc-row">
              <small>
                {t("activeInvite", {
                  time: new Date(data.pending.until).toLocaleTimeString(
                    document.documentElement.lang,
                  ),
                })}
              </small>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => load({ "x-revoke-invite": data.pending.id })}
              >
                {t("revokeInvite")}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          {remote && (host.relay || host.direct || data.connection?.lan) && (
            <p>{t(remote.hint)}</p>
          )}
          <Invitation
            data={data}
            busy={busy}
            t={t}
            load={load}
            compact={!!remote}
          />
          {grants.length < all.length && <small>{t("signOutPairing")}</small>}
        </>
      )}
      {settings}
      {synced && (!listed || grants.length > 0) && (
        <section className="dsc-stack dsc-grants">
          <div className="dsc-row">
            <strong>{t(listed ? "otherGrants" : "authorized")}</strong>
            <Button
              size="sm"
              disabled={busy}
              aria-label={t("refresh")}
              onClick={() => load()}
            >
              <IconRefreshOutlineRegular size={16} />
            </Button>
          </div>
          {!grants.length && <small>{t("noDevices")}</small>}
          {grants.map(([id, d]) => (
            <div key={id} className="dsc-item">
              {revoke === id ? (
                <>
                  <span>{t("revokePrompt", { name: d.name })}</span>
                  <Button size="sm" onClick={() => setRevoke("")}>
                    {t("cancel")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setRevoke("");
                      load({ "x-revoke-device": id });
                    }}
                  >
                    {t("confirmRevoke")}
                  </Button>
                </>
              ) : (
                <>
                  <span>
                    {d.name} · {id.slice(0, 10)}
                    <small>
                      {new Date(d.since).toLocaleString(
                        document.documentElement.lang,
                      )}
                    </small>
                  </span>
                  <Button size="sm" onClick={() => setRevoke(id)}>
                    {t("revoke")}
                  </Button>
                </>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

// Each owner has a single inline settings surface. DSH's Plugin Manager
// provides it for npm installs. Standalone installations use native Settings.
function Sharing({ embedded = false, pairing = false, onBack, remote, t }) {
  const [data, setData] = useState(null);
  const directory = remote?.revision;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  async function load(headers = {}, silent = false, body) {
    const id = ++seq.current;
    if (!silent) setBusy(true);
    setError("");
    try {
      // Plugin Manager can mount the client before the native route has
      // registered during an upgrade. Retry only the initial status read.
      // Never replay setup, key changes, invites, or a denied owner login.
      const delays =
        desktop() && !data && !Object.keys(headers).length
          ? [150, 350, 750, 1500, 2500]
          : [];
      let result;
      for (;;) {
        try {
          result = await ownerRequest(
            {
              ...(pairing && { "x-connect-pair": "1" }),
              ...headers,
            },
            body,
          );
          if (
            desktop() &&
            npmPackage.startsWith("@") &&
            result.host &&
            !result.connection &&
            !Object.keys(headers).length
          )
            throw Error("hostUnavailable");
          break;
        } catch (error) {
          if (!delays.length || error.message === "ownerLogin") throw error;
          await new Promise((resolve) => setTimeout(resolve, delays.shift()));
          if (seq.current !== id) return;
        }
      }
      if (seq.current === id) {
        const move =
          !result.error &&
          headers["x-connect-update"] &&
          data?.host &&
          result.host &&
          connectionPlan(data.host, result.host);
        setData((before) => ({
          ...result,
          directory,
          moved: move?.relayChanged,
          paired:
            pairing &&
            !result.pending &&
            !!before &&
            (before.paired ||
              (before.pending &&
                result.local?.lastPaired === before.pending.id)),
          notice: result.relayCopied
            ? "relayCopied"
            : !result.error &&
                (headers["x-connect-update"] || headers["x-connect-setup"])
              ? "settingsSaved"
              : "",
          invite:
            result.invite ??
            (result.pending && before?.invite?.id === result.pending.id
              ? before.invite
              : undefined),
        }));
      }
      if (seq.current === id) return result;
    } catch (error) {
      if (seq.current === id) {
        setData(null);
        setError(
          error.message === "ownerLogin" ? "ownerLogin" : "hostUnavailable",
        );
      }
    } finally {
      if (seq.current === id) setBusy(false);
    }
  }
  useEffect(() => {
    // Only the explicit Connect to this computer action can mint an
    // invitation. Reopening never replaces one that is still outstanding.
    const job = setTimeout(
      () => load(pairing ? { "x-issue-invite": "new" } : {}),
      0,
    );
    function refresh() {
      load({}, true);
    }
    if (!pairing) window.addEventListener("dsh-connect:owner-refresh", refresh);
    return () => {
      clearTimeout(job);
      seq.current++;
      window.removeEventListener("dsh-connect:owner-refresh", refresh);
      if (pairing) window.dispatchEvent(new Event("dsh-connect:owner-refresh"));
    };
  }, []);
  useEffect(() => {
    if (!data?.host || busy) return;
    // Sync local grants only when native membership changes. A previously
    // offline grant may have reconnected or been revoked in Device management.
    if (directory !== data.directory) {
      load({}, true);
      return;
    }
    if (!data.pending) {
      if (data.online || !data.host.relay) return;
      const retry = setTimeout(() => load({}, true), 5000);
      return () => clearTimeout(retry);
    }
    const remaining = data.pending.until - Date.now();
    const timer = setTimeout(
      () => {
        if (remaining <= 5000)
          setData(
            (previous) =>
              previous && {
                ...previous,
                pending: undefined,
                invite: undefined,
              },
          );
        load({}, true);
      },
      Math.max(0, Math.min(5000, remaining)),
    );
    return () => clearTimeout(timer);
  }, [data, busy, directory]);
  return (
    <div
      className="dsc-settings"
      data-connect-settings={pairing ? "pair-device" : "sharing"}
    >
      {embedded && <h2>DSH Connect</h2>}
      {error ? (
        <div className="dsc-stack">
          <p role="alert">{t(error)}</p>
          <Button onClick={() => load()}>{t("refresh")}</Button>
        </div>
      ) : (
        <Owner
          pairing={pairing}
          remote={remote}
          onBack={onBack}
          data={data}
          busy={busy}
          load={load}
          t={t}
        />
      )}
    </div>
  );
}

function HostPicker({ api, state, t }) {
  const [adding, setAdding] = useState(false);
  const [offering, setOffering] = useState(false);
  // Only the original owner window may offer this computer. A Web client
  // or isolated remote plugin cannot open or receive owner configuration.
  const canOffer =
    state.local &&
    state.desktop &&
    desktop() &&
    npmPackage.startsWith("@") &&
    !state.current;
  const sharing = canOffer && offering && !state.review;
  const pair = adding || !state.hosts.length;
  return (
    <Modal
      open
      title={t(
        sharing
          ? "connectHere"
          : state.review
            ? "confirmHost"
            : pair && !(canOffer && !state.hosts.length)
              ? "addHost"
              : "hosts",
      )}
      closeLabel={t("close")}
      onClose={api.hide}
      className="dsc-modal"
      contentClassName="dsc-scroll"
    >
      {sharing ? (
        <Sharing pairing t={t} onBack={() => setOffering(false)} />
      ) : (
        <div className="dsc-settings" data-connect-settings="hosts">
          <Hosts
            share={canOffer ? () => setOffering(true) : null}
            api={api}
            state={state}
            pair={pair}
            setAdding={setAdding}
            t={t}
          />
        </div>
      )}
    </Modal>
  );
}
function Overlay({ api, t }) {
  const state = useConnect(api);
  if (state.desktop && !state.open && state.phase === "recovering")
    return (
      <Modal
        open
        title={state.current.name}
        closeLabel={t("hosts")}
        onClose={api.open}
        className="dsc-modal"
        contentClassName="dsc-scroll"
      >
        <div className="dsc-stack" data-connect-recover="">
          <span role="status">
            {t(
              state.message === "paused" ? "disconnectedDesktop" : "restoring",
            )}
          </span>
          <div className="dsc-actions">
            <Button onClick={api.open}>{t("hosts")}</Button>
            {state.message === "paused" && (
              <Button variant="primary" onClick={api.reconnect}>
                {t("reconnect")}
              </Button>
            )}
          </div>
        </div>
      </Modal>
    );
  if (
    state.desktop &&
    !state.open &&
    ["dialing", "loading"].includes(state.phase)
  )
    return (
      <Modal
        open
        title={state.current.name}
        closeLabel={t("close")}
        onClose={api.stop}
        className="dsc-modal"
        contentClassName="dsc-scroll"
      >
        <div className="dsc-row">
          <span role="status">{t(state.message)}</span>
          <Button onClick={api.stop}>{t("cancel")}</Button>
        </div>
      </Modal>
    );
  if (
    !state.open &&
    (!state.preview || state.preview.warm) &&
    state.phase === "recovering"
  )
    return (
      <div className="dsc-recover" role="status" data-connect-recover="">
        {state.message === "restoring" && <i className="dsc-pulse" />}
        <span>{t(state.message === "paused" ? "paused" : "restoring")}</span>
        {state.message === "paused" && (
          <button type="button" onClick={api.reconnect}>
            {t("previewRetry")}
          </button>
        )}
        <button type="button" onClick={api.open}>
          {t("hosts")}
        </button>
      </div>
    );
  return state.open ? <HostPicker api={api} state={state} t={t} /> : null;
}
function RemoteSharing({ t, useRemoteConnection, useResource }) {
  // Consume the public availability flag only. Native login links, QR
  // tickets and approval decisions stay with DSH's own settings section.
  const available = useRemoteConnection(
    (state) => state.deployment?.availability === "available",
  );
  // Share the native Device section's resource. If the directory is
  // absent or unavailable, the host can still manage all saved grants.
  const directory = useResource("dsh-resource://device-hub/devices?retry=0");
  const listed =
    directory.status === "live" && directory.value.currentDeviceId
      ? directory.value.devices
          .filter((d) => d.kind === "dsh-connect")
          .map((d) => d.id)
          .sort()
      : undefined;
  return (
    <section className="dsc-remote" aria-label="DSH Connect">
      <h3>DSH Connect</h3>
      <Sharing
        t={t}
        remote={{
          hint: available ? "connectInvite" : "privateInvite",
          listed,
          loading: directory.status === "loading",
          revision: listed?.join(),
        }}
      />
    </section>
  );
}

// The built-in Remote connection plugin can appear late, reload, or be
// absent. Keep a single owner entry for the lifetime of the settings shell.
function sharingSettings(ctx, slot) {
  const extension = "settings.remoteConnection.extensions";
  ctx.slots.inject("settings.section", () => {
    let live = true,
      integrated = false,
      fallback;
    function standalone() {
      if (!live || integrated || fallback) return;
      const section = ctx.slots.register(
        {
          name: "settings.section",
          id: "dsh-connect",
          locale: "dsh-connect",
          label: () => "DSH Connect",
          order: 26,
        },
        (props) => <Sharing {...props} embedded />,
      );
      const icon = slot(
        "settings.section.icon",
        ({ size }) => <Device size={size} />,
        {
          id: "dsh-connect",
        },
      );
      fallback = () => {
        icon();
        section();
      };
    }
    const stop = ctx.slots.inject(extension, () => {
      const remove = ctx.slots.register(
        {
          name: extension,
          id: "dsh-connect",
          locale: "dsh-connect",
          order: -10,
        },
        RemoteSharing,
      );
      integrated = true;
      fallback?.();
      fallback = undefined;
      return () => {
        remove();
        integrated = false;
        // Let parent-slot teardown finish before restoring a missing section.
        queueMicrotask(standalone);
      };
    });
    standalone();
    return () => {
      live = false;
      stop();
      fallback?.();
    };
  });
}

export function apply(ctx) {
  let api = window.__DSH_CONNECT__;
  if (!api) {
    if (
      !desktop() &&
      (window !== top ||
        location.protocol !== "http:" ||
        location.hostname !== "127.0.0.1")
    )
      return;
    let storage;
    try {
      storage = window.localStorage;
    } catch {}
    if (
      __CONNECT_HAS_DESKTOP__ &&
      desktopVersion(window.__DSH_BOOT__?.release?.version)
    ) {
      const local = desktopClient(storage, desktop());
      ctx.effect(() => local.dispose);
      api = local.api;
    } else {
      const local = createModel({ local: true, storage });
      local.boot();
      api = local.api;
    }
  }
  ctx.effect(
    () => ctx.locale.register("dsh-connect", messages),
    "Connect translations",
  );
  const slot = (name, component, options = {}) =>
    ctx.slots.inject(name, () =>
      ctx.slots.register(
        { name, locale: "dsh-connect", ...options, inject: () => ({ api }) },
        component,
      ),
    );
  const { local, desktop: canSwitch } = api.getSnapshot();
  if (!local || canSwitch) {
    slot("sidebar.footer.action", HostEntry, { id: "dsh-connect", order: 10 });
    slot("shell.overlay", Overlay, { id: "dsh-connect" });
  }
  if (local) {
    if (desktop() && npmPackage.startsWith("@")) {
      slot("plugins.bundle.config", Sharing, { key: npmPackage });
      slot("plugins.bundle.activation", Activation, { key: npmPackage });
    } else {
      sharingSettings(ctx, slot);
    }
  } else {
    slot("settings.general.item", ReadingSize, {
      id: "dsh-connect-reading",
      order: 10.5,
    });
    localSlots(ctx, api);
    slot("conversation.hero.frame", Availability, {
      id: "dsh-connect",
      order: 10,
    });
    slot("sidebar.session.row.leading", LocalBadge, {
      id: "dsh-connect",
      order: 1,
    });
    slot("connect.hosts", HostList);
    slot("connect.home", Home);
  }
}
