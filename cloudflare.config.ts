import { defineConfig, exports, bindings } from "cf/config";
import { createHash } from "node:crypto";
import { limits } from "./routes.js";
import * as entrypoint from "./worker.js" with { type: "cf-worker" };
const name = process.env.RELAY_NAME || "dsh-connect";
// Give installations in the same account separate, stable numeric namespaces.
const namespace = String(
  1 +
    (createHash("sha256")
      .update("connect:" + name)
      .digest()
      .readUInt32BE(0) %
      2147483646),
);
export default defineConfig({
  worker: {
    name,
    entrypoint,
    compatibilityDate: "2026-07-01",
    workersDev: true,
    exports: { Room: exports.durableObject({ storage: "sqlite" }) },
    env: {
      ROOM: bindings.durableObject({ worker: name, exportName: "Room" }),
      UPGRADES: bindings.rateLimit({
        namespace,
        simple: { limit: limits.upgrades, period: 60 },
      }),
      HOST_HASH: bindings.text(process.env.HOST_HASH || ""),
    },
  },
});
