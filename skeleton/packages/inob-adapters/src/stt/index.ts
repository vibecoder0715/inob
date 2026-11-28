// @inob/adapters/stt
export { Listeners, type SttAdapter, type VadAdapter } from "./stt-adapter.js";
export { WebSpeechStt, isWebSpeechSttSupported } from "./webspeech-stt.js";
export { createSileroVad, type VadWebModule } from "./silero-vad.js";
export { VadSegmentStt, type Transcriber } from "./whisper-stt.js";
