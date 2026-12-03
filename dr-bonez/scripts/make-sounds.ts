// Generates Dr. Bonez's sound effects procedurally (deterministic, CC0 by construction).
//   npm run make:sounds --workspace dr-bonez
import { join } from "node:path";
import { biquad, drive, echo, env, fm, mix, noise, osc, rng, shape, writeWav } from "../../skeleton-tools/sfx/synth.ts";

const OUT = join(import.meta.dirname, "..", "objects", "dr-bonez", "sounds");

/** One hollow wooden "tock": a short resonant body plus a noise tick. */
function tock(freq: number, seed: number, len = 0.09): Float32Array {
  const body = shape(fm(() => freq, 2.71, (t) => 3 * Math.exp(-t * 60), len), (t) => env(t, 0.001, len, 4));
  const tick = shape(biquad(noise(0.012, seed), "bp", () => freq * 3.2, 4), (t) => env(t, 0.0005, 0.012, 2));
  return mix(len, [{ x: body, gain: 0.8 }, { x: tick, gain: 0.6 }]);
}

function rattle(): Float32Array {
  const r = rng(7);
  const parts: { x: Float32Array; at: number; gain: number }[] = [];
  let t = 0;
  for (let i = 0; i < 26; i++) {
    t += 0.012 + r() * 0.035 * (1 + i / 18);
    parts.push({ x: tock(520 + r() * 900, 100 + i, 0.06 + r() * 0.05), at: t, gain: 0.5 + r() * 0.5 * (1 - i / 30) });
  }
  return echo(mix(t + 0.15, parts), 0.045, 0.25, 0.25, 0.1);
}

/** Marimba-ish note. */
function mallet(freq: number, len = 0.5): Float32Array {
  const a = shape(osc(() => freq, "sine", len), (t) => env(t, 0.002, len, 3));
  const b = shape(osc(() => freq * 4, "sine", len), (t) => env(t, 0.001, len * 0.3, 4));
  return mix(len, [{ x: a, gain: 1 }, { x: b, gain: 0.25 }]);
}

function correct(): Float32Array {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  return echo(mix(0.9, notes.map((f, i) => ({ x: mallet(f, i === 3 ? 0.6 : 0.3), at: i * 0.075, gain: i === 3 ? 1 : 0.8 }))), 0.11, 0.3, 0.25, 0.25);
}

function wrong(): Float32Array {
  // "wah-wah": two falling muted square-wave notes with vibrato, through a closing filter
  const note = (f0: number, f1: number, len: number) => {
    const x = osc((t) => (f0 + (f1 - f0) * Math.min(1, t / len)) * (1 + 0.02 * Math.sin(t * 34)), "square", len);
    return shape(biquad(x, "lp", (t) => 1800 - 1400 * (t / len), 2.5), (t) => env(t, 0.02, len, 1.5));
  };
  return mix(1.0, [{ x: note(311, 293, 0.32), at: 0, gain: 0.7 }, { x: note(277, 233, 0.6), at: 0.34, gain: 0.8 }]);
}

function detach(): Float32Array {
  const pop = shape(osc((t) => 900 * Math.exp(-t * 30) + 180, "sine", 0.08), (t) => env(t, 0.001, 0.08, 2));
  const whoosh = shape(biquad(noise(0.35, 3), "bp", (t) => 400 + 3200 * (t / 0.35), 2), (t) => env(t, 0.12, 0.35, 2));
  return mix(0.45, [{ x: pop, gain: 1 }, { x: whoosh, at: 0.03, gain: 0.5 }, { x: tock(700, 9), at: 0.0, gain: 0.5 }]);
}

function attach(): Float32Array {
  const whoosh = shape(biquad(noise(0.3, 4), "bp", (t) => 3000 - 2600 * (t / 0.3), 2), (t) => env(t, 0.2, 0.3, 1));
  return mix(0.5, [{ x: whoosh, gain: 0.5 }, { x: tock(480, 11, 0.1), at: 0.27, gain: 1 }, { x: tock(820, 12, 0.07), at: 0.31, gain: 0.6 }]);
}

function xray(): Float32Array {
  const len = 0.9;
  const sweep = shape(fm((t) => 220 + 1400 * Math.pow(t / len, 1.6), 1.5, () => 2.2, len), (t) => env(t, 0.05, len, 1.2));
  const buzz = shape(biquad(osc(() => 60, "saw", len), "bp", (t) => 600 + 2000 * (t / len), 3), (t) => 0.5 * env(t, 0.1, len, 1));
  return echo(mix(len, [{ x: sweep, gain: 0.7 }, { x: buzz, gain: 0.4 }]), 0.07, 0.35, 0.3, 0.3);
}

function bell(): Float32Array {
  // inharmonic bell partials, like a small hand bell
  const len = 1.8;
  const partials: [number, number, number][] = [[1, 1, 1.8], [2.0, 0.6, 1.1], [2.76, 0.45, 0.8], [5.4, 0.25, 0.4], [8.93, 0.12, 0.25]];
  return mix(len, partials.map(([r, g, d]) => ({ x: shape(osc(() => 880 * r, "sine", len), (t) => env(t, 0.002, d, 2.5)), gain: g })));
}

const SOUNDS: Record<string, () => Float32Array> = { rattle, correct, wrong, detach, attach, xray, bell };

let total = 0;
for (const [name, make] of Object.entries(SOUNDS)) {
  const bytes = writeWav(join(OUT, `${name}.wav`), drive(make(), 1.2));
  total += bytes;
  console.log(`${name}.wav ${(bytes / 1024).toFixed(1)} KB`);
}
console.log(`total ${(total / 1024).toFixed(1)} KB -> ${OUT}`);
