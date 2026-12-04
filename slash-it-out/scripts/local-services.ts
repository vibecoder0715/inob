import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

const OBJECTS_DIR = resolve(import.meta.dirname, "..", "objects");
const DEFAULT_GSV_DIR = "C:\\Users\\User\\Downloads\\GPT-SoVITS";
const CLEAN_FFMPEG_DIR = "C:\\Users\\User\\Downloads\\HuTaoo\\models\\ffmpeg\\ffmpeg-master-latest-win64-gpl-shared\\bin";

function isPortOpen(port: number, host = "127.0.0.1", timeoutMs = 450): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.createConnection({ port, host });
    const finish = (ok: boolean) => { sock.destroy(); done(ok); };
    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once("connect", () => finish(true));
    sock.once("error", () => finish(false));
  });
}

async function waitPort(port: number, timeoutMs: number, isAborted: () => boolean): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !isAborted()) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function resolveGsvPython(gsvDir: string): string | null {
  const candidates = [
    join(gsvDir, ".venv", "Scripts", "python.exe"),
    "C:\\Users\\User\\miniconda3\\envs\\gptsovits\\python.exe",
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function buildGsvEnv(gsvDir: string): NodeJS.ProcessEnv {
  const pathSep = process.platform === "win32" ? ";" : ":";
  const currentPath = process.env["PATH"] ?? "";
  const nextPath = existsSync(CLEAN_FFMPEG_DIR)
    ? `${CLEAN_FFMPEG_DIR}${pathSep}${currentPath}`
    : currentPath;
  return {
    ...process.env,
    PYTHONUTF8: "1",
    KMP_DUPLICATE_LIB_OK: "TRUE",
    HF_HUB_DISABLE_SYMLINKS_WARNING: "1",
    PYTHONPATH: `${gsvDir}${pathSep}${join(gsvDir, "GPT_SoVITS")}`,
    PATH: nextPath,
  };
}

async function warmSovits(port: number, objectId: string, text: string): Promise<void> {
  const refWav = resolve(OBJECTS_DIR, objectId, "voice", "ref.wav");
  const refTxtPath = resolve(OBJECTS_DIR, objectId, "voice", "ref.txt");
  if (!existsSync(refWav) || !existsSync(refTxtPath)) return;
  const promptText = readFileSync(refTxtPath, "utf-8").trim();
  const q = new URLSearchParams({
    text,
    text_lang: "en",
    ref_audio_path: refWav,
    prompt_text: promptText,
    prompt_lang: "en",
    text_split_method: "cut5",
    media_type: "wav",
  });
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 35_000);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/tts?${q.toString()}`, { signal: ac.signal });
    await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}

function killProcessTree(child: ChildProcess): void {
  if (!child.pid || child.killed) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  child.kill("SIGTERM");
}

/**
 * Starts local inference sidecars during `vite dev` when GPU hardware is present:
 * - Primary GPT-SoVITS on :9880 (Lavars model + fallback for Aegis/Viper)
 * - Optional second GPT-SoVITS on :9881 (dedicated Viper snake-girl model)
 * Skipped automatically in cloud (`INOB_CLOUD=1`) or `INOB_SKIP_LOCAL_SERVICES=1`.
 */
export function localServices(): Plugin {
  return {
    name: "slash-it-out:local-services",
    apply: "serve",
    configureServer(server) {
      if (process.env["INOB_CLOUD"] === "1" || process.env["INOB_SKIP_LOCAL_SERVICES"] === "1") return;

      const gsvDir = process.env["GPT_SOVITS_DIR"] || DEFAULT_GSV_DIR;
      const py = resolveGsvPython(gsvDir);
      if (!py || !existsSync(join(gsvDir, "api_v2.py"))) {
        console.log("[local] GPT-SoVITS not found; legends will use Browser Voices.");
        return;
      }

      const env = buildGsvEnv(gsvDir);
      const children: ChildProcess[] = [];
      let aborted = false;

      const spawnSovits = (port: number, cfgArg: string, label: string): ChildProcess => {
        console.log(`[local] Starting ${label} GPT-SoVITS on :${port} (${cfgArg})...`);
        const proc = spawn(py, ["api_v2.py", "-a", "127.0.0.1", "-p", String(port), "-c", cfgArg], {
          cwd: gsvDir,
          env,
          stdio: ["ignore", "ignore", "pipe"],
          windowsHide: true,
        });
        proc.stderr?.on("data", (chunk: Buffer) => {
          const line = chunk.toString("utf-8").trim();
          if (line && /error|traceback|cuda out of memory/i.test(line)) {
            console.warn(`[local:${label}:${port}] ${line.slice(0, 220)}`);
          }
        });
        children.push(proc);
        return proc;
      };

      server.httpServer?.once("close", () => {
        aborted = true;
        for (const c of children) killProcessTree(c);
      });

      void (async () => {
        try {
          if (!(await isPortOpen(11434))) {
            const ollama = spawn("ollama", ["serve"], { stdio: "ignore", windowsHide: true });
            ollama.on("error", () => {});
            children.push(ollama);
          }

          if (!(await isPortOpen(9880))) {
            const lavarsCfg = existsSync(join(gsvDir, "voices", "lavars", "tts_infer.yaml"))
              ? "voices/lavars/tts_infer.yaml"
              : resolve(import.meta.dirname, "tts_infer_v2.yaml");
            spawnSovits(9880, lavarsCfg, "lavars");
          }
          const primaryReady = await waitPort(9880, 65_000, () => aborted);
          if (!primaryReady || aborted) {
            console.warn("[local] Primary GPT-SoVITS (:9880) did not become ready in time.");
            return;
          }
          await warmSovits(9880, "lavars-normal", "Warm stone awaits.").catch(() => {});
          console.log("[local] Primary GPT-SoVITS (:9880) ready and warmed.");

          const singleOnly = process.env["INOB_SINGLE_SOVITS"] === "1" || process.env["INOB_SINGLE_SOVITS"] === "true";
          const viperCfg = "voices/viper/tts_infer.yaml";
          if (!singleOnly && existsSync(join(gsvDir, viperCfg)) && !aborted) {
            if (!(await isPortOpen(9881))) {
              spawnSovits(9881, viperCfg, "viper");
            }
            const viperReady = await waitPort(9881, 65_000, () => aborted);
            if (viperReady && !aborted) {
              await warmSovits(9881, "viper", "Speak gently.").catch(() => {});
              console.log("[local] Optional Viper GPT-SoVITS (:9881) ready and warmed.");
            } else if (!aborted) {
              console.warn("[local] Optional Viper GPT-SoVITS (:9881) unavailable; Viper will use :9880 fallback.");
            }
          }
        } catch (err) {
          console.warn("[local] Service bootstrap warning:", err instanceof Error ? err.message : String(err));
        }
      })();
    },
  };
}
