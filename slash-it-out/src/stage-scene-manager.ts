// Biome switching, living Local Legend motion, physical dodge-lane jump-bumps, rage shifts,
// and the seamless Form 1 -> Form 2 transformation.
import type { Clock, ObjectHandle, Runtime } from "@inob/runtime";
import type { LightingPreset, Stage, StageRect, Vec3 } from "@inob/adapters/render";
import { LEGENDS, nextStageOf, type StageId } from "./legend-roster.ts";
import { appUrl } from "./bosses/schema.ts";
import type { DodgeLane, GameState, Rect } from "./game-engine.ts";

export const FORM2_SCALE = 1.24;
export const SWAP_FADE_MS = 260;
export const GROW_MS = 650;
const FRAME_MS = 16;

export type StageHostLike = Pick<
  Stage,
  "setSlots" | "setLighting" | "setBackground" | "toNormalized" | "element" | "setCamera" | "resetCamera" | "setObjectRotationY"
>;

export interface SceneFx {
  flash(color: string): void;
  shake(ms: number, strength: number): void;
  sound(name: string): void;
  biome(className: string): void;
  rage?(raged: boolean): void;
}

export interface SceneManagerDeps {
  rt: Pick<Runtime, "addObject" | "removeObject" | "object">;
  stage: StageHostLike | null;
  clock: Clock;
  fx?: SceneFx;
  reducedMotion?: () => boolean;
}

export interface SceneManager {
  readonly activeId: string | null;
  readonly active: ObjectHandle | null;
  readonly transforming: boolean;
  enterStage(stage: StageId, objectId: string): Promise<ObjectHandle>;
  transform(stage: StageId, fromId: string, toId: string, note: string): Promise<ObjectHandle>;
  /** Physical parabolic leap & bump onto the targeted dodge lane when timer expires. */
  bumpLane(lane: DodgeLane, hitPlayer: boolean): Promise<void>;
  /** Subtle living breathing/stalking sway and telegraph facing. */
  updateMotion(nowMs: number, state: GameState): void;
  /** Quick recoil kickback when sliced. */
  recoil(strong?: boolean): void;
  setRage(raged: boolean): void;
  defeat(objectId: string): Promise<void>;
  legendBounds(): Rect | null;
  clearCache(): void;
  relayout(): void;
}

export function baseSlot(size: { w: number; h: number }): StageRect {
  return { x: size.w * 0.14, y: size.h * 0.08, w: size.w * 0.72, h: size.h * 0.72 };
}
export function scaleSlot(r: StageRect, k: number): StageRect {
  const cx = r.x + r.w / 2, bottom = r.y + r.h;
  return { x: cx - (r.w * k) / 2, y: bottom - r.h * k, w: r.w * k, h: r.h * k };
}
const lerpRect = (a: StageRect, b: StageRect, t: number): StageRect =>
  ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });
const ease = (t: number) => 1 - (1 - t) ** 3;
const laneDir = (lane: DodgeLane): number => (lane === "left" ? -1 : lane === "right" ? 1 : 0);

export function createSceneManager(d: SceneManagerDeps): SceneManager {
  let activeId: string | null = null;
  let transforming = false;
  let bumping = false;
  let currentRage = false;
  let lastRotAt = 0;
  const scaleOf = new Map<string, number>();
  const warmed = new Set<string>();
  let lastStage: StageId | null = null;
  const scheduleIdle = (fn: () => void) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => unknown }).requestIdleCallback;
    if (typeof ric === "function") { ric(fn, { timeout: 1500 }); return; }
    d.clock.setTimeout(fn, 700);
  };
  const prewarmUrl = (url: string, decodeImg = false) => {
    if (warmed.has(url) || typeof fetch === "undefined") return;
    warmed.add(url);
    if (decodeImg && typeof Image !== "undefined") {
      const img = new Image();
      img.src = url;
      if (typeof img.decode === "function") void img.decode().catch(() => {});
      return;
    }
    try { void fetch(url, { priority: "low" } as RequestInit).catch(() => {}); } catch { /* headless node */ }
  };
  const prewarmObject = (id: string) => {
    prewarmUrl(`/api/objects/${id}/meta`);
    prewarmUrl(`/api/objects/${id}/files/model.glb`);
  };
  const prewarmFor = (stage: StageId) => {
    scheduleIdle(() => {
      for (const art of [
        appUrl("art/arena-forest-normal.png"), appUrl("art/arena-forest-rage.png"),
        appUrl("art/arena-lava-normal.png"), appUrl("art/arena-lava-rage.png"),
        appUrl("art/arena-tech-normal.png"), appUrl("art/arena-tech-rage.png"),
      ]) prewarmUrl(art, true);
      const spec = LEGENDS[stage];
      if (spec.form2) prewarmObject(spec.form2.objectId);
      const next = nextStageOf(stage);
      if (next) prewarmObject(LEGENDS[next].form1.objectId);
    });
  };
  const wait = (ms: number) => new Promise<void>((res) => { if (ms <= 0) res(); else d.clock.setTimeout(res, ms); });
  const size = () => ({ w: d.stage?.element.clientWidth || 1, h: d.stage?.element.clientHeight || 1 });
  const slotFor = (id: string) => scaleSlot(baseSlot(size()), scaleOf.get(id) ?? 1);
  const applySlots = (ids: string[], override?: Record<string, StageRect>) => {
    if (!d.stage) return;
    const slots: Record<string, StageRect> = {};
    for (const id of ids) slots[id] = override?.[id] ?? slotFor(id);
    d.stage.setSlots(slots);
  };
  const tween = async (ms: number, fn: (t: number) => void) => {
    if (ms <= 0 || d.reducedMotion?.()) { fn(1); return; }
    const steps = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= steps; i++) { await wait(FRAME_MS); fn(i / steps); }
  };
  const durationOf = (h: ObjectHandle, action: string, fallback: number) =>
    h.manifest.actions.find((a) => a.name === action)?.duration_ms ?? fallback;

  const api: SceneManager = {
    get activeId() { return activeId; },
    get active() { return activeId ? d.rt.object(activeId) ?? null : null; },
    get transforming() { return transforming; },

    setRage(raged) {
      if (currentRage === raged) return;
      currentRage = raged;
      d.fx?.rage?.(raged);
    },

    async enterStage(stage, objectId) {
      const spec = LEGENDS[stage];
      d.fx?.biome(spec.biome);
      api.setRage(spec.form2?.objectId === objectId);
      d.stage?.setBackground(null);
      d.stage?.setLighting(spec.lighting as LightingPreset);
      d.stage?.resetCamera({ instant: true });
      const prev = activeId;
      const reachedNewLegend = lastStage !== null && lastStage !== stage;
      lastStage = stage;
      if (prev) {
        const prevObj = d.rt.object(prev);
        if (prevObj) {
          prevObj.stopSpeaking();
          prevObj.clearHistory();
          prevObj.clearContext();
        }
        if (prev !== objectId) await d.rt.removeObject(prev);
      }
      if (reachedNewLegend) api.clearCache();
      scaleOf.set(objectId, spec.form2?.objectId === objectId ? FORM2_SCALE : 1);
      applySlots([objectId]);
      const h = await d.rt.addObject(objectId);
      activeId = objectId;
      h.render.setOpacity(1);
      applySlots([objectId]);
      d.stage?.setObjectRotationY?.(objectId, 0, { instant: true });
      prewarmFor(stage);
      return h;
    },
    clearCache() {
      warmed.clear();
      for (const k of [...scaleOf.keys()]) {
        if (k !== activeId) scaleOf.delete(k);
      }
    },

    async transform(stage, fromId, toId, note) {
      transforming = true;
      try {
        const from = d.rt.object(fromId) ?? (await d.rt.addObject(fromId));
        const base = baseSlot(size());
        scaleOf.set(fromId, 1);
        scaleOf.set(toId, FORM2_SCALE);
        from.stopSpeaking();
        const outMs = durationOf(from, "TransformOut", 2000);
        const hasOut = from.play("TransformOut", { hold: true });
        d.fx?.sound("transform");
        d.fx?.shake(outMs, 0.35);
        applySlots([fromId], { [fromId]: base });
        const loading = d.rt.addObject(toId).then((h) => {
          h.render.setOpacity(0);
          applySlots([fromId, toId], { [fromId]: base, [toId]: base });
          return h;
        });
        const [to] = await Promise.all([loading, wait(hasOut ? outMs : 600)]);
        to.play("TransformIn");
        await wait(200);
        api.setRage(true);
        d.fx?.flash(stage === "lava" ? "#ff7a1a" : "#ff2a3a");
        d.fx?.shake(900, 1);
        to.playSound(to.sounds.includes("roar") ? "roar" : to.sounds.includes("alarm") ? "alarm" : "hit");
        await tween(SWAP_FADE_MS, (t) => { to.render.setOpacity(t); from.render.setOpacity(1 - t); });
        await d.rt.removeObject(fromId);
        activeId = toId;
        const big = slotFor(toId);
        await tween(GROW_MS, (t) => applySlots([toId], { [toId]: lerpRect(base, big, ease(t)) }));
        applySlots([toId]);
        to.addContext(note);
        const inMs = durationOf(to, "TransformIn", 2000);
        await wait(Math.max(0, inMs - 200 - SWAP_FADE_MS - GROW_MS));
        return to;
      } finally {
        transforming = false;
      }
    },

    async bumpLane(lane, hitPlayer) {
      const id = activeId;
      const h = api.active;
      if (!id || !h || transforming || bumping) return;
      bumping = true;
      try {
        const home = slotFor(id);
        const dir = laneDir(lane);
        const { w } = size();
        const target = scaleSlot(
          { ...home, x: home.x + dir * w * 0.22, y: home.y + home.h * 0.08 },
          1.45,
        );
        d.stage?.setObjectRotationY?.(id, dir * 0.35);
        h.play("Attack");
        h.play("lunge");
        const camPos: Vec3 = [dir * 0.55, 1.05, 4.05];
        d.stage?.setCamera?.(camPos, [dir * 0.25, 0.9, 0]);
        await tween(210, (t) => {
          const arc = Math.sin(t * Math.PI) * home.h * 0.14;
          const r = lerpRect(home, target, ease(t));
          applySlots([id], { [id]: { ...r, y: r.y - arc } });
        });
        if (hitPlayer) {
          d.fx?.shake(300, 0.85);
          d.fx?.flash("#ff1a1a");
        }
        d.stage?.resetCamera?.();
        d.stage?.setObjectRotationY?.(id, 0);
        await tween(260, (t) => applySlots([id], { [id]: lerpRect(target, home, ease(t)) }));
        applySlots([id]);
      } finally {
        bumping = false;
      }
    },

    recoil(strong = false) {
      const h = api.active;
      if (!h || transforming || bumping) return;
      h.play(strong ? "shake" : "squash");
    },

    updateMotion(nowMs, state) {
      const id = activeId;
      if (!id || transforming || bumping || d.reducedMotion?.()) return;
      const l = state.legends[state.currentStage];
      api.setRage(l.enraged);
      if (nowMs - lastRotAt < 90) return;
      lastRotAt = nowMs;
      const bump = state.attacks.find((a) => a.kind === "dodge_lane" && a.targetLane);
      if (bump?.targetLane) {
        d.stage?.setObjectRotationY?.(id, laneDir(bump.targetLane) * 0.28);
        return;
      }
      const amp = l.enraged ? 0.16 : l.status === "hostile" ? 0.11 : 0.05;
      const speed = l.enraged ? 0.0024 : 0.0014;
      d.stage?.setObjectRotationY?.(id, Math.sin(nowMs * speed) * amp);
    },

    async defeat(objectId) {
      const h = d.rt.object(objectId);
      if (!h) return;
      h.play("Death", { hold: true });
      await wait(durationOf(h, "Death", 2000));
      await tween(600, (t) => h.render.setOpacity(1 - 0.65 * t));
    },

    legendBounds() {
      const h = api.active;
      const b = h?.render.getScreenBounds();
      if (!b || !d.stage) return null;
      const p0 = d.stage.toNormalized(b.x, b.y);
      const p1 = d.stage.toNormalized(b.x + b.w, b.y + b.h);
      return { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y };
    },

    relayout() { if (activeId && !transforming && !bumping) applySlots([activeId]); },
  };
  return api;
}
