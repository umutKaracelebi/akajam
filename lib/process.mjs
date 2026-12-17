/**
 * Teslim işleme hattı (background function içinde çalışır):
 * dosyaları akış halinde topla → doğrula → PDF üret → tek commit olarak Akajam reposuna push et.
 *
 * Bellek: aynı anda yalnızca bir proje dosyası açık tutulur. Sıkıştırılmış git nesneleri
 * belirli bir bütçeye kadar bellekte, fazlası geçici olarak Netlify Blobs'ta ("spill") durur;
 * packfile bunlardan akış halinde üretilip GitHub'a gönderilir.
 */
import { ChunkReader, iterateTarGz, iterateZip } from "./archive.mjs";
import { UserError, redact } from "./errors.mjs";
import crypto from "node:crypto";
import { crc32 } from "../web/shared/zip.js";
import { ZERO_ID, buildTreeFromEntries, deflateObject, deflateStream, hashObject, makeCommit, makeTree, streamPack } from "./git.mjs";
import { chunkPrefix, jobKey, spillKey, spillPrefix, uploadMetaKey } from "./keys.mjs";
import { buildTeamPdf } from "./pdf.mjs";
import { checkProjectPath, slugCandidates, slugify } from "../web/shared/rules.js";

export { chunkKey, jobKey, uploadMetaKey } from "./keys.mjs";

export const BOT_AUTHOR = { name: "Akajam Teslim", email: "teslim@akajam.invalid" };
const MAX_SKIPPED_LISTED = 200;
const MEMORY_BUDGET = 256 * 1024 * 1024;

/** Proje blob'ları için nesne deposu: bellek bütçesi aşılırsa Blobs'a taşır. */
export class ObjectStore {
  constructor({ store = null, jobId = "yerel", memoryBudget = MEMORY_BUDGET } = {}) {
    this.store = store;
    this.jobId = jobId;
    this.memoryBudget = memoryBudget;
    this.memoryUsed = 0;
    this.objects = new Map(); // id → { type, size, deflated?, spilled? }
    this.spilled = 0;
  }

  async addBlob(data) {
    const { id } = hashObject("blob", data);
    if (this.objects.has(id)) return id;
    const deflated = deflateObject(data);
    if (!this.store || this.memoryUsed + deflated.length <= this.memoryBudget) {
      this.objects.set(id, { type: "blob", size: data.length, deflated });
      this.memoryUsed += deflated.length;
    } else {
      await this.store.setBytes(spillKey(this.jobId, id), deflated);
      this.objects.set(id, { type: "blob", size: data.length, spilled: true });
      this.spilled += 1;
    }
    return id;
  }

  /**
   * Büyük dosya: veriyi belleğe almadan, akıştan hash + CRC hesaplar.
   * Pack üretilirken aynı kaynak yeniden okunup akış halinde sıkıştırılır.
   */
  async addStream({ size, crc, open, path }) {
    const hash = crypto.createHash("sha1").update(`blob ${size}\0`);
    let actualCrc = 0;
    let length = 0;
    for await (const part of open()) {
      hash.update(part);
      actualCrc = crc32(part, actualCrc);
      length += part.length;
    }
    if (length !== size || (crc !== undefined && actualCrc !== crc)) throw new UserError(`"${path}" bozuk geldi (CRC).`, "BAD_ARCHIVE");
    const id = hash.digest("hex");
    if (!this.objects.has(id)) this.objects.set(id, { type: "blob", size, open });
    return id;
  }

  packObjects() {
    return [...this.objects].map(([id, object]) => ({
      id,
      type: object.type,
      size: object.size,
      getDeflated: async () => {
        if (object.deflated) return object.deflated;
        if (object.open) return deflateStream(object.open());
        const data = await this.store.getBytes(spillKey(this.jobId, id));
        if (!data) throw new Error("geçici nesne kayboldu");
        return data;
      },
    }));
  }

  async cleanup() {
    if (!this.store || this.spilled === 0) return;
    for (const key of await this.store.list(spillPrefix(this.jobId))) await this.store.delete(key).catch(() => {});
  }
}

/**
 * Akıştan gelen dosyaları doğrular ve nesne deposuna ekler.
 * Geçersiz/yinelenen yollar atlanır ve listelenir.
 * Döner: { entries: [{ path, id, mode, size }], skipped, totalBytes }
 */
export async function collectFiles(source, limits, objects) {
  const entries = [];
  const skipped = [];
  const seen = new Set();
  let total = 0;
  for await (const file of source) {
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
    const size = file.open ? file.size : file.data.length;
    total += size;
    const id = file.open ? await objects.addStream(file) : await objects.addBlob(file.data);
    entries.push({ path: check.path, id, mode: file.executable ? "100755" : "100644", size });
  }
  // "a" hem dosya hem klasör olamaz
  const dirs = new Set();
  for (const entry of entries) {
    const parts = entry.path.split("/");
    for (let i = 1; i < parts.length; i += 1) dirs.add(parts.slice(0, i).join("/"));
  }
  const final = entries.filter((entry) => {
    if (!dirs.has(entry.path)) return true;
    skipped.push(`${entry.path} (klasör adıyla çakışıyor)`);
    total -= entry.size;
    return false;
  });
  if (final.length === 0) throw new UserError("Projede yüklenebilir dosya bulunamadı.", "EMPTY_PROJECT");
  return { entries: final, skipped, totalBytes: total };
}

/**
 * Teslimi tek commit olarak push eder. Aynı anda başka teslim gelirse (ref değişirse)
 * baştan okuyup tekrar dener; aynı klasör adı varsa -2, -3 ... ekler.
 * makeFiles(slug) → slug klasörüne göreli girdiler:
 *   { path, data }              → küçük dosya (PDF, JSON), bu denemede üretilir
 *   { path, id, mode }          → objects deposundaki proje dosyası
 */
export async function commitSubmission({ remote, branch, slugBase, makeFiles, message, objects = new ObjectStore(), now = () => new Date(), attempts = 5 }) {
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

    const extra = new Map(); // bu denemeye özgü küçük nesneler
    const treeEntries = [];
    for (const file of await makeFiles(slug)) {
      if (file.data) {
        const blob = hashObject("blob", file.data);
        if (!objects.objects.has(blob.id)) extra.set(blob.id, blob);
        treeEntries.push({ path: file.path, id: blob.id, mode: file.executable ? "100755" : "100644" });
      } else {
        treeEntries.push({ path: file.path, id: file.id, mode: file.mode });
      }
    }

    let tree;
    try {
      tree = buildTreeFromEntries(treeEntries);
    } catch (error) {
      throw new UserError(`Dosya yapısı geçersiz: ${error.message}`, "BAD_TREE");
    }
    const submissions = makeTree([...subEntries, { mode: "40000", name: slug, id: tree.id }]);
    const root = makeTree([
      ...rootEntries.filter((e) => e.name !== "submissions"),
      { mode: "40000", name: "submissions", id: submissions.id },
    ]);
    const commit = makeCommit({ tree: root.id, parents: head ? [head] : [], author: BOT_AUTHOR, message, time: now() });
    for (const object of [...tree.objects, submissions, root, commit]) extra.set(object.id, object);

    const packObjects = [
      ...objects.packObjects(),
      ...[...extra.values()]
        .filter((object) => !objects.objects.has(object.id))
        .map((object) => ({ id: object.id, type: object.type, size: object.data.length, getDeflated: async () => deflateObject(object.data) })),
    ];
    const result = await remote.push({ oldId: head ?? ZERO_ID, newId: commit.id, ref, pack: streamPack(packObjects) });
    if (result.ok) return { slug, commitId: commit.id };
    lastReason = result.reason;
    if (!result.retryable) break;
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 1200 * (attempt + 1)));
  }
  throw new Error(`push reddedildi: ${lastReason}`);
}

function submissionRecord({ job, slug, form, fileCount, skipped, totalBytes, commit, submittedAt, jamName }) {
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
    dosyalar: { adet: fileCount, toplamBayt: totalBytes, klasor: "proje/" },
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
  const objects = new ObjectStore({ store, jobId, memoryBudget: deps.memoryBudget ?? MEMORY_BUDGET });

  try {
    const limits = config.limits;
    let source;
    let commit = null;
    const tarSkipped = [];
    if (job.method === "folder") {
      const meta = await store.getJSON(uploadMetaKey(job.uploadId));
      if (!meta) throw new UserError("Yükleme bulunamadı veya süresi doldu. Klasörü yeniden yükleyin.", "UPLOAD_MISSING");
      source = iterateZip(new ChunkReader({ store, uploadId: job.uploadId, meta }), limits);
    } else {
      await updateJob(store, job, { phase: "GitHub reposu indiriliyor" });
      const { owner, repo, defaultBranch } = job.source;
      commit = await deps.github.resolveBranch(owner, repo, defaultBranch);
      if (!commit) throw new UserError("GitHub reposu boş görünüyor. Dosyaları push edin ya da klasör yükleme yöntemini kullanın.", "REPO_EMPTY", 422);
      source = iterateTarGz(await deps.github.openTarball(owner, repo, commit), limits, (p) => tarSkipped.push(`${p} (bağlantı/özel dosya)`));
    }
    const collected = await collectFiles(source, limits, objects);
    const skipped = [...tarSkipped, ...collected.skipped];
    const form = job.form;
    const submittedAt = job.createdAt;

    await updateJob(store, job, { phase: "Akajam reposuna yazılıyor" });
    const result = await commitSubmission({
      remote: deps.remote,
      branch: config.branch,
      slugBase: slugify(form.teamName),
      objects,
      message: `teslim: ${form.teamName} — ${form.gameTitle} [skip ci]\n\nYöntem: ${job.method === "github" ? `GitHub (${job.source.htmlUrl})` : "klasör yükleme"}\nDosya: ${collected.entries.length}\nİş: ${job.id}`,
      makeFiles: async (slug) => {
        const pdf = await buildTeamPdf(form, {
          jamName: config.jamName,
          slug,
          method: job.method,
          submittedAt,
          sourceRepo: job.method === "github" ? job.source.htmlUrl : form.repoUrl,
          sourceCommit: commit,
          fileCount: collected.entries.length,
          totalBytes: collected.totalBytes,
          repoPublic: config.repoPublic,
        });
        const record = submissionRecord({
          job,
          slug,
          form,
          fileCount: collected.entries.length,
          skipped,
          totalBytes: collected.totalBytes,
          commit,
          submittedAt,
          jamName: config.jamName,
        });
        return [
          { path: "takim-formu.pdf", data: pdf },
          { path: "teslim.json", data: Buffer.from(`${JSON.stringify(record, null, 2)}\n`, "utf8") },
          ...collected.entries.map((e) => ({ path: `proje/${e.path}`, id: e.id, mode: e.mode })),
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
        fileCount: collected.entries.length,
        totalBytes: collected.totalBytes,
        skipped: skipped.slice(0, 50),
        skippedCount: skipped.length,
      },
    });

    if (job.method === "folder") {
      const meta = await store.getJSON(uploadMetaKey(job.uploadId));
      if (meta) await store.setJSON(uploadMetaKey(job.uploadId), { ...meta, locked: true });
      for (const key of await store.list(chunkPrefix(job.uploadId))) await store.delete(key).catch(() => {});
    }
  } catch (error) {
    const secrets = [config.githubToken, config.uploadSecret, config.accessCode];
    console.error(`[akajam] iş ${job.id} başarısız:`, redact(error?.stack || error, secrets));
    const userMessage =
      error instanceof UserError
        ? error.message
        : "Teslim Akajam reposuna yazılamadı. Dosyaların kayboldu sanma: birkaç dakika sonra \"Tekrar dene\" düğmesine bas. Sorun sürerse organizatöre bu iş numarasını ilet.";
    await updateJob(store, job, { status: "failed", phase: "Başarısız", message: userMessage, code: error?.code || "INTERNAL" });
  } finally {
    await objects.cleanup().catch(() => {});
  }
  return job;
}
