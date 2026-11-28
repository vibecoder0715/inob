// Brain fallback chain (Requirement 56): try entries in order; skip on rate limit or error before the
// first token; never retry after text was sent; report quota exhaustion when every entry was rate limited.
import { PRESETS, clientFor, LlmError, type ChatMessage, type FetchLike } from "@inob/adapters/llm";
import type { KeyStore, Env } from "./keys.js";

export interface BrainEntry { provider: string; model: string; key?: string | undefined; base_url_env?: string | undefined; temperature?: number | undefined; max_tokens?: number | undefined }

export type ChainEvent =
  | { kind: "meta"; provider: string; model: string }
  | { kind: "delta"; text: string }
  | { kind: "skip"; provider: string; model: string; reason: string }
  | { kind: "error"; error: "provider_error" | "quota_exhausted" | "all_failed" | "no_usable_brain" }
  | { kind: "done" };

export const COOLDOWN_MS = 60_000;

export interface ChainDeps {
  store: KeyStore;
  env: Env;
  hosted: boolean;
  fetch: FetchLike;
  now: () => number;
  cooldown: Map<string, number>;
}

export async function* runBrainChain(
  brain: BrainEntry[], messages: ChatMessage[], maxTokens: number, deps: ChainDeps, signal: AbortSignal,
): AsyncGenerator<ChainEvent> {
  let tried = 0;
  let rateLimited = 0;
  for (const e of brain) {
    const preset = PRESETS[e.provider];
    const skip = (reason: string): ChainEvent => ({ kind: "skip", provider: e.provider, model: e.model, reason });
    if (!preset) { yield skip("unknown_provider"); continue; }
    if (deps.hosted && preset.local) { yield skip("local_provider_hosted"); continue; }      // 61.3
    const ckey = `${e.provider}:${e.model}`;
    if ((deps.cooldown.get(ckey) ?? 0) > deps.now()) { rateLimited++; tried++; yield skip("cooldown"); continue; } // 56.4
    let key = "";
    if (e.key) {
      if (!deps.store.allowed(e.key)) { yield skip("key_not_allowed"); continue; }           // 60.4
      const v = deps.store.get(e.key);
      if (!v) { yield skip("key_missing"); continue; }
      key = v;
    } else if (!preset.local) { yield skip("key_missing"); continue; }
    const baseUrl = (e.base_url_env && deps.env[e.base_url_env]) || preset.baseUrl;
    const client = clientFor(preset.protocol, baseUrl, key, deps.fetch);
    tried++;
    yield { kind: "meta", provider: e.provider, model: e.model };                               // 56.6
    let sent = false;
    try {
      for await (const text of client.stream(messages, { model: e.model, maxTokens: Math.min(maxTokens, e.max_tokens ?? maxTokens), temperature: e.temperature, signal })) {
        sent = true;
        yield { kind: "delta", text };
      }
      yield { kind: "done" };
      return;
    } catch (err) {
      if (signal.aborted) return;
      const rl = err instanceof LlmError && err.kind === "rate_limit";
      if (rl) { rateLimited++; deps.cooldown.set(ckey, deps.now() + COOLDOWN_MS); }
      if (sent) { yield { kind: "error", error: "provider_error" }; return; }                     // 56.3
      yield skip(rl ? "rate_limit" : "provider_error");
    }
  }
  if (tried === 0) yield { kind: "error", error: "no_usable_brain" };
  else yield { kind: "error", error: rateLimited === tried ? "quota_exhausted" : "all_failed" };    // 56.5
}
