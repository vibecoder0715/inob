**Demo link:** https://inob.onrender.com

**Kiro Crew App link, for those who wants Kiro Crew's Power to help expand the skeleton!** https://github.com/vibecoder0715/inob-kiro-crew

> **Note:** The voice in the public web demo is browser-generated (Web Speech API), because customized voice cloning via GPT-SoVITS requires a dedicated GPU running locally.

![inob — Intelligent Objects](docs/assets/inob-logo.png)

# inob (intelligent-objects)

Turn any 2D or 3D model into an interactive AI character with its own brain, voice, and reactions.

It supports multiple distinct objects in the same scene and gives maximum flexibility for customization, with plug-and-play tools to help.

> **For AI coding agents reading this:** Please navigate to [AI.md](AI.md) to develop and customize the project based on the user's prompt.
>
> We also supports Kiro Crew Integration for AI builders to customize their apps! https://github.com/vibecoder0715/inob-kiro-crew

---

## Demo

All full-stack tests are run locally using **GPT-SoVITS** (custom cloned voices) and **Ollama (`qwen3:8b`)** (with optional Gemini fallback).

### Initial Skeleton Test (Playground)

![Initial inob skeleton test with 3D GLB, 2D sprite, and VRM characters](docs/assets/playground-test.jpg)

Before building the two showcase apps, I tested out the core skeleton using basic models (a 3D GLB creature, a 2D pixel sprite, and a VRM character) together with browser-generated voices.

### Dr. Bonez (`dr-bonez/`)

![Dr. Bonez haunted anatomy classroom with comic speech bubble](docs/assets/dr-bonez.png)

Using a customized GPT-SoVITS cloned voice, an eccentric skeleton-professor personality, clickable 3D anatomical parts, a jagged comic shout bubble anchored to his skull, focus views with Tendon/Ligament callouts, and an interactive quiz mode (with automatic browser Web Speech fallback and offline facts when local services are off).

### Slash It Out! (`slash-it-out/`)

![Slash It Out! Act I Emerald Snake Temple combat with Viper](docs/assets/slash-it-out.png)

A 3-stage story-mode action game where players meet three distinct Local Legends (**Viper**, **Lavars**, and **Aegis-X**) across three themed arenas, featuring webcam hand-slash and body-dodge combat (with mouse-drag and keyboard fallback), Form 1 → Form 2 transformations, switchable swords, custom voices, and AI-driven negotiation.

---

## Project Structure

This codebase contains 4 main engineering elements — `/skeleton`, `/skeleton-tools`, `/slash-it-out`, and `/dr-bonez` — plus `.kiro/` and `docs/`:

- **`/skeleton`** — The lean core code that scans model capabilities (animations, expressions, clickable parts) into a prompt menu, wires AI brains and voices safely through a server-side proxy, manages lip sync and speech queues, and loads character personality and provider settings from `object.yaml`.
- **`/skeleton-tools`** — External helper tools built on top of `/skeleton` for extra features: camera vision (hand swipes & body dodge), microphone speech-to-text & VAD, extended TTS & clip caching, reusable UI input box helpers, Blender/SFX/model-optimization utilities, setup/cleanup scripts, and AI coding skills inside `skeleton-tools/skills/`.
- **`/dr-bonez`** — A bone anatomy tutor that teaches bones, joints, ligaments, and tendons in a funny, humorous way. You can click or pull out parts, explore focus views, ask questions by text or mic, and take a quiz.
- **`/slash-it-out`** — A story-mode style game where players interact with three distinct Local Legends (**Viper**, **Lavars**, and **Aegis-X**), each with a unique personality, voice, peaceful taming task, and multi-phase combat encounter.
- **Other folders** — `.kiro/` holds Kiro IDE steering rules, specs, `PLAN.md`, and hooks used to build and validate the project; `docs/` holds the README header logo and screenshots.

> **For AI coding agents reading this:** Please navigate to [AI.md](AI.md) to develop the project based on the user's prompt.

---

## How It Works (In 3 Simple Steps)

1. **Drop a character into an object folder:** Add a `.glb`, `.vrm`, or 2D sprite sheet plus one `object.yaml` describing its personality, AI brain, and voice.
2. **Core stays pure, keys stay safe:** `@inob/scan` inspects what motions/parts your model actually has so the AI never hallucinates invalid animations, while `@inob/proxy` keeps API keys on the server.
3. **Your TypeScript controls the experience:** Build quizzes, HP bars, transformations, or completely new genres while `skeleton` and `skeleton-tools` handle AI streaming, voice, lip sync, mic, and webcam input.

---

## Procedures

### 1. Test Out Both Showcase Apps Locally

Run the one-click setup script to verify Node.js, install dependencies, build packages, validate all object assets, and check optional local services (Ollama & GPT-SoVITS):

- **Windows (one click / Command Prompt):** Double-click `skeleton-tools\scripts\setup.bat` or run:
  ```powershell
  powershell -ExecutionPolicy Bypass -File skeleton-tools/scripts/setup.ps1
  ```
- **macOS / Linux:**
  ```bash
  ./skeleton-tools/scripts/setup.sh
  ```

After setup finishes, run the app you want to test locally:

```bash
npm run dev:bonez    # Launches Dr. Bonez on http://localhost:5181
npm run dev:slash    # Launches Slash It Out! on http://localhost:5182
```

*(You can also `cd dr-bonez` or `cd slash-it-out` and run `npm run dev`. Add `?ai=off` to test deterministic offline mode.)*

#### Minimum Hardware Requirements

- **Tier 1 — Standard / Demo Mode (Offline Logic + Browser Voice, or Cloud Gemini API):**
  - **OS:** Windows 10/11, macOS, or Linux
  - **CPU / RAM:** Dual-core CPU, 4 GB RAM
  - **Software:** Node.js `>= 22.18`, modern WebGL2 browser (Chrome or Edge recommended; webcam recommended for Slash It Out! camera mode, with mouse & keyboard fallback built in)
- **Tier 2 — Full Local AI + Custom Cloned Voices (Ollama `qwen3:8b` + GPT-SoVITS + Whisper):**
  - **RAM / GPU:** 16 GB+ system RAM, NVIDIA GPU with 8 GB+ VRAM (CUDA)
  - **Storage:** ~15 GB free space for local LLM and voice model weights
  - **Software:** Node.js `>= 22.18`, Ollama (`ollama pull qwen3:8b`), Python 3.11 + GPT-SoVITS

---

### 2. Keep Only the Skeleton Code + Tools (Recommended for Creators)

Delete both showcase apps (`dr-bonez/` and `slash-it-out/`) and keep the lean core `/skeleton` + `/skeleton-tools` ready to build your own characters and apps:

```bash
node skeleton-tools/scripts/keep-skeleton-and-tools.mjs
```

---

### 3. Keep Only the Core Skeleton Code (Not Recommended)

Delete both showcase apps **and** `/skeleton-tools`, leaving only the minimal `/skeleton` core engine:

```bash
node skeleton-tools/scripts/keep-skeleton-only.mjs
```

---

## Supported Tech Stack and Tech Stack Used

### Supported Tech Stack
- **3D & 2D Models:** Blender (`.glb`), `.vrm` + `.vrma` animations, 2D Sprite Sheets (Aseprite & TexturePacker JSON)
- **AI Brains (LLMs):** Ollama, LM Studio, llama.cpp, vLLM, KoboldCpp, oobabooga, Google Gemini, OpenAI, Anthropic, Groq, OpenRouter, NVIDIA NIM, DeepSeek, Mistral, plus any OpenAI-compatible server
- **Voices (TTS):** GPT-SoVITS, Kokoro (FastAPI server or in-browser ONNX), AllTalk TTS, OpenAI TTS, ElevenLabs, Browser Web Speech API
- **Ears & Eyes:** Browser Web Speech STT, Silero VAD, `faster-whisper` / `whisper.cpp` (OpenAI-compatible HTTP), MediaPipe Hands & Pose, Pointer/Keyboard Fallback
- **Hosting & Packaging:** Vite plugin (`@inob/proxy/vite`), standalone Node HTTP server (`@inob/proxy`), Express/Fastify middleware, Tauri v2 desktop apps

### Tech Stack Used in This Repository
- **Languages & Build:** TypeScript, Python (headless Blender scripts & `whisper_server.py`), Node.js (`>= 22.18`), Vite, PowerShell / Batch / Bash
- **Rendering & Media:** Three.js, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation`, PixiJS, `@gltf-transform/core`, `meshoptimizer`, `sharp`
- **AI, Voice & Vision:** Ollama (`qwen3:8b`), Gemini fallback (`gemini-2.5-flash-lite`), GPT-SoVITS, Web Speech API, `faster-whisper`, `@mediapipe/tasks-vision`
- **Validation, Testing & Tooling:** Zod, `yaml`, Vitest, `fast-check` (property-based testing), Kiro IDE (Specs, Steering, Hooks)

---

## Ideas for Future Impact

- **Education & STEM Tutors:** Extend the Dr. Bonez pattern to chemistry molecules, historical figures, electronics repair, or interactive biology labs.
- **Museum Guides & Interactive Kiosks:** Drop custom 3D exhibits into `object.yaml` for hands-free conversational guides with camera awareness.
- **Language & Communication Coaching:** Combine cloned voices, speech-to-text, and roleplay scenarios for realistic conversation practice.
- **Cloud Voice Hosting & CLI Scaffolding:** Pair the skeleton with a hosted GPU TTS endpoint and a one-command app template generator.

---

## Special Thanks & License

Special thanks to the open-source ecosystems behind **Three.js**, **PixiJS**, **@pixiv/three-vrm**, **MediaPipe**, **Blender**, **Ollama / Qwen3**, **GPT-SoVITS**, **faster-whisper**, **Poly Haven** (CC0 arena environment textures/HDRIs), **Vitest / fast-check**, and **Kiro IDE**.

- **Code License:** MIT — see [LICENSE](LICENSE)
- **Asset & Audio Notes:** See [ASSETS-LICENSE.md](ASSETS-LICENSE.md)
