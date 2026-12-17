/**
 * Teslim işleme hattı (background function içinde çalışır):
 * dosyaları topla → doğrula → PDF üret → tek commit olarak Akajam reposuna push et.
 */
import crypto from "node:crypto";
import { readGitHubTarball, readZip } from "./archive.mjs";
import { UserError, redact } from "./errors.mjs";
import { ZERO_ID, buildTree, createPack, makeCommit, makeTree } from "./git.mjs";
import { buildTeamPdf } from "./pdf.mjs";
import { checkProjectPath, slugCandidates, slugify } from "../web/shared/rules.js";

export const BOT_AUTHOR = { name: "Akajam Teslim", email: "teslim@akajam.invalid" };
const MAX_SKIPPED_LISTED = 200;

export const chunkKey = (uploadId, index) => `uploads/${uploadId}/chunk/${String(index).padStart(5, "0")}`;
export const uploadMetaKey = (uploadId) => `uploads/${uploadId}/meta`;
export const jobKey = (jobId) => `jobs/${jobId}`;

/** Yüklenen tüm parçaları birleştirir, SHA-256'yı doğrular, ZIP'i açar. */
export async function collectFolderFiles(store, uploadId, limits) {
  const meta = await store.getJSON(uploadMetaKey(uploadId));
  if (!meta) throw new UserError("Yükleme bulunamadı veya süresi doldu. Klasörü yeniden yükleyin.", "UPLOAD_MISSING");
  const buffer = Buffer.alloc(meta.size);
  let offset = 0;
  for (let index = 0; index < meta.chunkCount; index += 1) {
    const chunk = await store.getBytes(chunkKey(uploadId, index));
    if (!chunk) throw new UserError(`Yükleme eksik (parça ${index + 1}/${meta.chunkCount}). "Tekrar dene" ile kalan parçaları gönderin.`, "UPLOAD_INCOMPLETE");
    chunk.copy(buffer, offset);
    offset += chunk.length;
  }
  if (offset !== meta.size) throw new UserError("Yükleme boyutu tutmuyor. Klasörü yeniden yükleyin.", "UPLOAD_INCOMPLETE");
  const digest = crypto.createHash("sha256").update(buffer).digest("hex");
  if (digest !== meta.sha256) throw new UserError("Yüklenen paket bozuk geldi (SHA-256). Klasörü yeniden yükleyin.", "UPLOAD_CORRUPT");
  return { files: readZip(buffer, limits), skipped: [], meta };
}

export async function collectRepoFiles(github, source, limits) {
  const commit = await github.resolveBranch(source.owner, source.repo, source.defaultBranch);
  if (!commit) throw new UserError("GitHub reposu boş görünüyor. Dosyaları push edin ya da klasör yükleme yöntemini kullanın.", "REPO_EMPTY", 422);
  const gz = await github.downloadTarball(source.owner, source.repo, commit, limits.maxTotalBytes + 20 * 1024 * 1024);
  const { files, skipped } = readGitHubTarball(gz, limits);
  return { files, skipped, commit };
}

/** Yolları güvenli hale getirir; geçersiz/yinelenen dosyaları atlar ve listeler. */
export function sanitizeFiles(files, limits) {
  const kept = [];
  const skipped = [];
  const seen = new Set();
  let total = 0;
  for (const file of files) {
    const check = checkProjectPath(file.path);
    if (!check.ok) {
      skipped.push(`${file.path} (${check.reason})`);
      continue;
    }
    if (seen.has(check.path)) {
      skipped.push(`${file.path} (yinelenen)`);
      continue;
    }
    seen.add(check.path);
    if (file.data.length > limits.maxFileBytes) throw new UserError(`"${check.path}" dosya başına boyut sınırını aşıyor.`, "FILE_TOO_LARGE");
    total += file.data.length;
    kept.push({ path: check.path, data: file.data, executable: Boolean(file.executable) });
  }
  // "a" hem dosya hem klasör olamaz
  const dirs = new Set();
  for (const file of kept) {
    const parts = file.path.split("/");
    for (let i = 1; i < parts.length; i += 1) dirs.add(parts.slice(0, i).join("/"));
  }
  const final = kept.filter((file) => {
    if (dirs.has(file.path)) {
      skipped.push(`${file.path} (klasör adıyla çakışıyor)`);
      total -= file.data.length;
      return false;
    }
    return true;
  });
  if (final.length === 0) throw new UserError("Projede yüklenebilir dosya bulunamadı.", "EMPTY_PROJECT");
  if (final.length > limits.maxFiles) throw new UserError(`Çok fazla dosya: en fazla ${limits.maxFiles}.`, "TOO_MANY_FILES");
  if (total > limits.maxTotalBytes) throw new UserError("Toplam boyut sınırı aşıldı.", "TOO_LARGE");
  return { files: final, skipped, totalBytes: total };
}

/**
 * Teslimi tek commit olarak push eder. Aynı anda başka teslim gelirse (ref değişirse)
 * baştan okuyup tekrar dener; aynı klasör adı varsa -2, -3 ... ekler.
 * makeFiles(slug) → [{ path (slug klasörüne göreli), data, executable }]
 */
export async function commitSubmission({ remote, branch, slugBase, makeFiles, message, now = () => new Date(), attempts = 5 }) {
  const ref = `refs/heads/${branch}`;
  let lastReason = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const head = await remote.getHead(branch);
    let rootEntries = [];
    if (head) rootEntries = await remote.readTree(await remote.getCommitTree(head));
    const subEntry = rootEntries.find((e) => e.name === "submissions" && e.mode === "40000");
    const subEntries = subEntry ? await remote.readTree(subEntry.id) : [];
    const taken = new Set(subEntries.map((e) => e.name.toLowerCase()));
    const slug = slugCandidates(slugBase).find((candidate) => !taken.has(candidate));
    if (!slug) throw new UserError("Bu takım adıyla çok fazla teslim var. Takım adını biraz değiştirin.", "SLUG_EXHAUSTED");

    let tree;
    try {
      tree = buildTree(await makeFiles(slug));
    } catch (error) {
      if (error instanceof UserError) throw error;
      throw new UserError(`Dosya yapısı geçersiz: ${error.message}`, "BAD_TREE");
    }
    const submissions = makeTree([...subEntries, { mode: "40000", name: slug, id: tree.id }]);
    const root = makeTree([
      ...rootEntries.filter((e) => e.name !== "submissions"),
      { mode: "40000", name: "submissions", id: submissions.id },
    ]);
    const commit = makeCommit({ tree: root.id, parents: head ? [head] : [], author: BOT_AUTHOR, message, time: now() });
    const pack = createPack([...tree.objects, submissions, root, commit]);
    const result = await remote.push({ oldId: head ?? ZERO_ID, newId: commit.id, ref, pack });
    if (result.ok) return { slug, commitId: commit.id };
    lastReason = result.reason;
    if (!result.retryable) break;
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 1200 * (attempt + 1)));
  }
  throw new Error(`push reddedildi: ${lastReason}`);
}

function submissionRecord({ job, slug, form, files, skipped, totalBytes, commit, submittedAt, jamName }) {
  return {
    jam: jamName,
    slug,
    oyunAdi: form.gameTitle,
    takimAdi: form.teamName,
    ekip: form.members,
    aciklama: form.description,
    kontroller: form.controls,
    araclar: form.tools,
    oynanabilirSurum: form.playUrl || null,
    githubRepo: job.method === "github" ? job.source.htmlUrl : form.repoUrl || null,
    githubCommit: commit || null,
    ekNotlar: form.notes || null,
    teslimYontemi: job.method === "github" ? "github" : "klasor",
    onaylar: { jamSuresinceYapildi: form.madeDuringJam, repodaYayinOnayi: form.publishConsent },
    dosyalar: { adet: files.length, toplamBayt: totalBytes, klasor: "proje/" },
    atlananDosyalar: skipped.slice(0, MAX_SKIPPED_LISTED),
    teslimZamani: submittedAt,
    isNo: job.id,
  };
}

async function updateJob(store, job, patch) {
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  await store.setJSON(jobKey(job.id), job);
}

/** deps: { store, config, remote, github, now } */
export async function processJob(jobId, deps) {
  const { store, config } = deps;
  const job = await store.getJSON(jobKey(jobId));
  if (!job || job.status === "done") return job;
  await updateJob(store, job, { status: "processing", phase: "Dosyalar hazırlanıyor", startedAt: new Date().toISOString() });

  try {
    const limits = config.limits;
    let collected;
    if (job.method === "folder") {
      collected = await collectFolderFiles(store, job.uploadId, limits);
    } else {
      await updateJob(store, job, { phase: "GitHub reposu indiriliyor" });
      collected = await collectRepoFiles(deps.github, job.source, limits);
    }
    const { files, skipped, totalBytes } = sanitizeFiles(collected.files, limits);
    const allSkipped = [...(collected.skipped ?? []).map((p) => `${p} (bağlantı/özel dosya)`), ...skipped];
    const submittedAt = job.createdAt;
    const form = job.form;

    await updateJob(store, job, { phase: "Akajam reposuna yazılıyor" });
    const result = await commitSubmission({
      remote: deps.remote,
      branch: config.branch,
      slugBase: slugify(form.teamName),
      message: `teslim: ${form.teamName} — ${form.gameTitle} [skip ci]\n\nYöntem: ${job.method === "github" ? `GitHub (${job.source.htmlUrl})` : "klasör yükleme"}\nDosya: ${files.length}\nİş: ${job.id}`,
      makeFiles: async (slug) => {
        const pdf = await buildTeamPdf(form, {
          jamName: config.jamName,
          slug,
          method: job.method,
          submittedAt,
          sourceRepo: job.method === "github" ? job.source.htmlUrl : form.repoUrl,
          sourceCommit: collected.commit,
          fileCount: files.length,
          totalBytes,
          repoPublic: config.repoPublic,
        });
        const record = submissionRecord({ job, slug, form, files, skipped: allSkipped, totalBytes, commit: collected.commit, submittedAt, jamName: config.jamName });
        return [
          { path: "takim-formu.pdf", data: pdf },
          { path: "teslim.json", data: Buffer.from(`${JSON.stringify(record, null, 2)}\n`, "utf8") },
          ...files.map((f) => ({ path: `proje/${f.path}`, data: f.data, executable: f.executable })),
        ];
      },
    });

    const folder = `submissions/${result.slug}`;
    await updateJob(store, job, {
      status: "done",
      phase: "Tamamlandı",
      result: {
        slug: result.slug,
        folder,
        commitId: result.commitId,
        commitUrl: deps.remote.commitUrl(result.commitId),
        folderUrl: deps.remote.treeUrl(config.branch, folder),
        fileCount: files.length,
        totalBytes,
        skipped: allSkipped.slice(0, 50),
        skippedCount: allSkipped.length,
      },
    });

    if (job.method === "folder") {
      const meta = await store.getJSON(uploadMetaKey(job.uploadId));
      if (meta) await store.setJSON(uploadMetaKey(job.uploadId), { ...meta, locked: true });
      for (const key of await store.list(`uploads/${job.uploadId}/chunk/`)) await store.delete(key).catch(() => {});
    }
  } catch (error) {
    const secrets = [config.githubToken, config.uploadSecret, config.accessCode];
    console.error(`[akajam] iş ${job.id} başarısız:`, redact(error?.stack || error, secrets));
    const userMessage =
      error instanceof UserError
        ? error.message
        : "Teslim Akajam reposuna yazılamadı. Dosyaların kayboldu sanma: birkaç dakika sonra \"Tekrar dene\" düğmesine bas. Sorun sürerse organizatöre bu iş numarasını ilet.";
    await updateJob(store, job, { status: "failed", phase: "Başarısız", message: userMessage, code: error?.code || "INTERNAL" });
  }
  return job;
}
