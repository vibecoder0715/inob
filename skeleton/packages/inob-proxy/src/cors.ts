import type { Env } from "./keys.js";

const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function allowedOrigins(env: Env): string[] {
  return (env["INOB_CORS_ORIGINS"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * CORS allow-list (58.4). When not hosted, localhost origins and requests without an Origin
 * header (curl, server-to-server) are allowed so local development works with no config.
 */
export function originAllowed(origin: string, env: Env, hosted: boolean): boolean {
  if (!origin) return !hosted;
  if (allowedOrigins(env).includes(origin)) return true;
  return !hosted && LOCALHOST_RE.test(origin);
}

export function corsHeaders(origin: string, env: Env, hosted = env["INOB_HOSTED"] === "true"): Record<string, string> {
  const h: Record<string, string> = { vary: "origin" };
  if (origin && originAllowed(origin, env, hosted)) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "GET, POST, OPTIONS";
    h["access-control-allow-headers"] = "content-type";
    h["access-control-max-age"] = "600";
  }
  return h;
}
