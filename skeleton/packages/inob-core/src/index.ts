// @inob/core public API (the "." export). Pure TypeScript: no DOM, no three.js, no clock.
export * from "./util/result.js";
export * from "./random/rng.js";
export * from "./schema/object-schema.js";
export { effectiveAi, objectId } from "./schema/defaults.js";
export { isPersonaPath } from "./schema/persona.js";
export { objectJsonSchema } from "./schema/json-schema.js";
export * from "./manifest/manifest-types.js";
export { parseManifest, ManifestSchema } from "./manifest/manifest-schema.js";
export { parseObjectYaml, locateYamlPath, utf8ByteLength, lineCol, MAX_OBJECT_YAML_BYTES } from "./parse/parse-object.js";
export { serializeObjectConfig } from "./parse/serialize-object.js";
export * from "./guard/ast.js";
export { tokenize, MAX_GUARD_LENGTH, type Tok } from "./guard/tokenizer.js";
export { parseGuard, MAX_GUARD_DEPTH, type ParseResult, type ParseError } from "./guard/parser.js";
export { evalGuard, type EvalContext } from "./guard/evaluator.js";
export { printGuard } from "./guard/printer.js";
export * from "./rules/state.js";
export * from "./rules/reactions.js";
export { step, type InboundEvent, type StepResult } from "./rules/engine.js";
export { applyOp, clamp, type OpRecord } from "./rules/ops.js";
export * from "./rules/refs.js";
export { resolveEmits } from "./rules/emit.js";
export { fanoutSkips, matchesPattern } from "./rules/fanout.js";
export { entryRef, handlerRef, guardRef, handlersFor, lookupEntry, type EntryLike } from "./rules/delayed.js";
export { timerIntervals, changedTimers } from "./rules/timers.js";
export {
  RESERVED_WORDS, RESERVED_EVENT_AFTER, BUILTIN_NO_FANOUT, BUILTIN_EVENTS, CLAIMABLE_EVENTS, MAX_PENDING,
  MAX_FANOUT_DEPTH, EVENT_NAME_RE, IDENT_RE, ID_RE, TAG_RE, KEY_NAME_RE, LOCAL_PROVIDERS,
  EVENT_REF_RE, STATE_REF_RE,
} from "./schema/reserved.js";
export * from "./decider/types.js";
export { KeywordDecider, decideKeywords, normWords } from "./decider/keyword-decider.js";
export { selectReply, isDefaultReply, type ReplyChoice } from "./reply/selector.js";
export { resolveFallback, BUILTIN_FALLBACK_LINE, type FallbackResult, type FallbackSource } from "./reply/fallback.js";
export { buildMenu, buildPrompt, SYSTEM_MAX_CHARS, type Msg, type Menu, type PromptInput, type PromptResult } from "./prompt/builder.js";
export { StreamTagParser, parseTags, coalesce, MAX_TAG_CHARS, type StreamItem } from "./stream/tag-parser.js";
export {
  validateStream, defaultAction, resolveAction, finalizeReply,
  type ValidatedItem, type ValidateResult, type FinalReply,
} from "./stream/validator.js";
export { ReplyStream, type ReplySentence, type ReplyStep } from "./stream/reply-stream.js";
export { sanitize, toSpeech, toDisplaySpans, displayText, type Sanitized, type DisplaySpan } from "./text/sanitizer.js";
export { SentenceChunker, MIN_CHUNK_CHARS, MAX_CHUNK_CHARS } from "./text/chunker.js";
