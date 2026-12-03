// Pure anatomy state: selection, detached parts, layer mode, focus view, rotation, and the quiz.
// No DOM, no clock, no randomness (the quiz order comes from a seed). Every change returns the
// next state plus a list of effects for the controllers to carry out.
import { FOCUS_VIEWS, FOCUS_VIEW_IDS, QUIZ_BANK, QUIZ_LENGTH, isPartId, type AnatomyPartId, type FocusViewId, type QuizQuestion } from "./bone-catalog.ts";

export type LayerMode = "all" | "soft_focus" | "bones_only";
export const LAYER_MODES: readonly LayerMode[] = ["all", "soft_focus", "bones_only"];
export const MAX_STREAK = 99;

export interface QuizState {
  active: boolean;
  /** Waiting for the student's answer to the current question. */
  awaiting: boolean;
  /** The AI may grade the current (unclear) answer. */
  aiMayGrade: boolean;
  order: string[];
  /** Questions answered so far (0..QUIZ_LENGTH). */
  index: number;
  score: number;
  streak: number;
  bestStreak: number;
  lastResult: null | { correct: boolean; expectedPart: AnatomyPartId };
}

export interface AnatomyState {
  selectedPart: AnatomyPartId | null;
  detached: AnatomyPartId[];
  layerMode: LayerMode;
  focusView: FocusViewId;
  rotationY: number;
  quiz: QuizState;
}

export type AnatomyAction =
  | { type: "SELECT_PART"; part: string }
  | { type: "CLEAR_SELECTION" }
  | { type: "DETACH_PART"; part: string }
  | { type: "ATTACH_PART"; part: string }
  | { type: "RESET_BODY" }
  | { type: "SET_LAYER_MODE"; mode: LayerMode }
  | { type: "SET_FOCUS_VIEW"; view: FocusViewId }
  | { type: "SET_ROTATION"; radians: number }
  | { type: "QUIZ_START"; seed: number }
  | { type: "QUIZ_ASK_NEXT" }
  | { type: "QUIZ_ANSWER_DIRECT"; part: string }
  | { type: "QUIZ_ANSWER_UNCLEAR" }
  | { type: "QUIZ_AI_GRADE"; correct: boolean }
  /** Swap the current question for a fresh one: no score, no streak change, no question used up. */
  | { type: "QUIZ_CHANGE"; seed: number }
  | { type: "QUIZ_STOP" };

export type AnatomyEffect =
  | { type: "highlight"; part: AnatomyPartId | null }
  | { type: "detach"; part: AnatomyPartId; slot: number }
  | { type: "attach"; part: AnatomyPartId }
  | { type: "attach_all"; parts: AnatomyPartId[] }
  | { type: "layer"; mode: LayerMode }
  | { type: "view"; view: FocusViewId }
  | { type: "rotate"; radians: number }
  | { type: "quiz_question"; question: QuizQuestion; number: number }
  | { type: "quiz_result"; correct: boolean; expectedPart: AnatomyPartId; question: QuizQuestion; via: "direct" | "ai" }
  | { type: "quiz_ask_ai"; question: QuizQuestion }
  /** The current question was swapped: reveal `reveal` (with its explanation), then ask `next`. */
  | { type: "quiz_changed"; reveal: QuizQuestion; next: QuizQuestion }
  /** No fresh question is left to swap in (the current one stays). */
  | { type: "quiz_change_denied"; question: QuizQuestion }
  | { type: "quiz_done"; score: number; total: number; bestStreak: number }
  | { type: "quiz_stopped" };

export interface Step { state: AnatomyState; effects: AnatomyEffect[] }

const QUIZ_IDLE: QuizState = { active: false, awaiting: false, aiMayGrade: false, order: [], index: 0, score: 0, streak: 0, bestStreak: 0, lastResult: null };

export function initAnatomyState(): AnatomyState {
  return { selectedPart: null, detached: [], layerMode: "all", focusView: "front", rotationY: 0, quiz: { ...QUIZ_IDLE, order: [] } };
}

const BANK = new Map(QUIZ_BANK.map((q) => [q.id, q]));
export const questionById = (id: string): QuizQuestion | undefined => BANK.get(id);
export const currentQuestion = (s: AnatomyState): QuizQuestion | undefined =>
  s.quiz.active ? questionById(s.quiz.order[s.quiz.index] ?? "") : undefined;

/** Seeded mulberry32 step (pure). */
function nextRandom(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

/**
 * `count` distinct question ids for a seed (deterministic). Questions about parts not picked yet
 * go first, so one round rarely asks about the same structure twice.
 */
export function pickQuizOrder(seed: number, bank: readonly QuizQuestion[] = QUIZ_BANK, count = QUIZ_LENGTH): string[] {
  const ids = bank.map((q) => q.id);
  let s = seed >>> 0;
  // Fisher-Yates shuffle
  for (let i = ids.length - 1; i > 0; i--) {
    let r: number;
    [r, s] = nextRandom(s);
    const j = Math.floor(r * (i + 1));
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  const partOf = new Map(bank.map((q) => [q.id, q.expectedPart]));
  const seen = new Set<string>();
  const fresh: string[] = [];
  const repeat: string[] = [];
  for (const id of ids) {
    const p = partOf.get(id)!;
    (seen.has(p) ? repeat : fresh).push(id);
    seen.add(p);
  }
  return [...fresh, ...repeat].slice(0, Math.min(count, ids.length));
}

/**
 * A question that is not in this round yet, chosen by seed: structures the round has not asked
 * about come first. Null when every question of the bank is already in the round. Pure.
 */
export function pickReplacement(order: readonly string[], seed: number, bank: readonly QuizQuestion[] = QUIZ_BANK): string | null {
  const inRound = new Set(order);
  const parts = new Set(order.map((id) => bank.find((b) => b.id === id)?.expectedPart));
  const fresh = bank.filter((b) => !inRound.has(b.id));
  if (!fresh.length) return null;
  const unseen = fresh.filter((b) => !parts.has(b.expectedPart));
  const pool = unseen.length ? unseen : fresh;
  const [r] = nextRandom(seed >>> 0);
  return pool[Math.floor(r * pool.length)]!.id;
}

const normRotation = (r: number): number => {
  if (!Number.isFinite(r)) return 0;
  const t = r % (Math.PI * 2);
  const u = t < 0 ? t + Math.PI * 2 : t;
  return u >= Math.PI * 2 ? 0 : u;               // -1e-17 + 2pi rounds up to 2pi
};

export function reduceAnatomy(state: AnatomyState, action: AnatomyAction): Step {
  const s = state;
  const q = s.quiz;
  const none = (): Step => ({ state: s, effects: [] });
  switch (action.type) {
    case "SELECT_PART": {
      if (!isPartId(action.part)) return none();
      return { state: { ...s, selectedPart: action.part }, effects: [{ type: "highlight", part: action.part }] };
    }
    case "CLEAR_SELECTION":
      if (s.selectedPart === null) return none();
      return { state: { ...s, selectedPart: null }, effects: [{ type: "highlight", part: null }] };
    case "DETACH_PART": {
      if (!isPartId(action.part) || s.detached.includes(action.part)) return none();
      return { state: { ...s, detached: [...s.detached, action.part] }, effects: [{ type: "detach", part: action.part, slot: s.detached.length }] };
    }
    case "ATTACH_PART": {
      if (!isPartId(action.part) || !s.detached.includes(action.part)) return none();
      return { state: { ...s, detached: s.detached.filter((p) => p !== action.part) }, effects: [{ type: "attach", part: action.part }] };
    }
    case "RESET_BODY":
      return { state: { ...s, detached: [] }, effects: s.detached.length ? [{ type: "attach_all", parts: s.detached }] : [] };
    case "SET_LAYER_MODE":
      if (!LAYER_MODES.includes(action.mode) || action.mode === s.layerMode) return none();
      return { state: { ...s, layerMode: action.mode }, effects: [{ type: "layer", mode: action.mode }] };
    case "SET_FOCUS_VIEW":
      if (!FOCUS_VIEW_IDS.includes(action.view)) return none();
      return { state: { ...s, focusView: action.view, rotationY: normRotation(FOCUS_VIEWS[action.view].rotationY) }, effects: [{ type: "view", view: action.view }] };
    case "SET_ROTATION": {
      const r = normRotation(action.radians);
      return { state: { ...s, rotationY: r }, effects: [{ type: "rotate", radians: r }] };
    }
    case "QUIZ_START": {
      const order = pickQuizOrder(action.seed);
      const first = questionById(order[0]!)!;
      return {
        state: { ...s, quiz: { ...QUIZ_IDLE, active: true, awaiting: true, order, bestStreak: q.bestStreak } },
        effects: [{ type: "quiz_question", question: first, number: 1 }],
      };
    }
    case "QUIZ_ASK_NEXT": {
      if (!q.active || q.awaiting) return none();
      if (q.index >= q.order.length) {
        return { state: { ...s, quiz: { ...q, active: false, awaiting: false, aiMayGrade: false } }, effects: [{ type: "quiz_done", score: q.score, total: q.order.length, bestStreak: q.bestStreak }] };
      }
      const next = questionById(q.order[q.index]!)!;
      return { state: { ...s, quiz: { ...q, awaiting: true, aiMayGrade: false } }, effects: [{ type: "quiz_question", question: next, number: q.index + 1 }] };
    }
    case "QUIZ_ANSWER_DIRECT": {
      const cur = currentQuestion(s);
      if (!q.active || !q.awaiting || !cur) return none();
      return grade(s, cur, action.part === cur.expectedPart, "direct");
    }
    case "QUIZ_ANSWER_UNCLEAR": {
      const cur = currentQuestion(s);
      if (!q.active || !q.awaiting || !cur) return none();
      return { state: { ...s, quiz: { ...q, aiMayGrade: true } }, effects: [{ type: "quiz_ask_ai", question: cur }] };
    }
    case "QUIZ_AI_GRADE": {
      const cur = currentQuestion(s);
      if (!q.active || !q.awaiting || !q.aiMayGrade || !cur) return none();
      return grade(s, cur, action.correct, "ai");
    }
    case "QUIZ_CHANGE": {
      const cur = currentQuestion(s);
      if (!q.active || !q.awaiting || !cur) return none();
      const nextId = pickReplacement(q.order, action.seed);
      const next = nextId ? questionById(nextId) : undefined;
      if (!next) return { state: s, effects: [{ type: "quiz_change_denied", question: cur }] };
      const order = q.order.slice();
      order[q.index] = next.id;
      // nothing is graded: score, streak and the number of questions stay as they were
      return { state: { ...s, quiz: { ...q, order, awaiting: false, aiMayGrade: false } }, effects: [{ type: "quiz_changed", reveal: cur, next }] };
    }
    case "QUIZ_STOP":
      if (!q.active) return none();
      return { state: { ...s, quiz: { ...q, active: false, awaiting: false, aiMayGrade: false } }, effects: [{ type: "quiz_stopped" }] };
  }
}

function grade(s: AnatomyState, question: QuizQuestion, correct: boolean, via: "direct" | "ai"): Step {
  const q = s.quiz;
  const streak = correct ? Math.min(MAX_STREAK, q.streak + 1) : 0;
  return {
    state: {
      ...s,
      quiz: {
        ...q, awaiting: false, aiMayGrade: false,
        index: q.index + 1,
        score: q.score + (correct ? 1 : 0),
        streak,
        bestStreak: Math.max(q.bestStreak, streak),
        lastResult: { correct, expectedPart: question.expectedPart },
      },
    },
    effects: [{ type: "quiz_result", correct, expectedPart: question.expectedPart, question, via }],
  };
}

export interface AnatomyStore {
  readonly state: AnatomyState;
  dispatch(action: AnatomyAction): AnatomyEffect[];
  /** Called after every dispatch that produced effects or changed state. */
  subscribe(fn: (state: AnatomyState, effects: AnatomyEffect[], action: AnatomyAction) => void): () => void;
}

/** A tiny container around the pure reducer (still no DOM and no clock). */
export function createAnatomyStore(initial: AnatomyState = initAnatomyState()): AnatomyStore {
  let state = initial;
  const subs = new Set<(s: AnatomyState, e: AnatomyEffect[], a: AnatomyAction) => void>();
  return {
    get state() { return state; },
    dispatch(action) {
      const step = reduceAnatomy(state, action);
      const changed = step.state !== state;
      state = step.state;
      if (changed || step.effects.length) for (const fn of [...subs]) fn(state, step.effects, action);
      return step.effects;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

/** Plain-English context lines for the AI about what the student sees right now. */
export function contextLines(s: AnatomyState, labels: (p: AnatomyPartId) => string): string[] {
  const lines = [`The student is looking at the ${s.focusView} view.`];
  if (s.selectedPart) lines.push(`The student last selected the ${labels(s.selectedPart)}.`);
  if (s.detached.length) lines.push(`Parts popped out of your body: ${s.detached.map(labels).join(", ")}.`);
  if (s.layerMode === "soft_focus") lines.push("Bones are faded so tendons and ligaments stand out.");
  if (s.layerMode === "bones_only") lines.push("Only the bones are shown.");
  return lines;
}
