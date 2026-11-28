// Web Speech API speech-to-text (Requirement 45): partial + final transcripts.
import { Listeners, type SttAdapter } from "./stt-adapter.js";

interface RecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const isWebSpeechSttSupported = (): boolean => !!ctor();

export class WebSpeechStt implements SttAdapter {
  readonly name = "webspeech";
  private rec: RecognitionLike | null = null;
  private partial = new Listeners<[string]>();
  private final = new Listeners<[string]>();
  private errors = new Listeners<[unknown]>();
  private listening = false;

  constructor(private lang = "en-US", private continuous = true) {}

  isAvailable(): boolean { return isWebSpeechSttSupported(); }

  async start(): Promise<void> {
    const C = ctor();
    if (!C) throw new Error("speech recognition is not supported in this browser; type instead");
    if (this.listening) return;
    const rec = new C();
    rec.lang = this.lang;
    rec.continuous = this.continuous;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const t = r[0].transcript.trim();
        if (r.isFinal) { if (t) this.final.emit(t); } else interim += t + " ";
      }
      if (interim.trim()) this.partial.emit(interim.trim());
    };
    rec.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") this.errors.emit(new Error(e.error)); };
    rec.onend = () => { if (this.listening && this.continuous) { try { rec.start(); } catch { this.listening = false; } } };
    this.rec = rec;
    this.listening = true;
    rec.start();
  }

  stop(): void {
    this.listening = false;
    this.rec?.stop();
    this.rec = null;
  }

  onPartial(cb: (t: string) => void) { return this.partial.add(cb); }
  onFinal(cb: (t: string) => void) { return this.final.add(cb); }
  onError(cb: (e: unknown) => void) { return this.errors.add(cb); }
}
