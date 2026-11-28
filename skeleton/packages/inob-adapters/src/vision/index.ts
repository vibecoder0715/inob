// @inob/adapters/vision. The MediaPipe hand tracker is a plug: see skeleton/recipes/camera-vision.md.
export type { Landmark, HandObservation, HandFrame, VisionAdapter, VisionStartOptions, Gesture } from "./vision-adapter.js";
export { SwipeDetector, detectSwipes, mapLandmark, DEFAULT_SWIPE, type SwipeConfig, type TrackPoint } from "./gesture-detector.js";
export { attachPointerFallback, type PointerFallback } from "./pointer-fallback.js";
