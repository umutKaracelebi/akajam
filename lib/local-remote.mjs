/**
 * Yerel bir çıplak (bare) git deposuna, GitHub'daki ile AYNI receive-pack protokolüyle
 * yazan uzak depo. Testlerde ve yerel geliştirme sunucusunda kullanılır.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { parseReceivePackResult, parseTree, receivePackRequest } from "./git.mjs";

export class LocalBareRemote {
  constructor(dir) {
    this.dir = dir;
  }

  git(args, input) {
    return execFileSync("git", ["--git-dir", this.dir, ...args], { input, maxBuffer: 512 * 1024 * 1024 });
  }

  async getHead(branch) {
    const result = spawnSync("git", ["--git-dir", this.dir, "rev-parse", "--verify", "-q", `refs/heads/${branch}`]);
    const text = result.stdout.toString().trim();
    return result.status === 0 && text ? text : null;
  }

  async getCommitTree(commitId) {
    return this.git(["rev-parse", `${commitId}^{tree}`]).toString().trim();
  }

  async readTree(treeId) {
    return parseTree(this.git(["cat-file", "tree", treeId]));
  }

  async push({ oldId, newId, ref, pack }) {
    const result = spawnSync("git", ["receive-pack", "--stateless-rpc", this.dir], {
      input: receivePackRequest({ oldId, newId, ref, pack }),
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.status !== 0) return { ok: false, reason: result.stderr.toString(), retryable: false };
    return parseReceivePackResult(result.stdout, ref);
  }

  commitUrl(id) {
    return `local://${id}`;
  }

  treeUrl(branch, path) {
    return `local://${branch}/${path}`;
  }
}
