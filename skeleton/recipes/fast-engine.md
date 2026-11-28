# Fast engine: local and fast LLMs

Speed comes from the architecture first: the fast lane (rules, under 16 ms, no network), tier-1
replies (about 0 ms), and a streamed slow lane that speaks the first sentence while the model writes.
A fast model makes tier 3 feel instant too.

## Providers

Every OpenAI-compatible server works through one client. Presets:

| provider | default URL | key |
|---|---|---|
| `ollama` | http://localhost:11434/v1 | none |
| `lmstudio` | http://localhost:1234/v1 | none |
| `llamacpp` | http://localhost:8080/v1 | none |
| `koboldcpp` | http://localhost:5001/v1 | none |
| `oobabooga` | http://localhost:5000/v1 | none |
| `groq`, `openrouter`, `nvidia`, `openai`, `gemini-openai` | cloud | env var name |
| `gemini` (native), `anthropic` | cloud | env var name |

Point a preset at another machine with `base_url_env` (the env var holds the URL, read by the proxy):

```yaml
brain:
  - { provider: groq, model: llama-3.1-8b-instant, key: GROQ_KEY }        # fastest cloud
  - { provider: llamacpp, model: local, base_url_env: GPU_BOX_URL }        # GPU_BOX_URL=http://192.168.1.20:8080/v1
  - { provider: ollama, model: llama3.2:3b }                               # always-there fallback
ai: { mode: fallback, timeout_ms: 2500, max_tokens: 120, history: 4 }
```

The chain skips an entry on rate limit or error **before** the first token, cools a rate-limited
entry down for 60 s, and never retries after text was sent. Hosted proxies (`INOB_HOSTED=true`)
refuse local providers.

## Speed checklist

- Small instruct models (1B–8B), quantized (Q4_K_M). Keep `max_tokens` around 100–150.
- Keep the model loaded: Ollama `OLLAMA_KEEP_ALIVE=30m`; llama.cpp `llama-server -m model.gguf -ngl 99 -c 4096 --cont-batching`.
- Short personas, `history: 4`. The prompt builder already caps the system prompt at 6000 chars.
- Put the fastest reliable entry first; put an always-available local entry last.

## Build prompt

> Add a benchmark for the inob brain chain. Write `scripts/bench-llm.mjs` that sends the same 20
> prompts (built with `buildPrompt` from `@inob/core`) through the dev proxy to each brain entry in a
> given object.yaml, and prints time to first token, time to first full sentence (using
> `SentenceChunker`), total time, and the share of replies whose tags all pass `validateStream`.
> Print a markdown table. No keys in output or logs. It must work with only Ollama running.
