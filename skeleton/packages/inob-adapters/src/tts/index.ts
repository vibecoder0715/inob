// @inob/adapters/tts
export type { SpeakOptions, TtsAdapter, TtsChain } from "./tts-adapter.js";
export { VOICE_PRESET_DEFS, rankVoice, resolveVoice, type VoicePresetDef, type ResolvedVoice } from "./voice-presets.js";
export { WebSpeechTts, isWebSpeechTtsSupported } from "./webspeech-tts.js";
export { AudioTts, audioContext, type AudioSource } from "./audio-tts.js";
export { buildVoiceChain, chainOf, START_TIMEOUT_MS, type VoiceChainOptions, type ProxyTtsBody, type ProxyTtsTransport } from "./voice-chain.js";
export { gptSovitsTts, allTalkTts, kokoroTts, type KokoroModule } from "./local-tts.js";
