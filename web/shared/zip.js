/**
 * Tarayıcıda (ve testte Node'da) çalışan küçük, deterministik ZIP yazıcı.
 * - Aynı dosyalar → aynı bayt dizisi → aynı parça özetleri (yarıda kalan yükleme devam ettirilebilir).
 * - Bellek dostu: büyük ve zaten sıkıştırılmış dosyalar kopyalanmaz, ZIP'e doğrudan dosya
 *   referansı (Blob) olarak girer; CRC akış halinde hesaplanır. Böylece GB'lık projeler de paketlenir.
 * - Tarih sabit (1980-01-01), sıralama yol adına göre. ZIP64 yok (4 GB altı).
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** crc32(bytes) veya artımlı: crc32(parça2, crc32(parça1)) */
export function crc32(bytes, previous = 0) {
  let crc = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const STORED_EXT =
  /\.(png|jpe?g|gif|webp|avif|ogg|oga|mp3|m4a|aac|opus|flac|mp4|webm|mov|mkv|avi|zip|7z|rar|gz|bz2|xz|pck|unitypackage|woff2?|jar|apk|exe|dll|so|dylib|bank|fbx|blend)$/i;
const MAX_DEFLATE_BYTES = 16 * 1024 * 1024; // daha büyük dosyalar belleğe alınmadan "store" edilir

async function deflateRaw(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function streamCrc(blob) {
  let crc = 0;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return crc;
    crc = crc32(value, crc);
  }
}

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01

/**
 * files: [{ path, size, blob }]  (blob: File/Blob)
 * options.onProgress({ index, total, path, bytesDone, bytesTotal })
 * Döner: { blob, size, entries }
 */
export async function buildZip(files, options = {}) {
  const encoder = new TextEncoder();
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (sorted.length > 65535) throw new Error("Çok fazla dosya (ZIP sınırı 65535).");

  const parts = [];
  const central = [];
  let offset = 0;
  let bytesDone = 0;
  const bytesTotal = sorted.reduce((sum, file) => sum + (file.size || 0), 0);

  for (let index = 0; index < sorted.length; index += 1) {
    const file = sorted[index];
    const name = encoder.encode(file.path);
    const size = file.blob.size;
    let method = 0;
    let crc;
    let payload; // Blob veya Uint8Array
    let compSize = size;

    if (options.compress !== false && size > 64 && size <= MAX_DEFLATE_BYTES && !STORED_EXT.test(file.path)) {
      const data = new Uint8Array(await file.blob.arrayBuffer());
      crc = crc32(data);
      const deflated = await deflateRaw(data);
      if (deflated && deflated.length < data.length) {
        method = 8;
        payload = deflated;
        compSize = deflated.length;
      } else {
        payload = data;
      }
    } else {
      crc = await streamCrc(file.blob);
      payload = file.blob;
    }

    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0800, true); // UTF-8 dosya adı
    header.setUint16(8, method, true);
    header.setUint16(10, DOS_TIME, true);
    header.setUint16(12, DOS_DATE, true);
    header.setUint32(14, crc, true);
    header.setUint32(18, compSize, true);
    header.setUint32(22, size, true);
    header.setUint16(26, name.length, true);
    header.setUint16(28, 0, true);
    parts.push(new Uint8Array(header.buffer), name, payload);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, method, true);
    entry.setUint16(12, DOS_TIME, true);
    entry.setUint16(14, DOS_DATE, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, compSize, true);
    entry.setUint32(24, size, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + compSize;
    if (offset > 0xfffffff0) throw new Error("Paket 4 GB sınırını aştı.");
    bytesDone += size;
    options.onProgress?.({ index: index + 1, total: sorted.length, path: file.path, bytesDone, bytesTotal });
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, sorted.length, true);
  end.setUint16(10, sorted.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const blob = new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  return { blob, size: blob.size, entries: sorted.length };
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Paketi chunkSize'lık parçalara böler ve her parçanın SHA-256'sını hesaplar.
 * manifest = SHA-256(tüm parça özetleri) → devam ettirme anahtarı.
 */
export async function chunkHashes(blob, chunkSize, onProgress) {
  const hashes = [];
  const count = Math.ceil(blob.size / chunkSize);
  for (let i = 0; i < count; i += 1) {
    const part = new Uint8Array(await blob.slice(i * chunkSize, Math.min((i + 1) * chunkSize, blob.size)).arrayBuffer());
    hashes.push(await sha256Hex(part));
    onProgress?.(i + 1, count);
  }
  const manifest = await sha256Hex(new TextEncoder().encode(hashes.join("")));
  return { hashes, manifest };
}
