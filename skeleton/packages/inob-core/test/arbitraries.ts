// Shared fast-check generators for schema-valid object configs.
import fc from "fast-check";
import { ObjectSchema, type ObjectConfig } from "../src/schema/object-schema.js";
import { RESERVED_WORDS } from "../src/schema/reserved.js";

export const arbIdent = fc
  .stringMatching(/^[a-z][a-z0-9_]{0,8}$/)
  .filter((s) => !RESERVED_WORDS.has(s));

const arbText = fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0);
const arbLine = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0);

const arbStateVar = fc.oneof(
  fc.tuple(fc.integer({ min: -50, max: 50 }), fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }))
    .map(([min, span, off]) => ({ type: "number" as const, min, max: min + span, start: min + Math.min(off, span) })),
  fc.uniqueArray(arbIdent, { minLength: 1, maxLength: 4 }).chain((values) =>
    fc.constantFrom(...values).map((start) => ({ type: "enum" as const, values, start }))),
  fc.uniqueArray(arbIdent, { maxLength: 3 }).map((start) => ({ type: "set" as const, start, max_size: 8 })),
  fc.boolean().map((start) => ({ type: "boolean" as const, start })),
);

/** Raw (pre-default) config object built from a set of state var names. */
export const arbRawConfig = fc
  .record({
    name: fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0),
    persona: arbText,
    tags: fc.option(fc.uniqueArray(fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,6}$/), { maxLength: 3 }), { nil: undefined }),
    state: fc.dictionary(arbIdent, arbStateVar, { maxKeys: 4 }),
    barks: fc.dictionary(arbIdent, fc.array(arbLine, { minLength: 1, maxLength: 3 }), { maxKeys: 3 }),
    claim: fc.boolean(),
    delayed: fc.option(fc.record({ after_ms: fc.integer({ min: 50, max: 5000 }), restart: fc.boolean() }), { nil: undefined }),
    payload: fc.option(fc.dictionary(fc.stringMatching(/^[a-z][a-z0-9_]{0,6}$/).filter((k) => k !== "depth"), fc.oneof(fc.integer(), fc.boolean(), fc.constant("event.damage")), { minKeys: 1, maxKeys: 4 }), { nil: undefined }),
    skip: fc.uniqueArray(fc.constantFrom("timer.*", "hit", "others.x", "gesture"), { maxLength: 3 }),
    repeat: fc.boolean(),
  })
  .map((r) => {
    const stateNames = Object.keys(r.state);
    const numberVar = stateNames.find((n) => r.state[n]!.type === "number");
    const enumVar = stateNames.find((n) => r.state[n]!.type === "enum");
    const barkNames = Object.keys(r.barks);
    const raw: Record<string, unknown> = { name: r.name, model: "model.glb", persona: r.persona };
    if (r.tags) raw["tags"] = r.tags;
    if (stateNames.length) raw["state"] = r.state;
    if (barkNames.length) raw["barks"] = r.barks;
    const on: Record<string, unknown> = {};
    const textHandler: Record<string, unknown> = { claim: r.claim };
    if (barkNames[0]) textHandler["play"] = { bark: barkNames[0] };
    on["text"] = textHandler;
    if (numberVar) {
      const slash: Record<string, unknown> = { do: [{ dec: numberVar, by: "event.damage" }, { inc: numberVar }] };
      if (r.delayed) Object.assign(slash, r.delayed);
      if (r.payload) slash["emit"] = ["hit", { name: "hurt", payload: { ...r.payload, cur: `state.${numberVar}` } }];
      on["slash"] = slash;
    }
    raw["on"] = on;
    const when: Record<string, unknown>[] = [];
    if (numberVar) {
      const v = r.state[numberVar] as { min: number; max: number };
      when.push({ if: `${numberVar} <= ${Math.floor((v.min + v.max) / 2)}`, repeat: r.repeat, play: { action: "Hit" } });
    }
    if (enumVar) {
      const v = r.state[enumVar] as { values: string[] };
      when.push({ if: `${enumVar} == ${v.values[0]}`, do: [{ set: enumVar, to: v.values[v.values.length - 1] }] });
    }
    if (when.length) raw["when"] = when;
    if (r.skip.length) raw["fanout"] = { skip: r.skip };
    return raw;
  });

/** A schema-valid ObjectConfig with defaults applied. */
export const arbObjectConfig: fc.Arbitrary<ObjectConfig> = arbRawConfig
  .map((raw) => ObjectSchema.safeParse(raw))
  .filter((r) => r.success)
  .map((r) => (r as { success: true; data: ObjectConfig }).data);
