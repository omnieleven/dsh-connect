import satisfies from "semver/functions/satisfies.js";
import pkg from "../package.json" with { type: "json" };

// Browser builds inline only this field and omit the rest of the manifest.
const range =
  typeof __CONNECT_DSH_RANGE__ === "string"
    ? __CONNECT_DSH_RANGE__
    : pkg.engines.dsh;

// The resident Web client and the offline code audit use exact builds. The
// online transport also supports later 0.4 releases with the same interfaces.
export const shellRelease = { version: "0.4.0-rc.2", commit: "327753d" };
const legacy = { version: "0.3.0-rc.5", commit: "2166715" };
export const reviewedReleases = [
  shellRelease,
  { version: "0.4.0-rc.1", commit: "ffc697b" },
  legacy,
];
function matches(observed, expected) {
  return (
    observed?.version === expected.version &&
    observed.commit === expected.commit
  );
}
// Use the same prerelease semantics as DSH's evaluatePluginCompatibility.
// The 0.3 host can serve a Web client but lacks the Desktop workspace slots.
export function desktopVersion(version) {
  return (
    typeof version === "string" &&
    version.startsWith("0.4.") &&
    satisfies(version, range, { includePrerelease: true })
  );
}
export function desktopRelease(release) {
  if (!desktopVersion(release?.version)) return false;
  const known = reviewedReleases.find((r) => r.version === release.version);
  if (known) return matches(release, known);
  return (
    typeof release.commit === "string" &&
    /^[a-f0-9]{7,40}$/.test(release.commit)
  );
}
export function compatibleRelease(shell, host) {
  return (
    matches(shell, shellRelease) &&
    (matches(host, legacy) || desktopRelease(host))
  );
}

// A version in range is not sufficient. Check the authenticated module
// graph before loading the workspace or allowing RPCs to leave the client.
export const workspaceModules = [
  "client-modules",
  "client-connection",
  "client-ui-renderer",
  "client-ui-workspace",
  "client-ui-chat",
  "api-remotes",
  "api-gateway",
  "api-session-controller",
].map((name) => "@deepseek-ai/dsh-" + name);
