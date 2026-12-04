// Generates every Slash It Out! sound effect procedurally (deterministic, CC0 by construction).
// Per-object sounds go into each object's own sounds/ folder (objects are folder-isolated);
// app-level jingles (victory, defeat, transform) go into public/sfx/.
//   npm run make:sounds --workspace slash-it-out
import { join } from "node:path";
import { biquad, drive, echo, env, fm, mix, noise, osc, rng, shape, writeWav } from "../../skeleton-tools/sfx/synth.ts";

const ROOT = join(import.meta.dirname, "..");
type Gen = () => Float32Array;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- building blocks
const thump = (f0: number, len: number, seed: number): Float32Array => mix(len, [
  { x: shape(osc((t) => f0 * (0.45 + 0.55 * Math.exp(-t * 18)), "sine", len), (t) => env(t, 0.002, len, 2.2)), gain: 1 },
  { x: shape(biquad(noise(len, seed), "lp", (t) => 900 * Math.exp(-t * 8) + 80), (t) => env(t, 0.001, len * 0.6, 2)), gain: 0.6 },
]);

const growl = (f0: number, len: number, seed: number, rough: number): Float32Array => {
  const r = rng(seed);
  const jitter = Array.from({ length: 64 }, () => r() * 2 - 1);
  const f = (t: number) => f0 * (1 + 0.06 * Math.sin(t * 7) + 0.05 * jitter[Math.floor(t * 30) % 64]!);
  const voice = biquad(osc(f, "saw", len), "lp", (t) => 700 + 500 * Math.sin(Math.PI * t / len), 1.4);
  const am = shape(voice, (t) => 0.6 + 0.4 * Math.sin(t * TAU * (22 + 6 * Math.sin(t * 3))));
  const breath = biquad(noise(len, seed + 1), "bp", () => f0 * 6, 1.2);
  return shape(drive(mix(len, [{ x: am, gain: 1 }, { x: breath, gain: rough }]), 2.5), (t) => env(t, 0.12, len, 1.4));
};

const chime = (freqs: number[], step: number, len: number): Float32Array => mix(step * freqs.length + len, freqs.map((f, i) => ({
  x: mix(len, [
    { x: shape(osc(() => f, "sine", len), (t) => env(t, 0.003, len, 2.5)), gain: 1 },
    { x: shape(osc(() => f * 2.01, "sine", len), (t) => env(t, 0.002, len * 0.5, 3)), gain: 0.3 },
  ]),
  at: i * step,
  gain: 0.8,
})));

// ---------------------------------------------------------------- effects
const hit: Gen = () => {
  const crack = shape(biquad(noise(0.12, 21), "hp", () => 1800), (t) => env(t, 0.0005, 0.12, 4));
  const ring = shape(fm(() => 1240, 1.41, (t) => 4 * Math.exp(-t * 20), 0.45), (t) => env(t, 0.001, 0.45, 3));
  return mix(0.5, [{ x: thump(140, 0.25, 22), gain: 0.9 }, { x: crack, gain: 0.7 }, { x: ring, gain: 0.35 }]);
};

const spit: Gen = () => {
  const wet = shape(biquad(noise(0.35, 31), "bp", (t) => 2600 - 1800 * t / 0.35, 1.5), (t) => env(t, 0.004, 0.35, 2) * (0.7 + 0.3 * Math.sin(t * 180)));
  const blob = shape(osc((t) => 380 * Math.exp(-t * 6), "sine", 0.18), (t) => env(t, 0.002, 0.18, 2));
  return mix(0.4, [{ x: wet, gain: 0.9 }, { x: blob, gain: 0.5 }]);
};

const hiss: Gen = () => {
  const len = 1.3;
  return shape(biquad(noise(len, 41), "hp", (t) => 3500 + 2000 * Math.sin(Math.PI * t / len)), (t) => env(t, 0.18, len, 1.2) * (0.75 + 0.25 * Math.sin(t * 38)));
};

// Pregenerated serpent "sss / zzzz" vocal hiss used whenever Viper says "Sss..."
const sss: Gen = () => {
  const len = 0.52;
  const air = shape(
    biquad(biquad(noise(len, 42), "hp", () => 3400), "bp", (t) => 5600 - 1100 * (t / len), 1.3),
    (t) => env(t, 0.035, len, 1.35) * (0.72 + 0.28 * Math.sin(t * TAU * 36)),
  );
  const buzz = shape(
    biquad(osc((t) => 225 - 25 * (t / len), "saw", len), "bp", (t) => 2800 + 900 * Math.sin(t * 14), 1.8),
    (t) => env(t, 0.03, len, 1.4) * (0.65 + 0.35 * Math.sin(t * TAU * 42)),
  );
  return mix(len, [{ x: air, gain: 0.95 }, { x: buzz, gain: 0.38 }]);
};

const roar: Gen = () => echo(growl(105, 1.4, 51, 0.5), 0.09, 0.3, 0.25, 0.3);
const roarDeep: Gen = () => {
  const len = 2.0;
  const sub = shape(osc((t) => 42 + 6 * Math.sin(t * 4), "sine", len), (t) => env(t, 0.2, len, 1.2));
  return echo(mix(len, [{ x: growl(58, len, 61, 0.7), gain: 1 }, { x: sub, gain: 0.8 }]), 0.14, 0.35, 0.3, 0.5);
};

const slam: Gen = () => {
  const rumble = shape(biquad(noise(1.2, 71), "lp", () => 160), (t) => env(t, 0.01, 1.2, 1.6));
  return mix(1.3, [{ x: thump(70, 0.7, 72), gain: 1 }, { x: rumble, at: 0.02, gain: 1.6 }, { x: thump(48, 0.9, 73), at: 0.015, gain: 0.7 }]);
};

const rock: Gen = () => {
  const r = rng(81);
  const parts = [{ x: thump(110, 0.35, 82), at: 0, gain: 1 }];
  for (let i = 0; i < 14; i++) {
    const len = 0.03 + r() * 0.06;
    parts.push({ x: shape(biquad(noise(len, 90 + i), "bp", () => 600 + r() * 2200, 2), (t) => env(t, 0.001, len, 2)), at: 0.01 + r() * 0.35, gain: 0.4 + r() * 0.5 });
  }
  return mix(0.6, parts);
};

const scan: Gen = () => {
  const beeps = [0, 0.18, 0.36].map((at, i) => ({ x: shape(osc(() => 1320 + i * 220, "sine", 0.09), (t) => env(t, 0.004, 0.09, 1.5)), at, gain: 0.6 }));
  const sweep = shape(fm((t) => 500 + 2200 * t / 1.0, 0.5, () => 1.5, 1.0), (t) => 0.35 * env(t, 0.1, 1.0, 1));
  return echo(mix(1.1, [...beeps, { x: sweep, at: 0.05, gain: 1 }]), 0.08, 0.3, 0.3, 0.2);
};

const alarm: Gen = () => {
  const len = 1.6;
  const tone = osc((t) => (Math.floor(t / 0.2) % 2 ? 660 : 880), "square", len);
  return shape(biquad(tone, "lp", () => 2400, 1), (t) => env(t, 0.01, len, 0.6));
};

const plasma: Gen = () => {
  const charge = shape(fm((t) => 180 + 900 * Math.pow(t / 0.45, 2), 2, () => 3, 0.45), (t) => env(t, 0.4, 0.45, 0.5));
  const zap = shape(fm((t) => 1400 * Math.exp(-t * 9) + 120, 0.5, (t) => 6 * Math.exp(-t * 6), 0.45), (t) => env(t, 0.002, 0.45, 2));
  const fizz = shape(biquad(noise(0.3, 101), "hp", () => 4000), (t) => env(t, 0.001, 0.3, 3));
  return mix(1.0, [{ x: charge, gain: 0.55 }, { x: zap, at: 0.45, gain: 1 }, { x: fizz, at: 0.45, gain: 0.4 }]);
};

const laser: Gen = () => {
  const len = 0.9;
  const beam = shape(fm((t) => 2400 * Math.exp(-t * 5) + 300, 1.003, () => 2.5, len), (t) => env(t, 0.003, len, 1.6));
  const hum = shape(biquad(osc(() => 110, "saw", len), "bp", () => 900, 4), (t) => env(t, 0.05, len, 1));
  return echo(mix(len, [{ x: beam, gain: 1 }, { x: hum, gain: 0.4 }]), 0.06, 0.3, 0.25, 0.2);
};

const deflect: Gen = () => {
  const clang = mix(0.8, [2140, 3310, 4870].map((f, i) => ({ x: shape(osc(() => f, "sine", 0.8), (t) => env(t, 0.0005, 0.8 - i * 0.2, 3)), gain: 0.5 - i * 0.1 })));
  const spark = shape(biquad(noise(0.1, 111), "hp", () => 5000), (t) => env(t, 0.0005, 0.1, 3));
  return mix(0.8, [{ x: clang, gain: 1 }, { x: spark, gain: 0.6 }]);
};

const tame: Gen = () => echo(chime([659.25, 783.99, 987.77, 1318.5, 1567.98], 0.09, 0.8), 0.13, 0.35, 0.3, 0.4);

const die: Gen = () => {
  const len = 1.4;
  const fall = shape(osc((t) => 520 * Math.pow(0.25, t / len) * (1 + 0.03 * Math.sin(t * 40)), "tri", len), (t) => env(t, 0.01, len, 1.3));
  return mix(len + 0.2, [{ x: fall, gain: 0.9 }, { x: thump(90, 0.5, 121), at: len - 0.35, gain: 0.8 }]);
};

// app-level jingles
const victory: Gen = () => {
  const n = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
  const at = [0, 0.14, 0.28, 0.42, 0.62, 0.76];
  const len = [0.2, 0.2, 0.2, 0.3, 0.16, 1.0];
  const lead = n.map((f, i) => ({ x: shape(biquad(osc(() => f, "square", len[i]!), "lp", () => 3000), (t) => env(t, 0.01, len[i]!, 1.2)), at: at[i]!, gain: 0.5 }));
  const bass = [130.81, 196, 261.63].map((f, i) => ({ x: shape(osc(() => f, "tri", 0.5), (t) => env(t, 0.01, 0.5, 1)), at: i * 0.38, gain: 0.6 }));
  return echo(mix(2.0, [...lead, ...bass]), 0.15, 0.3, 0.25, 0.4);
};
const defeat: Gen = () => {
  const n = [392, 369.99, 349.23, 329.63];
  const parts = n.map((f, i) => ({ x: shape(biquad(osc((t) => f * (1 + 0.015 * Math.sin(t * 30)), "saw", 0.45), "lp", () => 1200), (t) => env(t, 0.02, 0.45, 1.3)), at: i * 0.42, gain: 0.6 }));
  return echo(mix(2.4, parts), 0.2, 0.3, 0.3, 0.4);
};
const transform: Gen = () => {
  const len = 1.6;
  const riser = shape(biquad(noise(len, 131), "bp", (t) => 200 + 5000 * Math.pow(t / len, 2), 3), (t) => env(t, len * 0.9, len, 0.5));
  const boom = thump(55, 1.2, 132);
  return mix(len + 1.2, [{ x: riser, gain: 0.7 }, { x: boom, at: len - 0.05, gain: 1.2 }, { x: shape(biquad(noise(1.0, 133), "lp", () => 250), (t) => env(t, 0.01, 1.0, 1.4)), at: len, gain: 1.4 }]);
};

const OBJECT_SOUNDS: Record<string, Record<string, Gen>> = {
  viper: { hit, spit, hiss, sss, tame, die },
  "lavars-normal": { hit, roar, tame },
  "lavars-rage": { hit, roar_deep: roarDeep, slam, rock, tame, die },
  "aegis-normal": { hit, scan, tame },
  "aegis-weaponized": { hit, alarm, plasma, laser, deflect, tame, die },
};
const APP_SOUNDS: Record<string, Gen> = { victory, defeat, transform, deflect, hit };

let total = 0;
const write = (path: string, gen: Gen) => {
  const bytes = writeWav(path, gen());
  total += bytes;
  console.log(`${path.slice(ROOT.length + 1)} ${(bytes / 1024).toFixed(1)} KB`);
};
for (const [id, sounds] of Object.entries(OBJECT_SOUNDS)) for (const [name, gen] of Object.entries(sounds)) write(join(ROOT, "objects", id, "sounds", `${name}.wav`), gen);
for (const [name, gen] of Object.entries(APP_SOUNDS)) write(join(ROOT, "public", "sfx", `${name}.wav`), gen);
console.log(`total ${(total / 1024).toFixed(1)} KB`);
