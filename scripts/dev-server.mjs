#!/usr/bin/env node
/**
 * Yerel geliştirme sunucusu: web/ klasörünü sunar ve /api/* isteklerini Netlify'daki
 * AYNI handler'lara yönlendirir. Netlify hesabı gerektirmez.
 *
 *   DEV_GIT_DIR=/yol/bare.git npm run dev    → teslimler yerel bare git deposuna yazılır
 *   GITHUB_TOKEN=... npm run dev              → teslimler GITHUB_REPO'ya yazılır (dikkat!)
 *
 * Varsayılan port 8888 (PORT ile değiştirilebilir).
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { loadConfig } from "../lib/config.mjs";
import { GitHubClient, GitHubRemote } from "../lib/github.mjs";
import { LocalBareRemote } from "../lib/local-remote.mjs";
import { MemoryStore } from "../lib/store.mjs";
import * as handlers from "../lib/handlers.mjs";
import { processJob } from "../lib/process.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const webDir = path.join(root, "web");
const port = Number(process.env.PORT || 8888);

const env = { ...process.env };
env.UPLOAD_SECRET ||= crypto.randomBytes(32).toString("hex");
if (process.env.DEV_GIT_DIR) env.GITHUB_TOKEN ||= "yerel-gelistirme";
const config = loadConfig(env);
const store = new MemoryStore();
globalThis.__akajamStore = store;
const github = new GitHubClient({ token: process.env.GITHUB_TOKEN || "" });
const remote = process.env.DEV_GIT_DIR ? new LocalBareRemote(process.env.DEV_GIT_DIR) : new GitHubRemote({ token: config.githubToken, repo: config.repo });

const ctxBase = { config, store, github, remote };
const ctx = {
  ...ctxBase,
  ip: "127.0.0.1",
  async triggerProcess(jobId) {
    setTimeout(() => processJob(jobId, ctxBase).catch((e) => console.error(e)), 10);
  },
};

const routes = {
  "GET /api/config": handlers.handleConfig,
  "POST /api/upload/init": handlers.handleUploadInit,
  "PUT /api/upload/chunk": handlers.handleUploadChunk,
  "GET /api/upload/status": handlers.handleUploadStatus,
  "POST /api/submit": handlers.handleSubmit,
  "GET /api/job": handlers.handleJob,
};

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const handler = routes[`${req.method} ${url.pathname}`];
    if (handler) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
      const request = new Request(url, { method: req.method, headers: req.headers, body });
      const response = await handler(request, ctx);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      console.log(`${req.method} ${url.pathname} → ${response.status}`);
      return;
    }
    const file = path.normalize(path.join(webDir, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
    if (!file.startsWith(webDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end("Bulunamadı");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => {
    console.log(`Akajam yerel sunucu: http://localhost:${port}`);
    console.log(process.env.DEV_GIT_DIR ? `Hedef: yerel bare repo ${process.env.DEV_GIT_DIR}` : `Hedef: GitHub ${config.repo} (${config.branch})`);
  });
