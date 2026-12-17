/**
 * HTTP uç noktaları. Netlify function dosyaları bunları ince sarmalayıcılarla çağırır;
 * testler ve yerel geliştirme sunucusu doğrudan kullanır.
 *
 * ctx: { store, config, ip, origin, github, remote, triggerProcess(jobId, sig) }
 */
import crypto from "node:crypto";
import { UserError, redact } from "./errors.mjs";
import { missingSettings, publicConfig } from "./config.mjs";
import { processJob } from "./process.mjs";
import { chunkKey, chunkPrefix, jobKey, uploadMetaKey } from "./keys.mjs";
import { ipKey, randomId, rateLimit, safeEqual, signToken, verifyToken } from "./security.mjs";
import { parseGitHubRepoUrl, validateSubmission } from "../web/shared/rules.js";

const ID_RE = /^[A-Za-z0-9_-]{16,40}$/;
const QUEUE_TIMEOUT_MS = 3 * 60 * 1000;
const PROCESS_TIMEOUT_MS = 16 * 60 * 1000;
const GRACE_MS = 30 * 60 * 1000;

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function fail(error, ctx) {
  if (error instanceof UserError) {
    return json(error.status, { ok: false, error: error.message, code: error.code, ...(error.extra ?? {}) });
  }
  const secrets = [ctx?.config?.githubToken, ctx?.config?.uploadSecret, ctx?.config?.accessCode];
  console.error("[akajam] beklenmeyen hata:", redact(error?.stack || error, secrets));
  return json(500, { ok: false, error: "Sunucuda beklenmeyen bir hata oldu. Biraz sonra tekrar deneyin.", code: "INTERNAL" });
}

async function readJson(req, maxBytes = 64 * 1024) {
  const text = await req.text();
  if (text.length > maxBytes) throw new UserError("İstek çok büyük.", "TOO_LARGE", 413);
  try {
    const value = JSON.parse(text || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new UserError("İstek okunamadı.", "BAD_JSON");
  }
}

function requireReady(config) {
  const missing = missingSettings(config);
  if (missing.length) {
    console.error(`[akajam] eksik ortam değişkenleri: ${missing.join(", ")}`);
    throw new UserError("Teslim sistemi henüz yapılandırılmadı. Organizatöre haber verin.", "NOT_CONFIGURED", 503);
  }
}

function requireOpen(config, startedAt) {
  if (!config.closeAt) return;
  const now = Date.now();
  const close = config.closeAt.getTime();
  // Kapanıştan önce başlamış yüklemeler 30 dk ek süreyle tamamlanabilir
  if (now > close && !(startedAt && startedAt <= close && now <= close + GRACE_MS)) {
    throw new UserError("Teslim süresi doldu.", "CLOSED", 403);
  }
}

function requireAccessCode(config, code) {
  if (config.accessCode && !safeEqual(String(code ?? "").trim(), config.accessCode)) {
    throw new UserError("Jam erişim kodu hatalı.", "BAD_ACCESS_CODE", 403, { field: "accessCode" });
  }
}

export async function handleConfig(req, ctx) {
  return json(200, { ok: true, ...publicConfig(ctx.config), serverTime: new Date().toISOString() });
}

/**
 * POST { size, fileCount, chunkSize, chunkHashes: [sha256...], accessCode } → yeni yükleme oturumu.
 * İstemci her parçanın özetini baştan bildirir; sunucu her parçayı bu listeye göre doğrular.
 */
export async function handleUploadInit(req, ctx) {
  try {
    if (req.method !== "POST") return json(405, { ok: false, error: "POST bekleniyor." });
    const { config, store } = ctx;
    requireReady(config);
    requireOpen(config);
    const body = await readJson(req, 512 * 1024);
    requireAccessCode(config, body.accessCode);
    const size = Number(body.size);
    const fileCount = Number(body.fileCount);
    const chunkSize = config.limits.chunkSize;
    const zipOverhead = Math.min(config.limits.maxFiles, Math.max(fileCount, 0)) * 400 + 1024;
    if (!Number.isInteger(size) || size <= 22) throw new UserError("Geçersiz paket boyutu.", "BAD_SIZE");
    if (size > config.limits.maxTotalBytes + zipOverhead) {
      throw new UserError(
        `Teslim toplamı ${Math.round(config.limits.maxTotalBytes / 1048576)} MB'ı aşıyor. GitHub tek seferde en fazla ~2 GB kabul ediyor.`,
        "TOO_LARGE",
        413,
      );
    }
    if (!Number.isInteger(fileCount) || fileCount < 1 || fileCount > config.limits.maxFiles)
      throw new UserError(`Dosya sayısı 1 ile ${config.limits.maxFiles} arasında olmalı.`, "TOO_MANY_FILES");
    if (Number(body.chunkSize) !== chunkSize) throw new UserError("Sayfa güncel değil; sayfayı yenileyip tekrar deneyin.", "BAD_CHUNK_SIZE", 409);
    const chunkCount = Math.ceil(size / chunkSize);
    const hashes = Array.isArray(body.chunkHashes) ? body.chunkHashes.map(String) : [];
    if (hashes.length !== chunkCount || !hashes.every((h) => /^[0-9a-f]{64}$/.test(h))) {
      throw new UserError("Geçersiz paket özeti.", "BAD_HASH");
    }
    await rateLimit(store, "upload", ipKey(config.uploadSecret, ctx.ip), config.rate.uploadsPerHour);

    const id = randomId();
    const manifest = crypto.createHash("sha256").update(hashes.join("")).digest("hex");
    const meta = { id, size, fileCount, chunkSize, chunkCount, chunkHashes: hashes, manifest, createdAt: Date.now() };
    await store.setJSON(uploadMetaKey(id), meta);
    return json(200, {
      ok: true,
      uploadId: id,
      token: signToken(config.uploadSecret, "upload", id, 48 * 3600),
      chunkSize,
      chunkCount,
      manifest,
    });
  } catch (error) {
    return fail(error, ctx);
  }
}

async function loadUpload(ctx, id, token) {
  if (!ID_RE.test(id ?? "") || !verifyToken(ctx.config.uploadSecret, "upload", id, token)) {
    throw new UserError("Yükleme oturumu geçersiz veya süresi dolmuş. Baştan başlayın.", "BAD_UPLOAD_TOKEN", 403);
  }
  const meta = await ctx.store.getJSON(uploadMetaKey(id));
  if (!meta) throw new UserError("Yükleme bulunamadı. Baştan başlayın.", "UPLOAD_MISSING", 404);
  return meta;
}

async function receivedChunks(store, id) {
  const keys = await store.list(chunkPrefix(id));
  return keys.map((key) => Number(key.split("/").pop())).filter(Number.isInteger).sort((a, b) => a - b);
}

/** PUT ?id&index, başlık: X-Upload-Token; gövde: ham bayt (özeti init'te bildirilen değerle eşleşmeli) */
export async function handleUploadChunk(req, ctx) {
  try {
    if (req.method !== "PUT") return json(405, { ok: false, error: "PUT bekleniyor." });
    const { config, store } = ctx;
    requireReady(config);
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    const index = Number(url.searchParams.get("index"));
    const meta = await loadUpload(ctx, id, req.headers.get("x-upload-token"));
    requireOpen(config, meta.createdAt);
    if (meta.locked) throw new UserError("Bu yükleme zaten teslim edildi.", "UPLOAD_LOCKED", 409);
    if (!Number.isInteger(index) || index < 0 || index >= meta.chunkCount) throw new UserError("Geçersiz parça numarası.", "BAD_INDEX");
    await rateLimit(store, "chunk", ipKey(config.uploadSecret, ctx.ip), config.rate.chunksPerHour);

    const expected = index === meta.chunkCount - 1 ? meta.size - meta.chunkSize * (meta.chunkCount - 1) : meta.chunkSize;
    const declared = Number(req.headers.get("content-length") || 0);
    if (declared && declared > meta.chunkSize + 1024) throw new UserError("Parça çok büyük.", "TOO_LARGE", 413);
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length !== expected) throw new UserError(`Parça boyutu hatalı (${bytes.length} ≠ ${expected}).`, "BAD_CHUNK");
    const digest = crypto.createHash("sha256").update(bytes).digest("hex");
    if (digest !== meta.chunkHashes[index]) {
      throw new UserError("Parça aktarım sırasında bozuldu; tekrar gönderilecek.", "CHUNK_CORRUPT", 422);
    }
    await store.setBytes(chunkKey(id, index), bytes);
    return json(200, { ok: true, index });
  } catch (error) {
    return fail(error, ctx);
  }
}

/** GET ?id&token → alınmış parçalar (devam ettirme için) */
export async function handleUploadStatus(req, ctx) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    const meta = await loadUpload(ctx, id, url.searchParams.get("token"));
    return json(200, {
      ok: true,
      size: meta.size,
      manifest: meta.manifest,
      chunkSize: meta.chunkSize,
      chunkCount: meta.chunkCount,
      received: await receivedChunks(ctx.store, id),
      jobId: meta.submittedJobId ?? null,
    });
  } catch (error) {
    return fail(error, ctx);
  }
}

function jobView(job, config) {
  let { status, message, phase } = job;
  const age = Date.now() - new Date(job.updatedAt || job.createdAt).getTime();
  if ((status === "queued" && age > QUEUE_TIMEOUT_MS) || (status === "processing" && age > PROCESS_TIMEOUT_MS)) {
    status = "failed";
    phase = "Zaman aşımı";
    message = "İşlem zaman aşımına uğradı; teslim tamamlanmadı. \"Tekrar dene\" ile yeniden gönderin.";
  }
  return {
    ok: true,
    jobId: job.id,
    status,
    phase,
    message: status === "failed" ? message : undefined,
    result: status === "done" ? job.result : undefined,
    repoUrl: `https://github.com/${config.repo}`,
  };
}

/**
 * POST { method, form, upload: { id, token }, accessCode, website }
 * Formu doğrular, (GitHub yönteminde) repoya erişimi kontrol eder, işi kuyruğa alır.
 */
export async function handleSubmit(req, ctx) {
  try {
    if (req.method !== "POST") return json(405, { ok: false, error: "POST bekleniyor." });
    const { config, store } = ctx;
    requireReady(config);
    const body = await readJson(req);
    if (typeof body.website === "string" && body.website.trim() !== "") {
      // Bal küpü alanı: insanlar görmez, botlar doldurur
      throw new UserError("Form gönderilemedi.", "REJECTED");
    }

    const method = body.method === "github" ? "github" : body.method === "folder" ? "folder" : "";
    const check = validateSubmission(body.form, method);
    if (!check.ok) throw new UserError("Formda düzeltilmesi gereken alanlar var.", "INVALID_FORM", 422, { fields: check.errors });

    let meta = null;
    if (method === "folder") {
      meta = await loadUpload(ctx, body.upload?.id, body.upload?.token);
      requireOpen(config, meta.createdAt);
    } else {
      requireOpen(config);
    }
    requireAccessCode(config, body.accessCode);
    await rateLimit(store, "submit", ipKey(config.uploadSecret, ctx.ip), config.rate.submitsPerHour);

    let source = null;
    if (method === "folder") {
      if (meta.submittedJobId) {
        const previous = await store.getJSON(jobKey(meta.submittedJobId));
        const view = previous && jobView(previous, config);
        if (view && (view.status === "done" || view.status === "queued" || view.status === "processing")) {
          return json(200, { ...view, jobToken: signToken(config.uploadSecret, "job", previous.id, 7 * 24 * 3600), reused: true });
        }
      }
      const received = await receivedChunks(store, meta.id);
      if (received.length !== meta.chunkCount) {
        throw new UserError(
          `Yükleme tamamlanmamış (${received.length}/${meta.chunkCount} parça). "Tekrar dene" ile kalan parçaları gönderin.`,
          "UPLOAD_INCOMPLETE",
          409,
          { received },
        );
      }
    } else {
      const parsed = parseGitHubRepoUrl(check.value.repoUrl);
      const repo = await ctx.github.getPublicRepo(parsed.owner, parsed.repo);
      if (!repo) {
        throw new UserError(
          "Bu GitHub reposuna erişilemedi: repo yok ya da gizli (private). Repoyu herkese açık yapın veya “Klasör seç” yöntemiyle proje klasörünüzü yükleyin.",
          "REPO_NOT_ACCESSIBLE",
          422,
          { field: "repoUrl", suggestFolder: true },
        );
      }
      // sizeKB geçmişi de içerir; yalnızca açıkça işlenemeyecek kadar büyük repoları baştan reddet
      if (repo.sizeKB * 1024 > config.limits.maxTotalBytes * 3) {
        throw new UserError(
          `Repo çok büyük (yaklaşık ${Math.round(repo.sizeKB / 1024)} MB). GitHub tek seferde en fazla ~2 GB kabul ediyor. Build/önbellek dosyalarını çıkarın veya klasör yöntemini kullanın.`,
          "REPO_TOO_LARGE",
          422,
          { field: "repoUrl", suggestFolder: true },
        );
      }
      source = repo;
    }

    const jobId = randomId();
    const job = {
      id: jobId,
      method,
      form: check.value,
      uploadId: meta?.id ?? null,
      source,
      status: "queued",
      phase: "Sırada",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await store.setJSON(jobKey(jobId), job);
    if (meta) {
      meta.submittedJobId = jobId;
      await store.setJSON(uploadMetaKey(meta.id), meta);
    }

    try {
      await ctx.triggerProcess(jobId, signToken(config.uploadSecret, "process", jobId, 3600));
    } catch (error) {
      console.error("[akajam] arka plan işi başlatılamadı:", redact(error?.message, [config.githubToken, config.uploadSecret]));
      Object.assign(job, { status: "failed", phase: "Başlatılamadı", message: "İşlem başlatılamadı. Birkaç saniye sonra \"Tekrar dene\" düğmesine basın." });
      await store.setJSON(jobKey(jobId), job);
    }

    return json(202, { ...jobView(job, config), jobToken: signToken(config.uploadSecret, "job", jobId, 7 * 24 * 3600) });
  } catch (error) {
    return fail(error, ctx);
  }
}

/** GET ?id&token → iş durumu */
export async function handleJob(req, ctx) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!ID_RE.test(id ?? "") || !verifyToken(ctx.config.uploadSecret, "job", id, url.searchParams.get("token"))) {
      throw new UserError("İş bulunamadı.", "BAD_JOB", 404);
    }
    const job = await ctx.store.getJSON(jobKey(id));
    if (!job) throw new UserError("İş bulunamadı.", "BAD_JOB", 404);
    return json(200, jobView(job, ctx.config));
  } catch (error) {
    return fail(error, ctx);
  }
}

/** Arka plan işleyicisi: yalnızca imzalı iş kimliğiyle çalışır. */
export async function handleProcess(req, ctx) {
  try {
    const body = await readJson(req);
    const jobId = String(body.jobId ?? "");
    if (!ID_RE.test(jobId) || !verifyToken(ctx.config.uploadSecret, "process", jobId, body.sig)) {
      return json(403, { ok: false });
    }
    await processJob(jobId, ctx);
    return json(200, { ok: true });
  } catch (error) {
    return fail(error, ctx);
  }
}
