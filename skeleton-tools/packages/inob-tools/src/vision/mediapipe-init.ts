// Shared initialization helpers for @mediapipe/tasks-vision (FilesetResolver + Landmarker setup,
// ordered wasmBase fallbacks, DOM cleanup after failed script loads, and Event error formatting).
import type { TasksVisionModule } from "./mediapipe-hands.js";

/** Extract a human-readable message from Errors, DOM Events, ErrorEvents, or unknown values. */
export function describeVisionError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message && !/^\[object .*\]$/i.test(err.message)) return err.message;
  }
  if (err && typeof err === "object") {
    const rec = err as { message?: unknown; type?: unknown; target?: unknown; currentTarget?: unknown };
    if (typeof rec.message === "string" && rec.message.trim() && !/^\[object .*\]$/i.test(rec.message)) {
      return rec.message.trim();
    }
    const evType = typeof rec.type === "string" ? rec.type : "";
    const tgt = (rec.target ?? rec.currentTarget) as { src?: unknown; href?: unknown } | null | undefined;
    const src = typeof tgt?.src === "string" ? tgt.src : typeof tgt?.href === "string" ? tgt.href : "";
    if (src) return `Failed to load MediaPipe resource (${src}${evType ? `: ${evType}` : ""})`;
    if (evType) return `MediaPipe resource failed to load (${evType} event)`;
  }
  const s = String(err ?? "");
  if (!s || /^\[object .*\]$/i.test(s)) return "MediaPipe runtime failed to load";
  return s;
}

/** Normalize an error or DOM Event into a standard Error with readable diagnostics. */
export function toVisionError(err: unknown, context?: string): Error {
  const msg = describeVisionError(err);
  if (err instanceof Error && err.message === msg) return err;
  return new Error(context ? `${context}: ${msg}` : msg);
}

/** Normalize and deduplicate ordered MediaPipe WASM base URLs (stripping trailing slashes). */
export function normalizeWasmBases(wasmBase: string, wasmFallbacks: readonly string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [wasmBase, ...wasmFallbacks]) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const norm = trimmed.replace(/\/+$/, "");
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out.length ? out : [""];
}

/** Remove errored MediaPipe <script> nodes and reset stale ModuleFactory globals before a retry. */
export function cleanupFailedWasmLoad(wasmBase?: string): void {
  const g = globalThis as Record<string, unknown>;
  delete g["ModuleFactory"];
  delete g["Module"];
  const doc = (g["document"] as Document | undefined);
  if (!doc?.querySelectorAll) return;
  const norm = wasmBase?.replace(/\/+$/, "") ?? "";
  for (const node of Array.from(doc.querySelectorAll("script"))) {
    const src = node.getAttribute("src") ?? node.src ?? "";
    if (!src) continue;
    if (src.includes("vision_wasm") || (norm && src.includes(norm))) {
      node.remove();
    }
  }
}

/** Identify errors caused by script/WASM loader failures rather than GPU WebGL fallback failures. */
export function isWasmScriptFailure(err: unknown): boolean {
  if (typeof Event !== "undefined" && err instanceof Event) return true;
  if (err && typeof err === "object") {
    const rec = err as { type?: unknown; target?: unknown };
    const tgt = rec.target as { src?: unknown } | undefined;
    if (typeof tgt?.src === "string" && tgt.src.length > 0) return true;
    if (typeof rec.type === "string" && rec.type === "error") return true;
  }
  const msg = describeVisionError(err);
  return /ModuleFactory not set|Failed to load MediaPipe resource|script/i.test(msg);
}

/** Try creating a MediaPipe landmarker with GPU -> CPU fallback on an already-resolved fileset. */
export async function createWithDelegateFallback<T>(
  create: (delegate: "GPU" | "CPU") => Promise<T>,
  preferred: "GPU" | "CPU" = "GPU",
): Promise<T> {
  try {
    return await create(preferred);
  } catch (err) {
    if (preferred === "CPU" || isWasmScriptFailure(err)) throw err;
    return await create("CPU");
  }
}

/** Try ordered WASM base URLs, cleaning up failed script/global state between attempts. */
export async function initWithWasmFallbacks<T>(
  FilesetResolver: TasksVisionModule["FilesetResolver"],
  wasmBase: string,
  wasmFallbacks: readonly string[] | undefined,
  run: (fileset: unknown, base: string) => Promise<T>,
): Promise<{ result: T; fileset: unknown; base: string }> {
  const bases = normalizeWasmBases(wasmBase, wasmFallbacks);
  let lastErr: unknown;
  for (const base of bases) {
    try {
      const fileset = await FilesetResolver.forVisionTasks(base);
      const result = await run(fileset, base);
      return { result, fileset, base };
    } catch (err) {
      cleanupFailedWasmLoad(base);
      lastErr = err;
    }
  }
  throw toVisionError(lastErr);
}
