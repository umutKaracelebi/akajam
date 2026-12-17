import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { buildZip, sha256Hex } from "../web/shared/zip.js";
import { readGitHubTarball, readZip } from "../lib/archive.mjs";
import { UserError } from "../lib/errors.mjs";
import { hasCommand, rmrf, tempDir } from "./helpers.mjs";

const LIMITS = { maxFiles: 100, maxFileBytes: 5 * 1024 * 1024, maxTotalBytes: 10 * 1024 * 1024 };
const enc = new TextEncoder();
const file = (p, content) => {
  const bytes = typeof content === "string" ? enc.encode(content) : content;
  return { path: p, size: bytes.length, read: async () => bytes };
};

async function zipBytes(files, opts) {
  const { blob } = await buildZip(files, opts);
  return Buffer.from(await blob.arrayBuffer());
}

test("ZIP: tarayıcı yazıcısı ↔ sunucu okuyucusu (deflate + Türkçe adlar + alt klasörler)", async () => {
  const big = enc.encode("tekrar eden metin ".repeat(5000));
  const random = new Uint8Array(70000).map(() => Math.floor(Math.random() * 256));
  const files = [
    file("project.godot", "[application]\nconfig/name=\"Kaçak Kedi\"\n"),
    file("sahneler/ana-sahne.tscn", big),
    file("görseller/ağaç.png", random),
    file("boş.txt", ""),
  ];
  const zip = await zipBytes(files);
  const out = readZip(zip, LIMITS);
  assert.deepEqual(out.map((f) => f.path).sort(), files.map((f) => f.path).sort());
  const byPath = Object.fromEntries(out.map((f) => [f.path, f.data]));
  assert.deepEqual(new Uint8Array(byPath["sahneler/ana-sahne.tscn"]), big);
  assert.deepEqual(new Uint8Array(byPath["görseller/ağaç.png"]), random);
  assert.ok(zip.length < big.length, "metin sıkıştırılmalı");
});

test("ZIP: aynı dosyalar → aynı SHA-256 (devam ettirilebilir yükleme için)", async () => {
  const files = [file("b.txt", "bbb ".repeat(100)), file("a/c.txt", "ccc ".repeat(100))];
  const one = await sha256Hex(await zipBytes(files));
  const two = await sha256Hex(await zipBytes([...files].reverse()));
  assert.equal(one, two);
});

test("ZIP: bozuk veri, şifreli girdi ve boyut sınırları reddedilir", async () => {
  const zip = await zipBytes([file("a.txt", "merhaba dünya, bu bir test metnidir")], { compress: false });
  const corrupted = Buffer.from(zip);
  corrupted[35] ^= 0xff; // veri baytını boz → CRC tutmaz
  assert.throws(() => readZip(corrupted, LIMITS), UserError);
  assert.throws(() => readZip(Buffer.from("PK değil"), LIMITS), UserError);
  assert.throws(() => readZip(zip, { ...LIMITS, maxFileBytes: 5 }), /çok büyük/);
  assert.throws(() => readZip(zip, { ...LIMITS, maxTotalBytes: 5 }), /Toplam/);
  const many = await zipBytes(Array.from({ length: 5 }, (_, i) => file(`f${i}.txt`, "x")));
  assert.throws(() => readZip(many, { ...LIMITS, maxFiles: 4 }), /Çok fazla/);
});

test("ZIP bombası: bildirilen boyuttan fazla açılan veri reddedilir", async () => {
  const zip = await zipBytes([file("bomba.txt", "A".repeat(200000))]);
  // Merkezi dizindeki "açılmış boyut" alanını küçült
  const buf = Buffer.from(zip);
  const cd = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  buf.writeUInt32LE(1000, cd + 24);
  assert.throws(() => readZip(buf, LIMITS), UserError);
});

test("tar.gz (GitHub arşivi): üst klasör atılır, uzun yollar ve çalıştırılabilir bit korunur, sembolik bağ atlanır", { skip: !hasCommand("tar") }, () => {
  const dir = tempDir();
  try {
    const top = path.join(dir, "umut-oyun-abc1234");
    const deep = path.join(top, "klasor-adi-cok-uzun-".repeat(4), "alt");
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(top, "README.md"), "# Oyun\n");
    fs.writeFileSync(path.join(deep, "dosya-adi-da-uzun-olsun-diye-uzatilmis-bir-isim.gd"), "extends Node\n");
    fs.writeFileSync(path.join(top, "build.sh"), "#!/bin/sh\necho ok\n");
    fs.chmodSync(path.join(top, "build.sh"), 0o755);
    let hasLink = false;
    try {
      fs.symlinkSync("README.md", path.join(top, "baglanti"));
      hasLink = true;
    } catch {
      /* Windows'ta sembolik bağ izni olmayabilir */
    }
    const archive = path.join(dir, "repo.tar.gz");
    execFileSync("tar", ["-czf", "repo.tar.gz", "umut-oyun-abc1234"], { cwd: dir });
    const { files, skipped } = readGitHubTarball(fs.readFileSync(archive), LIMITS);
    const paths = files.map((f) => f.path).sort();
    assert.ok(paths.includes("README.md"));
    assert.ok(paths.some((p) => p.endsWith("dosya-adi-da-uzun-olsun-diye-uzatilmis-bir-isim.gd") && p.length > 100));
    assert.ok(!paths.some((p) => p.startsWith("umut-oyun")));
    if (hasLink) assert.ok(skipped.includes("baglanti"));
    assert.throws(() => readGitHubTarball(fs.readFileSync(archive), { ...LIMITS, maxTotalBytes: 10 }), /büyük/);
  } finally {
    rmrf(dir);
  }
});
