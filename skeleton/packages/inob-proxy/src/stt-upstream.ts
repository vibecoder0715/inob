// Server-side speech-to-text fallback using Gemini Flash-Lite audio transcription, rotating through
// the configured Gemini key pool (GEMINI_API_KEY*, api_key, api_key_2..N) when one hits quota.
import type { FetchLike } from "@inob/adapters/llm";
import { COOLDOWN_MS, QUOTA_COOLDOWN_MS, resolveSecretPool } from "./brain-chain.js";
import type { SttErrorCode } from "./types.js";

export const STT_MODEL = "gemini-3.5-flash-lite";
export const STT_TIMEOUT_MS = 20_000;
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const QUOTA_MSG = /quota|resource_exhausted|rate[ _-]?limit|billing|limit exceeded/i;

export class SttUpstreamError extends Error {
  constructor(public code: SttErrorCode, message: string) {
    super(message);
    this.name = "SttUpstreamError";
  }
}

export function hasServerStt(env: Record<string, string | undefined> = globalThis.process?.env ?? {}): boolean {
  return resolveSecretPool("$GEMINI_API_KEY", env, "gemini").length > 0;
}

export interface SttUpstreamDeps {
  fetch: FetchLike;
  now: () => number;
  cooldown: Map<string, number>;
  env?: Record<string, string | undefined>;
}

export async function transcribeWithGemini(
  audioBase64: string,
  mimeType: string,
  language: string | undefined,
  deps: SttUpstreamDeps,
  outer?: AbortSignal,
): Promise<string> {
  const keys = resolveSecretPool("$GEMINI_API_KEY", deps.env, "gemini");
  if (!keys.length) {
    throw new SttUpstreamError("no_api_key", "server speech transcription requires a Gemini API key");
  }
  const langHint = language ? ` Primary language: ${language}.` : "";
  const body = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Listen to this audio clip and transcribe ONLY clearly spoken human words verbatim as plain text.${langHint} If the clip contains only silence, static, background noise, or no clear spoken words, reply with exactly [SILENCE] and nothing else.`,
          },
          {
            inlineData: { mimeType, data: audioBase64 },
          },
        ],
      },
    ],
    generationConfig: { maxOutputTokens: 160, temperature: 0 },
  });

  let lastErr: SttUpstreamError | null = null;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const cdKey = `gemini-stt:${STT_MODEL}#${i}`;
    if ((deps.cooldown.get(cdKey) ?? 0) > deps.now()) continue;

    const signal = outer ? AbortSignal.any([outer, AbortSignal.timeout(STT_TIMEOUT_MS)]) : AbortSignal.timeout(STT_TIMEOUT_MS);
    let res: Response;
    try {
      res = await deps.fetch(`${GEMINI_BASE}/models/${encodeURIComponent(STT_MODEL)}:generateContent`, {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body,
      });
    } catch (e) {
      if (outer?.aborted) throw new SttUpstreamError("timeout", "transcription aborted");
      const msg = String((e as Error)?.message ?? e).split(key).join("***");
      lastErr = new SttUpstreamError("timeout", `transcription request failed: ${msg.slice(0, 140)}`);
      continue;
    }

    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const parts = json.candidates?.[0]?.content?.parts ?? [];
      const raw = parts.map((p) => p.text ?? "").join(" ").replace(/\s+/g, " ").trim();
      const text = /^\[?(?:silence|no speech|inaudible|none)\]?\.?$/i.test(raw) ? "" : raw;
      return text;
    }

    const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").split(key).join("***").slice(0, 160);
    if (res.status === 429 || QUOTA_MSG.test(detail)) {
      deps.cooldown.set(cdKey, deps.now() + (QUOTA_MSG.test(detail) ? QUOTA_COOLDOWN_MS : COOLDOWN_MS));
      lastErr = new SttUpstreamError("rate_limit", `Gemini STT quota/rate limit (HTTP ${res.status})`);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      deps.cooldown.set(cdKey, deps.now() + QUOTA_COOLDOWN_MS);
      lastErr = new SttUpstreamError("auth_error", `Gemini STT rejected API key (HTTP ${res.status})`);
      continue;
    }
    lastErr = new SttUpstreamError("provider_error", `Gemini STT HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }

  throw lastErr ?? new SttUpstreamError("rate_limit", "all server STT API keys are temporarily cooled down");
}
