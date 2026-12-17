/**
 * Uçtan uca: HTTP handler'ları + bellek içi depo + yerel bare git deposu.
 * Örnek takım teslimleri geçici dizinde oluşturulur ve test sonunda silinir.
 */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import * as handlers from "../lib/handlers.mjs";
import { loadConfig } from "../lib/config.mjs";
import { LocalBareRemote } from "../lib/local-remote.mjs";
import { MemoryStore } from "../lib/store.mjs";
import { processJob } from "../lib/process.mjs";
import { buildZip, chunkHashes } from "../web/shared/zip.js";
import { git, hasCommand, initBareRepo, lsTree, rmrf, sampleForm, tempDir } from "./helpers.mjs";

const FAKE_TOKEN = ["ghp", "S3cr3tT0k3n".repeat(4)].join("_"); // sahte, test amaçlı
const SECRET = crypto.randomBytes(32).toString("hex");
const CHUNK = 4096;

function setup({ env = {}, github } = {}) {
  const dir = tempDir();
  const bare = initBareRepo(dir);
  const config = loadConfig({ GITHUB_TOKEN: FAKE_TOKEN, UPLOAD_SECRET: SECRET, GITHUB_REPO: "umutKaracelebi/akajam", ...env });
  config.limits.chunkSize = CHUNK; // testte çok parçalı yüklemeyi zorla
  const store = new MemoryStore();
  const remote = new LocalBareRemote(bare);
  const pending = [];
  const ctx = {
    config,
    store,
    remote,
    github: github ?? { getPublicRepo: async () => null },
    ip: "10.0.0.1",
    async triggerProcess(jobId, sig) {
      // Netlify'daki gibi imzalı istekle arka plan işleyicisini çağır
      const req = new Request("http://x/api/internal/process", { method: "POST", body: JSON.stringify({ jobId, sig }) });
      pending.push(handlers.handleProcess(req, ctx));
    },
  };
  const drain = async () => {
    while (pending.length) await pending.shift();
  };
  return { dir, bare, ctx, drain, cleanup: () => rmrf(dir) };
}

const call = async (handler, ctx, url, init = {}) => {
  const res = await handler(new Request(`http://localhost${url}`, init), ctx);
  return { status: res.status, body: await res.json() };
};
const post = (handler, ctx, url, data) =>
  call(handler, ctx, url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

/** Geçici dizinde örnek bir Godot projesi oluşturur ve tarayıcıdaki gibi zipler. */
async function sampleProjectZip(dir, extra = []) {
  const project = path.join(dir, "Oyunum");
  const files = {
    "project.godot": '[application]\nconfig/name="Kaçak Kedi"\n',
    "sahneler/ana.tscn": "[gd_scene format=3]\n".repeat(400),
    "betikler/oyuncu.gd": "extends CharacterBody2D\n# Türkçe yorum: zıpla\n",
    "görseller/kedi.png": crypto.randomBytes(9000),
  };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(project, rel)), { recursive: true });
    fs.writeFileSync(path.join(project, rel), content);
  }
  const entries = Object.keys(files).map((rel) => {
    const data = fs.readFileSync(path.join(project, rel));
    return { path: rel, size: data.length, blob: new Blob([data]) };
  });
  for (const e of extra) entries.push({ path: e.path, size: e.data.length, blob: new Blob([e.data]) });
  const { blob, entries: count } = await buildZip(entries);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const { hashes } = await chunkHashes(blob, CHUNK);
  return { bytes, count, files, init: { size: bytes.length, fileCount: count, chunkSize: CHUNK, chunkHashes: hashes } };
}

async function uploadChunks(ctx, init, bytes, indexes) {
  for (const index of indexes) {
    const chunk = bytes.subarray(index * init.chunkSize, (index + 1) * init.chunkSize);
    const res = await call(handlers.handleUploadChunk, ctx, `/api/upload/chunk?id=${init.uploadId}&index=${index}`, {
      method: "PUT",
      headers: { "X-Upload-Token": init.token },
      body: chunk,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
}

test("klasör teslimi: parça parça yükleme, yarıda kalıp devam etme, tek commit ve doğru klasör yapısı", async () => {
  const env = setup();
  try {
    const { ctx, bare } = env;
    const zip = await sampleProjectZip(env.dir);
    const config = await call(handlers.handleConfig, ctx, "/api/config");
    assert.equal(config.body.ready, true);
    assert.ok(!JSON.stringify(config.body).includes(FAKE_TOKEN), "config yanıtında token olmamalı");

    const init = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", zip.init)).body;
    assert.ok(init.chunkCount >= 3, `çok parçalı olmalı: ${init.chunkCount}`);

    // İlk yarıyı yükle, sonra "bağlantı koptu"
    const half = Math.floor(init.chunkCount / 2);
    await uploadChunks(ctx, init, zip.bytes, [...Array(half).keys()]);

    // Eksikken teslim reddedilir — eksik teslim asla "başarılı" görünmez
    const early = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init.uploadId, token: init.token } });
    assert.equal(early.status, 409);
    assert.equal(early.body.code, "UPLOAD_INCOMPLETE");
    assert.equal(lsTree(bare).length, 1, "repoya hiçbir şey yazılmamalı");

    // Devam: durum uç noktası alınmış parçaları söyler, kalanlar gönderilir
    const status = await call(handlers.handleUploadStatus, ctx, `/api/upload/status?id=${init.uploadId}&token=${encodeURIComponent(init.token)}`);
    assert.deepEqual(status.body.received, [...Array(half).keys()]);
    const missing = [...Array(init.chunkCount).keys()].filter((i) => !status.body.received.includes(i));
    await uploadChunks(ctx, init, zip.bytes, missing);

    const submit = await post(handlers.handleSubmit, ctx, "/api/submit", {
      method: "folder",
      form: sampleForm({ repoUrl: "" }),
      upload: { id: init.uploadId, token: init.token },
    });
    assert.equal(submit.status, 202, JSON.stringify(submit.body));
    await env.drain();

    const job = await call(handlers.handleJob, ctx, `/api/job?id=${submit.body.jobId}&token=${encodeURIComponent(submit.body.jobToken)}`);
    assert.equal(job.body.status, "done", JSON.stringify(job.body));
    assert.equal(job.body.result.slug, "piksel-korsanlari");
    assert.equal(job.body.result.fileCount, 4);

    const tree = lsTree(bare).sort();
    assert.deepEqual(tree, [
      "README.md",
      "submissions/piksel-korsanlari/proje/betikler/oyuncu.gd",
      "submissions/piksel-korsanlari/proje/görseller/kedi.png",
      "submissions/piksel-korsanlari/proje/project.godot",
      "submissions/piksel-korsanlari/proje/sahneler/ana.tscn",
      "submissions/piksel-korsanlari/takim-formu.pdf",
      "submissions/piksel-korsanlari/teslim.json",
    ]);
    // İçerik bayt bayt aynı
    const png = git(bare, "show", "main:submissions/piksel-korsanlari/proje/görseller/kedi.png");
    assert.ok(png.equals(zip.files["görseller/kedi.png"]));
    // Tek commit, mesajda [skip ci]
    assert.equal(git(bare, "rev-list", "--count", "main").toString().trim(), "2");
    assert.match(git(bare, "log", "-1", "--format=%B", "main").toString(), /\[skip ci\]/);
    git(bare, "fsck", "--strict", "--no-dangling");

    const record = JSON.parse(git(bare, "show", "main:submissions/piksel-korsanlari/teslim.json").toString());
    assert.equal(record.takimAdi, "Piksel Korsanları");
    assert.equal(record.oynanabilirSurum, "https://ornek.itch.io/kacak-kedi");
    assert.equal(record.teslimYontemi, "klasor");
    assert.deepEqual(record.ekip, ["Ada Yılmaz — kod", "Deniz Şahin — çizim"]);

    if (hasCommand("pdftotext", ["-v"])) {
      const pdfPath = path.join(env.dir, "takim-formu.pdf");
      fs.writeFileSync(pdfPath, git(bare, "show", "main:submissions/piksel-korsanlari/takim-formu.pdf"));
      const text = execFileSync("pdftotext", ["-enc", "UTF-8", pdfPath, "-"]).toString("utf8");
      assert.ok(text.includes("Piksel Korsanları") && text.includes("Kaçak Kedi"));
    }

    // Aynı yüklemeyle tekrar "Teslim et" → yeni commit değil, mevcut sonuç
    const again = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init.uploadId, token: init.token } });
    assert.equal(again.body.status, "done");
    assert.equal(again.body.reused, true);
    assert.equal(git(bare, "rev-list", "--count", "main").toString().trim(), "2");

    // Aynı takım adıyla başka bir teslim → ayrı klasör (-2), öncekinin üzerine yazılmaz
    const zip2 = await sampleProjectZip(path.join(env.dir, "ikinci"));
    const init2 = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", zip2.init)).body;
    await uploadChunks(ctx, init2, zip2.bytes, [...Array(init2.chunkCount).keys()]);
    const submit2 = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init2.uploadId, token: init2.token } });
    await env.drain();
    const job2 = await call(handlers.handleJob, ctx, `/api/job?id=${submit2.body.jobId}&token=${encodeURIComponent(submit2.body.jobToken)}`);
    assert.equal(job2.body.result.slug, "piksel-korsanlari-2");
    assert.ok(lsTree(bare).includes("submissions/piksel-korsanlari/teslim.json"));
  } finally {
    env.cleanup();
  }
});

test("büyük teslim yolu: bellek bütçesi aşılınca nesneler geçici depoya taşınır, sonra temizlenir", async () => {
  const env = setup();
  try {
    const { ctx, bare } = env;
    const pending = [];
    ctx.triggerProcess = async (jobId) => pending.push(processJob(jobId, { ...ctx, memoryBudget: 2048 }));
    const zip = await sampleProjectZip(env.dir);
    const init = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", zip.init)).body;
    await uploadChunks(ctx, init, zip.bytes, [...Array(init.chunkCount).keys()]);
    const submit = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init.uploadId, token: init.token } });
    await Promise.all(pending);
    const job = await call(handlers.handleJob, ctx, `/api/job?id=${submit.body.jobId}&token=${encodeURIComponent(submit.body.jobToken)}`);
    assert.equal(job.body.status, "done", JSON.stringify(job.body));
    const png = git(bare, "show", "main:submissions/piksel-korsanlari/proje/görseller/kedi.png");
    assert.ok(png.equals(zip.files["görseller/kedi.png"]));
    git(bare, "fsck", "--strict", "--no-dangling");
    assert.deepEqual(await ctx.store.list("spill/"), [], "geçici nesneler silinmeli");
    assert.deepEqual(await ctx.store.list(`uploads/${init.uploadId}/chunk/`), [], "parçalar silinmeli");
  } finally {
    env.cleanup();
  }
});

test("güvenlik: bozuk parça, yanlış token, sahte işleyici çağrısı, bal küpü, erişim kodu, hız sınırı", async () => {
  const env = setup({ env: { JAM_ACCESS_CODE: "kedi2026", RATE_UPLOADS_PER_HOUR: "3" } });
  try {
    const { ctx } = env;
    const zip = await sampleProjectZip(env.dir);
    const initBody = zip.init;

    assert.equal((await post(handlers.handleUploadInit, ctx, "/api/upload/init", initBody)).status, 403);
    assert.equal((await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, accessCode: "yanlis" })).status, 403);
    const init = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, accessCode: "kedi2026" })).body;
    assert.ok(init.uploadId);

    // Boyut sınırı
    const huge = await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, size: 10 * 1024 ** 3, accessCode: "kedi2026" });
    assert.equal(huge.status, 413);

    // Bozuk parça (aktarımda bir bayt değişmiş → özet tutmuyor)
    const chunk = zip.bytes.subarray(0, init.chunkSize);
    const damaged = Buffer.from(chunk);
    damaged[100] ^= 0xff;
    const bad = await call(handlers.handleUploadChunk, ctx, `/api/upload/chunk?id=${init.uploadId}&index=0`, {
      method: "PUT",
      headers: { "X-Upload-Token": init.token },
      body: damaged,
    });
    assert.equal(bad.status, 422);
    // Geçersiz özet listesi
    const badHashes = await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, chunkHashes: ["x"], accessCode: "kedi2026" });
    assert.equal(badHashes.status, 400);
    // Yanlış token
    const forged = await call(handlers.handleUploadChunk, ctx, `/api/upload/chunk?id=${init.uploadId}&index=0`, {
      method: "PUT",
      headers: { "X-Upload-Token": `${Math.floor(Date.now() / 1000) + 999}.sahte` },
      body: chunk,
    });
    assert.equal(forged.status, 403);
    // Aralık dışı parça
    const range = await call(handlers.handleUploadChunk, ctx, `/api/upload/chunk?id=${init.uploadId}&index=9999`, {
      method: "PUT",
      headers: { "X-Upload-Token": init.token },
      body: chunk,
    });
    assert.equal(range.status, 400);

    // İmzasız arka plan çağrısı reddedilir
    const proc = await post(handlers.handleProcess, ctx, "/api/internal/process", { jobId: "a".repeat(22), sig: "x" });
    assert.equal(proc.status, 403);

    // Bal küpü
    const hp = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), website: "http://spam" });
    assert.equal(hp.status, 400);

    // Form hataları alan bazında döner
    const invalid = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm({ teamName: "" }), accessCode: "kedi2026" });
    assert.equal(invalid.status, 422);
    assert.ok(invalid.body.fields.teamName);

    // Hız sınırı (saatte 3 yükleme oturumu)
    await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, accessCode: "kedi2026" });
    await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, accessCode: "kedi2026" });
    const limited = await post(handlers.handleUploadInit, ctx, "/api/upload/init", { ...initBody, accessCode: "kedi2026" });
    assert.equal(limited.status, 429);
  } finally {
    env.cleanup();
  }
});

test("klasör teslimi: ZIP içindeki tehlikeli yollar repoya yazılmaz", async () => {
  const env = setup();
  try {
    const { ctx, bare } = env;
    const zip = await sampleProjectZip(env.dir, [
      { path: "../../kacis.txt", data: Buffer.from("x") },
      { path: ".git/hooks/post-checkout", data: Buffer.from("rm -rf /") },
      { path: "aux.txt", data: Buffer.from("x") },
    ]);
    const init = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", zip.init)).body;
    await uploadChunks(ctx, init, zip.bytes, [...Array(init.chunkCount).keys()]);
    const submit = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm({ teamName: "Kötü Niyet" }), upload: { id: init.uploadId, token: init.token } });
    await env.drain();
    const job = await call(handlers.handleJob, ctx, `/api/job?id=${submit.body.jobId}&token=${encodeURIComponent(submit.body.jobToken)}`);
    assert.equal(job.body.status, "done");
    assert.equal(job.body.result.skippedCount, 3);
    const tree = lsTree(bare);
    assert.ok(tree.every((p) => p === "README.md" || p.startsWith("submissions/kotu-niyet/")), tree.join("\n"));
    assert.ok(!tree.some((p) => p.includes(".git/") || p.includes("kacis") || p.endsWith("aux.txt")));
  } finally {
    env.cleanup();
  }
});

test("GitHub teslimi: herkese açık repo kopyalanır, orijinal link ve commit kaydedilir", { skip: !hasCommand("tar") }, async () => {
  const work = tempDir();
  const top = path.join(work, "ornek-kacak-kedi-1234567");
  fs.mkdirSync(path.join(top, "src"), { recursive: true });
  fs.writeFileSync(path.join(top, "README.md"), "# Kaçak Kedi\n");
  fs.writeFileSync(path.join(top, "src", "main.lua"), "print('merhaba')\n");
  execFileSync("tar", ["-czf", "repo.tar.gz", "ornek-kacak-kedi-1234567"], { cwd: work });
  const tarball = fs.readFileSync(path.join(work, "repo.tar.gz"));
  const commit = "c".repeat(40);
  const github = {
    async getPublicRepo(owner, repo) {
      if (repo !== "kacak-kedi") return null; // gizli / yok
      return { owner, repo, fullName: `${owner}/${repo}`, htmlUrl: `https://github.com/${owner}/${repo}`, defaultBranch: "main", sizeKB: 12 };
    },
    resolveBranch: async () => commit,
    openTarball: async () => [tarball],
  };
  const env = setup({ github });
  try {
    const { ctx, bare } = env;
    const priv = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "github", form: sampleForm({ repoUrl: "https://github.com/ornek/gizli-repo" }) });
    assert.equal(priv.status, 422);
    assert.equal(priv.body.code, "REPO_NOT_ACCESSIBLE");
    assert.equal(priv.body.suggestFolder, true);
    assert.match(priv.body.error, /Klasör seç/);

    const ok = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "github", form: sampleForm({ repoUrl: "github.com/ornek/kacak-kedi.git" }) });
    assert.equal(ok.status, 202, JSON.stringify(ok.body));
    await env.drain();
    const job = await call(handlers.handleJob, ctx, `/api/job?id=${ok.body.jobId}&token=${encodeURIComponent(ok.body.jobToken)}`);
    assert.equal(job.body.status, "done", JSON.stringify(job.body));
    const tree = lsTree(bare);
    assert.ok(tree.includes("submissions/piksel-korsanlari/proje/src/main.lua"));
    assert.ok(tree.includes("submissions/piksel-korsanlari/proje/README.md"));
    assert.ok(tree.includes("submissions/piksel-korsanlari/takim-formu.pdf"));
    const record = JSON.parse(git(bare, "show", "main:submissions/piksel-korsanlari/teslim.json").toString());
    assert.equal(record.githubRepo, "https://github.com/ornek/kacak-kedi");
    assert.equal(record.githubCommit, commit);
    assert.equal(record.teslimYontemi, "github");
  } finally {
    env.cleanup();
    rmrf(work);
  }
});

test("hata: push başarısız olursa iş 'failed' olur, mesajda/logda token görünmez", async () => {
  const env = setup();
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const { ctx } = env;
    ctx.remote = {
      getHead: async () => {
        throw new Error(`fetch failed https://x-access-token:${FAKE_TOKEN}@github.com Authorization: Bearer ${FAKE_TOKEN}`);
      },
    };
    const zip = await sampleProjectZip(env.dir);
    const init = (await post(handlers.handleUploadInit, ctx, "/api/upload/init", zip.init)).body;
    await uploadChunks(ctx, init, zip.bytes, [...Array(init.chunkCount).keys()]);
    const submit = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init.uploadId, token: init.token } });
    await env.drain();
    const job = await call(handlers.handleJob, ctx, `/api/job?id=${submit.body.jobId}&token=${encodeURIComponent(submit.body.jobToken)}`);
    assert.equal(job.body.status, "failed");
    assert.match(job.body.message, /Tekrar dene/);
    assert.equal(job.body.result, undefined, "başarısız işte sonuç olmamalı");
    const everything = JSON.stringify(job.body) + logs.join("\n");
    assert.ok(!everything.includes(FAKE_TOKEN), "token sızdı!");
    assert.ok(!everything.includes("S3cr3t"), "token parçası sızdı!");
    assert.ok(logs.some((l) => l.includes("[gizli]")));

    // Tekrar dene: parçalar hâlâ duruyor, aynı yükleme yeni işle başarıyla tamamlanır
    ctx.remote = new LocalBareRemote(env.bare);
    const retry = await post(handlers.handleSubmit, ctx, "/api/submit", { method: "folder", form: sampleForm(), upload: { id: init.uploadId, token: init.token } });
    assert.equal(retry.status, 202);
    await env.drain();
    const job2 = await call(handlers.handleJob, ctx, `/api/job?id=${retry.body.jobId}&token=${encodeURIComponent(retry.body.jobToken)}`);
    assert.equal(job2.body.status, "done");
  } finally {
    console.error = original;
    env.cleanup();
  }
});

test("yapılandırma eksikse sistem kapalı ve sebep gizli değişken değeri içermez", async () => {
  const ctx = { config: loadConfig({}), store: new MemoryStore(), ip: "1" };
  const res = await post(handlers.handleUploadInit, ctx, "/api/upload/init", {});
  assert.equal(res.status, 503);
  const cfg = await call(handlers.handleConfig, ctx, "/api/config");
  assert.equal(cfg.body.ready, false);
});

test("teslim süresi dolduysa yeni yükleme kabul edilmez", async () => {
  const env = setup({ env: { SUBMISSIONS_CLOSE_AT: "2020-01-01T00:00:00Z" } });
  try {
    const res = await post(handlers.handleUploadInit, env.ctx, "/api/upload/init", { size: 100, fileCount: 1, chunkSize: CHUNK, chunkHashes: ["a".repeat(64)] });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, "CLOSED");
  } finally {
    env.cleanup();
  }
});

// processJob'u doğrudan kullanmayan testlerin import uyarısını önler
void processJob;
