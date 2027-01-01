// Local checks only. Never print matching strings or follow links to private files.
import { existsSync, readFileSync, lstatSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, relative, isAbsolute, sep } from "node:path";
import { createHash } from "node:crypto";

const patterns = [
  [
    "private relay address",
    /\bdsh-relay:(?:[\w-]{36,}|\/\/[^#\s]+#[a-f0-9]{64})/i,
  ],
  ["private key", /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
  [
    "credential",
    /(?:["']?(?:secretKey|token|invite|host_hash|relay_secret|account_id|api_token|zone_id|namespace_id|publicKey|room|device)["']?\s*[:=]\s*["']?[a-z0-9_-]{28,}|[?&]token=[a-z0-9_%-]{24,}|#eyJ[\w-]{32,}|#host=[0-9a-f]{64}|Bearer\s+[a-z\d._-]{22,}|\b(?:gh[opusr]_|github_pat_|npm_|sk-)[\w-]{22,})/i,
  ],
  [
    "endpoint or resource ID",
    /\b(?:[\da-f]{32}|[\da-f]{64}|[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12})\b/i,
  ],
  [
    "private IP address",
    /(?:^|[^\d.])(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|169\.254|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){2}(?![\d.])/,
  ],
  [
    "absolute machine path",
    /(?:\/(?:Users|home|root|workspace|tmp|private\/var\/folders|mnt\/data)\/[\w.-]+|[a-z]:[\\/]+Users[\\/]+[\w.-]+)/i,
  ],
  [
    "browser executable",
    /\/(?:usr|opt)\/(?:local\/)?(?:bin\/)?(?:chromium|google-chrome|firefox)\b/,
  ],
  ["deployment", /\b[a-z0-9-]+\.[a-z0-9-]+\.(?:workers|pages)\.dev\b/i],
  [
    "source map",
    /(?:^|\n)\s*(?:\/\/|\/\*)[#@]\s*sourceMappingURL\s*=|sourceMappingURL\s*=\s*data:/,
  ],
  [
    "embedded file",
    /(?:data:image\/\w+|data:application\/(?:zip|octet-stream|pdf));base64,[\w+/=]{32,}/i,
  ],
  [
    "runtime data",
    /(?:\x00|\bBEGIN (?:RSA|OPENSSH)|"(?:hostSecret|secretKey|sessionIds|chat_session_index)"\s*:\s*"[\w-]{12,}")/,
  ],
];
// Only references used in the docs, upstream notices and package lock. The
// official shell includes third-party icon metadata with attribution links.
// A change to the reviewed set of generated domains needs explicit review.
const references = new Set([
  "127.0.0.1",
  "registry.npmjs.org",
  "github.com",
  "docs.github.com",
  "omnieleven.github.io",
  "www.patreon.com",
  "opencollective.com",
  "ionicabizau.net",
  "sindresorhus.com",
  "feross.org",
  "tidelift.com",
  "www.apache.org",
  "creativecommons.org",
  "developers.cloudflare.com",
  "deploy.workers.cloudflare.com",
  "dash.cloudflare.com",
  "download.deepseek.com",
  "www.w3.org",
  "bit.ly",
  "json-schema.org",
  "nodejs.org",
  "docs.npmjs.com",
]);
const generatedOrigins = new Set([
  // Worker-only setup page adds dash.cloudflare.com and app.example.org.
  "fWPjQ5op7Yt+2WI3pgwZOqpJPo33lGEuYLXNGvc2i4w=",

  // The split setup form adds only relay.example.org to the two sets below.
  "17inBmxgqhpa8y5IIaM1oGgkIEJ2QgQ0Yr0RYu5H28Y=",
  "ycidL1LaNaWaj+t1g4pDa/+PeYDsnOti82shwo3F2ts=",
  // Same official scripts with the setup form's app.example.org placeholder.
  "MP9JUxdXD12FgzYvMcnOCBlhkplVRqWB9iQewqxZR44=",
  "z2aBMhS6oW1rU9sYqBILwbQGlaudwQ/Ku8cD95WgNCU=",
  // Prior releases are also checked during upgrade tests.
  "Qm/ZP9AXlaeR/pkGNT8JefEla5SlEGjkAyrUXv3J5AE=",
  "kvIRBOeplCKj2sZcVqN/76VgQusE9OKB+yPU/Kp76Gs=",
]);
// For sites published from a branch, pin the reviewed version.json by Git
// blob ID and independent SHA-256 (base64). A branch name or file extension
// alone must never authorize binary data in a source history audit.
const publishedSites = new Map([
  [
    "dbc13092e6df89b9aa6cfbf70a70f9c0d157d611", // v0.9.0
    "BGDPNlcg8PFOKytVGbCO1wnNz8EGR+zBX8tp+zIYyqc=",
  ],
  [
    "149bb8a127c1b7de63540a7584fcba1fe220fe50", // v0.10.0
    "wvBcfMctByBPhCciNilIPhv1hHwcyVepqSn+teyHCDs=",
  ],
]);

function publishedFiles(git, ids) {
  const files = new Map();
  for (const [id, digest] of publishedSites) {
    if (!ids.has(id)) continue;
    const bytes = git("cat-file", "blob", id);
    if (createHash("sha256").update(bytes).digest("base64") !== digest)
      fail("Unexpected Pages manifest");
    const manifest = JSON.parse(bytes);
    for (const [name, hash] of Object.entries(manifest.files))
      files.set(hash, name);
    files.set(Buffer.from(digest, "base64").toString("hex"), "version.json");
  }
  return files;
}

const hosts = (s) =>
  [
    ...new Set(
      [
        ...s.matchAll(
          /\b(?:(?:https?|wss?):\/\/|(?:stun|turn)s?:)([a-zA-Z\d_.-]+\.[a-zA-Z\d_-]+)/gi,
        ),
      ].map((m) => m[1].toLowerCase()),
    ),
  ].sort();
const decoder = new TextDecoder("utf-8", { fatal: true });
const privateName =
  /(?:^|\/)(?:\.private|\.env(?:\..+)?|\.dev\.vars.*|\.cloudflare|node_modules|\.npmrc|preview\.js|host\.json|devices\.json.*|server\.json|plugin\.yml|pair\.png|invite\.txt|relay-(?:access|address)\.txt|\.wrangler|\.git|playwright-report|test-results)(?:$|\/)|\.(?:key|pfx|pem|p12|log|sqlite|db|map|tgz|zip|gz|tar|pdf|heic|jpe?g|webp|gif|mov|mp4|woff2?|wasm)$/i;
export const fail = (why, file) => {
  throw Error(why + (file ? " in " + file : ""));
};
function forbidden(file, root) {
  const path = realpathSync(file);
  const rel = relative(root, path);
  if (!isAbsolute(rel) && !rel.startsWith(".." + sep))
    fail("Deny file must be outside the tree");
  if (!lstatSync(path).isFile()) fail("Expected a deny file");
  const rows = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
  if (!rows.length) fail("Empty deny file");
  return rows.map((v) => v.toLowerCase());
}
export function scanner(root, denyFile) {
  const deny = denyFile ? forbidden(denyFile, root) : [];
  const inspectText = (file, bytes, built = false) => {
    let text;
    try {
      text = typeof bytes === "string" ? bytes : decoder.decode(bytes);
    } catch {
      fail("Non-text artifact", file);
    }
    // RFC 6455 §1.3 mandates this exact GUID in the server handshake.
    const scan =
      file === "dist/server.cjs"
        ? text.replace(
            ["258EAFA5", "E914", "47DA", "95CA", "C5AB0DC85B11"].join("-"),
            "",
          )
        : text;
    for (const [why, pattern] of patterns)
      if (pattern.test(scan)) fail(why, file);
    if (text.includes(root + sep)) fail("Checkout-specific path", file);
    const lower = text.toLowerCase();
    if (deny.some((v) => lower.includes(v))) fail("Private marker", file);
    const names = hosts(text);
    if (
      names.some(
        (host) =>
          !references.has(host) &&
          !/(?:^|\.)example\.(?:com|net|org)$|\.(?:test|invalid)$/.test(host),
      )
    ) {
      const fingerprint = createHash("sha256")
        .update(names.join("\n"))
        .digest("base64");
      if (!built || !generatedOrigins.has(fingerprint))
        fail("Unreviewed domain", file);
    }
  };
  function inspect(file) {
    const path = resolve(root, file);
    if (
      privateName.test(file) ||
      path !== root + sep + file.split("/").join(sep)
    )
      fail("Disallowed release path");
    if (!lstatSync(path).isFile() || realpathSync(path) !== path)
      fail("Unexpected symlink or directory");
    const bytes = readFileSync(path);
    if (file.endsWith(".png")) {
      if (
        !/^dist\/public\/(?:apple-touch-icon|icon-(?:192|512|maskable-512))\.png$/.test(
          file,
        )
      )
        fail("Unexpected image");
      const upstream = new URL(
        "dist/" + file.slice(12),
        import.meta.resolve("@deepseek-ai/dsh-web-frontend/package.json"),
      );
      if (!bytes.equals(readFileSync(upstream)))
        fail("Icon differs from upstream", file);
      return;
    }
    inspectText(file, bytes, file.startsWith("dist/"));
  }
  // Optional first-publication check. Scans even dangling objects and other
  // branches, so an ordinary worktree check isn't mistaken for a history audit.
  function history() {
    if (!existsSync(resolve(root, ".git")))
      fail("Git checkout required for --history");
    const git = (...args) =>
      execFileSync("git", ["--no-replace-objects", ...args], {
        cwd: root,
        maxBuffer: 32 * 1024 * 1024,
      });
    git("fsck", "--strict", "--full", "--no-dangling");
    const refs = git("for-each-ref", "--format=%(refname)").toString();
    inspectText("Git refs", refs);
    const rows = git(
      "cat-file",
      "--batch-all-objects",
      "--batch-check=%(objectname) %(objecttype)",
    )
      .toString()
      .trim()
      .split("\n")
      .filter(Boolean);
    const ids = rows.map((v) => v.split(" ")[0]);
    if (!ids.length) fail("No Git objects");
    const published = publishedFiles(git, new Set(ids));
    const batch = execFileSync(
      "git",
      ["--no-replace-objects", "cat-file", "--batch"],
      { cwd: root, input: ids.join("\n") + "\n", maxBuffer: 128 * 1024 * 1024 },
    );
    let pos = 0;
    for (const id of ids) {
      const end = batch.indexOf(10, pos);
      const [key, type, size] = batch.toString("ascii", pos, end).split(" ");
      if (key !== id || !/^\d+$/.test(size))
        fail("Unexpected Git object header");
      const bytes = batch.subarray(end + 1, end + 1 + Number(size));
      pos = end + 2 + Number(size);
      if (type === "tree") {
        const names = git("ls-tree", "-z", id)
          .toString()
          .split("\0")
          .filter(Boolean);
        for (const row of names) {
          const name = row.slice(row.indexOf("\t") + 1);
          if (!/^(?:100644|100755|040000) /.test(row) || privateName.test(name))
            fail("Unsafe Git path");
          inspectText("Git path", name);
        }
      } else if (type === "commit" || type === "tag") {
        inspectText(
          "Git metadata",
          bytes.toString().replace(/^(?:tree|parent|object) [a-f0-9]+$/gm, ""),
        );
      } else if (type === "blob") {
        const name = published.size
          ? published.get(createHash("sha256").update(bytes).digest("hex"))
          : undefined;
        if (name?.endsWith(".png")) continue;
        // The manifest's public checksums resemble resource IDs. Only the
        // exact pinned manifest may contain them. Scan all other text as usual.
        const content =
          name === "version.json"
            ? decoder.decode(bytes).replace(/\b[a-f0-9]{64}\b/g, "checksum")
            : bytes;
        inspectText("Git object", content, name === "shell.js");
      } else fail("Unexpected Git object");
    }
    if (pos !== batch.length) fail("Incomplete Git object scan");
    console.log(
      "Git objects checked",
      ids.length,
      "refs",
      refs.trim().split("\n").filter(Boolean).length,
    );
  }
  return { inspect, inspectText, history };
}
