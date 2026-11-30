interface MiniRandomResult { randomValues: ArrayBuffer }
interface MiniRandomApi {
  getRandomValues(options: {
    length: number;
    success: (result: MiniRandomResult) => void;
    fail: () => void;
  }): MiniRandomResult | void;
}
declare const wx: MiniRandomApi | undefined;

const unavailable = () => new Error("设备的安全随机数不可用，无法加密数据");
let androidSource: {bridge: PlusAndroid; generator: PlusAndroidInstanceObject} | undefined;

function androidRandom(out: Uint8Array) {
  const bridge = plus.android;
  if (!androidSource || androidSource.bridge !== bridge) {
    const generator = bridge.newObject("java.security.SecureRandom");
    if (!generator) throw unavailable();
    androidSource = {bridge, generator};
  }
  for (let offset = 0; offset < out.length; offset += 4) {
    const word = bridge.invoke(androidSource.generator, "nextInt");
    if (!Number.isInteger(word) || word < -2147483648 || word > 2147483647) throw unavailable();
    for (let i = 0; i < Math.min(4, out.length - offset); i++) {
      out[offset + i] = (word >>> (i * 8)) & 255;
    }
  }
}

function iosRandom(out: Uint8Array) {
  const bridge = plus.ios;
  let offset = 0;
  while (offset < out.length) {
    const uuid = bridge.invoke("NSUUID", "UUID");
    if (!uuid) throw unavailable();
    let text: string;
    try {
      text = bridge.invoke(uuid, "UUIDString");
    } finally {
      bridge.deleteObject(uuid);
    }
    if (typeof text !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) throw unavailable();
    const hex = text.replace(/-/g, "");
    // NSUUID uses UUIDv4. Discard both complete bytes containing fixed version/variant bits.
    for (let i = 0; i < 16 && offset < out.length; i++) {
      if (i !== 6 && i !== 8) out[offset++] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
  }
}

/** Secure entropy is scoped to one synchronous operation. WeChat supplies it via a callback. */
export function withSecureRandom<T>(length: number, use: (bytes: Uint8Array) => T): T | Promise<T> {
  if (!Number.isInteger(length) || length < 1 || length > 65536) throw new RangeError("安全随机数长度无效");
  function consume(bytes: Uint8Array): T {
    try { return use(bytes); } finally { bytes.fill(0); }
  }
  const out = new Uint8Array(length);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(out);
    return consume(out);
  }
  if (typeof plus !== "undefined" && (plus.os?.name === "Android" || plus.os?.name === "iOS")) {
    try {
      if (plus.os.name === "Android") androidRandom(out);
      else iosRandom(out);
    } catch {
      out.fill(0);
      throw unavailable();
    }
    return consume(out);
  }
  if (typeof wx !== "undefined" && typeof wx.getRandomValues === "function") {
    return new Promise<Uint8Array>((resolve, reject) => {
      function success(result: MiniRandomResult) {
        const bytes = result?.randomValues;
        if (Object.prototype.toString.call(bytes) !== "[object ArrayBuffer]" || bytes.byteLength !== length) reject(unavailable());
        else resolve(new Uint8Array(bytes));
      }
      const direct = wx!.getRandomValues({length, success, fail: () => reject(unavailable())});
      if (direct && direct.randomValues) success(direct);
    }).then(consume);
  }
  throw unavailable();
}
