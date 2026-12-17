/**
 * Akajam teslim kuralları — tarayıcı ve sunucu aynı modülü kullanır.
 * Bağımlılık yok; saf ES module.
 */

const MiB = 1024 * 1024;

/**
 * Akajam kendi ebat sınırı koymaz. Buradaki üst değerler GitHub'ın kurallarıdır:
 * - 100 MiB'tan büyük dosyalar GitHub tarafından reddedilir.
 * - Tek push en fazla 2 GB olabilir (pay bırakarak 1900 MiB).
 * Organizatör isterse ortam değişkenleriyle daha düşük sınır koyabilir.
 */
export const LIMITS = Object.freeze({
  chunkSize: 2 * MiB, // Netlify'ın ~4.5 MB ikili gövde sınırının epey altında
  maxFiles: 50000,
  maxFileBytes: 100 * MiB - 1,
  maxTotalBytes: 1900 * MiB,
  maxPathLength: 300,
  maxMembers: 12,
});

/** Bu boyutun üstündeki teslimlerde kullanıcıya "uzun sürebilir" uyarısı gösterilir. */
export const LARGE_SUBMISSION_BYTES = 300 * MiB;

/** Form alanları: anahtar → etiket, sınırlar. Sıra PDF'teki sıradır. */
export const FIELDS = [
  { key: "gameTitle", label: "Oyun adı", required: true, min: 1, max: 80 },
  { key: "teamName", label: "Takım adı", required: true, min: 2, max: 60 },
  { key: "members", label: "Ekip üyeleri", required: true, multiline: true, max: 900 },
  { key: "description", label: "Kısa oyun açıklaması", required: true, multiline: true, min: 20, max: 1200 },
  { key: "controls", label: "Kontroller / nasıl oynanır", required: true, multiline: true, min: 3, max: 800 },
  { key: "tools", label: "Kullanılan araçlar ve oyun motoru", required: true, min: 2, max: 300 },
  { key: "playUrl", label: "Oynanabilir sürüm / itch.io linki", required: false, max: 300 },
  { key: "repoUrl", label: "GitHub repo linki", required: false, max: 300 },
  { key: "notes", label: "Ek notlar", required: false, multiline: true, max: 1500 },
];

export const CONSENTS = [
  { key: "madeDuringJam", label: "Oyun, jam süresince ekibimiz tarafından yapıldı." },
  {
    key: "publishConsent",
    label:
      "Kodumuzun, proje dosyalarımızın ve bu takım formunun (PDF dahil) Akajam GitHub reposunda yer almasını ve herkese açık olabileceğini kabul ediyoruz.",
  },
];

/** Her derinlikte atlanan önbellek / sürüm kontrol klasörleri (küçük harf). */
export const IGNORED_DIRS = new Set([".git", ".svn", ".hg", "node_modules", ".godot", ".import", ".vs", "__pycache__"]);

/** Yalnızca bir Unity/Unreal proje kökünün hemen altındaysa atlanan, yeniden üretilebilir klasörler. */
export const ENGINE_CACHE_DIRS = new Set([
  "library",
  "temp",
  "logs",
  "obj",
  "usersettings",
  "deriveddatacache",
  "intermediate",
  "saved",
]);

export const IGNORED_FILES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
// Kontrol karakterleri ve Windows/Git'te sorun çıkaran karakterler
const BAD_CHARS = /[\u0000-\u001f\u007f<>:"|?*\\]/;

const TR_MAP = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };

/** Takım adından güvenli klasör adı üretir: yalnızca [a-z0-9-], en fazla 48 karakter. */
export function slugify(value) {
  const slug = String(value ?? "")
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => TR_MAP[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "takim";
}

/** Çakışmada kullanılacak adaylar: slug, slug-2, slug-3 ... */
export function slugCandidates(base, max = 50) {
  const list = [base];
  for (let i = 2; i <= max; i += 1) list.push(`${base}-${i}`);
  return list;
}

/**
 * GitHub repo URL'sini ayrıştırır. Yalnızca github.com kabul edilir.
 * Döner: { owner, repo, url } veya null.
 */
export function parseGitHubRepoUrl(input) {
  const raw = String(input ?? "").trim();
  if (!raw || raw.length > 300) return null;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!["https:", "http:"].includes(url.protocol)) return null;
  if (!["github.com", "www.github.com"].includes(url.hostname.toLowerCase())) return null;
  if (url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  // /tree/<dal>, /blob/... gibi ekler yok sayılır; başka bir alt yol kabul edilmez
  if (parts.length > 2 && !["tree", "blob", "commits"].includes(parts[2])) return null;
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(owner)) return null;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === "." || repo === "..") return null;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

export function isHttpUrl(value) {
  try {
    const url = new URL(String(value));
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname.includes("."));
  } catch {
    return false;
  }
}

/** Kontrol karakterlerini temizler, satır sonlarını normalleştirir. */
export function cleanText(value, multiline) {
  let text = String(value ?? "").replace(/\r\n?/g, "\n");
  text = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "");
  if (!multiline) text = text.replace(/\s*\n\s*/g, " ");
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text;
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\d ()-]{8,}\d)/;

export function parseMembers(text) {
  return cleanText(text, true)
    .split(/\n|,|;/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Formu doğrular. Döner: { ok, errors: {alan: mesaj}, value: temizlenmiş form }.
 * method: "github" | "folder"
 */
export function validateSubmission(input, method) {
  const errors = {};
  const value = {};
  const source = input && typeof input === "object" ? input : {};

  for (const field of FIELDS) {
    const text = cleanText(source[field.key], field.multiline);
    value[field.key] = text;
    const required = field.required || (field.key === "repoUrl" && method === "github");
    if (!text) {
      if (required) errors[field.key] = `${field.label} zorunlu.`;
      continue;
    }
    if (field.min && text.length < field.min) errors[field.key] = `${field.label} en az ${field.min} karakter olmalı.`;
    if (field.max && text.length > field.max) errors[field.key] = `${field.label} en fazla ${field.max} karakter olabilir.`;
  }

  if (!["github", "folder"].includes(method)) errors.method = "Teslim yöntemi seçilmeli (GitHub veya klasör).";

  const members = parseMembers(value.members);
  if (!errors.members) {
    if (members.length === 0) errors.members = "En az bir ekip üyesi yazın.";
    else if (members.length > LIMITS.maxMembers) errors.members = `En fazla ${LIMITS.maxMembers} kişi yazılabilir.`;
    else if (members.some((m) => m.length > 80)) errors.members = "Her üye satırı en fazla 80 karakter olabilir.";
    else if (members.some((m) => EMAIL_RE.test(m) || PHONE_RE.test(m)))
      errors.members = "E-posta veya telefon yazmayın; sadece ad ve görev yeterli.";
  }
  value.members = members;

  if (value.playUrl && !isHttpUrl(value.playUrl)) errors.playUrl = "Oynanabilir sürüm linki http(s):// ile başlayan geçerli bir adres olmalı.";

  if (method === "github") {
    const parsed = parseGitHubRepoUrl(value.repoUrl);
    if (!errors.repoUrl && !parsed)
      errors.repoUrl = "Geçerli bir GitHub repo linki girin (ör. https://github.com/kullanici/oyun).";
    if (parsed) value.repoUrl = parsed.url;
  } else {
    // Klasör yönteminde repo linki isteğe bağlı bilgi; geçersizse yok say değil, hata ver
    if (value.repoUrl) {
      const parsed = parseGitHubRepoUrl(value.repoUrl);
      if (!parsed) errors.repoUrl = "GitHub repo linki geçersiz; boş bırakabilirsiniz.";
      else value.repoUrl = parsed.url;
    }
  }

  const consents = source.consents && typeof source.consents === "object" ? source.consents : source;
  for (const consent of CONSENTS) {
    value[consent.key] = consents[consent.key] === true;
    if (!value[consent.key]) errors[consent.key] = "Devam etmek için bu onay gerekli.";
  }

  return { ok: Object.keys(errors).length === 0, errors, value };
}

/**
 * Proje içindeki bir dosya yolunu doğrular ve normalleştirir.
 * Döner: { ok: true, path } veya { ok: false, reason }.
 */
export function checkProjectPath(input) {
  if (typeof input !== "string" || input.length === 0) return { ok: false, reason: "boş yol" };
  const normalized = input.replace(/\\/g, "/").normalize("NFC");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return { ok: false, reason: "mutlak yol" };
  const parts = normalized.split("/");
  for (const part of parts) {
    if (part === "" || part === "." || part === "..") return { ok: false, reason: "geçersiz yol bölümü" };
    if (BAD_CHARS.test(part)) return { ok: false, reason: "geçersiz karakter" };
    if (WINDOWS_RESERVED.test(part)) return { ok: false, reason: "ayrılmış dosya adı" };
    if (/[. ]$/.test(part)) return { ok: false, reason: "nokta/boşlukla biten ad" };
    if (part.toLowerCase() === ".git") return { ok: false, reason: ".git klasörü" };
    if (new TextEncoder().encode(part).length > 255) return { ok: false, reason: "çok uzun ad" };
  }
  if (normalized.length > LIMITS.maxPathLength) return { ok: false, reason: "çok uzun yol" };
  return { ok: true, path: normalized };
}

/**
 * Unity (ProjectSettings klasörü) ve Unreal (*.uproject) proje köklerini bulur.
 * Döner: kök klasör yollarının kümesi ("" = seçilen klasörün kendisi).
 */
export function findEngineRoots(paths) {
  const roots = new Set();
  for (const raw of paths) {
    const parts = String(raw).replace(/\\/g, "/").split("/");
    const index = parts.findIndex((part, i) => i < parts.length - 1 && part === "ProjectSettings");
    if (index >= 0) roots.add(parts.slice(0, index).join("/"));
    if (/\.uproject$/i.test(parts[parts.length - 1])) roots.add(parts.slice(0, -1).join("/"));
  }
  return roots;
}

/** Klasör yüklemesinde otomatik atlanacak mı (önbellek, sistem dosyası)? */
export function isIgnoredPath(path, engineRoots = new Set()) {
  const parts = String(path).replace(/\\/g, "/").split("/");
  const file = parts[parts.length - 1].toLowerCase();
  if (IGNORED_FILES.has(file)) return true;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const dir = parts[i].toLowerCase();
    if (IGNORED_DIRS.has(dir)) return true;
    if (ENGINE_CACHE_DIRS.has(dir) && engineRoots.has(parts.slice(0, i).join("/"))) return true;
  }
  return false;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1).replace(".", ",")} GB`;
}
