// Feature: inob-skeleton, Property 10: reply selector tier rules | Validates: Requirements 29.2, 29.3, 29.4, 29.5
// Feature: inob-skeleton, Property 11: an object never goes silent | Validates: Requirements 30.3, 30.6
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { selectReply } from "../src/reply/selector.js";
import { resolveFallback } from "../src/reply/fallback.js";
import { makeRng } from "../src/random/rng.js";
import type { Decision } from "../src/decider/types.js";
import { ObjectSchema, type ObjectConfig } from "../src/schema/object-schema.js";
import { BASE, cfgOf, goblin } from "./fixtures.js";

const d = (label: string, confidence = 0.9): Decision => ({ label, confidence, probs: {} });
const REPLIES = "replies:\n  - when: { intent: greet }\n    say: [Hi]\n  - when: { default: true }\n    say: [Bah]\n";

describe("reply selector", () => {
  it("mode off returns a match or the default reply, never tier3", () => {
    const c = cfgOf(BASE + REPLIES);
    expect(selectReply(c, { intent: d("other") })).toMatchObject({ tier: "tier1", reply: { say: ["Bah"] } });
    expect(selectReply(c, { intent: d("greet") })).toMatchObject({ tier: "tier1", reply: { say: ["Hi"] } });
    expect(selectReply(cfgOf(BASE), {})).toEqual({ tier: "none" });
  });

  it("fallback mode: no match or low confidence goes to tier3", () => {
    const c = cfgOf(BASE + "brain: [{ provider: ollama, model: x }]\n" + REPLIES);
    expect(selectReply(c, { intent: d("other") })).toEqual({ tier: "tier3" });
    expect(selectReply(c, { intent: d("greet", 0.5) })).toEqual({ tier: "tier3" });
  });

  it("always mode gives tier3", () => {
    const c = cfgOf(BASE + "brain: [{ provider: ollama, model: x }]\nai: { mode: always }\n" + REPLIES);
    expect(selectReply(c, { intent: d("greet") })).toEqual({ tier: "tier3" });
  });

  it("Example C: greet at 0.91 picks the Taunt reply", () => {
    const r = selectReply(goblin(), { intent: d("greet", 0.91), rude: d("no", 0.95) });
    expect(r.tier === "tier1" && r.reply.action).toBe("Taunt");
  });
});

describe("fallback resolver", () => {
  const rng = makeRng(1);
  it("follows ask_ai.fallback -> tier1 -> default -> barks.idle -> Hmm.", () => {
    const full = cfgOf(BASE + REPLIES + "barks: { idle: [Grr] }\n");
    expect(resolveFallback({ cfg: full, decisions: { intent: d("greet", 0.1) }, askAi: { prompt: "p", fallback: ["Later!"] }, rng }).source).toBe("ask_ai");
    expect(resolveFallback({ cfg: full, decisions: { intent: d("greet", 0.1) }, rng })).toMatchObject({ source: "tier1", text: "Hi" });
    expect(resolveFallback({ cfg: full, decisions: { intent: d("other") }, rng })).toMatchObject({ source: "default", text: "Bah" });
    expect(resolveFallback({ cfg: cfgOf(BASE + "barks: { idle: [Grr] }\n"), decisions: {}, rng })).toMatchObject({ source: "bark", text: "Grr" });
    expect(resolveFallback({ cfg: cfgOf(BASE), decisions: {}, rng })).toMatchObject({ source: "builtin", text: "Hmm." });
  });
});

describe("Property 10: reply selector tier rules", () => {
  it("off never gives tier3; always always gives tier3; tier1 replies match with enough confidence", () => {
    fc.assert(
      fc.property(fc.constantFrom("off", "fallback", "always"), fc.constantFrom("greet", "taunt", "other"), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.boolean(), (mode, label, conf, minConf, withDefault) => {
        const cfg = cfgOf(BASE + "brain: [{ provider: ollama, model: x }]\n" + `ai: { mode: ${mode}, min_confidence: ${minConf} }\n` +
          "replies:\n  - when: { intent: greet }\n    say: [Hi]\n  - when: { intent: taunt }\n    say: [Ho]\n" + (withDefault ? "  - when: { default: true }\n    say: [Bah]\n" : ""));
        const r = selectReply(cfg, { intent: d(label, conf) });
        if (mode === "off") expect(r.tier).not.toBe("tier3");
        if (mode === "always") expect(r.tier).toBe("tier3");
        if (r.tier === "tier1" && !("default" in r.reply.when)) {
          expect((r.reply.when as Record<string, string>)["intent"]).toBe(label);
          expect(conf).toBeGreaterThanOrEqual(minConf);
        }
      }),
    );
  });
});

describe("Property 11: an object never goes silent", () => {
  it("the fallback text is never empty for unclaimed configs", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.constantFrom("greet", "other"), fc.integer(), (match, withDefault, withIdle, withAskFallback, label, seed) => {
        const raw: Record<string, unknown> = { name: "T", model: "m.glb", persona: "p", replies: [] as unknown[] };
        if (match) (raw["replies"] as unknown[]).push({ when: { intent: "greet" }, say: ["Hi"] });
        if (withDefault) (raw["replies"] as unknown[]).push({ when: { default: true }, say: ["Bah"] });
        if (!(raw["replies"] as unknown[]).length) delete raw["replies"];
        if (withIdle) raw["barks"] = { idle: ["Grr"] };
        const cfg = ObjectSchema.parse(raw) as ObjectConfig;
        const askAi = withAskFallback ? { prompt: "x", fallback: ["Later"] } : { prompt: "x" };
        const r = resolveFallback({ cfg, decisions: { intent: d(label, 0) }, askAi, rng: makeRng(seed), prevIndex: 0 });
        expect(r.text.trim().length).toBeGreaterThan(0);
      }),
    );
  });
});
