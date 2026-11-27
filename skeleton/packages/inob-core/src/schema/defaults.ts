import type { AiConfig, ObjectConfig } from "./object-schema.js";

/** The full `ai` block with defaults. Absent `ai`: mode `off` without a brain, `fallback` with one. */
export function effectiveAi(cfg: ObjectConfig): AiConfig {
  const base: AiConfig = {
    mode: cfg.brain?.length ? "fallback" : "off",
    timeout_ms: 2500,
    min_confidence: 0.7,
    actions: [],
    expressions: [],
    parts: [],
    events: [],
    max_tokens: 150,
    history: 6,
  };
  return cfg.ai ? { ...base, ...cfg.ai } : base;
}

/** Object id: explicit `id`, else the folder name (Requirement 5.2). */
export function objectId(cfg: ObjectConfig, folderName: string): string {
  return cfg.id ?? folderName.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+/, "").slice(0, 64);
}
