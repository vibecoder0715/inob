// Per-IP and daily limits for the AI and voice routes. The store is an interface so a shared store
// can replace it on a multi-instance deployment.
export interface RateStore {
  incr(key: string, windowMs: number): Promise<number>;
  incrDay(key: string): Promise<number>;
}
export class MemoryRateStore implements RateStore {
  private m = new Map<string, { n: number; reset: number }>();
  private day = { key: "", n: 0 };
  constructor(private now: () => number = () => Date.now()) {}
  async incr(key: string, windowMs: number): Promise<number> {
    const t = this.now();
    const e = this.m.get(key);
    if (!e || t >= e.reset) {
      if (this.m.size > 10_000) for (const [k, v] of this.m) if (t >= v.reset) this.m.delete(k);
      this.m.set(key, { n: 1, reset: t + windowMs });
      return 1;
    }
    e.n++;
    return e.n;
  }
  async incrDay(_key: string): Promise<number> {
    const d = new Date(this.now()).toISOString().slice(0, 10);
    if (this.day.key !== d) this.day = { key: d, n: 0 };
    return ++this.day.n;
  }
}
export interface Limits { perMinute: number; daily: number }
export const DEFAULT_LIMITS: Limits = { perMinute: 240, daily: 20_000 };
export async function checkLimits(store: RateStore, ip: string, limits: Limits = DEFAULT_LIMITS): Promise<{ ok: true } | { ok: false; kind: "rate_limit_ip" | "daily_cap" }> {
  if ((await store.incr(`ip:${ip}`, 60_000)) > limits.perMinute) return { ok: false, kind: "rate_limit_ip" };
  if ((await store.incrDay("global")) > limits.daily) return { ok: false, kind: "daily_cap" };
  return { ok: true };
}
