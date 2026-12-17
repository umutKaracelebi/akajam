#!/usr/bin/env node
/**
 * assets/fonts/*-LatinTR.ttf dosyalarını lib/fonts.generated.mjs, PDF logosunu lib/brand.generated.mjs
 * içine base64 olarak gömer.
 * Böylece Netlify paketlemesinde font dosyası yolu sorunu yaşanmaz.
 *
 * Fontlar Noto Sans'tan (SIL Open Font License 1.1, assets/fonts/NotoSans-OFL.txt) Latin + Türkçe
 * karakterlere indirildi. pdf-lib'in kendi alt küme (subset) özelliği bu fontta bozuk glif
 * ürettiği için alt kümeyi önceden fontTools ile alıyoruz ve PDF'e tam gömüyoruz:
 *
 *   python -m fontTools.subset node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf \
 *     --unicodes="U+0020-007E,U+00A0-00FF,U+0100-017F,U+0218-021B,U+02C6-02DC,U+2010-2027,U+2030-203A,U+20AC,U+20BA,U+2122,U+2190-2193,U+2212" \
 *     --layout-features="kern" --no-hinting --output-file=assets/fonts/NotoSans-Regular-LatinTR.ttf
 *   (Bold için 700Bold/NotoSans_700Bold.ttf → NotoSans-Bold-LatinTR.ttf)
 */
import fs from "node:fs";

const regular = fs.readFileSync("assets/fonts/NotoSans-Regular-LatinTR.ttf");
const bold = fs.readFileSync("assets/fonts/NotoSans-Bold-LatinTR.ttf");

const out = `// OTOMATİK ÜRETİLDİ — elle düzenleme. Üretmek için: npm run build:fonts
// Noto Sans Regular/Bold (Latin+Türkçe alt kümesi) — Copyright 2022 The Noto Project Authors
// SIL Open Font License 1.1 — bkz. assets/fonts/NotoSans-OFL.txt
export const NOTO_SANS_REGULAR = "${regular.toString("base64")}";
export const NOTO_SANS_BOLD = "${bold.toString("base64")}";
`;
fs.writeFileSync("lib/fonts.generated.mjs", out);
console.log(`lib/fonts.generated.mjs yazıldı (${(out.length / 1024).toFixed(0)} KB)`);

// PDF başlığındaki Akajam logosu (assets/brand/akajam-wordmark-pdf.png, 600 px, palet PNG)
const logo = fs.readFileSync("assets/brand/akajam-wordmark-pdf.png");
const brand = `// OTOMATİK ÜRETİLDİ — elle düzenleme. Üretmek için: npm run build:fonts
// Akajam logosu (PDF başlığı için küçültülmüş)
export const AKAJAM_LOGO_PNG = "${logo.toString("base64")}";
`;
fs.writeFileSync("lib/brand.generated.mjs", brand);
console.log(`lib/brand.generated.mjs yazıldı (${(brand.length / 1024).toFixed(0)} KB)`);
