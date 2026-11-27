export const RESERVED_WORDS = new Set([
  "and", "or", "not", "in", "true", "false", "event", "decide", "others", "state",
]);
export const IDENT_RE = /^[a-z][a-z0-9_]{0,31}$/;
export const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const KEY_NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
export const EVENT_NAME_RE = /^(others\.)?[a-z][a-z0-9_.]{0,63}$/;
export const LOCAL_PROVIDERS = new Set(["ollama", "lmstudio", "llamacpp", "koboldcpp", "oobabooga"]);

/** Events the runtime itself produces. Handlers may listen to them. */
export const BUILTIN_EVENTS = new Set([
  "click", "part_click", "text", "voice", "slash", "gesture", "pause", "resume", "spawn",
]);

// ---- gap closure (Requirements 11.10–11.15, 24.6–24.9, 98) ----
export const EVENT_REF_RE = /^event\.[a-z][a-z0-9_]{0,31}$/;       // event.<field>
export const STATE_REF_RE = /^state\.[a-z][a-z0-9_]{0,31}$/;       // state.<var>
export const EMIT_FIELD_RE = /^[a-z][a-z0-9_]{0,31}$/;             // Emit_Entry payload field (11.13)
export const EMIT_FORBIDDEN_FIELDS = new Set(["source_id", "depth"]);
export const FANOUT_PATTERN_RE = /^(others\.)?[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*(\.\*)?$/; // exact or prefix ".*" (11.14)
export const RESERVED_EVENT_AFTER = "after";                       // Delayed_Entry delivery (11.15, 98.4)
export const BUILTIN_NO_FANOUT = new Set(["after", "pause", "resume"]); // 24.9
export const CLAIMABLE_EVENTS = new Set(["text", "voice"]);        // 11.10, 29.10
export const MAX_PENDING = 16;                                     // 98.8
export const MAX_FANOUT_DEPTH = 3;                                 // 24.4
