// Shared route handler (Requirement 57). Used by the dev server (and a Lambda/edge entry later).
// Logs route, status, provider, and duration only: never message text or key values (58.8, 60.7).
import { sseEncode, defaultFetch, type FetchLike } from "@inob/adapters/llm";
import { LlmBody, TtsBody, MAX_MESSAGE_CHARS, type TtsBodyT } from "./schema.js";
import { makeKeyStore, type Env } from "./keys.js";
import { MemoryRateStore, checkLimits, type RateStore } from "./rate-limiter.js";
import { corsHeaders, originAllowed } from "./cors.js";
import { runBrainChain } from "./brain-chain.js";

export const PROXY_VERSION = "0.1.0";
export const UPSTREAM_TIMEOUT_MS = 30_000;

export interface ProxyRequest { method: string; path: string; headers: Record<string, string | undefined>; body: Uint8Array; ip: string }
export interface ProxyResponse {
  status: number;
  headers: Record<string, string>;
  body?: string;
  bytes?: Uint8Array;
  sse?: AsyncIterable<string>;
}

export interface HandlerOptions {
  env: Env;
  hosted?: boolean;
  store?: RateStore;
  fetch?: FetchLike;
  now?: () => number;
  log?: (line: string) => void;
}

export type Handler = (req: ProxyRequest) => Promise<ProxyResponse>;

export function createHandler(opts: HandlerOptions): Handler {
  const env = opts.env;
  const hosted = opts.hosted ?? env["INOB_HOSTED"] === "true";
  const store = opts.store ?? new MemoryRateStore(opts.now);
  const fetchFn = opts.fetch ?? defaultFetch;
  const now = opts.now ?? (() => Date.now());
  const log = opts.log ?? ((l: string) => console.log(l));
  const keys = makeKeyStore(env);
  const cooldown = new Map<string, number>();

  const cors = (origin: string) => corsHeaders(origin, env, hosted);
  const json = (status: number, data: unknown, origin: string): ProxyResponse => ({
    status, headers: { "content-type": "application/json", ...cors(origin) }, body: JSON.stringify(data),
  });

  return async function handle(req: ProxyRequest): Promise<ProxyResponse> {
    const t0 = now();
    const origin = req.headers["origin"] ?? "";
    const done = (r: ProxyResponse, provider = "-") => {
      log(`[inob-proxy] ${req.method} ${req.path} ${r.status} ${provider} ${now() - t0}ms ip=${hashIp(req.ip)}`);
      return r;
    };
    if (req.method === "OPTIONS") return done({ status: 204, headers: cors(origin) });
    if (req.path === "/health" && req.method === "GET") {                       // 57.5: zero key values
      return done(json(200, { ok: true, version: PROXY_VERSION, hosted, providers_configured: keys.configured().length }, origin));
    }
    if (!originAllowed(origin, env, hosted)) return done(json(403, { kind: "forbidden_origin" }, origin));
    if (req.body.byteLength > 64 * 1024) return done(json(413, { kind: "too_large" }, origin));
    const limit = await checkLimits(store, req.ip, env);
    if (!limit.ok) return done(json(429, { kind: limit.kind }, origin));

    let parsedBody: unknown;
    try { parsedBody = JSON.parse(new TextDecoder().decode(req.body) || "null"); } catch {
      return done(json(400, { kind: "bad_json" }, origin));
    }

    if (req.path === "/llm" && req.method === "POST") {
      const p = LlmBody.safeParse(parsedBody);
      if (!p.success) return done(json(400, { kind: "bad_request", issues: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, origin));
      const chars = p.data.messages.reduce((n, m) => n + m.content.length, 0);
      if (chars > MAX_MESSAGE_CHARS) return done(json(413, { kind: "too_large" }, origin)); // 58.6
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), UPSTREAM_TIMEOUT_MS);              // 58.7
      const chain = runBrainChain(p.data.brain, p.data.messages, p.data.max_tokens, { store: keys, env, hosted, fetch: fetchFn, now, cooldown }, ac.signal);
      let provider = "-";
      const sse = (async function* () {
        try {
          for await (const ev of chain) {
            if (ev.kind === "meta") { provider = `${ev.provider}/${ev.model}`; yield sseEncode("meta", { provider: ev.provider, model: ev.model }); }
            else if (ev.kind === "delta") yield sseEncode("delta", { text: ev.text });
            else if (ev.kind === "skip") yield sseEncode("skip", { provider: ev.provider, model: ev.model, reason: ev.reason });
            else if (ev.kind === "error") yield sseEncode("error", { kind: ev.error });
            else yield sseEncode("done", {});
          }
        } finally {
          clearTimeout(timer);
          ac.abort();
          done({ status: 200, headers: {} }, provider);
        }
      })();
      return { status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", ...cors(origin) }, sse };
    }

    if (req.path === "/tts" && req.method === "POST") {
      const p = TtsBody.safeParse(parsedBody);
      if (!p.success) return done(json(400, { kind: "bad_request" }, origin));
      const key = keys.get(p.data.key);
      if (!key) return done(json(403, { kind: keys.allowed(p.data.key) ? "key_missing" : "key_not_allowed" }, origin));
      try {
        const audio = await upstreamTts(p.data, key, fetchFn);
        return done({ status: 200, headers: { "content-type": "audio/mpeg", ...cors(origin) }, bytes: audio }, p.data.provider);
      } catch (e) {
        return done(json(502, { kind: "provider_error", message: String((e as Error).message).slice(0, 120) }, origin), p.data.provider);
      }
    }
    return done(json(404, { kind: "not_found" }, origin));
  };
}

async function upstreamTts(b: TtsBodyT, key: string, fetchFn: FetchLike): Promise<Uint8Array> {
  let res: Response;
  if (b.provider === "elevenlabs") {
    res = await fetchFn(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(b.voiceId ?? "21m00Tcm4TlvDq8ikWAM")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": key, accept: "audio/mpeg" },
      body: JSON.stringify({ text: b.text, model_id: "eleven_flash_v2_5" }),
    });
  } else {
    res = await fetchFn("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: b.voiceId ?? "alloy", input: b.text, response_format: "mp3" }),
    });
  }
  if (!res.ok) throw new Error(`upstream TTS HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Short, non-reversible IP tag for logs (FNV-1a). */
export function hashIp(ip: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < ip.length; i++) { h ^= ip.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}

export { makeKeyStore, keyStatus } from "./keys.js";
export { MemoryRateStore, checkLimits, type RateStore } from "./rate-limiter.js";
export { runBrainChain, COOLDOWN_MS, type BrainEntry, type ChainEvent } from "./brain-chain.js";
export { PRESETS } from "@inob/adapters/llm";
