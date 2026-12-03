import { describe, expect, it } from "vitest";
import { QUIZ_BANK, QUIZ_LENGTH } from "../src/bone-catalog.ts";
import { contextLines, createAnatomyStore, currentQuestion, initAnatomyState, pickQuizOrder, reduceAnatomy } from "../src/anatomy-store.ts";

describe("anatomy store", () => {
  it("selects only real parts and emits a highlight", () => {
    const s0 = initAnatomyState();
    const a = reduceAnatomy(s0, { type: "SELECT_PART", part: "femur" });
    expect(a.state.selectedPart).toBe("femur");
    expect(a.effects).toEqual([{ type: "highlight", part: "femur" }]);
    expect(reduceAnatomy(s0, { type: "SELECT_PART", part: "liver" }).state).toBe(s0);
    expect(reduceAnatomy(a.state, { type: "CLEAR_SELECTION" }).effects).toEqual([{ type: "highlight", part: null }]);
  });

  it("detaches each part once, in tray slots, and puts everything back", () => {
    let s = initAnatomyState();
    const d1 = reduceAnatomy(s, { type: "DETACH_PART", part: "skull" });
    expect(d1.effects).toEqual([{ type: "detach", part: "skull", slot: 0 }]);
    s = d1.state;
    expect(reduceAnatomy(s, { type: "DETACH_PART", part: "skull" }).effects).toEqual([]);
    const d2 = reduceAnatomy(s, { type: "DETACH_PART", part: "femur" });
    expect(d2.effects[0]).toMatchObject({ slot: 1 });
    s = d2.state;
    const back = reduceAnatomy(s, { type: "RESET_BODY" });
    expect(back.state.detached).toEqual([]);
    expect(back.effects).toEqual([{ type: "attach_all", parts: ["skull", "femur"] }]);
    expect(reduceAnatomy(back.state, { type: "RESET_BODY" }).effects).toEqual([]);
  });

  it("focus views set the rotation (Back View faces away)", () => {
    const s = reduceAnatomy(initAnatomyState(), { type: "SET_FOCUS_VIEW", view: "back" }).state;
    expect(s.rotationY).toBeCloseTo(Math.PI);
    expect(reduceAnatomy(s, { type: "SET_FOCUS_VIEW", view: "knee" }).state.rotationY).toBe(0);
  });

  it("normalizes rotation into [0, 2pi)", () => {
    const s = reduceAnatomy(initAnatomyState(), { type: "SET_ROTATION", radians: -Math.PI / 2 }).state;
    expect(s.rotationY).toBeCloseTo(1.5 * Math.PI);
    expect(reduceAnatomy(s, { type: "SET_ROTATION", radians: Number.NaN }).state.rotationY).toBe(0);
  });

  it("runs a full 5-question quiz with direct answers", () => {
    const store = createAnatomyStore();
    store.dispatch({ type: "QUIZ_START", seed: 1 });
    expect(store.state.quiz.order).toHaveLength(QUIZ_LENGTH);
    let expected = 0;
    for (let i = 0; i < QUIZ_LENGTH; i++) {
      const q = currentQuestion(store.state)!;
      const answer = i % 2 ? "pelvis" : q.expectedPart;
      if (answer === q.expectedPart) expected++;
      const fx = store.dispatch({ type: "QUIZ_ANSWER_DIRECT", part: answer });
      expect(fx[0]).toMatchObject({ type: "quiz_result" });
      store.dispatch({ type: "QUIZ_ASK_NEXT" });
    }
    expect(store.state.quiz.active).toBe(false);
    expect(store.state.quiz.index).toBe(5);
    expect(store.state.quiz.score).toBe(expected);
  });

  it("ignores answers while not awaiting and AI grades unless the gate is open", () => {
    const store = createAnatomyStore();
    expect(store.dispatch({ type: "QUIZ_ANSWER_DIRECT", part: "skull" })).toEqual([]);
    store.dispatch({ type: "QUIZ_START", seed: 7 });
    expect(store.dispatch({ type: "QUIZ_AI_GRADE", correct: true })).toEqual([]);
    expect(store.dispatch({ type: "QUIZ_ANSWER_UNCLEAR" })[0]).toMatchObject({ type: "quiz_ask_ai" });
    expect(store.dispatch({ type: "QUIZ_AI_GRADE", correct: true })[0]).toMatchObject({ type: "quiz_result", via: "ai", correct: true });
    expect(store.state.quiz.score).toBe(1);
    expect(store.dispatch({ type: "QUIZ_AI_GRADE", correct: true })).toEqual([]);
  });

  it("picks distinct seeded questions, structures not repeated when possible", () => {
    expect(pickQuizOrder(42)).toEqual(pickQuizOrder(42));
    const order = pickQuizOrder(42);
    expect(new Set(order).size).toBe(5);
    const parts = order.map((id) => QUIZ_BANK.find((q) => q.id === id)!.expectedPart);
    expect(new Set(parts).size).toBe(5);
  });

  it("describes the scene for the AI", () => {
    let s = reduceAnatomy(initAnatomyState(), { type: "DETACH_PART", part: "femur" }).state;
    s = reduceAnatomy(s, { type: "SET_LAYER_MODE", mode: "soft_focus" }).state;
    const lines = contextLines(s, (p) => p.toUpperCase());
    expect(lines.join(" ")).toContain("FEMUR");
    expect(lines.join(" ")).toContain("tendons and ligaments");
  });
});
