import { describe, expect, it } from "vitest";
import { COINS, LAVARS_RIDDLES, LEGENDS } from "../src/legend-roster.ts";
import { currentLegend, initGameState, stepGame, type GameAction, type GameState } from "../src/game-engine.ts";
import {
  COMBAT_AI_HITS_THRESHOLD, COMBAT_AI_MOVES_THRESHOLD, chipLine, createNegotiationController, matchOfflineNegotiation,
} from "../src/negotiation-controller.ts";
import { harness, run } from "./helpers.ts";

async function setup(opts: { ai?: boolean; fail?: boolean } = {}) {
  const h = harness(opts);
  let state: GameState = stepGame(initGameState(1), { type: "START" }).state;
  const sources: string[] = [];
  const said: string[] = [];
  h.rt.on("subtitle", (m) => said.push(m.text));
  let active = await h.rt.addObject("viper");
  const dispatch = (a: GameAction, source: string) => { sources.push(source); state = stepGame(state, a).state; };
  const nego = createNegotiationController({
    rt: h.rt, state: () => state, dispatch, active: () => active,
    speak: (t) => { void active.say(t); },
  });
  return {
    h, nego, said, sources, dispatch, get state() { return state; },
    async go(stage: "forest" | "lava" | "tech") { state = stepGame(state, { type: "SWITCH_STAGE", stage }).state; active = await h.rt.addObject(currentLegend(state).activeObjectId); },
  };
}

describe("offline negotiation", () => {
  it("neutral begging gives 0 coins; genuine delight/truce gives coins; secrets & rage words respond appropriately", () => {
    expect(matchOfflineNegotiation("forest", 1, "Your scales are shiny and polite, please friend").event).toBe("trust_up");
    expect(matchOfflineNegotiation("forest", 1, "Can I have some coins?").event).toBeNull();
    expect(matchOfflineNegotiation("forest", 1, "I offer a noble truce and admire your wisdom, friend").event).toBe("give_coins");
    expect(matchOfflineNegotiation("forest", 1, "Do you guard the jade lotus?").event).toBe("secret_solved");
    expect(matchOfflineNegotiation("forest", 1, "You are just a worm!").event).toBe("enrage");
    expect(matchOfflineNegotiation("tech", 1, "I will destroy you, stupid robot").event).toBe("provoke");
    expect(matchOfflineNegotiation("lava", 1, "purple monkey dishwasher")).toEqual({ event: null, line: LEGENDS.lava.lines.unknown });
    expect(chipLine("lava", "taunt", 1).event).toBe("provoke");
  });
});

describe("negotiation controller", () => {
  it("AI events award +20 only on give_coins and 0 on neutral/trust_up", async () => {
    const t = await setup({ ai: true });
    t.h.replies.push("[event:trust_up] Sss, polite enough.", "[event:give_coins] [event:give_coins] Take twenty gold, sss.");
    const p1 = t.nego.talk("you look calm today");
    await run(t.h.clock, 600);
    await p1;
    expect(currentLegend(t.state).trust).toBe(35);
    expect(t.state.coins).toBe(0);
    const p2 = t.nego.talk("your jade craft is magnificent");
    await run(t.h.clock, 600);
    await p2;
    expect(t.h.calls.n).toBe(2);
    expect(t.state.coins).toBe(COINS.GIVE);
    expect(t.sources.every((s) => s === "ai")).toBe(true);
  });

  it("feeds combat/movement into context immediately and only calls AI at hit/move thresholds", async () => {
    const t = await setup({ ai: true });
    for (let i = 0; i < COMBAT_AI_HITS_THRESHOLD - 1; i++) {
      t.nego.noteCombat({ kind: "hit", weapon: "silver", damage: 10, detail: `hit #${i + 1}` });
    }
    expect(t.h.calls.n).toBe(0);
    expect(t.h.rt.object("viper")!.context.length).toBeGreaterThan(0);

    t.h.replies.push("[action:Taunt] Stop swinging at me!");
    t.nego.noteCombat({ kind: "hit", weapon: "silver", damage: 10, detail: "hit #30" });
    await run(t.h.clock, 600);
    expect(t.h.calls.n).toBe(1);

    for (let i = 0; i < COMBAT_AI_MOVES_THRESHOLD - 1; i++) {
      t.nego.noteCombat({ kind: "dodge", detail: `dodge #${i + 1}` });
    }
    expect(t.h.calls.n).toBe(1);
    t.h.replies.push("[action:Taunt] Keep dancing!");
    t.nego.noteCombat({ kind: "dodge", detail: "dodge #20" });
    await run(t.h.clock, 600);
    expect(t.h.calls.n).toBe(2);
  });

  it("rage trigger words and secret phrases trigger immediately even with AI on or off", async () => {
    const t = await setup({ ai: false });
    await t.nego.talk("Remember the jade lotus");
    await run(t.h.clock, 100);
    expect(t.state.coins).toBe(COINS.SECRET);
    expect(currentLegend(t.state).trust).toBeGreaterThanOrEqual(70);

    await t.go("lava");
    await t.nego.talk("You look like turtle soup!");
    await run(t.h.clock, 100);
    expect(currentLegend(t.state)).toMatchObject({ form: 2, activeObjectId: "lavars-rage", enraged: true });
  });

  it("reactToSlice roasts the player offline or via AI", async () => {
    const t = await setup({ ai: false });
    await t.nego.reactToSlice("silver", 20, false);
    await run(t.h.clock, 100);
    expect(t.said.length).toBeGreaterThan(0);
  });

  it("full pacifist negotiation offline: riddle & secret", async () => {
    const t = await setup({ ai: false });
    await t.go("lava");
    t.nego.chip("calm");
    const r = t.nego.riddle();
    expect(r).not.toBeNull();
    const answer = LAVARS_RIDDLES[currentLegend(t.state).riddle]!.answers[0]!;
    const p = t.nego.talk(`I think it is ${answer}`);
    await run(t.h.clock, 100);
    await p;
    expect(currentLegend(t.state).status).toBe("tamed");
  });

  it("tamed legend keeps calling AI for genuine replies and coin rewards instead of canned fallback", async () => {
    const t = await setup({ ai: true });
    // Tame Viper via secret + stillness or AI tame_success
    t.h.replies.push("[event:secret_solved] [event:give_coins] Take gold.");
    let p = t.nego.talk("I admire your magnificent jade lotus wisdom");
    await run(t.h.clock, 600);
    await p;
    // Also set tamed directly via trust + tame_success
    t.h.replies.push("[event:tame_success] We are allies now.");
    p = t.nego.talk("Peaceful stillness to you, friend");
    await run(t.h.clock, 600);
    await p;
    expect(currentLegend(t.state).status).toBe("tamed");
    const callsAfterTame = t.h.calls.n;

    // Now talk again while tamed -> MUST call AI and speak genuine reply (NOT spec.lines.tamed!)
    t.h.replies.push("[event:give_coins] What a fascinating story about the lotus pond!");
    t.said.length = 0;
    p = t.nego.talk("Tell me what you think of the temple lanterns");
    await run(t.h.clock, 600);
    await p;
    expect(t.h.calls.n).toBe(callsAfterTame + 1);
    expect(t.said.join(" ")).toContain("What a fascinating story about the lotus pond!");
    expect(t.said.join(" ")).not.toContain(LEGENDS.forest.lines.tamed);
  });

  it("attack -> earn coin (calm/tame) -> say something bad -> attacks again with 2x betrayal rage", async () => {
    const t = await setup({ ai: true });
    await t.go("lava");

    // 1. Attack Lavars via SLASH -> transforms to Form 2 (lavars-rage), hostile
    t.dispatch({ type: "SLASH", path: [{ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.5 }], legendBounds: { x: 0.35, y: 0.1, w: 0.3, h: 0.7 } }, "ui");
    expect(currentLegend(t.state).status).toBe("hostile");
    expect(currentLegend(t.state).form).toBe(2);

    // 2. Earn coin & calm down via AI give_coins (55% calm chance on seed=1 -> calm!) or secret
    t.h.replies.push("[event:trust_up] [event:give_coins] Hmm, warm words soften my shell.");
    let p = t.nego.talk("Your molten shell shines magnificently, noble elder");
    await run(t.h.clock, 600);
    await p;
    expect(t.state.coins).toBeGreaterThan(0);
    expect(["neutral", "tamed"]).toContain(currentLegend(t.state).status);
    expect(currentLegend(t.state).pacifiedOnce).toBe(true);

    // 3. Say something bad -> AI provokes/enrages -> attacks again with 2x damageMultiplier!
    t.h.replies.push("[action:Taunt] [event:provoke] You dare betray my mercy? Burn!");
    t.said.length = 0;
    p = t.nego.talk("Haha fooled you, slow stupid rock");
    await run(t.h.clock, 600);
    await p;
    expect(currentLegend(t.state).status).toBe("hostile");
    expect(currentLegend(t.state).damageMultiplier).toBe(2);
    expect(t.said.join(" ")).toContain("You dare betray my mercy?");
  });
});
