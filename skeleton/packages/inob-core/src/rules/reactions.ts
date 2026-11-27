// Reaction collection and the merge rule (Assumption 7, Requirement 36.2).

/** Resolved Emit_Entry (Requirement 24.6): payload holds only declared, resolved fields. */
export interface EmitOut { name: string; payload: Record<string, unknown> }

/** `schedule` Reaction (Requirement 98.1). Never merged: every one goes to the Scheduler. */
export interface ScheduleReaction { entry_ref: string; after_ms: number; replace: boolean }

export interface Reaction {
  action?: string;
  face?: string;
  part?: string;
  hold?: boolean;
  sounds: string[];      // ALL sounds accumulate
  bark?: string;         // bark NAME (the runtime picks the line)
  askAi?: { prompt: string; fallback?: string[] };
  emit: EmitOut[];       // events to publish as others.<name>
  schedules: ScheduleReaction[];
  claim: boolean;        // Claim Reaction (29.10, 98.11)
}

export interface ReactionPatch {
  action?: string | undefined;
  face?: string | undefined;
  part?: string | undefined;
  hold?: boolean | undefined;
  sounds?: string[];
  bark?: string | undefined;
  askAi?: { prompt: string; fallback?: string[] } | undefined;
  emit?: EmitOut[];
  schedules?: ScheduleReaction[];
  claim?: boolean;
}

export function emptyReaction(): Reaction {
  return { sounds: [], emit: [], schedules: [], claim: false };
}

/** Merge rule: last action (with its hold), ALL sounds, last bark/ask_ai/face/part, all emits and schedules, claim = any. */
export function mergeInto(acc: Reaction, next: ReactionPatch): void {
  if (next.action !== undefined) {
    acc.action = next.action;
    if (next.hold !== undefined) acc.hold = next.hold; else delete acc.hold;
  }
  if (next.face !== undefined) acc.face = next.face;
  if (next.part !== undefined) acc.part = next.part;
  if (next.sounds) acc.sounds.push(...next.sounds);
  if (next.bark !== undefined) acc.bark = next.bark;
  if (next.askAi !== undefined) acc.askAi = next.askAi;
  if (next.emit) acc.emit.push(...next.emit);
  if (next.schedules) acc.schedules.push(...next.schedules);
  if (next.claim) acc.claim = true;
}

export function isEmptyReaction(r: Reaction): boolean {
  return reactionItems(r).length === 0;
}

/** Reaction kinds published on the `reaction` Bus_Channel (Requirement 35.8). */
export type ReactionKind = "action" | "face" | "part" | "sound" | "bark" | "ask_ai" | "emit" | "schedule" | "claim";

export function reactionItems(r: Reaction): { kind: ReactionKind; value: unknown }[] {
  const out: { kind: ReactionKind; value: unknown }[] = [];
  if (r.action) out.push({ kind: "action", value: r.action });
  if (r.face) out.push({ kind: "face", value: r.face });
  if (r.part) out.push({ kind: "part", value: r.part });
  for (const s of r.sounds) out.push({ kind: "sound", value: s });
  if (r.bark) out.push({ kind: "bark", value: r.bark });
  if (r.askAi) out.push({ kind: "ask_ai", value: r.askAi.prompt });
  for (const e of r.emit) out.push({ kind: "emit", value: e });
  for (const s of r.schedules) out.push({ kind: "schedule", value: s });
  if (r.claim) out.push({ kind: "claim", value: true });
  return out;
}
