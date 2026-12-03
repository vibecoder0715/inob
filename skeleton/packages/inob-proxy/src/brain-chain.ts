// Brain fallback chain: try the object's brain entries in order. An entry is skipped on any
// failure before its first visible token (connection refused, timeout, rate limit, bad key,
// unknown model, empty reply); after text was sent there is no retry. <think> blocks are removed
// here, so the browser only ever receives speakable text. Keys never appear in any event.
import { ThinkFilter, LOCAL_PROVIDERS, type BrainEntryConfig } from "@inob/core";
import { PRESETS, clientFor, isLocalUrl, ollamaRoot, LlmError, type ChatMessage, type FetchLike, type Protocol } from "@inob/adapters/llm";
import type { AiErrorCode, BrainAttempt } from "./types.js";
import { RETRYABLE } from "./types.js";
export type ChainEvent =
  | { kind: "meta"; provider: string; model: string; index: number }
  | { kind: "thinking"; provider: string; model: string }
  /** A local model is being loaded into memory (cold start); the first token will take longer. */
  | { kind: "loading"; provider: string; model: string }
  | { kind: "delta"; text: string }
  | { kind: "skip"; attempt: BrainAttempt }
  | { kind: "error"; code: AiErrorCode; message: string; retryable: boolean; attempts: BrainAttempt[] }
  | { kind: "done"; provider: string; model: string };
export const COOLDOWN_MS = 60_000;
export const LOCAL_TIMEOUT_MS = 15_000;
export const CLOUD_TIMEOUT_MS = 8_000;
/** Extra time allowed for a cold Ollama model load (an 8B model can take a minute from disk). */
export const OLLAMA_LOAD_TIMEOUT_MS = 180_000;
/**
 * true / false: whether Ollama has this model in memory (GET /api/ps); null when unknown.
 * Never throws and never waits more than 1.5 s.
 */
export async function ollamaModelLoaded(baseUrl: string, model: string, fetchFn: FetchLike): Promise<boolean | null> {
  try {
    const res = await fetchFn(`${ollamaRoot(baseUrl)}/api/ps`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const j = (await res.json()) as { models?: { name?: string; model?: string }[] };
    if (!Array.isArray(j.models)) return null;
    const want = model.includes(":") ? model : `${model}:latest`;
    return j.models.some((m) => m.name === want || m.model === want || m.name === model || m.model === model);
  } catch { return null; }
}
export interface ChainDeps {
  fetch: FetchLike;
  now: () => number;
  /** provider:model -> time until which a rate-limited entry is skipped. */
  cooldown: Map<string, number>;
}
export interface ChainOptions { maxTokens: number; temperature?: number | undefined; think?: boolean | undefined }
const ENV_REF = /^\$([A-Z_][A-Z0-9_]*)$/;
/**
 * Secret values in object.yaml may name an environment variable ("$GEMINI_API_KEY"), so committed
 * files carry no keys. Resolved on the server only; a missing variable gives "" (entry skipped).
 */
export function resolveSecret(val: string | undefined, env: Record<string, string | undefined> = globalThis.process?.env ?? {}): string {
  const v = val ?? "";
  const m = ENV_REF.exec(v.trim());
  return m ? (env[m[1]!] ?? "").trim() : v;
}
/** Where an entry points, and whether it is a local server. */
export function resolveEntry(e: BrainEntryConfig): { protocol: Protocol; baseUrl: string; local: boolean } | null {
  const preset = PRESETS[e.provider];
  if (!preset && !e.base_url) return null;
  const baseUrl = e.base_url ?? preset!.baseUrl;
  const local = (preset?.local ?? false) || LOCAL_PROVIDERS.has(e.provider) || isLocalUrl(baseUrl);
  return { protocol: preset?.protocol ?? "openai", baseUrl, local };
}
const KIND_CODE: Record<string, AiErrorCode> = {
  connection_refused: "connection_refused", timeout: "timeout", rate_limit: "rate_limit", auth_error: "auth_error",
  invalid_model: "invalid_model", provider_error: "provider_error", aborted: "aborted",
};
function short(message: string, secret?: string): string {
  let m = message.replace(/\s+/g, " ").trim();
  if (secret && secret.length >= 4) m = m.split(secret).join("***");
  return m.slice(0, 160);
}
export async function* runBrainChain(
  brain: BrainEntryConfig[], messages: ChatMessage[], opts: ChainOptions, deps: ChainDeps, signal: AbortSignal,
): AsyncGenerator<ChainEvent> {
  const attempts: BrainAttempt[] = [];
  for (const [index, e] of brain.entries()) {
    if (signal.aborted) return;
    const r = resolveEntry(e);
    const skip = (code: AiErrorCode, message: string, at?: string): ChainEvent => {
      const a: BrainAttempt = { provider: e.provider, model: e.model, code, message, ...(at ? { at } : {}) };
      attempts.push(a);
      return { kind: "skip", attempt: a };
    };
    if (!r) { yield skip("unknown_provider", `unknown provider "${e.provider}": set base_url to use any OpenAI-compatible server`); continue; }
    const at = r.local ? r.baseUrl : undefined;
    const key = resolveSecret(e.api_key);
    if (!key && !r.local && !e.base_url) { yield skip("no_api_key", "no api_key in object.yaml"); continue; }
    const ckey = `${e.provider}:${e.model}:${r.baseUrl}`;
    if ((deps.cooldown.get(ckey) ?? 0) > deps.now()) { yield skip("rate_limit", "rate limited recently; cooling down"); continue; }
    let timeoutMs = e.timeout_ms ?? (r.local ? LOCAL_TIMEOUT_MS : CLOUD_TIMEOUT_MS);
    let loading = false;
    if (r.protocol === "ollama" && (await ollamaModelLoaded(r.baseUrl, e.model, deps.fetch)) === false) {
      loading = true;
      timeoutMs = Math.max(timeoutMs, OLLAMA_LOAD_TIMEOUT_MS);
    }
    if (signal.aborted) return;
    const think = opts.think ?? e.think;
    const client = clientFor(r.protocol, r.baseUrl, key, deps.fetch, { thinkSwitch: r.local || !!e.base_url });
    const ac = new AbortController();
    const onOuter = () => ac.abort();
    signal.addEventListener("abort", onOuter, { once: true });
    let firstToken = false;
    let timedOut = false;
    const timer = setTimeout(() => { if (!firstToken) { timedOut = true; ac.abort(); } }, timeoutMs);
    yield { kind: "meta", provider: e.provider, model: e.model, index };
    if (loading) yield { kind: "loading", provider: e.provider, model: e.model };
    const filter = new ThinkFilter();
    let sent = false;
    let thinkingSent = false;
    const temperature = opts.temperature ?? e.temperature;
    try {
      for await (const part of client.stream(messages, {
        model: e.model, maxTokens: Math.min(opts.maxTokens, e.max_tokens ?? opts.maxTokens), temperature, think, signal: ac.signal,
      })) {
        if (!firstToken) { firstToken = true; clearTimeout(timer); }
        if (part.type === "reasoning") {
          if (!thinkingSent) { thinkingSent = true; yield { kind: "thinking", provider: e.provider, model: e.model }; }
          continue;
        }
        let visible = filter.push(part.text);
        if (filter.isThinking && !thinkingSent) { thinkingSent = true; yield { kind: "thinking", provider: e.provider, model: e.model }; }
        if (visible) {
          if (!sent) visible = visible.replace(/^\s+/, "");     // leading whitespace after </think>
          if (!visible) continue;
          sent = true;
          yield { kind: "delta", text: visible };
        }
      }
      const tail = sent ? filter.end() : filter.end().replace(/^\s+/, "");
      if (tail) { sent = true; yield { kind: "delta", text: tail }; }
      if (!sent) {
        yield skip("empty_reply", thinkingSent ? "the model only reasoned and wrote no reply (set think: false or raise max_tokens)" : "the model sent an empty reply", at);
        continue;
      }
      yield { kind: "done", provider: e.provider, model: e.model };
      return;
    } catch (err) {
      if (signal.aborted && !timedOut) return;
      const le = err instanceof LlmError ? err : new LlmError("provider_error", undefined, String(err));
      const code: AiErrorCode = timedOut ? "timeout" : (KIND_CODE[le.kind] ?? "provider_error");
      if (code === "rate_limit") deps.cooldown.set(ckey, deps.now() + COOLDOWN_MS);
      const message = timedOut ? `no first token within ${timeoutMs} ms${loading ? " (the model was still loading)" : ""}` : short(le.message, key);
      if (sent) {                                              // text already reached the user: stop here
        const a: BrainAttempt = { provider: e.provider, model: e.model, code, message, ...(at ? { at } : {}) };
        yield { kind: "error", code, message: `${e.provider}/${e.model} stopped mid-reply: ${code}`, retryable: false, attempts: [...attempts, a] };
        return;
      }
      yield skip(code, message, at);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onOuter);
      ac.abort();
    }
  }
  if (!attempts.length) {
    yield { kind: "error", code: "no_brain", message: "this object has no brain entries in object.yaml", retryable: false, attempts };
    return;
  }
  const last = attempts[attempts.length - 1]!;
  const code: AiErrorCode = attempts.every((a) => a.code === "rate_limit") ? "rate_limit" : last.code;
  const message = attempts.map((a) => `${a.provider}/${a.model}: ${a.code}${a.at ? ` at ${a.at}` : ""}${a.message ? ` (${a.message})` : ""}`).join("; ");
  yield { kind: "error", code, message, retryable: attempts.some((a) => RETRYABLE.has(a.code)), attempts };
}
