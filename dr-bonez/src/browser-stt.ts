// The browser's own speech recognition (Chrome / Edge), built to keep listening for as long as the
// Mic is on and to show words as they are heard:
//  - interim words are emitted on every result, so the text bar fills word by word
//  - unfinalized interim words are flushed if Chrome closes a segment early so speech is never lost
//  - Chrome ends a "continuous" session by itself every few seconds of silence: restart quietly,
//    with a small backoff, and never give up for good
//  - while Dr. Bonez speaks (muted), recognition pauses cleanly so TTS audio never conflicts with
//    or feeds back into the microphone; on unmute a fresh session starts cleanly
import { Listeners, type SttAdapter, type SttError } from "@inob/tools/stt";

interface RecResult { isFinal: boolean; 0: { transcript: string } }
interface Rec {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives?: number;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecCtor = new () => Rec;
const ctor = (): RecCtor | undefined => {
  const g = globalThis as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
};
export const hasBrowserStt = (): boolean => !!ctor();

const FATAL: Record<string, [SttError["code"], string]> = {
  "not-allowed": ["not-allowed", "Microphone permission was denied. Allow the microphone for this page (lock icon in the address bar), then press Mic again."],
  "service-not-allowed": ["service-not-allowed", "This browser blocks its speech service here. Use Chrome or Edge, or type instead."],
  "audio-capture": ["audio-capture", "No microphone was found, or another app is using it."],
  network: ["network", "The browser's speech service could not be reached (Chrome needs internet for it)."],
  "language-not-supported": ["language-not-supported", "This language is not supported by the browser's speech recognition."],
};

/** A session that ends sooner than this after starting counts as a failed start. */
export const FAST_END_MS = 1500;
/** Failed starts in a row before the student is told something is wrong (it keeps trying anyway). */
export const WARN_AFTER = 8;
export const RESTART_MIN_MS = 120;
export const RESTART_MAX_MS = 2000;

/** Delay before restarting after `fastEnds` failed starts in a row. Pure. */
export const restartDelay = (fastEnds: number): number => Math.min(RESTART_MAX_MS, RESTART_MIN_MS * 2 ** Math.min(Math.max(0, fastEnds), 5));

export class BrowserStt implements SttAdapter {
  readonly name = "webspeech";
  private rec: Rec | null = null;
  private partial = new Listeners<[string]>();
  private final = new Listeners<[string]>();
  private errors = new Listeners<[SttError]>();
  private listening = false;
  private muted = false;
  private startedAt = 0;
  private fastEnds = 0;
  private warned = false;
  private planned = false;                         // the next end is one we asked for (recycle)
  private lastInterim = "";
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private lang = "en-US") {}

  isAvailable(): boolean { return hasBrowserStt(); }
  get isListening(): boolean { return this.listening; }
  get isMuted(): boolean { return this.muted; }

  async start(): Promise<void> {
    if (!ctor()) {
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
    if (!this.muted) this.begin();
  }

  private begin(): void {
    const C = ctor();
    if (!C || !this.listening || this.muted) return;
    const rec = new C();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    try { rec.maxAlternatives = 1; } catch { /* read-only in some engines */ }
    this.rec = rec;
    this.startedAt = Date.now();
    this.planned = false;
    this.lastInterim = "";
    rec.onstart = () => { if (this.rec === rec) this.startedAt = Date.now(); };
    rec.onresult = (e) => {
      if (this.rec !== rec || this.muted) return;      // he is talking: that is not the student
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
      if (e.error === "no-speech" || e.error === "aborted") return;     // normal: silence, or our own recycle
      const f = FATAL[e.error];
      const err: SttError = f ? { code: f[0], message: f[1], fatal: true } : { code: "unknown", message: `speech recognition error: ${e.error}`, fatal: false };
      if (err.fatal) { this.listening = false; this.clearTimer(); this.lastInterim = ""; }       // do not loop on a denied mic
      this.errors.emit(err);
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      const pending = this.lastInterim.trim();
      this.lastInterim = "";
      if (pending && this.listening && !this.muted && !this.planned) {
        this.final.emit(pending);
      }
      if (!this.listening || this.muted) return;
      const lived = Date.now() - this.startedAt;
      if (this.planned) this.fastEnds = 0;
      else this.fastEnds = lived < FAST_END_MS ? this.fastEnds + 1 : 0;
      if (this.fastEnds >= WARN_AFTER && !this.warned) {
        this.warned = true;
        this.errors.emit({ code: "unknown", message: "Speech recognition keeps restarting. Is another app or tab using the microphone?", fatal: false });
      }
      this.schedule(this.planned ? RESTART_MIN_MS : restartDelay(this.fastEnds));
    };
    try { rec.start(); } catch { this.rec = null; this.schedule(restartDelay(++this.fastEnds)); }
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => { this.timer = null; this.begin(); }, ms);
  }
  private clearTimer(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  /** Pause recognition while muted so TTS never conflicts with the mic; start fresh on unmute. */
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
    if (rec) { rec.onresult = rec.onerror = rec.onend = rec.onstart = null; try { rec.abort(); } catch { /* not running */ } }
  }

  onPartial(cb: (t: string) => void) { return this.partial.add(cb); }
  onFinal(cb: (t: string) => void) { return this.final.add(cb); }
  onError(cb: (e: SttError) => void) { return this.errors.add(cb); }
}
