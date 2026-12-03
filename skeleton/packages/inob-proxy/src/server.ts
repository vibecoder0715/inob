// One call that builds the registry + handler + middleware. Used by the Vite plugin and the
// standalone server, and by any app server (Express, Fastify via middie, Tauri sidecar, ...).
import { defaultFetch } from "@inob/adapters/llm";
import { createObjectRegistry, type ObjectRegistry, type ObjectRegistryOptions } from "./object-registry.js";
import { createHandler, type Handler, type HandlerOptions } from "./handler.js";
import { createNodeMiddleware, type NodeMiddleware } from "./node-adapter.js";
import { warmOllama } from "./warmup.js";
export interface InobServerOptions extends ObjectRegistryOptions, Omit<HandlerOptions, "registry" | "log"> {
  /** URL prefix for the API (default "/api"). */
  base?: string;
  /** Load local Ollama models at startup so the first reply is fast (default true). */
  warmup?: boolean;
}
export interface InobServer {
  registry: ObjectRegistry;
  handler: Handler;
  /** (req, res, next) middleware mounted at `base`. */
  middleware: NodeMiddleware;
  /** Resolves when the startup warm-up finished (tests). */
  warmed: Promise<void>;
  close(): void;
}
export async function createInobServer(o: InobServerOptions): Promise<InobServer> {
  const log = o.log ?? ((l: string) => console.log(l));
  const registry = createObjectRegistry({ ...o, log });
  await registry.ready();
  const handler = createHandler({ ...o, registry, log });
  const middleware = createNodeMiddleware(handler, { base: o.base ?? "/api" });
  const warmedKeys = new Set<string>();
  const warm = () => (o.warmup ?? true)
    ? warmOllama(registry.listPublicObjects().map((p) => registry.getServerBrain(p.id) ?? []), o.fetch ?? defaultFetch, log, warmedKeys)
    : Promise.resolve();
  const warmed = warm();
  const off = registry.onChange(() => { void warm(); });
  return { registry, handler, middleware, warmed, close: () => { off(); registry.close(); } };
}
