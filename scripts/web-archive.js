// Disposable loopback site for the release test. Read the ZIP into memory and
// never extract archive paths or fall back to a development asset server.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { assetHeaders } from "../routes.js";

// Identify the published Web ZIP by its SHA-256, independent of its URL.
const baselines = new Map([
  ["1jJD2q32ZQJQfXhci1V2/RP5vDdJwTObKRlEo+OmiPM=", "0.7.0"],
  ["d0Qn6dkIWYl/y/DDI9btAze0gk2f3qkRqjO34uqJiJU=", "0.7.2"],
  ["HvFvJ0z7PDclEaa1ou79jdu1xM2lAcuaVCZN3qzroW0=", "0.7.3"],
  ["iTQWRl0+Frq6kw+oxSTrlqnI8HoaqGSPW/YY8RvepTI=", "0.8.0"],
]);
const hash = (data, format = "hex") =>
  createHash("sha256").update(data).digest(format);

export function readSite(zip, candidate, root = "dist/public") {
  const names = new Set(readdirSync(root));
  // All pinned upgrade baselines predate the optional public entry.
  if (!candidate) names.delete("welcome.html");
  let remaining = 16 * 1024 * 1024;
  const files = unzipSync(zip, {
    filter({ name, originalSize, attrs }) {
      assert(names.delete(name), "Unexpected or duplicate Web ZIP entry");
      assert.equal(attrs >>> 16, 0o100644, "Expected a regular Web ZIP file");
      remaining -= originalSize;
      assert(remaining >= 0, "Web ZIP exceeds the fixture limit");
      return true;
    },
  });
  assert.equal(names.size, 0, "Incomplete Web ZIP");
  if (candidate)
    for (const [name, bytes] of Object.entries(files))
      assert(
        readFileSync(join(root, name)).equals(bytes),
        "Web ZIP differs from the reviewed build: " + name,
      );
  const html = files["index.html"];
  const cache = "dsh.connect.shell." + hash(html).slice(0, 20);
  const client = hash(files["client.js"]).slice(0, 20);
  assert(Buffer.from(html).includes("/client.js?v=" + client), "Stale HTML");
  const startup = ["client.js", "dsh.js", "dsh.css", "shell.js"]
    .map((name) => hash(files[name], "base64"))
    .sort();
  return { files, client, install: { cache, startup } };
}

export async function serveArchives(previous, directory) {
  const old = readFileSync(previous);
  const previousVersion = baselines.get(hash(old, "base64"));
  assert(
    previousVersion,
    "Expected a published 0.7.0, 0.7.2, 0.7.3 or 0.8.0 Web ZIP",
  );
  const { version } = JSON.parse(readFileSync("package.json"));
  const filename = "dsh-connect-web-" + version + ".zip";
  const zip = readFileSync(join(directory, filename));
  const sums = readFileSync(join(directory, "SHA256SUMS"), "utf8")
    .trimEnd()
    .split("\n");
  const matching = sums.filter((line) => line.endsWith("  " + filename));
  assert(
    matching.length === 1 && matching[0] === hash(zip) + "  " + filename,
    "Web ZIP checksum mismatch",
  );
  const original = { ...readSite(old, false), version: previousVersion };
  const candidate = { ...readSite(zip, true), version };
  assert.notEqual(
    original.client,
    candidate.client,
    "Expected a client update",
  );
  assert.notEqual(
    original.install.cache,
    candidate.install.cache,
    "Expected a new shell cache",
  );
  console.log("Testing", filename, "SHA-256", hash(zip));
  // Use the relay's MIME types and caching rules. All responses, including
  // the Service Worker and the old entry document, come from the two ZIPs.
  const types = new Map(
    Object.entries(JSON.parse(readFileSync("dist/assets.json"))).map(
      ([route, [mime, , fingerprint]]) => [route, [mime, !!fingerprint]],
    ),
  );
  let site = original;
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
    if (!types.has(pathname)) return res.writeHead(404).end();
    const [mime, versioned] = types.get(pathname);
    const bytes =
      site.files[pathname === "/" ? "index.html" : pathname.slice(1)];
    const fingerprint = versioned ? hash(bytes).slice(0, 20) : undefined;
    res.writeHead(200, assetHeaders([mime, bytes, fingerprint], searchParams));
    res.end(bytes);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    get current() {
      return site;
    },
    upgrade() {
      site = candidate;
    },
    rollback() {
      site = original;
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
