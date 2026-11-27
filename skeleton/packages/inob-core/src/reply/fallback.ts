// "An object never goes silent" (Requirement 30.3). Pure fallback line resolver.
import type { ObjectConfig, ReplyConfig } from "../schema/object-schema.js";
import type { Decision } from "../decider/types.js";
import { pickIndex, type Rng } from "../random/rng.js";
import { isDefaultReply } from "./selector.js";

export type FallbackSource = "ask_ai" | "tier1" | "default" | "bark" | "builtin";

export interface FallbackResult {
  text: string;
  source: FallbackSource;
  index: number;            // index of the chosen line within its list (for repeat avoidance)
  reply?: ReplyConfig;      // the reply used, when source is tier1/default
}

export const BUILTIN_FALLBACK_LINE = "Hmm.";

export function resolveFallback(input: {
  cfg: ObjectConfig;
  decisions: Record<string, Decision>;
  askAi?: { prompt: string; fallback?: string[] } | undefined;
  rng: Rng;
  prevIndex?: number;
}): FallbackResult {
  const { cfg, decisions, askAi, rng } = input;
  const prev = input.prevIndex ?? -1;
  const pick = (lines: string[]) => {
    const clean = lines.filter((l) => l.trim().length > 0);
    if (!clean.length) return null;
    const i = pickIndex(rng, clean.length, prev);
    return { text: clean[i]!, index: i };
  };

  // 1. ask_ai.fallback
  if (askAi?.fallback?.length) {
    const p = pick(askAi.fallback);
    if (p) return { ...p, source: "ask_ai" };
  }
  // 2. best tier-1 match ignoring min_confidence: most `when` keys equal to their decision labels
  const replies = cfg.replies ?? [];
  let best: ReplyConfig | undefined;
  let bestScore = 0;
  for (const r of replies) {
    if (isDefaultReply(r)) continue;
    const when = r.when as Record<string, string>;
    const keys = Object.keys(when);
    if (!keys.length) continue;
    const score = keys.filter((k) => decisions[k]?.label === when[k]).length;
    if (score === keys.length && score > bestScore) { best = r; bestScore = score; }
  }
  if (best) {
    const p = pick(best.say);
    if (p) return { ...p, source: "tier1", reply: best };
  }
  // 3. default reply
  const def = replies.find(isDefaultReply);
  if (def) {
    const p = pick(def.say);
    if (p) return { ...p, source: "default", reply: def };
  }
  // 4. barks.idle
  const idle = cfg.barks?.["idle"];
  if (idle?.length) {
    const p = pick(idle);
    if (p) return { ...p, source: "bark" };
  }
  // 5. built-in line
  return { text: BUILTIN_FALLBACK_LINE, source: "builtin", index: 0 };
}
