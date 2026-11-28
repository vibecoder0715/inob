// Camera pipeline: getUserMedia (only on an explicit call) -> VisionAdapter -> stage coordinates ->
// swipe gestures. Falls back to pointer/keyboard when there is no camera. Frames stay in the browser.
import { SwipeDetector, DEFAULT_SWIPE, mapLandmark, type SwipeConfig } from "./gesture-detector.js";
import { attachPointerFallback, type PointerFallback } from "./pointer-fallback.js";
import type { Gesture, HandFrame, VisionAdapter } from "./vision-adapter.js";

export interface CameraPipelineOptions {
  stageEl: HTMLElement;
  vision?: VisionAdapter;              // omit to use pointer/keyboard only
  swipe?: SwipeConfig;
  mirror?: boolean;                    // selfie preview (default true)
  landmark?: number;                   // which landmark drives the swipe (default 8 = index finger tip)
  showPreview?: boolean;               // draw the camera behind the stage (default false)
  onGesture(g: Gesture): void;
  onHandFrame?(f: HandFrame): void;
}

export interface CameraPipeline {
  /** Ask for the camera and start tracking. Resolves false (and keeps the fallback) when unavailable. */
  startCamera(): Promise<boolean>;
  stopCamera(): void;
  readonly cameraOn: boolean;
  readonly fallback: PointerFallback;
  dispose(): void;
}

export function createCameraPipeline(o: CameraPipelineOptions): CameraPipeline {
  const fallback = attachPointerFallback(o.stageEl, o.onGesture, o.swipe ?? DEFAULT_SWIPE);
  const det = new SwipeDetector(o.swipe ?? DEFAULT_SWIPE, "camera");
  let video: HTMLVideoElement | null = null;
  let stream: MediaStream | null = null;
  let on = false;
  const unHands = o.vision?.onHands((hands, ts) => {
    if (!video) return;
    const vs = { w: video.videoWidth || 640, h: video.videoHeight || 480 };
    const ss = { w: o.stageEl.clientWidth || 1, h: o.stageEl.clientHeight || 1 };
    const mirror = o.mirror ?? true;
    const frame: HandFrame = { ts, hands: hands.map((h) => ({ ...h, landmarks: h.landmarks.map((l) => mapLandmark(l, vs, ss, mirror)) })) };
    o.onHandFrame?.(frame);
    const tip = frame.hands[0]?.landmarks[o.landmark ?? 8];
    if (!tip) { det.reset(); return; }
    const g = det.push({ x: tip.x, y: tip.y, t: ts });
    if (g) o.onGesture(g);
  });
  const pipeline: CameraPipeline = {
    get cameraOn() { return on; },
    fallback,
    async startCamera() {
      if (on) return true;
      if (!o.vision || !navigator.mediaDevices?.getUserMedia) return false;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false });
      } catch { return false; }
      video = document.createElement("video");
      video.muted = true; video.playsInline = true; video.srcObject = stream;
      Object.assign(video.style, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", transform: (o.mirror ?? true) ? "scaleX(-1)" : "", opacity: o.showPreview ? "0.35" : "0", pointerEvents: "none", zIndex: "0" });
      o.stageEl.prepend(video);
      await video.play().catch(() => {});
      await o.vision.start(video, { fps: 30 });
      on = true;
      return true;
    },
    stopCamera() {
      o.vision?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      video?.remove();
      stream = null; video = null; on = false;
    },
    dispose() { pipeline.stopCamera(); unHands?.(); fallback.dispose(); },
  };
  return pipeline;
}
