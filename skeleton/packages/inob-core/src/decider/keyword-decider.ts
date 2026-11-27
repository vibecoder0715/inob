// Keyword decider (Requirement 27): pure, no model, works offline. The default fallback Decider.
import type { Decider, Decision, Question } from "./types.js";
import { labelsOf } from "./types.js";

const STOP = new Set([
  "the", "a", "an", "is", "are", "was", "be", "to", "of", "and", "or", "in", "on", "at", "for",
  "with", "user", "this", "that", "it", "its", "as", "by", "from", "about",
]);

export const normWords = (s: string): string[] =>
  s.toLowerCase().replace(/[_]/g, " ").replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/'/g, "").split(/\s+/).filter(Boolean);

/** True when every word of `phrase` appears in `words` in order (not necessarily adjacent). */
function phraseIn(words: string[], phrase: string[]): boolean {
  let j = 0;
  for (const w of words) if (w === phrase[j] && ++j === phrase.length) return true;
  return phrase.length > 0 && j === phrase.length;
}

export class KeywordDecider implements Decider {
  isReady(): boolean { return true; }
  async ready(): Promise<void> {}
  async decide(text: string, questions: Record<string, Question>): Promise<Record<string, Decision>> {
    return decideKeywords(text, questions);
  }
}

/** Synchronous form, handy for tests and the fast lane. */
export function decideKeywords(text: string, questions: Record<string, Question>): Record<string, Decision> {
  const words = normWords(text);
  const out: Record<string, Decision> = {};
  for (const [name, q] of Object.entries(questions)) out[name] = decideOne(words, q);
  return out;
}

function decideOne(words: string[], q: Question): Decision {
  const labels = labelsOf(q);
  const corpus: Record<string, string[][]> = {};
  if ("choice" in q) {
    for (const l of q.choice) corpus[l] = [normWords(l), ...(q.examples?.[l] ?? []).map(normWords)];
  } else {
    const content = normWords(q.yesno).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => [w]);
    corpus["yes"] = [...content, ...(q.examples?.yes ?? []).map(normWords)];
    corpus["no"] = (q.examples?.no ?? []).map(normWords);
  }
  const score: Record<string, number> = {};
  for (const l of labels) {
    let n = 0;
    for (const phrase of corpus[l] ?? []) if (phrase.length && phraseIn(words, phrase)) n += phrase.length;
    score[l] = n;
  }
  const best = Math.max(...labels.map((l) => score[l]!));
  let label: string;
  let confidence: number;
  if (best === 0) {
    label = "choice" in q ? q.choice[q.choice.length - 1]! : "no";   // 27.4
    confidence = 0;
  } else {
    const ties = labels.filter((l) => score[l] === best);
    label = ties[0]!;
    confidence = ties.length === 1 ? 0.8 : 0.6;                        // 27.2 / 27.3
  }
  const probs = Object.fromEntries(labels.map((l) => [l, l === label ? confidence : 0]));
  return { label, confidence, probs };
}
