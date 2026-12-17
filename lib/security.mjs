import crypto from "node:crypto";
import { UserError } from "./errors.mjs";

const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function randomId(bytes = 16) {
  return b64url(crypto.randomBytes(bytes));
}

function hmac(secret, text) {
  return crypto.createHmac("sha256", secret).update(text).digest();
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  if (x.length !== y.length) {
    crypto.timingSafeEqual(x, x); // sabit süreye yakın davran
    return false;
  }
  return crypto.timingSafeEqual(x, y);
}

/** kind+id için süreli imza: "<expUnix>.<imza>" */
export function signToken(secret, kind, id, ttlSeconds = 24 * 3600, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  return `${exp}.${b64url(hmac(secret, `${kind}:${id}:${exp}`))}`;
}

export function verifyToken(secret, kind, id, token, now = Date.now()) {
  const [expText, sig] = String(token ?? "").split(".");
  const exp = Number(expText);
  if (!exp || !sig || exp < Math.floor(now / 1000)) return false;
  return safeEqual(sig, b64url(hmac(secret, `${kind}:${id}:${exp}`)));
}

/** IP adresini saklamadan sayaç anahtarı üretir. */
export function ipKey(secret, ip) {
  return b64url(hmac(secret, `ip:${ip || "bilinmiyor"}`)).slice(0, 22);
}

/**
 * Saatlik pencere sayaçlı hız sınırı. Sınır aşılırsa UserError(429).
 * (Blobs atomik artırma sunmaz; amaç kaba kötüye kullanımı engellemek.)
 */
export async function rateLimit(store, bucket, key, limit, now = Date.now()) {
  const hour = Math.floor(now / 3600000);
  const storeKey = `rl/${bucket}/${hour}/${key}`;
  const current = (await store.getJSON(storeKey))?.count ?? 0;
  if (current >= limit) {
    throw new UserError("Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.", "RATE_LIMIT", 429);
  }
  await store.setJSON(storeKey, { count: current + 1 });
}
