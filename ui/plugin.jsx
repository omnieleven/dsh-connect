// One DSH client plugin. All visible controls are occupants of the host's
// Slots and use the React + UI primitives provided by that DSH generation.
import { useEffect, useState, useSyncExternalStore, useRef } from "react";
import {
  Button,
  Modal,
  Tooltip,
  IconChevronDownOutlineRegular,
  IconPlusOutlineRegular,
  IconCopyOutlineRegular,
  IconCheckOutlineRegular,
  IconRefreshOutlineRegular,
  IconLinkOutlineRegular,
} from "@deepseek-ai/dsh-client-ui-primitives/client";
import { createModel, modes, previewModes, readingSizes } from "./model.js";
import { messages } from "./messages.js";
import { connectionPlan } from "./config.js";
import "./connect.css";
export const inject = ["slots", "locale"];
const useConnect = (api) =>
  useSyncExternalStore(api.subscribe, api.getSnapshot);
const fp = (key) => key?.slice(0, 16);
const server = (url) => new URL(url).host;
function Device({ size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2.5" y="4" width="19" height="13.5" rx="2.4" />
      <path d="M12 17.5V21M8 21h8M3 14h18" />
    </svg>
  );
}
function HostEntry({ api, wide, hero, t }) {
  const { current, local, phase, preview } = useConnect(api);
  const connected = phase === "connected";
  const title = connected
    ? t("switchHost", { name: current.name })
    : local
      ? t("hostDevices")
      : t("manageHosts");
  return (
    <Tooltip label={title} disabled={!!wide} side={hero ? "top" : "right"}>
      <button
        type="button"
        data-connect-trigger={hero ? "hero" : "sidebar"}
        aria-label={title}
        className={
          "dsc-trigger" + (wide ? " dsc-wide" : "") + (hero ? " dsc-chip" : "")
        }
        onClick={api.open}
      >
        <span className="dsc-device">
          <Device size={hero ? 16 : 18} />
          {connected && <i />}
        </span>
        {(wide || hero) && (
          <span className="dsc-name">
            {connected || preview
              ? current.name
              : local
                ? t("hostDevices")
                : t("manageHosts")}
          </span>
        )}
        {(wide || hero) && <IconChevronDownOutlineRegular size={12} />}
      </button>
    </Tooltip>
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
          {t("myHosts")}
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
  return (
    <section
      className="dsc-entry"
      data-phase={phase}
      aria-label={t("connection")}
    >
      <div className="dsc-home-row">
        <button
          id="dsc-start"
          aria-haspopup="dialog"
          onClick={api.open}
          disabled={blocked || busy}
        >
          <Device size={16} />
          <span>
            {busy ? current.name : has ? t("chooseHost") : t("addHost")}
          </span>
          {!busy && <IconChevronDownOutlineRegular size={12} />}
        </button>
        <Language language={language} t={t} />
      </div>
      <button
        type="button"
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
          ) : has ? (
            <>
              <Device size={16} />
              {t("myHosts")}
            </>
          ) : (
            <>
              <IconLinkOutlineRegular size={16} />
              {t("useInvite")}
            </>
          )}
        </span>
      </button>
    </section>
  );
}
function HostList({ api, wide, t }) {
  const { hosts, phase } = useConnect(api);
  if (!wide) return null;
  return (
    <div className="dsc-side-list">
      <div className="dsc-row">
        <span>{t("myHosts")}</span>
        <Button size="sm" aria-label={t("manageHosts")} onClick={api.open}>
          <IconPlusOutlineRegular size={16} />
        </Button>
      </div>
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
      {!hosts.length && (
        <button onClick={api.open} className="dsc-trigger dsc-wide">
          <IconLinkOutlineRegular size={16} />
          {t("pairHost")}
        </button>
      )}
    </div>
  );
}
function Selector({ api, state, t }) {
  return (
    <label className="dsc-row dsc-select">
      {t("mode")}
      <select
        disabled={state.blocked}
        aria-label={t("mode")}
        value={state.mode}
        onChange={(e) => api.mode(e.target.value)}
      >
        {modes.map((id) => (
          <option key={id} value={id}>
            {t("mode." + id)}
          </option>
        ))}
      </select>
    </label>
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
function Review({ state, api, origin, t }) {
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
        <dt>{t("relay")}</dt>
        <dd>{server(review.relay)}</dd>
        {review.direct && (
          <>
            <dt>{t("direct")}</dt>
            <dd>{server(review.direct)}</dd>
          </>
        )}
      </dl>
      <p>
        {t("verifyHost")}
        {state.current && <> {t("switchWarning")}</>}
      </p>
      {state.message === "saveMode" && (
        <small role="alert">{t("saveMode")}</small>
      )}
      <InstallHint state={state} t={t} />
      <Selector api={api} state={state} t={t} />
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
          disabled={state.blocked || (state.local && !origin)}
          onClick={() => {
            if (first && nextMode) {
              api.previewMode(nextMode);
              if (api.getSnapshot().previewMode !== nextMode) return;
            }
            api.accept(origin);
          }}
        >
          {state.local ? t("continueWeb") : t("pair")}
        </Button>
      </div>
    </div>
  );
}
function Hosts({ api, state, origin, t }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState(null);
  const pair = adding || !state.hosts.length;
  function submit(e) {
    e.preventDefault();
    try {
      api.inspect(text);
      setText("");
      setError("");
    } catch {
      setError("invalidLink");
    }
  }
  if (state.review)
    return <Review state={state} api={api} origin={origin} t={t} />;
  const selected = state.hosts.find((item) => item.host === action?.id);
  if (selected) {
    const { kind } = action;
    const prompt =
      kind === "remove"
        ? state.local
          ? t("removeShortcut")
          : t("removeHint")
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
              if (kind === "switch") api.choose(selected.host, origin);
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
        state.message !== "networkLost" &&
        !state.local &&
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
            {state.hosts.map((item) => {
              const active = online && item.host === state.current.host;
              return (
                <div key={item.host} className="dsc-item" data-active={active}>
                  <button
                    type="button"
                    className="dsc-choose"
                    disabled={active || (state.local && !origin)}
                    onClick={() =>
                      online
                        ? setAction({ kind: "switch", id: item.host })
                        : api.choose(item.host, origin)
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
                          : server(item.relay) +
                            " · " +
                            fp(item.host).slice(0, 8)}
                      </small>
                    </span>
                  </button>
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
                </div>
              );
            })}
          </div>
          <Button
            className="dsc-add"
            variant="outline"
            icon={<IconPlusOutlineRegular size={16} />}
            onClick={() => setAdding(true)}
          >
            {t("addHost")}
          </Button>
        </>
      )}
      {pair && (
        <form className="dsc-stack" onSubmit={submit}>
          <p>{t("pairHelp")}</p>
          <InstallHint state={state} t={t} />
          <textarea
            data-modal-autofocus=""
            autoComplete="off"
            aria-label={t("inviteLink")}
            rows={3}
            spellCheck={false}
            maxLength={6000}
            value={text}
            onChange={(e) => {
              setError("");
              setText(e.target.value);
            }}
            placeholder={t("invitePlaceholder")}
          />
          {error && <small role="alert">{t(error)}</small>}
          <div className="dsc-actions">
            {adding && (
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
      <Selector api={api} state={state} t={t} />
      <small>{online ? t("modeNext") : t("hint." + state.mode)}</small>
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
      {state.local && <small>{t(state.message || "shortcut")}</small>}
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

// All three Desktop entry points share this form. A secret exists only in
// the uncontrolled password input and the request to the local owner route.
function ConnectionSettings({ data, load, busy, t }) {
  const { host, connection } = data;
  const existing = !!host;
  const managed = connection?.managed;
  const secret = useRef(null);
  const operation = useRef(null);
  const target = useRef(null);
  const [name, setName] = useState(host?.name || "DSH");
  const [url, setUrl] = useState(host?.url || "");
  const [relay, setRelay] = useState(connection?.relay || "");
  const [newKey, setNewKey] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState(data.error);
  const [notice, setNotice] = useState(data.notice);
  const fields = { name: name.trim(), url: url.trim(), relay: relay.trim() };
  let plan;
  try {
    plan = connectionPlan(host, fields);
  } catch {}
  const required = !existing || plan?.relayChanged;
  const changed =
    !existing ||
    newKey ||
    fields.name !== host.name ||
    fields.url !== host.url ||
    fields.relay !== connection.relay;
  const confirm = required || plan?.webChanged || newKey;
  const locked = busy || review || managed;
  function clearKey() {
    if (secret.current) secret.current.value = "";
    setNewKey(false);
  }
  function edit() {
    setError("");
    setNotice("");
  }
  function address(set, value) {
    edit();
    if (secret.current?.value) {
      clearKey();
      setNotice("keyCleared");
    }
    set(value);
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
  useEffect(() => cancelPending, []);
  useEffect(() => {
    if (review && target.current) {
      target.current.focus({ preventScroll: true });
      target.current.scrollIntoView({ block: "nearest" });
    }
  }, [review]);
  function reset() {
    if (busy) return cancelPending();
    clearKey();
    setReview(false);
    setName(host?.name || "DSH");
    setUrl(host?.url || "");
    setRelay(connection?.relay || "");
    edit();
  }
  async function save(event) {
    event.preventDefault();
    if (busy || operation.current || managed || !changed) return;
    edit();
    const token = secret.current.value.trim();
    if (
      !plan ||
      !fields.name ||
      (required && !token) ||
      (token && !/^[a-f0-9]{64}$/.test(token))
    ) {
      clearKey();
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
    } finally {
      operation.current = null;
    }
  }
  return (
    <form
      className="dsc-stack dsc-setup"
      data-connect-setup={existing ? undefined : "desktop"}
      data-connect-connection={existing ? "desktop" : undefined}
      onSubmit={(event) => (review ? event.preventDefault() : save(event))}
      autoComplete="off"
      aria-busy={busy}
    >
      <div>
        <strong>{t(existing ? "connectionSettings" : "setupTitle")}</strong>
        {!existing && (
          <p>
            {t("setupIntro")}{" "}
            <a
              href={"https://github.com/" + npmPackage.slice(1) + "#readme"}
              target="_blank"
              rel="noreferrer"
            >
              {t("deployGuide")} ↗︎
            </a>
          </p>
        )}
      </div>
      <div className="dsc-fields">
        <label>
          {t("setupName")}
          <input
            required
            maxLength={100}
            value={name}
            disabled={locked}
            onChange={(e) => {
              edit();
              setName(e.target.value);
            }}
          />
        </label>
        <label>
          {t("setupUrl")}
          <input
            type="url"
            inputMode="url"
            required
            maxLength={1024}
            spellCheck={false}
            autoCapitalize="none"
            placeholder="https://app.example.org"
            value={url}
            disabled={locked}
            onChange={(e) => address(setUrl, e.target.value)}
          />
        </label>
        <label>
          {t("setupRelay")}
          <input
            type="url"
            inputMode="url"
            maxLength={1024}
            spellCheck={false}
            autoCapitalize="none"
            placeholder={t("sameSite")}
            value={relay}
            disabled={locked}
            onChange={(e) => address(setRelay, e.target.value)}
          />
        </label>
        {!managed && (
          <label>
            {t(required ? "setupToken" : "changeToken")}
            <input
              ref={secret}
              type="password"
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
          </label>
        )}
      </div>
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
                <dt>{t("setupUrl")}</dt>
                <dd>
                  <bdi>{plan.url}</bdi>
                </dd>
                <dt>{t("relayTarget")}</dt>
                <dd>
                  <bdi>{plan.target}</bdi>
                </dd>
              </dl>
              {plan.webChanged && <p>{t("webChange")}</p>}
              {plan.relayChanged && <p>{t("relayChange")}</p>}
              {existing && !plan.relayChanged && <p>{t("sameRelay")}</p>}
              {newKey && <p>{t("privateToken")}</p>}
            </div>
          ) : (
            <div>
              {plan && (
                <small data-connect-target="">
                  {t(plan.relay ? "relayTarget" : "followWeb")} ·{" "}
                  <bdi>{plan.target}</bdi>
                </small>
              )}
              <small>
                {t(
                  !existing
                    ? "privateToken"
                    : required
                      ? "newKeyRequired"
                      : "existingKey",
                )}
              </small>
            </div>
          )}
          {error && <p role="alert">{t(error)}</p>}
          <div className="dsc-row">
            {notice && <small role="status">{t(notice)}</small>}
            {!existing && !review && !busy && (
              <details>
                <summary>{t("reuseHost")}</summary>
                <small>{t("existingHost")}</small>
              </details>
            )}
            {((existing && changed) ||
              review ||
              operation.current ||
              error) && (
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
                disabled={!changed || busy}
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
        </>
      )}
    </form>
  );
}
function Owner({ data, load, busy, t }) {
  const [copied, setCopied] = useState(false);
  const [revoke, setRevoke] = useState("");
  if (!data) return busy ? <p role="status">{t("loadingHost")}</p> : null;
  if (data.setup && (data.setup !== "newHost" || !desktop()))
    return (
      <div className="dsc-stack" data-connect-setup="manual">
        <strong>{t("setupTitle")}</strong>
        <p role="status">
          {t(data.setup === "newHost" ? "setupCLI" : data.setup)}
        </p>
        <small>{t("existingHost")}</small>
      </div>
    );
  const settings = (data.setup || (desktop() && data.connection)) && (
    <ConnectionSettings
      key={data.connection?.revision || "new"}
      data={data}
      load={load}
      busy={busy}
      t={t}
    />
  );
  if (data.setup) return settings;
  const { invite, pending, host, online, devices } = data;
  return (
    <div className="dsc-stack">
      <div className="dsc-identity">
        <Device size={22} />
        <strong>{host.name}</strong>
      </div>
      <dl className="dsc-facts">
        <dt>{t("fingerprint")}</dt>
        <dd>
          <code>{fp(host.publicKey)}</code>
        </dd>
        <dt>{t(online ? "online" : "offline")}</dt>
        <dd>
          {data.connection?.managed
            ? t("environmentRelay")
            : server(host.relay)}
        </dd>
      </dl>
      <div className="dsc-row">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            setCopied(false);
            load({ "x-issue-invite": "1" });
          }}
        >
          {pending ? t("regenerate") : t("generate")}
        </Button>
        <a href={host.url} rel="noreferrer" target="_blank">
          {t("openWeb")} ↗
        </a>
      </div>
      {settings && !pending && Object.keys(devices).length > 0 && (
        <details className="dsc-phone-help" open={data.moved || undefined}>
          <summary>{t("updatePhone")}</summary>
          <small>{t("pairAfterMove")}</small>
        </details>
      )}
      {pending && (
        <div className="dsc-qr">
          {invite && (
            <>
              <img src={invite.png} alt={t("qr")} />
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
                    : t("copy")}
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
      {settings}
      <div className="dsc-row">
        <strong>{t("authorized")}</strong>
        <Button
          size="sm"
          disabled={busy}
          aria-label={t("refresh")}
          onClick={() => load()}
        >
          <IconRefreshOutlineRegular size={16} />
        </Button>
      </div>
      {!Object.keys(devices).length && <small>{t("noDevices")}</small>}
      {Object.entries(devices).map(([id, d]) => (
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
    </div>
  );
}
// The sidebar dialog can open on top of Plugins or Settings. Invalidate
// sibling panels after a mutation, without sharing a secret or an invite QR.
const localPanels = new Map();
function Settings({ api, embedded = false, t }) {
  const state = useConnect(api);
  const [owner, setOwner] = useState(state.local);
  const [data, setData] = useState(null);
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
          const r = await fetch("/__connect", {
            method: "POST",
            headers: { "x-connect-local": "1", ...headers },
            body,
            cache: "no-store",
            redirect: "error",
          });
          if (!r.ok)
            throw Error(
              [401, 403].includes(r.status) ? "ownerLogin" : "hostUnavailable",
            );
          result = await r.json();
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
      if (!result.error && Object.keys(headers).length)
        for (const [panel, refresh] of localPanels)
          if (panel !== seq) refresh();
      if (seq.current === id) {
        const move =
          !result.error &&
          headers["x-connect-update"] &&
          data?.host &&
          result.host &&
          connectionPlan(data.host, result.host);
        setData((before) => ({
          ...result,
          moved: move && (move.relayChanged || move.webChanged),
          notice:
            !result.error &&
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
      return result;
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
    if (!state.local) return;
    localPanels.set(seq, () => load({}, true));
    load();
    return () => {
      localPanels.delete(seq);
      seq.current++;
    };
  }, [state.local]);
  useEffect(() => {
    if (!owner || !data?.host || busy) return;
    if (!data.pending) {
      if (data.online) return;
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
  }, [data, owner, busy]);
  useEffect(
    () => () => {
      if (embedded && api.getSnapshot().review && !api.getSnapshot().open)
        api.cancel();
    },
    [api, embedded],
  );
  return (
    <div className="dsc-settings" data-connect-settings="">
      {embedded && <h2>DSH Connect</h2>}
      {state.local && data?.host && (
        <div className="dsc-tabs">
          <button
            type="button"
            aria-pressed={!owner}
            onClick={() => {
              api.cancel();
              setOwner(false);
            }}
          >
            {t("myHosts")}
          </button>
          <button
            type="button"
            aria-pressed={owner}
            onClick={() => {
              api.cancel();
              if (!owner) load();
              setOwner(true);
            }}
          >
            {t("localAccess")}
          </button>
        </div>
      )}
      {error && (
        <div className="dsc-stack">
          <p role="alert">{t(error)}</p>
          <Button onClick={() => load()}>{t("refresh")}</Button>
        </div>
      )}
      {owner || data?.setup ? (
        <Owner data={data} busy={busy} load={load} t={t} />
      ) : (
        <Hosts api={api} state={state} origin={data?.host?.url} t={t} />
      )}
    </div>
  );
}
function Overlay({ api, t }) {
  const state = useConnect(api);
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
          {t("myHosts")}
        </button>
      </div>
    );
  if (!state.open) return null;
  return (
    <Modal
      open
      title={
        state.review
          ? t("confirmHost")
          : state.local
            ? t("hostDevices")
            : t("myHosts")
      }
      closeLabel={t("close")}
      onClose={api.hide}
      className="dsc-modal"
      contentClassName="dsc-scroll"
    >
      <Settings api={api} t={t} />
    </Modal>
  );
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
    const local = createModel({ local: true, storage });
    local.boot();
    api = local.api;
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
  slot("sidebar.footer.action", HostEntry, { id: "dsh-connect", order: 10 });
  slot("conversation.hero.options", (props) => <HostEntry {...props} hero />, {
    id: "dsh-connect",
    order: 10,
  });
  slot("shell.overlay", Overlay, { id: "dsh-connect" });
  if (npmPackage.startsWith("@")) {
    slot("plugins.bundle.config", Settings, { key: npmPackage });
    if (api.getSnapshot().local)
      slot("plugins.bundle.activation", Activation, { key: npmPackage });
  }
  slot("settings.section", (props) => <Settings {...props} embedded />, {
    id: "dsh-connect",
    label: () => "DSH Connect",
    order: 26,
  });
  slot("settings.section.icon", ({ size }) => <Device size={size} />, {
    id: "dsh-connect",
  });
  if (!api.getSnapshot().local) {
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
  }
  slot("connect.hosts", HostList);
  slot("connect.home", Home);
}
