import { useSyncExternalStore } from "react";
import {
  Tooltip,
  IconChevronDownOutlineRegular,
} from "@deepseek-ai/dsh-client-ui-primitives/client";
import "./connect.css";

export function Device({ size = 18 }) {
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
export function HostEntry({ api, wide, t }) {
  const { current, phase, preview } = useSyncExternalStore(
    api.subscribe,
    api.getSnapshot,
  );
  const connected = phase === "connected";
  const name =
    (connected || preview || phase === "recovering") && current?.name;
  const title = name ? t("switchHost", { name }) : t("hosts");
  return (
    <Tooltip label={title} disabled={!!wide && !name} side="right">
      <button
        type="button"
        data-connect-trigger="sidebar"
        aria-haspopup="dialog"
        aria-label={title}
        className={"dsc-trigger" + (wide ? " dsc-wide" : "")}
        onClick={api.open}
      >
        <span className="dsc-device">
          <Device />
          {connected && <i />}
        </span>
        {wide && (
          <>
            <span className="dsc-name">{name || t("hosts")}</span>
            <IconChevronDownOutlineRegular size={12} />
          </>
        )}
      </button>
    </Tooltip>
  );
}
