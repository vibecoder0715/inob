import { describe, it, expect } from "vitest";
import { parseObjectYaml, utf8ByteLength } from "../src/parse/parse-object.js";
import { serializeObjectConfig } from "../src/parse/serialize-object.js";
import { objectJsonSchema } from "../src/schema/json-schema.js";
import { GOBLIN_YAML, goblin } from "./fixtures.js";

describe("parseObjectYaml", () => {
  it("reports the line of a malformed field", () => {
    const r = parseObjectYaml("name: T\nmodel: m.glb\npersona: p\nstate:\n  hp: { type: number, min: 0, max: 10, start: 99 }\n");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const e = r.errors.find((x) => x.path.startsWith("state.hp"));
      expect(e?.line).toBe(5);
      expect(e?.column).toBeGreaterThan(0);
    }
  });

  it("rejects anchors and aliases with E_UNSUPPORTED", () => {
    const r = parseObjectYaml("name: &a T\nmodel: m.glb\npersona: *a\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.every((e) => e.code === "E_UNSUPPORTED")).toBe(true);
  });

  it("rejects custom tags and names them", () => {
    const r = parseObjectYaml("name: !foo T\nmodel: m.glb\npersona: p\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.message).toContain("!foo");
  });

  it("rejects text over 256 KB with E_SIZE", () => {
    const r = parseObjectYaml("name: T\npersona: " + "x".repeat(256 * 1024));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe("E_SIZE");
  });

  it("returns errors and no config for invalid YAML", () => {
    const r = parseObjectYaml("name: [unclosed\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
  });

  it("rejects a non-mapping document", () => {
    expect(parseObjectYaml("- a\n- b\n").ok).toBe(false);
    expect(parseObjectYaml("").ok).toBe(false);
  });

  it("parses the goblin draft with defaults", () => {
    const g = goblin();
    expect(g.name).toBe("Grub the Goblin");
    expect(g.decider).toBe("local");
    expect(g.procedural).toBe(false);
  });

  it("serializes without anchors and round-trips", () => {
    const g = goblin();
    const text = serializeObjectConfig(g);
    expect(text).not.toMatch(/[&*][a-z0-9]+\b/);
    const again = parseObjectYaml(text);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.value).toEqual(g);
    expect(GOBLIN_YAML.length).toBeGreaterThan(0);
  });

  it("generates a JSON Schema with the name property", () => {
    const s = JSON.stringify(objectJsonSchema());
    expect(s).toContain('"name"');
    expect(s).toContain('"persona"');
  });

  it("utf8ByteLength matches TextEncoder", () => {
    for (const s of ["", "abc", "é", "€", "😀", "a😀é€"]) {
      expect(utf8ByteLength(s)).toBe(new TextEncoder().encode(s).length);
    }
  });
});
