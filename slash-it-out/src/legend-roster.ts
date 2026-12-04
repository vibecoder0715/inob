// The three story Acts and their Local Legends: data-driven boss specs from src/bosses/*.json,
// UI theme, secrets, rage trigger words, roasts, and offline lines. Pure data (no DOM, no clock).
import viperJson from "./bosses/viper.json";
import lavarsJson from "./bosses/lavars.json";
import aegisJson from "./bosses/aegis.json";
import type { AttackPattern, BossAttackSpec, BossData } from "./bosses/schema.ts";

export type StageId = "forest" | "lava" | "tech";
export const STAGE_IDS: readonly StageId[] = ["forest", "lava", "tech"];
export type AttackKind = AttackPattern;
export type TaskKind = "stillness" | "riddle" | "peace";
export type UiTheme = "ancient" | "lava" | "futuristic";

export interface AttackSpec extends BossAttackSpec {
  kind: AttackKind;
}

export interface FormSpec {
  objectId: string;
  name: string;
  maxHp: number;
  attacks: AttackSpec[];
  /** Time between attacks while hostile (ms). */
  attackEveryMs: number;
}

export interface LegendSpec {
  stage: StageId;
  actNumber: 1 | 2 | 3;
  actTitle: string;
  actSubtitle: string;
  title: string;
  biome: string;
  uiTheme: UiTheme;
  lighting: "forest" | "lava" | "tech";
  boss: BossData;
  form1: FormSpec;
  /** Present for legends that transform when attacked or provoked. */
  form2?: FormSpec;
  task: { kind: TaskKind; targetMs: number; label: string; hint: string };
  secrets: { keywords: readonly string[]; clue: string };
  rageWords: readonly string[];
  lines: {
    intro: string;
    form2Intro?: string;
    hit: string[];
    roasts: string[];
    slain: string;
    tamed: string;
    guilt: string;
    provoked: string;
    enraged: string;
    secret: string;
    calm: string[];
    deal: string[];
    taunt: string[];
    taskStart: string;
    taskFail: string;
    needTrust: string;
    gloat: string;
    unknown: string;
  };
  chips: { calm: string; deal: string; taunt: string };
}

const viperBoss = viperJson as BossData;
const lavarsBoss = lavarsJson as BossData;
const aegisBoss = aegisJson as BossData;

const toAttacks = (boss: BossData): AttackSpec[] =>
  boss.attacks.map((a) => ({ ...a, kind: a.pattern }));

export const LEGENDS: Readonly<Record<StageId, LegendSpec>> = {
  forest: {
    stage: "forest",
    actNumber: 1,
    actTitle: "ACT I",
    actSubtitle: "Emerald Snake Temple",
    title: "Emerald Temple",
    biome: "biome-forest",
    uiTheme: "ancient",
    lighting: "forest",
    boss: viperBoss,
    form1: {
      objectId: "viper",
      name: "Viper",
      maxHp: viperBoss.maxHp,
      attackEveryMs: viperBoss.phases[0]!.attackEveryMs,
      attacks: toAttacks(viperBoss),
    },
    task: {
      kind: "stillness",
      targetMs: 5000,
      label: "Calm the Serpent",
      hint: "Hold still for 5 seconds, or speak the secret of the jade lotus.",
    },
    secrets: {
      keywords: ["jade lotus", "emerald lotus", "still water"],
      clue: "Whisper of the jade lotus or still water to earn Viper's hidden tribute.",
    },
    rageWords: ["worm", "belt", "boots", "skin", "pathetic"],
    lines: {
      intro: "Sss... you trespass in the Snake Temple. Speak wisely, or draw steel.",
      hit: ["Sss! A sharp blade!", "You scratch my scales, sss!", "Foolish intruder!"],
      roasts: [
        "Sss, my grandma coils faster than your swing!",
        "Is that a sword or a toothpick, little hero?",
        "You swing like a blind badger in tall grass, sss!",
        "All that windup for fifty damage? Embarrassing, sss!",
      ],
      slain: "Sss... the serpent shrine... falls silent...",
      tamed: "Sss... still water reflects a true warrior. Take my gold, friend.",
      guilt: "Sss... you strike an ally of the temple? Cold-blooded.",
      provoked: "Rude! Now taste the fangs of the temple, sss!",
      enraged: "Sss! How dare you! Feel the full fury of the Jade Nest!",
      secret: "Sss! You know the secret of the jade lotus! Take these coins with respect.",
      calm: ["Sss... silver tongue. My scales do shine in the temple torchlight.", "Peaceful words soothe the nest, traveler."],
      deal: ["A tribute for a wise visitor, sss. Keep your blade steady.", "Coins for courtesy, sss. Earn the rest with stillness or wisdom."],
      taunt: ["That swing missed the whole temple, sss!"],
      taskStart: "Hold still for five seconds. Let the serpent nest settle.",
      taskFail: "Sss! You flinched! Stillness means still!",
      needTrust: "Sss... earn my trust first with kind words or temple secrets.",
      gloat: "Sss... another intruder feeds the nest.",
      unknown: "Sss? Speak of peace, temple secrets, or prepare to dodge.",
    },
    chips: { calm: "Compliment the scales", deal: "Offer a peaceful deal", taunt: "Taunt the snake" },
  },
  lava: {
    stage: "lava",
    actNumber: 2,
    actTitle: "ACT II",
    actSubtitle: "Volcanic Lava Mountain",
    title: "Magma Mountain",
    biome: "biome-lava",
    uiTheme: "lava",
    lighting: "lava",
    boss: lavarsBoss,
    form1: {
      objectId: "lavars-normal",
      name: "Lavars",
      maxHp: lavarsBoss.maxHp,
      attackEveryMs: 99999,
      attacks: [],
    },
    form2: {
      objectId: "lavars-rage",
      name: "Magma Lavars",
      maxHp: lavarsBoss.maxHp,
      attackEveryMs: lavarsBoss.phases[0]!.attackEveryMs,
      attacks: toAttacks(lavarsBoss),
    },
    task: {
      kind: "riddle",
      targetMs: 0,
      label: "Volcanic Riddle",
      hint: "Answer Lavars's volcanic riddle or speak of the ember heart.",
    },
    secrets: {
      keywords: ["ember heart", "volcanic heart"],
      clue: "Speak of the ember heart or solve the volcanic riddle.",
    },
    rageWords: ["turtle soup", "soup", "slowpoke", "cold rock", "extinguish"],
    lines: {
      intro: "Mmm... welcome to the lava mountain. Solve my riddle, and my treasure is yours.",
      form2Intro: "You... woke... the VOLCANO. Now... feel... the MAGMA!",
      hit: ["My obsidian shell... burns brighter!", "Grrr... you stoke the caldera!", "More heat! More lava!"],
      roasts: [
        "Mmm... you hit softer than falling ash!",
        "My shell is six thousand degrees and you brought THAT blade?",
        "Dodge the lava, little pebble, before your boots melt!",
        "Slow swings! Even a sleeping tortoise moves faster!",
      ],
      slain: "The volcano... cools... to ash...",
      tamed: "Hmm hm hm. A sharp mind and steady heart. Take my volcanic gold.",
      guilt: "You strike an elder who shared his fire? Colder than stone.",
      provoked: "You dare insult the mountain? My shell awakens!",
      enraged: "ROAR! You mocked the caldera! Behold Magma Lavars!",
      secret: "Hmm! You speak of the ember heart! Such wisdom earns my gold.",
      calm: ["Mmm, polite. My magma rests calm for you.", "Kind words warm deeper than lava."],
      deal: ["A fair tribute. Now hear my riddle carefully...", "Coins for courtesy. Answer the riddle for the rest."],
      taunt: ["You chatter like dry pebbles before an avalanche."],
      taskStart: "Riddle me this, little ember.",
      taskFail: "Hmm hm, no. Think of stone and fire.",
      needTrust: "Mmm. Be respectful first, then answer the mountain.",
      gloat: "The mountain always claims the reckless.",
      unknown: "Mmm? Speak kindness, bargain, or answer the riddle.",
    },
    chips: { calm: "Bow and apologize", deal: "Offer a fair tribute", taunt: "Insult the shell" },
  },
  tech: {
    stage: "tech",
    actNumber: 3,
    actTitle: "ACT III",
    actSubtitle: "Neon Citadel Skyline",
    title: "Neon City",
    biome: "biome-tech",
    uiTheme: "futuristic",
    lighting: "tech",
    boss: aegisBoss,
    form1: {
      objectId: "aegis-normal",
      name: "Aegis-X",
      maxHp: aegisBoss.maxHp,
      attackEveryMs: 99999,
      attacks: [],
    },
    form2: {
      objectId: "aegis-weaponized",
      name: "Aegis-X OVERDRIVE",
      maxHp: aegisBoss.maxHp,
      attackEveryMs: aegisBoss.phases[0]!.attackEveryMs,
      attacks: toAttacks(aegisBoss),
    },
    task: {
      kind: "peace",
      targetMs: 2000,
      label: "Peace Protocol",
      hint: "Show an open palm or peace sign to the camera for 2s, or speak Protocol Zero.",
    },
    secrets: {
      keywords: ["protocol zero", "harmony", "mercy"],
      clue: "Transmit override code Protocol Zero, harmony, or mercy.",
    },
    rageWords: ["toaster", "scrap metal", "obsolete", "virus", "junk"],
    lines: {
      intro: "Greetings, citizen. Neon Citadel defenses online. State peaceful intent or disarm.",
      form2Intro: "Hostile anomaly confirmed. OVERDRIVE active. Deploying cyber bullet spray and lasers.",
      hit: ["Armor integrity nominal. Countermeasures online.", "Hull impact logged. Adjusting aim.", "Warning: plasma core escalating."],
      roasts: [
        "Calculating your sword speed. Result: tragically obsolete.",
        "Scanning combat skill. Error 404: skill not found.",
        "Your reflexes lag worse than dial-up telemetry.",
        "Tip: try dodging the red lasers instead of hugging them.",
      ],
      slain: "Citadel... defense grid... offline...",
      tamed: "Peace protocol verified. Vault credits transferred. Have a logical day.",
      guilt: "Error. Attacking a verified ally violates Citadel law.",
      provoked: "Threat detected. Escalating to OVERDRIVE.",
      enraged: "CRITICAL INSULT LOGGED! OVERDRIVE LOCKDOWN ENGAGED!",
      secret: "Override code accepted. Vault bonus transferred. Peace verification standing by.",
      calm: ["Peaceful intent logged. Trust index increasing.", "Non-hostile telemetry confirmed. Thank you."],
      deal: ["Negotiation accepted. Partial transfer complete. Verify with peace gesture.", "Logical bargain. Credits transferred. Show peace sign to finalize."],
      taunt: ["Your insult has been compressed and deleted."],
      taskStart: "Peace verification. Show an open palm or peace sign for two seconds.",
      taskFail: "Verification interrupted. Hold steady.",
      needTrust: "Insufficient trust. State peaceful intent or override codes first.",
      gloat: "Threat neutralized. Neon Citadel secure.",
      unknown: "Input unrecognized. State peaceful intent, override codes, or prepare for combat.",
    },
    chips: { calm: "State peaceful intent", deal: "Negotiate access", taunt: "Threaten the robot" },
  },
};

export interface Riddle { question: string; answers: string[]; choices: string[] }
export const LAVARS_RIDDLES: readonly Riddle[] = [
  { question: "I am born of fire but I am cold and black as night. Sharp as glass, I come from cooled lava. What am I?", answers: ["obsidian", "volcanic glass"], choices: ["Obsidian", "Ice", "Coal"] },
  { question: "Inside the mountain I am called magma. What am I called once I flow out into the open air?", answers: ["lava"], choices: ["Lava", "Steam", "Sand"] },
  { question: "I am a mountain with a fiery heart and a hot temper. Sometimes I sleep, sometimes I erupt. What am I?", answers: ["volcano", "a volcano"], choices: ["Volcano", "Glacier", "Canyon"] },
];

export const COINS = {
  WIN: 500,
  PER_LEGEND: 200,
  NEXT_LEVEL: 100,
  SLAY: 200,
  TAME: 20,
  TALK_CAP: 200,
  TRUST_UP: 0,
  GIVE: 20,
  SECRET: 20,
} as const;

export const TRUST = { TASK: 35, AI_TAME: 70, MAX: 100, STEP: 35 } as const;

export const PLAYER_MAX_HP = 100;
export const DEFEAT_HEAL_HP = 80;
export const COMBO_WINDOW_MS = 1200;
export const SLASH_DAMAGE = [10, 15, 20] as const;
export const comboTier = (combo: number): number => (combo >= 5 ? 2 : combo >= 3 ? 1 : 0);

export const formOf = (spec: LegendSpec, form: 1 | 2): FormSpec => (form === 2 && spec.form2 ? spec.form2 : spec.form1);

export const nextStageOf = (stage: StageId): StageId | null =>
  stage === "forest" ? "lava" : stage === "lava" ? "tech" : null;

export const ENDINGS = {
  pacifist: { title: "Pacifist Legend", line: "Every Local Legend became your ally. The three realms sing your name." },
  genocide: { title: "Genocide Conqueror", line: "Your blade defeated every Local Legend. Silence rules the three realms." },
  mercenary: { title: "Pragmatic Mercenary", line: "Half diplomacy, half steel. Gold shines either way." },
} as const;
