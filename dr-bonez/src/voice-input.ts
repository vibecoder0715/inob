// The Mic button: browser speech recognition first (live words in the text bar), then local
// Whisper if running, then server-side Gemini audio transcription (/api/stt) when the browser
// speech service is unavailable (Brave, Firefox, IDE previews, blocked networks).
import { VadSegmentStt, bytesToBase64, encodeWav, httpWhisperTranscriber, type SttAdapter } from "@inob/tools/stt";
import { requestStt } from "@inob/proxy/client";
import type { Runtime } from "@inob/runtime";
import { BrowserStt, hasBrowserStt } from "./browser-stt.ts";
import { createEnergyVad } from "./energy-vad.ts";

export type MicEngine = "browser" | "whisper" | "server";
export interface MicStatus { on: boolean; engine: MicEngine | null; note?: string }

export interface VoiceInputDeps {
  rt: Pick<Runtime, "attachMic" | "on">;
  target: string;
  whisperUrl?: string;
  apiUrl?: string;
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

/** Browser errors that mean "this browser cannot do speech here": switch to Whisper / server STT. */
export const SWITCH_TO_WHISPER = new Set(["stt_network", "stt_service-not-allowed", "stt_not-supported", "stt_language-not-supported"]);

export function createVoiceInput(d: VoiceInputDeps): VoiceInput {
  const base = d.whisperUrl ?? "/whisper";
  const apiBase = (d.apiUrl ?? "/api").replace(/\/+$/, "");
  const f = d.fetch ?? ((u: RequestInfo | URL, i?: RequestInit) => fetch(u, i));
  let wanted = false;
  let gen = 0;
  let engine: MicEngine | null = null;
  let stop: (() => void) | null = null;
  /** The browser engine failed for good this time: use fallback until the student presses Mic again. */
  let browserBroken = false;

  const whisperUp = async (): Promise<boolean> => {
    try {
      const r = await f(`${base}/health`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) return false;
      const ct = r.headers?.get?.("content-type") ?? "";
      if (ct && !ct.includes("json")) return false;
      if (typeof r.json === "function") {
        const j = (await r.json().catch(() => null)) as { ok?: unknown } | null;
        return j?.ok === true;
      }
      return true;
    } catch { return false; }
  };

  const serverSttUp = async (): Promise<boolean> => {
    try {
      const r = await f(`${apiBase}/health`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok || typeof r.json !== "function") return false;
      const j = (await r.json().catch(() => null)) as { stt?: unknown } | null;
      return j?.stt === true;
    } catch { return false; }
  };

  const detach = () => { stop?.(); stop = null; engine = null; d.onPartial(""); };

  const startWith = async (which: MicEngine, seq: number): Promise<boolean> => {
    detach();
    let stt: SttAdapter;
    if (which === "browser") {
      stt = new BrowserStt("en-US");
    } else if (which === "whisper") {
      stt = new VadSegmentStt(createEnergyVad(), httpWhisperTranscriber({ url: `${base}/v1/audio/transcriptions`, language: "en" }));
    } else {
      stt = new VadSegmentStt(createEnergyVad(), async (audio) => {
        const res = await requestStt(apiBase, {
          audioBase64: bytesToBase64(encodeWav(audio)),
          mimeType: "audio/wav",
          language: "en",
        });
        return res.text;
      });
    }
    try {
      const s = await d.rt.attachMic(stt, { target: d.target, muteWhileSpeaking: true });
      if (seq !== gen || !wanted) { s(); return true; }
      stop = s;
    } catch (e) {
      if (seq !== gen) return true;
      const msg = String((e as Error)?.message ?? e);
      if (/denied|not ?allowed|permission/i.test(msg)) { fail("Microphone blocked. Allow it (lock icon in the address bar), then press Mic again."); return true; }
      return false;
    }
    engine = which;
    const note = which === "whisper"
      ? "Browser speech is not available here, so I am using local Whisper. Talk, then pause: words appear after each phrase."
      : which === "server"
        ? "Using cloud speech transcription. Talk, then pause: words appear after each phrase."
        : "Listening... talk to Dr. Bonez!";
    d.onStatus({ on: true, engine, note });
    return true;
  };
  const fail = (note: string) => { wanted = false; detach(); d.onStatus({ on: false, engine: null, note }); };

  const startFallback = async (seq: number, browserMsg?: string): Promise<void> => {
    if (seq !== gen || !wanted) return;
    if (await whisperUp()) {
      if (seq !== gen || !wanted) return;
      if (await startWith("whisper", seq)) return;
    }
    if (seq !== gen || !wanted) return;
    if (await serverSttUp()) {
      if (seq !== gen || !wanted) return;
      if (await startWith("server", seq)) return;
    }
    if (seq !== gen || !wanted) return;
    fail(browserMsg || "Voice input is not available in this browser. Use Chrome or Edge, start the local Whisper helper (npm run dev), or type instead.");
  };

  const start = async (seq: number) => {
    if (!browserBroken && (await startWith("browser", seq))) return;
    browserBroken = true;
    await startFallback(seq);
  };

  const offs = [
    d.rt.on("user_voice_partial", (m) => { if (wanted) d.onPartial(engine === "browser" ? m.text : "…"); }),
    d.rt.on("user_voice", () => d.onPartial("")),
    d.rt.on("error", (e) => {
      if (!wanted || !e.code.startsWith("stt_")) return;
      if (e.code === "stt_not-allowed" || e.code === "stt_audio-capture") { fail(e.message); return; }
      if (e.code === "stt_transcribe-failed") {
        d.onStatus({ on: true, engine, note: engine === "server" ? "Voice transcription missed that. Try speaking again?" : "Whisper missed that. Try again?" });
        return;
      }
      if (e.code === "stt_unknown") { d.onStatus({ on: true, engine, note: e.message }); return; }
      if (engine === "browser" && SWITCH_TO_WHISPER.has(e.code)) {
        browserBroken = true;
        const seq = gen;
        void startFallback(seq, e.message);
      }
    }),
  ];

  return {
    get on() { return wanted; },
    async setOn(on) {
      const seq = ++gen;
      wanted = on;
      if (!on) { detach(); d.onStatus({ on: false, engine: null }); return; }
      browserBroken = !hasBrowserStt();                // every press tries the browser engine again
      d.onStatus({ on: true, engine: null, note: "Starting the microphone..." });
      await start(seq);
    },
    dispose() { ++gen; wanted = false; detach(); offs.forEach((o) => o()); },
  };
}
