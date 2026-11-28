// Input wiring: every input becomes an event. Microphone -> `voice`, gestures -> `slash`/`gesture`.
import type { SttAdapter, VadAdapter } from "@inob/adapters/stt";
import type { Gesture } from "@inob/adapters/vision";
import type { Runtime } from "./runtime.js";

export interface MicOptions {
  /** Object id that hears the user, or a function picked per utterance (e.g. the selected object). */
  target: string | (() => string | undefined);
  vad?: VadAdapter;
  onPartial?(text: string): void;
  onError?(e: unknown): void;
}

/** Start listening (only on an explicit call, e.g. a mic button). Returns a stop function. */
export async function connectMic(rt: Runtime, stt: SttAdapter, o: MicOptions): Promise<() => void> {
  const pick = () => (typeof o.target === "function" ? o.target() : o.target);
  const offs = [
    stt.onFinal((text) => { const t = pick(); if (t) rt.publish({ name: "voice", target: t, source: "voice", payload: { text } }); }),
    stt.onPartial((p) => o.onPartial?.(p)),
    stt.onError((e) => o.onError?.(e)),
  ];
  if (o.vad) {
    offs.push(o.vad.onSpeechStart(() => {                       // barge-in: the user talks over an object (37.5)
      const t = pick();
      if (t) rt.publish({ name: "user_speaking", target: t, source: "voice", payload: {} });
    }));
    await o.vad.start();
  }
  await stt.start();
  return () => { stt.stop(); o.vad?.stop(); offs.forEach((f) => f()); };
}

export interface GestureRouting {
  /** Which object a gesture hits (e.g. by screen bounds). Return undefined to send to all ("*"). */
  hitTest?(g: Gesture): string | undefined;
  /** Event name for a swipe (default "slash"). */
  swipeEvent?: string;
}

/** Turn a gesture into rules events: a `gesture` event plus `slash` for swipes. */
export function gestureToEvents(rt: Runtime, g: Gesture, r: GestureRouting = {}): void {
  const target = r.hitTest?.(g) ?? "*";
  const payload = { x: g.x, y: g.y, dx: g.dx, dy: g.dy, speed: g.speed, input: g.input, damage: Math.round(5 + Math.min(20, g.speed * 4)) };
  rt.publish({ name: "gesture", target, source: g.input === "camera" ? "camera" : "pointer", payload: { ...payload, kind: g.name } });
  if (g.name === "swipe") rt.publish({ name: r.swipeEvent ?? "slash", target, source: g.input === "camera" ? "camera" : "pointer", payload });
}
