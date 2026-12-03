// Dr. Bonez's body moves: walking across the stage, turning around, dancing, looking around, and
// a jump scare, plus an optional wander loop that picks one of them now and then when nobody is
// using him. Movement goes through the scene (slot offset and facing); bones move with the
// Walk/Dance/LookAround/Spooked clips. No DOM here: time comes from the injected clock.
import type { Clock, ObjectHandle } from "@inob/runtime";

export type MoveId = "walk" | "home" | "turn" | "dance" | "look" | "spooked" | "wave";
export const MOVES: readonly { id: MoveId; label: string }[] = [
  { id: "walk", label: "Walk" },
  { id: "home", label: "Come Back" },
  { id: "turn", label: "Turn Around" },
  { id: "dance", label: "Spooky Dance" },
  { id: "look", label: "Look Around" },
  { id: "spooked", label: "Get Spooked" },
  { id: "wave", label: "Wave" },
];

/** Safe-area widths per second. */
export const WALK_SPEED = 0.2;
/** How far he may walk each way from home (share of the stage width). */
export const WALK_LIMIT = 0.3;
/** Time to turn toward where he walks before the first step. */
export const TURN_MS = 380;
export const WANDER_MIN_MS = 7000;
export const WANDER_MAX_MS = 14000;
/** After the user touches him, wait at least this long before wandering again. */
export const QUIET_MS = 9000;

const CLIP: Partial<Record<MoveId, string>> = { dance: "Dance", look: "LookAround", spooked: "Spooked", wave: "Wave" };

export interface DirectorScene {
  offsetX(): number;
  /** How far he may walk each way right now (stays on screen). */
  walkRange(): [number, number];
  slideTo(fx: number, ms: number): Promise<boolean>;
  stopSlide(): void;
  face(radians: number | null): void;
}

export interface DirectorDeps {
  scene: DirectorScene;
  obj: Pick<ObjectHandle, "play" | "isSpeaking" | "isThinking" | "manifest">;
  clock: Clock;
  /** Turn him for real (the view rotation changes), by `delta` radians. */
  turnBy: (delta: number) => void;
  /** He may walk only in full views with nothing popped out. */
  canWalk: () => boolean;
  /** Wandering on his own is allowed right now (setting on, no quiz, no reduced motion...). */
  canWander: () => boolean;
  random?: () => number;
}

export interface MotionDirector {
  run(move: MoveId): Promise<void>;
  /** Stop walking or turning where he is, back to Idle. */
  stop(): void;
  /** Someone used him: stop moving and hold off wandering for a while. */
  noteActivity(): void;
  setWander(on: boolean): void;
  readonly busy: boolean;
  dispose(): void;
}

/**
 * A walk target inside `range` (what fits on screen right now, capped at WALK_LIMIT), preferably
 * at least a third of the range away from `from`. Pure.
 */
export function walkTarget(from: number, r: number, range: readonly [number, number] = [-WALK_LIMIT, WALK_LIMIT]): number {
  const lo = Math.max(-WALK_LIMIT, Math.min(range[0], range[1])), hi = Math.min(WALK_LIMIT, Math.max(range[0], range[1]));
  if (hi - lo < 1e-6) return lo;
  let t = lo + r * (hi - lo);
  const min = (hi - lo) / 3;
  if (Math.abs(t - from) < min) t = from - lo > hi - from ? from - min : from + min;
  return Math.max(lo, Math.min(hi, t));
}

/** What he does when he wanders: mostly walks, sometimes something sillier. Pure. */
export function pickWanderMove(r: number, offset: number): MoveId {
  if (r < 0.55) return "walk";
  if (r < 0.68) return "look";
  if (r < 0.78) return "turn";
  if (r < 0.88) return "dance";
  if (r < 0.94) return "spooked";
  return Math.abs(offset) > 0.05 ? "home" : "walk";
}

export function createMotionDirector(d: DirectorDeps): MotionDirector {
  const random = d.random ?? Math.random;
  let token = 0;
  let busy = false;
  let walking = false;
  let wander = false;
  let timer: unknown = null;
  let quietUntil = 0;
  const durationOf = (clip: string): number => d.obj.manifest.actions.find((a) => a.name === clip)?.duration_ms ?? 1500;

  const wait = (ms: number, my: number) => new Promise<boolean>((res) => { d.clock.setTimeout(() => res(my === token), ms); });

  const endWalk = () => {
    if (!walking) return;
    walking = false;
    d.scene.face(null);
    d.obj.play("Idle");
  };

  async function walkTo(fx: number, my: number): Promise<void> {
    const from = d.scene.offsetX();
    const dist = fx - from;
    if (Math.abs(dist) < 0.01 || !d.canWalk()) return;
    walking = true;
    d.scene.face(dist > 0 ? Math.PI / 2 : -Math.PI / 2);
    d.obj.play("Walk", { loop: true });
    if (!(await wait(TURN_MS, my))) return;
    await d.scene.slideTo(fx, (Math.abs(dist) / WALK_SPEED) * 1000);
    if (my === token) endWalk();
  }

  async function turnAround(my: number): Promise<void> {
    walking = true;
    d.obj.play("Walk", { loop: true });           // little steps while he turns on the spot
    d.turnBy(Math.PI);
    if (await wait(900, my)) { walking = false; d.obj.play("Idle"); }
  }

  const run = async (move: MoveId): Promise<void> => {
    const my = ++token;
    d.scene.stopSlide();
    endWalk();
    busy = true;
    try {
      switch (move) {
        case "walk": await walkTo(walkTarget(d.scene.offsetX(), random(), d.scene.walkRange()), my); break;
        case "home": await walkTo(0, my); break;
        case "turn": await turnAround(my); break;
        default: {
          const clip = CLIP[move]!;
          d.obj.play(clip);
          await wait(durationOf(clip), my);
        }
      }
    } finally {
      if (my === token) busy = false;
    }
  };

  const stop = () => {
    token++;
    busy = false;
    d.scene.stopSlide();
    endWalk();
  };

  const schedule = (ms?: number) => {
    if (timer !== null) d.clock.clearTimeout(timer);
    timer = null;
    if (!wander) return;
    const delay = ms ?? WANDER_MIN_MS + random() * (WANDER_MAX_MS - WANDER_MIN_MS);
    timer = d.clock.setTimeout(() => { timer = null; void tick(); }, delay);
  };
  /** A wander turn shows his back for a moment, then he turns to face the student again. */
  let turnedAway = false;
  const tick = async () => {
    const free = !busy && d.clock.now() >= quietUntil && d.canWander() && !d.obj.isSpeaking && !d.obj.isThinking;
    if (!free) { schedule(3000); return; }
    const move: MoveId = turnedAway ? "turn" : pickWanderMove(random(), d.scene.offsetX());
    if ((move === "walk" || move === "home") && !d.canWalk()) { schedule(); return; }
    const my = token + 1;
    await run(move);
    if (move === "turn" && my === token) {
      turnedAway = !turnedAway;
      if (turnedAway) { schedule(1800 + random() * 1500); return; }
    }
    schedule();
  };

  return {
    run: (move) => { turnedAway = false; return run(move); },
    stop,
    noteActivity() {
      if (busy) stop();
      quietUntil = d.clock.now() + QUIET_MS;
      turnedAway = false;
    },
    setWander(on) {
      wander = on;
      if (!on) { turnedAway = false; schedule(); return; }
      if (timer === null) schedule();
    },
    get busy() { return busy; },
    dispose() { wander = false; schedule(); stop(); },
  };
}
