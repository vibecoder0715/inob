import { z } from "zod";
import {
  IDENT_RE, ID_RE, TAG_RE, KEY_NAME_RE, EVENT_NAME_RE,
  RESERVED_WORDS, LOCAL_PROVIDERS,
  EVENT_REF_RE, STATE_REF_RE, EMIT_FIELD_RE, EMIT_FORBIDDEN_FIELDS, FANOUT_PATTERN_RE,
} from "./reserved.js";

const nonEmpty = z.string().min(1);

// ---- value literal used by ops and guards ----
const Literal = z.union([z.string(), z.number(), z.boolean()]);
// A string matching EVENT_REF_RE is a reference; any other string is a literal (Requirement 11.8).
const EventRef = z.string().regex(EVENT_REF_RE);
const OpValue = z.union([EventRef, Literal]);
// Requirement 11.7, 21.8: `by` is a number or event.<field>; default 1 is applied in ops.ts.
const By = z.union([z.number(), EventRef]);

// ---- ops (Requirement 11.7, 11.8) ----
export const OpSchema = z.union([
  z.object({ set: z.string(), to: OpValue }).strict(),
  z.object({ inc: z.string(), by: By.optional() }).strict(),
  z.object({ dec: z.string(), by: By.optional() }).strict(),
  z.object({ add: z.string(), value: OpValue }).strict(),
  z.object({ remove: z.string(), value: OpValue }).strict(),
  z.object({ toggle: z.string() }).strict(),
]);
export type OpConfig = z.infer<typeof OpSchema>;

// ---- play + ask_ai ----
const Play = z.object({
  action: z.string().optional(),
  face: z.string().optional(),
  sound: z.string().optional(),
  bark: z.string().optional(),
  part: z.string().optional(),
  hold: z.boolean().optional(),
}).strict();

const AskAi = z.union([
  z.string().min(1),
  z.object({ prompt: z.string().min(1), fallback: z.array(z.string().min(1)).optional() }).strict(),
]);

// ---- emit entries (Requirement 11.13) ----
const EmitValue = z.union([
  z.number(), z.boolean(),
  z.string().regex(STATE_REF_RE), z.string().regex(EVENT_REF_RE),
  z.string().max(120),
]);
const EmitPayload = z.record(EmitValue).superRefine((p, ctx) => {
  const keys = Object.keys(p);
  if (keys.length < 1 || keys.length > 16) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "emit payload needs 1 to 16 fields" });
  }
  for (const k of keys) {
    if (!EMIT_FIELD_RE.test(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `invalid payload field "${k}"`, path: [k] });
    if (EMIT_FORBIDDEN_FIELDS.has(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `payload field "${k}" is reserved`, path: [k] });
  }
});
const EmitEntry = z.union([
  z.string().regex(EVENT_NAME_RE),
  z.object({ name: z.string().regex(EVENT_NAME_RE), payload: EmitPayload.optional() }).strict(),
]);
export type EmitEntryConfig = z.infer<typeof EmitEntry>;

// ---- handler + guard ----
const HandlerBase = z.object({
  if: z.string().optional(),
  do: z.array(OpSchema).optional(),
  play: Play.optional(),
  ask_ai: AskAi.optional(),
  emit: z.array(EmitEntry).optional(),
  // Requirement 11.10: accepted on every handler; the validator warns outside on.text / on.voice.
  claim: z.boolean().default(false),
  // Requirement 11.11: Delayed_Entry fields.
  after_ms: z.number().int().min(50).max(600000).optional(),
  restart: z.boolean().default(false),
  cancel_if: z.string().optional(),
}).strict();

const delayedOnly = (h: { after_ms?: number | undefined; restart?: boolean; cancel_if?: string | undefined }, ctx: z.RefinementCtx) => {
  if (h.after_ms === undefined && (h.restart || h.cancel_if !== undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "restart and cancel_if need after_ms", path: ["after_ms"] });
  }
};
const Handler = HandlerBase.superRefine(delayedOnly);

const Guard = HandlerBase
  .omit({ claim: true })
  .extend({ if: z.string().min(1), repeat: z.boolean().default(false) })
  .strict()
  .superRefine(delayedOnly);

export type HandlerConfig = z.infer<typeof Handler>;
export type GuardConfig = z.infer<typeof Guard>;

// ---- state vars (Requirement 10) ----
const NumberVar = z.object({
  type: z.literal("number"), min: z.number(), max: z.number(), start: z.number(),
}).strict();
const EnumVar = z.object({
  type: z.literal("enum"),
  values: z.array(nonEmpty).min(1).max(32),
  start: nonEmpty,
}).strict();
const SetVar = z.object({
  type: z.literal("set"),
  start: z.array(nonEmpty).default([]),
  max_size: z.number().int().positive().default(64),
}).strict();
const BoolVar = z.object({ type: z.literal("boolean"), start: z.boolean() }).strict();
const StateVar = z.discriminatedUnion("type", [NumberVar, EnumVar, SetVar, BoolVar]).superRefine((v, ctx) => {
  if (v.type === "number" && !(v.min <= v.start && v.start <= v.max)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "number state requires min <= start <= max", path: ["start"] });
  }
  if (v.type === "enum") {
    if (new Set(v.values).size !== v.values.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "enum values must be unique", path: ["values"] });
    if (!v.values.includes(v.start)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "enum start must be one of values", path: ["start"] });
  }
  if (v.type === "set") {
    if (new Set(v.start).size !== v.start.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "set start must be unique", path: ["start"] });
    if (v.start.length > v.max_size) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "set start is larger than max_size", path: ["start"] });
  }
});
export type StateVarConfig = z.infer<typeof StateVar>;

// ---- brain + ai (Requirement 6) ----
const BrainEntry = z.object({
  provider: nonEmpty,
  model: nonEmpty,
  key: z.string().regex(KEY_NAME_RE, "key must be an env var NAME like GEMINI_KEY_1, never the value").optional(),
  base_url_env: z.string().regex(KEY_NAME_RE).optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(16).max(1024).optional(),
}).strict();
export type BrainEntryConfig = z.infer<typeof BrainEntry>;

const AiBlock = z.object({
  mode: z.enum(["off", "fallback", "always"]).default("fallback"),
  timeout_ms: z.number().int().min(500).max(15000).default(2500),
  min_confidence: z.number().min(0).max(1).default(0.7),
  actions: z.array(z.string()).default([]),
  expressions: z.array(z.string()).default([]),
  parts: z.array(z.string()).default([]),
  events: z.array(z.string().regex(EVENT_NAME_RE)).default([]),
  default_action: z.string().optional(),
  max_tokens: z.number().int().min(16).max(1024).default(150),
  history: z.number().int().min(0).max(20).default(6),
}).strict();
export type AiConfig = z.infer<typeof AiBlock>;

// ---- voice (Requirement 7) ----
export const VOICE_PRESETS = ["boy", "girl", "man", "woman", "old", "robot"] as const;
const VoicePreset = z.enum(VOICE_PRESETS);
const VoiceBlock = z.object({
  provider: z.enum(["elevenlabs", "openai", "gpt-sovits", "alltalk", "kokoro", "webspeech"]),
  key: z.string().regex(KEY_NAME_RE).optional(),
  voice_id: z.string().optional(),
  url_env: z.string().regex(KEY_NAME_RE).optional(),
  kokoro_voice: z.string().optional(),
  fallback: z.object({
    preset: VoicePreset.optional(),
    pitch: z.number().min(0).max(2).optional(),
    rate: z.number().min(0.1).max(10).optional(),
    lang: z.string().optional(),
    name_hint: z.string().optional(),
  }).strict().optional(),
}).strict();
const Voice = z.union([z.literal("none"), VoiceBlock]);
export type VoiceConfig = z.infer<typeof VoiceBlock>;

// ---- decide (Requirement 8) ----
const ChoiceQ = z.object({
  choice: z.array(nonEmpty).min(2).max(16).refine((a) => new Set(a).size === a.length, "choice labels must be unique"),
  examples: z.record(z.array(z.string())).optional(),
}).strict();
const YesNoQ = z.object({
  yesno: nonEmpty,
  examples: z.object({ yes: z.array(z.string()).optional(), no: z.array(z.string()).optional() }).strict().optional(),
}).strict();
const DecideQ = z.union([ChoiceQ, YesNoQ]);

// ---- replies / barks / sounds (Requirement 9) ----
const Reply = z.object({
  when: z.union([z.object({ default: z.literal(true) }).strict(), z.record(z.string())]),
  say: z.array(z.string().min(1)).min(1).max(20),
  action: z.string().optional(),
  face: z.string().optional(),
  sound: z.string().optional(),
  emit: z.array(z.string().regex(EVENT_NAME_RE)).optional(),
}).strict();
export type ReplyConfig = z.infer<typeof Reply>;

// ---- timers (Requirement 11.1, 11.12) ----
const Interval = z.number().int().min(250).max(600000);
const StateInterval = z.number().int().refine((n) => n === 0 || (n >= 250 && n <= 600000), {
  message: "by_state interval must be 0 or 250 to 600000",
});
const Timer = z.object({
  every_ms: Interval,
  by_state: z.object({ var: z.string().regex(IDENT_RE), every_ms: z.record(StateInterval) }).strict().optional(),
}).strict();

// ---- fanout (Requirement 11.14) ----
const Fanout = z.object({ skip: z.array(z.string().regex(FANOUT_PATTERN_RE)).max(64).default([]) }).strict();

const recordKeyed = <V extends z.ZodTypeAny>(re: RegExp, v: V) =>
  z.record(v).superRefine((obj, ctx) => {
    for (const k of Object.keys(obj)) {
      if (!re.test(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `invalid key "${k}"`, path: [k] });
    }
  });

export const ObjectSchema = z.object({
  name: z.string().min(1).max(80),
  id: z.string().regex(ID_RE).optional(),
  model: nonEmpty,
  persona: nonEmpty,
  tags: z.array(z.string().regex(TAG_RE)).optional(),
  idle_action: z.string().optional(),
  alias: z.record(z.string()).optional(),
  procedural: z.boolean().default(false),
  brain: z.array(BrainEntry).optional(),
  ai: AiBlock.optional(),
  voice: Voice.optional(),
  decider: z.enum(["local", "jev", "keyword"]).default("local"),
  decide: recordKeyed(IDENT_RE, DecideQ).optional(),
  replies: z.array(Reply).optional(),
  barks: recordKeyed(/^[a-z][a-z0-9_]*$/, z.array(z.string().min(1).max(120)).min(1).max(50)).optional(),
  sounds: recordKeyed(/^[a-z][a-z0-9_]*$/, z.string().regex(/\.(ogg|mp3|wav)$/)).optional(),
  state: recordKeyed(IDENT_RE, StateVar).superRefine((obj, ctx) => {
    for (const k of Object.keys(obj)) {
      if (RESERVED_WORDS.has(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `state name "${k}" is a reserved word`, path: [k] });
    }
  }).optional(),
  timers: recordKeyed(IDENT_RE, Timer).optional(),
  on: recordKeyed(EVENT_NAME_RE, z.union([Handler, z.array(Handler).min(1)])).optional(),
  when: z.array(Guard).optional(),
  fanout: Fanout.optional(),
}).strict().superRefine((cfg, ctx) => {
  // Requirement 11.12: by_state needs an enum/boolean State_Var and keys from its values.
  for (const [tname, t] of Object.entries(cfg.timers ?? {})) {
    if (!t.by_state) continue;
    const def = cfg.state?.[t.by_state.var];
    const path = ["timers", tname, "by_state"];
    if (!def || (def.type !== "enum" && def.type !== "boolean")) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `by_state.var "${t.by_state.var}" must be an enum or boolean state var`, path: [...path, "var"] });
      continue;
    }
    const allowed = def.type === "enum" ? def.values : ["true", "false"];
    for (const key of Object.keys(t.by_state.every_ms)) {
      if (!allowed.includes(key)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `by_state key "${key}" is not a value of ${t.by_state.var}`, path: [...path, "every_ms", key] });
      }
    }
  }
  // Requirement 6.6: ai.mode fallback/always requires a non-empty brain.
  const mode = cfg.ai?.mode ?? (cfg.brain?.length ? "fallback" : "off");
  if ((mode === "fallback" || mode === "always") && !cfg.brain?.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "ai.mode requires a non-empty brain", path: ["ai", "mode"] });
  }
  // Requirement 6.7: non-local brain entry needs a key.
  cfg.brain?.forEach((b, i) => {
    if (!LOCAL_PROVIDERS.has(b.provider) && !b.key) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `brain[${i}] needs a key (env var name)`, path: ["brain", i, "key"] });
    }
  });
  // Requirement 7.6/7.7: voice key requirements.
  if (cfg.voice && cfg.voice !== "none") {
    const v = cfg.voice;
    if ((v.provider === "elevenlabs" || v.provider === "openai") && !v.key) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "voice.key required for this provider", path: ["voice", "key"] });
    }
  }
});

export type ObjectConfig = z.infer<typeof ObjectSchema>;
