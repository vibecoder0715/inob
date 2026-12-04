// Web Speech API speech-to-text: partial + final transcripts, clear errors, safe mute-pause-resume
// so a character's own TTS never conflicts with or feeds back into the microphone, and resilient
// automatic restart across Chrome's silent-end cycles.
import { Listeners, sttError, type SttAdapter, type SttError } from "./stt-adapter.js";

interface RecResult { isFinal: boolean; 0: { transcript: string } }
interface RecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives?: number;
  start(): void; stop(): void; abort(): void;
  onstart?: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const isWebSpeechSttSupported = (): boolean => !!ctor();

const FAST_END_MS = 1500;
const WARN_AFTER = 8;
const RESTART_MIN_MS = 120;
const RESTART_MAX_MS = 2000;
const restartDelay = (fastEnds: number): number =>
  Math.min(RESTART_MAX_MS, RESTART_MIN_MS * 2 ** Math.min(Math.max(0, fastEnds), 5));

export class WebSpeechStt implements SttAdapter {
  readonly name = "webspeech";
  private rec: RecognitionLike | null = null;
  private partial = new Listeners<[string]>();
  private final = new Listeners<[string]>();
  private errors = new Listeners<[SttError]>();
  private listening = false;
  private muted = false;
  private startedAt = 0;
  private fastEnds = 0;
  private warned = false;
  private planned = false;
  private lastInterim = "";
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private lang = "en-US", private continuous = true) {}

  isAvailable(): boolean { return isWebSpeechSttSupported(); }
  get isListening(): boolean { return this.listening; }
  get isMuted(): boolean { return this.muted; }

  async start(): Promise<void> {
    const C = ctor();
    if (!C) {
      const e: SttError = { code: "not-supported", message: "Speech recognition is not available in this browser (try Chrome or Edge). Type instead.", fatal: true };
      this.errors.emit(e);
      throw new Error(e.message);
    }
    if (typeof globalThis.isSecureContext === "boolean" && !globalThis.isSecureContext) {
      const e: SttError = { code: "service-not-allowed", message: "Microphone requires HTTPS or http://localhost.", fatal: true };
      this.errors.emit(e);
      throw new Error(e.message);
    }
    if (this.listening) return;
    this.listening = true;
    this.fastEnds = 0;
    this.warned = false;
    this.lastInterim = "";
    if (!this.muted) this.begin(true);
  }

  private begin(initial = false): void {
    const C = ctor();
    if (!C || !this.listening || this.muted) return;
    const rec = new C();
    rec.lang = this.lang;
    rec.continuous = this.continuous;
    rec.interimResults = true;
    try { rec.maxAlternatives = 1; } catch { /* read-only in some engines */ }
    this.rec = rec;
    this.startedAt = Date.now();
    this.planned = false;
    this.lastInterim = "";

    rec.onstart = () => { if (this.rec === rec) this.startedAt = Date.now(); };
    rec.onresult = (e) => {
      if (this.rec !== rec || this.muted) return;
      this.fastEnds = 0;
      let interim = "";
      let gotFinal = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const t = String(r[0]?.transcript ?? "").trim();
        if (!t) continue;
        if (r.isFinal) {
          gotFinal = true;
          this.lastInterim = "";
          this.final.emit(t);
        } else {
          interim += (interim ? " " : "") + t;
        }
      }
      if (interim) {
        this.lastInterim = interim;
        this.partial.emit(interim);
      } else if (gotFinal) {
        this.lastInterim = "";
      }
    };
    rec.onerror = (e) => {
      if (this.rec !== rec) return;
      if (e.error === "no-speech" || e.error === "aborted") return;
      const err = sttError(e.error);
      if (err.fatal) {
        this.listening = false;
        this.clearTimer();
        this.lastInterim = "";
      }
      this.errors.emit(err);
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      // Flush unfinalized interim speech if Chrome closed the segment naturally before marking it final.
      const pending = this.lastInterim.trim();
      this.lastInterim = "";
      if (pending && this.listening && !this.muted && !this.planned) {
        this.final.emit(pending);
      }
      if (!this.listening || !this.continuous || this.muted) return;
      const lived = Date.now() - this.startedAt;
      if (this.planned) this.fastEnds = 0;
      else this.fastEnds = lived < FAST_END_MS ? this.fastEnds + 1 : 0;
      if (this.fastEnds >= WARN_AFTER && !this.warned) {
        this.warned = true;
        this.errors.emit({ code: "unknown", message: "Speech recognition keeps restarting. Is another app or tab using the microphone?", fatal: false });
      }
      this.schedule(this.planned ? RESTART_MIN_MS : restartDelay(this.fastEnds));
    };

    try {
      rec.start();
    } catch (e) {
      this.rec = null;
      if (initial) {
        this.listening = false;
        const err: SttError = { code: "unknown", message: `could not start speech recognition: ${String((e as Error)?.message ?? e)}`, fatal: true };
        this.errors.emit(err);
        throw new Error(err.message);
      }
      this.schedule(restartDelay(++this.fastEnds));
    }
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => { this.timer = null; this.begin(false); }, ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Pause recognition while muted so TTS audio never collides with or feeds back into the mic; resume cleanly on unmute. */
  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    this.lastInterim = "";
    this.clearTimer();
    if (!this.listening) return;
    if (muted) {
      const rec = this.rec;
      this.rec = null;
      if (rec) {
        this.planned = true;
        rec.onresult = rec.onerror = rec.onend = rec.onstart = null;
        try { rec.abort(); } catch { /* not running */ }
      }
    } else {
      this.planned = true;
      this.schedule(RESTART_MIN_MS);
    }
  }

  stop(): void {
    this.listening = false;
    this.lastInterim = "";
    this.clearTimer();
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onresult = rec.onerror = rec.onend = rec.onstart = null;
      try { rec.abort(); } catch { /* not running */ }
    }
  }

  onPartial(cb: (t: string) => void) { return this.partial.add(cb); }
  onFinal(cb: (t: string) => void) { return this.final.add(cb); }
  onError(cb: (e: SttError) => void) { return this.errors.add(cb); }
}
