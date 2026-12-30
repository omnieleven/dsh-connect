import { assetHeaders, assetBody } from "./routes.js";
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
  "/health": ["application/json", '{"protocol":1}'],
};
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
  const path = JSON.stringify(route);
  if (!assets["/"][1].includes(path))
    throw Error("Missing asset in entry point: " + route);
  const integrity = /\.(js|css)$/.test(route)
    ? ' integrity="sha256-' +
      createHash("sha256").update(assetBody(item)).digest("base64") +
      '"'
    : "";
  assets["/"][1] = assets["/"][1].replaceAll(
    path,
    JSON.stringify(route + "?v=" + hash) + integrity,
  );
}
// Only these public, versioned bootstrap resources can be used for an
// offline launch. The fallback document is compiled, never a navigation
// response, so an invitation, session URL or server header cannot leak in.
const entry = assets["/"][1];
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
await build({
  entryPoints: ["server.js"],
  platform: "node",
  format: "cjs",
  bundle: true,
  outfile: "dist/server.cjs",
});
