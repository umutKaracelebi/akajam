import {
  CONSENTS,
  FIELDS,
  LARGE_SUBMISSION_BYTES,
  LIMITS,
  checkProjectPath,
  findEngineRoots,
  formatBytes,
  isIgnoredPath,
  slugify,
  validateSubmission,
} from "./shared/rules.js";
import { buildZip, chunkHashes } from "./shared/zip.js";

const $ = (id) => document.getElementById(id);
const form = $("form");
const DRAFT_KEY = "akajam:taslak";
const JOB_KEY = "akajam:son-is";
const UPLOAD_PREFIX = "akajam:yukleme:";
const PARALLEL = 3;

const state = {
  config: null,
  method: "",
  folder: null, // { files: [{path, size, file}], skipped: [{path, reason}], totalBytes, problems }
  zip: null, // { blob, hashes, manifest, entries }
  busy: false,
  lastError: null,
};

/* ---------------- yardımcılar ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body ?? {};
  }
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { ...options, cache: "no-store" });
  } catch {
    throw new ApiError("Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.", 0);
  }
  let body = {};
  try {
    body = await response.json();
  } catch {
    /* boş */
  }
  if (!response.ok || body.ok === false) {
    throw new ApiError(body.error || `Sunucu hatası (HTTP ${response.status}).`, response.status, body);
  }
  return body;
}

const postJson = (path, data) =>
  api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* gizli mod vb. */
  }
}

/* ---------------- form durumu ---------------- */

function readForm() {
  const data = {};
  for (const field of FIELDS) data[field.key] = form.elements[field.key]?.value ?? "";
  for (const consent of CONSENTS) data[consent.key] = form.elements[consent.key].checked;
  return data;
}

function saveDraft() {
  const data = {};
  for (const field of FIELDS) data[field.key] = form.elements[field.key]?.value ?? "";
  data.method = state.method;
  save(DRAFT_KEY, data);
}

function restoreDraft() {
  const draft = load(DRAFT_KEY);
  if (!draft) return;
  for (const field of FIELDS) if (typeof draft[field.key] === "string" && form.elements[field.key]) form.elements[field.key].value = draft[field.key];
  if (draft.method) setMethod(draft.method);
}

function clearErrors() {
  for (const node of form.querySelectorAll("[data-error-for]")) node.textContent = "";
  for (const node of form.querySelectorAll("[aria-invalid]")) node.removeAttribute("aria-invalid");
  $("form-error").textContent = "";
}

function showErrors(errors) {
  let first = null;
  for (const [key, message] of Object.entries(errors)) {
    const slot = form.querySelector(`[data-error-for="${key}"]`);
    if (slot) slot.textContent = message;
    const input = form.elements[key];
    if (input && input.setAttribute) {
      input.setAttribute("aria-invalid", "true");
      first ??= input;
    } else if (slot) first ??= slot;
  }
  $("form-error").textContent = "Formda düzeltilmesi gereken alanlar var.";
  if (first) {
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    if (first.focus) first.focus({ preventScroll: true });
  }
}

function updateSlugPreview() {
  const slug = slugify(form.elements.teamName.value);
  $("slug-preview").textContent = `submissions/${slug}/`;
  renderManifest();
}

function setMethod(method) {
  state.method = method;
  for (const radio of form.elements.method) radio.checked = radio.value === method;
  $("github-panel").hidden = method !== "github";
  $("folder-panel").hidden = method !== "folder";
  renderManifest();
}

/* ---------------- canlı önizleme: repoya gidecek ---------------- */

const REQUIRED_KEYS = FIELDS.filter((f) => f.required).map((f) => f.key);

function treeLine(prefix, name, { muted = false, meta = "" } = {}) {
  const line = document.createElement("div");
  line.className = "tree-line";
  const label = document.createElement("span");
  label.className = muted ? "tree-name tree-muted" : "tree-name";
  label.textContent = `${prefix}${name}`;
  line.append(label);
  if (meta) {
    const info = document.createElement("span");
    info.className = "tree-meta";
    info.textContent = meta;
    line.append(info);
  }
  return line;
}

function projectState() {
  if (state.method === "github") {
    const value = form.elements.repoUrl.value.trim();
    const match = /github\.com\/([^/\s]+\/[^/\s#?]+)/i.exec(value);
    return match ? { ok: true, meta: match[1].replace(/\.git$/i, "") } : { ok: false, meta: "repo linki bekleniyor" };
  }
  if (state.method === "folder") {
    const folder = state.folder;
    if (!folder) return { ok: false, meta: "klasör seçilmedi" };
    const meta = `${new Intl.NumberFormat("tr-TR").format(folder.files.length)} dosya · ${formatBytes(folder.totalBytes)}`;
    return { ok: folder.problems.length === 0 && folder.files.length > 0, meta };
  }
  return { ok: false, meta: "yöntem seçilmedi" };
}

function renderManifest() {
  const slug = slugify(form.elements.teamName.value);
  const project = projectState();
  $("tree").replaceChildren(
    treeLine("", "submissions/"),
    treeLine("└ ", `${slug}/`),
    treeLine("  ├ ", "takim-formu.pdf"),
    treeLine("  ├ ", "teslim.json"),
    treeLine("  └ ", "proje/", { muted: !project.ok, meta: project.meta }),
  );
  const filled = REQUIRED_KEYS.filter((key) => (form.elements[key]?.value ?? "").trim().length > 0).length;
  $("check-fields-count").textContent = `${filled}/${REQUIRED_KEYS.length}`;
  const consents = CONSENTS.every((c) => form.elements[c.key].checked);
  const marks = { fields: filled === REQUIRED_KEYS.length, files: project.ok, consents };
  for (const li of $("checklist").children) li.classList.toggle("is-done", Boolean(marks[li.dataset.check]));
}

/* ---------------- klasör seçimi ---------------- */

function scanFolder(fileList, limits) {
  const raw = [...fileList].map((file) => {
    const rel = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
    // Seçilen klasörün kendi adını at: "Oyunum/scripts/a.gd" → "scripts/a.gd"
    const path = rel.includes("/") ? rel.slice(rel.indexOf("/") + 1) : rel;
    return { path, size: file.size, file };
  });
  const roots = findEngineRoots(raw.map((f) => f.path));
  const files = [];
  const skipped = [];
  const seen = new Set();
  for (const entry of raw) {
    if (isIgnoredPath(entry.path, roots)) {
      skipped.push({ path: entry.path, reason: "önbellek / sistem dosyası" });
      continue;
    }
    const check = checkProjectPath(entry.path);
    if (!check.ok) {
      skipped.push({ path: entry.path, reason: check.reason });
      continue;
    }
    if (seen.has(check.path)) {
      skipped.push({ path: entry.path, reason: "yinelenen" });
      continue;
    }
    seen.add(check.path);
    files.push({ ...entry, path: check.path });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  // Akajam ebat sınırı koymaz; yalnızca GitHub'ın kuralları engeller.
  const problems = [];
  if (files.length === 0) problems.push("Seçilen klasörde yüklenecek dosya yok.");
  if (files.length > limits.maxFiles) problems.push(`Çok fazla dosya: ${files.length} (en fazla ${limits.maxFiles}). Gereksiz klasörleri çıkar.`);
  const big = files.filter((f) => f.size > limits.maxFileBytes);
  for (const f of big.slice(0, 5))
    problems.push(`"${f.path}" ${formatBytes(f.size)}: GitHub 100 MB'tan büyük dosyaları kabul etmiyor. Bu dosyayı klasörden çıkar (oynanabilir build'i itch.io'ya koyabilirsin).`);
  if (big.length > 5) problems.push(`…ve 100 MB'tan büyük ${big.length - 5} dosya daha.`);
  if (totalBytes > limits.maxTotalBytes)
    problems.push(`Toplam ${formatBytes(totalBytes)}: GitHub tek seferde en fazla ~${formatBytes(limits.maxTotalBytes)} kabul ediyor. Build/önbellek/video gibi büyük dosyaları çıkar.`);
  const warning =
    problems.length === 0 && totalBytes > LARGE_SUBMISSION_BYTES
      ? `Büyük teslim (${formatBytes(totalBytes)}): yükleme internet hızına göre uzun sürebilir. Yarıda kalırsa “Tekrar dene” kaldığı yerden devam eder.`
      : "";
  return { files, skipped, totalBytes, problems, warning, big: new Set(big.map((f) => f.path)) };
}

function renderFolder() {
  const folder = state.folder;
  $("folder-summary").hidden = !folder;
  if (!folder) return;
  const limits = state.config?.limits ?? LIMITS;
  $("sum-count").textContent = new Intl.NumberFormat("tr-TR").format(folder.files.length);
  $("sum-size").textContent = formatBytes(folder.totalBytes);
  $("sum-skipped").textContent = String(folder.skipped.length);
  $("sum-skipped-wrap").hidden = folder.skipped.length === 0;
  $("sum-limits").textContent = `Ebat sınırı yok. Yalnızca GitHub'ın kuralı geçerli: tek dosya en fazla 100 MB, tek teslim en fazla ~${formatBytes(limits.maxTotalBytes)}.`;
  $("sum-warning").textContent = folder.warning;
  $("sum-warning").hidden = !folder.warning;

  const problems = $("folder-problems");
  problems.replaceChildren(...folder.problems.map((text) => Object.assign(document.createElement("li"), { textContent: text })));

  const row = (path, right, bad) => {
    const li = document.createElement("li");
    if (bad) li.className = "is-bad";
    const a = document.createElement("span");
    a.textContent = path;
    const b = document.createElement("span");
    b.textContent = right;
    li.append(a, b);
    return li;
  };
  const MAX_ROWS = 600;
  const list = folder.files.slice(0, MAX_ROWS).map((f) => row(f.path, formatBytes(f.size), folder.big.has(f.path)));
  if (folder.files.length > MAX_ROWS) list.push(row(`… ve ${folder.files.length - MAX_ROWS} dosya daha`, ""));
  $("file-list").replaceChildren(...list);

  $("skipped-details").hidden = folder.skipped.length === 0;
  const skippedRows = folder.skipped.slice(0, MAX_ROWS).map((s) => row(s.path, s.reason));
  if (folder.skipped.length > MAX_ROWS) skippedRows.push(row(`… ve ${folder.skipped.length - MAX_ROWS} dosya daha`, ""));
  $("skipped-list").replaceChildren(...skippedRows);
}

/* ---------------- ilerleme paneli ---------------- */

const STEPS = ["pack", "upload", "commit", "done"];

function showProgress(step, { title, text, percent, failed } = {}) {
  $("progress").hidden = false;
  form.hidden = true;
  $("resume-panel").hidden = true;
  if (title) $("progress-title").textContent = title;
  const index = STEPS.indexOf(step);
  for (const li of $("progress-steps").children) {
    const i = STEPS.indexOf(li.dataset.step);
    li.className = i < index ? "is-done" : i === index ? (failed ? "is-failed" : "is-active") : "";
    if (state.method === "github" && li.dataset.step === "pack") li.hidden = true;
    if (state.method === "github" && li.dataset.step === "upload") li.hidden = true;
  }
  const bar = $("bar");
  if (percent == null) {
    bar.classList.add("is-indeterminate");
    bar.removeAttribute("aria-valuenow");
  } else {
    bar.classList.remove("is-indeterminate");
    $("bar-fill").style.width = `${Math.max(0, Math.min(100, percent)).toFixed(1)}%`;
    bar.setAttribute("aria-valuenow", String(Math.round(percent)));
  }
  if (text != null) $("progress-text").textContent = text;
}

function showFailure(message, { suggestFolder = false } = {}) {
  state.busy = false;
  const current = [...$("progress-steps").children].find((li) => li.classList.contains("is-active"));
  if (current) current.className = "is-failed";
  $("bar").classList.remove("is-indeterminate");
  $("progress-title").textContent = "Teslim tamamlanmadı";
  $("progress-error").hidden = false;
  $("progress-error-text").textContent = ` ${message} Bilgilerin bu tarayıcıda saklı; “Tekrar dene” kaldığı yerden devam eder.`;
  $("switch-folder-btn").hidden = !suggestFolder;
  $("success").hidden = true;
}

function showSuccess(result) {
  state.busy = false;
  showProgress("done", { title: "Teslim alındı", percent: 100, text: `${result.folder}/` });
  for (const li of $("progress-steps").children) if (!li.hidden) li.className = "is-done";
  $("progress-error").hidden = true;
  $("success").hidden = false;
  const skipped = result.skippedCount ? ` ${result.skippedCount} dosya güvenlik/geçerlilik nedeniyle atlandı (teslim.json içinde listeli).` : "";
  $("success-text").textContent = `${result.fileCount} proje dosyası (${formatBytes(result.totalBytes)}) ve takim-formu.pdf, ${result.folder}/ klasörüne tek commit olarak yazıldı.${skipped}`;
  $("success-folder").href = result.folderUrl;
  $("success-commit").href = result.commitUrl;
  save(DRAFT_KEY, null);
}

/* ---------------- yükleme ---------------- */

async function ensureZip() {
  if (state.zip) return state.zip;
  const folder = state.folder;
  showProgress("pack", { title: "Teslim gönderiliyor…", percent: 0, text: "Dosyalar okunuyor…" });
  const { blob, entries } = await buildZip(
    folder.files.map((f) => ({ path: f.path, size: f.size, blob: f.file })),
    {
      onProgress: ({ index, total, path, bytesDone, bytesTotal }) =>
        showProgress("pack", { percent: bytesTotal ? (bytesDone / bytesTotal) * 100 : (index / total) * 100, text: `${index}/${total} · ${path}` }),
    },
  );
  const chunkSize = state.config?.limits?.chunkSize ?? LIMITS.chunkSize;
  const { hashes, manifest } = await chunkHashes(blob, chunkSize, (done, total) =>
    showProgress("pack", { percent: (done / total) * 100, text: `Paket doğrulanıyor (SHA-256) · ${done}/${total} parça` }),
  );
  state.zip = { blob, hashes, manifest, chunkSize, entries };
  return state.zip;
}

async function getUploadSession(zip, accessCode) {
  const key = UPLOAD_PREFIX + zip.manifest;
  const saved = load(key);
  if (saved?.uploadId && saved?.token) {
    try {
      const status = await api(`/api/upload/status?id=${encodeURIComponent(saved.uploadId)}&token=${encodeURIComponent(saved.token)}`);
      if (status.manifest === zip.manifest && status.size === zip.blob.size) {
        return { ...saved, chunkSize: status.chunkSize, chunkCount: status.chunkCount, received: new Set(status.received) };
      }
    } catch {
      /* oturum yok/süresi dolmuş → yenisi */
    }
  }
  const created = await postJson("/api/upload/init", {
    size: zip.blob.size,
    fileCount: zip.entries,
    chunkSize: zip.chunkSize,
    chunkHashes: zip.hashes,
    accessCode,
  });
  const session = { uploadId: created.uploadId, token: created.token };
  save(key, session);
  return { ...session, chunkSize: created.chunkSize, chunkCount: created.chunkCount, received: new Set() };
}

async function uploadChunk(session, zip, index) {
  const start = index * session.chunkSize;
  const bytes = new Uint8Array(await zip.blob.slice(start, Math.min(start + session.chunkSize, zip.blob.size)).arrayBuffer());
  for (let attempt = 0; ; attempt += 1) {
    try {
      await api(`/api/upload/chunk?id=${encodeURIComponent(session.uploadId)}&index=${index}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "X-Upload-Token": session.token },
        body: bytes,
      });
      return bytes.length;
    } catch (error) {
      const retryable = error.status === 0 || error.status >= 500 || error.status === 429 || error.body?.code === "CHUNK_CORRUPT";
      if (!retryable || attempt >= 5) throw error;
      await sleep((error.status === 429 ? 15000 : 1000) * 2 ** Math.min(attempt, 3));
    }
  }
}

async function uploadAll(session, zip) {
  const pending = [];
  for (let i = 0; i < session.chunkCount; i += 1) if (!session.received.has(i)) pending.push(i);
  const total = zip.blob.size;
  let done = [...session.received].reduce((sum, i) => sum + Math.min(session.chunkSize, total - i * session.chunkSize), 0);
  const report = () =>
    showProgress("upload", {
      percent: (done / total) * 100,
      text: `${formatBytes(done)} / ${formatBytes(total)} · ${session.chunkCount - pending.length + finished}/${session.chunkCount} parça`,
    });
  let finished = 0;
  report();
  let cursor = 0;
  const worker = async () => {
    while (cursor < pending.length) {
      const index = pending[cursor++];
      done += await uploadChunk(session, zip, index);
      finished += 1;
      report();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, pending.length) }, worker));
}

async function pollJob(jobId, jobToken) {
  save(JOB_KEY, { jobId, jobToken, at: Date.now() });
  showProgress("commit", { title: "Teslim gönderiliyor…", percent: null, text: "Sırada…" });
  let failures = 0;
  for (;;) {
    await sleep(2500);
    let view;
    try {
      view = await api(`/api/job?id=${encodeURIComponent(jobId)}&token=${encodeURIComponent(jobToken)}`);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (error.status === 404 || failures > 8) throw error;
      continue;
    }
    if (view.status === "done") return view.result;
    if (view.status === "failed") throw new ApiError(view.message || "Teslim tamamlanamadı.", 500, view);
    showProgress("commit", { percent: null, text: `${view.phase || "İşleniyor"}…` });
  }
}

/* ---------------- gönderim ---------------- */

async function submit() {
  if (state.busy) return;
  clearErrors();
  const data = readForm();
  const errors = {};
  const check = validateSubmission(data, state.method);
  Object.assign(errors, check.errors);
  if (state.config?.accessCodeRequired && !form.elements.accessCode.value.trim()) errors.accessCode = "Erişim kodu zorunlu.";
  if (state.method === "folder") {
    if (!state.folder) errors.folder = "Proje klasörünü seç.";
    else if (state.folder.problems.length) errors.folder = "Klasördeki sorunları düzelt (yukarıda listelendi).";
  }
  if (Object.keys(errors).length) return showErrors(errors);
  if (state.config && !state.config.ready) {
    $("form-error").textContent = "Teslim sistemi henüz yapılandırılmadı; organizatöre haber ver.";
    return;
  }

  state.busy = true;
  $("progress-error").hidden = true;
  $("success").hidden = true;
  const accessCode = form.elements.accessCode.value.trim();
  const payload = {
    method: state.method,
    form: { ...data, consents: Object.fromEntries(CONSENTS.map((c) => [c.key, data[c.key]])) },
    accessCode,
    website: form.elements.website.value,
  };

  try {
    if (state.method === "folder") {
      const zip = await ensureZip();
      const session = await getUploadSession(zip, accessCode);
      await uploadAll(session, zip);
      payload.upload = { id: session.uploadId, token: session.token };
      showProgress("commit", { percent: null, text: "Yükleme tamamlandı, teslim başlatılıyor…" });
    } else {
      showProgress("commit", { title: "Teslim gönderiliyor…", percent: null, text: "GitHub reposu kontrol ediliyor…" });
    }
    const queued = await postJson("/api/submit", payload);
    const result = queued.status === "done" ? queued.result : await pollJob(queued.jobId, queued.jobToken);
    save(JOB_KEY, null);
    if (state.zip) save(UPLOAD_PREFIX + state.zip.manifest, null);
    showSuccess(result);
  } catch (error) {
    state.lastError = error;
    const body = error.body ?? {};
    if (body.fields) {
      state.busy = false;
      backToForm();
      return showErrors(body.fields);
    }
    if (body.field && ["repoUrl", "accessCode"].includes(body.field)) {
      showFailure(error.message, { suggestFolder: Boolean(body.suggestFolder) });
      return;
    }
    showFailure(error.message || "Beklenmeyen bir hata oluştu.", { suggestFolder: Boolean(body.suggestFolder) });
  }
}

function backToForm() {
  $("progress").hidden = true;
  form.hidden = false;
  state.busy = false;
}

/* ---------------- son iş (sayfa yenilendiyse) ---------------- */

async function resumeLastJob() {
  const last = load(JOB_KEY);
  if (!last?.jobId) return;
  try {
    const view = await api(`/api/job?id=${encodeURIComponent(last.jobId)}&token=${encodeURIComponent(last.jobToken)}`);
    const panel = $("resume-panel");
    if (view.status === "done") {
      save(JOB_KEY, null);
      showSuccess(view.result);
    } else if (view.status === "queued" || view.status === "processing") {
      state.busy = true;
      try {
        showSuccess(await pollJob(last.jobId, last.jobToken));
        save(JOB_KEY, null);
      } catch (error) {
        showFailure(error.message);
      }
    } else {
      save(JOB_KEY, null);
      panel.hidden = false;
      panel.className = "notice notice-error";
      panel.textContent = `Önceki teslim denemen tamamlanmadı: ${view.message || "bilinmeyen hata"} Formu kontrol edip tekrar gönder.`;
    }
  } catch {
    save(JOB_KEY, null);
  }
}

/* ---------------- başlangıç ---------------- */

function startClock(closeAt) {
  if (!closeAt) return;
  const deadline = new Date(closeAt);
  if (Number.isNaN(deadline.getTime())) return;
  $("stats").hidden = false;
  const pad = (n) => String(n).padStart(2, "0");
  const tick = () => {
    const remaining = deadline.getTime() - Date.now();
    if (remaining <= 0) {
      $("clock-stat").classList.add("is-over");
      $("stat-clock").textContent = "kapandı";
      $("clock-label").textContent = "teslim";
      return;
    }
    const d = Math.floor(remaining / 86400000);
    const h = Math.floor(remaining / 3600000) % 24;
    const m = Math.floor(remaining / 60000) % 60;
    const s = Math.floor(remaining / 1000) % 60;
    $("stat-clock").textContent = d > 0 ? `${d}g ${pad(h)}:${pad(m)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
  };
  tick();
  setInterval(tick, 1000);
}

function applyConfig(config) {
  state.config = config;
  $("foot-name").textContent = config.jamName;
  $("foot-repo").href = config.repoUrl;
  $("access-code-field").hidden = !config.accessCodeRequired;
  const repoName = Object.assign(document.createElement("span"), { className: "mono", textContent: config.repo });
  $("visibility-line").replaceChildren(
    repoName,
    config.repoPublic
      ? " herkese açık bir repo: kod, PDF ve ekip isimleri herkes tarafından görülebilir."
      : " şu an gizli olabilir ama ileride herkese açılabilir; dosyaların herkesçe görülebileceğini varsayarak gönder.",
  );
  if (!config.ready) {
    $("setup-notice").hidden = false;
    $("setup-notice-text").textContent = "Sunucu ayarları (GitHub erişimi) tamamlanmamış. Organizatör ayarları bitirince teslim açılacak.";
  }
  startClock(config.closeAt);
}

async function init() {
  const input = $("folder-input");
  if (!("webkitdirectory" in input)) $("folder-unsupported").hidden = false;

  restoreDraft();
  updateSlugPreview();

  form.addEventListener("input", (event) => {
    if (event.target.name === "teamName") updateSlugPreview();
    if (event.target.name) {
      const slot = form.querySelector(`[data-error-for="${event.target.name}"]`);
      if (slot) slot.textContent = "";
      event.target.removeAttribute?.("aria-invalid");
    }
    saveDraft();
    renderManifest();
  });
  form.addEventListener("change", renderManifest);
  for (const radio of form.elements.method) radio.addEventListener("change", () => {
    setMethod(radio.value);
    form.querySelector('[data-error-for="method"]').textContent = "";
    saveDraft();
  });

  $("pick-folder").addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    if (!input.files?.length) return;
    state.folder = scanFolder(input.files, state.config?.limits ?? LIMITS);
    state.zip = null;
    form.querySelector('[data-error-for="folder"]').textContent = "";
    renderFolder();
    renderManifest();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });
  $("retry-btn").addEventListener("click", () => submit());
  $("edit-btn").addEventListener("click", backToForm);
  $("switch-folder-btn").addEventListener("click", () => {
    backToForm();
    setMethod("folder");
    $("folder-panel").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  window.addEventListener("beforeunload", (event) => {
    if (state.busy) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  try {
    applyConfig(await api("/api/config"));
  } catch {
    $("setup-notice").hidden = false;
  }
  resumeLastJob();
}

init();
