/** Kullanıcıya olduğu gibi gösterilebilecek hata. message içinde gizli bilgi olmamalı. */
export class UserError extends Error {
  constructor(message, code = "INVALID", status = 400, extra = undefined) {
    super(message);
    this.name = "UserError";
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

/** Log ve hata mesajlarından token benzeri değerleri temizler. */
export function redact(value, secrets = []) {
  let text = String(value ?? "");
  for (const secret of secrets) {
    if (secret && secret.length >= 6) text = text.split(secret).join("[gizli]");
  }
  return text
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}/g, "[gizli]")
    .replace(/github_pat_[A-Za-z0-9_]{20,}/g, "[gizli]")
    .replace(/(authorization["']?\s*[:=]\s*["']?)(bearer|basic|token)\s+[^\s"',}]+/gi, "$1$2 [gizli]")
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1[gizli]@");
}
