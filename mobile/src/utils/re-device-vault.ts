// Only a non-exportable key is persisted in IndexedDB. Copying Taro storage
// to a different browser cannot unlock this device's snapshots or drafts.
let deviceKey: Promise<CryptoKey> | undefined;

async function openDeviceKey() {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) throw new Error("此设备不支持安全离线存储，请联网操作");
  const fresh = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return new Promise<CryptoKey>((resolve, reject) => {
    const open = indexedDB.open("tianshu-offline-device", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("安全存储不可用，请关闭其他页面后重试"));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("keys", "readwrite");
      const store = tx.objectStore("keys");
      const read = store.get("re-v1");
      read.onsuccess = () => {
        if (!read.result) store.put(fresh, "re-v1");
      };
      tx.oncomplete = () => {
        db.close();
        resolve(read.result || fresh);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

function key() {
  return deviceKey ??= openDeviceKey().catch((err) => {
    deviceKey = undefined;
    throw err;
  });
}
function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16_384) binary += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(binary);
}

export async function seal(value: unknown, scope: string) {
  const k = await key();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(scope);
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, k, new TextEncoder().encode(JSON.stringify(value)));
  return base64(iv) + base64(new Uint8Array(body));
}

export async function unseal<T>(raw: string, scope: string): Promise<T> {
  const k = await key();
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const additionalData = new TextEncoder().encode(scope);
  const body = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData }, k, bytes.subarray(12));
  return JSON.parse(new TextDecoder().decode(body)) as T;
}
