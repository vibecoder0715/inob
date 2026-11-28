export interface Landmark { x: number; y: number; z: number }
/** Raw hand tracker output: landmarks normalized to the video frame (0..1), not mirrored. */
export interface HandObservation { handedness: "left" | "right"; score: number; landmarks: Landmark[] }
/** Hands with landmarks in Normalized_Stage_Coordinates (0..1 over the stage). */
export interface HandFrame { ts: number; hands: HandObservation[] }

export interface VisionStartOptions { fps?: number; gate?: () => boolean }

/** Camera hand tracker (default plug: MediaPipe hands, see skeleton/recipes/camera-vision.md). */
export interface VisionAdapter {
  start(video: HTMLVideoElement, opts?: VisionStartOptions): Promise<void>;
  stop(): void;
  onHands(cb: (hands: HandObservation[], ts: number) => void): () => void;
}

/** A detected gesture in Normalized_Stage_Coordinates. Camera and pointer share this shape (52.8). */
export interface Gesture {
  name: "swipe" | "tap";
  x: number; y: number;            // end point
  dx: number; dy: number;          // displacement over the window
  speed: number;                   // stage widths per second
  path: { x: number; y: number }[];
  ts: number;
  input: "camera" | "mouse" | "touch" | "keyboard";
}
