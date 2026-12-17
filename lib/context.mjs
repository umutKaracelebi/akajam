/** Netlify ortamında handler bağlamını kurar (token yalnızca burada, sunucuda okunur). */
import { redact } from "./errors.mjs";
import { json } from "./handlers.mjs";
import { loadConfig } from "./config.mjs";
import { GitHubClient, GitHubRemote } from "./github.mjs";
import { getStore } from "./store.mjs";

export async function createContext(req, netlifyContext) {
  const config = loadConfig(process.env);
  let remote;
  return {
    config,
    store: await getStore(),
    ip: netlifyContext?.ip || req.headers.get("x-nf-client-connection-ip") || "",
    github: new GitHubClient({ token: config.githubToken }),
    get remote() {
      remote ??= new GitHubRemote({ token: config.githubToken, repo: config.repo });
      return remote;
    },
    async triggerProcess(jobId, sig) {
      const origin = new URL(req.url).origin;
      const response = await fetch(`${origin}/api/internal/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, sig }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status >= 400) throw new Error(`arka plan tetikleme HTTP ${response.status}`);
    },
  };
}

/** Netlify function sarmalayıcısı: bağlam kurulamazsa (ör. Blobs yok) bile JSON hata döner. */
export function netlifyHandler(handler) {
  return async (req, netlifyContext) => {
    let ctx;
    try {
      ctx = await createContext(req, netlifyContext);
    } catch (error) {
      console.error("[akajam] bağlam kurulamadı:", redact(error?.message, [process.env.GITHUB_TOKEN, process.env.UPLOAD_SECRET]));
      return json(503, { ok: false, error: "Teslim sistemi şu an kullanılamıyor. Birkaç dakika sonra tekrar deneyin.", code: "UNAVAILABLE" });
    }
    return handler(req, ctx);
  };
}
