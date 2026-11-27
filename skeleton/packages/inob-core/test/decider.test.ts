// Feature: inob-skeleton, Property 9: decision sanitization | Validates: Requirements 25.2, 25.3, 27.4
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { decideKeywords, KeywordDecider } from "../src/decider/keyword-decider.js";
import { sanitizeDecision, labelsOf, type Question } from "../src/decider/types.js";

const intent: Question = { choice: ["greet", "taunt", "other"], examples: { greet: ["hello", "hi there"], taunt: ["you are weak"] } };

describe("keyword decider", () => {
  it("hello -> greet at 0.8", async () => {
    const d = await new KeywordDecider().decide("Hello!", { intent });
    expect(d["intent"]).toMatchObject({ label: "greet", confidence: 0.8 });
  });

  it("ignores punctuation and case; multi-word phrases match in order", () => {
    expect(decideKeywords("HI... THERE, friend", { intent })["intent"]?.label).toBe("greet");
    expect(decideKeywords("there hi", { intent })["intent"]?.label).not.toBe("greet");
  });

  it("ties give the top label at 0.6", () => {
    const q: Question = { choice: ["a", "b"], examples: { a: ["apple"], b: ["banana"] } };
    expect(decideKeywords("apple banana", { q })["q"]).toMatchObject({ label: "a", confidence: 0.6 });
  });

  it("no match: last choice label / no, at confidence 0", () => {
    expect(decideKeywords("zzz", { intent })["intent"]).toMatchObject({ label: "other", confidence: 0 });
    const rude: Question = { yesno: "The user is insulting the monster", examples: { yes: ["stupid"] } };
    expect(decideKeywords("nice day", { rude })["rude"]).toMatchObject({ label: "no", confidence: 0 });
    expect(decideKeywords("you stupid thing", { rude })["rude"]?.label).toBe("yes");
  });

  it("sanitizeDecision turns an invalid label into the first label at 0", () => {
    expect(sanitizeDecision(intent, { label: "nope", confidence: 0.9, probs: {} })).toMatchObject({ label: "greet", confidence: 0 });
  });
});

describe("Property 9: decision sanitization", () => {
  const arbQ: fc.Arbitrary<Question> = fc.oneof(
    fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 2, maxLength: 6 }).map((choice) => ({ choice })),
    fc.string({ minLength: 1 }).map((yesno) => ({ yesno })),
  );
  it("sanitized and keyword labels are always valid; confidence in [0,1]", () => {
    fc.assert(
      fc.property(arbQ, fc.string(), fc.double(), fc.string(), (q, label, confidence, text) => {
        const labels = labelsOf(q);
        const s = sanitizeDecision(q, { label, confidence, probs: {} });
        expect(labels).toContain(s.label);
        if (!labels.includes(label) || !Number.isFinite(confidence)) expect(s).toMatchObject({ label: labels[0], confidence: 0 });
        expect(s.confidence).toBeGreaterThanOrEqual(0);
        expect(s.confidence).toBeLessThanOrEqual(1);
        const k = decideKeywords(text, { q })["q"]!;
        expect(labels).toContain(k.label);
        expect(k.confidence).toBeGreaterThanOrEqual(0);
        expect(k.confidence).toBeLessThanOrEqual(1);
      }),
    );
  });
});
