// A deterministic provider confined to disposable test hosts.
import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
export const name = "connect-test-model";
export const inject = ["llm"];
export function apply(ctx) {
  if (process.env.CONNECT_TEST_FIXTURE !== "1")
    throw Error("Temporary host only");
  const host = process.env.CONNECT_TEST_HOST;
  if (!["Mobile", "Office"].includes(host)) throw Error("Missing test host");
  const model = {
    provider: "connect-test",
    id: "local",
    name: "Connect Fixture",
    contextWindow: 32768,
  };
  const adapter = {
    providerInfo: (id) => ({ id, name: "Local Test" }),
    providerRetryPolicy: () => undefined,
    imageRequestPricing: () => undefined,
    listModels: async () => [model],
    resolveModel: async () => model,
    prepareCall: async () => ({ model, stream }),
  };
  async function* stream({ messages, signal }) {
    signal?.throwIfAborted();
    const prompt =
      JSON.stringify(messages)
        .match(/connect-test-\w+/g)
        ?.at(-1) || "no-marker";
    const trace = process.env.CONNECT_TEST_TRACE;
    const split = trace && prompt === "connect-test-splitOnce";
    const record = (event) =>
      appendFileSync(join(trace, "events"), host + " " + event + "\n", {
        mode: 0o600,
      });
    const first = "First part from " + host;
    const last = " and second part from " + host + ".";
    const text = split
      ? first + last
      : trace && prompt === "connect-test-sameTitle"
        ? "Shared session"
        : "Fixture reply " + prompt + " from " + host;
    if (split) record("received");
    if (trace && prompt === "connect-test-onlyDraft") record("draft-sent");
    yield { type: "block-start", index: 0, blockType: "text" };
    yield { type: "text-delta", index: 0, text: split ? first : text };
    if (split) {
      record("paused");
      const until = Date.now() + 90000;
      while (!existsSync(join(trace, "release"))) {
        if (Date.now() > until)
          throw Error("Test did not release the paused response");
        await delay(50, undefined, { signal });
      }
      yield { type: "text-delta", index: 0, text: last };
      record("finished");
    }
    yield { type: "block-end", index: 0, block: { type: "text", text } };
    yield { type: "finish", reason: { kind: "stop" } };
  }
  ctx.llm.registerAdapter([model.provider], adapter);
}
