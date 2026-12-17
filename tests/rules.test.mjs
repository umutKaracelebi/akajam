import test from "node:test";
import assert from "node:assert/strict";
import {
  checkProjectPath,
  findEngineRoots,
  isIgnoredPath,
  parseGitHubRepoUrl,
  slugCandidates,
  slugify,
  validateSubmission,
} from "../web/shared/rules.js";
import { sampleForm } from "./helpers.mjs";

test("slugify: Türkçe karakterler ve güvenli karakter kümesi", () => {
  assert.equal(slugify("Piksel Korsanları"), "piksel-korsanlari");
  assert.equal(slugify("ÇĞİÖŞÜ çğıöşü"), "cgiosu-cgiosu");
  assert.equal(slugify("../../etc/passwd"), "etc-passwd");
  assert.equal(slugify("  ..  "), "takim");
  assert.equal(slugify("🎮🎮"), "takim");
  assert.equal(slugify("CON"), "con"); // klasör adı olarak git'te sorun değil, ama yalnızca [a-z0-9-]
  assert.match(slugify("a".repeat(200)), /^a{48}$/);
  assert.match(slugify("Takım <script>alert(1)</script>"), /^[a-z0-9-]+$/);
});

test("slugCandidates çakışma için sıralı ek üretir", () => {
  assert.deepEqual(slugCandidates("ekip").slice(0, 3), ["ekip", "ekip-2", "ekip-3"]);
});

test("GitHub repo URL doğrulaması", () => {
  assert.deepEqual(parseGitHubRepoUrl("https://github.com/umut/kacak-kedi"), {
    owner: "umut",
    repo: "kacak-kedi",
    url: "https://github.com/umut/kacak-kedi",
  });
  assert.equal(parseGitHubRepoUrl("github.com/umut/oyun.git").url, "https://github.com/umut/oyun");
  assert.equal(parseGitHubRepoUrl("https://github.com/umut/oyun/tree/main/src").url, "https://github.com/umut/oyun");
  for (const bad of [
    "https://gitlab.com/umut/oyun",
    "https://github.com/umut",
    "https://github.com/umut/..",
    "https://evil.com/github.com/umut/oyun",
    "https://github.com.evil.com/umut/oyun",
    "https://user:pass@github.com/umut/oyun",
    "javascript:alert(1)",
    "https://github.com/-umut/oyun",
    "https://github.com/umut/oyun/issues/1",
    "",
  ]) {
    assert.equal(parseGitHubRepoUrl(bad), null, bad);
  }
});

test("form doğrulama: geçerli form", () => {
  const result = validateSubmission(sampleForm(), "folder");
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.value.members, ["Ada Yılmaz — kod", "Deniz Şahin — çizim"]);
  assert.equal(result.value.publishConsent, true);
});

test("form doğrulama: eksik alanlar, onaylar ve kişisel veri", () => {
  const result = validateSubmission(
    sampleForm({ gameTitle: "  ", description: "kısa", members: "ada@example.com", consents: { madeDuringJam: true } }),
    "folder",
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.gameTitle);
  assert.ok(result.errors.description);
  assert.match(result.errors.members, /E-posta/);
  assert.ok(result.errors.publishConsent);
  assert.equal(result.errors.madeDuringJam, undefined);
  assert.match(validateSubmission(sampleForm({ members: "Ada 0532 123 45 67" }), "folder").errors.members, /telefon/);
});

test("form doğrulama: GitHub yönteminde repo linki zorunlu ve geçerli olmalı", () => {
  assert.ok(validateSubmission(sampleForm(), "github").errors.repoUrl);
  assert.ok(validateSubmission(sampleForm({ repoUrl: "https://gitlab.com/a/b" }), "github").errors.repoUrl);
  const ok = validateSubmission(sampleForm({ repoUrl: "https://github.com/a/b.git" }), "github");
  assert.equal(ok.ok, true);
  assert.equal(ok.value.repoUrl, "https://github.com/a/b");
  assert.ok(validateSubmission(sampleForm(), "zip").errors.method);
  assert.ok(validateSubmission(sampleForm({ playUrl: "javascript:alert(1)" }), "folder").errors.playUrl);
});

test("form doğrulama: kontrol karakterleri temizlenir, sınırlar uygulanır", () => {
  const result = validateSubmission(sampleForm({ gameTitle: "Oyun\u0000\u202e Adı", teamName: "x".repeat(61) }), "folder");
  assert.equal(result.value.gameTitle, "Oyun Adı");
  assert.ok(result.errors.teamName);
  assert.ok(validateSubmission(sampleForm({ members: Array.from({ length: 13 }, (_, i) => `Kişi ${i}`).join("\n") }), "folder").errors.members);
});

test("dosya yolu güvenliği: path traversal ve tehlikeli adlar reddedilir", () => {
  assert.deepEqual(checkProjectPath("scripts\\oyuncu.gd"), { ok: true, path: "scripts/oyuncu.gd" });
  assert.equal(checkProjectPath("sahne/Ağaç.png").ok, true);
  for (const bad of [
    "../secret",
    "a/../../b",
    "/etc/passwd",
    "C:/Windows/x",
    "a//b",
    "./a",
    ".git/config",
    "sub/.GIT/hooks/pre-commit",
    "aux.txt",
    "dosya.",
    "ad\u0000.txt",
    "a:b",
    "x".repeat(256),
    "",
  ]) {
    assert.equal(checkProjectPath(bad).ok, false, bad);
  }
});

test("önbellek klasörleri: Unity/Unreal klasörleri yalnızca motor kökünde atlanır", () => {
  const paths = ["Assets/a.cs", "ProjectSettings/ProjectVersion.txt", "Library/x.asset", "Assets/sounds/temp/hit.wav", "My.uproject", "Saved/log.txt"];
  const roots = findEngineRoots(paths);
  assert.equal(isIgnoredPath("Library/x.asset", roots), true);
  assert.equal(isIgnoredPath("Saved/log.txt", roots), true);
  assert.equal(isIgnoredPath("Assets/sounds/temp/hit.wav", roots), false);
  assert.equal(isIgnoredPath("Assets/a.cs", roots), false);
  assert.equal(isIgnoredPath(".godot/imported/x.ctex"), true);
  assert.equal(isIgnoredPath("addons/node_modules/x.js"), true);
  assert.equal(isIgnoredPath("Thumbs.db"), true);
  // Motor kökü olmayan bir projede "library" klasörü korunur
  assert.equal(isIgnoredPath("library/util.gd", findEngineRoots(["project.godot", "library/util.gd"])), false);
});
