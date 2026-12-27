import Noise from "noise-handshake";
import Cipher from "noise-handshake/cipher.js";
import dh from "noise-handshake/dh.js";
import { Buffer } from "buffer";
export const keypair = () => dh.generateKeyPair();
export const bytes = (x) => Buffer.from(x, "hex");
export const hex = (x) => Buffer.from(x).toString("hex");
export function noise(pair, room, remote) {
  const n = new Noise("IK", !!remote, pair);
  n.initialise(Buffer.from("DSH Connect/v1/" + room), remote);
  return n;
}
// One ordered reliable carrier per Noise session. Rekey by reconnecting.
// Prefix each encrypted fragment with a continuation flag inside the ciphertext.
export function channel(n, write) {
  if (!n.complete) throw Error("handshake incomplete");
  const tx = new Cipher(n.tx),
    rx = new Cipher(n.rx);
  let pieces = [],
    size = 0;
  const max = 48 * 1024 * 1024,
    chunk = 32768;
  return {
    send(msg) {
      const data = Buffer.from(JSON.stringify(msg));
      if (data.length > max || tx.nonce > 0x70000000)
        throw Error("message limit");
      for (let i = 0; i < data.length; i += chunk) {
        const b = Buffer.concat([
          Buffer.from([Number(i + chunk < data.length)]),
          data.subarray(i, i + chunk),
        ]);
        write(Buffer.from(tx.encrypt(b)).toString("base64"));
      }
    },
    receive(frame) {
      if (frame.length > 49000 || rx.nonce > 0x70000000)
        throw Error("record limit");
      const part = rx.decrypt(Buffer.from(frame, "base64"));
      if ((size += part.length - 1) > max) throw Error("message limit");
      pieces.push(part.subarray(1));
      if (part[0]) return;
      const msg = JSON.parse(Buffer.concat(pieces).toString());
      pieces = [];
      size = 0;
      return msg;
    },
  };
}
