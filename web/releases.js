// The two verified host releases share the module and RPC wire format.
// Keep the shell identity and its host compatibility list in one place.
export const shellRelease = { version: "0.4.0-rc.1", commit: "ffc697b" };
const compatibleHosts = [
  shellRelease,
  { version: "0.3.0-rc.5", commit: "2166715" },
];
function matches(observed, expected) {
  return (
    observed?.version === expected.version &&
    observed.commit === expected.commit
  );
}
export function compatibleRelease(shell, host) {
  return (
    matches(shell, shellRelease) &&
    compatibleHosts.some((release) => matches(host, release))
  );
}
