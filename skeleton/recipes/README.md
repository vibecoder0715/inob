# Recipes: tools that expand the skeleton

Each recipe has two parts:

1. **What already exists in code.** The adapter interface and a working plug, so the tool is a
   few lines of wiring, not a rewrite. All plugs take the heavy library as an injected
   `() => import("...")`, so the skeleton itself never depends on it.
2. **A build prompt.** A copy-paste prompt for an AI agent (Kiro or similar) that builds the tool
   out on top of the skeleton without breaking its rules.

| Recipe | Adds | Code already in the skeleton |
|---|---|---|
| [stt-vad.md](stt-vad.md) | Microphone speech-to-text, Silero VAD, Whisper | `@inob/adapters/stt`: `WebSpeechStt`, `createSileroVad`, `VadSegmentStt`; `@inob/runtime`: `connectMic` |
| [camera-vision.md](camera-vision.md) | Webcam hand tracking -> swipe gestures | `@inob/adapters/vision`: `createMediaPipeHands`, `createCameraPipeline`, `SwipeDetector`, pointer fallback; `@inob/runtime`: `gestureToEvents` |
| [voice.md](voice.md) | Custom voices: ElevenLabs, OpenAI, GPT-SoVITS, AllTalk, Kokoro | `@inob/adapters/tts`: `buildVoiceChain`, `gptSovitsTts`, `allTalkTts`, `kokoroTts`; proxy `/tts` |
| [fast-engine.md](fast-engine.md) | Fast local LLMs (llama.cpp, Ollama, LM Studio, KoboldCpp) | provider presets + `base_url_env`; brain fallback chain |
| [local-decider.md](local-decider.md) | In-browser embedding decider | `@inob/adapters/decider`: `EmbeddingDecider`, `transformersEmbedder` |
| [tauri-desktop.md](tauri-desktop.md) | Desktop app (transparent window, desktop pet) | the playground is a plain Vite app |
| [draw-to-3d.md](draw-to-3d.md) | Turn a drawing into a 2D sprite or 3D object | `@inob/scan/browser`: `scanSpriteSheet`, `validateObject`; `runtime.addObjectFromData` |
| [blender.md](blender.md) | Export Blender models with named parts, morph targets, clips | `inob-scan` reads all of them |

## Rules every tool must keep

These come from the skeleton spec. Paste them into any tool prompt.

- Keys never reach the browser. `object.yaml` holds env var **names**; only the proxy reads values.
- `@inob/core` stays pure: no DOM, no three.js, no clock, no `Math.random`, no `eval`.
- Every input becomes an event (`runtime.publish`). Only the rules engine changes object state.
  The AI may only suggest events listed in `ai.events`.
- Every AI reply goes through the tag parser and response validator. Never play a raw LLM tag.
- Cameras and microphones start only after an explicit user action. Camera frames never leave the browser.
- Large model weights are never committed. Ask before large downloads; pin versions.
- `npm test`, `npm run validate:assets`, and `npm run check:boundaries` must pass after the change.
