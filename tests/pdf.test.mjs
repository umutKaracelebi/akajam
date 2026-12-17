import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { buildTeamPdf } from "../lib/pdf.mjs";
import { validateSubmission } from "../web/shared/rules.js";
import { hasCommand, rmrf, sampleForm, tempDir } from "./helpers.mjs";

const meta = {
  jamName: "Akajam 2026",
  slug: "piksel-korsanlari",
  method: "github",
  submittedAt: "2026-12-17T18:30:00.000Z",
  sourceRepo: "https://github.com/ornek/kacak-kedi",
  sourceCommit: "0123456789abcdef0123456789abcdef01234567",
  fileCount: 42,
  totalBytes: 1234567,
  repoPublic: true,
};

test("PDF: geçerli dosya üretilir ve Türkçe karakterler korunur", { skip: false }, async () => {
  const { value } = validateSubmission(
    sampleForm({
      gameTitle: "Işığın Peşinde: Ğüşİöç",
      notes: "Uzun satır " + "kelime ".repeat(200) + " https://ornek.com/" + "x".repeat(150),
      repoUrl: "https://github.com/ornek/kacak-kedi",
    }),
    "github",
  );
  const pdf = await buildTeamPdf(value, meta);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length < 200 * 1024, `PDF küçük olmalı (alt küme font): ${pdf.length}`);

  if (!hasCommand("pdftotext", ["-v"])) return;
  const dir = tempDir();
  try {
    const file = path.join(dir, "takim-formu.pdf");
    fs.writeFileSync(file, pdf);
    const text = execFileSync("pdftotext", ["-enc", "UTF-8", file, "-"]).toString("utf8");
    for (const expected of [
      "Takım Formu",
      "Işığın Peşinde: Ğüşİöç",
      "Piksel Korsanları",
      "Deniz Şahin — çizim",
      "Kontroller / nasıl oynanır",
      "Kullanılan araçlar ve oyun motoru",
      "https://github.com/ornek/kacak-kedi",
      "submissions/piksel-korsanlari/proje/",
      "herkese açık",
    ]) {
      assert.ok(text.includes(expected), `PDF metninde yok: ${expected}`);
    }
  } finally {
    rmrf(dir);
  }
});

test("PDF: fontta olmayan karakterler (emoji) hata vermez", async () => {
  const { value } = validateSubmission(sampleForm({ gameTitle: "Kedi 🐱 Oyunu", notes: "😀 漢字" }), "folder");
  const pdf = await buildTeamPdf(value, { ...meta, method: "folder", sourceRepo: "", sourceCommit: null, repoPublic: false });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
});
