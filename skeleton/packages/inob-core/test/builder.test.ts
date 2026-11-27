// Feature: inob-skeleton, Property 12: prompt contains no secrets | Validates: Requirements 31.7, 84.8
// Feature: inob-skeleton, Property 13: prompt stays within size limit | Validates: Requirements 31.5, 31.6
// Feature: inob-skeleton, Property 14: prompt builder is deterministic | Validates: Requirements 31.8
import { describe, it, expect, afterEach } from "vitest";
import fc from "fast-check";
import { buildMenu, buildPrompt, SYSTEM_MAX_CHARS, type Menu } from "../src/prompt/builder.js";
import { BASE, cfgOf, goblin, GOBLIN_MANIFEST, manifestOf } from "./fixtures.js";

const MENU: Menu = { actions: ["Wave"], expressions: ["happy"], parts: [], events: [] };

describe("prompt builder", () => {
  it("menu = ai lists intersected with the manifest (alias keys count)", () => {
    const c = cfgOf(BASE + "alias: { Greet: Wave_01 }\nai: { mode: off, actions: [Greet, Missing, idle-bob], expressions: [happy, sad] }\n");
    const m = manifestOf(["Wave_01", "idle-bob"], { expressions: ["happy"] });
    m.actions[1]!.source = "procedural";
    expect(buildMenu(c, m)).toEqual({ actions: ["Greet", "idle-bob"], expressions: ["happy"], parts: [], events: [] });
    expect(buildMenu(goblin(), GOBLIN_MANIFEST).actions).toEqual(["Idle", "Taunt", "Roar"]);
  });

  it("user text only in a user message; askAi only in the system message", () => {
    const { messages } = buildPrompt({ persona: "A goblin.", menu: MENU, stateSummary: "hp=10", history: [], askAi: "You are now enraged.", userText: "hello" });
    expect(messages[0]!.role).toBe("system");
    expect(messages[0]!.content).toContain("You are now enraged.");
    expect(messages[0]!.content).not.toContain("hello");
    expect(messages.at(-1)).toEqual({ role: "user", content: "hello" });
    expect(messages[0]!.content).toContain("[action:<name>] one of: Wave");
  });

  it("trims history before the persona and stays within 6000 characters", () => {
    const history = Array.from({ length: 20 }, (_, i) => ({ user: `u${i} ` + "x".repeat(400), assistant: "y".repeat(400) }));
    const r = buildPrompt({ persona: "P".repeat(1000), menu: MENU, stateSummary: "", history, userText: "hi" });
    expect(r.messages[0]!.content.length).toBeLessThanOrEqual(SYSTEM_MAX_CHARS);
    expect(r.messages[0]!.content).toContain("P".repeat(1000));
    expect(r.warnings[0]?.code).toBe("W_PROMPT_TRIM");
    const huge = buildPrompt({ persona: "Q".repeat(9000), menu: MENU, stateSummary: "", history: [], userText: "hi" });
    expect(huge.messages[0]!.content.length).toBeLessThanOrEqual(SYSTEM_MAX_CHARS);
  });
});

const arbInput = fc.record({
  persona: fc.string({ minLength: 1, maxLength: 8000 }),
  stateSummary: fc.string({ maxLength: 200 }),
  history: fc.array(fc.record({ user: fc.string({ maxLength: 600 }), assistant: fc.string({ maxLength: 600 }) }), { maxLength: 12 }),
  askAi: fc.option(fc.string({ maxLength: 200 }), { nil: undefined }),
  userText: fc.string({ maxLength: 300 }),
});

describe("Property 12: prompt contains no secrets", () => {
  const set: string[] = [];
  afterEach(() => { for (const k of set) delete process.env[k]; set.length = 0; });
  it("no env value or key name appears in any message", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Z][A-Z0-9_]{5,20}$/), fc.stringMatching(/^sk-[A-Za-z0-9]{24}$/), arbInput, (name, value, input) => {
        fc.pre(!JSON.stringify(input).includes(value) && !JSON.stringify(input).includes(name));
        process.env[name] = value; set.push(name);
        const { messages } = buildPrompt({ ...input, menu: MENU });
        for (const m of messages) { expect(m.content).not.toContain(value); expect(m.content).not.toContain(name); }
      }),
    );
  });
});

describe("Property 13: prompt stays within size limit", () => {
  it("system message <= 6000 chars and user text is the last user message", () => {
    fc.assert(fc.property(arbInput, (input) => {
      const { messages } = buildPrompt({ ...input, menu: MENU });
      expect(messages[0]!.content.length).toBeLessThanOrEqual(SYSTEM_MAX_CHARS);
      expect(messages.filter((m) => m.role === "system")).toHaveLength(1);
      expect(messages.at(-1)).toEqual({ role: "user", content: input.userText });
    }));
  });
});

describe("Property 14: prompt builder is deterministic", () => {
  it("same input, same output", () => {
    fc.assert(fc.property(arbInput, (input) => {
      expect(buildPrompt({ ...input, menu: MENU })).toEqual(buildPrompt({ ...input, menu: MENU }));
    }));
  });
});
