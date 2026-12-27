// Only these published DSH modules may start without a fresh host. We keep
// no serialized manifest, config, permissions or third-party plugin code.
import pins from "./pins.json" with { type: "json" };
import { officialModule } from "./cache.js";
const prefix = "@deepseek-ai/dsh-";
const revision = /^[a-f0-9]{12}$/;
const usesGateway = new Set([
  "api-session-controller",
  "api-workspace-controller",
  "api-remote-access",
  "client-ui-session-status",
]);
const script = (name, rev) =>
  "plugins/??" + prefix + name + "/client.js&rev=" + rev;
const utf8 = new TextEncoder();
async function digest(bytes) {
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    ),
  );
}
// Revision numbers vary by installation. Only store the two cache locators
// for each fixed package, in a fixed order. There are no arbitrary URLs.
export function locate(graph, integrity) {
  const version = graph?.release?.version;
  if (typeof version !== "string" || !Object.hasOwn(pins, version)) return;
  const files = [];
  for (const name of Object.keys(pins[version].modules)) {
    const row = graph.entries.find((entry) => entry.id === prefix + name);
    if (
      !row ||
      row.isolation?.script ||
      !revision.test(row.rev) ||
      row.url !== script(name, row.rev) ||
      !officialModule(row.url, integrity?.[row.url])
    )
      return;
    files.push([row.rev, integrity[row.url]]);
  }
  return { version, files };
}
export function descriptor(data) {
  if (
    typeof data?.version !== "string" ||
    !Object.hasOwn(pins, data.version) ||
    !Array.isArray(data.files)
  )
    return;
  const names = Object.keys(pins[data.version].modules);
  if (names.length !== data.files.length) return;
  const files = [];
  for (let i = 0; i < names.length; i++) {
    const row = data.files[i];
    if (
      !Array.isArray(row) ||
      row.length !== 2 ||
      typeof row[0] !== "string" ||
      !revision.test(row[0]) ||
      typeof row[1] !== "string" ||
      !officialModule(script(names[i], row[0]), row[1])
    )
      return;
    files.push(row);
  }
  return { version: data.version, files };
}
async function inflate(bytes) {
  const max = 3 * 1024 * 1024;
  if (bytes[0] === 0 && bytes.length <= max + 1) return bytes.subarray(1);
  if (bytes[0] !== 1 || bytes.length > max) return;
  const input = new Blob([bytes.subarray(1)])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  let length = 0;
  const parts = [];
  while (true) {
    const { value, done } = await input.read();
    if (done) break;
    length += value.length;
    if (length > max) {
      await input.cancel();
      return;
    }
    parts.push(value);
  }
  const result = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
// The trailer is derived, never trusted. SRI independently checks the entire
// response again at script insertion. No dynamic source evaluation or blob URLs.
export async function approved(name, version, rev, encoded, sri) {
  if (
    typeof name !== "string" ||
    typeof version !== "string" ||
    typeof rev !== "string" ||
    !encoded?.byteLength ||
    !revision.test(rev) ||
    !Object.hasOwn(pins, version) ||
    !Object.hasOwn(pins[version].modules, name)
  )
    return;
  const bytes = await inflate(encoded);
  const url = script(name, rev);
  const trailer = utf8.encode(
    "//# sourceMappingURL=" + url.slice(8).replace(".js&", ".js.map&") + "\n",
  );
  const end = bytes?.length - trailer.length;
  if (!(end > 0) || !trailer.every((v, i) => bytes[end + i] === v)) return;
  const [code, full] = await Promise.all([
    digest(bytes.subarray(0, end)),
    digest(bytes),
  ]);
  const pin = pins[version];
  if (
    (code !== pin.modules[name] && code !== pin.macArm64?.modules[name]) ||
    "sha256-" + full !== sri
  )
    return;
  return bytes.subarray(0, end);
}
// Precompute a single immutable native script after login. This saves
// 21 IDB decryptions, decompressions and Service Worker round trips at
// launch. Its only possible payload is the byte sequence pinned at build
// time. Neither session data nor an installation-specific trailer is code.
const bundleURL = "plugins/connect-initial.js";
// A second paired host may share every script factory in this document.
// Give it an independently encrypted copy of the same verified public code.
// Keep at most one bundle per supported build and no private host data.
const publicBundles = new Map();
// Keep the original npm cache key. The Desktop build has different CSS
// module names. Bind its cache key to the independently pinned whole script.
// Neither a host nor a stored descriptor can supply the executable SRI.
async function builds(data) {
  const pin = pins[data.version];
  const keys = [pin.integrity];
  if (pin.macArm64) keys.push(pin.macArm64.integrity);
  const base = JSON.stringify(data);
  return Promise.all(
    keys.map(async (integrity, i) => ({
      integrity,
      header: utf8.encode(
        await digest(utf8.encode(i ? base + integrity : base)),
      ),
    })),
  );
}
async function combine(cache, trusted, choices, valid) {
  const { version, files } = trusted;
  const pin = pins[version],
    names = Object.keys(pin.modules);
  const bodies = await Promise.all(
    files.map(async ([rev, sri], i) => {
      const bytes = await cache.read(sri, 8000);
      if (valid()) return approved(names[i], version, rev, bytes, sri);
    }),
  );
  if (bodies.some((b) => !b) || !valid()) return;
  const blob = new Blob(bodies);
  if (blob.size > 5 * 1024 * 1024) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Matching individual files is insufficient. Reject graphs that mix
  // modules from different distributions, even at the same release.
  const integrity = "sha256-" + (await digest(bytes));
  const build = choices.find((item) => item.integrity === integrity);
  if (!build || !valid()) return;
  const { header } = build;
  const pack = async () => {
    const packed =
      typeof CompressionStream === "function"
        ? new Uint8Array(
            await new Response(
              blob.stream().pipeThrough(new CompressionStream("gzip")),
            ).arrayBuffer(),
          )
        : null;
    const data = packed ?? bytes;
    const encoded = new Uint8Array(header.length + 1 + data.byteLength);
    encoded.set(header);
    encoded[header.length] = packed ? 1 : 0;
    encoded.set(data, header.length + 1);
    if (!valid()) return;
    publicBundles.set(integrity, encoded);
    await cache.write("profile", encoded, valid);
  };
  void pack().catch(() => {});
  return { integrity, payload: { body: bytes, zip: false } };
}
export async function nativeCore(
  cache,
  data,
  valid = () => true,
  prepare = false,
  prefetched,
) {
  const trusted = descriptor(data);
  if (!trusted) return;
  const { version, files } = trusted;
  const [choices, stored] = await Promise.all([
    builds(trusted),
    prefetched ?? cache.read("profile", 8000),
  ]);
  if (!valid()) return;
  function match(bytes, { header, integrity }) {
    const at = header.length;
    if (
      !bytes ||
      bytes.length <= at + 1 ||
      bytes[at] >= 2 ||
      !header.every((v, i) => v === bytes[i])
    )
      return;
    return {
      integrity,
      payload: { body: bytes.subarray(at + 1), zip: !!bytes[at] },
      remember: () => publicBundles.set(integrity, bytes),
    };
  }
  let build;
  for (const choice of choices) {
    build = match(stored, choice);
    if (build) break;
    const shared = publicBundles.get(choice.integrity);
    build = match(shared, choice);
    if (build) {
      void cache.write("profile", shared, valid);
      break;
    }
  }
  build ??= await combine(cache, trusted, choices, valid);
  if (!build || !valid() || prepare) return;
  const pin = pins[version];
  const integrity = { [bundleURL]: build.integrity };
  const entries = Object.keys(pin.modules).map((name, i) => {
    const [rev, sri] = files[i];
    const id = prefix + name,
      url = script(name, rev);
    integrity[url] = sri;
    const external = usesGateway.has(name)
      ? [prefix + "api-gateway/client"]
      : [];
    return { id, url, rev, inject: [], external };
  });
  return {
    entries,
    integrity,
    url: bundleURL,
    payload: build.payload,
    version,
    remember: () => build.remember?.(),
  };
}
export function serve(core, event) {
  const data = event.data;
  const port = event.ports[0];
  if (
    !core?.payload ||
    !port ||
    data.path !== "/" + core.url ||
    data.destination !== "script" ||
    data.method !== "GET"
  )
    return false;
  port.postMessage({
    status: 200,
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "no-store",
    },
    ...core.payload,
  });
  port.close();
  return true;
}
export function compatibleCore(core, graph, integrity) {
  return (
    core.version === graph.release.version &&
    core.entries.every((row) =>
      graph.entries.some(
        (m) =>
          m.id === row.id &&
          m.rev === row.rev &&
          m.url === row.url &&
          !m.isolation?.script &&
          integrity[row.url] === core.integrity[row.url],
      ),
    )
  );
}
