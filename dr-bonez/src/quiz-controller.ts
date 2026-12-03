// Quiz rounds: seeded questions, speech-paced flow, direct grading in TypeScript, and AI grading
// (validated [event:answer_correct|answer_wrong] tags) only for unclear typed or spoken answers.
import type { Clock, ObjectHandle, Runtime } from "@inob/runtime";
import { LINES, PARTS, anatomyKnowledge, labelOf, type AnatomyPartId, type QuizQuestion } from "./bone-catalog.ts";
import { currentQuestion, type AnatomyEffect, type AnatomyStore } from "./anatomy-store.ts";
import { findParts, gradeAnswer } from "./offline-matcher.ts";

export const GRADE_EVENTS = ["answer_correct", "answer_wrong"] as const;
/** Never wait longer than this for one line to finish before moving on. */
export const SPEECH_CAP_MS = 15_000;
/** Pause after feedback before the next question. */
export const NEXT_DELAY_MS = 600;

export interface QuizDeps {
  store: AnatomyStore;
  rt: Pick<Runtime, "on" | "features">;
  obj: Pick<ObjectHandle, "say" | "play" | "playSound" | "askAI" | "id" | "cancelAI" | "isSpeaking">;
  clock: Clock;
  /** Highlight the right answer on the model (and optionally frame it). */
  showAnswer?: (part: AnatomyPartId) => void;
  /** Label the bubble's source pill. */
  setSource?: (source: string) => void;
  /** Called on every quiz status change (for the HUD). */
  onStatus?: (text: string) => void;
}

export interface QuizController {
  start(seed: number): void;
  stop(): void;
  /** Ask the current question again, word for word. False when there is no open question. */
  repeat(): boolean;
  /**
   * Swap the current question: he reveals the answer with its explanation (nothing is graded, no
   * marks are lost, the round keeps its length), then asks a fresh one. False when not possible now.
   */
  change(seed: number): boolean;
  /** A part clicked on the model or picked in the directory. Returns true when it was taken as an answer. */
  answerPart(part: AnatomyPartId): boolean;
  /** Typed or spoken answer. Returns true when the quiz handled it. */
  answerText(text: string): Promise<boolean>;
  readonly busy: boolean;
  dispose(): void;
}

export function createQuizController(d: QuizDeps): QuizController {
  let correctIdx = 0;
  let busy = false;
  let round = 0;                        // bumps on start/stop so stale async steps do nothing

  const capped = (p: Promise<void>): Promise<void> => new Promise<void>((res) => {
    let done = false;
    const h = d.clock.setTimeout(() => { if (!done) { done = true; res(); } }, SPEECH_CAP_MS);
    void p.finally(() => { if (!done) { done = true; d.clock.clearTimeout(h); res(); } });
  });
  const wait = (ms: number) => new Promise<void>((res) => { d.clock.setTimeout(res, ms); });
  const say = (text: string, source: string) => { d.setSource?.(source); return capped(d.obj.say(text)); };
  const status = () => {
    const q = d.store.state.quiz;
    d.onStatus?.(q.active ? `Question ${Math.min(q.index + 1, q.order.length)} of ${q.order.length} · Score ${q.score} · Streak ${q.streak}` : "");
  };

  const ask = async (question: QuizQuestion, n: number, r: number, intro?: string) => {
    if (intro) await say(intro, "Quiz");
    if (r !== round) return;
    status();
    await say(`Question ${n}. ${question.prompt}`, "Quiz");
  };

  const result = async (correct: boolean, expected: AnatomyPartId, question: QuizQuestion, via: "direct" | "ai", r: number) => {
    busy = true;
    status();
    if (correct) {
      d.obj.play("Cheer");
      d.obj.playSound("correct");
      if (via === "direct") await say(LINES.correct[correctIdx++ % LINES.correct.length]!, "Quiz");
    } else {
      d.obj.play("Oops");
      d.obj.playSound("wrong");
      d.showAnswer?.(expected);
      if (via === "direct") await say(`${LINES.wrong} ${question.offlineTip}`, "Quiz");
    }
    if (r !== round || via === "ai") return;      // an AI grade moves on once its reply is spoken
    await next(r);
  };
  const next = async (r: number) => {
    await wait(NEXT_DELAY_MS);
    busy = false;
    if (r === round) d.store.dispatch({ type: "QUIZ_ASK_NEXT" });
  };
  /** The student swapped the question: show and explain the answer, then move on. Nothing is graded. */
  const changed = async (reveal: QuizQuestion, r: number) => {
    busy = true;
    status();
    d.obj.play("Nod");
    d.showAnswer?.(reveal.expectedPart);
    await say(LINES.quizChange(labelOf(reveal.expectedPart), reveal.offlineTip), "Quiz");
    if (r !== round) return;
    await next(r);
  };
  /** Resolves when this object stops speaking (capped). */
  const speechDone = (): Promise<void> => capped(new Promise<void>((res) => {
    if (!d.obj.isSpeaking) { res(); return; }
    const off = d.rt.on("speech_end", (m) => { if (m.objectId === d.obj.id && m.kind === "reply") { off(); res(); } });
  }));

  const unsubscribe = d.store.subscribe((_s, effects) => {
    for (const e of effects) void handle(e);
  });
  let pendingIntro: string | undefined;
  async function handle(e: AnatomyEffect): Promise<void> {
    const r = round;
    switch (e.type) {
      case "quiz_question": { const intro = pendingIntro; pendingIntro = undefined; await ask(e.question, e.number, r, intro); break; }
      case "quiz_result": await result(e.correct, e.expectedPart, e.question, e.via, r); break;
      case "quiz_changed": await changed(e.reveal, r); break;
      case "quiz_change_denied": await say(LINES.quizNoFresh, "Quiz"); break;
      case "quiz_done":
        d.onStatus?.("");
        d.obj.play(e.score >= 4 ? "Dab" : "Cheer");
        d.obj.playSound("bell");
        await say(LINES.quizDone(e.score, e.total), "Quiz");
        break;
      case "quiz_stopped": d.onStatus?.(""); await say(LINES.quizStopped, "Quiz"); break;
      default: break;
    }
  }

  // AI grading: only validated event tags from this object's reply, only while the store allows it.
  const offTag = d.rt.on("ai_tag", (m) => {
    if (m.objectId !== d.obj.id || m.kind !== "event") return;
    const q = d.store.state.quiz;
    if (!q.active || !q.awaiting || !q.aiMayGrade) return;
    if (m.value === "answer_correct") d.store.dispatch({ type: "QUIZ_AI_GRADE", correct: true });
    else if (m.value === "answer_wrong") d.store.dispatch({ type: "QUIZ_AI_GRADE", correct: false });
  });

  return {
    get busy() { return busy; },
    start(seed) {
      round++;
      busy = false;
      d.obj.cancelAI();
      pendingIntro = LINES.quizStart;
      d.store.dispatch({ type: "QUIZ_START", seed });
    },
    stop() {
      round++;
      busy = false;
      // cut off a question or an AI grade mid-sentence; the "quiz stopped" line interrupts the rest
      if (d.store.state.quiz.active) d.obj.cancelAI();
      d.store.dispatch({ type: "QUIZ_STOP" });
    },
    repeat() {
      const s = d.store.state;
      const q = currentQuestion(s);
      if (!s.quiz.active || !s.quiz.awaiting || busy || !q) return false;
      d.obj.cancelAI();
      status();
      void say(`Question ${s.quiz.index + 1}. ${q.prompt}`, "Quiz");     // the same words again; cuts off whatever he is saying
      return true;
    },
    change(seed) {
      const s = d.store.state;
      if (!s.quiz.active || !s.quiz.awaiting || busy) return false;
      d.obj.cancelAI();
      d.store.dispatch({ type: "QUIZ_CHANGE", seed });
      return true;
    },
    answerPart(part) {
      const q = d.store.state.quiz;
      if (!q.active || !q.awaiting || busy) return false;
      d.store.dispatch({ type: "QUIZ_ANSWER_DIRECT", part });
      return true;
    },
    async answerText(text) {
      const s = d.store.state;
      const question = currentQuestion(s);
      if (!s.quiz.active || !s.quiz.awaiting || busy || !question) return false;
      const g = gradeAnswer(text, question.expectedPart, question.acceptedKeywords);
      if (g === "correct") { d.store.dispatch({ type: "QUIZ_ANSWER_DIRECT", part: question.expectedPart }); return true; }
      if (g === "wrong" || !d.rt.features.ai) {
        if (g === "wrong") d.store.dispatch({ type: "QUIZ_ANSWER_DIRECT", part: findParts(text)[0]! });
        else await say(LINES.unclear, "Quiz");
        return true;
      }
      // Unclear paraphrase with AI on: let the brain grade it, within the store's gate.
      d.store.dispatch({ type: "QUIZ_ANSWER_UNCLEAR" });
      const r = round;
      busy = true;
      d.setSource?.("AI");
      const res = await d.obj.askAI(text, {
        events: [...GRADE_EVENTS],
        instruction: `Grade the student's quiz answer. The expected structure is the ${PARTS[question.expectedPart].label} [part:${question.expectedPart}]. The question was: ${question.prompt} Start your reply with exactly one of [event:answer_correct] or [event:answer_wrong].`,
        extraContext: [`Quiz question ${s.quiz.index + 1} of ${s.quiz.order.length}.`, ...anatomyKnowledge([question.expectedPart])],
        saveToHistory: false,
      });
      if (r !== round) return true;
      const after = d.store.state.quiz;
      if (after.awaiting) {
        // No grade came back (AI failed or skipped the tag): stay on this question.
        busy = false;
        if (!res.ok) await say(LINES.unclear, "Quiz");
        return true;
      }
      await speechDone();
      if (r === round) await next(r);
      return true;
    },
    dispose() { unsubscribe(); offTag(); round++; },
  };
}
