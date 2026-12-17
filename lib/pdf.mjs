/**
 * takim-formu.pdf üretimi (pdf-lib + gömülü Noto Sans → Türkçe karakterler doğru görünür).
 */
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { NOTO_SANS_BOLD, NOTO_SANS_REGULAR } from "./fonts.generated.mjs";
import { AKAJAM_LOGO_PNG } from "./brand.generated.mjs";
import { CONSENTS, formatBytes } from "../web/shared/rules.js";

const A4 = [595.28, 841.89];
const MARGIN = 54;
// Logo paleti: #1876bb (koyu mavi), #3b3d3f (mürekkep)
const INK = rgb(0.12, 0.14, 0.16);
const MUTED = rgb(0.36, 0.4, 0.45);
const ACCENT = rgb(0x18 / 255, 0x76 / 255, 0xbb / 255);
const LINE = rgb(0.84, 0.89, 0.93);

let fontBytes;
function fonts() {
  fontBytes ??= {
    regular: Buffer.from(NOTO_SANS_REGULAR, "base64"),
    bold: Buffer.from(NOTO_SANS_BOLD, "base64"),
  };
  return fontBytes;
}

function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat("tr-TR", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Europe/Istanbul",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * form: validateSubmission().value
 * meta: { jamName, slug, method, submittedAt, sourceRepo, sourceCommit, fileCount, totalBytes, repoPublic }
 */
export async function buildTeamPdf(form, meta) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const { regular, bold } = fonts();
  const fontRegular = await doc.embedFont(regular, { subset: false });
  const fontBold = await doc.embedFont(bold, { subset: false });
  const supported = new Set(fontRegular.getCharacterSet());
  const safe = (text) =>
    [...String(text ?? "")]
      .map((ch) => (ch === "\n" || supported.has(ch.codePointAt(0)) ? ch : "?"))
      .join("");

  doc.setTitle(`${meta.jamName} takım formu — ${form.teamName}`);
  doc.setAuthor(form.teamName);
  doc.setSubject(form.gameTitle);
  doc.setCreator("Akajam teslim sistemi");
  doc.setProducer("Akajam teslim sistemi");
  doc.setLanguage("tr-TR");
  doc.setCreationDate(new Date(meta.submittedAt));
  doc.setModificationDate(new Date(meta.submittedAt));

  let page;
  let y;
  const width = A4[0] - MARGIN * 2;

  const newPage = () => {
    page = doc.addPage(A4);
    y = A4[1] - MARGIN;
  };
  const ensure = (needed) => {
    if (y - needed < MARGIN + 16) newPage();
  };

  const wrap = (text, font, size, maxWidth) => {
    const lines = [];
    for (const paragraph of safe(text).split("\n")) {
      if (!paragraph.trim()) {
        lines.push("");
        continue;
      }
      let line = "";
      for (const word of paragraph.split(/ +/)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        // Tek başına sığmayan uzun kelime/URL'yi karakter karakter böl
        let rest = word;
        while (font.widthOfTextAtSize(rest, size) > maxWidth) {
          let cut = rest.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut -= 1;
          lines.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        line = rest;
      }
      lines.push(line);
    }
    return lines;
  };

  const text = (value, { font = fontRegular, size = 11, color = INK, gap = 4, indent = 0 } = {}) => {
    for (const line of wrap(value, font, size, width - indent)) {
      ensure(size + gap);
      y -= size + gap;
      if (line) page.drawText(line, { x: MARGIN + indent, y, size, font, color });
    }
  };

  const field = (label, value) => {
    ensure(40);
    y -= 8;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + width, y }, thickness: 0.6, color: LINE });
    y -= 4;
    text(label, { font: fontBold, size: 9.5, color: MUTED, gap: 5 });
    text(value && String(value).trim() ? value : "—", { size: 11, gap: 4.5 });
  };

  newPage();
  const logo = await doc.embedPng(Buffer.from(AKAJAM_LOGO_PNG, "base64"));
  const logoWidth = 150;
  const logoHeight = (logo.height / logo.width) * logoWidth;
  page.drawImage(logo, { x: MARGIN - 4, y: y - logoHeight + 6, width: logoWidth, height: logoHeight });
  page.drawText(safe(meta.jamName), {
    x: MARGIN + width - fontBold.widthOfTextAtSize(safe(meta.jamName), 10),
    y: y - 10,
    size: 10,
    font: fontBold,
    color: ACCENT,
  });
  y -= logoHeight + 4;
  text("Takım Formu", { font: fontBold, size: 24, gap: 12, color: ACCENT });
  text(`${form.gameTitle} — ${form.teamName}`, { size: 13, color: MUTED, gap: 8 });
  text(`Teslim zamanı: ${formatDate(meta.submittedAt)}`, { size: 9.5, color: MUTED, gap: 5 });
  y -= 6;

  field("Oyun adı", form.gameTitle);
  field("Takım adı", form.teamName);
  field("Ekip üyeleri", form.members.map((m, i) => `${i + 1}. ${m}`).join("\n"));
  field("Kısa oyun açıklaması", form.description);
  field("Kontroller / nasıl oynanır", form.controls);
  field("Kullanılan araçlar ve oyun motoru", form.tools);
  field("Oynanabilir sürüm / itch.io", form.playUrl);
  const method = meta.method === "github" ? "GitHub reposundan kopyalandı" : "Klasör yüklemesi";
  field("Teslim yöntemi", method);
  if (meta.sourceRepo) field("GitHub repo linki", `${meta.sourceRepo}${meta.sourceCommit ? `\nCommit: ${meta.sourceCommit}` : ""}`);
  field("Proje dosyaları", `${meta.fileCount} dosya, ${formatBytes(meta.totalBytes)} — repoda: submissions/${meta.slug}/proje/`);
  field("Ek notlar", form.notes);
  field(
    "Onaylar",
    CONSENTS.map((c) => `${form[c.key] ? "[EVET]" : "[HAYIR]"} ${c.label}`).join("\n"),
  );

  y -= 10;
  text(
    meta.repoPublic === false
      ? "Not: Bu form ve proje dosyaları Akajam GitHub reposunda saklanır. Repo ileride herkese açık hale getirilebilir."
      : "Not: Bu form ve proje dosyaları Akajam'ın herkese açık GitHub reposunda yayımlanır; herkes görüntüleyebilir.",
    { size: 9, color: MUTED, gap: 4 },
  );

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const footer = safe(`${meta.jamName} · submissions/${meta.slug}/takim-formu.pdf · Sayfa ${i + 1}/${pages.length}`);
    p.drawText(footer, { x: MARGIN, y: MARGIN - 20, size: 8, font: fontRegular, color: MUTED });
  });

  return Buffer.from(await doc.save());
}
