import { describe, expect, it } from "vitest";
import { HeadlessRenderer } from "@inob/runtime";
import { createAnatomyStore, currentQuestion } from "../src/anatomy-store.ts";
import { createQuizController } from "../src/quiz-controller.ts";
import { OBJECT_ID } from "../src/scene-controller.ts";
import { harness, run } from "./helpers.ts";

async function boot(opts: { ai?: boolean; fail?: boolean } = {}) {
  const h = harness(opts);
  const obj = await h.rt.addObject(OBJECT_ID);
  const store = createAnatomyStore();
  const said: string[] = [];
  h.rt.on("subtitle", (m) => said.push(m.text));
  const shown: string[] = [];
  const quiz = createQuizController({ store, rt: h.rt, obj, clock: h.clock, showAnswer: (p) => shown.push(p) });
  return { ...h, h, obj, store, quiz, said, shown, render: obj.render as HeadlessRenderer };
}

describe("quiz controller", () => {
  it("plays a full seeded 5-question round offline, paced by speech", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(1);
    await run(t.clock, 400);
    expect(t.said.some((s) => s.startsWith("Question 1."))).toBe(true);
    for (let i = 0; i < 5; i++) {
      const q = currentQuestion(t.store.state)!;
      expect(t.store.state.quiz.awaiting).toBe(true);
      expect(t.quiz.answerPart(i === 2 ? "skull" : q.expectedPart) || q.expectedPart === "skull").toBe(true);
      await run(t.clock, 3000);
    }
    const q = t.store.state.quiz;
    expect(q.active).toBe(false);
    expect(q.index).toBe(5);
    expect(q.score).toBeGreaterThanOrEqual(4);
    expect(t.said.some((s) => s.startsWith("Quiz over!"))).toBe(true);
    const plays = t.render.calls.filter((c) => c.op === "play").map((c) => c.args[0]);
    expect(plays).toContain("Cheer");
    expect(t.sounds.some((u) => u.endsWith("correct.wav"))).toBe(true);
    expect(t.h.llmCalls).toBe(0);
  });

  it("a wrong click shows the right part and speaks the tip", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(3);
    await run(t.clock, 400);
    const q = currentQuestion(t.store.state)!;
    t.quiz.answerPart(q.expectedPart === "pelvis" ? "skull" : "pelvis");
    await run(t.clock, 400);
    expect(t.shown).toEqual([q.expectedPart]);
    expect(t.said.some((s) => s.includes(q.offlineTip.split(".")[0]!))).toBe(true);
    expect(t.render.calls.some((c) => c.op === "play" && c.args[0] === "Oops")).toBe(true);
    expect(t.store.state.quiz.streak).toBe(0);
  });

  it("typed answers: keywords grade directly; unclear answers stay put when AI is off", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(5);
    await run(t.clock, 400);
    const q = currentQuestion(t.store.state)!;
    const a1 = t.quiz.answerText("hmm something bendy");
    await run(t.clock, 3000);
    await a1;
    expect(t.store.state.quiz.index).toBe(0);
    expect(t.said.some((s) => s.startsWith("Hmm, I did not catch"))).toBe(true);
    const a2 = t.quiz.answerText(q.acceptedKeywords[0]!);
    await run(t.clock, 100);
    await a2;
    expect(t.store.state.quiz.score).toBe(1);
  });

  it("unclear answers with AI on are graded by a validated [event:] tag", async () => {
    const t = await boot({ ai: true });
    t.quiz.start(9);
    await run(t.clock, 400);
    t.replies.push("[event:answer_correct] Bone-afide genius!");
    const p = t.quiz.answerText("the stretchy bit that lets me jump high");
    await run(t.clock, 4000);
    await p;
    await run(t.clock, 2000);
    expect(t.h.llmCalls).toBe(1);
    expect(t.store.state.quiz.score).toBe(1);
    expect(t.store.state.quiz.index).toBe(1);
    expect(t.said.some((s) => s.startsWith("Question 2."))).toBe(true);
  });

  it("an AI failure never grades: the question stays open", async () => {
    const t = await boot({ ai: true, fail: true });
    t.quiz.start(11);
    await run(t.clock, 400);
    const a = t.quiz.answerText("the stretchy bit that lets me jump high");
    await run(t.clock, 3000);
    await a;
    expect(t.store.state.quiz.index).toBe(0);
    expect(t.store.state.quiz.awaiting).toBe(true);
    expect(t.said.some((s) => s.startsWith("Hmm, I did not catch"))).toBe(true);
  });

  it("pause freezes the round and resume continues it", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(2);
    t.rt.pause();
    await run(t.clock, 2000);
    const before = t.said.length;
    t.rt.resume();
    await run(t.clock, 2000);
    expect(t.said.length).toBeGreaterThan(before);
    expect(t.store.state.quiz.awaiting).toBe(true);
  });
  it("repeat asks the very same question again, word for word", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(1);
    await run(t.clock, 3000);
    const q = currentQuestion(t.store.state)!;
    // everything said from "Question 1." on is the question (subtitles arrive one sentence at a time)
    const spoken = () => t.said.slice(t.said.findIndex((s) => s.startsWith("Question 1.")));
    const original = spoken().join(" ");
    expect(original).toContain(q.prompt.split(".")[0]!);
    const before = t.said.length;
    expect(t.quiz.repeat()).toBe(true);
    await run(t.clock, 3000);
    expect(t.said.slice(before).join(" ")).toBe(original);
    const s = t.store.state.quiz;
    expect([s.index, s.score, s.awaiting]).toEqual([0, 0, true]);
    expect(currentQuestion(t.store.state)!.id).toBe(q.id);
  });  it("change reveals the answer with its explanation first, then asks a new question, no marks lost", async () => {
    const t = await boot({ ai: false });
    t.quiz.start(1);
    await run(t.clock, 3000);
    // earn a point first so there is something that must not be lost
    const first = currentQuestion(t.store.state)!;
    t.quiz.answerPart(first.expectedPart);
    await run(t.clock, 4000);
    const old = currentQuestion(t.store.state)!;
    expect(t.store.state.quiz.score).toBe(1);
    t.shown.length = 0;
    const heard = t.said.length;
    expect(t.quiz.change(77)).toBe(true);
    await run(t.clock, 6000);
    const after = t.store.state.quiz;
    const now = currentQuestion(t.store.state)!;
    expect(now.id).not.toBe(old.id);
    expect(after.score).toBe(1);
    expect(after.streak).toBe(1);
    expect(after.index).toBe(1);
    expect(after.order).toHaveLength(5);
    expect(after.awaiting).toBe(true);
    expect(t.shown).toEqual([old.expectedPart]);                       // the answer is shown on the model
    const lines = t.said.slice(heard);
    const reveal = lines.findIndex((s) => s.includes(old.offlineTip.split(".")[0]!));
    const fresh = lines.findIndex((s) => s.includes(now.prompt.slice(0, 25)));
    expect(reveal).toBeGreaterThanOrEqual(0);                          // explanation first...
    expect(fresh).toBeGreaterThan(reveal);                             // ...then the new question
    expect(lines.some((s) => s.includes("no marks lost"))).toBe(true);
    expect(lines[fresh]).toContain("Question 2.");
  });
  it("repeat and change do nothing when no question is open", async () => {
    const t = await boot({ ai: false });
    expect(t.quiz.repeat()).toBe(false);
    expect(t.quiz.change(1)).toBe(false);
    t.quiz.start(1);
    await run(t.clock, 3000);
    t.quiz.answerPart(currentQuestion(t.store.state)!.expectedPart);   // now giving feedback: not awaiting
    expect(t.quiz.change(1)).toBe(false);
    expect(t.quiz.repeat()).toBe(false);
  });
});