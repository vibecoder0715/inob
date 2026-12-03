import { describe, expect, it } from "vitest";
import { resolveSecret, runBrainChain, type ChainEvent } from "@inob/proxy";
import { sanitizePublicConfig, parseObjectYaml } from "@inob/core";

const collect = async (gen: AsyncGenerator<ChainEvent>) => { const out: ChainEvent[] = []; for await (const e of gen) out.push(e); return out; };

describe("resolveSecret ($ENV_VAR api keys)", () => {
  it("expands $NAME from the environment and leaves plain values alone", () => {
    expect(resolveSecret("$MY_KEY", { MY_KEY: "abc123" })).toBe("abc123");
    expect(resolveSecret("$MY_KEY", {})).toBe("");
    expect(resolveSecret("plain-key", { MY_KEY: "x" })).toBe("plain-key");
    expect(resolveSecret("", {})).toBe("");
    expect(resolveSecret(undefined, {})).toBe("");
    expect(resolveSecret("$lowercase", { lowercase: "x" })).toBe("$lowercase");
  });

  it("a cloud entry whose variable is unset is skipped with no_api_key", async () => {
    delete process.env["INOB_TEST_MISSING_KEY"];
    const events = await collect(runBrainChain(
      [{ provider: "gemini", model: "gemini-2.5-flash-lite", api_key: "$INOB_TEST_MISSING_KEY" }],
      [{ role: "user", content: "hi" }], { maxTokens: 32 },
      { fetch: async () => { throw new Error("must not be called"); }, now: () => 0, cooldown: new Map() }, new AbortController().signal,
    ));
    expect(events[0]).toMatchObject({ kind: "skip", attempt: { code: "no_api_key" } });
    expect(events.at(-1)).toMatchObject({ kind: "error", code: "no_api_key" });
  });

  it("the resolved key is sent upstream but never appears in events", async () => {
    process.env["INOB_TEST_KEY"] = "sk-test-secret-987654";
    let auth = "";
    const events = await collect(runBrainChain(
      [{ provider: "openai", model: "gpt-x", api_key: "$INOB_TEST_KEY" }],
      [{ role: "user", content: "hi" }], { maxTokens: 32 },
      {
        fetch: async (_url, init) => {
          auth = String((init?.headers as Record<string, string> | undefined)?.["authorization"] ?? (init?.headers as Record<string, string> | undefined)?.["Authorization"] ?? "");
          return new Response(JSON.stringify({ error: { message: "bad key sk-test-secret-987654" } }), { status: 401 });
        },
        now: () => 0, cooldown: new Map(),
      }, new AbortController().signal,
    ));
    delete process.env["INOB_TEST_KEY"];
    expect(auth).toContain("sk-test-secret-987654");
    expect(JSON.stringify(events)).not.toContain("sk-test-secret-987654");
    expect(events.at(-1)).toMatchObject({ kind: "error", code: "auth_error" });
  });

  it("public configs never carry api_key values", () => {
    const r = parseObjectYaml(`name: T\nmodel: m.glb\nbrain:\n  - provider: gemini\n    model: g\n    api_key: "$GEMINI_API_KEY"\n`);
    expect(r.ok).toBe(true);
    if (r.ok) expect(JSON.stringify(sanitizePublicConfig(r.value))).not.toContain("GEMINI_API_KEY");
  });
});
