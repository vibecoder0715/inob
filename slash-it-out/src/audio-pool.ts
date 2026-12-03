// Zero-latency Web Audio SFX buffer pool with polyphony cap and retrigger throttling.
// Pre-decodes audio once into GPU/native audio memory, eliminating per-slash <audio>.cloneNode() stalls.

export interface AudioPoolOptions {
  maxVoices?: number;
  minIntervalMs?: number;
}

export interface AudioPool {
  preload(entries: Record<string, string | readonly string[]>): void;
  unlock(): void;
  play(name: string, volume?: number): void;
  dispose(): void;
}

const DEFAULT_MAX_VOICES = 8;
const DEFAULT_MIN_INTERVAL_MS = 35;

export function createAudioPool(opts: AudioPoolOptions = {}): AudioPool {
  const maxVoices = opts.maxVoices ?? DEFAULT_MAX_VOICES;
  const minIntervalMs = opts.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;

  const AudioCtx = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  let ctx: AudioContext | null = null;
  let activeVoices = 0;
  let disposed = false;
  const buffers = new Map<string, AudioBuffer>();
  const loading = new Map<string, Promise<void>>();
  const lastPlayedAt = new Map<string, number>();
  const urls = new Map<string, string[]>();
  const htmlFallback = new Map<string, HTMLAudioElement>();

  const ensureCtx = (): AudioContext | null => {
    if (disposed || !AudioCtx) return null;
    if (!ctx) {
      try { ctx = new AudioCtx(); } catch { return null; }
    }
    return ctx;
  };

  const fetchAndDecode = async (name: string, candidateUrls: string[]): Promise<void> => {
    const ac = ensureCtx();
    if (!ac) return;
    for (const url of candidateUrls) {
      if (disposed) return;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const decoded = await ac.decodeAudioData(arr);
        buffers.set(name, decoded);
        return;
      } catch { /* try next candidate URL */ }
    }
  };

  const ensureHtmlFallback = (name: string): HTMLAudioElement | null => {
    let el = htmlFallback.get(name);
    if (el) return el;
    const url = urls.get(name)?.[0];
    if (!url || typeof Audio === "undefined") return null;
    el = Object.assign(new Audio(url), { preload: "auto" as const });
    htmlFallback.set(name, el);
    return el;
  };

  return {
    preload(entries) {
      for (const [name, list] of Object.entries(entries)) {
        const arr = Array.isArray(list) ? [...list] : [list];
        urls.set(name, arr);
        if (AudioCtx && !loading.has(name)) {
          loading.set(name, fetchAndDecode(name, arr));
        } else {
          ensureHtmlFallback(name);
        }
      }
    },

    unlock() {
      const ac = ensureCtx();
      if (ac && ac.state === "suspended") void ac.resume().catch(() => {});
    },

    play(name, volume = 0.8) {
      if (disposed) return;
      const now = performance.now();
      const prev = lastPlayedAt.get(name) ?? -Infinity;
      if (now - prev < minIntervalMs) return;
      lastPlayedAt.set(name, now);

      const ac = ensureCtx();
      const buf = buffers.get(name);
      if (ac && buf) {
        if (ac.state === "suspended") void ac.resume().catch(() => {});
        if (activeVoices >= maxVoices) return;
        try {
          const src = ac.createBufferSource();
          const gain = ac.createGain();
          src.buffer = buf;
          gain.gain.value = Math.max(0, Math.min(1, volume));
          src.connect(gain);
          gain.connect(ac.destination);
          activeVoices++;
          src.onended = () => {
            activeVoices = Math.max(0, activeVoices - 1);
            src.disconnect();
            gain.disconnect();
          };
          src.start();
          return;
        } catch {
          activeVoices = Math.max(0, activeVoices - 1);
        }
      }

      const fallback = ensureHtmlFallback(name);
      if (fallback) {
        try {
          const c = fallback.cloneNode(true) as HTMLAudioElement;
          c.volume = Math.max(0, Math.min(1, volume));
          void c.play().catch(() => {});
        } catch { /* ignore headless audio errors */ }
      }
    },

    dispose() {
      disposed = true;
      buffers.clear();
      loading.clear();
      htmlFallback.clear();
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
