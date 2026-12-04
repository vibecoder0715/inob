import { describe, expect, it } from "vitest";
import { COINS, LAVARS_RIDDLES, LEGENDS } from "../src/legend-roster.ts";
import { WEAPON_SWITCH_COOLDOWN_MS } from "../src/bosses/schema.ts";
import {
  canAdvanceStage, currentLegend, initGameState, pathCrossesRect, potentialCoins, rageWordMatched, riddleCorrect, secretMatched, stepGame,
  type GameAction, type GameEvent, type GameState, type Rect,
} from "../src/game-engine.ts";

const BOUNDS: Rect = { x: 0.35, y: 0.1, w: 0.3, h: 0.7 };
const ACROSS = [{ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.5 }];
const MISS = [{ x: 0.02, y: 0.95 }, { x: 0.1, y: 0.98 }];

function game(seed = 1) {
  let s = stepGame(initGameState(seed), { type: "START" }).state;
  const events: GameEvent[] = [];
  const act = (a: GameAction) => { const r = stepGame(s, a); s = r.state; events.push(...r.events); return r.events; };
  const slash = () => act({ type: "SLASH", path: ACROSS, legendBounds: BOUNDS });
  const tick = (ms: number) => { for (let t = 0; t < ms; t += 50) act({ type: "TICK", dtMs: 50 }); };
  return { get s(): GameState { return s; }, act, slash, tick, events };
}

function slayCurrent(g: ReturnType<typeof game>) {
  const stage = g.s.currentStage;
  for (let i = 0; i < 3200 && g.s.legends[stage].status !== "slain" && g.s.screen === "playing"; i++) {
    for (const a of g.s.attacks) {
      if (a.kind === "destructible_orb" || a.kind === "bullet_spray") {
        g.act({ type: "SLASH", path: [{ x: a.x - 0.05, y: a.y }, { x: a.x + 0.05, y: a.y }], legendBounds: null });
      }
    }
    const wp = currentLegend(g.s).weakPoint;
    if (wp) g.act({ type: "SLASH", path: [{ x: wp.x - 0.05, y: wp.y }, { x: wp.x + 0.05, y: wp.y }], legendBounds: null });
    const lane = g.s.attacks.find((a) => a.targetLane)?.targetLane;
    const spread = g.s.attacks.find((a) => a.kind === "lava_spread")?.targetLanes;
    if (spread) {
      const safe = (["left", "center", "right"] as const).find((x) => !spread.includes(x)) ?? "center";
      g.act({ type: "SET_LANE", lane: safe });
    } else if (lane) {
      g.act({ type: "SET_LANE", lane: lane === "left" ? "right" : "left" });
    }
    g.act({ type: "SET_DUCK", ducking: g.s.attacks.some((a) => a.kind === "dodge_overhead") });
    g.slash();
    g.tick(100);
  }
}

describe("game engine", () => {
  it("starts in Act I with 10000/20000/30000 HP Local Legends and Act banner", () => {
    const s0 = initGameState(3);
    expect(s0.screen).toBe("title");
    const r = stepGame(s0, { type: "START" });
    expect(r.state.screen).toBe("playing");
    expect(r.state.legends.forest.maxHp).toBe(10000);
    expect(r.state.legends.lava.maxHp).toBe(20000);
    expect(r.state.legends.tech.maxHp).toBe(30000);
    for (const st of ["forest", "lava", "tech"] as const) {
      for (const atk of LEGENDS[st].boss.attacks) {
        expect(atk.damage).toBeGreaterThanOrEqual(1);
        expect(atk.damage).toBeLessThanOrEqual(5);
      }
    }
    expect(r.events.some((e) => e.type === "STAGE_ENTERED" && e.objectId === "viper")).toBe(true);
    expect(r.events.some((e) => e.type === "ACT_BANNER" && e.act === 1)).toBe(true);
  });

  it("weapon rules: Silver 50, Fire 30 + 5/s x 5s burn, Bomb 200 + 3s secret cooldown, 60s switch cooldown", () => {
    const g = game(5);
    // Silver: 50 HP
    const ev1 = g.slash();
    expect(ev1.find((e) => e.type === "LEGEND_HIT")).toMatchObject({ damage: 50, weapon: "silver" });
    expect(currentLegend(g.s).hp).toBe(9950);
    expect(currentLegend(g.s).enraged).toBe(true);

    // Switch to Fire (starts 60s cooldown)
    const sw1 = g.act({ type: "SELECT_WEAPON", weapon: "fire" });
    expect(sw1).toEqual([{ type: "WEAPON_CHANGED", weapon: "fire" }]);
    expect(g.s.weaponSwitchCooldownMs).toBe(WEAPON_SWITCH_COOLDOWN_MS);
    // Switching again immediately is blocked
    const swBlocked = g.act({ type: "SELECT_WEAPON", weapon: "bomb" });
    expect(swBlocked[0]).toMatchObject({ type: "WEAPON_COOLDOWN" });
    expect(g.s.weapon).toBe("fire");

    // Fire slash: 30 HP direct + 5 HP/s for 5s (25 total burn)
    const evFire = g.slash();
    expect(evFire.find((e) => e.type === "LEGEND_HIT")).toMatchObject({ damage: 30, weapon: "fire" });
    const hpAfterFireDirect = currentLegend(g.s).hp;
    expect(hpAfterFireDirect).toBe(9920);
    g.tick(5100);
    const burnTicks = g.events.filter((e) => e.type === "BURN_TICK");
    expect(burnTicks.length).toBe(5);
    expect(burnTicks[0]).toMatchObject({ damage: 5 });

    // Advance remainder of 60s switch cooldown on Act II (no stillness auto-tame), switch to Bomb
    g.act({ type: "SWITCH_STAGE", stage: "lava" });
    g.slash(); // transform Lavars to Form 2
    g.act({ type: "NEGOTIATE", event: "secret_solved", source: "offline" }); // guarantee calm Lavars so 56s tick doesn't kill player
    g.tick(56000);
    expect(g.s.screen).toBe("playing");
    expect(g.act({ type: "SELECT_WEAPON", weapon: "bomb" })).toEqual([{ type: "WEAPON_CHANGED", weapon: "bomb" }]);
    const TOP = [{ x: 0.36, y: 0.12 }, { x: 0.64, y: 0.14 }];
    const hpBeforeBomb = currentLegend(g.s).hp;
    const evBomb = g.act({ type: "SLASH", path: TOP, legendBounds: BOUNDS });
    expect(evBomb.some((e) => e.type === "BOMB_BLAST")).toBe(true);
    expect(currentLegend(g.s).hp).toBe(hpBeforeBomb - 200);
    // Secret 3s cooldown blocks immediate next Bomb slash
    const evDud = g.act({ type: "SLASH", path: TOP, legendBounds: BOUNDS });
    expect(evDud.some((e) => e.type === "BOMB_COOLDOWN_DUD")).toBe(true);
    expect(currentLegend(g.s).hp).toBe(hpBeforeBomb - 200);
    g.tick(3100);
    const evBomb2 = g.act({ type: "SLASH", path: TOP, legendBounds: BOUNDS });
    expect(evBomb2.some((e) => e.type === "BOMB_BLAST")).toBe(true);
  });

  it("deflect counters, weak-point breaks, and LEGEND_BUMP on dodge_lane expiry", () => {
    const g = game(7);
    g.slash();
    let sawDeflectCounter = false, sawWeakPoint = false, sawBump = false;
    for (let i = 0; i < 300; i++) {
      for (const a of g.s.attacks) {
        if (a.kind === "destructible_orb" || a.kind === "bullet_spray") {
          const ev = g.act({ type: "SLASH", path: [{ x: a.x - 0.04, y: a.y }, { x: a.x + 0.04, y: a.y }], legendBounds: null });
          if (ev.some((e) => e.type === "DEFLECT" && e.counterDamage > 0)) sawDeflectCounter = true;
        }
      }
      const wp = currentLegend(g.s).weakPoint;
      if (wp) {
        const ev = g.act({ type: "SLASH", path: [{ x: wp.x - 0.05, y: wp.y }, { x: wp.x + 0.05, y: wp.y }], legendBounds: null });
        if (ev.some((e) => e.type === "WEAK_POINT_BROKEN")) sawWeakPoint = true;
      }
      const lane = g.s.attacks.find((a) => a.targetLane)?.targetLane;
      if (lane) g.act({ type: "SET_LANE", lane: lane === "left" ? "right" : "left" });
      g.tick(50);
      if (g.events.some((e) => e.type === "LEGEND_BUMP")) sawBump = true;
      if (sawDeflectCounter && sawWeakPoint && sawBump) break;
    }
    expect(sawDeflectCounter).toBe(true);
    expect(sawWeakPoint).toBe(true);
    expect(sawBump).toBe(true);
  });

  it("lava_spread targets 2 lanes and leaves 1 safe lane", () => {
    const g = game(11);
    g.act({ type: "SET_RELAXED", on: true });
    g.act({ type: "SWITCH_STAGE", stage: "lava" });
    g.slash(); // transforms to Form 2
    let checkedSafe = false, checkedHit = false;
    for (let i = 0; i < 1500 && !(checkedSafe && checkedHit) && g.s.screen === "playing"; i++) {
      for (const a of g.s.attacks) {
        if (a.kind === "destructible_orb" || a.kind === "bullet_spray") {
          g.act({ type: "SLASH", path: [{ x: a.x - 0.04, y: a.y }, { x: a.x + 0.04, y: a.y }], legendBounds: null });
        }
      }
      const lane = g.s.attacks.find((a) => a.kind === "dodge_lane")?.targetLane;
      if (lane) g.act({ type: "SET_LANE", lane: lane === "left" ? "right" : "left" });
      const spread = g.s.attacks.find((a) => a.kind === "lava_spread");
      if (spread?.targetLanes) {
        expect(spread.targetLanes.length).toBe(2);
        const safe = (["left", "center", "right"] as const).find((x) => !spread.targetLanes!.includes(x))!;
        if (!checkedSafe && spread.remainingMs <= 100) {
          g.act({ type: "SET_LANE", lane: safe });
          const hpBefore = g.s.playerHp;
          g.tick(150);
          expect(g.s.playerHp).toBe(hpBefore);
          checkedSafe = true;
          continue;
        }
        if (checkedSafe && !checkedHit && spread.remainingMs <= 100) {
          g.act({ type: "SET_LANE", lane: spread.targetLanes[0]! });
          const hpBefore = g.s.playerHp;
          g.tick(150);
          expect(g.s.playerHp).toBeLessThan(hpBefore);
          checkedHit = true;
          continue;
        }
      }
      g.tick(50);
    }
    expect(checkedSafe && checkedHit).toBe(true);
  });

  it("Story Mode auto-advances Act I -> Act II -> Act III on clear and heals +80 HP on defeat", () => {
    const g = game(4);
    // Act I: slay Viper after taking damage -> should heal +80 HP and preserve it into Act II
    g.slash();
    for (let i = 0; i < 4500 && g.s.playerHp > 18; i++) {
      const lane = g.s.attacks.find((a) => a.targetLane)?.targetLane;
      const spread = g.s.attacks.find((a) => a.targetLanes)?.targetLanes?.[0];
      if (spread) g.act({ type: "SET_LANE", lane: spread });
      else if (lane) g.act({ type: "SET_LANE", lane });
      g.tick(50);
    }
    expect(g.s.playerHp).toBeLessThanOrEqual(18);
    const hpBeforeSlay = g.s.playerHp;
    slayCurrent(g);
    expect(g.s.legends.forest.status).toBe("slain");
    const slainEv = g.events.find((e) => e.type === "LEGEND_SLAIN");
    expect(slainEv).toMatchObject({ type: "LEGEND_SLAIN", healed: 80 });
    expect(g.s.playerHp).toBe(hpBeforeSlay + 80);
    expect(g.s.pendingNextStage).toBe("lava");
    g.tick(2600);
    expect(g.s.currentStage).toBe("lava");
    expect(g.s.playerHp).toBe(hpBeforeSlay + 80);
    expect(g.s.actBanner?.act).toBe(2);

    // Act II: tame Lavars via riddle (+20 coins -> does NOT auto-clear! Earn >= 100 coins to unlock Next Level, capped at 200)
    g.act({ type: "NEGOTIATE", event: "trust_up", source: "offline" });
    const ans = LAVARS_RIDDLES[currentLegend(g.s).riddle]!.answers[0]!;
    g.act({ type: "ANSWER_RIDDLE", text: ans });
    expect(g.s.legends.lava.status).toBe("tamed");
    expect(g.s.pendingNextStage).toBeNull();
    expect(canAdvanceStage(g.s)).toBeNull();
    // Keep talking to earn +20 coins per happy turn until reaching 100 coins -> Next Level button unlocks
    for (let k = 0; k < 3; k++) g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
    expect(g.s.legends.lava.totalCoinsAwarded).toBe(80);
    expect(canAdvanceStage(g.s)).toBeNull();
    g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
    expect(g.s.legends.lava.totalCoinsAwarded).toBe(100);
    expect(canAdvanceStage(g.s)).toBe("tech");
    // Player chooses to stay for 1 more +20 (120) or up to 200 cap, then clicks Next Level
    g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
    expect(g.s.legends.lava.totalCoinsAwarded).toBe(120);
    g.act({ type: "NEXT_STAGE" });
    expect(g.s.currentStage).toBe("tech");
    expect(g.s.actBanner?.act).toBe(3);

    // Act III: slay Aegis-X -> Victory (200 slain + 120 tamed/talk + 200 slain = 520 >= 500, ending mercenary)
    g.slash(); // transform
    slayCurrent(g);
    expect(g.s.screen).toBe("victory");
    expect(g.s.coins).toBe(520);
    expect(g.events.find((e) => e.type === "VICTORY")).toEqual({ type: "VICTORY", ending: "mercenary" });
  });

  it("caps per-level coins at 200 and requires >= 100 coins to unlock Next Level", () => {
    const g = game(9);
    for (let i = 0; i < 4; i++) {
      g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
      expect(canAdvanceStage(g.s)).toBeNull();
    }
    expect(g.s.legends.forest.totalCoinsAwarded).toBe(80);
    g.act({ type: "NEXT_STAGE" });
    expect(g.s.currentStage).toBe("forest"); // blocked under 100

    g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
    expect(g.s.legends.forest.totalCoinsAwarded).toBe(100);
    expect(canAdvanceStage(g.s)).toBe("lava");

    // Staying to earn more caps strictly at 200 per level
    for (let i = 0; i < 10; i++) g.act({ type: "NEGOTIATE", event: "give_coins", source: "ai" });
    expect(g.s.legends.forest.totalCoinsAwarded).toBe(200);
    expect(g.s.coins).toBe(200);

    g.act({ type: "NEXT_STAGE" });
    expect(g.s.currentStage).toBe("lava");
  });

  it("slaying all 3 Local Legends gives 600 coins (>= 500 win threshold)", () => {
    const g = game(4);
    slayCurrent(g);
    g.tick(2600);
    slayCurrent(g);
    g.tick(2600);
    slayCurrent(g);
    expect(g.s.screen).toBe("victory");
    expect(g.s.coins).toBe(600);
    expect(g.events.find((e) => e.type === "VICTORY")).toEqual({ type: "VICTORY", ending: "genocide" });
  });

  it("Viper tame (+20), secret words (+20), rage words, and guilt", () => {
    const g = game();
    g.act({ type: "BEGIN_TASK" });
    expect(g.events.at(-1)).toEqual({ type: "NEED_TRUST", stage: "forest" });
    expect(secretMatched("forest", "Tell me about the jade lotus")).toBe(true);
    expect(rageWordMatched("lava", "You look like turtle soup")).toBe(true);
    g.act({ type: "NEGOTIATE", event: "secret_solved", source: "offline" });
    expect(g.s.coins).toBe(COINS.SECRET);
    g.act({ type: "BEGIN_TASK" });
    g.tick(2500);
    g.act({ type: "SLASH", path: MISS, legendBounds: BOUNDS });
    expect(currentLegend(g.s).taskProgressMs).toBe(0);
    g.tick(5100);
    expect(currentLegend(g.s).status).toBe("tamed");
    expect(g.s.coins).toBe(COINS.SECRET + COINS.TAME);
    // Striking a tamed ally triggers betrayal: angry, hostile, takes damage, and attacks deal 2x damage!
    const betrayEv = g.slash();
    expect(betrayEv.some((e) => e.type === "GUILT" && e.damageMultiplier === 2)).toBe(true);
    expect(betrayEv.some((e) => e.type === "LEGEND_HIT")).toBe(true);
    expect(currentLegend(g.s).status).toBe("hostile");
    expect(currentLegend(g.s).enraged).toBe(true);
    expect(currentLegend(g.s).damageMultiplier).toBe(2);
    // Next spawned attack deals 2x its base spec damage
    g.tick(1000);
    const spawned = g.events.filter((e) => e.type === "ATTACK_SPAWN");
    expect(spawned.length).toBeGreaterThan(0);
    const lastSpawn = spawned.at(-1)!;
    if (lastSpawn.type === "ATTACK_SPAWN") {
      expect(lastSpawn.attack.damage).toBe(lastSpawn.spec.damage * 2);
    }
  });

  it("favoring a hostile legend has a chance to calm them; betraying them again doubles attack damage", () => {
    let sawCalm = false;
    let sawStayHostile = false;
    for (let seed = 1; seed <= 25 && !(sawCalm && sawStayHostile); seed++) {
      const g = game(seed);
      g.slash(); // provoke Viper
      expect(currentLegend(g.s).status).toBe("hostile");
      g.act({ type: "NEGOTIATE", event: "trust_up", source: "offline" });
      if (currentLegend(g.s).status === "neutral") {
        sawCalm = true;
        expect(currentLegend(g.s).pacifiedOnce).toBe(true);
        // Attacking again after calming triggers betrayal (2x damage & enraged hostile)
        g.slash();
        expect(currentLegend(g.s).status).toBe("hostile");
        expect(currentLegend(g.s).damageMultiplier).toBe(2);
      } else {
        sawStayHostile = true;
      }
    }
    expect(sawCalm).toBe(true);
    expect(sawStayHostile).toBe(true);
  });

  it("defeat drops coins to 0 and Replay resets to Act I", () => {
    const g = game(6);
    g.act({ type: "NEGOTIATE", event: "give_coins", source: "offline" });
    g.act({ type: "SWITCH_STAGE", stage: "lava" });
    g.slash();
    for (let i = 0; i < 6000 && g.s.screen === "playing"; i++) {
      const lane = g.s.attacks.find((a) => a.targetLane)?.targetLane;
      const spread = g.s.attacks.find((a) => a.targetLanes)?.targetLanes?.[0];
      if (spread) g.act({ type: "SET_LANE", lane: spread });
      else if (lane) g.act({ type: "SET_LANE", lane });
      g.tick(50);
    }
    expect(g.s.screen).toBe("defeat");
    expect(g.s.coins).toBe(0);
    g.act({ type: "REPLAY" });
    expect(g.s).toMatchObject({ screen: "playing", playerHp: 100, coins: 0, currentStage: "forest" });
  });

  it("geometry & riddle helpers", () => {
    expect(pathCrossesRect(ACROSS, BOUNDS)).toBe(true);
    expect(pathCrossesRect(MISS, BOUNDS)).toBe(false);
    expect(riddleCorrect(0, "Obsidian!")).toBe(true);
    expect(potentialCoins(initGameState())).toBe(600);
  });
});
