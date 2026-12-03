// 3-tier priority speech & AI arbiter:
// - CRITICAL (3): story transitions, defeats, transformations -> preempts lower work immediately.
// - USER_TURN (2): player chat/mic -> preempts ROAST, coalesces latest-wins (depth 1).
// - ROAST (1): slice/taunt barks -> drops if busier work is active, aborts cleanly if slow.

export const SpeechPriority = {
  ROAST: 1,
  USER_TURN: 2,
  CRITICAL: 3,
} as const;
export type SpeechPriority = (typeof SpeechPriority)[keyof typeof SpeechPriority];

export interface ClockLike {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export interface SpeechTask {
  priority: SpeechPriority;
  timeoutMs?: number;
  onCancel?: () => void;
  onTimeout?: () => void;
  run(signal: AbortSignal): Promise<void>;
}

export interface SpeechQueue {
  readonly busyPriority: SpeechPriority | 0;
  enqueue(task: SpeechTask): Promise<"ran" | "dropped" | "superseded" | "timed_out">;
  cancelAll(): void;
}

const defaultClock: ClockLike = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createSpeechQueue(clock: ClockLike = defaultClock): SpeechQueue {
  let active: {
    priority: SpeechPriority;
    ac: AbortController;
    onCancel?: () => void;
  } | null = null;
  let pendingUser: {
    task: SpeechTask;
    resolve: (v: "ran" | "dropped" | "superseded" | "timed_out") => void;
  } | null = null;

  const abortActive = () => {
    if (!active) return;
    const cur = active;
    active = null;
    cur.ac.abort();
    try { cur.onCancel?.(); } catch { /* ignore cleanup error */ }
  };

  const execute = async (task: SpeechTask): Promise<"ran" | "dropped" | "superseded" | "timed_out"> => {
    const ac = new AbortController();
    const entry = { priority: task.priority, ac, ...(task.onCancel ? { onCancel: task.onCancel } : {}) };
    active = entry;
    let timedOut = false;
    let timer: unknown = null;

    if (task.timeoutMs && task.timeoutMs > 0) {
      timer = clock.setTimeout(() => {
        if (ac.signal.aborted) return;
        timedOut = true;
        ac.abort();
        try { task.onCancel?.(); } catch { /* ignore */ }
      }, task.timeoutMs);
    }

    try {
      await task.run(ac.signal);
      if (timedOut) {
        task.onTimeout?.();
        return "timed_out";
      }
      return ac.signal.aborted ? "superseded" : "ran";
    } catch {
      if (timedOut) {
        task.onTimeout?.();
        return "timed_out";
      }
      return ac.signal.aborted ? "superseded" : "ran";
    } finally {
      if (timer !== null) clock.clearTimeout(timer);
      if (active === entry) active = null;
      drainNext();
    }
  };

  const drainNext = () => {
    if (active || !pendingUser) return;
    const next = pendingUser;
    pendingUser = null;
    void execute(next.task).then(next.resolve);
  };

  return {
    get busyPriority() {
      return active?.priority ?? 0;
    },

    enqueue(task) {
      if (task.priority === SpeechPriority.ROAST) {
        if (active || pendingUser) return Promise.resolve("dropped");
        return execute(task);
      }

      if (task.priority === SpeechPriority.USER_TURN) {
        if (active && active.priority < SpeechPriority.USER_TURN) {
          abortActive();
        }
        if (active) {
          if (pendingUser) {
            pendingUser.resolve("superseded");
          }
          return new Promise((resolve) => {
            pendingUser = { task, resolve };
          });
        }
        return execute(task);
      }

      // CRITICAL: clears lower pending user turns only if superseded or runs immediately
      if (active) {
        abortActive();
      }
      return execute(task);
    },

    cancelAll() {
      if (pendingUser) {
        pendingUser.resolve("superseded");
        pendingUser = null;
      }
      abortActive();
    },
  };
}
