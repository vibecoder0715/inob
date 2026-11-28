// Key allow-list (Requirement 60). object.yaml carries env var NAMES; only allowed names are read here.
export type Env = Record<string, string | undefined>;

export interface KeyStore { get(name: string): string | undefined; allowed(name: string): boolean; configured(): string[] }

export function makeKeyStore(env: Env): KeyStore {
  const allow = new Set((env["INOB_ALLOWED_KEY_NAMES"] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return {
    allowed: (name) => allow.has(name),
    get: (name) => (allow.has(name) && env[name] ? env[name] : undefined),
    configured: () => [...allow].filter((n) => !!env[n]).sort(),
  };
}

export function keyStatus(store: KeyStore, name?: string): "ok" | "key_not_allowed" | "key_missing" {
  if (!name) return "ok";
  if (!store.allowed(name)) return "key_not_allowed";
  return store.get(name) ? "ok" : "key_missing";
}
