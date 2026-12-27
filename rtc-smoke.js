import { RTCPeerConnection } from "werift";
import { WebSocket } from "ws";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { channel, noise, keypair, hex, bytes } from "./channel.js";
const dir = process.env.CONNECT_DIR || ".private";
const cfg = JSON.parse(readFileSync(dir + "/host.json"));
const key = keypair();
const invite = new URL(
  execFileSync(process.execPath, ["manage.js", "invite"], { encoding: "utf8" })
    .trim()
    .split("\n")
    .at(-1),
);
const code = JSON.parse(Buffer.from(invite.hash.slice(1), "base64url")).invite;
const pc = new RTCPeerConnection({
  iceServers: [],
  iceUseDefaultStunServer: false,
  iceAdditionalHostAddresses: ["127.0.0.1"],
});
const n = noise(key, cfg.room, bytes(cfg.publicKey));
const ws = new WebSocket(
  new URL(
    "/v1/join/" + cfg.room,
    process.env.TEST_RELAY || cfg.relay || cfg.url,
  ).href.replace(/^http/, "ws"),
);
pc.connectionStateChange.subscribe((s) => console.log("state", s));
ws.on("close", (c) => console.log("closed", c));
const clock = setTimeout(() => {
  console.error("timeout");
  process.exit(1);
}, 30000);
let pipe, rtc;
ws.on("open", () => ws.send(hex(n.send())));
ws.on("message", async (frame) => {
  if (!pipe) {
    n.recv(bytes(frame.toString()));
    pipe = channel(n, (x) => (rtc ? rtc.send(x) : ws.send(x)));
    pipe.send({ t: "auth", invite: code, name: "rtc integration" });
    return;
  }
  const m = pipe.receive(frame.toString());
  if (!m) return;
  console.log("host", m.t);
  if (m.t === "ready") pipe.send({ t: "rtc" });
  if (m.t === "offer") {
    await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    pipe.send({ t: "answer", sdp: pc.localDescription.sdp });
  }
});
pc.onDataChannel.subscribe((dc) => {
  console.log("data channel", dc.readyState);
  const ready = () => {
    if (!rtc) {
      pipe.send({ t: "switch" });
      rtc = dc;
    }
  };
  dc.onMessage.subscribe(async (data) => {
    const msg = pipe.receive(data.toString());
    if (!msg) return;
    if (msg.t === "direct") pipe.send({ t: "manifest" });
    if (msg.t === "manifest") {
      assert(msg.graph.entries.some((e) => e.id === "dsh-connect"));
      assert(
        msg.graph.entries.some(
          (e) => e.id === "@deepseek-ai/dsh-client-ui-workspace",
        ),
      );
      console.log("Noise over RTC: host manifest OK");
      pipe.send({ t: "socket", i: 2, path: "/api/remote.mux" });
    }
    if (msg.t === "open") {
      console.log("Noise over RTC: mux OK");
      ws.close();
      clearTimeout(clock);
      execFileSync(process.execPath, [
        "manage.js",
        "revoke",
        hex(key.publicKey),
      ]);
      await pc.close();
    }
  });
  dc.stateChanged.subscribe((s) => {
    if (s === "open") ready();
  });
  if (dc.readyState === "open") ready();
});
