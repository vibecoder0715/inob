// Local embedding decider (Requirement 26). The embedding model is injected, so the scoring logic
// is pure and testable; recipes/local-decider.md shows the Transformers.js embedder.
import { labelsOf, sanitizeDecision, decideKeywords, type Decider, type Decision, type Question } from "@inob/core";

/** Embed texts into vectors (any dimension, ideally normalized). */
export type Embedder = (texts: string[]) => Promise<number[][]>;

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Softmax over similarities with a temperature; returns probs per label. */
export function softmax(scores: number[], temperature = 0.05): number[] {
  const m = Math.max(...scores);
  const e = scores.map((s) => Math.exp((s - m) / temperature));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / z);
}

/** Texts that describe each label: the label itself plus its examples (yes/no use the question). */
export function prototypes(q: Question): Record<string, string[]> {
  if ("choice" in q) return Object.fromEntries(q.choice.map((l) => [l, [l.replace(/_/g, " "), ...(q.examples?.[l] ?? [])]]));
  return { yes: [q.yesno, ...(q.examples?.yes ?? [])], no: [`not: ${q.yesno}`, ...(q.examples?.no ?? [])] };
}

export class EmbeddingDecider implements Decider {
  private ok = false;
  private cache = new Map<string, number[]>();
  constructor(private embed: Embedder, private warmup: () => Promise<void> = async () => {}) {}

  isReady(): boolean { return this.ok; }
  async ready(): Promise<void> { await this.warmup(); this.ok = true; }

  async decide(text: string, questions: Record<string, Question>): Promise<Record<string, Decision>> {
    if (!this.ok) return decideKeywords(text, questions);     // not loaded yet: keyword fallback (26.4)
    const need = new Set<string>([text]);
    for (const q of Object.values(questions)) for (const list of Object.values(prototypes(q))) for (const t of list) if (!this.cache.has(t)) need.add(t);
    const list = [...need];
    const vecs = await this.embed(list);
    list.forEach((t, i) => { if (t !== text) this.cache.set(t, vecs[i] ?? []); });
    const tv = vecs[0] ?? [];
    const out: Record<string, Decision> = {};
    for (const [name, q] of Object.entries(questions)) {
      const labels = labelsOf(q);
      const protos = prototypes(q);
      const sims = labels.map((l) => Math.max(...(protos[l] ?? [l]).map((p) => cosine(tv, this.cache.get(p) ?? []))));
      const probs = softmax(sims);
      let best = 0;
      probs.forEach((p, i) => { if (p > probs[best]!) best = i; });
      out[name] = sanitizeDecision(q, {
        label: labels[best]!, confidence: probs[best]!,
        probs: Object.fromEntries(labels.map((l, i) => [l, probs[i]!])),
      });
    }
    return out;
  }
}
