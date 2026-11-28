// @inob/runtime public API.
export { createRuntime, type Runtime, type RuntimeOptions, type StageHost } from "./runtime.js";
export {
  EventBus, type BusEvent, type EventSource, type Channel, type ChannelMap, type ReactionMsg, type SpeechMsg,
  type SubtitleMsg, type ObjectsMsg, type LifecycleMsg, type TierMsg,
} from "./event-bus.js";
export { Scheduler, FakeClock, systemClock, type Clock } from "./scheduler.js";
export { SpeechArbiter, type SpeechPriority } from "./speech-arbiter.js";
export { UtteranceTracker } from "./utterance-tracker.js";
export { HeldQueue } from "./held-queue.js";
export { HeadlessRenderer, type RenderCall } from "./headless-renderer.js";
export { runFastLane, type ReplyHook, type FastResult } from "./fast-lane.js";
export { runSlowLane, QUOTA_BACKOFF_MS } from "./slow-lane.js";
export { startLipSync, type FrameScheduler } from "./lip-sync.js";
export { findObjectsByTag, type IndexEntry } from "./object-loader.js";
export { htmlAudioSink, type AudioSink, type LlmTransport, type TtsFactory, type TtsContext, type RuntimeTransports } from "./transports.js";
export { connectMic, gestureToEvents, type MicOptions, type GestureRouting } from "./inputs.js";
export type { ObjectInstance } from "./object-instance.js";
