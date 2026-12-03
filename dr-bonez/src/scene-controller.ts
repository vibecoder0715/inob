// Boots the stage and the runtime, loads Dr. Bonez, and turns anatomy effects into model calls:
// group highlights, layer opacity, pop-out parts, focus-view camera moves, and rotation.
// Without a host element it runs headless (tests): every model call still goes through the runtime.
import { createRuntime, type Features, type ObjectHandle, type Runtime, type RuntimeOptions } from "@inob/runtime";
import { createStage, type Stage, type StageRect, type Vec3 } from "@inob/adapters/render";
import {
  FOCUS_VIEWS, detachMeshOf, layerCategoryOf, meshesOf,
  type AnatomyPartId, type FocusViewId, type LayerCategory, type RegionId,
} from "./bone-catalog.ts";
import type { LayerMode } from "./anatomy-store.ts";

export const OBJECT_ID = "dr-bonez";
const FOV_TAN = Math.tan((35 / 2) * (Math.PI / 180));    // the stage camera's vertical half-angle

/** Opacity per layer category and mode. */
export const LAYER_OPACITY: Readonly<Record<LayerMode, Record<LayerCategory, number>>> = {
  all: { bone: 1, joint: 1, ligament: 1, tendon: 1, muscle: 1 },
  soft_focus: { bone: 0.25, joint: 1, ligament: 1, tendon: 1, muscle: 0.2 },
  bones_only: { bone: 1, joint: 1, ligament: 0.15, tendon: 0.15, muscle: 0.08 },
};

export interface SceneController {
  readonly rt: Runtime;
  readonly obj: ObjectHandle;
  readonly stage: Stage | null;
  /** Every part mesh in the model. */
  readonly meshes: readonly string[];
  highlightRegion(region: RegionId | null): void;
  setLayer(mode: LayerMode): void;
  detach(part: AnatomyPartId, slot: number): boolean;
  attach(part: AnatomyPartId): void;
  /** Move the camera and turn the skeleton for a focus view. */
  showView(view: FocusViewId, opts?: { instant?: boolean }): void;
  /** Turn the skeleton (radians); the current view's framing is kept. */
  rotate(radians: number, opts?: { instant?: boolean }): void;
  readonly rotationY: number;
  /** Make him bigger (factor > 1) or smaller around a stage point; in close-up views the camera moves instead. */
  zoomAt(factor: number, focal?: { x: number; y: number } | null): void;
  readonly zoom: number;
  /** His horizontal offset from home, as a share of the stage width. */
  offsetX(): number;
  /** Slide him to offset `fx` over `ms` (linear, for walking). Resolves false when interrupted. */
  slideTo(fx: number, ms: number): Promise<boolean>;
  /** Stop a slide where he is. */
  stopSlide(): void;
  /** Face an absolute heading while walking (radians, +PI/2 = stage right), or null for the view's rotation. */
  face(radians: number | null): void;
  /** True in views without a camera close-up (front and back), where he can walk around. */
  readonly freeView: boolean;
  /** Union of a region's meshes on screen (Stage_Pixels), or null. */
  regionBounds(region: RegionId): StageRect | null;
  dispose(): Promise<void>;
}

export interface BootOptions {
  features?: Partial<Features>;
  transports?: RuntimeOptions["transports"];
  clock?: RuntimeOptions["clock"];
  serverUrl?: string;
  textOnlyMs?: RuntimeOptions["textOnlyMs"];
  reducedMotion?: () => boolean;
}

/** Share of the stage width Dr. Bonez moves left while parts sit in the tray. */
export const TRAY_SHIFT = 0.22;
/** His stage slot, moved left by `k` (0..1) of TRAY_SHIFT; same size, so he never rescales. Pure. */
export function trayShiftedSlot(w: number, h: number, k: number): StageRect {
  const m = 0.05;
  return { x: w * m - w * TRAY_SHIFT * Math.max(0, Math.min(1, k)), y: h * m, w: w * (1 - 2 * m), h: h * (1 - 2 * m) };
}

export const ZOOM_MIN = 0.45;
export const ZOOM_MAX = 3;
/** How far he may walk from his home spot, as a share of the stage width (each way). */
export const WALK_RANGE = 0.32;

/** Where he stands: tray shift `k` (0..1), size `z`, and offset (`fx`, `fy`) as shares of the stage size. */
export interface Placement { k: number; z: number; fx: number; fy: number }
export const HOME_PLACEMENT: Readonly<Placement> = Object.freeze({ k: 0, z: 1, fx: 0, fy: 0 });

/** His slot for a placement: the tray-shifted slot scaled by `z` around its center, then offset. Pure. */
export function placedSlot(w: number, h: number, p: Placement): StageRect {
  const b = trayShiftedSlot(w, h, p.k);
  const W = b.w * p.z, H = b.h * p.z;
  return { x: b.x + (b.w - W) / 2 + p.fx * w, y: b.y + (b.h - H) / 2 + p.fy * h, w: W, h: H };
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Zoom by `factor` keeping the stage point `focal` (Stage_Pixels) still, so he grows toward the
 * cursor or the pinch. The offset is clamped so part of him always stays on stage. Pure.
 */
export function zoomPlacement(p: Placement, factor: number, w: number, h: number, focal?: { x: number; y: number } | null): Placement {
  if (!Number.isFinite(factor) || factor <= 0 || !w || !h) return p;
  const z = clamp(p.z * factor, ZOOM_MIN, ZOOM_MAX);
  if (z === p.z) return p;
  const b = trayShiftedSlot(w, h, p.k);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const f = focal ?? { x: cx + p.fx * w, y: cy + p.fy * h };
  // screen = c + (q - c) * z + offset; keep f fixed while z changes
  const ox = f.x - cx - (f.x - cx - p.fx * w) * (z / p.z);
  const oy = f.y - cy - (f.y - cy - p.fy * h) * (z / p.z);
  const limX = 0.3 + 0.45 * (b.w / w) * z, limY = 0.45 * (b.h / h) * z;
  return { ...p, z, fx: clamp(ox / w, -limX, limX), fy: clamp(oy / h, -limY, limY) };
}

/** `target` plus whole turns, as close as possible to `ref`, so a turn never takes the long way round. Pure. */
export function nearestTurn(target: number, ref: number): number {
  const tau = Math.PI * 2;
  return target + tau * Math.round((ref - target) / tau);
}

export function unionRect(rects: (StageRect | null | undefined)[]): StageRect | null {
  const rs = rects.filter((r): r is StageRect => !!r && r.w > 0 && r.h > 0);
  if (!rs.length) return null;
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Camera for framing a world-space box: orbit `yaw`/`pitch` degrees around its center at the
 * distance where its height fills `fill` of the view. Pure.
 */
export function frameCamera(center: Vec3, height: number, fill: number, yawDeg: number, pitchDeg: number): { pos: Vec3; target: Vec3 } {
  const d = Math.max(0.3, height / (Math.max(0.05, fill) * 2 * FOV_TAN));
  const yaw = (yawDeg * Math.PI) / 180, pitch = (pitchDeg * Math.PI) / 180;
  const pos: Vec3 = [
    center[0] + d * Math.cos(pitch) * Math.sin(yaw),
    center[1] + d * Math.sin(pitch),
    center[2] + d * Math.cos(pitch) * Math.cos(yaw),
  ];
  return { pos, target: center };
}

export async function bootScene(host: HTMLElement | null, opts: BootOptions = {}): Promise<SceneController> {
  const stage = host ? await createStage(host, { background: null }) : null;
  stage?.setLighting("lava");                    // warm key light and an orange glow from behind: Halloween
  const rt = createRuntime({
    serverUrl: opts.serverUrl ?? "/api",
    features: opts.features ?? {},
    ...(stage ? { stage } : {}),
    ...(opts.transports ? { transports: opts.transports } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.textOnlyMs ? { textOnlyMs: opts.textOnlyMs } : {}),
  });
  const obj = await rt.addObject(OBJECT_ID);
  const meshes = obj.parts;
  const render = obj.render;
  let rotationY = 0;
  let rotGoal = 0;                               // rotationY plus whole turns: what the stage eases to
  let facing: number | null = null;              // a walking heading that overrides rotationY
  let view: FocusViewId = "front";
  let camTarget: Vec3 = [0, 0.9, 0];             // the stage's home look-at point
  let viewCam: { pos: Vec3; target: Vec3 } | null = null;
  let camZoom = 1;
  const reduced = () => !!opts.reducedMotion?.();
  const applyRotation = (instant = false) => {
    const goal = facing === null ? rotGoal : nearestTurn(facing, rotGoal);
    stage?.setObjectRotationY(OBJECT_ID, goal, { instant: instant || reduced() });
  };

  const regionBounds = (region: RegionId): StageRect | null =>
    unionRect(meshesOf(region, meshes).map((m) => render.getPartScreenBounds?.(m) ?? null));

  /** Camera goal for a view, measured from the model as it stands at the view's rotation. */
  const cameraFor = (v: FocusViewId): { pos: Vec3; target: Vec3 } | null => {
    const fv = FOCUS_VIEWS[v];
    if (!stage || !fv.frame) return null;
    const f = fv.frame;
    const want = f.side === "r" ? meshesOf(f.region, meshes).filter((m) => m.endsWith("__r"))
      : f.side === "l" ? meshesOf(f.region, meshes).filter((m) => !m.endsWith("__r"))
      : meshesOf(f.region, meshes);
    // Measure from the home camera at the view's rotation, then put everything back (same frame,
    // nothing is drawn in between).
    const saved = stage.context().camera.position.toArray() as Vec3;
    stage.resetCamera({ instant: true });
    stage.setObjectRotationY(OBJECT_ID, fv.rotationY, { instant: true });
    const r = unionRect(want.map((m) => render.getPartScreenBounds?.(m) ?? null));
    const a = r ? stage.toWorld(r.x, r.y + r.h, 0) : null;
    const b = r ? stage.toWorld(r.x + r.w, r.y, 0) : null;
    stage.setObjectRotationY(OBJECT_ID, rotGoal, { instant: true });
    stage.setCamera(saved, camTarget, { instant: true });
    if (!a || !b) return null;
    const center: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0];
    const height = Math.max(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0]) * 0.75);
    return frameCamera(center, height, f.fill, f.yaw, f.pitch);
  };

  // Where he stands. While parts are popped out he steps left (k) so the tray beside him stays on
  // the stage; zoom (z) scales his slot; walking and zooming at a point move him (fx, fy).
  const out = new Set<AnatomyPartId>();
  const place: Placement = { ...HOME_PLACEMENT };
  const size = () => ({ w: stage?.element.clientWidth || 1, h: stage?.element.clientHeight || 1 });
  const applySlot = () => {
    if (!stage) return;
    const { w, h } = size();
    stage.setSlots({ [OBJECT_ID]: placedSlot(w, h, place) });
  };
  type Keys = keyof Placement;
  let tween: { raf: number; resolve: (ok: boolean) => void } | null = null;
  const cancelTween = () => {
    if (!tween) return;
    cancelAnimationFrame(tween.raf);
    const done = tween.resolve;
    tween = null;
    done(false);
  };
  /** Ease the given placement keys to their goals; a newer tween interrupts this one. */
  const tweenTo = (goal: Partial<Placement>, ms: number, ease: (t: number) => number = (t) => 1 - (1 - t) ** 3): Promise<boolean> => {
    cancelTween();
    const keys = Object.keys(goal) as Keys[];
    if (!stage || ms <= 0 || reduced()) { for (const k of keys) place[k] = goal[k]!; applySlot(); return Promise.resolve(true); }
    const from = { ...place }, t0 = performance.now();
    return new Promise<boolean>((resolve) => {
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms), e = ease(k);
        for (const key of keys) place[key] = from[key] + (goal[key]! - from[key]) * e;
        applySlot();
        if (k < 1) tween!.raf = requestAnimationFrame(step);
        else { tween = null; resolve(true); }
      };
      tween = { raf: requestAnimationFrame(step), resolve };
    });
  };
  const placeForTray = () => {
    const goal = out.size ? 1 : 0;
    if (goal !== place.k) void tweenTo({ k: goal }, 450);
  };
  const isFree = () => !FOCUS_VIEWS[view].frame;

  const ctl: SceneController = {
    rt, obj, stage, meshes,
    get rotationY() { return rotationY; },
    get zoom() { return isFree() ? place.z : camZoom; },
    get freeView() { return isFree(); },
    highlightRegion(region) {
      render.clearHighlights();
      if (region) for (const m of meshesOf(region, meshes)) obj.highlight(m, true);
    },
    setLayer(mode) {
      const table = LAYER_OPACITY[mode];
      for (const m of meshes) render.setPartOpacity?.(m, table[layerCategoryOf(m)]);
    },
    detach(part, slot) {
      const m = detachMeshOf(part, meshes);
      if (!m || !render.detach) return false;
      render.detach(m, { slot, ...(opts.reducedMotion?.() ? { instant: true } : {}) });
      const ok = render.isDetached?.(m) ?? true;
      if (ok) { out.add(part); placeForTray(); }
      return ok;
    },
    attach(part) {
      const m = detachMeshOf(part, meshes);
      if (m) render.attach?.(m);
      out.delete(part);
      placeForTray();
    },
    showView(v, o = {}) {
      view = v;
      const fv = FOCUS_VIEWS[v];
      facing = null;
      camZoom = 1;
      const instant = !!o.instant || reduced();
      // Full views keep where he walked to but drop the zoom; close-ups measure him at home size.
      const k = out.size ? 1 : 0;
      if (fv.frame) { cancelTween(); Object.assign(place, { k, z: 1, fx: 0, fy: 0 }); applySlot(); }
      else void tweenTo({ k, z: 1, fy: 0, fx: clamp(place.fx, -WALK_RANGE, WALK_RANGE) }, instant ? 0 : 420);
      const cam = cameraFor(v);
      viewCam = cam;
      rotationY = fv.rotationY;
      rotGoal = nearestTurn(rotationY, rotGoal);
      applyRotation(instant);
      if (cam) { stage?.setCamera(cam.pos, cam.target, { instant }); camTarget = cam.target; }
      else { stage?.resetCamera({ instant }); camTarget = [0, 0.9, 0]; }
    },
    rotate(radians, o = {}) {
      rotationY = radians;
      rotGoal = nearestTurn(radians, rotGoal);
      applyRotation(!!o.instant);
    },
    zoomAt(factor, focal) {
      if (!stage) return;
      if (!isFree() && viewCam) {
        camZoom = clamp(camZoom * factor, 0.5, 3);
        const { pos, target } = viewCam;
        const p: Vec3 = [0, 1, 2].map((i) => target[i]! + (pos[i]! - target[i]!) / camZoom) as Vec3;
        stage.setCamera(p, target, { instant: true });
        return;
      }
      const { w, h } = size();
      const next = zoomPlacement(place, factor, w, h, focal);
      if (next === place) return;
      Object.assign(place, next);
      applySlot();
    },
    offsetX: () => place.fx,
    slideTo(fx, ms) { return tweenTo({ fx: clamp(fx, -WALK_RANGE, WALK_RANGE) }, ms, (t) => t); },
    stopSlide: cancelTween,
    face(radians) { facing = radians; applyRotation(); },
    regionBounds,
    async dispose() {
      resizeObserver?.disconnect();
      if (reframeTimer) clearTimeout(reframeTimer);
      cancelTween();
      await rt.dispose();
      stage?.dispose();
    },
  };
  // Re-frame the current view when the stage changes size (slots rescale the model).
  let reframeTimer: ReturnType<typeof setTimeout> | null = null;
  const resizeObserver = host && typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => {
      if (reframeTimer) clearTimeout(reframeTimer);
      reframeTimer = setTimeout(() => { reframeTimer = null; if (!isFree()) ctl.showView(view, { instant: true }); else applySlot(); }, 120);
    })
    : null;
  if (host) resizeObserver?.observe(host);
  return ctl;
}
