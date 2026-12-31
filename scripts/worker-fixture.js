import { convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { limits } from "../routes.js";

// Never copy credentials from the build output into a test Worker.
const config = JSON.parse(
  readFileSync(".cloudflare/output/v1/workers/default/worker.config.json"),
);
const binding = config.env.UPGRADES;
assert.equal(binding.type, "rate-limit");
assert.match(binding.namespace, /^[1-9][0-9]*$/);
assert.deepEqual(binding.simple, {
  limit: limits.upgrades,
  period: limits.period,
});
export function workerOptions(bindings, legacy = false) {
  return convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 0,
    workers: [
      {
        name: "test",
        modules: true,
        scriptPath: ".cloudflare/output/v1/workers/default/bundle/index.js",
        compatibilityDate: "2026-07-01",
        durableObjects: { ROOM: { className: "Room", useSQLite: true } },
        ratelimits: legacy
          ? {}
          : {
              UPGRADES: {
                namespace_id: binding.namespace,
                simple: binding.simple,
              },
            },
        bindings,
      },
    ],
  });
}
