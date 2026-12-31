// Review only public files. No access to a host directory or credentials
// is needed. Run after build, including from an extracted source archive.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { createHash } from "node:crypto";
import { assetBody } from "../routes.js";

import { scanner, fail } from "./release-safety.js";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const read = (p) => readFileSync(p, "utf8");
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
let denyFile,
  full = false;
const flags = process.argv.slice(2);
for (let i = 0; i < flags.length; i++) {
  if (flags[i] === "--history") full = true;
  else if (
    flags[i] === "--deny-file" &&
    flags[i + 1] &&
    !flags[i + 1].startsWith("--")
  )
    denyFile = flags[++i];
  else fail("Use --history and/or --deny-file <external file>");
}
const { inspect, inspectText, history } = scanner(root, denyFile);
if (full) history();
if (pkg.version !== lock.version || pkg.version !== lock.packages[""].version)
  fail("Lockfile version mismatch");
if (!pkg.engines.node.startsWith("^" + read(".node-version").trim() + " "))
  fail("Cloudflare build version does not match the Node.js minimum");
for (const item of Object.values(lock.packages)) {
  if (
    item.resolved &&
    new URL(item.resolved).origin !== "https://registry.npmjs.org"
  )
    fail("Unexpected dependency registry", "package-lock.json");
}

const source = new Set([
  ".github/workflows/checks.yml",
  ".github/workflows/pages.yml",
  ".github/pages/verify.py",
  ".github/workflows/release.yml",
  ".github/workflows/publish.yml",
  ".github/npm/README.md.in",
  ".github/npm/README.zh-CN.md.in",
  ".github/npm/bundle.py",
  ".github/npm/check-desktop.mjs",
  ".github/npm/cordis.patch.yml",
  ".github/npm/entry.js",
  ".github/npm/manage.js",
  ".github/npm/registry.mjs",
  ".github/release/notes.md",
  ".github/release/package.py",
  ".github/release/publish.sh",
  ".gitignore",
  ".node-version",
  "package-lock.json",
  "package.json",
  "README.md",
  "deploy.cmd",
  "deploy.command",
  ...pkg.files.filter((name) => !name.startsWith("dist/")),
]);
if (existsSync("LICENSE")) source.add("LICENSE");
for (const file of source) inspect(file);
console.log("Source files checked", source.size);
if (existsSync(".git")) {
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  if (
    tracked.length !== source.size ||
    tracked.some((file) => !source.has(file))
  )
    fail("Git source allowlist mismatch");
}
const args = ["pack", "--dry-run", "--ignore-scripts", "--json"];
const packed = JSON.parse(
  process.env.npm_execpath
    ? execFileSync(process.execPath, [process.env.npm_execpath, ...args])
    : execFileSync("npm", args),
)[0];
const expected = new Set(["package.json", "README.md", ...pkg.files]);
if (existsSync("LICENSE")) expected.add("LICENSE");
for (const { path } of packed.files) {
  if (!expected.delete(path)) fail("File not on the package allowlist", path);
  inspect(path);
}
if (expected.size)
  fail("Missing from the npm package", expected.values().next().value);
console.log("npm package verified", packed.files.length, "files");
inspect("dist/assets.json");
const assets = JSON.parse(read("dist/assets.json"));
const files = new Set(["assets.json", "plugin-ui.js", "public", "server.cjs"]);
for (const file of readdirSync("dist"))
  if (!files.delete(file)) fail("Unexpected build output");
if (files.size) fail("Missing build output");
const routes = new Set([
  "/",
  "/client.js",
  "/shell.js",
  "/dsh.js",
  "/dsh.css",
  "/licenses.txt",
  "/connect-sw.js",
  "/favicon.svg",
  "/favicon-dark.svg",
  "/manifest.webmanifest",
  "/health",
  "/icon-192.png",
  "/apple-touch-icon.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
]);
if (
  Object.keys(assets).length !== routes.size ||
  Object.keys(assets).some((route) => !routes.has(route))
)
  fail("Unexpected public routes");
const web = new Set([".nojekyll", "_headers", "welcome.html"]);
const welcome = read("dist/public/welcome.html");
const bootstrap = welcome.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (
  !bootstrap ||
  !welcome.includes(
    "'sha256-" + createHash("sha256").update(bootstrap).digest("base64") + "'",
  ) ||
  /script-src [^;]*'unsafe-inline'/.test(welcome) ||
  !welcome.includes('<template id="welcome-resources">')
)
  fail("Missing or untrusted welcome page bootstrap");
for (const [route, item] of Object.entries(assets)) {
  const file = route === "/" ? "index.html" : route.slice(1);
  if (!/^[a-z0-9.-]+$/i.test(file)) fail("Invalid asset route");
  const bytes = Buffer.from(assetBody(item));
  if (!bytes.equals(readFileSync("dist/public/" + file)))
    fail("Static asset mismatch", file);
  if (
    item[2] &&
    item[2] !== createHash("sha256").update(bytes).digest("hex").slice(0, 20)
  )
    fail("Stale asset hash", file);
  if (item[2] && /\.(js|css)$/.test(route)) {
    const expected =
      JSON.stringify("." + route + "?v=" + item[2]) +
      ' integrity="sha256-' +
      createHash("sha256").update(bytes).digest("base64") +
      '"';
    if (!assets["/"][1].includes(expected) || !welcome.includes(expected))
      fail("Missing startup integrity check", file);
  }
  web.add(file);
}
for (const entry of readdirSync("dist/public", {
  withFileTypes: true,
  recursive: true,
})) {
  if (!entry.isFile()) fail("Unexpected nested public directory or link");
  const name = relative(
    resolve("dist/public"),
    resolve(entry.parentPath, entry.name),
  )
    .split(sep)
    .join("/");
  if (!web.delete(name)) fail("Unexpected static file", name);
  inspect("dist/public/" + name);
}
if (web.size) fail("Missing static file", web.values().next().value);
const worker = ".cloudflare/output/v1/workers/default/bundle/index.js";
if (existsSync(worker)) {
  if (readdirSync(resolve(worker, "..")).length !== 1)
    fail("Unexpected Worker output");
  inspectText("Worker bundle", readFileSync(worker), true);
}
inspect("dist/server.cjs");
console.log("Public Web files verified", Object.keys(assets).length, "routes");
