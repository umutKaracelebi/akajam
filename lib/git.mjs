/**
 * Minimal git nesne / packfile / receive-pack yardımcıları.
 * Teslim, GitHub'ın içerik-oluşturma API limitlerine takılmadan TEK bir push ile,
 * TEK commit olarak yazılır. Ref güncellemesi "eski sha" kontrolüyle atomiktir.
 */
import crypto from "node:crypto";
import zlib from "node:zlib";

export const ZERO_ID = "0".repeat(40);
const TYPE_CODE = { commit: 1, tree: 2, blob: 3 };

export function hashObject(type, data) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const header = Buffer.from(`${type} ${body.length}\0`);
  const id = crypto.createHash("sha1").update(header).update(body).digest("hex");
  return { type, id, data: body };
}

/** Git'in ağaç sıralaması: klasör adları sonuna "/" eklenmiş gibi karşılaştırılır. */
function treeSortKey(entry) {
  return Buffer.from(entry.mode === "40000" ? `${entry.name}/` : entry.name);
}

/** entries: [{ mode: "100644"|"100755"|"40000"|"120000"|"160000", name, id }] */
export function makeTree(entries) {
  const sorted = [...entries].sort((a, b) => Buffer.compare(treeSortKey(a), treeSortKey(b)));
  const seen = new Set();
  const parts = [];
  for (const entry of sorted) {
    if (seen.has(entry.name)) throw new Error(`Ağaçta yinelenen ad: ${entry.name}`);
    seen.add(entry.name);
    const mode = entry.mode === "040000" ? "40000" : entry.mode;
    parts.push(Buffer.from(`${mode} ${entry.name}\0`), Buffer.from(entry.id, "hex"));
  }
  return hashObject("tree", Buffer.concat(parts));
}

/**
 * Düz dosya listesinden iç içe ağaç nesneleri üretir.
 * files: [{ path: "a/b.txt", data: Buffer, executable?: boolean }]
 * Döner: { id: kök ağaç, objects: [blob/tree nesneleri] }
 */
export function buildTree(files) {
  const objects = [];
  const root = { dirs: new Map(), files: new Map() };
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    for (const dir of parts.slice(0, -1)) {
      if (node.files.has(dir)) throw new Error(`Yol çakışması: ${file.path}`);
      if (!node.dirs.has(dir)) node.dirs.set(dir, { dirs: new Map(), files: new Map() });
      node = node.dirs.get(dir);
    }
    const name = parts[parts.length - 1];
    if (node.files.has(name) || node.dirs.has(name)) throw new Error(`Yinelenen dosya: ${file.path}`);
    const blob = hashObject("blob", file.data);
    objects.push(blob);
    node.files.set(name, { mode: file.executable ? "100755" : "100644", name, id: blob.id });
  }
  const write = (node) => {
    const entries = [...node.files.values()];
    for (const [name, child] of node.dirs) entries.push({ mode: "40000", name, id: write(child) });
    const tree = makeTree(entries);
    objects.push(tree);
    return tree.id;
  };
  const id = write(root);
  return { id, objects };
}

export function makeCommit({ tree, parents = [], author, message, time = new Date() }) {
  const seconds = Math.floor(time.getTime() / 1000);
  const ident = `${author.name} <${author.email}> ${seconds} +0000`;
  const lines = [`tree ${tree}`, ...parents.map((p) => `parent ${p}`), `author ${ident}`, `committer ${ident}`, "", message];
  const text = lines.join("\n").replace(/\n?$/, "\n");
  return hashObject("commit", Buffer.from(text, "utf8"));
}

/** Delta'sız (tam nesneli) packfile üretir. */
export function createPack(objects) {
  const unique = [];
  const seen = new Set();
  for (const object of objects) {
    if (seen.has(object.id)) continue;
    seen.add(object.id);
    unique.push(object);
  }
  const header = Buffer.alloc(12);
  header.write("PACK", 0, "ascii");
  header.writeUInt32BE(2, 4);
  header.writeUInt32BE(unique.length, 8);
  const parts = [header];
  for (const object of unique) {
    let size = object.data.length;
    const bytes = [];
    let byte = (TYPE_CODE[object.type] << 4) | (size & 0x0f);
    size = Math.floor(size / 16);
    while (size > 0) {
      bytes.push(byte | 0x80);
      byte = size & 0x7f;
      size = Math.floor(size / 128);
    }
    bytes.push(byte);
    parts.push(Buffer.from(bytes), zlib.deflateSync(object.data, { level: 1 }));
  }
  const body = Buffer.concat(parts);
  const trailer = crypto.createHash("sha1").update(body).digest();
  return Buffer.concat([body, trailer]);
}

export function pktLine(text) {
  const payload = Buffer.from(text, "utf8");
  return Buffer.concat([Buffer.from((payload.length + 4).toString(16).padStart(4, "0"), "ascii"), payload]);
}

export function parsePktLines(buffer) {
  const lines = [];
  let pos = 0;
  while (pos + 4 <= buffer.length) {
    const len = parseInt(buffer.subarray(pos, pos + 4).toString("ascii"), 16);
    if (Number.isNaN(len)) break;
    if (len === 0) {
      lines.push(null); // flush
      pos += 4;
      continue;
    }
    lines.push(buffer.subarray(pos + 4, pos + len));
    pos += len;
  }
  return lines;
}

/** receive-pack isteği gövdesi: komut + flush + pack. */
export function receivePackRequest({ oldId, newId, ref, pack }) {
  return Buffer.concat([pktLine(`${oldId} ${newId} ${ref}\0 report-status agent=akajam-teslim\n`), Buffer.from("0000"), pack]);
}

/**
 * receive-pack yanıtını yorumlar. report-status satırları:
 * "unpack ok", "ok <ref>" veya "ng <ref> <neden>".
 */
export function parseReceivePackResult(buffer, ref) {
  const lines = parsePktLines(buffer)
    .filter(Boolean)
    .map((line) => line.toString("utf8").replace(/\n$/, ""));
  const unpack = lines.find((line) => line.startsWith("unpack "));
  const status = lines.find((line) => line.startsWith(`ok ${ref}`) || line.startsWith(`ng ${ref}`));
  if (!unpack || unpack !== "unpack ok") return { ok: false, reason: unpack ?? "yanıt okunamadı", retryable: false };
  if (!status) return { ok: false, reason: "ref durumu yok", retryable: false };
  if (status.startsWith("ok ")) return { ok: true };
  const reason = status.slice(`ng ${ref} `.length);
  const retryable = /fetch first|non-fast-forward|stale|lock|failed to update|cannot lock|incorrect old value/i.test(reason);
  return { ok: false, reason, retryable };
}

/** info/refs?service=git-receive-pack yanıtından ref → sha haritası. */
export function parseRefAdvertisement(buffer) {
  const refs = new Map();
  for (const line of parsePktLines(buffer)) {
    if (!line) continue;
    const text = line.toString("utf8").replace(/\n$/, "");
    if (text.startsWith("#")) continue;
    const [head] = text.split("\0");
    const match = /^([0-9a-f]{40}) (.+)$/.exec(head);
    if (match && match[2] !== "capabilities^{}") refs.set(match[2], match[1]);
  }
  return refs;
}

/** Ham ağaç nesnesini [{mode, name, id}] listesine çevirir. */
export function parseTree(data) {
  const entries = [];
  let pos = 0;
  while (pos < data.length) {
    const space = data.indexOf(0x20, pos);
    const nul = data.indexOf(0, space);
    const mode = data.subarray(pos, space).toString("ascii");
    const name = data.subarray(space + 1, nul).toString("utf8");
    const id = data.subarray(nul + 1, nul + 21).toString("hex");
    entries.push({ mode: mode === "040000" ? "40000" : mode, name, id });
    pos = nul + 21;
  }
  return entries;
}
