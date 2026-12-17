import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function tempDir(prefix = "akajam-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

/** İçinde README olan bir başlangıç commit'i ile çıplak repo oluşturur. */
export function initBareRepo(dir) {
  const bare = path.join(dir, "akajam.git");
  const work = path.join(dir, "seed");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  fs.writeFileSync(path.join(work, "README.md"), "# akajam\n");
  const git = (...args) => execFileSync("git", ["-C", work, "-c", "user.name=t", "-c", "user.email=t@t.invalid", ...args]);
  git("add", ".");
  git("commit", "-q", "-m", "ilk");
  git("push", "-q", bare, "main");
  return bare;
}

export function git(bare, ...args) {
  return execFileSync("git", ["-c", "core.quotepath=false", "--git-dir", bare, ...args], { maxBuffer: 256 * 1024 * 1024 });
}

export function lsTree(bare, ref = "main") {
  return git(bare, "ls-tree", "-r", "--name-only", ref).toString().trim().split("\n");
}

export function hasCommand(cmd, args = ["--version"]) {
  try {
    execFileSync(cmd, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export const sampleForm = (overrides = {}) => ({
  gameTitle: "Kaçak Kedi",
  teamName: "Piksel Korsanları",
  members: "Ada Yılmaz — kod\nDeniz Şahin — çizim",
  description: "Kayıp balıklara ulaşmaya çalışan bir kedi. Zemin kayıyor, üç bölüm var.",
  controls: "WASD: hareket, Boşluk: zıpla",
  tools: "Godot 4.3, Aseprite",
  playUrl: "https://ornek.itch.io/kacak-kedi",
  repoUrl: "",
  notes: "",
  consents: { madeDuringJam: true, publishConsent: true },
  ...overrides,
});
