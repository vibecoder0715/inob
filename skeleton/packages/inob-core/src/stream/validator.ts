// Response validator (Requirement 33): the character never plays something it does not have.
import { parseTags, type StreamItem } from "./tag-parser.js";
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Manifest } from "../manifest/manifest-types.js";
import type { Menu } from "../prompt/builder.js";
import { sanitize, type DisplaySpan } from "../text/sanitizer.js";

export interface ValidatedItem {
  type: "action" | "face" | "part" | "event" | "text";
  value: string;
}
export interface ValidateResult { items: ValidatedItem[]; warnings: string[] }

/** Resolve a logical action name through `alias`, then check it against the Manifest. */
export function resolveAction(cfg: ObjectConfig, manifest: Manifest, name: string | undefined): string | undefined {
  if (!name) return undefined;
  const names = new Set(manifest.actions.map((a) => a.name));
  const alias = cfg.alias ?? {};
  const aliased = Object.prototype.hasOwnProperty.call(alias, name) ? alias[name] : undefined;
  if (aliased && names.has(aliased)) return aliased;
  return names.has(name) ? name : undefined;
}

/** Always returns a Manifest action (fix 4): default_action -> idle_action -> Idle -> idle-bob -> first action. */
export function defaultAction(cfg: ObjectConfig, manifest: Manifest): string {
  for (const cand of [cfg.ai?.default_action, cfg.idle_action, "Idle", "idle-bob"]) {
    const r = resolveAction(cfg, manifest, cand);
    if (r) return r;
  }
  return manifest.actions[0]?.name ?? "idle-bob";
}

export function validateStream(items: StreamItem[], cfg: ObjectConfig, manifest: Manifest, menu: Menu): ValidateResult {
  const warnings: string[] = [];
  const out: ValidatedItem[] = [];
  const menuActions = new Map(menu.actions.map((a) => [a.toLowerCase(), a]));
  const faceSet = new Set(menu.expressions);
  const partSet = new Set(menu.parts);
  const eventSet = new Set(menu.events);

  for (const it of items) {
    if (it.type === "text") { out.push({ type: "text", value: it.text }); continue; }
    const { key, value } = it;
    if (key === "action") {
      const logical = menuActions.get(value.toLowerCase());
      const resolved = resolveAction(cfg, manifest, logical);
      if (resolved) out.push({ type: "action", value: resolved });
      else {
        const def = defaultAction(cfg, manifest);
        out.push({ type: "action", value: def });         // 33.2
        warnings.push(`invalid action "${value}" -> ${def}`);
      }
    } else if (key === "face") {
      if (faceSet.has(value)) out.push({ type: "face", value });
      else warnings.push(`invalid face "${value}" dropped`); // 33.3
    } else if (key === "part") {
      if (partSet.has(value)) out.push({ type: "part", value });
      else warnings.push(`invalid part "${value}" dropped`);
    } else if (key === "event") {
      if (eventSet.has(value)) out.push({ type: "event", value });
      else warnings.push(`invalid event "${value}" dropped`);
    } else {
      warnings.push(`unknown tag "${key}" dropped`);       // 33.4
    }
  }
  return { items: out, warnings };
}

export interface FinalReply {
  action: string;
  face?: string;
  part?: string;
  events: string[];
  speech: string;
  display: DisplaySpan[];
  warnings: string[];
}

/** parse -> validate -> sanitize for a complete LLM text. Never throws; action is always a Manifest action. */
export function finalizeReply(llmText: string, cfg: ObjectConfig, manifest: Manifest, menu: Menu): FinalReply {
  try {
    const { items, warnings } = validateStream(parseTags(String(llmText ?? "")), cfg, manifest, menu);
    let action: string | undefined;
    let face: string | undefined;
    let part: string | undefined;
    const events: string[] = [];
    let text = "";
    for (const it of items) {
      if (it.type === "action") action = it.value;
      else if (it.type === "face") face = it.value;
      else if (it.type === "part") part = it.value;
      else if (it.type === "event") events.push(it.value);
      else text += it.value;
    }
    const s = sanitize(text);
    const out: FinalReply = { action: action ?? defaultAction(cfg, manifest), events, speech: s.speech, display: s.display, warnings };
    if (face) out.face = face;
    if (part) out.part = part;
    return out;
  } catch (e) {
    return { action: defaultAction(cfg, manifest), events: [], speech: "", display: [], warnings: [`finalize failed: ${String(e)}`] };
  }
}
