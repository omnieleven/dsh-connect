import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { checkRelay } from "./relay-test.js";

// All fixtures are ephemeral. Never open deployment credentials here.
const token = randomBytes(32).toString("hex");
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 0,
    workers: [
      {
        name: "test",
        modules: true,
        scriptPath: ".cloudflare/output/v1/workers/default/bundle/index.js",
        compatibilityDate: "2026-07-01",
        durableObjects: { ROOM: { className: "Room", useSQLite: true } },
        bindings: {
          HOST_HASH: createHash("sha256").update(token).digest("hex"),
        },
      },
    ],
  }),
);
const origin = (await mf.ready).origin;
console.log(origin);
if (process.argv.includes("--test")) {
  try {
    await checkRelay(origin, token);
  } finally {
    await mf.dispose();
  }

  process.env.HOST_HASH = createHash("sha256").update(token).digest("hex");
  process.env.PORT = "0";
  process.env.BIND = "127.0.0.1";
  const { server } = await import("./server.js");
  if (!server.listening) await once(server, "listening");
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    console.log("Self-hosted", base);
    await checkRelay(base, token);
  } finally {
    server.close();
  }
}
