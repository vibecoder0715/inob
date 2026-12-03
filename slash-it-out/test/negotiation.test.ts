import { describe, expect, it } from "vitest";
import { LAVARS_RIDDLES, LEGENDS } from "../src/legend-roster.ts";
import { currentLegend, initGameState, stepGame, type GameAction, type GameState } from "../src/game-engine.ts";
import { chipLine, createNegotiationController, matchOfflineNegotiation } from "../src/negotiation-controller.ts";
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
  it("reads kindness, deals, secrets, rage words, and taunts", () => {
    expect(matchOfflineNegotiation("forest", 1, "Your scales are beautiful, friend").event).toBe("trust_up");
    expect(matchOfflineNegotiation("forest", 1, "I offer you a fair deal for gold").event).toBe("give_coins");
    expect(matchOfflineNegotiation("forest", 1, "Do you guard the jade lotus?").event).toBe("secret_solved");
    expect(matchOfflineNegotiation("forest", 1, "You are just a worm!").event).toBe("enrage");
    expect(matchOfflineNegotiation("tech", 1, "I will destroy you, stupid robot").event).toBe("provoke");
    expect(matchOfflineNegotiation("lava", 1, "purple monkey dishwasher")).toEqual({ event: null, line: LEGENDS.lava.lines.unknown });
    expect(chipLine("lava", "taunt", 1).event).toBe("provoke");
  });
});

describe("negotiation controller", () => {
  it("AI events from validated tags drive the engine (clamped)", async () => {
    const t = await setup({ ai: true });
    t.h.replies.push("[event:trust_up] Sss, how sweet.", "[event:give_coins] [event:give_coins] [event:give_coins] Take it all, sss.");
    const p1 = t.nego.talk("you look lovely today");
    await run(t.h.clock, 600);
    await p1;
    expect(currentLegend(t.state).trust).toBe(35);
    const p2 = t.nego.talk("can I have some coins?");
    await run(t.h.clock, 600);
    await p2;
    expect(t.h.calls.n).toBe(2);
    expect(t.state.coins).toBe(50);
    expect(t.sources.every((s) => s === "ai")).toBe(true);
  });

  it("rage trigger words and secret phrases trigger immediately even with AI on or off", async () => {
    const t = await setup({ ai: false });
    await t.nego.talk("Remember the jade lotus");
    await run(t.h.clock, 100);
    expect(t.state.coins).toBe(50);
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
