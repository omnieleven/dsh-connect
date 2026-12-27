// Optional v1 extension inside the encrypted tunnel. DSH still receives a
// complete, current opening frame. Never synthesize cursors or skip a stream.
const MAX_PAGE = 2 * 1024 * 1024;
const MAX_RECORDS = 4096;
const MAX_TEXTS = 80;
const sha = /^[a-f0-9]{64}$/;
export function follow(text) {
  if (
    typeof text !== "string" ||
    text.length > 8192 ||
    !text.includes("session/follow")
  )
    return;
  try {
    const msg = JSON.parse(text);
    const session = msg.payload?.args?.request?.address?.sessionId;
    if (
      msg.type === "open" &&
      msg.endpoint === "session/follow" &&
      typeof session === "string" &&
      typeof msg.streamId === "string" &&
      msg.streamId.length <= 128
    )
      return { session, stream: msg.streamId };
  } catch {}
}
export function pageFrame(data) {
  if (
    typeof data !== "string" ||
    data.length > MAX_PAGE ||
    !data.includes('"streamId"')
  )
    return;
  try {
    const frame = JSON.parse(data);
    if (typeof frame.streamId === "string") return frame;
  } catch {}
}
export function recordsOf(frame) {
  const value = frame?.value;
  return frame?.type === "item" &&
    value?.type === "snapshot" &&
    Array.isArray(value.records) &&
    value.records.length <= MAX_RECORDS
    ? value.records
    : undefined;
}
// Only visible, durable, plain text is eligible for a disk-backed offer.
// Hidden state and the remainder of the envelope always come from the host.
export function chatMessage(row) {
  if (row?.type !== "event") return;
  const event = row.event;
  const user = event?.type === "user/message";
  if (!user && event?.type !== "assistant/message") return;
  const message = user ? event.data : event.data?.message;
  if (
    message?.role !== (user ? "user" : "assistant") ||
    message?.source?.kind !== (user ? "user" : "model") ||
    !Array.isArray(message.content) ||
    (event.surfaceOp !== undefined && event.surfaceOp !== "append")
  )
    return;
  return message;
}
function singleText(row) {
  const message = chatMessage(row);
  if (!message) return;
  const blocks = message.content.filter((b) => b?.type === "text");
  if (blocks.length === 1) return blocks[0];
}
function select(records, seqs) {
  if (
    !Array.isArray(seqs) ||
    !seqs.length ||
    seqs.length > MAX_TEXTS ||
    !seqs.every(Number.isSafeInteger)
  )
    return;
  const map = new Map(records.map((record) => [record?.event?.seq, record]));
  if (map.size !== records.length || new Set(seqs).size !== seqs.length) return;
  const slots = seqs.map((seq) => singleText(map.get(seq)));
  return slots.every(Boolean) ? slots : undefined;
}
// The host compares its new snapshot with the client's digest before omitting
// anything. A trimmed, edited or otherwise divergent page goes through whole.
export function delta(frame, hint, digest) {
  const records = recordsOf(frame);
  if (!records || !hint || typeof hint.id !== "string" || !sha.test(hint.id))
    return;
  if (hint.kind === "prefix") {
    if (
      !Number.isInteger(hint.count) ||
      hint.count < 1 ||
      hint.count > records.length
    )
      return;
    const shared = records.slice(0, hint.count);
    if (digest(JSON.stringify(shared)) !== hint.id) return;
    frame.value.records = records.slice(hint.count);
  } else if (hint.kind === "text") {
    const fields = select(records, hint.seqs);
    if (!fields || !fields.every((item) => typeof item.text === "string"))
      return;
    if (
      digest(
        JSON.stringify(fields.map((item, i) => [hint.seqs[i], item.text])),
      ) !== hint.id
    )
      return;
    for (const item of fields) item.text = null;
  } else return;
  return { data: JSON.stringify(frame), delta: hint.id };
}
export function expand(frame, id, offer) {
  const records = recordsOf(frame);
  if (!records || !offer || id !== offer.hint.id)
    throw Error("Missing history base");
  if (offer.hint.kind === "prefix") {
    if (offer.rows.length + records.length > MAX_RECORDS)
      throw Error("Oversize history");
    frame.value.records = [...offer.rows, ...records];
  } else {
    const fields = select(records, offer.hint.seqs);
    if (!fields || fields.some((f) => f.text !== null))
      throw Error("History mismatch");
    for (const [i, field] of fields.entries()) field.text = offer.rows[i][1];
  }
  return JSON.stringify(frame);
}

export async function historyBase(session, rows, kind = "prefix") {
  if (
    !rows?.length ||
    rows.length > (kind === "prefix" ? MAX_RECORDS : MAX_TEXTS)
  )
    return;
  const data = JSON.stringify(rows);
  if (data.length > MAX_PAGE) return;
  const encoded = new TextEncoder().encode(data);
  if (encoded.byteLength < 512 || encoded.byteLength > MAX_PAGE) return;
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const id = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const range =
    kind === "prefix"
      ? { count: rows.length }
      : { seqs: rows.map(([seq]) => seq) };
  return { session, rows, hint: { id, kind, ...range } };
}
