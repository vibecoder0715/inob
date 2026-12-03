// Vite plugin: while `npm run dev` runs, start Dr. Bonez's local helpers if they are not running yet,
// and stop them when the dev server stops:
//   - GPT-SoVITS (his cloned voice) on 127.0.0.1:9880, warmed up with one line
//   - faster-whisper (mic fallback when the browser has no speech service) on 127.0.0.1:8178
// Set BONEZ_SERVICES=off to skip (tests do). Paths: GPT_SOVITS_DIR, BONEZ_PYTHON.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

export const VOICE_PORT = 9880;
export const WHISPER_PORT = 8178;

const portOpen = (port: number): Promise<boolean> => new Promise((res) => {
  const s = createConnection({ host: "127.0.0.1", port });
  s.once("connect", () => { s.destroy(); res(true); });
  s.once("error", () => res(false));
  s.setTimeout(800, () => { s.destroy(); res(false); });
});
const waitPort = async (port: number, ms: number): Promise<boolean> => {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) {
    if (await portOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
};

function findPython(sovitsDir: string): string | null {
  const c = [process.env["BONEZ_PYTHON"], join(sovitsDir, ".venv", "Scripts", "python.exe"), join(sovitsDir, ".venv", "bin", "python"),
    join(homedir(), "miniconda3", "envs", "gptsovits", "python.exe"), join(homedir(), "miniconda3", "envs", "gptsovits", "bin", "python")];
  return c.find((p): p is string => !!p && existsSync(p)) ?? null;
}

export function localServices(objectDir: string): Plugin {
  const kids: ChildProcess[] = [];
  const log = (m: string) => console.log(`  \x1b[35m[dr-bonez]\x1b[0m ${m}`);
  const run = (label: string, py: string, argv: string[], cwd: string) => {
    const env = { ...process.env, PYTHONUTF8: "1", KMP_DUPLICATE_LIB_OK: "TRUE", HF_HUB_DISABLE_SYMLINKS_WARNING: "1" };
    const p = spawn(py, argv, { cwd, env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let tail = "";
    p.stderr?.on("data", (d: Buffer) => { tail = (tail + d.toString()).slice(-600); });
    p.on("exit", (code) => { if (code) log(`${label} stopped (exit ${code}). Last output: ${tail.trim().split("\n").slice(-2).join(" | ")}`); });
    kids.push(p);
    return p;
  };
  const warmVoice = async () => {
    const ref = resolve(objectDir, "voice", "ref.wav");
    const text = readFileSync(resolve(objectDir, "voice", "ref.txt"), "utf8").trim();
    try {
      const r = await fetch(`http://127.0.0.1:${VOICE_PORT}/tts`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({ text: "Boo! Welcome to my haunted classroom.", text_lang: "en", ref_audio_path: ref, prompt_text: text, prompt_lang: "en", media_type: "wav" }),
      });
      log(r.ok ? "voice ready (GPT-SoVITS)" : `voice server answered HTTP ${r.status}`);
    } catch (e) { log(`voice warm-up failed: ${String((e as Error).message ?? e)}`); }
  };
  const start = async () => {
    const sovitsDir = process.env["GPT_SOVITS_DIR"] ?? join(homedir(), "Downloads", "GPT-SoVITS");
    const py = findPython(sovitsDir);
    if (!py) { log("no Python for GPT-SoVITS / Whisper found (set BONEZ_PYTHON); voice and Whisper mic are off"); return; }
    if (await portOpen(WHISPER_PORT)) log("Whisper already running");
    else run("Whisper", py, [resolve(import.meta.dirname, "whisper_server.py"), "--port", String(WHISPER_PORT)], import.meta.dirname);
    if (await portOpen(VOICE_PORT)) { log("GPT-SoVITS already running"); void warmVoice(); return; }
    if (!existsSync(join(sovitsDir, "api_v2.py"))) { log(`GPT-SoVITS not found in ${sovitsDir} (set GPT_SOVITS_DIR); he will speak in text only`); return; }
    log("starting GPT-SoVITS voice (first start takes ~30 s)...");
    run("GPT-SoVITS", py, ["api_v2.py", "-a", "127.0.0.1", "-p", String(VOICE_PORT), "-c", "GPT_SoVITS/configs/tts_infer.yaml"], sovitsDir);
    if (await waitPort(VOICE_PORT, 240_000)) await warmVoice();
    else log("GPT-SoVITS did not open its port in 4 minutes");
  };
  const stop = () => { for (const k of kids) if (k.exitCode === null) k.kill(); kids.length = 0; };
  return {
    name: "dr-bonez:local-services",
    apply: "serve",
    configureServer(server) {
      if (process.env["BONEZ_SERVICES"] === "off") return;
      void start();
      server.httpServer?.once("close", stop);
      process.once("exit", stop);
      process.once("SIGINT", () => { stop(); process.exit(0); });
    },
  };
}
