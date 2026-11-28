// @inob/adapters/stt. Whisper and Silero VAD are plugs: see skeleton/recipes/stt-vad.md.
export { Listeners, type SttAdapter, type VadAdapter } from "./stt-adapter.js";
export { WebSpeechStt, isWebSpeechSttSupported } from "./webspeech-stt.js";
