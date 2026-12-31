// The Cache API holds public app assets only. A paired device's private
// state uses a separate IndexedDB store and a non-exportable Web Crypto key.
import { siteKey } from "./site.js";
const name = siteKey("dsh.connect.cache.v1");
const store = "sealed";
const utf8 = new TextEncoder();
const octets = (hex) =>
  Uint8Array.from(hex.match(/../g), (v) => parseInt(v, 16));
let connection;
function open() {
  if (connection) return connection;
  const task = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      db.onclose = () => {
        connection = undefined;
      };
      resolve(db);
    };
  });
  connection = task.catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
async function run(write, submit) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, write ? "readwrite" : "readonly");
    tx.onabort = () => reject(tx.error);
    const req = submit(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
  });
}
const range = (prefix) => IDBKeyRange.bound(prefix, prefix + "\uffff");
function clearWhere(prefix, select) {
  return run(true, (db) => {
    const keys = db.getAllKeys(range(prefix));
    keys.onsuccess = () => {
      for (const key of keys.result) if (select(key)) db.delete(key);
    };
  }).catch(() => {});
}
export function removeCache(host = "") {
  return clearWhere(host ? host + "/" : "", () => true);
}
export function clearPreviews() {
  return clearWhere("", (key) => key.endsWith("/preview"));
}
export function pairingCache(info, valid) {
  const prefix = info.host + "/" + info.device + "/";
  let derived,
    previewIV,
    update = Promise.resolve();
  async function derive() {
    const root = await crypto.subtle.importKey(
      "raw",
      octets(info.secret),
      "HKDF",
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: octets(info.host),
        info: utf8.encode(name + "/" + info.device),
      },
      root,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }
  const key = () => (derived ??= derive());
  const params = (id, iv) => ({
    name: "AES-GCM",
    iv,
    additionalData: utf8.encode(id),
  });
  return {
    async read(label, deadline) {
      // A blocked/private store or a cold disk must never block host login.
      const id = prefix + label;
      let timer;
      try {
        const pair = await Promise.race([
          Promise.all([run(false, (db) => db.get(id)), key()]),
          new Promise((resolve) => {
            timer = setTimeout(
              resolve,
              deadline ?? (label === "preview" ? 8000 : 700),
            );
          }),
        ]);
        const [result, decryptionKey] = pair ?? [];
        if (!result || !valid(label)) return;
        const plain = await crypto.subtle.decrypt(
          params(id, result.iv),
          decryptionKey,
          result.box,
        );
        if (valid(label)) {
          if (label === "preview") previewIV = result.iv;
          return new Uint8Array(plain);
        }
      } catch {
        // Corruption, eviction and unsupported Web Crypto are cache misses.
      } finally {
        clearTimeout(timer);
      }
    },
    async write(label, bytes, current = () => true) {
      if (bytes.byteLength > 6 * 1024 * 1024) return;
      try {
        const id = prefix + label;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const box = await crypto.subtle.encrypt(
          params(id, iv),
          await key(),
          bytes,
        );
        await run(true, (db) => {
          if (!valid(label) || !current()) return;
          if (label === "preview") previewIV = iv;
          return db.put({ iv, box }, id);
        });
      } catch {
        // Quota is optional. Do not evict another pairing or block the app.
      }
    },
    // Saving the scroll position during offline reading must not extend
    // expiration, overwrite a newer tab, or recreate a cleared preview.
    move(bytes, current) {
      const id = prefix + "preview";
      update = update
        .then(async () => {
          if (!previewIV || !current() || !valid("preview")) return;
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const box = await crypto.subtle.encrypt(
            params(id, iv),
            await key(),
            bytes,
          );
          await run(true, (db) => {
            const req = db.get(id);
            req.onsuccess = () => {
              if (
                !current() ||
                !valid("preview") ||
                !previewIV.every((n, i) => req.result?.iv?.[i] === n)
              )
                return;
              db.put({ iv, box }, id);
              previewIV = iv;
            };
          });
        })
        .catch(() => {});
      return update;
    },
    delete(label) {
      return run(true, (db) => db.delete(prefix + label)).catch(() => {});
    },
    discardReadPreview() {
      // Another tab might have replaced the expired record since our read.
      const iv = previewIV,
        id = prefix + "preview";
      return run(true, (db) => {
        if (!iv || !valid("preview")) return;
        const read = db.get(id);
        read.onsuccess = () => {
          if (iv.every((n, i) => read.result?.iv?.[i] === n)) db.delete(id);
        };
      }).catch(() => {});
    },
    prune(digests) {
      return clearWhere(
        info.host + "/",
        (id) =>
          valid("code") &&
          (!id.startsWith(prefix) ||
            (!id.endsWith("/preview") &&
              !id.endsWith("/profile") &&
              !digests.has(id.slice(prefix.length)))),
      );
    },
  };
}
const official =
  /^plugins\/\?\?@deepseek-ai\/dsh-[a-z0-9-]+\/client\.js&rev=[a-f0-9]{12,64}$/;
const integrity = /^sha256-[A-Za-z0-9+/]{43}=$/;
export function officialModule(url, digest) {
  return (
    typeof url === "string" &&
    typeof digest === "string" &&
    official.test(url) &&
    integrity.test(digest)
  );
}

// The host must send a fresh authenticated graph first. Only a GET for its
// exact script in the live session qualifies. Browser SRI checks warm loads
// too. No response metadata, credentials, configs or private URLs are saved.
export function moduleCache(cache, manifest) {
  const eligible = new Map(
    Object.entries(manifest || {})
      .filter(([url, sri]) => officialModule(url, sri))
      .slice(0, 384),
  );
  const pending = new Map();
  const restored = new Set();
  let budget = 32 * 1024 * 1024;
  cache.prune(new Set(eligible.values()));
  return {
    async lookup(path) {
      const url = path.slice(1);
      const sri = eligible.get(url);
      if (!sri) return;
      const data = await cache.read(sri);
      if (data?.length > 1 && data[0] <= 1) {
        restored.add(url);
        return {
          status: 200,
          body: data.slice(1).buffer,
          zip: !!data[0],
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "no-store",
          },
        };
      }
    },
    capture(path, msg, bytes) {
      const url = path.slice(1);
      if (
        !eligible.has(url) ||
        msg.status !== 200 ||
        !bytes.length ||
        bytes.length > Math.min(budget, 6 * 1024 * 1024 - 1) ||
        !/javascript/i.test(msg.headers?.["content-type"])
      )
        return;
      budget -= bytes.length;
      const encoded = new Uint8Array(1 + bytes.length);
      encoded[0] = msg.zip ? 1 : 0;
      encoded.set(bytes, 1);
      pending.set(url, encoded);
    },
    loaded(url) {
      const data = pending.get(url);
      pending.delete(url);
      restored.delete(url);
      if (data) void cache.write(eligible.get(url), data);
    },
    failed(url) {
      pending.delete(url);
      if (!restored.delete(url)) return false;
      // A corrupt or incompatible local response gets one clean network try.
      cache.delete(eligible.get(url));
      eligible.delete(url);
      return true;
    },
  };
}
