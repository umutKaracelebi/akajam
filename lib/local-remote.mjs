/**
 * Yerel bir çıplak (bare) git deposuna, GitHub'daki ile AYNI receive-pack protokolüyle
 * yazan uzak depo. Testlerde ve yerel geliştirme sunucusunda kullanılır.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { parseReceivePackResult, parseTree, receivePackBody } from "./git.mjs";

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
    const child = spawn("git", ["receive-pack", "--stateless-rpc", this.dir], { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    const closed = once(child, "close");
    try {
      for await (const chunk of receivePackBody({ oldId, newId, ref, pack })) {
        if (!child.stdin.write(chunk)) await once(child.stdin, "drain");
      }
    } finally {
      child.stdin.end();
    }
    const [code] = await closed;
    if (code !== 0) return { ok: false, reason: Buffer.concat(err).toString(), retryable: false };
    return parseReceivePackResult(Buffer.concat(out), ref);
  }

  commitUrl(id) {
    return `local://${id}`;
  }

  treeUrl(branch, path) {
    return `local://${branch}/${path}`;
  }
}
