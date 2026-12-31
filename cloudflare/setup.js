import html from "./setup.html?raw";
import client from "./client.js?raw";
import config from "../ui/config.js?raw";

// The button cannot ask for a secret during cf project creation. Only the
// Worker owner can set CONNECT_SETUP in Cloudflare. No HTTP request can claim,
// rotate or persist a registration. CLI deployments keep their original hash.
export function workerSettings(env, hasWeb) {
  // Only a fresh installation may show the setup wizard. A broken or
  // conflicting deployment needs repair, not another registration key.
  if (!env.HOST_HASH && !env.CONNECT_SETUP) return null;
  if (env.HOST_HASH) {
    if (env.CONNECT_SETUP || !/^[a-f0-9]{64}$/.test(env.HOST_HASH))
      return false;
    return { hash: env.HOST_HASH, web: hasWeb };
  }
  const match = /^(web|relay):([a-f0-9]{64})$/.exec(env.CONNECT_SETUP || "");
  if (!match || (match[1] === "web" && !hasWeb)) return false;
  return { hash: match[2], web: match[1] === "web", setup: env.CONNECT_SETUP };
}

const headers = {
  "cache-control": "no-store, no-transform",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
  "cross-origin-opener-policy": "same-origin",
};
const empty = (status) => new Response(null, { status, headers });
const file = (body, type, status = 200) =>
  new Response(body, {
    status,
    headers: { ...headers, "content-type": type + "; charset=utf-8" },
  });

export async function setupResponse(req, url, settings, hasWeb) {
  if (req.headers.has("Upgrade")) return empty(403);
  // A read-only check from the original tab, after the dashboard redeploy.
  // The proof is a digest of the setup string. Never send a key to this URL.
  if (url.pathname === "/_setup/check") {
    const proof = req.headers.get("x-connect-check");
    if (req.method !== "HEAD" || !settings?.setup || !proof) return empty(404);
    const bytes = new TextEncoder().encode(settings.setup);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return empty(proof === digest.toHex() ? 204 : 404);
  }
  if (settings || req.method !== "GET") return empty(404);
  if (settings === false)
    return file(
      "Check the Worker configuration and deployment mode. 请检查 Worker 配置和部署模式。",
      "text/plain",
      503,
    );
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    return file(
      "Open the production HTTPS address. 请打开正式站点的 HTTPS 地址。",
      "text/plain",
      400,
    );
  switch (url.pathname) {
    case "/":
      return file(html.replace("__HAS_WEB__", String(hasWeb)), "text/html");
    case "/_setup/client.js":
      return file(client, "text/javascript");
    case "/_setup/config.js":
      return file(config, "text/javascript");
    default:
      return empty(404);
  }
}
