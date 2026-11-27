import type { ObjectConfig } from "../schema/object-schema.js";
import { BUILTIN_NO_FANOUT } from "../schema/reserved.js";

/** Exact match, or prefix match for a pattern ending in ".*" ("timer.*" matches "timer.tick"). */
export function matchesPattern(pattern: string, name: string): boolean {
  if (pattern.endsWith(".*")) return name.startsWith(pattern.slice(0, -1));
  return pattern === name;
}

/** True when `others.<name>` must NOT be published for a handled Event (24.3, 24.8, 24.9). */
export function fanoutSkips(cfg: ObjectConfig, name: string): boolean {
  if (name.startsWith("others.")) return true;
  if (BUILTIN_NO_FANOUT.has(name)) return true;
  return (cfg.fanout?.skip ?? []).some((p) => matchesPattern(p, name));
}
