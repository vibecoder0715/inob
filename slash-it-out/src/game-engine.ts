// Pure, deterministic game rules: 3-Act Story Mode, multi-phase bosses (5000+ HP),
// 3 weapons (Silver, Fire DoT, Bomb + secret 5s cooldown), 60s weapon switch cooldown,
// weak points, deflect counters, 2-lane lava spreads, physical jump-bumps, secrets & rage triggers.
// No DOM, no clock, no Math.random.
import {
  COINS, COMBO_WINDOW_MS, DEFEAT_HEAL_HP, LAVARS_RIDDLES, LEGENDS, PLAYER_MAX_HP, STAGE_IDS, TRUST, formOf, nextStageOf,
  type AttackKind, type AttackSpec, type StageId,
} from "./legend-roster.ts";
import { WEAPONS, WEAPON_SWITCH_COOLDOWN_MS, type WeaponId } from "./bosses/schema.ts";

export type LegendStatus = "neutral" | "hostile" | "tamed" | "slain";
export type DodgeLane = "left" | "center" | "right";
export const LANES: readonly DodgeLane[] = ["left", "center", "right"];
export type Screen = "title" | "playing" | "paused" | "victory" | "defeat";

export interface IncomingAttack {
  id: string;
  name: string;
  kind: AttackKind;
  x: number;
  y: number;
  radius: number;
  sx: number; sy: number; tx: number; ty: number;
  targetLane?: DodgeLane;
  targetLanes?: DodgeLane[];
  counterDamage?: number;
  bumper?: boolean;
  damage: number;
  remainingMs: number;
  totalMs: number;
  slashed: boolean;
}

export interface ActiveWeakPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  remainingMs: number;
  breakDamage: number;
}

export interface ActBanner {
  act: 1 | 2 | 3;
  title: string;
  subtitle: string;
  remainingMs: number;
}

export interface LegendRuntimeState {
  stage: StageId;
  activeObjectId: string;
  form: 1 | 2;
  phase: 1 | 2 | 3;
  enraged: boolean;
  status: LegendStatus;
  hp: number;
  maxHp: number;
  trust: number;
  talkCoinsAwarded: number;
  totalCoinsAwarded: number;
  taskProgressMs: number;
  taskActive: boolean;
  riddle: number;
  attackCooldownMs: number;
  attackIndex: number;
  attacksSinceWeakPoint: number;
  weakPoint: ActiveWeakPoint | null;
  combo: number;
  comboTimerMs: number;
  /** True after the legend stopped attacking because the player favored/tamed them; striking again triggers 2x betrayal rage. */
  pacifiedOnce: boolean;
  /** Multiplier applied to this legend's attack damage (doubles on betrayal). */
  damageMultiplier: number;
}

/** Probability that favoring a hostile legend makes them stop attacking. */
export const CALM_CHANCE = 0.55;

export interface GameState {
  screen: Screen;
  currentStage: StageId;
  playerHp: number;
  maxPlayerHp: number;
  coins: number;
  relaxedMode: boolean;
  dodgeLane: DodgeLane;
  ducking: boolean;
  peaceHeld: boolean;
  weapon: WeaponId;
  weaponSwitchCooldownMs: number;
  bombSecretCooldownMs: number;
  burnRemainingMs: number;
  burnTickAccMs: number;
  burnDps: number;
  actBanner: ActBanner | null;
  pendingNextStage: StageId | null;
  advanceDelayMs: number;
  legendAnchor: { x: number; y: number };
  legends: Record<StageId, LegendRuntimeState>;
  attacks: IncomingAttack[];
  stats: { slain: number; tamed: number; projectilesSlashed: number; attacksDodged: number; elapsedMs: number; hitsTaken: number };
  seed: number;
  nextId: number;
}

export type NegotiationEvent = "trust_up" | "give_coins" | "secret_solved" | "tame_success" | "provoke" | "enrage";
export const NEGOTIATION_EVENTS: readonly NegotiationEvent[] = [
  "trust_up", "give_coins", "secret_solved", "tame_success", "provoke", "enrage",
];

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export type GameAction =
  | { type: "START"; relaxed?: boolean }
  | { type: "TICK"; dtMs: number }
  | { type: "SLASH"; path: Point[]; legendBounds: Rect | null; fast?: boolean }
  | { type: "SELECT_WEAPON"; weapon: WeaponId }
  | { type: "SET_LANE"; lane: DodgeLane }
  | { type: "SET_DUCK"; ducking: boolean }
  | { type: "SET_PEACE"; held: boolean }
  | { type: "NEGOTIATE"; event: NegotiationEvent; source: "ai" | "offline" }
  | { type: "BEGIN_TASK" }
  | { type: "ANSWER_RIDDLE"; text: string }
  | { type: "SWITCH_STAGE"; stage: StageId }
  | { type: "NEXT_STAGE" }
  | { type: "SET_ANCHOR"; x: number; y: number }
  | { type: "SET_RELAXED"; on: boolean }
  | { type: "DISMISS_BANNER" }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "REPLAY" };

export type GameEvent =
  | { type: "ATTACK_SPAWN"; stage: StageId; attack: IncomingAttack; spec: AttackSpec }
  | { type: "DEFLECT"; attackId: string; x: number; y: number; counterDamage: number }
  | { type: "LEGEND_HIT"; stage: StageId; damage: number; hp: number; combo: number; weapon: WeaponId }
  | { type: "BOMB_BLAST"; x: number; y: number; damage: number }
  | { type: "BOMB_COOLDOWN_DUD"; remainingMs: number }
  | { type: "BURN_TICK"; stage: StageId; damage: number; hp: number }
  | { type: "WEAPON_CHANGED"; weapon: WeaponId }
  | { type: "WEAPON_COOLDOWN"; remainingMs: number }
  | { type: "PHASE_CHANGED"; stage: StageId; phase: 1 | 2 | 3; loreLine: string }
  | { type: "WEAK_POINT_SPAWNED"; stage: StageId; label: string }
  | { type: "WEAK_POINT_BROKEN"; stage: StageId; damage: number; hp: number; x: number; y: number }
  | { type: "LEGEND_BUMP"; stage: StageId; targetLane: DodgeLane; hitPlayer: boolean }
  | { type: "TRANSFORM"; stage: StageId; fromId: string; toId: string; cause: "slash" | "provoke" }
  | { type: "HOSTILE"; stage: StageId; cause: "slash" | "provoke" }
  | { type: "LEGEND_SLAIN"; stage: StageId; coins: number; healed: number }
  | { type: "LEGEND_TAMED"; stage: StageId; coins: number }
  | { type: "CALMED"; stage: StageId }
  | { type: "COINS"; stage: StageId; amount: number; reason: NegotiationEvent }
  | { type: "SECRET_SOLVED"; stage: StageId; coins: number }
  | { type: "TRUST"; stage: StageId; trust: number }
  | { type: "NEED_TRUST"; stage: StageId }
  | { type: "GUILT"; stage: StageId; damageMultiplier: number }
  | { type: "TASK_STARTED"; stage: StageId }
  | { type: "TASK_PROGRESS"; stage: StageId; progress: number }
  | { type: "TASK_FAILED"; stage: StageId }
  | { type: "RIDDLE_WRONG"; stage: StageId }
  | { type: "PLAYER_HIT"; damage: number; hp: number; attack: string }
  | { type: "DODGED"; attack: string }
  | { type: "PLAYER_DIED"; stage: StageId }
  | { type: "ACT_CLEARED"; stage: StageId; outcome: "tamed" | "slain"; nextStage: StageId | null }
  | { type: "ACT_BANNER"; act: 1 | 2 | 3; title: string; subtitle: string }
  | { type: "VICTORY"; ending: "pacifist" | "genocide" | "mercenary" }
  | { type: "STAGE_ENTERED"; stage: StageId; objectId: string }
  | { type: "REPLAYED" };

export interface Step { state: GameState; events: GameEvent[] }

function legendInit(stage: StageId, seed: number): LegendRuntimeState {
  const spec = LEGENDS[stage];
  return {
    stage, activeObjectId: spec.form1.objectId, form: 1, phase: 1, enraged: false, status: "neutral",
    hp: spec.form1.maxHp, maxHp: spec.form1.maxHp, trust: 0, talkCoinsAwarded: 0, totalCoinsAwarded: 0,
    taskProgressMs: 0, taskActive: false, riddle: Math.abs(seed) % LAVARS_RIDDLES.length,
    attackCooldownMs: 1600, attackIndex: 0, attacksSinceWeakPoint: 0, weakPoint: null, combo: 0, comboTimerMs: 0,
    pacifiedOnce: false, damageMultiplier: 1,
  };
}

export function initGameState(seed = 1, relaxed = false): GameState {
  return {
    screen: "title", currentStage: "forest", playerHp: PLAYER_MAX_HP, maxPlayerHp: PLAYER_MAX_HP, coins: 0, relaxedMode: relaxed,
    dodgeLane: "center", ducking: false, peaceHeld: false,
    weapon: "silver", weaponSwitchCooldownMs: 0, bombSecretCooldownMs: 0, burnRemainingMs: 0, burnTickAccMs: 0, burnDps: 0,
    actBanner: null, pendingNextStage: null, advanceDelayMs: 0,
    legendAnchor: { x: 0.5, y: 0.42 },
    legends: { forest: legendInit("forest", seed), lava: legendInit("lava", seed), tech: legendInit("tech", seed) },
    attacks: [], stats: { slain: 0, tamed: 0, projectilesSlashed: 0, attacksDodged: 0, elapsedMs: 0, hitsTaken: 0 },
    seed: seed >>> 0, nextId: 1,
  };
}

function rand(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export const resolved = (l: LegendRuntimeState): boolean => l.status === "tamed" || l.status === "slain";
export const potentialCoins = (s: GameState): number =>
  STAGE_IDS.reduce((sum, id) => sum + (resolved(s.legends[id]) ? 0 : COINS.PER_LEGEND - s.legends[id].totalCoinsAwarded), 0);
export const endingOf = (s: GameState): "pacifist" | "genocide" | "mercenary" =>
  s.stats.slain === 0 ? "pacifist" : s.stats.tamed === 0 ? "genocide" : "mercenary";
export const currentLegend = (s: GameState): LegendRuntimeState => s.legends[s.currentStage];
const telegraph = (s: GameState, ms: number) => Math.round(s.relaxedMode ? ms * 1.45 : ms);
const hurt = (s: GameState, dmg: number) => (s.relaxedMode ? Math.max(1, Math.floor(dmg / 2)) : dmg);

export function segmentHitsCircle(a: Point, b: Point, c: Point, r: number): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2)) : 0;
  const px = a.x + t * dx, py = a.y + t * dy;
  return (px - c.x) ** 2 + (py - c.y) ** 2 <= r * r;
}
export function pathHitsCircle(path: Point[], c: Point, r: number): boolean {
  if (path.length === 1) return (path[0]!.x - c.x) ** 2 + (path[0]!.y - c.y) ** 2 <= r * r;
  for (let i = 1; i < path.length; i++) if (segmentHitsCircle(path[i - 1]!, path[i]!, c, r)) return true;
  return false;
}
export function pathCrossesRect(path: Point[], r: Rect): boolean {
  const inside = (p: Point) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  if (path.some(inside)) return true;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return pathHitsCircle(path, { x: cx, y: cy }, Math.min(r.w, r.h) / 2);
}

const withLegend = (s: GameState, l: LegendRuntimeState): GameState => ({ ...s, legends: { ...s.legends, [l.stage]: l } });

function award(s: GameState, stage: StageId, amount: number): [GameState, number] {
  const l = s.legends[stage];
  const give = Math.max(0, Math.min(amount, COINS.PER_LEGEND - l.totalCoinsAwarded));
  if (!give) return [s, 0];
  return [{ ...withLegend(s, { ...l, totalCoinsAwarded: l.totalCoinsAwarded + give }), coins: s.coins + give }, give];
}

/** Next stage the player may choose to enter once they earned >= 100 coins in the current level. */
export function canAdvanceStage(s: GameState): StageId | null {
  if (s.screen !== "playing") return null;
  const next = nextStageOf(s.currentStage);
  if (!next) return null;
  return currentLegend(s).totalCoinsAwarded >= COINS.NEXT_LEVEL ? next : null;
}

function checkVictory(s: GameState, ev: GameEvent[]): GameState {
  const allSlain = STAGE_IDS.every((id) => s.legends[id].status === "slain");
  const finalCleared = s.currentStage === "tech" && (
    s.legends.tech.status === "slain" ||
    (s.legends.tech.status === "tamed" && s.legends.tech.totalCoinsAwarded >= COINS.PER_LEGEND)
  );
  if (s.screen === "playing" && (s.coins >= COINS.WIN || allSlain || finalCleared)) {
    ev.push({ type: "VICTORY", ending: endingOf(s) });
    return { ...s, screen: "victory", attacks: [], pendingNextStage: null, advanceDelayMs: 0 };
  }
  return s;
}

function scheduleNextAct(s: GameState, stage: StageId, outcome: "tamed" | "slain", ev: GameEvent[]): GameState {
  const checked = checkVictory(s, ev);
  if (checked.screen === "victory") return checked;
  const next = nextStageOf(stage);
  if (!next || resolved(checked.legends[next])) return checked;
  ev.push({ type: "ACT_CLEARED", stage, outcome, nextStage: next });
  return { ...checked, pendingNextStage: next, advanceDelayMs: 2400 };
}

function phaseForHp(stage: StageId, hp: number, maxHp: number): { phase: 1 | 2 | 3; enraged: boolean; loreLine: string } {
  const ratio = maxHp > 0 ? hp / maxHp : 1;
  const phases = LEGENDS[stage].boss.phases;
  let picked = phases[0]!;
  for (const p of phases) if (ratio <= p.hpRatio) picked = p;
  return { phase: picked.index, enraged: !!picked.enraged, loreLine: picked.loreLine };
}

function enterStageState(s: GameState, stage: StageId, healPlayer: boolean, ev: GameEvent[]): GameState {
  const spec = LEGENDS[stage];
  const from = s.legends[s.currentStage];
  let n: GameState = {
    ...s,
    currentStage: stage,
    playerHp: healPlayer ? PLAYER_MAX_HP : s.playerHp,
    attacks: [],
    dodgeLane: "center",
    ducking: false,
    burnRemainingMs: 0,
    burnTickAccMs: 0,
    pendingNextStage: null,
    advanceDelayMs: 0,
    actBanner: { act: spec.actNumber, title: spec.actTitle, subtitle: spec.actSubtitle, remainingMs: 3200 },
  };
  if (from.taskActive && s.currentStage !== stage) n = withLegend(n, { ...from, taskActive: false, taskProgressMs: 0 });
  const to = n.legends[stage];
  if (to.status === "hostile") n = withLegend(n, { ...to, attackCooldownMs: Math.max(to.attackCooldownMs, 1800) });
  ev.push({ type: "STAGE_ENTERED", stage, objectId: n.legends[stage].activeObjectId });
  ev.push({ type: "ACT_BANNER", act: spec.actNumber, title: spec.actTitle, subtitle: spec.actSubtitle });
  return n;
}

function transform(s: GameState, stage: StageId, cause: "slash" | "provoke", forceEnrage: boolean, ev: GameEvent[]): GameState {
  const l = s.legends[stage];
  const spec = LEGENDS[stage];
  if (!spec.form2 || l.form === 2) {
    if (forceEnrage && !l.enraged) return withLegend(s, { ...l, enraged: true });
    return s;
  }
  ev.push({ type: "TRANSFORM", stage, fromId: l.activeObjectId, toId: spec.form2.objectId, cause });
  return withLegend({ ...s, attacks: [] }, {
    ...l, form: 2, phase: 1, enraged: true, status: "hostile", activeObjectId: spec.form2.objectId,
    hp: spec.form2.maxHp, maxHp: spec.form2.maxHp,
    taskActive: false, taskProgressMs: 0, trust: 0, attackCooldownMs: 2000, attackIndex: 0, weakPoint: null, combo: 0, comboTimerMs: 0,
  });
}

function provoke(s: GameState, stage: StageId, cause: "slash" | "provoke", forceEnrage: boolean, ev: GameEvent[]): GameState {
  const l = s.legends[stage];
  if (resolved(l)) return s;
  if (LEGENDS[stage].form2 && l.form === 1) return transform(s, stage, cause, forceEnrage, ev);
  const nextEnraged = l.enraged || forceEnrage || LEGENDS[stage].boss.phases[l.phase - 1]?.enraged === true;
  if (l.status === "hostile") {
    return nextEnraged !== l.enraged ? withLegend(s, { ...l, enraged: nextEnraged }) : s;
  }
  ev.push({ type: "HOSTILE", stage, cause });
  return withLegend(s, { ...l, status: "hostile", enraged: nextEnraged, taskActive: false, taskProgressMs: 0, attackCooldownMs: 1100 });
}

function tame(s: GameState, stage: StageId, ev: GameEvent[]): GameState {
  const l = s.legends[stage];
  if (resolved(l)) return s;
  let n = withLegend(
    { ...s, attacks: s.currentStage === stage ? [] : s.attacks, burnRemainingMs: 0 },
    { ...l, status: "tamed", enraged: false, pacifiedOnce: true, weakPoint: null, taskActive: false, taskProgressMs: 0, trust: TRUST.MAX },
  );
  let got: number;
  [n, got] = award(n, stage, COINS.TAME);
  n = { ...n, stats: { ...n.stats, tamed: n.stats.tamed + 1 } };
  ev.push({ type: "LEGEND_TAMED", stage, coins: got });
  // Getting +20 coins / taming does NOT auto-clear the level: player needs >= 100 coins to choose Next Level (capped at 200).
  return checkVictory(n, ev);
}

function applyLegendDamage(s0: GameState, stage: StageId, rawDamage: number, weapon: WeaponId, combo: number, isWeakPoint: boolean, wpPos: Point | null, ev: GameEvent[]): GameState {
  const cur = s0.legends[stage];
  if (resolved(cur) || rawDamage <= 0) return s0;
  const dmg = Math.min(cur.hp, rawDamage);
  const hp = Math.max(0, cur.hp - dmg);
  let next = withLegend(s0, { ...cur, hp, combo, comboTimerMs: COMBO_WINDOW_MS, ...(isWeakPoint ? { weakPoint: null } : {}) });
  if (isWeakPoint && wpPos) {
    ev.push({ type: "WEAK_POINT_BROKEN", stage, damage: dmg, hp, x: wpPos.x, y: wpPos.y });
  } else {
    ev.push({ type: "LEGEND_HIT", stage, damage: dmg, hp, combo, weapon });
  }
  if (hp > 0) {
    const ph = phaseForHp(stage, hp, cur.maxHp);
    if (ph.phase > cur.phase) {
      const updated = next.legends[stage];
      next = withLegend(next, { ...updated, phase: ph.phase, enraged: updated.enraged || ph.enraged });
      ev.push({ type: "PHASE_CHANGED", stage, phase: ph.phase, loreLine: ph.loreLine });
    }
    return next;
  }
  next = withLegend(
    { ...next, attacks: next.currentStage === stage ? [] : next.attacks, burnRemainingMs: 0 },
    { ...next.legends[stage], status: "slain", weakPoint: null, taskActive: false },
  );
  const nextHp = Math.min(next.maxPlayerHp, next.playerHp + DEFEAT_HEAL_HP);
  const healed = nextHp - next.playerHp;
  let got: number;
  [next, got] = award(next, stage, COINS.SLAY);
  next = { ...next, playerHp: nextHp, stats: { ...next.stats, slain: next.stats.slain + 1 } };
  ev.push({ type: "LEGEND_SLAIN", stage, coins: got, healed });
  return scheduleNextAct(next, stage, "slain", ev);
}

export function riddleCorrect(riddle: number, text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  return (LAVARS_RIDDLES[riddle % LAVARS_RIDDLES.length]!.answers).some((a) => t.includes(` ${a} `));
}

export function secretMatched(stage: StageId, text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  return LEGENDS[stage].secrets.keywords.some((k) => t.includes(` ${k} `));
}

export function rageWordMatched(stage: StageId, text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  return LEGENDS[stage].rageWords.some((k) => t.includes(` ${k} `));
}

function spawn(s: GameState, l: LegendRuntimeState, ev: GameEvent[]): GameState {
  const spec = LEGENDS[l.stage];
  const form = formOf(spec, l.form);
  if (!form.attacks.length) return s;
  const phaseSpec = spec.boss.phases[l.phase - 1] ?? spec.boss.phases[0]!;
  const poolIds = phaseSpec.attacks;
  const pool = poolIds.map((id) => form.attacks.find((a) => a.id === id)).filter((x): x is AttackSpec => !!x);
  const activePool = pool.length ? pool : form.attacks;

  let seed = s.seed;
  let r: number;
  [r, seed] = rand(seed);
  const idx = r < 0.25 ? Math.max(0, l.attackIndex - 1) % activePool.length : l.attackIndex % activePool.length;
  const attackSpec = activePool[idx]!;
  const total = telegraph(s, attackSpec.telegraphMs);
  const attacks = [...s.attacks];
  let nextId = s.nextId;

  const scaledDmg = Math.max(1, Math.round(attackSpec.damage * l.damageMultiplier));
  if (attackSpec.kind === "destructible_orb" || attackSpec.kind === "bullet_spray") {
    const n = attackSpec.count ?? 1;
    for (let i = 0; i < n; i++) {
      [r, seed] = rand(seed);
      const spreadX = attackSpec.kind === "bullet_spray" ? 0.16 + (i / Math.max(1, n - 1)) * 0.68 + (r - 0.5) * 0.08 : 0.22 + r * 0.56;
      [r, seed] = rand(seed);
      const ty = attackSpec.kind === "bullet_spray" ? 0.50 + r * 0.28 : 0.52 + r * 0.26;
      const a: IncomingAttack = {
        id: `a${nextId++}`, name: attackSpec.name, kind: attackSpec.kind, damage: scaledDmg,
        sx: s.legendAnchor.x, sy: s.legendAnchor.y, tx: Math.max(0.14, Math.min(0.86, spreadX)), ty,
        x: s.legendAnchor.x, y: s.legendAnchor.y,
        radius: (attackSpec.radius ?? 0.045) * 0.5,
        ...(attackSpec.counterDamage !== undefined ? { counterDamage: attackSpec.counterDamage } : {}),
        remainingMs: total + i * (attackSpec.kind === "bullet_spray" ? 160 : 220),
        totalMs: total + i * (attackSpec.kind === "bullet_spray" ? 160 : 220),
        slashed: false,
      };
      attacks.push(a);
      ev.push({ type: "ATTACK_SPAWN", stage: l.stage, attack: a, spec: attackSpec });
    }
  } else if (attackSpec.kind === "lava_spread") {
    [r, seed] = rand(seed);
    const safeIdx = Math.floor(r * 3) % 3;
    const lanes = LANES.filter((_, i) => i !== safeIdx);
    const a: IncomingAttack = {
      id: `a${nextId++}`, name: attackSpec.name, kind: "lava_spread", damage: scaledDmg,
      sx: 0.5, sy: 0.8, tx: 0.5, ty: 0.8, x: 0.5, y: 0.8, radius: 0,
      targetLanes: lanes, remainingMs: total, totalMs: total, slashed: false,
    };
    attacks.push(a);
    ev.push({ type: "ATTACK_SPAWN", stage: l.stage, attack: a, spec: attackSpec });
  } else {
    [r, seed] = rand(seed);
    const lane: DodgeLane = r < 0.65 ? s.dodgeLane : LANES[Math.floor(r * 10) % 3]!;
    const a: IncomingAttack = {
      id: `a${nextId++}`, name: attackSpec.name, kind: attackSpec.kind, damage: scaledDmg,
      sx: 0.5, sy: attackSpec.kind === "dodge_overhead" ? 0.35 : 0.8,
      tx: 0.5, ty: attackSpec.kind === "dodge_overhead" ? 0.35 : 0.8,
      x: 0.5, y: attackSpec.kind === "dodge_overhead" ? 0.35 : 0.8, radius: 0,
      ...(attackSpec.kind === "dodge_lane" ? { targetLane: lane } : {}),
      ...(attackSpec.bumper ? { bumper: true } : {}),
      remainingMs: total, totalMs: total, slashed: false,
    };
    attacks.push(a);
    ev.push({ type: "ATTACK_SPAWN", stage: l.stage, attack: a, spec: attackSpec });
  }

  // Expose a breakable weak point after every 2nd attack during recovery
  let wp = l.weakPoint;
  let atkSinceWp = l.attacksSinceWeakPoint + 1;
  if (!wp && phaseSpec.weakPoint && atkSinceWp >= 2) {
    atkSinceWp = 0;
    [r, seed] = rand(seed);
    wp = {
      id: phaseSpec.weakPoint.id,
      label: phaseSpec.weakPoint.label,
      x: Math.max(0.28, Math.min(0.72, phaseSpec.weakPoint.x + (r - 0.5) * 0.18)),
      y: phaseSpec.weakPoint.y,
      radius: phaseSpec.weakPoint.radius,
      remainingMs: phaseSpec.weakPoint.exposedMs + total,
      breakDamage: phaseSpec.weakPoint.breakDamage,
    };
    ev.push({ type: "WEAK_POINT_SPAWNED", stage: l.stage, label: wp.label });
  }

  const every = telegraph(s, phaseSpec.attackEveryMs);
  return {
    ...withLegend(s, { ...l, attackIndex: l.attackIndex + 1, attackCooldownMs: every + total, attacksSinceWeakPoint: atkSinceWp, weakPoint: wp }),
    attacks, seed, nextId,
  };
}

function tick(s0: GameState, dtMs: number, ev: GameEvent[]): GameState {
  const dt = Math.max(0, Math.min(250, Number.isFinite(dtMs) ? dtMs : 0));
  let s: GameState = {
    ...s0,
    weaponSwitchCooldownMs: Math.max(0, s0.weaponSwitchCooldownMs - dt),
    bombSecretCooldownMs: Math.max(0, s0.bombSecretCooldownMs - dt),
    actBanner: s0.actBanner
      ? (s0.actBanner.remainingMs - dt > 0 ? { ...s0.actBanner, remainingMs: s0.actBanner.remainingMs - dt } : null)
      : null,
    stats: { ...s0.stats, elapsedMs: s0.stats.elapsedMs + dt },
  };

  if (s.pendingNextStage && s.advanceDelayMs > 0) {
    const left = s.advanceDelayMs - dt;
    if (left <= 0) {
      return enterStageState(s, s.pendingNextStage, false, ev);
    }
    s = { ...s, advanceDelayMs: left };
  }

  // combo timers & weak points
  for (const id of STAGE_IDS) {
    const l = s.legends[id];
    const comboTimerMs = l.comboTimerMs > 0 ? Math.max(0, l.comboTimerMs - dt) : 0;
    const combo = l.comboTimerMs > 0 && comboTimerMs <= 0 ? 0 : l.combo;
    const weakPoint = l.weakPoint
      ? (l.weakPoint.remainingMs - dt > 0 ? { ...l.weakPoint, remainingMs: l.weakPoint.remainingMs - dt } : null)
      : null;
    if (comboTimerMs !== l.comboTimerMs || combo !== l.combo || weakPoint !== l.weakPoint) {
      s = withLegend(s, { ...l, comboTimerMs, combo, weakPoint });
    }
  }

  // Fire Sword continuous burn DoT (5 HP/s for 5s)
  if (s.burnRemainingMs > 0 && !resolved(currentLegend(s))) {
    const rem = Math.max(0, s.burnRemainingMs - dt);
    let acc = s.burnTickAccMs + dt;
    s = { ...s, burnRemainingMs: rem, burnTickAccMs: acc };
    while (s.burnTickAccMs >= 1000 && !resolved(currentLegend(s))) {
      s = { ...s, burnTickAccMs: s.burnTickAccMs - 1000 };
      const cur = currentLegend(s);
      const dmg = Math.min(cur.hp, s.burnDps);
      if (dmg > 0) {
        s = applyLegendDamage(s, cur.stage, dmg, "fire", cur.combo, false, null, ev);
        const after = currentLegend(s);
        ev.push({ type: "BURN_TICK", stage: cur.stage, damage: dmg, hp: after.hp });
      }
    }
    if (rem === 0) s = { ...s, burnDps: 0, burnTickAccMs: 0 };
  }

  // attacks
  const keep: IncomingAttack[] = [];
  let hp = s.playerHp;
  let stats = s.stats;
  for (const a0 of s.attacks) {
    const remaining = a0.remainingMs - dt;
    const k = 1 - Math.max(0, remaining) / a0.totalMs;
    const isProj = a0.kind === "destructible_orb" || a0.kind === "bullet_spray";
    const a: IncomingAttack = isProj
      ? { ...a0, remainingMs: remaining, x: a0.sx + (a0.tx - a0.sx) * k, y: a0.sy + (a0.ty - a0.sy) * k, radius: (a0.kind === "bullet_spray" ? 0.018 : 0.022) + 0.052 * k }
      : { ...a0, remainingMs: remaining };
    if (remaining > 0) { keep.push(a); continue; }

    const hits = isProj
      ? !a.slashed
      : a.kind === "lava_spread"
        ? (a.targetLanes ?? []).includes(s.dodgeLane)
        : a.kind === "dodge_lane"
          ? s.dodgeLane === a.targetLane
          : !s.ducking;

    if (a.kind === "dodge_lane" && a.targetLane) {
      ev.push({ type: "LEGEND_BUMP", stage: s.currentStage, targetLane: a.targetLane, hitPlayer: hits });
    }
    if (hits) {
      const dmg = hurt(s, a.damage);
      hp = Math.max(0, hp - dmg);
      stats = { ...stats, hitsTaken: stats.hitsTaken + 1 };
      ev.push({ type: "PLAYER_HIT", damage: dmg, hp, attack: a.name });
    } else if (!isProj) {
      stats = { ...stats, attacksDodged: stats.attacksDodged + 1 };
      ev.push({ type: "DODGED", attack: a.name });
    }
  }
  s = { ...s, attacks: keep, playerHp: hp, stats };
  if (hp <= 0) {
    ev.push({ type: "PLAYER_DIED", stage: s.currentStage });
    return { ...s, coins: 0, screen: "defeat", attacks: [], burnRemainingMs: 0 };
  }

  // current legend acts
  const l = currentLegend(s);
  if (l.status === "hostile") {
    const cd = l.attackCooldownMs - dt;
    s = withLegend(s, { ...l, attackCooldownMs: cd });
    if (cd <= 0) s = spawn(s, currentLegend(s), ev);
  } else if (l.taskActive && l.status === "neutral") {
    const spec = LEGENDS[l.stage].task;
    const counts = spec.kind === "stillness" || (spec.kind === "peace" && s.peaceHeld);
    if (spec.kind === "peace" && !s.peaceHeld && l.taskProgressMs > 0) s = withLegend(s, { ...l, taskProgressMs: 0 });
    if (counts) {
      const p = Math.min(spec.targetMs, l.taskProgressMs + dt);
      s = withLegend(s, { ...currentLegend(s), taskProgressMs: p });
      ev.push({ type: "TASK_PROGRESS", stage: l.stage, progress: p / spec.targetMs });
      if (p >= spec.targetMs) s = tame(s, l.stage, ev);
    }
  }
  return s;
}

function slash(s0: GameState, path: Point[], bounds: Rect | null, ev: GameEvent[]): GameState {
  if (!path.length) return s0;
  let s = s0;
  const l0 = currentLegend(s);
  if (l0.taskActive && LEGENDS[l0.stage].task.kind !== "riddle") {
    ev.push({ type: "TASK_FAILED", stage: l0.stage });
    s = withLegend(s, { ...l0, taskProgressMs: 0, taskActive: LEGENDS[l0.stage].task.kind === "stillness" ? true : l0.taskActive });
  }

  // 1. Projectiles & bullet sprays first (deflect + counter-damage to boss!)
  let deflected = 0;
  let totalCounter = 0;
  const attacks = s.attacks.map((a) => {
    const isProj = a.kind === "destructible_orb" || a.kind === "bullet_spray";
    if (!isProj || a.slashed || !pathHitsCircle(path, a, a.radius + 0.025)) return a;
    deflected++;
    const counter = a.counterDamage ?? 0;
    totalCounter += counter;
    ev.push({ type: "DEFLECT", attackId: a.id, x: a.x, y: a.y, counterDamage: counter });
    return { ...a, slashed: true, remainingMs: 0 };
  });
  if (deflected) {
    s = {
      ...s,
      attacks: attacks.filter((a) => !a.slashed),
      stats: { ...s.stats, projectilesSlashed: s.stats.projectilesSlashed + deflected },
    };
    if (totalCounter > 0 && !resolved(currentLegend(s))) {
      const cur = currentLegend(s);
      s = applyLegendDamage(s, cur.stage, totalCounter, s.weapon, cur.combo + 1, false, null, ev);
    }
    return s;
  }

  // 2. Weak point check
  const lWp = currentLegend(s);
  if (lWp.weakPoint && !resolved(lWp) && pathHitsCircle(path, lWp.weakPoint, lWp.weakPoint.radius + 0.02)) {
    const wp = lWp.weakPoint;
    return applyLegendDamage(s, lWp.stage, wp.breakDamage, s.weapon, lWp.combo + 1, true, { x: wp.x, y: wp.y }, ev);
  }

  // 3. Legend body slash
  const l = currentLegend(s);
  if (!bounds || !pathCrossesRect(path, bounds) || l.status === "slain") return s;
  const betrayed = l.status === "tamed" || (l.status === "neutral" && l.pacifiedOnce);
  if (betrayed) {
    const nextMult = Math.min(16, l.damageMultiplier * 2);
    const wasTamed = l.status === "tamed";
    ev.push({ type: "GUILT", stage: l.stage, damageMultiplier: nextMult });
    s = withLegend(
      wasTamed ? { ...s, stats: { ...s.stats, tamed: Math.max(0, s.stats.tamed - 1) } } : s,
      { ...l, status: "neutral", enraged: true, pacifiedOnce: false, damageMultiplier: nextMult, attackCooldownMs: 650 },
    );
  }
  const lNow = currentLegend(s);
  const wasForm1 = lNow.form === 1 && !!LEGENDS[lNow.stage].form2;
  s = provoke(s, lNow.stage, "slash", betrayed || lNow.stage === "forest", ev);
  if (betrayed) {
    const afterBetray = currentLegend(s);
    s = withLegend(s, { ...afterBetray, attackCooldownMs: Math.min(afterBetray.attackCooldownMs, 650) });
  }
  if (wasForm1) return s;

  const cur = currentLegend(s);
  const wSpec = WEAPONS[s.weapon];
  if (s.weapon === "bomb" && s.bombSecretCooldownMs > 0) {
    ev.push({ type: "BOMB_COOLDOWN_DUD", remainingMs: s.bombSecretCooldownMs });
    return s;
  }

  const combo = cur.comboTimerMs > 0 ? cur.combo + 1 : 1;
  const dmg = wSpec.damage;
  if (s.weapon === "fire") {
    s = { ...s, burnRemainingMs: wSpec.dotDurationMs, burnTickAccMs: 0, burnDps: wSpec.dotDps };
  } else if (s.weapon === "bomb") {
    const mid = path[Math.floor(path.length / 2)]!;
    s = { ...s, bombSecretCooldownMs: wSpec.secretCooldownMs };
    ev.push({ type: "BOMB_BLAST", x: mid.x, y: mid.y, damage: dmg });
  }
  return applyLegendDamage(s, cur.stage, dmg, s.weapon, combo, false, null, ev);
}

function negotiate(s: GameState, event: NegotiationEvent, source: "ai" | "offline", ev: GameEvent[]): GameState {
  const l = currentLegend(s);
  if (l.status === "slain") return s;
  switch (event) {
    case "provoke":
    case "enrage": {
      const forceEnrage = event === "enrage";
      if (l.status === "tamed" || (l.status === "neutral" && l.pacifiedOnce)) {
        const nextMult = Math.min(16, l.damageMultiplier * 2);
        const wasTamed = l.status === "tamed";
        ev.push({ type: "GUILT", stage: l.stage, damageMultiplier: nextMult });
        const betrayedState = withLegend(
          wasTamed ? { ...s, stats: { ...s.stats, tamed: Math.max(0, s.stats.tamed - 1) } } : s,
          { ...l, status: "neutral", enraged: true, pacifiedOnce: false, damageMultiplier: nextMult },
        );
        return provoke(betrayedState, l.stage, "provoke", true, ev);
      }
      return provoke(s, l.stage, "provoke", forceEnrage, ev);
    }
    case "trust_up": {
      if (l.status === "tamed") return talkCoins(s, l.stage, COINS.TRUST_UP, "trust_up", ev);
      const trust = Math.min(TRUST.MAX, l.trust + TRUST.STEP);
      let nextSeed = s.seed;
      let calmed = false;
      if (l.status === "hostile") {
        let r: number;
        [r, nextSeed] = rand(s.seed);
        calmed = r < CALM_CHANCE;
      }
      const nextStatus = calmed ? ("neutral" as const) : l.status;
      const autoTask = nextStatus === "neutral" && LEGENDS[l.stage].task.kind !== "riddle" && trust >= TRUST.TASK;
      let n = withLegend({ ...s, seed: nextSeed }, {
        ...l,
        trust,
        status: nextStatus,
        ...(calmed ? { enraged: false, pacifiedOnce: true, attackCooldownMs: 1500 } : {}),
        ...(autoTask && !l.taskActive ? { taskActive: true, taskProgressMs: 0 } : {}),
      });
      if (calmed) { ev.push({ type: "CALMED", stage: l.stage }); n = { ...n, attacks: [] }; }
      ev.push({ type: "TRUST", stage: l.stage, trust });
      return talkCoins(n, l.stage, COINS.TRUST_UP, "trust_up", ev);
    }
    case "give_coins": {
      if (l.status === "hostile") {
        const [r, nextSeed] = rand(s.seed);
        if (r >= CALM_CHANCE) return { ...s, seed: nextSeed };
        let n = withLegend({ ...s, seed: nextSeed, attacks: [] }, {
          ...l, status: "neutral", enraged: false, pacifiedOnce: true, attackCooldownMs: 1500,
        });
        ev.push({ type: "CALMED", stage: l.stage });
        return talkCoins(n, l.stage, COINS.GIVE, "give_coins", ev);
      }
      return talkCoins(s, l.stage, COINS.GIVE, "give_coins", ev);
    }
    case "secret_solved": {
      if (l.status === "tamed") return talkCoins(s, l.stage, COINS.SECRET, "secret_solved", ev);
      const hadTrust = l.trust >= TRUST.TASK;
      const trust = Math.min(TRUST.MAX, Math.max(l.trust + TRUST.STEP, TRUST.AI_TAME));
      const autoTask = LEGENDS[l.stage].task.kind !== "riddle";
      let n = withLegend(s, {
        ...l, trust,
        ...(autoTask && !l.taskActive ? { taskActive: true, taskProgressMs: 0 } : {}),
        ...(l.status === "hostile" ? { status: "neutral" as const, enraged: false, pacifiedOnce: true, attackCooldownMs: 1500 } : {}),
      });
      if (l.status === "hostile") { ev.push({ type: "CALMED", stage: l.stage }); n = { ...n, attacks: [] }; }
      if (hadTrust) return tame(n, l.stage, ev);
      let got: number;
      [n, got] = award(n, l.stage, COINS.SECRET);
      ev.push({ type: "SECRET_SOLVED", stage: l.stage, coins: got });
      ev.push({ type: "TRUST", stage: l.stage, trust });
      return checkVictory(n, ev);
    }
    case "tame_success": {
      if (l.status === "tamed") return s;
      const task = LEGENDS[l.stage].task;
      const ok = l.status !== "hostile" && l.trust >= (source === "ai" ? TRUST.AI_TAME : TRUST.TASK)
        && (task.kind === "riddle" || l.taskProgressMs >= task.targetMs);
      if (!ok) { ev.push({ type: "NEED_TRUST", stage: l.stage }); return s; }
      return tame(s, l.stage, ev);
    }
  }
}

function talkCoins(s: GameState, stage: StageId, amount: number, reason: NegotiationEvent, ev: GameEvent[]): GameState {
  const l = s.legends[stage];
  const room = Math.max(0, Math.min(amount, COINS.TALK_CAP - l.talkCoinsAwarded));
  if (!room) return s;
  let n = withLegend(s, { ...l, talkCoinsAwarded: l.talkCoinsAwarded + room });
  let got: number;
  [n, got] = award(n, stage, room);
  if (got < room) n = withLegend(n, { ...n.legends[stage], talkCoinsAwarded: l.talkCoinsAwarded + got });
  if (got) ev.push({ type: "COINS", stage, amount: got, reason });
  return checkVictory(n, ev);
}

export function stepGame(state: GameState, action: GameAction): Step {
  const ev: GameEvent[] = [];
  const s = state;
  const playing = s.screen === "playing";
  const same = (): Step => ({ state: s, events: [] });
  switch (action.type) {
    case "START": {
      if (s.screen !== "title") return same();
      const base = { ...s, screen: "playing" as const, relaxedMode: action.relaxed ?? s.relaxedMode };
      return { state: enterStageState(base, base.currentStage, false, ev), events: ev };
    }
    case "TICK": return playing ? { state: tick(s, action.dtMs, ev), events: ev } : same();
    case "SLASH": return playing ? { state: slash(s, action.path, action.legendBounds, ev), events: ev } : same();
    case "SELECT_WEAPON": {
      if (!playing || s.weapon === action.weapon) return same();
      if (s.weaponSwitchCooldownMs > 0) {
        ev.push({ type: "WEAPON_COOLDOWN", remainingMs: s.weaponSwitchCooldownMs });
        return { state: s, events: ev };
      }
      ev.push({ type: "WEAPON_CHANGED", weapon: action.weapon });
      return { state: { ...s, weapon: action.weapon, weaponSwitchCooldownMs: WEAPON_SWITCH_COOLDOWN_MS }, events: ev };
    }
    case "SET_LANE": return playing && s.dodgeLane !== action.lane ? { state: { ...s, dodgeLane: action.lane }, events: [] } : same();
    case "SET_DUCK": return playing && s.ducking !== action.ducking ? { state: { ...s, ducking: action.ducking }, events: [] } : same();
    case "SET_PEACE": return s.peaceHeld !== action.held ? { state: { ...s, peaceHeld: action.held }, events: [] } : same();
    case "NEGOTIATE": return playing ? { state: negotiate(s, action.event, action.source, ev), events: ev } : same();
    case "BEGIN_TASK": {
      const l = currentLegend(s);
      if (!playing || resolved(l) || l.status === "hostile") return same();
      if (l.trust < TRUST.TASK) { ev.push({ type: "NEED_TRUST", stage: l.stage }); return { state: s, events: ev }; }
      ev.push({ type: "TASK_STARTED", stage: l.stage });
      return { state: withLegend(s, { ...l, taskActive: true, taskProgressMs: 0 }), events: ev };
    }
    case "ANSWER_RIDDLE": {
      const l = currentLegend(s);
      if (!playing || LEGENDS[l.stage].task.kind !== "riddle" || resolved(l) || l.status === "hostile") return same();
      if (l.trust < TRUST.TASK) { ev.push({ type: "NEED_TRUST", stage: l.stage }); return { state: s, events: ev }; }
      if (riddleCorrect(l.riddle, action.text)) return { state: tame(s, l.stage, ev), events: ev };
      ev.push({ type: "RIDDLE_WRONG", stage: l.stage });
      return { state: s, events: ev };
    }
    case "SWITCH_STAGE": {
      if (!playing || s.currentStage === action.stage) return same();
      return { state: enterStageState(s, action.stage, false, ev), events: ev };
    }
    case "NEXT_STAGE": {
      const next = canAdvanceStage(s);
      if (!next) return same();
      return { state: enterStageState(s, next, false, ev), events: ev };
    }
    case "SET_ANCHOR":
      if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return same();
      return { state: { ...s, legendAnchor: { x: Math.max(0, Math.min(1, action.x)), y: Math.max(0, Math.min(1, action.y)) } }, events: [] };
    case "SET_RELAXED": return { state: { ...s, relaxedMode: action.on }, events: [] };
    case "DISMISS_BANNER": return s.actBanner ? { state: { ...s, actBanner: null }, events: [] } : same();
    case "PAUSE": return playing ? { state: { ...s, screen: "paused" }, events: [] } : same();
    case "RESUME": return s.screen === "paused" ? { state: { ...s, screen: "playing" }, events: [] } : same();
    case "REPLAY": {
      if (s.screen === "playing" || s.screen === "paused") return same();
      const n0 = { ...initGameState(s.seed, s.relaxedMode), screen: "playing" as const };
      ev.push({ type: "REPLAYED" });
      return { state: enterStageState(n0, "forest", true, ev), events: ev };
    }
  }
}
