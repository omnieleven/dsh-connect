import { gzipSync } from "node:zlib";
import { shellRelease } from "../web/releases.js";
import { build } from "esbuild";
import { bootInjections } from "@deepseek-ai/dsh-client-modules";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const read = (file) => fs.readFileSync(file, "utf8");
const rev = (source) =>
  createHash("sha256").update(source).digest("hex").slice(0, 20);
const js = "text/javascript; charset=utf-8";
const prefix = "@deepseek-ai/dsh-client-";
const pkgRoot = (name) => path.dirname(require.resolve(name + "/package.json"));
const external = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  prefix + "ui-primitives/client",
  prefix + "store",
  "@deepseek-ai/cordis",
  prefix + "ui-slots/client",
];
const dshVersion = shellRelease.version;
export const dshRange = JSON.stringify(
  JSON.parse(read("package.json")).engines.dsh,
);

// A normal dsh.client registration used by both the native host loader and the
// static Web client. React and component libraries belong to DSH, never bundle
// private copies of their runtimes into an extension.
async function registration(id, entry, desktop = null) {
  // Each registration has its own build but shares a document. Renaming
  // CSS module identifiers independently would alias unrelated selectors.
  const result = await build({
    entryPoints: [entry],
    // Only the installed plugin can attach a Desktop carrier. Mark that
    // optional entry as side-effect free so the resident Web shell never
    // includes another copy of the transport or its crypto dependencies.
    plugins: [
      {
        name: "optional-desktop-carrier",
        setup(build) {
          build.onResolve(
            { filter: /^\.\.\/desktop\/client\.js$/ },
            (args) => ({
              path: path.resolve(args.resolveDir, args.path),
              sideEffects: false,
            }),
          );
        },
      },
    ],
    define: {
      __CONNECT_DSH_RANGE__: dshRange,
      __CONNECT_HAS_DESKTOP__: String(!!desktop),
      __CONNECT_DESKTOP__: JSON.stringify(desktop),
    },
    bundle: true,
    format: "cjs",
    write: false,
    platform: "browser",
    external,
    jsx: "automatic",
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: false,
    outfile: "client.js",
  });
  const script = result.outputFiles.find((f) => f.path.endsWith(".js")).text;
  const css =
    result.outputFiles.find((f) => f.path.endsWith(".css"))?.text || "";
  return (
    "window.__ModuleLoader__.load({id:" +
    JSON.stringify(id) +
    ",factory:require=>{const module={exports:{}};const exports=module.exports;" +
    script +
    '\nreturn module.exports},meta:()=>({stylesheets:{"connect.css":{text:()=>' +
    JSON.stringify(css) +
    "}}})});"
  );
}
// Cordis precompiles a config expression evaluator at module evaluation.
// The Web client uses static configuration values. Disable expression
// support for the entire page so its CSP can disallow JS eval.
function staticKernel(source) {
  const evaluator =
    'new Function("ctx","expr",`\n  with (ctx) {\n    return eval(expr)\n  }\n`)';
  if (!source.includes(evaluator))
    throw Error(
      "Review Cordis config expression support before changing DSH version",
    );
  // The Web and Desktop guest kernels use Cordis 4.3.0. Later 0.4 clients
  // call plugin() as use() and read ctx.reflect/registry through well-known
  // symbols (including from the Desktop's installed client-modules).
  // Alias these names to the original scoped registries, preserving the
  // caller's injection and disposal rules. Fail the build on kernel drift.
  const registry = 'this.mixin("registry",["inject","plugin"])';
  const context = "static intercept=";
  const aliases = [
    'static services=Symbol.for("cordis.services");',
    'get [Symbol.for("cordis.services")](){return this.reflect}',
    'static components=Symbol.for("cordis.components");',
    'get [Symbol.for("cordis.components")](){return this.registry}',
  ].join("");
  if (source.split(registry).length !== 2 || source.split(context).length !== 2)
    throw Error(
      "Review Cordis plugin registration before changing DSH version",
    );
  return source
    .replace(context, aliases + context)
    .replace(registry, registry + ',this.mixin("registry",{plugin:"use"})')
    .replace(
      evaluator,
      '(()=>{throw Error("Expressions disabled in DSH Connect Web")})',
    );
}
// DSH reads the computed body color for each injected stylesheet. During a
// host mount this would flush layout dozens of times in the same frame.
// Coalesce only the observer, preserving the initial and explicit theme apply.
function layout(source) {
  const observer = ".some(isStyle)))this.refreshThemeColor()";
  const dispose = "dispose(){this.styleObserver?.disconnect()";
  if (!source.includes(observer) || !source.includes(dispose))
    throw Error("Review DSH theme-color observation");
  return source
    .replace(
      observer,
      ".some(isStyle)))this.connectPaint??=requestAnimationFrame(()=>{this.connectPaint=undefined;this.refreshThemeColor()})",
    )
    .replace(
      dispose,
      "dispose(){cancelAnimationFrame(this.connectPaint);this.styleObserver?.disconnect()",
    );
}
// The DSH primitives already create the singleton lazily on first use.
// The eager idle task can run between two cache reads and tokenize every
// bundled grammar before even a text-only session paints.
function lazySyntax(source) {
  const warmup =
    "if(typeof requestIdleCallback===`function`)requestIdleCallback(()=>{highlighter()});else setTimeout(()=>{highlighter()},0).unref?.();";
  if (
    !source.includes(warmup) ||
    !source.includes("singleton??=createHighlighter()")
  )
    throw Error("Review DSH syntax highlighter startup");
  return source.replace(warmup, "");
}
// Copy the official icons byte-for-byte. The launch target is invariant
// even if the app is installed while visiting a pairing link.
function appAssets(front) {
  const manifest = JSON.parse(read(front + "manifest.webmanifest"));
  const assets = {};
  const icon = (file) => {
    if (!/^[a-z0-9-]+\.png$/.test(file)) throw Error("Invalid DSH icon");
    const data = fs.readFileSync(front + file);
    const url = "/" + file;
    assets[url] = ["image/png", data.toString("base64"), rev(data), "base64"];
    return "." + url + "?v=" + assets[url][2];
  };
  icon("apple-touch-icon.png");
  const app = {
    // Omitting id uses the resolved start URL. An explicit "./" id is
    // origin-relative and would collide with other project apps.
    name: manifest.name,
    short_name: manifest.short_name,
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: manifest.background_color,
    theme_color: manifest.theme_color,
    icons: manifest.icons.map((row) => ({ ...row, src: icon(row.src) })),
  };
  assets["/manifest.webmanifest"] = [
    "application/manifest+json",
    JSON.stringify(app),
  ];
  return assets;
}
export async function nativeAssets() {
  const moduleHost = read(require.resolve(prefix + "modules"));
  const commit = moduleHost.match(/const commit = "([0-9a-f]+)"/)?.[1];
  if (commit !== shellRelease.commit)
    throw Error("Verify the DSH client modules release before building");
  const plugin = await registration("dsh-connect", "ui/plugin.jsx");
  fs.mkdirSync("dist", { recursive: true });

  const offline = await registration("dsh-connect-page", "web/standby.jsx");
  const entries = [],
    sources = [];
  const add = (id, source, inject = []) => {
    entries.push({
      id,
      rev: rev(source),
      url: "./shell.js",
      inject,
      immediately: true,
    });
    sources.push(source);
  };
  // No production manifest, host configuration, or session data is captured.
  // These are the published, version-locked browser packages only.
  const packages = [
    "modules",
    "ui-react",
    "ui-slots",
    "ui-renderer",
    "ui-primitives",
    "locale",
    "shortcuts",
    "ui-theme",
    "ui-layout",
    "ui-sidebar",
  ];
  const builtins = packages.map((s) => prefix + s);
  for (const id of builtins) {
    const folder = pkgRoot(id);
    const pkg = JSON.parse(read(folder + "/package.json"));
    if (pkg.version !== dshVersion) throw Error("DSH version mismatch: " + id);
    if (id === prefix + "ui-renderer") {
      add(id, await registration(id, "web/renderer.js"), [prefix + "modules"]);
      continue;
    }
    const files =
      id === prefix + "ui-react"
        ? fs
            .readdirSync(folder + "/lib")
            .filter((f) => f.startsWith("client.") && f.endsWith(".js"))
        : ["client.js"];
    add(
      id,
      files
        .map((f) =>
          (id === prefix + "ui-layout"
            ? layout
            : id === prefix + "ui-primitives"
              ? lazySyntax
              : (source) => source)(read(folder + "/lib/" + f)).replace(
            /^\/\/# sourceMappingURL=.*$/gm,
            "",
          ),
        )
        .join("\n"),
      (pkg.dsh.client.inject || []).filter((n) => builtins.includes(n)),
    );
  }
  add("dsh-connect-page", offline, [
    prefix + "ui-renderer",
    prefix + "ui-layout",
    prefix + "locale",
  ]);
  add("dsh-connect", plugin, [prefix + "ui-renderer", prefix + "locale"]);
  const batch = {
    phase: "bootstrap",
    rev: rev(sources.join("\n")),
    url: "./shell.js",
    entries: entries.map((e) => e.id),
  };
  const graph = {
    rev: batch.rev,
    release: shellRelease,
    entries,
    batches: [batch],
  };
  const rows = bootInjections(graph);
  const prelude = rows.find((r) => r.kind === "script").text;
  const shell =
    prelude +
    ";\n" +
    sources.join("\n;\n") +
    `
;for(const registration of window.__ModuleLoader__.pendingQueue){
       if(!registration.chunk && ["@deepseek-ai/dsh-client-locale","@deepseek-ai/dsh-client-ui-theme","@deepseek-ai/dsh-client-ui-sidebar"].includes(registration.id)){
        const original=registration.factory
        registration.factory=req=>window.__DSH_VIEW__.resident(registration.id,original(req))
       }
     }` +
    "\n;window.__DSH_BOOT__=" +
    JSON.stringify(graph) +
    ";";
  const front = pkgRoot("@deepseek-ai/dsh-web-frontend") + "/dist/";
  const index = read(front + "index.html");
  const main = index.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)[1];
  const style = index.match(/href="\.\/(assets\/index-[\w-]+\.css)"/)[1];
  // The standalone profile uses system fonts. Montserrat is an optional
  // font for host sessions and remains served by the relevant host.
  const base = read(front + style).replace(/@font-face\{[^}]+\}/g, "");
  const kernel = staticKernel(read(front + main)).replace(
    /^\/\/# sourceMappingURL=.*$/gm,
    "",
  );
  // Package the official entry, not a deployed Connect site. UI modules
  // are provided on demand by the user's installed Desktop distribution.
  const guest = (
    await build({
      entryPoints: ["desktop/guest.js"],
      bundle: true,
      platform: "browser",
      minify: true,
      write: false,
    })
  ).outputFiles[0].text;
  const entry = await registration("dsh-connect-guest", "desktop/entry.jsx");
  const desktop = gzipSync(
    JSON.stringify({ queue: prelude, guest, entry, kernel, css: base }),
  ).toString("base64");
  fs.writeFileSync(
    "dist/plugin-ui.js",
    await registration("dsh-connect", "ui/plugin.jsx", desktop),
  );
  return {
    ...appAssets(front),
    "/shell.js": [js, shell],
    "/dsh.js": [js, kernel],
    "/dsh.css": ["text/css; charset=utf-8", base],
    "/favicon.svg": ["image/svg+xml", read(front + "favicon.svg")],
    "/favicon-dark.svg": ["image/svg+xml", read(front + "favicon-dark.svg")],
  };
}
