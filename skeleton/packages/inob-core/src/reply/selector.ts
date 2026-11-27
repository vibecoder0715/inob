import type { ObjectConfig, ReplyConfig } from "../schema/object-schema.js";
import type { Decision } from "../decider/types.js";
import { effectiveAi } from "../schema/defaults.js";

export type ReplyChoice =
  | { tier: "tier1"; reply: ReplyConfig }
  | { tier: "tier3" }
  | { tier: "none" };

const isDefault = (r: ReplyConfig): boolean => "default" in r.when && (r.when as { default?: unknown }).default === true;

/** Tier selection for a text/voice Event (Requirement 29). Pure. */
export function selectReply(cfg: ObjectConfig, decisions: Record<string, Decision>): ReplyChoice {
  const ai = effectiveAi(cfg);
  const replies = cfg.replies ?? [];

  const matches = (r: ReplyConfig): boolean => {
    if (isDefault(r)) return false;
    const when = r.when as Record<string, string>;
    const keys = Object.keys(when);
    if (keys.length === 0) return false;
    for (const q of keys) {
      const d = decisions[q];
      if (!d || d.label !== when[q] || d.confidence < ai.min_confidence) return false; // 29.2
    }
    return true;
  };

  if (ai.mode === "always") return { tier: "tier3" };                                 // 29.5
  const m = replies.find(matches);
  if (ai.mode === "off") {
    const r = m ?? replies.find(isDefault);
    return r ? { tier: "tier1", reply: r } : { tier: "none" };                         // 29.3
  }
  return m ? { tier: "tier1", reply: m } : { tier: "tier3" };                          // 29.4
}

export { isDefault as isDefaultReply };
