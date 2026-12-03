// Dr. Bonez's voice: only his cloned GPT-SoVITS voice, never a robotic browser voice. When the voice
// server is busy or down, the line shows as text and the next one tries again. Lines he says often
// (greeting, quiz lines) are cached after the first time, and can be warmed in the background.
import { AudioTts, chainOf, type TtsChain, type VoiceOverride } from "@inob/adapters/tts";
import { requestTts } from "@inob/proxy/client";

/** GPT-SoVITS needs a few seconds per sentence (the inob server gives it 30 s). */
export const VOICE_START_MS = 40_000;
const CACHE_MAX = 80;

/** A small most-recently-used cache of encoded audio. decodeAudioData detaches buffers, so it hands out copies. */
export class ClipCache {
  private map = new Map<string, ArrayBuffer>();
  constructor(private max = CACHE_MAX) {}
  get(key: string): ArrayBuffer | undefined {
    const v = this.map.get(key);
    if (!v) return undefined;
    this.map.delete(key);
    this.map.set(key, v);
    return v.slice(0);
  }
  set(key: string, v: ArrayBuffer): void {
    this.map.delete(key);
    this.map.set(key, v.slice(0));
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size(): number { return this.map.size; }
}

export interface BonezVoice {
  /** For createRuntime({ transports: { tts } }). */
  tts: (voice: unknown, ctx: { objectId: string; serverUrl: string }) => TtsChain;
  /** Synthesize lines into the cache one by one (ignored when the server is down). */
  warm(lines: readonly string[]): Promise<void>;
}

export function createBonezVoice(serverUrl: string, objectId: string): BonezVoice {
  const cache = new ClipCache();
  const key = (text: string, o?: VoiceOverride) => `${text}\u0000${o ? JSON.stringify(o) : ""}`;
  const fetchClip = async (text: string, signal?: AbortSignal, voiceOverride?: VoiceOverride): Promise<ArrayBuffer> => {
    const k = key(text, voiceOverride);
    const hit = cache.get(k);
    if (hit) return hit;
    const bytes = await requestTts(serverUrl, { objectId, text, voiceOverride }, signal);
    cache.set(k, bytes);
    return bytes.slice(0);
  };
  let serverDown = false;
  return {
    tts: (_voice, ctx) => chainOf([new AudioTts("gpt-sovits", (text, signal, o) => (ctx.objectId === objectId ? fetchClip(text, signal, o) : requestTts(ctx.serverUrl, { objectId: ctx.objectId, text, voiceOverride: o }, signal)), { startTimeoutMs: VOICE_START_MS })], VOICE_START_MS),
    async warm(lines) {
      for (const line of lines) {
        if (serverDown) return;
        if (cache.get(key(line))) continue;
        try { await fetchClip(line, AbortSignal.timeout(VOICE_START_MS)); } catch { serverDown = true; }
      }
    },
  };
}
