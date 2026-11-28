// Embedder backed by @huggingface/transformers (injected; see skeleton/recipes/local-decider.md).
//   const embed = transformersEmbedder(() => import("@huggingface/transformers"));
//   const decider = new EmbeddingDecider(embed.embed, embed.warmup);
import type { Embedder } from "./embedding-decider.js";

export interface TransformersModule {
  pipeline(task: "feature-extraction", model: string, opts?: Record<string, unknown>): Promise<
    (texts: string[], o: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>
  >;
}

export function transformersEmbedder(load: () => Promise<TransformersModule>, model = "Xenova/all-MiniLM-L6-v2"): { embed: Embedder; warmup: () => Promise<void> } {
  let pipe: ReturnType<TransformersModule["pipeline"]> | null = null;
  const get = () => (pipe ??= load().then((m) => m.pipeline("feature-extraction", model, { dtype: "q8" })));
  return {
    embed: async (texts) => (await (await get())(texts, { pooling: "mean", normalize: true })).tolist(),
    warmup: async () => { await (await get())(["warm up"], { pooling: "mean", normalize: true }); },
  };
}
