# Speech-to-text and voice activity detection

## Already in the skeleton

- `WebSpeechStt` (default, no download): partial + final transcripts. Not available in every browser,
  which is why the text box is always present.
- `createSileroVad(load)`: wraps `@ricky0123/vad-web`'s `MicVAD`. Opens the mic only in `start()`.
- `VadSegmentStt(vad, transcribe)`: sends each VAD speech segment (16 kHz Float32) to any transcriber,
  e.g. Whisper through Transformers.js.
- `connectMic(rt, stt, { target, vad })`: final transcripts become `voice` events for the target
  object; VAD speech start publishes `user_speaking` (use it for barge-in).

## Wiring (Web Speech)

```ts
import { connectMic } from "@inob/runtime";
import { WebSpeechStt } from "@inob/adapters/stt";
const stop = await connectMic(rt, new WebSpeechStt("en-US"), { target: () => selectedId });
```

## Wiring (Silero VAD + Whisper, fully local)

```bash
npm i @ricky0123/vad-web onnxruntime-web @huggingface/transformers
```

```ts
import { createSileroVad, VadSegmentStt } from "@inob/adapters/stt";
const vad = createSileroVad(() => import("@ricky0123/vad-web"), {
  baseAssetPath: "/vad/", onnxWASMBasePath: "/ort/",          // copy the package's dist files here
});
const asr = (await import("@huggingface/transformers")).pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en");
const stt = new VadSegmentStt(vad, async (audio) => ((await (await asr)(audio)) as { text: string }).text);
await connectMic(rt, stt, { target: "grub", vad });
```

## Build prompt

> Extend the inob skeleton with production microphone input. Use `connectMic` from `@inob/runtime`
> and the adapters in `@inob/adapters/stt`; do not change `@inob/core`. Add a mic button component
> that (1) is off by default and requests the microphone only on click, (2) shows partial transcripts,
> (3) falls back to the text box with the message "Speech recognition is not available here. Type
> instead." when no STT adapter is available, (4) uses Silero VAD + Whisper tiny when the user enables
> "Local speech" in settings, running ASR in a Web Worker, and (5) sends a `voice` event within 300 ms
> of VAD speech end. Self-host the VAD/ONNX files through Vite `publicDir`; pin package versions.
> Add vitest tests with a fake `SttAdapter` and fake `VadAdapter` (no real microphone). Keep
> `npm test` and `npm run check:boundaries` green.
