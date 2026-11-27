export interface Decision {
  label: string;
  confidence: number;                     // [0,1]
  probs: Record<string, number>;
}

export type Question =
  | { choice: string[]; examples?: Record<string, string[]> | undefined }
  | { yesno: string; examples?: { yes?: string[] | undefined; no?: string[] | undefined } | undefined };

/** Structural subset of the DOM AbortSignal (core compiles without DOM types). */
export interface AbortSignalLike { readonly aborted: boolean }

/** Pluggable Decider (Requirement 25). Local embeddings, Jev, and the keyword decider implement it. */
export interface Decider {
  ready(): Promise<void>;
  isReady(): boolean;
  decide(text: string, questions: Record<string, Question>, signal?: AbortSignalLike): Promise<Record<string, Decision>>;
}

export function labelsOf(q: Question): string[] {
  return "choice" in q ? q.choice : ["yes", "no"];
}

/** Requirement 25.3: clamp an invalid decision to the first label at confidence 0. */
export function sanitizeDecision(q: Question, d: Decision | undefined): Decision {
  const labels = labelsOf(q);
  if (d && labels.includes(d.label) && Number.isFinite(d.confidence)) {
    return { ...d, confidence: Math.min(1, Math.max(0, d.confidence)) };
  }
  return { label: labels[0]!, confidence: 0, probs: Object.fromEntries(labels.map((l) => [l, 0])) };
}

/** Decision map -> plain label map, the shape guards read as decide.<question>. */
export function decisionLabels(d: Record<string, Decision>): Record<string, string> {
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.label]));
}
