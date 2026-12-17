/**
 * Tarayıcıda (ve testte Node'da) çalışan küçük, deterministik ZIP yazıcı.
 * - Aynı dosyalar → aynı bayt dizisi → aynı SHA-256 (yarıda kalan yükleme devam ettirilebilir).
 * - Tarih sabit (1980-01-01), sıralama yol adına göre.
 * - Sıkıştırılmış formatlar "store", diğerleri CompressionStream varsa "deflate".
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

export function crc32(bytes, previous = 0) {
  let crc = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const STORED_EXT =
  /\.(png|jpe?g|gif|webp|avif|ogg|oga|mp3|m4a|aac|opus|flac|mp4|webm|mov|mkv|zip|7z|rar|gz|bz2|xz|pck|unitypackage|woff2?|jar|apk)$/i;

async function deflateRaw(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01

/**
 * files: [{ path, size, read: () => Promise<Uint8Array> }]
 * options.onProgress({ index, total, path, bytesDone, bytesTotal })
 * Döner: { blob, entries, size }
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
    const data = await file.read();
    const crc = crc32(data);
    let method = 0;
    let payload = data;
    if (options.compress !== false && data.length > 64 && !STORED_EXT.test(file.path)) {
      const deflated = await deflateRaw(data);
      if (deflated && deflated.length < data.length) {
        method = 8;
        payload = deflated;
      }
    }

    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0800, true); // UTF-8 dosya adı
    header.setUint16(8, method, true);
    header.setUint16(10, DOS_TIME, true);
    header.setUint16(12, DOS_DATE, true);
    header.setUint32(14, crc, true);
    header.setUint32(18, payload.length, true);
    header.setUint32(22, data.length, true);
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
    entry.setUint32(20, payload.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + payload.length;
    if (offset > 0xffffffff) throw new Error("ZIP 4 GB sınırını aştı.");
    bytesDone += data.length;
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
