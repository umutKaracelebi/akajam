import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { buildTree, createPack, makeCommit, makeTree, parseRefAdvertisement, pktLine, ZERO_ID } from "../lib/git.mjs";
import { LocalBareRemote } from "../lib/local-remote.mjs";
import { commitSubmission } from "../lib/process.mjs";
import { git, initBareRepo, lsTree, rmrf, tempDir } from "./helpers.mjs";

const author = { name: "Test", email: "t@akajam.invalid" };

test("git nesne kimlikleri git ile birebir aynı; pack git fsck'ten geçer", async () => {
  const dir = tempDir();
  try {
    const bare = initBareRepo(dir);
    const tree = buildTree([
      { path: "a.txt", data: Buffer.from("merhaba\n") },
      { path: "klasör/ağaç.txt", data: Buffer.from("çam\n") },
      { path: "klasör-2/x", data: Buffer.from(""), executable: true },
      { path: "klasör.txt", data: Buffer.from("sıra testi\n") },
    ]);
    const blob = tree.objects.find((o) => o.type === "blob" && o.data.toString() === "merhaba\n");
    const expected = execFileSync("git", ["hash-object", "--stdin"], { input: "merhaba\n" }).toString().trim();
    assert.equal(blob.id, expected);
    // Geçersiz ağaç sıralaması/biçimi varsa receive-pack (fsck) veya git fsck --strict yakalar
    const commit = makeCommit({ tree: tree.id, author, message: "test" });
    const remote = new LocalBareRemote(bare);
    const result = await remote.push({ oldId: ZERO_ID, newId: commit.id, ref: "refs/heads/deneme", pack: createPack([...tree.objects, commit]) });
    assert.deepEqual(result, { ok: true });
    git(bare, "fsck", "--strict", "--no-dangling");
    assert.deepEqual(lsTree(bare, "deneme").sort(), ["a.txt", "klasör-2/x", "klasör.txt", "klasör/ağaç.txt"].sort());
    assert.match(git(bare, "ls-tree", "deneme", "klasör-2/x").toString(), /^100755 /);
  } finally {
    rmrf(dir);
  }
});

test("receive-pack: eski sha uyuşmazsa ret (yarış durumu) ve tekrar denenebilir", async () => {
  const dir = tempDir();
  try {
    const bare = initBareRepo(dir);
    const remote = new LocalBareRemote(bare);
    const head = await remote.getHead("main");
    const tree = makeTree([]);
    const commit = makeCommit({ tree: tree.id, parents: [head], author, message: "x" });
    const stale = "1".repeat(40);
    const result = await remote.push({ oldId: stale, newId: commit.id, ref: "refs/heads/main", pack: createPack([tree, commit]) });
    assert.equal(result.ok, false);
    assert.equal(await remote.getHead("main"), head, "ref değişmemeli");
  } finally {
    rmrf(dir);
  }
});

test("commitSubmission: tek commit, mevcut dosyalar korunur, aynı ad çakışmasında -2", async () => {
  const dir = tempDir();
  try {
    const bare = initBareRepo(dir);
    const remote = new LocalBareRemote(bare);
    const makeFiles = async (slug) => [
      { path: "takim-formu.pdf", data: Buffer.from(`%PDF ${slug}`) },
      { path: "proje/main.gd", data: Buffer.from("extends Node\n") },
    ];
    const first = await commitSubmission({ remote, branch: "main", slugBase: "ekip", makeFiles, message: "teslim 1" });
    const second = await commitSubmission({ remote, branch: "main", slugBase: "ekip", makeFiles, message: "teslim 2" });
    assert.equal(first.slug, "ekip");
    assert.equal(second.slug, "ekip-2");
    const files = lsTree(bare);
    assert.ok(files.includes("README.md"));
    assert.ok(files.includes("submissions/ekip/takim-formu.pdf"));
    assert.ok(files.includes("submissions/ekip-2/proje/main.gd"));
    assert.equal(git(bare, "rev-list", "--count", "main").toString().trim(), "3");
    git(bare, "fsck", "--strict", "--no-dangling");
  } finally {
    rmrf(dir);
  }
});

test("commitSubmission: arada başka commit gelirse baştan okuyup tekrar dener", async () => {
  const dir = tempDir();
  try {
    const bare = initBareRepo(dir);
    const real = new LocalBareRemote(bare);
    let raced = false;
    const racing = {
      ...real,
      getHead: (b) => real.getHead(b),
      getCommitTree: (c) => real.getCommitTree(c),
      readTree: (t) => real.readTree(t),
      commitUrl: (id) => id,
      treeUrl: (b, p) => p,
      async push(args) {
        if (!raced) {
          raced = true;
          // Bizim push'umuzdan hemen önce başka bir teslim aynı adı alsın
          await commitSubmission({ remote: real, branch: "main", slugBase: "ekip", makeFiles: async () => [{ path: "a", data: Buffer.from("1") }], message: "rakip" });
        }
        return real.push(args);
      },
    };
    const result = await commitSubmission({ remote: racing, branch: "main", slugBase: "ekip", makeFiles: async () => [{ path: "b", data: Buffer.from("2") }], message: "biz" });
    assert.equal(result.slug, "ekip-2");
    assert.ok(lsTree(bare).includes("submissions/ekip/a"));
    assert.ok(lsTree(bare).includes("submissions/ekip-2/b"));
  } finally {
    rmrf(dir);
  }
});

test("ref ilanı ayrıştırma", () => {
  const sha = "a".repeat(40);
  const body = Buffer.concat([
    pktLine("# service=git-receive-pack\n"),
    Buffer.from("0000"),
    pktLine(`${sha} refs/heads/main\0report-status delete-refs\n`),
    pktLine(`${"b".repeat(40)} refs/heads/dal\n`),
    Buffer.from("0000"),
  ]);
  const refs = parseRefAdvertisement(body);
  assert.equal(refs.get("refs/heads/main"), sha);
  assert.equal(refs.get("refs/heads/dal"), "b".repeat(40));
});
