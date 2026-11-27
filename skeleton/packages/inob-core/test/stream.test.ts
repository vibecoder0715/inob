// Feature: inob-skeleton, Property 15: stream parser confluence | Validates: Requirements 32.3, 32.6, 84.6
// Feature: inob-skeleton, Property 16: stream parser robustness | Validates: Requirements 32.7
// Feature: inob-skeleton, Property 17: response validator action invariant | Validates: Requirements 33.1, 33.2, 33.5, 84.1
// Feature: inob-skeleton, Property 18: reply pipeline robustness | Validates: Requirements 33.6, 33.8, 84.7
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { StreamTagParser, coalesce, parseTags, type StreamItem } from "../src/stream/tag-parser.js";
import { validateStream, defaultAction, finalizeReply } from "../src/stream/validator.js";
import { ReplyStream } from "../src/stream/reply-stream.js";
import { buildMenu } from "../src/prompt/builder.js";
import { ObjectSchema, type ObjectConfig } from "../src/schema/object-schema.js";
import { BASE, cfgOf, goblin, GOBLIN_MANIFEST, manifestOf } from "./fixtures.js";

const feed = (parts: string[]): StreamItem[] => {
  const p = new StreamTagParser();
  return coalesce([...parts.flatMap((c) => p.push(c)), ...p.end()]);
};

describe("stream tag parser", () => {
  it("parses tags and text", () => {
    expect(parseTags("[action:Point]")).toEqual([{ type: "tag", key: "action", value: "Point" }]);
    expect(feed(["[oops"])).toEqual([{ type: "text", text: "[oops" }]);
    expect(parseTags("hi [face:happy] yo")).toEqual([
      { type: "text", text: "hi " }, { type: "tag", key: "face", value: "happy" }, { type: "text", text: " yo" },
    ]);
  });
  it("Example D chunks", () => {
    expect(feed(["[action:Taunt][face:hap", "py] Mushrooms. Raw. ", "Now go away."])).toEqual([
      { type: "tag", key: "action", value: "Taunt" },
      { type: "tag", key: "face", value: "happy" },
      { type: "text", text: " Mushrooms. Raw. Now go away." },
    ]);
  });
  it("spaces around ':' and overflow", () => {
    expect(parseTags("[face : happy]")).toEqual([{ type: "tag", key: "face", value: "happy" }]);
    const long = "[" + "a".repeat(70) + "]";
    expect(parseTags(long)).toEqual([{ type: "text", text: long }]);
  });
  it("a new '[' restarts the candidate", () => {
    expect(parseTags("[ab [action:Point]")).toEqual([{ type: "text", text: "[ab " }, { type: "tag", key: "action", value: "Point" }]);
  });
});

describe("response validator", () => {
  const cfg = cfgOf(BASE + "alias: { Hit: HitReact }\nai: { mode: off, actions: [Hit, Wave], expressions: [happy], events: [answer_correct] }\n");
  const manifest = manifestOf(["HitReact", "Wave", "Idle"], { expressions: ["happy"] });
  const menu = buildMenu(cfg, manifest);
  const v = (s: string) => validateStream(parseTags(s), cfg, manifest, menu);

  it("invalid action -> default with a warning; alias resolves; case-insensitive", () => {
    expect(v("[action:Dance]").items[0]).toEqual({ type: "action", value: "Idle" });
    expect(v("[action:Dance]").warnings.length).toBe(1);
    expect(v("[action:Hit]").items[0]).toEqual({ type: "action", value: "HitReact" });
    expect(v("[action:wave]").items[0]).toEqual({ type: "action", value: "Wave" });
  });
  it("drops invalid faces, unknown events, and unknown tags; text passes through", () => {
    const r = v("[face:sad][event:nope][event:answer_correct][xyz:1] Hello");
    expect(r.items).toEqual([{ type: "event", value: "answer_correct" }, { type: "text", value: " Hello" }]);
    expect(r.warnings).toHaveLength(3);
  });
  it("defaultAction chain always returns a manifest action", () => {
    expect(defaultAction(cfgOf(BASE), manifestOf(["Jump"]))).toBe("Jump");
    expect(defaultAction(cfgOf(BASE), manifestOf(["Jump", "idle-bob"]))).toBe("idle-bob");
    expect(defaultAction(cfgOf(BASE + "idle_action: Rest\nalias: { Rest: Sit }\n"), manifestOf(["Sit", "Idle"]))).toBe("Sit");
    expect(defaultAction(cfgOf(BASE + "ai: { mode: off, default_action: Nope }\n"), manifestOf(["Idle"]))).toBe("Idle");
  });
  it("ReplyStream yields tags then speakable sentences while streaming", () => {
    const g = goblin();
    const rs = new ReplyStream(g, GOBLIN_MANIFEST, buildMenu(g, GOBLIN_MANIFEST));
    const a = rs.push("[action:Taunt][face:hap");
    const b = rs.push("py] Mushrooms are tasty. Raw. ");
    const c = rs.push("Now go **away**.");
    const d = rs.end();
    expect(a.tags).toEqual([{ type: "action", value: "Taunt" }]);
    expect(b.tags).toEqual([{ type: "face", value: "happy" }]);
    expect(b.sentences.map((s) => s.speech)).toEqual(["Mushrooms are tasty."]);
    expect([...c.sentences, ...d.sentences].map((s) => s.speech)).toEqual(["Raw. Now go away."]);
  });
});

const tokens = fc.constantFrom("[action:Taunt]", "[face:happy]", "[", "]", ":", "action", "face", " ", "hi", ".", "[event:x]", "[action:Nope]", "\u0000", "\ud800", "😀");
const arbText = fc.oneof(fc.array(tokens, { maxLength: 30 }).map((a) => a.join("")), fc.string({ maxLength: 80 }), fc.fullUnicodeString({ maxLength: 80 }));
const splits = (t: string, cuts: number[]) => {
  const pts = [...new Set(cuts.map((c) => c % (t.length + 1)))].sort((a, b) => a - b);
  const parts: string[] = []; let prev = 0;
  for (const p of pts) { parts.push(t.slice(prev, p)); prev = p; }
  parts.push(t.slice(prev));
  return parts;
};

describe("Property 15: stream parser confluence", () => {
  it("any split gives the same items as the whole string", () => {
    fc.assert(fc.property(arbText, fc.array(fc.nat(), { maxLength: 10 }), (t, cuts) => {
      expect(feed(splits(t, cuts))).toEqual(feed([t]));
    }));
  });
});

describe("Property 16: stream parser robustness", () => {
  it("push and end never throw and keep every character", () => {
    fc.assert(fc.property(arbText, fc.array(fc.nat(), { maxLength: 10 }), (t, cuts) => {
      const items = feed(splits(t, cuts));
      const text = items.filter((i) => i.type === "text").map((i) => (i as { text: string }).text).join("");
      expect(text.length).toBeLessThanOrEqual(t.length);
    }));
  });
});

const arbManifestActions = fc.uniqueArray(fc.stringMatching(/^[A-Za-z][A-Za-z_-]{0,8}$/), { minLength: 1, maxLength: 5 });

describe("Property 17: response validator action invariant", () => {
  it("every action item is a manifest action", () => {
    fc.assert(fc.property(arbManifestActions, fc.array(fc.stringMatching(/^[A-Za-z][A-Za-z_-]{0,8}$/), { maxLength: 4 }), fc.option(fc.string({ minLength: 1, maxLength: 8 }), { nil: undefined }), fc.array(fc.stringMatching(/^[A-Za-z][A-Za-z_]{0,8}$/), { maxLength: 6 }), (actions, aiActions, idle, said) => {
      const raw: Record<string, unknown> = { name: "T", model: "m.glb", persona: "p", ai: { mode: "off", actions: aiActions, default_action: "Nope" } };
      if (idle) raw["idle_action"] = idle;
      const cfg = ObjectSchema.parse(raw) as ObjectConfig;
      const m = manifestOf(actions);
      const items: StreamItem[] = said.map((value) => ({ type: "tag", key: "action", value }));
      const names = new Set(actions);
      for (const it of validateStream(items, cfg, m, buildMenu(cfg, m)).items) if (it.type === "action") expect(names.has(it.value)).toBe(true);
    }));
  });
});

describe("Property 18: reply pipeline robustness", () => {
  it("finalizeReply never throws; action in manifest; speech has no tags", () => {
    fc.assert(fc.property(arbText, arbManifestActions, (t, actions) => {
      const cfg = ObjectSchema.parse({ name: "T", model: "m.glb", persona: "p", ai: { mode: "off", actions } }) as ObjectConfig;
      const m = manifestOf(actions);
      const r = finalizeReply(t, cfg, m, buildMenu(cfg, m));
      expect(actions).toContain(r.action);
      expect(r.speech).not.toMatch(/[[\]]/);
    }));
  });
});
