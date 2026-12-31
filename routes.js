// Shared admission and framing. The relay never receives a device secret.
export async function admission(url, auth, expected, equal) {
  const match = /^\/v1\/(host|join)\/([0-9a-f]{32})$/.exec(
    new URL(url).pathname,
  );
  if (!match) return null;
  if (match[1] === "host") {
    if (
      typeof auth !== "string" ||
      !/^Bearer [0-9a-f]{64}$/.test(auth) ||
      typeof expected !== "string" ||
      !/^[0-9a-f]{64}$/.test(expected)
    )
      return null;
    const d = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(auth.slice(7)),
    );
    const registered = Uint8Array.from(expected.match(/../g), (pair) =>
      parseInt(pair, 16),
    );
    if (!equal(new Uint8Array(d), registered)) return null;
  }
  return { host: match[1] === "host", room: match[2] };
}
export const limits = { clients: 12, wire: 50000, upgrades: 60, period: 60 };
export const relayAssets = {
  "/health": ["application/json", '{"protocol":1}'],
};

// Check before allocating a room. Failed registrations and anonymous joins
// cannot exhaust the budget for a host reconnecting on the same network.
export async function upgrade(url, auth, expected, equal, source, allow) {
  const who = await admission(url, auth, expected, equal);
  const group = !who ? "invalid" : who.host ? "host" : "join";
  if (!(await allow(group + ":" + source))) return { status: 429 };
  return who || { status: 403 };
}

// Self-hosted Node has a single process-local window. Bound the map even
// under address churn. Do not trust client-controlled forwarded IP headers.
export function upgradeLimiter(capacity = 4096, now = Date.now) {
  const counts = new Map();
  let expires = 0;
  return (key) => {
    const time = now();
    if (time >= expires) {
      counts.clear();
      expires = time + limits.period * 1000;
    }
    if (!counts.has(key) && counts.size >= capacity)
      key = key.split(":", 1)[0] + ":overflow";
    const count = counts.get(key) || 0;
    if (count >= limits.upgrades) return false;
    counts.set(key, count + 1);
    return true;
  };
}
export function forward(id, msg, lookup) {
  if (typeof msg !== "string" || msg.length > limits.wire)
    throw Error("bad frame");
  if (id === "host") {
    const dst = lookup(msg.slice(0, 36));
    if (!dst) return;
    if (msg.length === 36) dst.close(4001, "disconnected");
    else dst.send(msg.slice(36));
  } else lookup("host").send(id + msg);
}
// Worker modules load a JSON asset table. Static files are written as
// bytes at build time and the two server implementations send the same bytes.
export function assetBody([, content, , encoding]) {
  if (encoding !== "base64") return content;
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(content);
  return Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
}
export function assetHeaders([type, , hash], params) {
  const cached = hash && params.get("v") === hash;
  const headers = {
    "content-type": type,
    "cache-control": cached
      ? "public, max-age=31536000, immutable"
      : "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
  };
  if (type.startsWith("text/html")) {
    // Do not allow edge optimizations or injected analytics on the pairing page.
    headers["cache-control"] = "no-store, no-transform";
    headers["content-security-policy"] =
      "default-src 'none'; manifest-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; worker-src 'self'; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'none'";
  }
  return headers;
}
