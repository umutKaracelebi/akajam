/**
 * Sunucu tarafı akışlı arşiv okuyucular (ZIP ve tar.gz). Harici bağımlılık yok.
 * Bellekte aynı anda yalnızca bir dosya tutulur; böylece GB'lık teslimler de işlenir.
 * Her girdi için bildirilen ve gerçek boyut + CRC doğrulanır (zip bombası / bozuk arşiv koruması).
 */
import crypto from "node:crypto";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import { crc32 } from "../web/shared/zip.js";
import { UserError } from "./errors.mjs";
import { chunkKey } from "./keys.mjs";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const MiB = 1024 * 1024;
/** Bu boyutun üstündeki "store" girdileri belleğe alınmaz; ihtiyaç anında parça parça okunur. */
export const LAZY_ENTRY_BYTES = 8 * MiB;
const WINDOW_BYTES = 8 * MiB;

function decodeName(bytes) {
  try {
    return utf8.decode(bytes);
  } catch {
    throw new UserError("Arşivde UTF-8 olmayan bir dosya adı var.", "BAD_ARCHIVE");
  }
}

function fileTooLarge(name, limits) {
  return new UserError(
    `"${name}" ${Math.round(limits.maxFileBytes / MiB)} MB'tan büyük. GitHub bu boyuttaki dosyaları kabul etmiyor; dosyayı çıkarın veya küçültün (oynanabilir build'i itch.io'ya koyabilirsiniz).`,
    "FILE_TOO_LARGE",
    413,
  );
}

function totalTooLarge(limits) {
  return new UserError(
    `Teslim toplamı ${Math.round(limits.maxTotalBytes / MiB)} MB'ı aşıyor. GitHub tek seferde en fazla ~2 GB kabul ediyor; build/önbellek/video gibi büyük dosyaları çıkarın.`,
    "TOO_LARGE",
    413,
  );
}

/** Bellekteki bir Buffer için okuyucu (testler). */
export class BufferReader {
  constructor(buffer) {
    this.buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    this.size = this.buf.length;
  }
  async read(offset, length) {
    return this.buf.subarray(offset, offset + length);
  }
}

/** Netlify Blobs'taki yükleme parçaları üzerinde rastgele erişimli okuyucu. Her parçanın SHA-256'sı doğrulanır. */
export class ChunkReader {
  constructor({ store, uploadId, meta, parallel = 4 }) {
    this.store = store;
    this.uploadId = uploadId;
    this.meta = meta;
    this.size = meta.size;
    this.chunkSize = meta.chunkSize;
    this.parallel = parallel;
    this.cache = new Map(); // son okunan birkaç parça
  }

  async chunk(index) {
    if (this.cache.has(index)) return this.cache.get(index);
    const bytes = await this.store.getBytes(chunkKey(this.uploadId, index));
    if (!bytes) {
      throw new UserError(`Yükleme eksik (parça ${index + 1}/${this.meta.chunkCount}). "Tekrar dene" ile kalan parçaları gönderin.`, "UPLOAD_INCOMPLETE");
    }
    const digest = crypto.createHash("sha256").update(bytes).digest("hex");
    if (digest !== this.meta.chunkHashes[index]) throw new UserError("Yüklenen bir parça bozulmuş. Klasörü yeniden yükleyin.", "UPLOAD_CORRUPT");
    this.cache.set(index, bytes);
    while (this.cache.size > 3) this.cache.delete(this.cache.keys().next().value);
    return bytes;
  }

  async read(offset, length) {
    if (offset < 0 || offset + length > this.size) throw new UserError("Yüklenen paket bozuk (sınır dışı okuma).", "BAD_ARCHIVE");
    const out = Buffer.alloc(length);
    if (length === 0) return out;
    const first = Math.floor(offset / this.chunkSize);
    const last = Math.floor((offset + length - 1) / this.chunkSize);
    for (let start = first; start <= last; start += this.parallel) {
      const indexes = [];
      for (let i = start; i <= Math.min(last, start + this.parallel - 1); i += 1) indexes.push(i);
      const chunks = await Promise.all(indexes.map((i) => this.chunk(i)));
      indexes.forEach((i, k) => {
        const chunkStart = i * this.chunkSize;
        const from = Math.max(offset, chunkStart);
        const to = Math.min(offset + length, chunkStart + chunks[k].length);
        chunks[k].copy(out, from - offset, from - chunkStart, to - chunkStart);
      });
    }
    return out;
  }
}

/** reader üzerinde [offset, offset+length) aralığını pencere pencere okuyan akış. */
async function* readRange(reader, offset, length) {
  for (let pos = 0; pos < length; pos += WINDOW_BYTES) {
    yield await reader.read(offset + pos, Math.min(WINDOW_BYTES, length - pos));
  }
}

/**
 * ZIP girdilerini sırayla açar. reader: { size, read(offset, length) }
 * Yield: { path, data: Buffer, executable: false }
 *    ya da büyük "store" girdileri için (bellek dostu):
 *        { path, size, crc, executable: false, open: () => async iterable<Buffer> }
 */
export async function* iterateZip(reader, limits) {
  const tailLength = Math.min(reader.size, 22 + 0xffff);
  const tail = await reader.read(reader.size - tailLength, tailLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new UserError("Yüklenen paket bozuk (ZIP sonu bulunamadı).", "BAD_ARCHIVE");
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (cdOffset + cdSize > reader.size - tailLength + eocd) throw new UserError("Yüklenen paket bozuk (dizin).", "BAD_ARCHIVE");
  if (count > limits.maxFiles) throw new UserError(`Çok fazla dosya: en fazla ${limits.maxFiles}.`, "TOO_MANY_FILES");

  const cd = await reader.read(cdOffset, cdSize);
  const entries = [];
  let total = 0;
  let pos = 0;
  for (let n = 0; n < count; n += 1) {
    if (pos + 46 > cd.length || cd.readUInt32LE(pos) !== 0x02014b50) throw new UserError("Yüklenen paket bozuk (girdi).", "BAD_ARCHIVE");
    const entry = {
      flags: cd.readUInt16LE(pos + 8),
      method: cd.readUInt16LE(pos + 10),
      crc: cd.readUInt32LE(pos + 16),
      compSize: cd.readUInt32LE(pos + 20),
      size: cd.readUInt32LE(pos + 24),
      localOffset: cd.readUInt32LE(pos + 42),
    };
    const nameLen = cd.readUInt16LE(pos + 28);
    entry.name = decodeName(cd.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + cd.readUInt16LE(pos + 30) + cd.readUInt16LE(pos + 32);
    if (entry.name.endsWith("/")) continue; // klasör girdisi
    if (entry.flags & 0x1) throw new UserError("Şifreli dosyalar kabul edilmiyor.", "BAD_ARCHIVE");
    if (entry.method !== 0 && entry.method !== 8) throw new UserError("Desteklenmeyen sıkıştırma yöntemi.", "BAD_ARCHIVE");
    if (entry.size > limits.maxFileBytes) throw fileTooLarge(entry.name, limits);
    if (entry.method === 0 && entry.compSize !== entry.size) throw new UserError("Yüklenen paket bozuk (boyut).", "BAD_ARCHIVE");
    total += entry.size;
    if (total > limits.maxTotalBytes) throw totalTooLarge(limits);
    entries.push(entry);
  }

  for (const entry of entries) {
    const local = await reader.read(entry.localOffset, 30);
    if (local.readUInt32LE(0) !== 0x04034b50) throw new UserError("Yüklenen paket bozuk (yerel başlık).", "BAD_ARCHIVE");
    const start = entry.localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    if (start + entry.compSize > reader.size) throw new UserError("Yüklenen paket eksik.", "BAD_ARCHIVE");
    if (entry.method === 0 && entry.size > LAZY_ENTRY_BYTES) {
      yield { path: entry.name, size: entry.size, crc: entry.crc, executable: false, open: () => readRange(reader, start, entry.size) };
      continue;
    }
    const raw = await reader.read(start, entry.compSize);
    let data;
    try {
      data = entry.method === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: Math.max(entry.size, 1) });
    } catch {
      throw new UserError(`"${entry.name}" açılamadı (paket bozuk olabilir).`, "BAD_ARCHIVE");
    }
    if (data.length !== entry.size || crc32(data) !== entry.crc) throw new UserError(`"${entry.name}" bozuk geldi (CRC).`, "BAD_ARCHIVE");
    yield { path: entry.name, data, executable: false };
  }
}

/** Kolaylık: bellekteki ZIP'in tüm dosyaları (testler). */
export async function readZip(buffer, limits) {
  const files = [];
  for await (const file of iterateZip(new BufferReader(buffer), limits)) {
    if (file.open) {
      const parts = [];
      for await (const part of file.open()) parts.push(part);
      const data = Buffer.concat(parts);
      if (crc32(data) !== file.crc) throw new UserError(`"${file.path}" bozuk geldi (CRC).`, "BAD_ARCHIVE");
      files.push({ path: file.path, data, executable: false });
    } else files.push(file);
  }
  return files;
}

function parseOctal(field) {
  if (field[0] & 0x80) {
    // GNU base-256 kodlaması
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

/** Akıştan tam n bayt okumaya yarayan kuyruk. */
class ByteQueue {
  constructor(iterator) {
    this.iterator = iterator;
    this.chunks = [];
    this.length = 0;
    this.done = false;
  }
  async fill(n) {
    while (this.length < n && !this.done) {
      const { done, value } = await this.iterator.next();
      if (done) this.done = true;
      else if (value.length) {
        this.chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        this.length += value.length;
      }
    }
    return this.length >= n;
  }
  take(n) {
    const parts = [];
    let need = n;
    while (need > 0) {
      const head = this.chunks[0];
      if (head.length <= need) {
        parts.push(head);
        this.chunks.shift();
        need -= head.length;
      } else {
        parts.push(head.subarray(0, need));
        this.chunks[0] = head.subarray(need);
        need = 0;
      }
    }
    this.length -= n;
    return parts.length === 1 ? parts[0] : Buffer.concat(parts, n);
  }
  async read(n) {
    if (!(await this.fill(n))) throw new UserError("Repo arşivi yarıda kesildi.", "BAD_ARCHIVE");
    return this.take(n);
  }
  async skip(n) {
    let left = n;
    while (left > 0) {
      const step = Math.min(left, 4 * MiB);
      await this.read(step);
      left -= step;
    }
  }
}

/**
 * GitHub tarball'ını (tar.gz) akış halinde okur, en üstteki "owner-repo-sha/" klasörünü atar.
 * Sembolik bağlar ve özel dosyalar atlanır (onSkip ile bildirilir).
 * source: Uint8Array parçaları veren async iterable (fetch gövdesi, dosya akışı...)
 */
export async function* iterateTarGz(source, limits, onSkip = () => {}) {
  const gunzip = Readable.from(source).pipe(zlib.createGunzip());
  const queue = new ByteQueue(gunzip[Symbol.asyncIterator]());
  let paxPath = null;
  let longName = null;
  let total = 0;
  let count = 0;
  try {
    for (;;) {
      if (!(await queue.fill(512))) break;
      const header = queue.take(512);
      if (header.every((b) => b === 0)) break;
      const size = parseOctal(header.subarray(124, 136));
      const type = String.fromCharCode(header[156] || 0x30);
      const mode = parseOctal(header.subarray(100, 108));
      let name = cString(header.subarray(0, 100));
      if (header.subarray(257, 263).toString("ascii").startsWith("ustar")) {
        const prefix = cString(header.subarray(345, 500));
        if (prefix) name = `${prefix}/${name}`;
      }
      const padded = Math.ceil(size / 512) * 512;

      if (type === "x" || type === "L") {
        if (size > MiB) throw new UserError("Repo arşivi bozuk (başlık).", "BAD_ARCHIVE");
        const data = await queue.read(padded);
        if (type === "x") paxPath = parsePax(data.subarray(0, size)).path ?? null;
        else longName = cString(data.subarray(0, size));
        continue;
      }
      const fullName = paxPath ?? longName ?? name;
      paxPath = null;
      longName = null;
      const slash = fullName.indexOf("/");
      const relative = slash >= 0 ? fullName.slice(slash + 1) : "";
      const isFile = type === "0" || type === "\0" || type === "7";

      if (!isFile || !relative || relative.endsWith("/")) {
        if (relative && !relative.endsWith("/") && type !== "5" && type !== "g") onSkip(relative);
        await queue.skip(padded);
        continue;
      }
      if (size > limits.maxFileBytes) throw fileTooLarge(relative, limits);
      total += size;
      if (total > limits.maxTotalBytes) throw totalTooLarge(limits);
      count += 1;
      if (count > limits.maxFiles) throw new UserError(`Repoda çok fazla dosya var: en fazla ${limits.maxFiles}.`, "TOO_MANY_FILES");
      const data = size ? Buffer.from(await queue.read(size)) : Buffer.alloc(0);
      if (padded > size) await queue.skip(padded - size);
      yield { path: relative, data, executable: Boolean(mode & 0o111) };
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError("Repo arşivi açılamadı.", "BAD_ARCHIVE");
  } finally {
    gunzip.destroy();
  }
}

/** Kolaylık: bellekteki tar.gz (testler). */
export async function readGitHubTarball(gz, limits) {
  const files = [];
  const skipped = [];
  for await (const file of iterateTarGz([gz], limits, (p) => skipped.push(p))) files.push(file);
  return { files, skipped };
}
