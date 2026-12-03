// Talking to the Local Legend: handles text/mic negotiation, secret phrases, instant rage trigger
// words, AI event tags ([trust_up], [give_coins], [secret_solved], [tame_success], [provoke], [enrage]),
// and priority-queued slice-roast reactions with strict latency fallback budgets.
import type { ObjectHandle, Runtime } from "@inob/runtime";
import { LAVARS_RIDDLES, LEGENDS, TRUST, type StageId } from "./legend-roster.ts";
import { WEAPONS, type WeaponId } from "./bosses/schema.ts";
import {
  NEGOTIATION_EVENTS, currentLegend, rageWordMatched, riddleCorrect, secretMatched,
  type GameAction, type GameState, type NegotiationEvent,
} from "./game-engine.ts";
import { SpeechPriority, createSpeechQueue, type SpeechQueue } from "./speech-queue.ts";

export type ChipKind = "calm" | "deal" | "taunt";
export interface OfflineMatch { event: NegotiationEvent | null; line: string }

const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} `;
const WORDS: Record<ChipKind, string[]> = {
  calm: ["please", "sorry", "apologize", "apologise", "friend", "friends", "beautiful", "pretty", "lovely", "kind", "peace", "peaceful", "calm",
    "respect", "compliment", "gorgeous", "wise", "thank", "thanks", "hello", "hi", "gentle", "no harm", "lower my sword", "mean no harm", "shiny scales", "cute"],
  deal: ["deal", "coin", "coins", "offer", "trade", "tribute", "bargain", "pay", "gold", "negotiate", "treasure", "share", "access", "agreement"],
  taunt: ["stupid", "ugly", "die", "kill", "fight me", "weak", "loser", "hate", "idiot", "dumb", "slow", "destroy", "smash", "scrap", "coward"],
};
const count = (t: string, words: string[]) => words.filter((w) => t.includes(` ${w} `)).length;

export function matchOfflineNegotiation(stage: StageId, form: 1 | 2, text: string, turn = 0): OfflineMatch {
  const t = norm(text);
  const spec = LEGENDS[stage];
  const lines = spec.lines;
  if (rageWordMatched(stage, text)) return { event: "enrage", line: lines.enraged };
  if (secretMatched(stage, text)) return { event: "secret_solved", line: lines.secret };
  const taunt = count(t, WORDS.taunt), calm = count(t, WORDS.calm), deal = count(t, WORDS.deal);
  if (taunt && taunt >= calm) return { event: "provoke", line: form === 2 ? lines.taunt[0]! : lines.provoked };
  if (deal && deal >= calm) return { event: "give_coins", line: lines.deal[turn % lines.deal.length]! };
  if (calm) return { event: "trust_up", line: lines.calm[turn % lines.calm.length]! };
  return { event: null, line: lines.unknown };
}

export const chipLine = (stage: StageId, kind: ChipKind, form: 1 | 2, turn = 0): OfflineMatch => {
  const l = LEGENDS[stage].lines;
  if (kind === "taunt") return { event: "provoke", line: form === 2 ? l.taunt[0]! : l.provoked };
  if (kind === "deal") return { event: "give_coins", line: l.deal[turn % l.deal.length]! };
  return { event: "trust_up", line: l.calm[turn % l.calm.length]! };
};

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
  reactToSlice(weapon: WeaponId, damage: number, isWeakPoint: boolean): Promise<void>;
  riddle(): { question: string; choices: string[] } | null;
  dispose(): void;
}

const SLICE_ROAST_COOLDOWN_MS = 4500;
const TALK_AI_TIMEOUT_MS = 6500;
const ROAST_AI_TIMEOUT_MS = 1800;

export function createNegotiationController(d: NegotiationDeps): NegotiationController {
  let turn = 0;
  let lastRoastAt = 0;
  let roastIdx = 0;
  const queue = d.speechQueue ?? createSpeechQueue();

  const offTag = d.rt.on("ai_tag", (m) => {
    if (m.kind !== "event" || m.objectId !== d.active()?.id) return;
    if ((NEGOTIATION_EVENTS as readonly string[]).includes(m.value)) {
      d.dispatch({ type: "NEGOTIATE", event: m.value as NegotiationEvent, source: "ai" }, "ai");
    }
  });

  const offline = (m: OfflineMatch) => {
    d.speak(m.line, "Offline");
    if (m.event) d.dispatch({ type: "NEGOTIATE", event: m.event, source: "offline" }, "offline");
  };

  const contextFor = (s: GameState): string[] => {
    const l = currentLegend(s);
    const spec = LEGENDS[l.stage];
    const lines = [
      `${spec.actTitle} (${spec.actSubtitle}). Form ${l.form}, Phase ${l.phase}/3, enraged=${l.enraged}, status=${l.status}, HP=${l.hp}/${l.maxHp}.`,
      `Trust in player: ${l.trust}/100. Coins already given: ${l.totalCoinsAwarded}/200. Player coins: ${s.coins}, player HP: ${s.playerHp}.`,
      `Pacifist path: ${spec.task.hint} Secret phrase keywords: ${spec.secrets.keywords.join(", ")}. Award [event:secret_solved] and [event:give_coins] if they speak the secret peacefully.`,
      `Rage trigger words: ${spec.rageWords.join(", ")}. If the player uses any rage trigger word or mocks you harshly, emit [event:enrage] and roast them fiercely.`,
    ];
    if (spec.task.kind === "riddle") {
      lines.push(`Your volcanic riddle: ${LAVARS_RIDDLES[l.riddle % LAVARS_RIDDLES.length]!.question} Only use [event:tame_success] if they solve it.`);
    }
    if (l.trust < TRUST.AI_TAME) lines.push("Trust is not high enough for [event:tame_success] yet.");
    return lines;
  };

  const api: NegotiationController = {
    async talk(text) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain") return;
      const spec = LEGENDS[l.stage];

      // Deterministic enforcement for riddle, secret words, and rage words (works with AI on or off)
      if (spec.task.kind === "riddle" && l.status !== "tamed" && l.trust >= TRUST.TASK && riddleCorrect(l.riddle, text)) {
        d.dispatch({ type: "ANSWER_RIDDLE", text }, "ui");
        return;
      }
      const triggeredRage = rageWordMatched(l.stage, text);
      if (triggeredRage) d.dispatch({ type: "NEGOTIATE", event: "enrage", source: "offline" }, "offline");

      const matchedSecret = !triggeredRage && l.status !== "tamed" && secretMatched(l.stage, text);
      if (matchedSecret) d.dispatch({ type: "NEGOTIATE", event: "secret_solved", source: "offline" }, "offline");

      const obj = d.active();
      const sNow = d.state();
      const lNow = sNow.legends[l.stage];
      if (lNow.status === "tamed") { d.speak(spec.lines.tamed, "Offline"); return; }

      const fallbackSpeak = () => {
        if (triggeredRage) { d.speak(spec.lines.enraged, "Offline"); return; }
        if (matchedSecret) { d.speak(spec.lines.secret, "Offline"); return; }
        offline(matchOfflineNegotiation(lNow.stage, lNow.form, text, turn++));
      };

      if (obj && d.rt.features.ai && obj.hasAI) {
        let aiHandled = false;
        const status = await queue.enqueue({
          priority: SpeechPriority.USER_TURN,
          timeoutMs: TALK_AI_TIMEOUT_MS,
          onCancel: () => obj.cancelAI(),
          run: async (signal) => {
            d.setBusy?.(`${obj.name} is thinking...`);
            try {
              const res = await obj.askAI(text, { extraContext: contextFor(d.state()), events: [...NEGOTIATION_EVENTS] });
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

    async reactToSlice(weapon, damage, isWeakPoint) {
      const s = d.state();
      if (s.screen !== "playing") return;
      const l = currentLegend(s);
      if (l.status === "slain" || l.status === "tamed") return;
      const nowMs = Date.now();
      if (!isWeakPoint && nowMs - lastRoastAt < SLICE_ROAST_COOLDOWN_MS) return;
      const obj = d.active();
      if (obj?.isSpeaking || obj?.isThinking) return;
      lastRoastAt = nowMs;
      const spec = LEGENDS[l.stage];
      const roastLine = () => spec.lines.roasts[roastIdx++ % spec.lines.roasts.length] ?? spec.lines.hit[0]!;

      if (obj && d.rt.features.ai && obj.hasAI) {
        let aiHandled = false;
        const status = await queue.enqueue({
          priority: SpeechPriority.ROAST,
          timeoutMs: ROAST_AI_TIMEOUT_MS,
          onCancel: () => obj.cancelAI(),
          run: async (signal) => {
            const wName = WEAPONS[weapon].name;
            const prompt = isWeakPoint
              ? `The player just shattered your weak point with ${wName} for ${damage} damage! React dramatically in 1 short sentence (max 18 words) and mock their fighting style.`
              : `The player sliced you with ${wName} for ${damage} damage (HP ${l.hp}/${l.maxHp}, Phase ${l.phase}). Roast or taunt the player sharply in 1 short sentence (max 18 words).`;
            const res = await obj.askAI(prompt, { saveToHistory: false, events: [] });
            if (!signal.aborted && res.ok) aiHandled = true;
          },
        });
        if (aiHandled || status === "dropped" || status === "superseded") return;
      }
      d.speak(roastLine(), "Offline");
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
