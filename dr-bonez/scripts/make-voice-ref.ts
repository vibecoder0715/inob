// Builds Dr. Bonez's GPT-SoVITS reference clip from a 16-bit PCM WAV source voice line.
//   npm run make:voice --workspace dr-bonez -- <source.wav>
// GPT-SoVITS only accepts 3-10 s reference clips, so shorter lines are repeated with a short pause
// into mono 16-bit PCM at objects/dr-bonez/voice/ref.wav, plus its exact transcript in ref.txt.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SRC = process.argv[2];
if (!SRC || !existsSync(SRC)) {
  console.error("Usage: npm run make:voice --workspace dr-bonez -- <path/to/source.wav>");
  process.exit(2);
}
const OUT = join(ROOT, "objects", "dr-bonez", "voice");
const TRANSCRIPT = "Haunted place.";
const REPEAT = 2;
const GAP_S = 0.3;
const MIN_S = 3.2;                      // a little over GPT-SoVITS's 3 s minimum

interface Pcm { rate: number; samples: Float32Array }

function readWav(buf: Buffer): Pcm {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("not a WAV file");
  let off = 12;
  let fmt: { channels: number; rate: number; bits: number; format: number } | null = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === "data") {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16) throw new Error("expected 16-bit PCM");
      const frames = Math.floor(size / (2 * fmt.channels));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let s = 0;
        for (let c = 0; c < fmt.channels; c++) s += buf.readInt16LE(body + (i * fmt.channels + c) * 2);
        out[i] = s / fmt.channels / 32768;
      }
      return { rate: fmt.rate, samples: out };
    }
    off = body + size + (size & 1);
  }
  throw new Error("no data chunk");
}

function writeWav(path: string, { rate, samples }: Pcm): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "ascii"); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8, "ascii");
  head.write("fmt ", 12, "ascii"); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36, "ascii"); head.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([head, data]));
}

const src = readWav(readFileSync(SRC));
const gap = Math.round(src.rate * GAP_S);
const parts: Float32Array[] = [];
for (let i = 0; i < REPEAT; i++) { if (i) parts.push(new Float32Array(gap)); parts.push(src.samples); }
const minLen = Math.ceil(src.rate * MIN_S);
const total = Math.max(minLen, parts.reduce((n, p) => n + p.length, 0));
const out = new Float32Array(total);
let at = 0;
for (const p of parts) { out.set(p, at); at += p.length; }
// normalize the peak to -1 dBFS so a quiet line still conditions the model well
let peak = 0;
for (const v of out) peak = Math.max(peak, Math.abs(v));
if (peak > 0) { const k = 0.89 / peak; for (let i = 0; i < out.length; i++) out[i]! *= k; }

mkdirSync(OUT, { recursive: true });
writeWav(join(OUT, "ref.wav"), { rate: src.rate, samples: out });
writeFileSync(join(OUT, "ref.txt"), `${Array(REPEAT).fill(TRANSCRIPT).join(" ")}\n`);
console.log(`voice/ref.wav: ${(out.length / src.rate).toFixed(2)} s at ${src.rate} Hz; voice/ref.txt: "${Array(REPEAT).fill(TRANSCRIPT).join(" ")}"`);
