// Pure keyword router for typed and spoken input: UI commands, quiz answers, and offline facts.
// Works with no AI at all; when AI is on, open questions go to the brain instead.
import { FOCUS_VIEWS, LINES, PARTS, PART_IDS, type AnatomyPartId, type FocusViewId } from "./bone-catalog.ts";
import type { LayerMode } from "./anatomy-store.ts";

export type UserIntent =
  | { kind: "view"; view: FocusViewId }
  | { kind: "layer"; mode: LayerMode }
  | { kind: "quiz_start" }
  | { kind: "quiz_stop" }
  /** During a quiz: "repeat the question" asks it again, word for word. */
  | { kind: "quiz_repeat" }
  /** During a quiz: "change the question" reveals the answer, then asks a new one (no marks lost). */
  | { kind: "quiz_change" }
  /** "Stop!", "be quiet": ends a quiz, or just cuts him off. */
  | { kind: "hush" }
  | { kind: "reset_body" }
  | { kind: "detach"; part: AnatomyPartId }
  | { kind: "tendon_vs_ligament" }
  | { kind: "bone_count" }
  | { kind: "medical" }
  | { kind: "part"; part: AnatomyPartId }
  | { kind: "unknown" };

export const normalize = (text: string): string =>
  ` ${text.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\- ]+/g, " ").replace(/\s+/g, " ").trim()} `;

const has = (t: string, phrase: string): boolean => t.includes(` ${phrase} `) || t.includes(` ${phrase}s `);
const any = (t: string, phrases: readonly string[]): boolean => phrases.some((p) => has(t, p));

const VIEW_WORDS: [FocusViewId, string[]][] = [
  ["back", ["back view", "turn around", "from behind", "rear view", "show your back", "show back"]],
  ["front", ["front view", "full front", "face me", "whole body", "full body", "reset view"]],
  ["knee", ["zoom knee", "zoom to knee", "zoom into knee", "show knee", "knee view", "knee joint view", "zoom to the knee", "show the knee"]],
  ["skull", ["zoom skull", "show skull", "skull view", "zoom to skull", "show the skull", "zoom to the skull", "zoom head", "show head"]],
  ["spine", ["zoom spine", "show spine", "spine view", "zoom to spine", "show the spine", "zoom to the spine"]],
  ["hand", ["zoom hand", "show hand", "hand view", "zoom to hand", "show the hand", "zoom to the hand"]],
  ["foot", ["zoom foot", "show foot", "foot view", "zoom to foot", "show the foot", "zoom to the foot", "show feet"]],
];

/** Every structure mentioned in the text, best (longest keyword) first. */
export function findParts(text: string): AnatomyPartId[] {
  const t = normalize(text);
  const scored: [AnatomyPartId, number][] = [];
  for (const id of PART_IDS) {
    let best = 0;
    for (const k of [PARTS[id].label.toLowerCase(), ...PARTS[id].keywords]) if (has(t, k)) best = Math.max(best, k.length);
    if (best) scored.push([id, best]);
  }
  return scored.sort((a, b) => b[1] - a[1] || PART_IDS.indexOf(a[0]) - PART_IDS.indexOf(b[0])).map(([id]) => id);
}

const REPEAT_BARE = ["repeat", "again", "pardon", "sorry", "what", "huh", "come again", "once more", "one more time"];
const REPEAT_PHRASES = ["repeat question", "repeat the question", "repeat that", "repeat it", "repeat please", "say it again", "say that again", "say again", "ask again", "ask it again", "ask me again", "again please", "what was the question", "what was that", "what did you say", "what is the question", "can you repeat", "could you repeat", "please repeat", "i didnt hear", "i didnt catch", "i missed that", "pardon me", "sorry what", "say the question again"];
const CHANGE_BARE = ["next", "skip", "pass", "change", "swap", "another", "different"];
const CHANGE_PHRASES = ["change question", "change the question", "change this question", "change it", "next question", "next one", "different question", "another question", "another one", "new question", "skip question", "skip the question", "skip this", "skip it", "give me another", "give me a different", "give me a new", "swap question", "swap the question", "i dont know", "dont know", "no idea", "not sure", "i have no idea", "too hard", "too difficult", "try another", "try a different", "ask me something else", "something else"];
/** Quiz-only voice and text commands: short phrases only, never a long question that merely contains a word. */
function quizRoute(t: string): "quiz_repeat" | "quiz_change" | null {
  const bare = t.trim().replace(/^(?:(?:please|ok|okay|hey|um|uh|dr bonez|doctor|bonez|can you|could you|will you|would you|just) )+/, "").replace(/(?: (?:please|dr bonez|doctor|bonez|thanks|thank you))+$/, "").trim();
  const words = bare ? bare.split(" ").length : 0;
  if (!words || words > 7) return null;
  if (REPEAT_BARE.includes(bare) || any(` ${bare} `, REPEAT_PHRASES)) return "quiz_repeat";
  if (CHANGE_BARE.includes(bare) || any(` ${bare} `, CHANGE_PHRASES)) return "quiz_change";
  return null;
}

const HUSH = ["stop", "stop it", "stop talking", "please stop", "be quiet", "quiet", "shut up", "shh", "shhh", "hush", "enough", "thats enough", "no more", "i give up", "pause"];
/** A short "stop!" style interruption (never a long question that merely contains "stop"). */
const isHush = (t: string): boolean => t.trim().split(" ").length <= 4 && any(t, HUSH);

/** `ctx.quiz`: a quiz is running, so "repeat" and "change the question" are commands, not chat. */
export function classifyUserInput(text: string, ctx: { quiz?: boolean } = {}): UserIntent {
  const t = normalize(text);
  if (t.trim() === "") return { kind: "unknown" };
  if (any(t, ["start quiz", "start the quiz", "quiz me", "begin quiz", "play quiz", "start a quiz", "take a quiz"])) return { kind: "quiz_start" };
  if (any(t, ["stop quiz", "stop the quiz", "end quiz", "end the quiz", "quit quiz", "cancel quiz", "no more quiz", "no more question",
    "stop asking", "stop the question", "stop quizzing", "end the question", "quit the quiz", "skip the quiz"])) return { kind: "quiz_stop" };
  if (ctx.quiz) { const q = quizRoute(t); if (q) return { kind: q }; }
  if (isHush(t)) return { kind: "hush" };
  if (any(t, ["put all back", "put everything back", "reassemble", "put it all back", "reset body", "put back all"])) return { kind: "reset_body" };
  if (any(t, ["x-ray", "xray", "x ray", "highlight tendons", "tendons and ligaments", "soft tissue", "show tendons", "show ligaments"])) return { kind: "layer", mode: "soft_focus" };
  if (any(t, ["bones only", "only bones", "just bones", "hide tendons", "hide muscles"])) return { kind: "layer", mode: "bones_only" };
  if (any(t, ["all layers", "normal view", "show everything", "show all layers", "show muscles"])) return { kind: "layer", mode: "all" };
  for (const [view, words] of VIEW_WORDS) if (any(t, words)) return { kind: "view", view };
  if (any(t, ["pop out", "detach", "take out", "pull out", "remove"])) {
    const p = findParts(text)[0];
    if (p) return { kind: "detach", part: p };
  }
  if (any(t, ["hurt", "hurts", "pain", "injury", "injured", "broke my", "broken", "sprain", "sprained", "doctor", "sick", "ache"])) return { kind: "medical" };
  const tendon = any(t, ["tendon"]);
  const ligament = any(t, ["ligament"]);
  if ((tendon && ligament) || any(t, ["difference between tendon", "difference between ligament"])) return { kind: "tendon_vs_ligament" };
  if (any(t, ["how many bones", "number of bones", "bones in the body", "bones do we have", "bones do i have", "total bones", "206"])) {
    const p = findParts(text).find((x) => x === "hand" || x === "foot" || x === "spine" || x === "skull" || x === "ribcage");
    return p ? { kind: "part", part: p } : { kind: "bone_count" };
  }
  const p = findParts(text)[0];
  if (p) return { kind: "part", part: p };
  if (tendon) return { kind: "part", part: "patellar_tendon" };
  if (ligament) return { kind: "part", part: "knee_ligament" };
  return { kind: "unknown" };
}

/** True when the text is a command the app handles itself (never sent to the AI). */
export const isCommand = (i: UserIntent): boolean =>
  i.kind === "view" || i.kind === "layer" || i.kind === "quiz_start" || i.kind === "quiz_stop" || i.kind === "quiz_repeat" || i.kind === "quiz_change" || i.kind === "hush" || i.kind === "reset_body" || i.kind === "detach";

/** The best offline reply for an intent. `n` rotates between a part's facts. */
export function offlineReply(i: UserIntent, n = 0): string {
  switch (i.kind) {
    case "part": { const f = PARTS[i.part].facts; return f[Math.abs(n) % f.length]!; }
    case "tendon_vs_ligament": return LINES.tendonVsLigament;
    case "bone_count": return LINES.boneCount;
    case "medical": return LINES.medical;
    case "view": return FOCUS_VIEWS[i.view].spoken;
    case "layer": return i.mode === "all" ? LINES.layerAll : i.mode === "soft_focus" ? LINES.layerSoft : LINES.layerBones;
    case "quiz_start": return LINES.quizStart;
    case "quiz_stop": return LINES.quizStopped;
    case "quiz_repeat": return LINES.quizRepeatAck;
    case "quiz_change": return LINES.quizChangeAck;
    case "hush": return LINES.hush;
    case "reset_body": return LINES.allBack;
    case "detach": return PARTS[i.part].detachQuip;
    case "unknown": return LINES.fallback;
  }
}

/**
 * Grade a typed or spoken quiz answer offline: "correct", "wrong" (a short answer naming another
 * structure), or "unclear" (a description, or nothing recognizable: the AI may grade it).
 */
export function gradeAnswer(text: string, expected: AnatomyPartId, accepted: readonly string[]): "correct" | "wrong" | "unclear" {
  const t = normalize(text);
  if (accepted.some((k) => has(t, k))) return "correct";
  const named = findParts(text);
  if (named.includes(expected)) return "correct";
  const words = t.trim().split(" ").filter((w) => !["the", "a", "an", "its", "it", "is", "my", "your"].includes(w)).length;
  return named.length && words <= 4 ? "wrong" : "unclear";
}
