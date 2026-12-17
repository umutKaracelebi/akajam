/**
 * Sunucu yapılandırması — yalnızca ortam değişkenlerinden okunur.
 * Gizli değerler (GITHUB_TOKEN, UPLOAD_SECRET, JAM_ACCESS_CODE) asla yanıtlara konmaz.
 */
import { LIMITS } from "../web/shared/rules.js";

const MB = 1024 * 1024;

function intEnv(env, name, fallback, max) {
  const value = Number.parseInt(env[name] ?? "", 10);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(value, max);
}

export function loadConfig(env = process.env) {
  const repo = (env.GITHUB_REPO || "umutKaracelebi/akajam").trim();
  const closeAt = env.SUBMISSIONS_CLOSE_AT ? new Date(env.SUBMISSIONS_CLOSE_AT) : null;
  return {
    jamName: env.JAM_NAME || "Akajam 2026",
    githubToken: env.GITHUB_TOKEN || "",
    repo,
    branch: (env.GITHUB_BRANCH || "main").trim(),
    repoPublic: env.REPO_PUBLIC !== "false",
    uploadSecret: env.UPLOAD_SECRET || "",
    accessCode: (env.JAM_ACCESS_CODE || "").trim(),
    closeAt: closeAt && !Number.isNaN(closeAt.getTime()) ? closeAt : null,
    limits: {
      chunkSize: LIMITS.chunkSize,
      // Varsayılan: Akajam sınır koymaz, yalnızca GitHub'ın kuralları geçerli (LIMITS).
      // Organizatör isterse ortam değişkenleriyle DAHA DÜŞÜK sınır koyabilir.
      maxFiles: intEnv(env, "MAX_FILES", LIMITS.maxFiles, LIMITS.maxFiles),
      maxFileBytes: Math.min(intEnv(env, "MAX_FILE_MB", 0, 100) * MB || LIMITS.maxFileBytes, LIMITS.maxFileBytes),
      maxTotalBytes: intEnv(env, "MAX_TOTAL_MB", LIMITS.maxTotalBytes / MB, LIMITS.maxTotalBytes / MB) * MB,
    },
    rate: {
      uploadsPerHour: intEnv(env, "RATE_UPLOADS_PER_HOUR", 12, 1000),
      chunksPerHour: intEnv(env, "RATE_CHUNKS_PER_HOUR", 3000, 100000),
      submitsPerHour: intEnv(env, "RATE_SUBMITS_PER_HOUR", 8, 1000),
    },
  };
}

/** Eksik zorunlu ayarların adlarını döndürür (değerlerini değil). */
export function missingSettings(config) {
  const missing = [];
  if (!config.githubToken) missing.push("GITHUB_TOKEN");
  if (!config.uploadSecret || config.uploadSecret.length < 32) missing.push("UPLOAD_SECRET (en az 32 karakter)");
  return missing;
}

/** Tarayıcıya gönderilebilecek, gizli olmayan ayarlar. */
export function publicConfig(config) {
  return {
    jamName: config.jamName,
    repo: config.repo,
    repoUrl: `https://github.com/${config.repo}`,
    repoPublic: config.repoPublic,
    accessCodeRequired: Boolean(config.accessCode),
    closeAt: config.closeAt ? config.closeAt.toISOString() : null,
    limits: config.limits,
    ready: missingSettings(config).length === 0,
  };
}
