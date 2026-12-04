// Talking to the Local Legend: free personality-based negotiation (+20 coins ONLY when genuinely happy,
// neutral/copycat conversation earns 0 coins, anger triggers combat), instant combat/movement context
// feeding, local combat roasts, and threshold-gated Gemini/LLM combat reactions (30 hits / 20 moves).
import type { ObjectHandle, Runtime } from "@inob/runtime";
import { COINS, LAVARS_RIDDLES, LEGENDS, TRUST, type StageId } from "./legend-roster.ts";
import { WEAPONS, type WeaponId } from "./bosses/schema.ts";
import {
  NEGOTIATION_EVENTS, currentLegend, rageWordMatched, riddleCorrect, secretMatched,
  type GameAction, type GameState, type NegotiationEvent,
} from "./game-engine.ts";
import { SpeechPriority, createSpeechQueue, type SpeechQueue } from "./speech-queue.ts";

export type ChipKind = "calm" | "deal" | "taunt";
export interface OfflineMatch { event: NegotiationEvent | null; line: string }

export const COMBAT_AI_HITS_THRESHOLD = 30;
export const COMBAT_AI_MOVES_THRESHOLD = 20;

const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} `;
const WORDS: Record<ChipKind | "happy", string[]> = {
  calm: ["please", "sorry", "apologize", "apologise", "friend", "friends", "peace", "peaceful", "calm",
    "respect", "thank", "thanks", "hello", "hi", "gentle", "no harm", "lower my sword", "mean no harm"],
  happy: ["beautiful", "pretty", "lovely", "gorgeous", "wise", "admire", "magnificent", "noble", "clever", "shiny scales", "brilliant", "tea", "honor"],
  deal: ["deal", "offer", "trade", "tribute", "bargain", "negotiate", "agreement", "ally", "truce"],
  taunt: ["stupid", "ugly", "die", "kill", "fight me", "weak", "loser", "hate", "idiot", "dumb", "slow", "destroy", "smash", "scrap", "coward"],
};
const count = (t: string, words: string[]) => words.filter((w) => t.includes(` ${w} `)).length;

export function matchOfflineNegotiation(stage: StageId, form: 1 | 2, text: string, turn = 0): OfflineMatch {
  const t = norm(text);
  const spec = LEGENDS[stage];
  const lines = spec.lines;
  if (rageWordMatched(stage, text)) return { event: "enrage", line: lines.enraged };
  if (secretMatched(stage, text)) return { event: "secret_solved", line: lines.secret };
  const taunt = count(t, WORDS.taunt);
  const calm = count(t, WORDS.calm);
  const happy = count(t, WORDS.happy);
  const deal = count(t, WORDS.deal);
  if (taunt && taunt >= calm + happy) return { event: "provoke", line: form === 2 ? lines.taunt[0]! : lines.provoked };
  // Neutral begging or plain small talk earns 0 coins; genuine charm or generous truce makes the legend happy (+20).
  if (happy >= 2 || (happy >= 1 && deal >= 1) || (deal >= 1 && calm >= 1)) {
    return { event: "give_coins", line: lines.deal[turn % lines.deal.length]! };
  }
  if (calm || happy) return { event: "trust_up", line: lines.calm[turn % lines.calm.length]! };
  return { event: null, line: lines.unknown };
}

export const chipLine = (stage: StageId, kind: ChipKind, form: 1 | 2, turn = 0): OfflineMatch => {
  const l = LEGENDS[stage].lines;
  if (kind === "taunt") return { event: "provoke", line: form === 2 ? l.taunt[0]! : l.provoked };
  if (kind === "deal") return { event: "give_coins", line: l.deal[turn % l.deal.length]! };
  return { event: "trust_up", line: l.calm[turn % l.calm.length]! };
};

export interface CombatNoteInput {
  kind: "slash" | "hit" | "dodge" | "duck" | "deflect" | "weak_point" | "weapon";
  detail: string;
  weapon?: WeaponId;
  damage?: number;
}

export interface NegotiationDeps {
  rt: Pick<Runtime, "on" | "features">;
  state: () => GameState;
  dispatch: (a: GameAction, source: "ai" | "offline" | "ui") => void;
  active: () => ObjectHandle | null;
  speak: (text: string, source: string) => void;
  setBusy?: (text: string | null) => void;
  speechQueue?: SpeechQueue;
}

export interface NegotiationController {
  talk(text: string): Promise<void>;
  chip(kind: ChipKind): void;
  answerRiddle(choice: string): void;
  noteCombat(ev: CombatNoteInput): void;
  reactToSlice(weapon: WeaponId, damage: number, isWeakPoint: boolean): Promise<void>;
  resetStage(): void;
  riddle(): { question: string; choices: string[] } | null;
  dispose(): void;
}

const SLICE_ROAST_COOLDOWN_MS = 5500;
const TALK_AI_TIMEOUT_MS = 25000;
const COMBAT_AI_TIMEOUT_MS = 12000;

export function createNegotiationController(d: NegotiationDeps): NegotiationController {
  let turn = 0;
  let lastRoastAt = 0;
  let roastIdx = 0;
  let combatHitsSinceAi = 0;
  let combatMovesSinceAi = 0;
  let totalCombatHits = 0;
  let totalCombatMoves = 0;
  let lastWeapon: WeaponId = "silver";
  const recentTalks = new Set<string>();
  const seenTagsPerRequest = new Map<string, Set<string>>();
  const queue = d.speechQueue ?? createSpeechQueue();

  const offTag = d.rt.on("ai_tag", (m) => {
    if (m.kind !== "event" || m.objectId !== d.active()?.id) return;
    if ((NEGOTIATION_EVENTS as readonly string[]).includes(m.value)) {
      let seen = seenTagsPerRequest.get(m.requestId);
      if (!seen) {
        if (seenTagsPerRequest.size > 32) {
          const oldest = seenTagsPerRequest.keys().next().value;
          if (oldest) seenTagsPerRequest.delete(oldest);
        }
        seen = new Set<string>();
        seenTagsPerRequest.set(m.requestId, seen);
      }
      if (seen.has(m.value)) return;
      seen.add(m.value);
      d.dispatch({ type: "NEGOTIATE", event: m.value as NegotiationEvent, source: "ai" }, "ai");
    }
  });

  const offline = (m: OfflineMatch) => {
    d.speak(m.line, "Offline");
    if (m.event) d.dispatch({ type: "NEGOTIATE", event: m.event, source: "offline" }, "offline");
  };

  const combatSummary = () =>
    `Recent combat since last reply: ${combatHitsSinceAi} slashes/hits (${totalCombatHits} total), ${combatMovesSinceAi} dodges/ducks (${totalCombatMoves} total), active sword: ${WEAPONS[lastWeapon].name}.`;

  const contextFor = (s: GameState, userText: string): string[] => {
    const l = currentLegend(s);
    const spec = LEGENDS[l.stage];
    const clean = norm(userText).trim();
    const repeated = clean.length > 0 && recentTalks.has(clean);
    const lines = [
      `${spec.actTitle} (${spec.actSubtitle}). Form ${l.form}, Phase ${l.phase}/3, enraged=${l.enraged}, status=${l.status}, HP=${l.hp}/${l.maxHp}.`,
      `Trust in player: ${l.trust}/100. Coins awarded here: ${l.totalCoinsAwarded}/${COINS.PER_LEGEND}. Player coins: ${s.coins}/${COINS.WIN}, player HP: ${s.playerHp}.`,
      combatSummary(),
      `Freedom rule: respond naturally in character to what the player just said (do not fall back to canned lines). ${
        l.totalCoinsAwarded >= COINS.PER_LEGEND
          ? `Realm coin cap (${COINS.PER_LEGEND}/${COINS.PER_LEGEND}) is already reached — keep conversing genuinely without emitting [event:give_coins].`
          : `ONLY emit [event:give_coins] (+20 coins) if you feel genuinely happy, delighted, or impressed. Do NOT emit [event:give_coins] for neutral talk, generic greetings, coin begging, or imitating/repeating words.${repeated ? " Note: the player just repeated/imitated an earlier phrase — do NOT reward coins." : ""}`
      }`,
      `If you feel angry, mocked, insulted, or provoked (keywords or rude attitude), ALWAYS emit [action:Taunt] with [event:provoke] or [event:enrage] to turn hostile and attack!`,
      `Pacifist secret clues: ${spec.secrets.keywords.join(", ")}.`,
    ];
    if (l.status === "tamed") {
      lines.push("Status note: you are currently TAMED / friendly allies. Chat genuinely in character! If the player insults, mocks, threatens, or betrays you, emit [action:Taunt] with [event:provoke] or [event:enrage] to attack at 2x betrayal rage.");
    } else if (l.pacifiedOnce && l.status === "neutral") {
      lines.push("Status note: you recently calmed down and spared the player. If they insult, mock, or threaten you now, emit [action:Taunt] with [event:provoke] or [event:enrage] to attack at 2x betrayal rage.");
    } else if (l.status === "hostile") {
      lines.push("Status note: you are currently hostile and attacking. Stay fierce in character unless genuinely moved ([event:trust_up] or [event:give_coins]).");
    }
    if (spec.task.kind === "riddle" && l.status !== "tamed") {
      lines.push(`Your volcanic riddle: ${LAVARS_RIDDLES[l.riddle % LAVARS_RIDDLES.length]!.question} Only emit [event:tame_success] if they answer correctly.`);
    }
    if (l.status !== "tamed" && l.trust < TRUST.AI_TAME) lines.push("Trust is not high enough for [event:tame_success] yet.");
    return lines;
  };

  const triggerCombatAi = async (obj: ObjectHandle, s: GameState, prompt: string): Promise<void> => {
    if (!d.rt.features.ai || !obj.hasAI) return;
    let handled = false;
    const status = await queue.enqueue({
      priority: SpeechPriority.ROAST,
      timeoutMs: COMBAT_AI_TIMEOUT_MS,
      onCancel: () => obj.cancelAI(),
      run: async (signal) => {
        const res = await obj.askAI(prompt, {
          extraContext: [combatSummary(), `HP=${currentLegend(s).hp}/${currentLegend(s).maxHp}, status=${currentLegend(s).status}.`],
          saveToHistory: true,
          events: ["provoke", "enrage"],
        });
        if (!signal.aborted && res.ok) handled = true;
      },
    });
    if (!handled && status !== "dropped" && status !== "superseded") {
      const l = currentLegend(s);
      const spec = LEGENDS[l.stage];
      d.speak(spec.lines.roasts[roastIdx++ % spec.lines.roasts.length] ?? spec.lines.hit[0]!, "Offline");
    }
  };

  const api: NegotiationController = {
    async talk(text) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain") return;
      const spec = LEGENDS[l.stage];

      const obj = d.active();
      const aiOn = !!(obj && d.rt.features.ai && obj.hasAI);
      const evSource: "ai" | "offline" = aiOn ? "ai" : "offline";

      if (spec.task.kind === "riddle" && l.status !== "tamed" && l.trust >= TRUST.TASK && riddleCorrect(l.riddle, text)) {
        d.dispatch({ type: "ANSWER_RIDDLE", text }, "ui");
        return;
      }
      const triggeredRage = rageWordMatched(l.stage, text);
      if (triggeredRage) d.dispatch({ type: "NEGOTIATE", event: "enrage", source: evSource }, evSource);

      const matchedSecret = !triggeredRage && l.status !== "tamed" && secretMatched(l.stage, text);
      if (matchedSecret) d.dispatch({ type: "NEGOTIATE", event: "secret_solved", source: evSource }, evSource);

      const sNow = d.state();
      const lNow = sNow.legends[l.stage];

      const clean = norm(text).trim();
      const repeated = clean.length > 0 && recentTalks.has(clean);
      const ctxLines = contextFor(sNow, text);
      if (clean) {
        recentTalks.add(clean);
        if (recentTalks.size > 16) {
          const first = recentTalks.values().next().value;
          if (first) recentTalks.delete(first);
        }
      }

      const fallbackSpeak = () => {
        if (triggeredRage) { d.speak(spec.lines.enraged, "Offline"); return; }
        if (matchedSecret) { d.speak(spec.lines.secret, "Offline"); return; }
        if (lNow.status === "tamed") {
          const m = matchOfflineNegotiation(lNow.stage, lNow.form, text, turn++);
          if (m.event) offline(m);
          else d.speak(spec.lines.tamed, "Offline");
          return;
        }
        if (repeated) { d.speak(spec.lines.unknown, "Offline"); return; }
        offline(matchOfflineNegotiation(lNow.stage, lNow.form, text, turn++));
      };

      if (aiOn && obj) {
        let aiHandled = false;
        const status = await queue.enqueue({
          priority: SpeechPriority.USER_TURN,
          timeoutMs: TALK_AI_TIMEOUT_MS,
          onCancel: () => obj.cancelAI(),
          run: async (signal) => {
            d.setBusy?.(`${obj.name} is thinking...`);
            try {
              const res = await obj.askAI(text, { extraContext: ctxLines, events: [...NEGOTIATION_EVENTS] });
              if (!signal.aborted && (res.ok || res.code === "aborted")) aiHandled = true;
            } finally {
              d.setBusy?.(null);
            }
          },
        });
        if (aiHandled || status === "superseded") return;
      }
      fallbackSpeak();
    },

    noteCombat(ev) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain" || l.status === "tamed") return;
      if (ev.weapon) lastWeapon = ev.weapon;
      const obj = d.active();
      if (ev.kind === "slash" || ev.kind === "hit" || ev.kind === "deflect" || ev.kind === "weak_point") {
        combatHitsSinceAi++;
        totalCombatHits++;
      } else if (ev.kind === "dodge" || ev.kind === "duck") {
        combatMovesSinceAi++;
        totalCombatMoves++;
      }
      obj?.addContext(`Combat action: ${ev.detail} (hits_window=${combatHitsSinceAi}/${COMBAT_AI_HITS_THRESHOLD}, dodges_window=${combatMovesSinceAi}/${COMBAT_AI_MOVES_THRESHOLD})`);

      if (!obj || obj.isThinking || obj.isSpeaking) return;
      const hitMilestone = combatHitsSinceAi >= COMBAT_AI_HITS_THRESHOLD;
      const moveMilestone = combatMovesSinceAi >= COMBAT_AI_MOVES_THRESHOLD;
      if (hitMilestone || moveMilestone) {
        const hits = combatHitsSinceAi;
        const moves = combatMovesSinceAi;
        combatHitsSinceAi = 0;
        combatMovesSinceAi = 0;
        lastRoastAt = Date.now();
        const prompt = hitMilestone
          ? `The player just unleashed ${hits} aggressive sword strikes against you (${ev.detail}). React dramatically in 1 short sentence based on your personality.`
          : `The player has dodged/ducked ${moves} times smoothly (${ev.detail}). Comment or taunt them in 1 short sentence based on your personality.`;
        void triggerCombatAi(obj, s, prompt);
      }
    },

    async reactToSlice(weapon, damage, isWeakPoint) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain" || l.status === "tamed") return;
      const wName = WEAPONS[weapon].name;
      api.noteCombat({
        kind: isWeakPoint ? "weak_point" : "hit",
        weapon,
        damage,
        detail: isWeakPoint ? `shattered weak point with ${wName} (-${damage} HP)` : `sliced with ${wName} (-${damage} HP)`,
      });

      const nowMs = Date.now();
      if (!isWeakPoint && nowMs - lastRoastAt < SLICE_ROAST_COOLDOWN_MS) return;
      const obj = d.active();
      if (obj?.isSpeaking || obj?.isThinking) return;
      lastRoastAt = nowMs;
      const spec = LEGENDS[l.stage];
      const roastLine = spec.lines.roasts[roastIdx++ % spec.lines.roasts.length] ?? spec.lines.hit[0]!;
      d.speak(roastLine, "Offline");
    },

    resetStage() {
      turn = 0;
      lastRoastAt = 0;
      combatHitsSinceAi = 0;
      combatMovesSinceAi = 0;
      totalCombatHits = 0;
      totalCombatMoves = 0;
      lastWeapon = "silver";
      recentTalks.clear();
      seenTagsPerRequest.clear();
      queue.cancelAll();
    },

    chip(kind) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain" || l.status === "tamed") return;
      offline(chipLine(l.stage, kind, l.form, turn++));
    },

    answerRiddle(choice) { d.dispatch({ type: "ANSWER_RIDDLE", text: choice }, "ui"); },

    riddle() {
      const l = currentLegend(d.state());
      if (LEGENDS[l.stage].task.kind !== "riddle" || l.status === "tamed" || l.status === "slain" || l.trust < TRUST.TASK) return null;
      const r = LAVARS_RIDDLES[l.riddle % LAVARS_RIDDLES.length]!;
      return { question: r.question, choices: r.choices };
    },

    dispose() { offTag(); queue.cancelAll(); },
  };
  return api;
}
