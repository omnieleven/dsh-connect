const validKey = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function endpoint(value, kind = "relay") {
  if (typeof value !== "string" || !value || value.length > 1024)
    throw Error("invalid address");
  const u = new URL(value);
  const protocol = u.protocol;
  const tls = protocol === "https:" || protocol === "wss:";
  const loopback = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (
    (!tls && !(loopback && ["http:", "ws:"].includes(protocol))) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    (kind === "web" && !["http:", "https:"].includes(protocol)) ||
    (kind !== "direct" && u.pathname !== "/")
  )
    throw Error("expected a secure endpoint");
  return kind === "direct" ? u.href : u.origin;
}

// This is a distinct Desktop transport, never a relaxation of Web's URL
// policy. A LAN offer only names a literal private IPv4 address and a high
// port. It cannot specify a scheme, a DNS host, credentials or a request path.
export function privateAddress(value) {
  if (typeof value !== "string" || value.length > 15) return false;
  const parts = value.split(".");
  if (
    parts.length !== 4 ||
    parts.some((p) => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255)
  )
    return false;
  const [a, b] = parts.map(Number);
  return (
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
}
export function lanEndpoint(value) {
  const { address, port } = value ?? {};
  if (
    !privateAddress(address) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535
  )
    throw Error("invalid lan endpoint");
  return { address, port };
}

// An explicit null is a host with no relay. Missing and empty fields in
// legacy profiles still refer to the original Web origin.
export function relayAddress(cfg) {
  if (cfg.relay === null) return null;
  return cfg.relay === undefined || cfg.relay === ""
    ? endpoint(cfg.url, "web")
    : endpoint(cfg.relay);
}
export function webAddress(value = "") {
  return value === "" ? "" : endpoint(value, "web");
}
export function relayOrigin(value) {
  if (value === null) return null;
  const u = new URL(endpoint(value));
  u.protocol = ["https:", "wss:"].includes(u.protocol) ? "wss:" : "ws:";
  return u.origin;
}
export function connectionPlan(current, input) {
  const url = webAddress(input.url);
  const relay = current && input.relay === null ? null : endpoint(input.relay);
  const target = relayOrigin(relay);
  return {
    url,
    relay,
    target,
    webChanged: !!current && url !== webAddress(current.url),
    relayChanged: !!current && target !== relayOrigin(relayAddress(current)),
  };
}
export function validate(o, kind = "invite") {
  if (
    !validKey(o.host) ||
    typeof o.room !== "string" ||
    !/^[a-f0-9]{32}$/.test(o.room) ||
    typeof o.name !== "string" ||
    !o.name.trim() ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(o.name) ||
    o.name.length > 100
  )
    throw Error("invalid host");
  const result = {
    host: o.host,
    room: o.room,
    name: o.name,
    relay: o.relay === null ? null : endpoint(o.relay),
  };
  if (o.direct) result.direct = endpoint(o.direct, "direct");
  if (o.lan !== undefined) result.lan = lanEndpoint(o.lan);
  if (!result.relay && !result.direct && !result.lan && kind !== "identity")
    throw Error("no route");
  if (kind === "invite") {
    if (!validKey(o.invite)) throw Error("invalid invite");
    result.invite = o.invite;
    if (o.canUpdate === 1) result.canUpdate = 1;
  } else if (kind === "device") {
    if (!validKey(o.device) || !validKey(o.secret))
      throw Error("invalid device");
    Object.assign(result, { device: o.device, secret: o.secret });
  }
  return result;
}
function decode(fragment) {
  if (!/^[\w-]{1,5000}$/.test(fragment)) throw Error("invalid code");
  const raw = Uint8Array.from(
    atob(fragment.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  return JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(raw));
}
export function parseInvitation(fragment) {
  const value = decode(fragment);
  if (value?.type === "relay-registration") throw Error("not an invitation");
  return validate(value);
}

// Owner provisioning and one-use invites have separate prefixes and schemas.
// Never put this credential in an HTTP URL, an invitation, or client storage.
export const relayPrefix = "dsh-relay:";
export function parseRelayCode(text) {
  if (!text.startsWith(relayPrefix)) throw Error("invalid relay code");
  const value = decode(text.slice(relayPrefix.length));
  if (
    value?.type !== "relay-registration" ||
    !validKey(value.token) ||
    Object.keys(value).some(
      (k) => !["type", "relay", "token", "url"].includes(k),
    )
  )
    throw Error("invalid relay code");
  return {
    relay: endpoint(value.relay),
    token: value.token,
    url: webAddress(value.url),
  };
}
