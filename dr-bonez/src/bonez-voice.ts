// Dr. Bonez's voice: cloned GPT-SoVITS voice first (cached in an LRU ClipCache and warmable in
// the background), with graceful WebSpeechTts browser fallback when the voice server is offline
// (such as in the hosted public demo without a local GPU).
import type { PublicVoiceConfig } from "@inob/core";
import { requestTts } from "@inob/proxy/client";
import {
  AudioTts, WebSpeechTts, chainOf, resolveVoice, type TtsAdapter, type TtsChain, type VoiceOverride,
} from "@inob/adapters/tts";
import { ClipCache } from "@inob/tools/tts";

export { ClipCache };

/** GPT-SoVITS needs a few seconds per sentence (the inob server gives it 30 s). */
export const VOICE_START_MS = 40_000;

export interface BonezVoice {
  /** For createRuntime({ transports: { tts } }). */
  tts: (voice: PublicVoiceConfig | "none" | undefined, ctx: { objectId: string; serverUrl: string }) => TtsChain;
  /** Synthesize lines into the cache one by one (ignored when the server is down). */
  warm(lines: readonly string[]): Promise<void>;
}

export function createBonezVoice(serverUrl: string, objectId: string): BonezVoice {
  const cache = new ClipCache();
  const key = (text: string, o?: VoiceOverride) => `${text}\u0000${o ? JSON.stringify(o) : ""}`;
  let serverDown = false;
  const fetchClip = async (text: string, signal?: AbortSignal, voiceOverride?: VoiceOverride): Promise<ArrayBuffer> => {
    const k = key(text, voiceOverride);
    const hit = cache.get(k);
    if (hit) return hit;
    try {
      const bytes = await requestTts(serverUrl, { objectId, text, voiceOverride }, signal);
      cache.set(k, bytes);
      return bytes.slice(0);
    } catch (e) {
      // If the proxy/voice server is missing or disabled in cloud mode (409 no_server_voice), stop blocking on it.
      if (/no_server_voice|cloud mode|unreachable|not_found|404|409|ECONNREFUSED|Failed to fetch/i.test(String((e as Error)?.message ?? e))) {
        serverDown = true;
      }
      throw e;
    }
  };
  return {
    tts: (voice, ctx) => {
      if (voice === "none" || voice?.provider === "none") return chainOf([]);
      const adapters: TtsAdapter[] = [
        new AudioTts(
          "gpt-sovits",
          (text, signal, o) =>
            ctx.objectId === objectId
              ? fetchClip(text, signal, o)
              : requestTts(ctx.serverUrl, { objectId: ctx.objectId, text, voiceOverride: o }, signal),
          { startTimeoutMs: VOICE_START_MS, available: () => !serverDown },
        ),
      ];
      if (voice?.fallback !== false) {
        adapters.push(new WebSpeechTts(resolveVoice(voice?.fallback)));
      }
      return chainOf(adapters, VOICE_START_MS);
    },
    async warm(lines) {
      for (const line of lines) {
        if (serverDown) return;
        if (cache.get(key(line))) continue;
        try { await fetchClip(line, AbortSignal.timeout(VOICE_START_MS)); } catch { serverDown = true; }
      }
    },
  };
}
