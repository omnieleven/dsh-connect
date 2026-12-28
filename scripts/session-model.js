// A deterministic provider confined to disposable test hosts.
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
    const text = "Fixture reply " + prompt + " from " + host;
    yield { type: "block-start", index: 0, blockType: "text" };
    yield { type: "text-delta", index: 0, text };
    yield { type: "block-end", index: 0, block: { type: "text", text } };
    yield { type: "finish", reason: { kind: "stop" } };
  }
  ctx.llm.registerAdapter([model.provider], adapter);
}
