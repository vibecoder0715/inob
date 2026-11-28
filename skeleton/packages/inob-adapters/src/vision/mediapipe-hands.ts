// MediaPipe hand tracker plug (Requirement 51). The @mediapipe/tasks-vision module is injected so the
// skeleton does not depend on it; see skeleton/recipes/camera-vision.md.
//   const hands = createMediaPipeHands(() => import("@mediapipe/tasks-vision"), { wasmBase, modelUrl });
// Camera frames never leave the browser (Requirement 62).
import { Listeners } from "../stt/stt-adapter.js";
import type { HandObservation, VisionAdapter, VisionStartOptions } from "./vision-adapter.js";

/** The subset of @mediapipe/tasks-vision this plug uses. */
export interface TasksVisionModule {
  FilesetResolver: { forVisionTasks(wasmBase: string): Promise<unknown> };
  HandLandmarker: {
    createFromOptions(fileset: unknown, opts: Record<string, unknown>): Promise<{
      detectForVideo(video: HTMLVideoElement, ts: number): {
        landmarks: { x: number; y: number; z: number }[][];
        handedness?: { categoryName: string; score: number }[][];
        handednesses?: { categoryName: string; score: number }[][];
      };
      close(): void;
    }>;
  };
}

export interface MediaPipeHandsOptions {
  wasmBase: string;      // e.g. "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@<pinned>/wasm" or a self-hosted copy
  modelUrl: string;      // hand_landmarker.task
  numHands?: number;
  delegate?: "GPU" | "CPU";
}

export function createMediaPipeHands(load: () => Promise<TasksVisionModule>, o: MediaPipeHandsOptions): VisionAdapter {
  const out = new Listeners<[HandObservation[], number]>();
  let landmarker: Awaited<ReturnType<TasksVisionModule["HandLandmarker"]["createFromOptions"]>> | null = null;
  let raf = 0;
  let running = false;
  return {
    async start(video: HTMLVideoElement, opts: VisionStartOptions = {}) {
      const mod = await load();
      const fileset = await mod.FilesetResolver.forVisionTasks(o.wasmBase);
      landmarker ??= await mod.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: o.modelUrl, delegate: o.delegate ?? "GPU" },
        runningMode: "VIDEO", numHands: o.numHands ?? 1,
      });
      running = true;
      const minGap = 1000 / (opts.fps ?? 30);
      let last = -Infinity;
      const loop = () => {
        if (!running) return;
        raf = requestAnimationFrame(loop);
        const ts = performance.now();
        if (ts - last < minGap || video.readyState < 2 || (opts.gate && !opts.gate())) return;
        last = ts;
        const r = landmarker!.detectForVideo(video, ts);
        const hd = r.handedness ?? r.handednesses ?? [];
        out.emit(r.landmarks.map((lm, i) => ({
          handedness: (hd[i]?.[0]?.categoryName ?? "Right").toLowerCase() === "left" ? "left" : "right",
          score: hd[i]?.[0]?.score ?? 1,
          landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        })), ts);
      };
      raf = requestAnimationFrame(loop);
    },
    stop() { running = false; cancelAnimationFrame(raf); },
    onHands: (cb) => out.add(cb),
  };
}
