import { Miniflare } from "miniflare";
import { workerOptions } from "./scripts/worker-fixture.js";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { checkRelay } from "./relay-test.js";
import { WebSocket } from "ws";

// All fixtures are ephemeral. Never open deployment credentials here.
const token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token).digest("hex");
function makeWorker(legacy = false) {
  return new Miniflare(workerOptions({ HOST_HASH: hash }, legacy));
}
const mf = makeWorker();
const origin = (await mf.ready).origin;
console.log(origin);
if (process.argv.includes("--test")) {
  try {
    await checkRelay(origin, token);
  } finally {
    await mf.dispose();
  }

  const legacy = makeWorker(true);
  try {
    console.log("Worker with 0.7 bindings");
    await checkRelay((await legacy.ready).origin, token);
  } finally {
    await legacy.dispose();
  }
  await activation();
  process.env.HOST_HASH = hash;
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

// Exercise the shipped Worker code through a dashboard-style binding change.
async function activation() {
  const runtime = new Miniflare(workerOptions({ HOST_HASH: "" }));
  const base = (await runtime.ready).origin;
  const request = (path, options) => fetch(base + path, options);
  const proof = (config) =>
    request("/_setup/check", {
      method: "HEAD",
      headers: {
        "X-Connect-Check": createHash("sha256").update(config).digest("hex"),
      },
    });
  const code = "relay:" + hash;
  const wsUrl =
    base.replace("http:", "ws:") +
    "/v1/host/" +
    randomBytes(16).toString("hex");
  try {
    const initial = await request("/");
    assert.match(initial.headers.get("cache-control"), /no-store/);
    assert.match(
      initial.headers.get("content-security-policy"),
      /frame-ancestors 'none'/,
    );
    assert.match(await initial.text(), /CONNECT_SETUP/);
    const insecure = await runtime.dispatchFetch("http://relay.example.org/");
    assert.equal(insecure.status, 400);
    assert(!(await insecure.text()).includes("/_setup/client.js"));
    assert.equal(
      (await request("/", { method: "POST", body: code })).status,
      404,
    );
    assert.equal((await request("/health")).status, 404);
    assert.equal((await proof(code)).status, 404);
    const socket = new WebSocket(wsUrl, {
      headers: { authorization: "Bearer " + token },
    });
    await assert.rejects(once(socket, "open"), /403/);
    for (const bad of [
      { CONNECT_SETUP: "bad" },
      { HOST_HASH: "bad" },
      { HOST_HASH: hash, CONNECT_SETUP: code },
    ]) {
      await runtime.setOptions(workerOptions(bad));
      assert.equal((await request("/")).status, 503);
      assert.equal((await request("/_setup/client.js")).status, 503);
      assert.notEqual((await proof(code)).status, 204);
      assert.notEqual((await request("/health")).status, 200);
    }
    await runtime.setOptions(workerOptions({ CONNECT_SETUP: code }));
    assert.equal((await proof("web:" + hash)).status, 404);
    assert.equal((await proof(code)).status, 204);
    for (const path of [
      "/",
      "/client.js",
      "/_setup/client.js",
      "/connect-sw.js",
    ])
      assert.notEqual((await request(path)).status, 200);
    assert.deepEqual(await (await request("/health")).json(), { protocol: 1 });
    await checkRelay(base, token);
    await runtime.setOptions(workerOptions({ CONNECT_SETUP: "web:" + hash }));
    const full = process.env.RELAY_ONLY !== "1";
    assert.equal((await proof("web:" + hash)).status, full ? 204 : 404);
    if (full) {
      const doc = await (await request("/")).text();
      assert(
        doc.includes("/client.js?v=") &&
          !doc.includes(hash) &&
          !doc.includes("CONNECT_SETUP"),
      );
      assert.notEqual((await request("/_setup/client.js")).status, 200);
    }
    console.log(
      "Locked bootstrap, dashboard activation and deployment mode checks passed",
    );
  } finally {
    await runtime.dispose();
  }
}
