import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FOCUS_VIEW_IDS, PART_IDS, QUIZ_BANK } from "../src/bone-catalog.ts";
import { LAYER_MODES, MAX_STREAK, initAnatomyState, pickQuizOrder, reduceAnatomy, type AnatomyAction, type AnatomyState } from "../src/anatomy-store.ts";

const anyPart = fc.oneof(fc.constantFrom(...PART_IDS), fc.string({ maxLength: 12 }));
const action: fc.Arbitrary<AnatomyAction> = fc.oneof(
  anyPart.map((part) => ({ type: "SELECT_PART" as const, part })),
  fc.constant({ type: "CLEAR_SELECTION" as const }),
  anyPart.map((part) => ({ type: "DETACH_PART" as const, part })),
  anyPart.map((part) => ({ type: "ATTACH_PART" as const, part })),
  fc.constant({ type: "RESET_BODY" as const }),
  fc.constantFrom(...LAYER_MODES).map((mode) => ({ type: "SET_LAYER_MODE" as const, mode })),
  fc.constantFrom(...FOCUS_VIEW_IDS).map((view) => ({ type: "SET_FOCUS_VIEW" as const, view })),
  fc.double({ noNaN: false }).map((radians) => ({ type: "SET_ROTATION" as const, radians })),
  fc.integer().map((seed) => ({ type: "QUIZ_START" as const, seed })),
  fc.constant({ type: "QUIZ_ASK_NEXT" as const }),
  anyPart.map((part) => ({ type: "QUIZ_ANSWER_DIRECT" as const, part })),
  fc.constant({ type: "QUIZ_ANSWER_UNCLEAR" as const }),
  fc.boolean().map((correct) => ({ type: "QUIZ_AI_GRADE" as const, correct })),
  fc.integer().map((seed) => ({ type: "QUIZ_CHANGE" as const, seed })),
  fc.constant({ type: "QUIZ_STOP" as const }),
);
const runAll = (actions: AnatomyAction[], each: (prev: AnatomyState, a: AnatomyAction, next: AnatomyState) => void) => {
  let s = initAnatomyState();
  for (const a of actions) { const n = reduceAnatomy(s, a).state; each(s, a, n); s = n; }
  return s;
};

describe("anatomy store properties", () => {
  it("P1: detached holds unique valid parts; RESET_BODY empties it", () => {
    fc.assert(fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
      runAll(actions, (_p, a, n) => {
        expect(new Set(n.detached).size).toBe(n.detached.length);
        for (const p of n.detached) expect(PART_IDS).toContain(p);
        expect(n.detached.length).toBeLessThanOrEqual(PART_IDS.length);
        if (a.type === "RESET_BODY") expect(n.detached).toEqual([]);
        expect(n.rotationY).toBeGreaterThanOrEqual(0);
        expect(n.rotationY).toBeLessThan(Math.PI * 2);
      });
    }), { numRuns: 300 });
  });

  it("P2: 0 <= score <= index <= 5, 0 <= streak <= bestStreak <= 99, score never drops in a round", () => {
    fc.assert(fc.property(fc.array(action, { maxLength: 80 }), (actions) => {
      runAll(actions, (p, a, n) => {
        const q = n.quiz;
        expect(q.score).toBeGreaterThanOrEqual(0);
        expect(q.score).toBeLessThanOrEqual(q.index);
        expect(q.index).toBeLessThanOrEqual(5);
        expect(q.streak).toBeGreaterThanOrEqual(0);
        expect(q.streak).toBeLessThanOrEqual(q.bestStreak);
        expect(q.bestStreak).toBeLessThanOrEqual(MAX_STREAK);
        if (a.type !== "QUIZ_START" && p.quiz.active) expect(q.score).toBeGreaterThanOrEqual(p.quiz.score);
      });
    }), { numRuns: 300 });
  });

  it("P3: QUIZ_AI_GRADE changes state only when active, awaiting, and aiMayGrade", () => {
    fc.assert(fc.property(fc.array(action, { maxLength: 60 }), fc.boolean(), (actions, correct) => {
      const s = runAll(actions, () => {});
      const step = reduceAnatomy(s, { type: "QUIZ_AI_GRADE", correct });
      const open = s.quiz.active && s.quiz.awaiting && s.quiz.aiMayGrade;
      if (!open) { expect(step.state).toBe(s); expect(step.effects).toEqual([]); }
      else expect(step.state.quiz.index).toBe(s.quiz.index + 1);
    }), { numRuns: 300 });
  });

  it("P5: any 32-bit seed gives 5 distinct valid question ids, deterministically", () => {
    const ids = new Set(QUIZ_BANK.map((q) => q.id));
    fc.assert(fc.property(fc.integer({ min: -(2 ** 31), max: 2 ** 32 - 1 }), (seed) => {
      const a = pickQuizOrder(seed);
      expect(a).toEqual(pickQuizOrder(seed));
      expect(a).toHaveLength(5);
      expect(new Set(a).size).toBe(5);
      for (const id of a) expect(ids.has(id)).toBe(true);
    }), { numRuns: 300 });
  });
  it("P6: changing a question never touches score, streak or index, and keeps the round's questions distinct", () => {
    fc.assert(fc.property(fc.array(action, { maxLength: 80 }), (actions) => {
      runAll(actions, (p, a, n) => {
        if (a.type !== "QUIZ_CHANGE") return;
        if (n === p) return;                                          // nothing to change right now
        expect([n.quiz.score, n.quiz.streak, n.quiz.bestStreak, n.quiz.index]).toEqual([p.quiz.score, p.quiz.streak, p.quiz.bestStreak, p.quiz.index]);
        expect(n.quiz.order).toHaveLength(p.quiz.order.length);
        expect(new Set(n.quiz.order).size).toBe(n.quiz.order.length);
        expect(n.quiz.order[p.quiz.index]).not.toBe(p.quiz.order[p.quiz.index]);
        expect(n.quiz.order.filter((_, i) => i !== p.quiz.index)).toEqual(p.quiz.order.filter((_, i) => i !== p.quiz.index));
      });
    }), { numRuns: 300 });
  });
});