// Local voice servers and in-browser Kokoro, as AudioTts sources (Requirements 48, 49).
// See skeleton/recipes/voice.md for setup. Use only your own voice or a licensed one as a reference.
import { AudioTts, type AudioSource } from "./audio-tts.js";
import type { TtsAdapter } from "./tts-adapter.js";

/** GPT-SoVITS api_v2 server (`/tts`), e.g. http://127.0.0.1:9880. */
export function gptSovitsTts(baseUrl: string, ref: { audioPath: string; text: string; lang?: string }, textLang = "en"): TtsAdapter {
  const source: AudioSource = async (text, signal) => {
    const q = new URLSearchParams({
      text, text_lang: textLang, ref_audio_path: ref.audioPath, prompt_text: ref.text, prompt_lang: ref.lang ?? textLang, media_type: "wav",
    });
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/tts?${q}`, { signal: signal ?? null });
    if (!res.ok) throw new Error(`gpt-sovits HTTP ${res.status}`);
    return res.arrayBuffer();
  };
  return new AudioTts("gpt-sovits", source);
}

/** AllTalk TTS server (`/api/tts-generate`), e.g. http://127.0.0.1:7851. */
export function allTalkTts(baseUrl: string, voice = "female_01.wav", language = "en"): TtsAdapter {
  const base = baseUrl.replace(/\/+$/, "");
  const source: AudioSource = async (text, signal) => {
    const body = new URLSearchParams({ text_input: text, character_voice_gen: voice, language, output_file_name: "inob", output_file_timestamp: "true", autoplay: "false" });
    const res = await fetch(`${base}/api/tts-generate`, { method: "POST", body, signal: signal ?? null });
    if (!res.ok) throw new Error(`alltalk HTTP ${res.status}`);
    const j = (await res.json()) as { output_file_url?: string };
    if (!j.output_file_url) throw new Error("alltalk: no output_file_url");
    const audio = await fetch(new URL(j.output_file_url, base + "/").href, { signal: signal ?? null });
    return audio.arrayBuffer();
  };
  return new AudioTts("alltalk", source);
}

/** The subset of kokoro-js used here. */
export interface KokoroModule {
  KokoroTTS: { from_pretrained(id: string, opts: Record<string, unknown>): Promise<{ generate(text: string, o: { voice: string }): Promise<{ toWav(): ArrayBuffer }> }> };
}

/**
 * Kokoro in the browser (about 100 MB, one-time download). Nothing downloads until the first
 * sentence, so call this only after the user opted in.
 */
export function kokoroTts(load: () => Promise<KokoroModule>, voice = "af_heart", modelId = "onnx-community/Kokoro-82M-v1.0-ONNX"): TtsAdapter {
  let model: Promise<Awaited<ReturnType<KokoroModule["KokoroTTS"]["from_pretrained"]>>> | null = null;
  const source: AudioSource = async (text) => {
    model ??= load().then((m) => m.KokoroTTS.from_pretrained(modelId, { dtype: "q8", device: "wasm" }));
    const audio = await (await model).generate(text, { voice });
    return audio.toWav();
  };
  return new AudioTts("kokoro", source);
}
