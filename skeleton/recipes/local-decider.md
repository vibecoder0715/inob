# Local embedding decider

`decide` questions (choice / yesno) are answered for every text and voice event, before the rules
run. Guards read them as `decide.<question>` and tier-1 replies match on them.

- `decider: keyword` (built in, instant, offline): whole-word and phrase matches against labels and examples.
- `decider: local`: an `EmbeddingDecider` with an injected embedding model. Until it is ready, it
  answers with the keyword decider, so nothing waits on a download.

```bash
npm i @huggingface/transformers
```

```ts
import { EmbeddingDecider, transformersEmbedder } from "@inob/adapters/decider";
const e = transformersEmbedder(() => import("@huggingface/transformers"), "Xenova/all-MiniLM-L6-v2");
const local = new EmbeddingDecider(e.embed, e.warmup);
void local.ready();                                // ~25 MB, cached by the browser
const rt = createRuntime({ proxyUrl, stage, transports: { deciders: { local } } });
```

Good examples matter more than the model: give each label 3–6 short example phrases in `object.yaml`.

## Build prompt

> Move the inob `EmbeddingDecider` model into a Web Worker. Keep the `Decider` interface from
> `@inob/core`. Cache prototype embeddings per object. Add `npm run bench:decider` that compares the
> keyword decider and the embedding decider on a labelled CSV (accuracy and median latency) and prints
> a markdown table for the README. Tests use a fake embedder.
