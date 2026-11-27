// Prompt builder (Requirement 31): a strict, closed menu taken from the Manifest.
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Manifest } from "../manifest/manifest-types.js";
import type { Issue } from "../util/result.js";

export interface Msg { role: "system" | "user" | "assistant"; content: string }
export interface Menu { actions: string[]; expressions: string[]; parts: string[]; events: string[] }
export interface PromptResult { messages: Msg[]; warnings: Issue[] }

export const SYSTEM_MAX_CHARS = 6000;

/** The menu is ai.* intersected with what the Manifest really has (alias keys count as actions). */
export function buildMenu(cfg: ObjectConfig, manifest: Manifest): Menu {
  const manifestActions = new Set(manifest.actions.map((a) => a.name));
  const alias = cfg.alias ?? {};
  const inActions = (n: string) =>
    manifestActions.has(n) || (Object.prototype.hasOwnProperty.call(alias, n) && manifestActions.has(alias[n]!));
  const uniq = (a: string[]) => [...new Set(a)];
  return {
    actions: uniq((cfg.ai?.actions ?? []).filter(inActions)),
    expressions: uniq((cfg.ai?.expressions ?? []).filter((e) => manifest.expressions.includes(e))),
    parts: uniq((cfg.ai?.parts ?? []).filter((p) => manifest.parts.some((mp) => mp.name === p))),
    events: uniq(cfg.ai?.events ?? []),
  };
}

export interface PromptInput {
  name?: string;
  persona: string;
  menu: Menu;
  stateSummary: string;
  history: { user: string; assistant: string }[];
  askAi?: string | undefined;
  /** Optional one-line scene description, e.g. other objects present (multi-object awareness). */
  scene?: string | undefined;
  userText: string;
}

/**
 * Build system + history + user messages. Receives no brain entry and no key names,
 * so no secret can reach the prompt (Requirement 31.7). Deterministic (31.8).
 */
export function buildPrompt(input: PromptInput): PromptResult {
  const { menu } = input;
  const warnings: Issue[] = [];
  const list = (a: string[]) => (a.length ? a.join(", ") : "(none)");
  const menuText =
    "Begin your reply with tags, then plain sentences.\n" +
    "Valid tags (use ONLY these names, at most one of each):\n" +
    `  [action:<name>] one of: ${list(menu.actions)}\n` +
    `  [face:<name>] one of: ${list(menu.expressions)}\n` +
    `  [part:<name>] one of: ${list(menu.parts)}\n` +
    `  [event:<name>] one of: ${list(menu.events)}\n` +
    "Reply in at most 3 sentences unless the persona says otherwise. No markdown. No emoji. Stay in character.";

  let history = input.history.slice();
  let persona = input.persona;
  const build = () =>
    [
      input.name ? `You are ${input.name}.` : "",
      persona,
      menuText,
      `State: ${input.stateSummary}`,
      input.scene ? `Scene: ${input.scene}` : "",
      input.askAi ? `Instruction: ${input.askAi}` : "",
    ].filter(Boolean).join("\n\n");

  // 31.6: count history toward the budget, trim history first, then the persona.
  const total = () => build().length + history.reduce((n, t) => n + t.user.length + t.assistant.length, 0);
  let trimmed = false;
  while (total() > SYSTEM_MAX_CHARS && history.length > 0) { history = history.slice(1); trimmed = true; }
  while (build().length > SYSTEM_MAX_CHARS && persona.length > 0) {
    persona = persona.slice(0, Math.max(0, persona.length - Math.max(200, build().length - SYSTEM_MAX_CHARS)));
    trimmed = true;
  }
  let system = build();
  if (system.length > SYSTEM_MAX_CHARS) { system = system.slice(0, SYSTEM_MAX_CHARS); trimmed = true; }
  if (trimmed) warnings.push({ code: "W_PROMPT_TRIM", message: "prompt trimmed to fit 6000 characters", path: "", severity: "warning" });

  const messages: Msg[] = [{ role: "system", content: system }];
  for (const turn of history) {
    messages.push({ role: "user", content: turn.user });
    messages.push({ role: "assistant", content: turn.assistant });
  }
  messages.push({ role: "user", content: input.userText }); // 31.5: user text only in user role
  return { messages, warnings };
}
