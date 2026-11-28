# Custom voices

Every object gets its own voice chain, built from its `voice` block:
configured provider -> extra adapters (e.g. Kokoro) -> Web Speech. A sentence that fails, or makes
no sound within 3 s, falls to the next adapter. If all fail, the subtitle still shows. `voice: none`
gives a silent, text-only object. TTS starts on the first full sentence while the LLM is still writing.

## Cloud voices (keys stay in the proxy)

```yaml
voice:
  provider: elevenlabs        # or openai
  key: ELEVEN_KEY             # env var NAME; add it to INOB_ALLOWED_KEY_NAMES in .env
  voice_id: <voice id>
  fallback: { preset: man, lang: en-US }
```

The runtime calls the proxy `POST /tts`; the proxy adds the key server-side.

## Local voice servers and Kokoro

Pass a `custom` factory (or `extra` adapters) through the runtime's `tts` transport:

```ts
import { buildVoiceChain, gptSovitsTts, allTalkTts, kokoroTts } from "@inob/adapters/tts";
import { requestTts } from "@inob/proxy/client";

const rt = createRuntime({
  proxyUrl, stage,
  transports: {
    tts: (voice, ctx) => buildVoiceChain(voice, {
      proxyTts: (b, s) => requestTts(ctx.proxyUrl, b, s),
      custom: (v) =>
        v.provider === "gpt-sovits" ? gptSovitsTts("http://127.0.0.1:9880", { audioPath: `voices/${ctx.objectId}/ref.wav`, text: "reference text" })
        : v.provider === "alltalk" ? allTalkTts("http://127.0.0.1:7851")
        : v.provider === "kokoro" && userEnabledKokoro ? kokoroTts(() => import("kokoro-js"), v.kokoro_voice ?? "af_heart")
        : null,
    }),
  },
});
```

- **GPT-SoVITS**: run its `api_v2.py` server locally; put a short `voice/ref.wav` + `voice/ref.txt`
  in the object folder. Use only your own voice or a voice you are licensed to use.
- **Kokoro** (`kokoro-js`, Apache-2.0): about 100 MB one-time download. Ask the user first.
- Lip sync is automatic: audio adapters expose an `AudioNode`, and the runtime maps its volume to
  the manifest mouth shapes (`aa`/`ih`/`ou` for VRM/GLB, `mouth_open` for sprites).

## Build prompt

> Extend the inob skeleton's voice support. Use `buildVoiceChain` and the plugs in
> `@inob/adapters/tts`; keep keys in the proxy. Add (1) a settings toggle "Download Kokoro voice
> (~100 MB)" that shows a confirmation and only then enables `kokoroTts`, running in a Web Worker,
> (2) a GPT-SoVITS recipe script that checks for a local server and the object's `voice/ref.wav` and
> `voice/ref.txt`, (3) per-object voice preview buttons. Every adapter must implement `stop()`, and
> `pause()`/`resume()` where the backend allows it. Tests use fake adapters and a fake AudioContext;
> no network.
