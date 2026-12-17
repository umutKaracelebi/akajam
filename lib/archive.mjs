/**
 * Sunucu tarafı arşiv okuyucular (ZIP ve tar.gz). Harici bağımlılık yok.
 * Her girdi boyut sınırlarına göre kontrol edilir; açılmadan önce bildirilen boyutlar,
 * açıldıktan sonra gerçek boyut ve CRC doğrulanır (zip bombası / bozuk arşiv koruması).
 */
import zlib from "node:zlib";
import { crc32 } from "../web/shared/zip.js";
import { UserError } from "./errors.mjs";

const utf8 = new TextDecoder("utf-8", { fatal: true });

function decodeName(bytes) {
  try {
    return utf8.decode(bytes);
  } catch {
    throw new UserError("Arşivde UTF-8 olmayan bir dosya adı var.", "BAD_ARCHIVE");
  }
}

/**
 * ZIP okur. limits: { maxFiles, maxFileBytes, maxTotalBytes }
 * Döner: [{ path, data: Buffer, executable: false }]
 */
export function readZip(buffer, limits) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const minEnd = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minEnd; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new UserError("Yüklenen paket bozuk (ZIP sonu bulunamadı).", "BAD_ARCHIVE");

  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset + cdSize > eocd) throw new UserError("Yüklenen paket bozuk (dizin).", "BAD_ARCHIVE");
  if (count > limits.maxFiles) throw new UserError(`Çok fazla dosya: en fazla ${limits.maxFiles}.`, "TOO_MANY_FILES");

  const files = [];
  let total = 0;
  let pos = cdOffset;
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new UserError("Yüklenen paket bozuk (girdi).", "BAD_ARCHIVE");
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const size = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = decodeName(buf.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue; // klasör girdisi
    if (flags & 0x1) throw new UserError("Şifreli dosyalar kabul edilmiyor.", "BAD_ARCHIVE");
    if (method !== 0 && method !== 8) throw new UserError("Desteklenmeyen sıkıştırma yöntemi.", "BAD_ARCHIVE");
    if (size > limits.maxFileBytes) throw new UserError(`"${name}" çok büyük (dosya başına sınır aşıldı).`, "FILE_TOO_LARGE");
    total += size;
    if (total > limits.maxTotalBytes) throw new UserError("Toplam boyut sınırı aşıldı.", "TOO_LARGE");

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new UserError("Yüklenen paket bozuk (yerel başlık).", "BAD_ARCHIVE");
    const localName = buf.readUInt16LE(localOffset + 26);
    const localExtra = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localName + localExtra;
    const raw = buf.subarray(start, start + compSize);
    if (raw.length !== compSize) throw new UserError("Yüklenen paket eksik.", "BAD_ARCHIVE");

    let data;
    try {
      data = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) });
    } catch {
      throw new UserError(`"${name}" açılamadı (paket bozuk olabilir).`, "BAD_ARCHIVE");
    }
    if (data.length !== size || crc32(data) !== crc) throw new UserError(`"${name}" bozuk geldi (CRC).`, "BAD_ARCHIVE");
    files.push({ path: name, data, executable: false });
  }
  return files;
}

function parseOctal(field) {
  // GNU base-256 kodlaması
  if (field[0] & 0x80) {
    let value = 0;
    for (let i = 1; i < field.length; i += 1) value = value * 256 + field[i];
    return value;
  }
  const text = field.toString("ascii").replace(/\0.*$/s, "").trim();
  return text ? parseInt(text, 8) : 0;
}

function cString(field) {
  const end = field.indexOf(0);
  return (end >= 0 ? field.subarray(0, end) : field).toString("utf8");
}

function parsePax(data) {
  const records = {};
  let pos = 0;
  while (pos < data.length) {
    const space = data.indexOf(0x20, pos);
    if (space < 0) break;
    const len = parseInt(data.subarray(pos, space).toString("ascii"), 10);
    if (!len) break;
    const record = data.subarray(space + 1, pos + len - 1).toString("utf8");
    const eq = record.indexOf("=");
    if (eq > 0) records[record.slice(0, eq)] = record.slice(eq + 1);
    pos += len;
  }
  return records;
}

/**
 * GitHub tarball'ını (tar.gz) okur, en üstteki "owner-repo-sha/" klasörünü atar.
 * Sembolik bağlar ve özel dosyalar atlanır.
 * Döner: { files: [{ path, data, executable }], skipped: [yol] }
 */
export function readGitHubTarball(gz, limits) {
  let tar;
  try {
    tar = zlib.gunzipSync(gz, { maxOutputLength: limits.maxTotalBytes + limits.maxFiles * 1536 + 10 * 1024 * 1024 });
  } catch (error) {
    if (error?.code === "ERR_BUFFER_TOO_LARGE" || /buffer|max/i.test(String(error?.message)))
      throw new UserError("Repo, teslim boyut sınırından büyük.", "TOO_LARGE");
    throw new UserError("Repo arşivi açılamadı.", "BAD_ARCHIVE");
  }

  const files = [];
  const skipped = [];
  let total = 0;
  let pos = 0;
  let paxPath = null;
  let longName = null;

  while (pos + 512 <= tar.length) {
    const header = tar.subarray(pos, pos + 512);
    if (header.every((b) => b === 0)) break;
    const size = parseOctal(header.subarray(124, 136));
    const type = String.fromCharCode(header[156] || 0x30);
    const mode = parseOctal(header.subarray(100, 108));
    const magic = header.subarray(257, 263).toString("ascii");
    let name = cString(header.subarray(0, 100));
    if (magic.startsWith("ustar")) {
      const prefix = cString(header.subarray(345, 500));
      if (prefix) name = `${prefix}/${name}`;
    }
    const dataStart = pos + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    pos = dataStart + Math.ceil(size / 512) * 512;

    if (type === "x") {
      paxPath = parsePax(data).path ?? null;
      continue;
    }
    if (type === "g") continue;
    if (type === "L") {
      longName = cString(data);
      continue;
    }
    const fullName = paxPath ?? longName ?? name;
    paxPath = null;
    longName = null;

    const slash = fullName.indexOf("/");
    const relative = slash >= 0 ? fullName.slice(slash + 1) : "";
    if (!relative || relative.endsWith("/")) continue;
    if (type === "5") continue;
    if (type !== "0" && type !== "\0" && type !== "7") {
      skipped.push(relative);
      continue;
    }
    if (files.length + 1 > limits.maxFiles) throw new UserError(`Repoda çok fazla dosya var: en fazla ${limits.maxFiles}.`, "TOO_MANY_FILES");
    if (size > limits.maxFileBytes) throw new UserError(`"${relative}" çok büyük (dosya başına sınır aşıldı).`, "FILE_TOO_LARGE");
    total += size;
    if (total > limits.maxTotalBytes) throw new UserError("Repo, teslim boyut sınırından büyük.", "TOO_LARGE");
    files.push({ path: relative, data: Buffer.from(data), executable: Boolean(mode & 0o111) });
  }
  return { files, skipped };
}
