// speech_start / speech_end bookkeeping (Requirements 38.8–38.10): exactly one end per start.
import type { SpeechMsg } from "./event-bus.js";

type Kind = SpeechMsg["kind"];
type Reason = NonNullable<SpeechMsg["reason"]>;
interface U { objectId: string; kind: Kind; phase: "new" | "started" }

export class UtteranceTracker {
  private seq = 0;
  private all = new Map<string, U>();
  constructor(private publish: (m: SpeechMsg) => void, private now: () => number) {}

  create(objectId: string, kind: Kind): string {
    const id = `${objectId}:${++this.seq}`;
    this.all.set(id, { objectId, kind, phase: "new" });
    return id;
  }
  started(id: string): void {
    const u = this.all.get(id);
    if (!u || u.phase !== "new") return;
    u.phase = "started";
    this.publish({ type: "speech_start", object_id: u.objectId, utterance_id: id, kind: u.kind, ts: this.now() });
  }
  ended(id: string, reason: Reason): void {
    const u = this.all.get(id);
    if (!u) return;
    if (u.phase === "started") this.publish({ type: "speech_end", object_id: u.objectId, utterance_id: id, kind: u.kind, reason, ts: this.now() });
    this.all.delete(id);
  }
  endAllFor(objectId: string, reason: Reason): void {
    for (const [id, u] of [...this.all]) if (u.objectId === objectId) this.ended(id, reason);
  }
  isOpen(id: string): boolean { return this.all.has(id); }
  openCount(): number { let n = 0; for (const u of this.all.values()) if (u.phase === "started") n++; return n; }
}
