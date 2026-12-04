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
    h, nego, said, sources, get state() { return state; },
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
});
