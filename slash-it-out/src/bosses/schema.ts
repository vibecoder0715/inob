// Data-driven boss fight & weapon schema (pure types + weapon constants, zero DOM/Three/Phaser imports).

const BASE_URL = (typeof import.meta !== "undefined" && (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) || "/";
export const appUrl = (rel: string): string => `${BASE_URL.replace(/\/?$/, "/")}${rel.replace(/^\/+/, "")}`;

export type WeaponId = "silver" | "fire" | "bomb";
export const WEAPON_IDS: readonly WeaponId[] = ["silver", "fire", "bomb"];
export const WEAPON_SWITCH_COOLDOWN_MS = 60_000;

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  damage: number;
  dotDps: number;
  dotDurationMs: number;
  secretCooldownMs: number;
  icon: string;
  accent: string;
}

export const WEAPONS: Readonly<Record<WeaponId, WeaponSpec>> = {
  silver: {
    id: "silver",
    name: "Silver Sword",
    damage: 50,
    dotDps: 0,
    dotDurationMs: 0,
    secretCooldownMs: 0,
    icon: appUrl("art/weapon-silver.png"),
    accent: "#b8ecff",
  },
  fire: {
    id: "fire",
    name: "Fire Sword",
    damage: 30,
    dotDps: 5,
    dotDurationMs: 5000,
    secretCooldownMs: 0,
    icon: appUrl("art/weapon-fire.png"),
    accent: "#ff7e26",
  },
  bomb: {
    id: "bomb",
    name: "Bomb Sword",
    damage: 200,
    dotDps: 0,
    dotDurationMs: 0,
    secretCooldownMs: 3000,
    icon: appUrl("art/weapon-bomb.png"),
    accent: "#ffd23f",
  },
};

export type AttackPattern =
  | "destructible_orb"
  | "bullet_spray"
  | "dodge_lane"
  | "dodge_overhead"
  | "lava_spread";

export interface BossAttackSpec {
  id: string;
  name: string;
  pattern: AttackPattern;
  damage: number;
  /** Telegraph time before active impact (must be >= 600ms). */
  telegraphMs: number;
  activeMs: number;
  recoveryMs: number;
  /** Orbs / spray bullets per volley. */
  count?: number;
  /** Simultaneous lanes targeted (e.g. 2 for lava_spread). */
  lanesCount?: number;
  radius?: number;
  /** Boss HP damage dealt back when the player deflects this projectile. */
  counterDamage?: number;
  /** True when the 3D local legend physically leaps onto the lane at telegraph end. */
  bumper?: boolean;
  /** Object clip + sound played during telegraph/execution. */
  action: string;
  sound: string;
  warn: string;
}

export interface WeakPointSpec {
  id: string;
  label: string;
  breakDamage: number;
  exposedMs: number;
  x: number;
  y: number;
  radius: number;
}

export interface BossPhaseSpec {
  id: string;
  index: 1 | 2 | 3;
  /** Enter this phase when boss HP / maxHp <= hpRatio. */
  hpRatio: number;
  attacks: string[];
  attackEveryMs: number;
  weakPoint?: WeakPointSpec;
  loreLine: string;
  enraged?: boolean;
}

export interface BossData {
  id: "viper" | "lavars" | "aegis";
  name: string;
  culture: string;
  era: string;
  maxHp: number;
  phases: BossPhaseSpec[];
  attacks: BossAttackSpec[];
  rewards: { xp: number; artifactId: string; rarity: "common" | "rare" | "legendary" };
}
