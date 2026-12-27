import { defineConfig, exports, bindings } from "cf/config";
import * as entrypoint from "./worker.js" with { type: "cf-worker" };
const name = process.env.RELAY_NAME || "dsh-connect";
export default defineConfig({
  worker: {
    name,
    entrypoint,
    compatibilityDate: "2026-07-01",
    workersDev: true,
    exports: { Room: exports.durableObject({ storage: "sqlite" }) },
    env: {
      ROOM: bindings.durableObject({ worker: name, exportName: "Room" }),
      HOST_HASH: bindings.text(process.env.HOST_HASH || ""),
    },
  },
});
