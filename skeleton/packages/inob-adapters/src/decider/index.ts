// @inob/adapters/decider. KeywordDecider (core) works offline; EmbeddingDecider takes an injected model.
export { KeywordDecider, type Decider, type Decision, type Question } from "@inob/core";
export { EmbeddingDecider, cosine, softmax, prototypes, type Embedder } from "./embedding-decider.js";
export { transformersEmbedder, type TransformersModule } from "./transformers-embedder.js";
