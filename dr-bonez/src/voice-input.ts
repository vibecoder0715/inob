// The Mic button: the browser's speech recognition first (live words in the text bar), and the
// local Whisper server when the browser has no working speech service (Brave, IDE previews,
// offline) or the student picks it. Every failure is shown to the student; nothing fails silently.
import { VadSegmentStt, WebSpeechStt, httpWhisperTranscriber, isWebSpeechSttSupported, type SttAdapter } from "@inob/adapters/stt";
import type { Runtime } from "@inob/runtime";
import { createEnergyVad } from "./energy-vad.ts";

export type MicEngine = "browser" | "whisper";
export interface MicStatus { on: boolean; engine: MicEngine | null; note?: string }

export interface VoiceInputDeps {
  rt: Pick<Runtime, "attachMic" | "on">;
  target: string;
  whisperUrl?: string;
  /** Status for the Mic button and the hint under the text bar. */
  onStatus: (s: MicStatus) => void;
  /** Live words while the student is still talking ("" clears). */
  onPartial: (text: string) => void;
  fetch?: typeof fetch;
}

export interface VoiceInput {
  readonly on: boolean;
  setOn(on: boolean): Promise<void>;
  dispose(): void;
}

/** Browser errors that mean "this browser cannot do speech here": switch to Whisper. */
export const SWITCH_TO_WHISPER = new Set(["stt_network", "stt_service-not-allowed", "stt_not-supported", "stt_language-not-supported", "stt_unknown"]);

export function createVoiceInput(d: VoiceInputDeps): VoiceInput {
  const base = d.whisperUrl ?? "/whisper";
  const f = d.fetch ?? ((u: RequestInfo | URL, i?: RequestInit) => fetch(u, i));
  let wanted = false;
  let engine: MicEngine | null = null;
  let stop: (() => void) | null = null;
  let heard = false;                                // the current engine produced words at least once
  let browserBroken = !isWebSpeechSttSupported();

  const whisperUp = async (): Promise<boolean> => {
    try { const r = await f(`${base}/health`, { signal: AbortSignal.timeout(2500) }); return r.ok; } catch { return false; }
  };
  const detach = () => { stop?.(); stop = null; engine = null; d.onPartial(""); };

  const startWith = async (which: MicEngine): Promise<boolean> => {
    detach();
    const stt: SttAdapter = which === "browser"
      ? new WebSpeechStt("en-US")
      : new VadSegmentStt(createEnergyVad(), httpWhisperTranscriber({ url: `${base}/v1/audio/transcriptions`, language: "en" }));
    try {
      stop = await d.rt.attachMic(stt, { target: d.target, muteWhileSpeaking: true });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/denied|not ?allowed|permission/i.test(msg)) { fail("Microphone blocked. Allow it (lock icon in the address bar), then press Mic again."); return true; }
      return false;
    }
    engine = which;
    heard = false;
    d.onStatus({ on: true, engine, note: which === "whisper" ? "Listening (local Whisper). Talk, then pause." : "Listening... talk to Dr. Bonez!" });
    return true;
  };
  const fail = (note: string) => { wanted = false; detach(); d.onStatus({ on: false, engine: null, note }); };

  const start = async () => {
    if (!browserBroken && (await startWith("browser"))) return;
    browserBroken = true;
    if (await whisperUp()) { if (await startWith("whisper")) return; }
    fail("Voice input is not available in this browser. Use Chrome or Edge, start the local Whisper helper (npm run dev), or type instead.");
  };

  const offs = [
    d.rt.on("user_voice_partial", (m) => { if (engine === "browser") { heard = true; d.onPartial(m.text); } else d.onPartial("…"); }),
    d.rt.on("user_voice", () => { heard = true; d.onPartial(""); }),
    d.rt.on("error", (e) => {
      if (!wanted || !e.code.startsWith("stt_")) return;
      if (e.code === "stt_not-allowed" || e.code === "stt_audio-capture") { fail(e.message); return; }
      if (e.code === "stt_transcribe-failed") { d.onStatus({ on: true, engine, note: "Whisper missed that. Try again?" }); return; }
      // The browser's speech service is broken here (or keeps dying): move to Whisper if possible.
      if (engine === "browser" && SWITCH_TO_WHISPER.has(e.code)) {
        if (e.code === "stt_unknown" && heard) { void startWith("browser"); return; }     // it worked before: just restart it
        browserBroken = true;
        void (async () => { if (wanted && (await whisperUp()) && (await startWith("whisper"))) return; if (wanted) fail(e.message); })();
      }
    }),
  ];

  return {
    get on() { return wanted; },
    async setOn(on) {
      wanted = on;
      if (!on) { detach(); d.onStatus({ on: false, engine: null }); return; }
      d.onStatus({ on: true, engine: null, note: "Starting the microphone..." });
      await start();
    },
    dispose() { wanted = false; detach(); offs.forEach((o) => o()); },
  };
}
