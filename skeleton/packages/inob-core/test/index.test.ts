import { describe, it, expect } from "vitest";
import * as core from "../src/index.js";

describe("core public barrel", () => {
  it("exports the public API", () => {
    const names = [
      "parseObjectYaml", "serializeObjectConfig", "ObjectSchema", "objectJsonSchema", "effectiveAi", "isPersonaPath",
      "parseManifest", "parseGuard", "printGuard", "evalGuard", "collectIdentifiers", "step", "initState",
      "resolveRef", "resolveEmits", "matchesPattern", "fanoutSkips", "entryRef", "lookupEntry", "MAX_PENDING",
      "timerIntervals", "changedTimers", "reactionItems", "BUILTIN_NO_FANOUT", "KeywordDecider", "sanitizeDecision",
      "selectReply", "resolveFallback", "buildMenu", "buildPrompt", "StreamTagParser", "validateStream",
      "defaultAction", "finalizeReply", "ReplyStream", "sanitize", "SentenceChunker", "makeRng", "pickIndex",
    ];
    for (const n of names) expect((core as Record<string, unknown>)[n], n).toBeDefined();
  });
});
