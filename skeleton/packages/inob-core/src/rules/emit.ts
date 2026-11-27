import type { EmitEntryConfig } from "../schema/object-schema.js";
import type { EmitOut } from "./reactions.js";
import type { StateValue } from "./state.js";
import type { Issue } from "../util/result.js";
import { resolvePayloadValue } from "./refs.js";

/**
 * Resolve Emit_Entries. Called right after the entry's ops, so state.<var> sees the new values (24.6).
 * An unresolvable field is omitted with one W_EMIT_REF warning (24.7).
 */
export function resolveEmits(
  entries: EmitEntryConfig[] | undefined, vars: Record<string, StateValue>,
  event: Record<string, unknown>, entryRef: string, log: Issue[],
): EmitOut[] {
  const out: EmitOut[] = [];
  for (const e of entries ?? []) {
    if (typeof e === "string") { out.push({ name: e, payload: {} }); continue; }
    const payload: Record<string, unknown> = {};
    for (const [field, raw] of Object.entries(e.payload ?? {})) {
      const r = resolvePayloadValue(raw, vars, event);
      if (r.ok) payload[field] = r.value;
      else {
        log.push({
          code: "W_EMIT_REF",
          message: `${entryRef} emit ${e.name}.${field}: ${String(raw)} unresolved; field omitted`,
          path: entryRef, severity: "warning",
        });
      }
    }
    out.push({ name: e.name, payload });
  }
  return out;
}
