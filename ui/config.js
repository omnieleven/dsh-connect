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

// Compare the actual WebSocket origins. Keep an explicit pin distinct from
// "follow Web" in storage, even when both currently reach the same service.
export function relayOrigin(value) {
  const u = new URL(endpoint(value));
  u.protocol = ["https:", "wss:"].includes(u.protocol) ? "wss:" : "ws:";
  return u.origin;
}

export function connectionPlan(current, input) {
  const url = endpoint(input.url, "web");
  const relay =
    input.relay === "" || input.relay === undefined
      ? ""
      : endpoint(input.relay);
  const target = relayOrigin(relay || url);
  return {
    url,
    relay,
    target,
    webChanged: !!current && url !== endpoint(current.url, "web"),
    relayChanged:
      !!current && target !== relayOrigin(current.relay || current.url),
  };
}
export function validate(o, kind = "invite") {
  if (
    !validKey(o.host) ||
    typeof o.room !== "string" ||
    !/^[a-f0-9]{32}$/.test(o.room) ||
    typeof o.name !== "string" ||
    !o.name.trim() ||
    o.name.length > 100
  )
    throw Error("invalid host");
  const result = {
    host: o.host,
    room: o.room,
    name: o.name,
    relay: endpoint(o.relay),
  };
  if (o.direct) result.direct = endpoint(o.direct, "direct");
  if (kind === "invite") {
    if (!validKey(o.invite)) throw Error("invalid invite");
    result.invite = o.invite;
  } else if (kind === "device") {
    if (!validKey(o.device) || !validKey(o.secret))
      throw Error("invalid device");
    Object.assign(result, { device: o.device, secret: o.secret });
  }
  return result;
}
export function parseInvitation(fragment) {
  if (!/^[\w-]{1,5000}$/.test(fragment)) throw Error("invalid invitation");
  const raw = Uint8Array.from(
    atob(fragment.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  return validate(
    JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(raw)),
  );
}
