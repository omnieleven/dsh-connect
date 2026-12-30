// An exact-version retry can succeed only if npm serves the same bytes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const owner = process.env.GITHUB_REPOSITORY_OWNER.toLowerCase();
const tag = process.env.TAG;
if (!/^[a-z0-9][a-z0-9-]*$/.test(owner) || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw Error("Invalid package or release");
const version = tag.slice(1);
const file = process.argv[2];
if (basename(file) !== owner + "-dsh-connect-" + version + ".tgz")
  throw Error("Wrong package artifact");
const sri = "sha512-" + createHash("sha512").update(readFileSync(file)).digest("base64");
const url = "https://registry.npmjs.org/@" + owner + "%2fdsh-connect/" + version;
const wait = process.argv[3] === "--wait";
// npm can take several minutes to expose a processed publication.
// Only retry missing metadata. A mismatched published digest is fatal.
const deadline = Date.now() + 10 * 60_000;
for (let attempt = 0; ; attempt++) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { "cache-control": "no-cache" },
    redirect: "error",
  });
  if (response.status === 404) {
    if (!wait) {
      console.log("missing");
      break;
    }
    if (Date.now() >= deadline) throw Error("Package has not appeared on npm");
    await delay(Math.min(4000 * (attempt + 1), 15000));
    continue;
  }
  if (!response.ok) throw Error("npm lookup returned HTTP " + response.status);
  const meta = await response.json();
  if (meta.name !== "@" + owner + "/dsh-connect" ||
      meta.version !== version || meta.dist?.integrity !== sri)
    throw Error("Existing version differs from the verified bundle");
  console.log("verified");
  break;
}
