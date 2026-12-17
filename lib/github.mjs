/**
 * GitHub erişimi. Token yalnızca sunucuda, ortam değişkeninden gelir;
 * hiçbir hata mesajına / loga ham haliyle yazılmaz.
 */
import { parseRefAdvertisement, parseReceivePackResult, receivePackRequest } from "./git.mjs";
import { UserError } from "./errors.mjs";

const API = "https://api.github.com";
const USER_AGENT = "akajam-teslim";

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared && declared > maxBytes) throw new UserError("Repo, teslim boyut sınırından büyük.", "TOO_LARGE");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new UserError("Repo, teslim boyut sınırından büyük.", "TOO_LARGE");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
}

export class GitHubClient {
  constructor({ token, fetchImpl = globalThis.fetch }) {
    this.token = token;
    this.fetch = fetchImpl;
  }

  async api(path, { allow404 = false, timeout = 20000 } = {}) {
    const headers = { Accept: "application/vnd.github+json", "User-Agent": USER_AGENT, "X-GitHub-Api-Version": "2022-11-28" };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const response = await this.fetch(`${API}${path}`, { headers, signal: AbortSignal.timeout(timeout) });
    if (allow404 && (response.status === 404 || response.status === 451)) return null;
    if (response.status === 403 || response.status === 429) {
      throw new UserError("GitHub şu an çok yoğun (istek sınırı). Birkaç dakika sonra tekrar deneyin.", "GITHUB_RATE_LIMIT", 503);
    }
    if (!response.ok) throw new Error(`GitHub API ${response.status} (${path.split("?")[0]})`);
    return response.json();
  }

  /** Katılımcının reposu: yalnızca herkese açık repolar kabul edilir. */
  async getPublicRepo(owner, repo) {
    const info = await this.api(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { allow404: true });
    if (!info || info.private || info.visibility === "private" || info.visibility === "internal") return null;
    return {
      owner: info.owner.login,
      repo: info.name,
      fullName: info.full_name,
      htmlUrl: info.html_url,
      defaultBranch: info.default_branch,
      sizeKB: Number(info.size) || 0,
    };
  }

  async resolveBranch(owner, repo, branch) {
    const data = await this.api(`/repos/${owner}/${repo}/commits/${encodeURIComponent(branch)}`, { allow404: true }).catch(
      (error) => {
        if (/GitHub API 409/.test(error.message)) return null; // boş repo
        throw error;
      },
    );
    return data?.sha ?? null;
  }

  /** Herkese açık reponun tar.gz arşivini indirir (kimlik doğrulamasız codeload). */
  async downloadTarball(owner, repo, sha, maxBytes) {
    const response = await this.fetch(`https://codeload.github.com/${owner}/${repo}/tar.gz/${sha}`, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(240000),
    });
    if (response.status === 404) throw new UserError("Repo arşivi indirilemedi. Repo herkese açık mı?", "REPO_NOT_FOUND", 422);
    if (!response.ok) throw new Error(`codeload ${response.status}`);
    return readLimited(response, maxBytes);
  }
}

/** Akajam merkezi reposuna yazan uzak depo (smart HTTP receive-pack). */
export class GitHubRemote {
  constructor({ token, repo, fetchImpl = globalThis.fetch }) {
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo ?? "")) throw new Error("GITHUB_REPO 'kullanici/repo' biçiminde olmalı.");
    this.repo = repo;
    this.token = token;
    this.fetch = fetchImpl;
    this.client = new GitHubClient({ token, fetchImpl });
    this.gitBase = `https://github.com/${repo}.git`;
  }

  authHeader() {
    return `Basic ${Buffer.from(`x-access-token:${this.token}`).toString("base64")}`;
  }

  async getHead(branch) {
    const response = await this.fetch(`${this.gitBase}/info/refs?service=git-receive-pack`, {
      headers: { Authorization: this.authHeader(), "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new Error(`Akajam reposuna yazma erişimi yok (HTTP ${response.status}). GITHUB_TOKEN/GITHUB_REPO ayarlarını kontrol edin.`);
    }
    if (!response.ok) throw new Error(`info/refs ${response.status}`);
    const refs = parseRefAdvertisement(Buffer.from(await response.arrayBuffer()));
    return refs.get(`refs/heads/${branch}`) ?? null;
  }

  async getCommitTree(commitId) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const data = await this.client.api(`/repos/${this.repo}/git/commits/${commitId}`, { allow404: true });
      if (data) return data.tree.sha;
      await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
    }
    throw new Error("Commit okunamadı");
  }

  async readTree(treeId) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const data = await this.client.api(`/repos/${this.repo}/git/trees/${treeId}`, { allow404: true });
      if (data) {
        if (data.truncated) throw new Error("Ağaç listesi kesildi");
        return data.tree.map((e) => ({ mode: e.mode === "040000" ? "40000" : e.mode, name: e.path, id: e.sha }));
      }
      await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
    }
    throw new Error("Ağaç okunamadı");
  }

  async push({ oldId, newId, ref, pack }) {
    const response = await this.fetch(`${this.gitBase}/git-receive-pack`, {
      method: "POST",
      headers: {
        Authorization: this.authHeader(),
        "User-Agent": USER_AGENT,
        "Content-Type": "application/x-git-receive-pack-request",
        Accept: "application/x-git-receive-pack-result",
      },
      body: receivePackRequest({ oldId, newId, ref, pack }),
      signal: AbortSignal.timeout(300000),
    });
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}`, retryable: response.status >= 500 };
    return parseReceivePackResult(Buffer.from(await response.arrayBuffer()), ref);
  }

  commitUrl(id) {
    return `https://github.com/${this.repo}/commit/${id}`;
  }

  treeUrl(branch, path) {
    return `https://github.com/${this.repo}/tree/${branch}/${path}`;
  }
}
