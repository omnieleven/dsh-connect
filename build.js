import { assetHeaders, assetBody, relayAssets } from "./routes.js";
import { dshRange, nativeAssets } from "./scripts/native.js";
import { build } from "esbuild";
import fs from "node:fs";
import { createHash } from "node:crypto";
const bundle = await build({
  entryPoints: ["web/client.js"],
  define: {
    __CONNECT_DSH_RANGE__: dshRange,
    __CONNECT_RELEASE__: JSON.stringify(
      JSON.parse(fs.readFileSync("package.json", "utf8")).version,
    ),
  },
  loader: { ".css": "text", ".html": "text" },
  bundle: true,
  minify: true,
  write: false,
  platform: "browser",
});
const js = "text/javascript; charset=utf-8";
const get = (p) => fs.readFileSync("web/" + p, "utf8");
const assets = {
  ...(await nativeAssets()),
  "/": ["text/html; charset=utf-8", get("index.html")],
  "/client.js": [js, bundle.outputFiles[0].text],
  "/licenses.txt": [
    "text/plain; charset=utf-8",
    fs.readFileSync("LICENSE", "utf8") +
      "\n" +
      fs.readFileSync("THIRD_PARTY_NOTICES.txt", "utf8"),
  ],
  ...relayAssets,
};
// Static file hosts may ignore _headers. Mirror the same policy in the
// document, except for directives that require a real response header.
const policy = assetHeaders(assets["/"], new URLSearchParams())[
  "content-security-policy"
].replace("; frame-ancestors 'none'", "");
assets["/"][1] = assets["/"][1].replace("__CONNECT_CSP__", policy);
// Keep HTML and the Service Worker fresh. Only content-addressed public
// resources are cacheable, never a tunnel request or a device key.
for (const route of [
  "/client.js",
  "/dsh.js",
  "/dsh.css",
  "/shell.js",
  "/favicon.svg",
  "/favicon-dark.svg",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
]) {
  const item = assets[route];
  const hash =
    item[2] || createHash("sha256").update(item[1]).digest("hex").slice(0, 20);
  item[2] = hash;
  const path = JSON.stringify("." + route);
  if (!assets["/"][1].includes(path))
    throw Error("Missing asset in entry point: " + route);
  const integrity = /\.(js|css)$/.test(route)
    ? ' integrity="sha256-' +
      createHash("sha256").update(assetBody(item)).digest("base64") +
      '"'
    : "";
  assets["/"][1] = assets["/"][1].replaceAll(
    path,
    JSON.stringify("." + route + "?v=" + hash) + integrity,
  );
}
// Only these public, versioned bootstrap resources can be used for an
// offline launch. The fallback document is compiled, never a navigation
// response, so an invitation, session URL or server header cannot leak in.
const entry = assets["/"][1];
// The optional public entry uses the same integrity-checked resources. Keep
// the four large DSH files inert until the visitor enters the workspace.
const welcomeScript = (
  await build({
    entryPoints: ["web/welcome.js"],
    bundle: true,
    minify: true,
    write: false,
    platform: "browser",
  })
).outputFiles[0].text;
const bootstrapHash = createHash("sha256")
  .update(welcomeScript)
  .digest("base64");
const css = entry.indexOf('<link rel="stylesheet"');
const end = entry.indexOf("</head>");
if (css < 0 || end < css || /<\/script/i.test(welcomeScript))
  throw Error("Unexpected public entry point");
const welcome =
  entry
    .slice(0, css)
    .replace(
      "script-src 'self'",
      "script-src 'self' 'sha256-" + bootstrapHash + "'",
    )
    .replace("<title>DeepSeek Harness</title>", "<title>DSH Connect</title>") +
  '<style id="welcome-style">' +
  get("welcome.css") +
  "</style>\n" +
  entry.slice(end).replace(
    "</body>",
    () =>
      '<template id="welcome-resources">' +
      entry.slice(css, end) +
      "</template>\n" +
      get("welcome.html")
        .replace("__CONNECT_ARTWORK__", () => get("devices.svg"))
        .replaceAll(
          "__CONNECT_VERSION__",
          JSON.parse(fs.readFileSync("package.json")).version,
        ) +
      "<script>" +
      welcomeScript +
      "</script></body>",
  );
const fallback = {
  html: entry,
  headers: assetHeaders(assets["/"], new URLSearchParams()),
  id: createHash("sha256").update(entry).digest("hex").slice(0, 20),
  files: Object.entries(assets)
    .filter(([url, file]) => file[2] && /\.(js|css)$/.test(url))
    .map(([url, file]) => [
      url + "?v=" + file[2],
      "sha256-" + createHash("sha256").update(assetBody(file)).digest("base64"),
      Buffer.byteLength(assetBody(file)),
    ]),
};
const worker = await build({
  entryPoints: ["web/sw.js"],
  define: { __CONNECT_APP__: JSON.stringify(fallback) },
  bundle: true,
  minify: true,
  write: false,
});
assets["/connect-sw.js"] = [js, worker.outputFiles[0].text];
fs.mkdirSync("dist", { recursive: true });
// Remove obsolete artifacts produced by the previous Web adapter.
for (const old of ["dist/public/app/sw.js", "dist/public/bridge.js"])
  if (fs.existsSync(old)) fs.unlinkSync(old);
fs.writeFileSync("dist/assets.json", JSON.stringify(assets));
for (const [route, item] of Object.entries(assets)) {
  const file = "dist/public" + (route === "/" ? "/index.html" : route);
  fs.mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  fs.writeFileSync(file, assetBody(item));
}
// Cloudflare Pages can apply the same headers to the standalone client.
const headers = Object.entries(assetHeaders(assets["/"], new URLSearchParams()))
  .filter(([key]) => key !== "content-type")
  .map(([key, value]) => "  " + key + ": " + value)
  .join("\n");
fs.writeFileSync(
  "dist/public/_headers",
  [
    "/",
    headers,
    "/index.html",
    headers,
    "/connect-sw.js",
    "  Cache-Control: no-store",
    "",
  ].join("\n"),
);
fs.writeFileSync("dist/public/.nojekyll", "");
// Static hosting only. The self-hosted relay and the offline shell always
// use the original direct entry and never depend on the introduction.
fs.writeFileSync("dist/public/welcome.html", welcome);
await build({
  entryPoints: ["server.js"],
  platform: "node",
  format: "cjs",
  bundle: true,
  outfile: "dist/server.cjs",
});
