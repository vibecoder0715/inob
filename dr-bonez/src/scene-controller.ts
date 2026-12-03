// Boots the stage and the runtime, loads Dr. Bonez, and turns anatomy effects into model calls:
// group highlights, layer opacity, focus-view camera moves, rotation, and loose parts.
// His whole body always stays inside the safe area of the screen (stage-fit.ts), on PC and phone.
// Loose parts live in world space where the student dropped them; they can be dragged again,
// dropped back on him, or flown back by him. Without a host element it runs headless (tests).
import { createRuntime, type Features, type ObjectHandle, type Runtime, type RuntimeOptions } from "@inob/runtime";
import { createStage, type Stage, type StageRect, type Vec3 } from "@inob/adapters/render";
import {
  FOCUS_VIEWS, detachMeshOf, grabMeshOf, layerCategoryOf, meshesOf,
  type AnatomyPartId, type FocusViewId, type LayerCategory, type RegionId,
} from "./bone-catalog.ts";
import type { LayerMode } from "./anatomy-store.ts";
import {
  HOME_PLACEMENT, fitPlacement, inRect, keepInside, safeRect, slotFor, spotBeside, zoomAround,
  type Insets, type Placement,
} from "./stage-fit.ts";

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
  /** Store effect: the part is out. Keeps it where the student dropped it, or flies it beside him. */
  detach(part: AnatomyPartId, slot: number): boolean;
  /** Store effect: the part goes back. It flies back to its place on him and snaps in. */
  attach(part: AnatomyPartId): void;
  /** Take a part out of his body right where it is (the student grabbed it). */
  pickUp(part: AnatomyPartId, hitMesh?: string | null): boolean;
  /** Center a loose part on a stage point (kept on screen). */
  moveLoose(part: AnatomyPartId, x: number, y: number): void;
  /** The loose part under a stage point, top-most first. */
  looseAt(x: number, y: number): AnatomyPartId | null;
  isLoose(part: AnatomyPartId): boolean;
  /** Screen center of a loose part, or null. */
  looseCenter(part: AnatomyPartId): { x: number; y: number } | null;
  /** Out only for his explanation: he puts it back by himself. */
  isTemporary(part: AnatomyPartId): boolean;
  /** Make a temporary part stay out (the student took it). */
  keep(part: AnatomyPartId): void;
  /** True when a stage point is over his body. */
  overBody(x: number, y: number): boolean;
  /** Fly a loose part back to its place on him and snap it in. */
  putBack(part: AnatomyPartId, ms?: number): Promise<void>;
  /** He takes a part out and holds it beside him to explain it (false when he cannot right now). */
  present(part: AnatomyPartId): boolean;
  /** Move the camera and turn the skeleton for a focus view. */
  showView(view: FocusViewId, opts?: { instant?: boolean }): void;
  /** Turn the skeleton (radians); the current view's framing is kept. */
  rotate(radians: number, opts?: { instant?: boolean }): void;
  readonly rotationY: number;
  /** Bigger (factor > 1) or smaller around a stage point, never past the screen; close-ups move the camera. */
  zoomAt(factor: number, focal?: { x: number; y: number } | null): void;
  readonly zoom: number;
  /** His horizontal offset from home, as a share of the safe width. */
  offsetX(): number;
  /** How far he can walk each way right now without leaving the screen. */
  walkRange(): [number, number];
  /** Slide him to offset `fx` over `ms` (linear, for walking). Resolves false when interrupted. */
  slideTo(fx: number, ms: number): Promise<boolean>;
  stopSlide(): void;
  /** Face an absolute heading while walking (radians, +PI/2 = stage right), or null for the view's rotation. */
  face(radians: number | null): void;
  /** True in views without a camera close-up (front and back), where he can walk around. */
  readonly freeView: boolean;
  /** The parts of the screen covered by UI (dock, bars); he stays out of them. */
  setInsets(fn: () => Insets): void;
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

/** The bits of three.js scene objects this file touches (no direct three import in app code). */
interface V3 { x: number; y: number; z: number; set(x: number, y: number, z: number): V3; copy(v: V3): V3; clone(): V3 }
interface Obj3D {
  name: string; position: V3; parent: Obj3D | null;
  getWorldPosition(target: V3): V3; localToWorld(v: V3): V3; worldToLocal(v: V3): V3;
  attach(o: Obj3D): Obj3D; getObjectByName(name: string): Obj3D | undefined;
}
interface Loose { mesh: string; o: Obj3D; home: V3; temp: boolean; anim: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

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
  const scene3 = stage ? (stage.context().scene as unknown as Obj3D) : null;
  const root = (render as unknown as { root?: Obj3D }).root ?? null;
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
  const isFree = () => !FOCUS_VIEWS[view].frame;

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

  // ---- where he stands: always fully inside the safe area ----
  let insets: () => Insets = () => ({ top: 8, right: 8, bottom: 8, left: 8 });
  const size = () => ({ w: stage?.element.clientWidth || 1, h: stage?.element.clientHeight || 1 });
  const safe = () => { const { w, h } = size(); return safeRect(w, h, insets()); };
  let place: Placement = { ...HOME_PLACEMENT };
  const applySlot = () => {
    if (!stage) return;
    const s = safe();
    place = fitPlacement(place, s);
    stage.setSlots({ [OBJECT_ID]: slotFor(place, s) });
  };
  let tween: { raf: number; resolve: (ok: boolean) => void } | null = null;
  const cancelTween = () => {
    if (!tween) return;
    cancelAnimationFrame(tween.raf);
    const done = tween.resolve;
    tween = null;
    done(false);
  };
  /** Ease placement keys to their goals; a newer tween interrupts this one. */
  const tweenTo = (goal: Partial<Placement>, ms: number, ease: (t: number) => number = easeOut): Promise<boolean> => {
    cancelTween();
    const keys = Object.keys(goal) as (keyof Placement)[];
    if (!stage || ms <= 0 || reduced()) { place = { ...place, ...goal }; applySlot(); return Promise.resolve(true); }
    const from = { ...place }, t0 = performance.now();
    return new Promise<boolean>((resolve) => {
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms), e = ease(k);
        const next = { ...place };
        for (const key of keys) next[key] = from[key] + (goal[key]! - from[key]) * e;
        place = next;
        applySlot();
        if (k < 1) tween!.raf = requestAnimationFrame(step);
        else { tween = null; resolve(true); }
      };
      tween = { raf: requestAnimationFrame(step), resolve };
    });
  };
  const walkRange = (): [number, number] => {
    const s = safe();
    return [fitPlacement({ ...place, fx: -10 }, s).fx, fitPlacement({ ...place, fx: 10 }, s).fx];
  };

  // ---- loose parts: out of his body, in world space, where they were dropped ----
  const loose = new Map<AnatomyPartId, Loose>();
  const boundsOfLoose = (l: Loose) => render.getPartScreenBounds?.(l.mesh) ?? null;
  const stopAnim = (l: Loose) => { if (l.anim) cancelAnimationFrame(l.anim); l.anim = 0; };
  /** World point under a stage pixel, at the depth of `o`. */
  const worldAt = (o: Obj3D, x: number, y: number): V3 | null => {
    const p = stage?.toWorld(x, y, o.position.z);
    return p ? o.position.clone().set(p[0], p[1], p[2]) : null;
  };
  /** Where `o` must be so its on-screen center sits at (x, y). */
  const positionFor = (l: Loose, x: number, y: number): V3 | null => {
    const b = boundsOfLoose(l);
    const target = worldAt(l.o, x, y);
    if (!target) return null;
    if (!b) return target;
    const now = worldAt(l.o, b.x + b.w / 2, b.y + b.h / 2);
    if (!now) return target;
    return l.o.position.clone().set(l.o.position.x + target.x - now.x, l.o.position.y + target.y - now.y, l.o.position.z);
  };
  const onScreen = (l: Loose, x: number, y: number) => {
    const b = boundsOfLoose(l);
    return keepInside({ x, y }, Math.min(b?.w ?? 60, safe().w * 0.8), Math.min(b?.h ?? 60, safe().h * 0.8), safe());
  };
  /** Animate a loose part's world position to `to` (or jump when reduced motion). */
  const fly = (l: Loose, to: V3, ms: number): Promise<void> => {
    stopAnim(l);
    if (ms <= 0 || reduced()) { l.o.position.copy(to); return Promise.resolve(); }
    const from = l.o.position.clone(), t0 = performance.now();
    return new Promise<void>((resolve) => {
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms), e = easeOut(k);
        l.o.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + Math.sin(k * Math.PI) * 0.04, from.z + (to.z - from.z) * e);
        if (k < 1) l.anim = requestAnimationFrame(step);
        else { l.anim = 0; resolve(); }
      };
      l.anim = requestAnimationFrame(step);
    });
  };
  const flyToScreen = (l: Loose, x: number, y: number, ms: number): Promise<void> => {
    const p = onScreen(l, x, y);
    const to = positionFor(l, p.x, p.y);
    return to ? fly(l, to, ms) : Promise.resolve();
  };
  const pickUp = (part: AnatomyPartId, hit?: string | null): boolean => {
    const ex = loose.get(part);
    if (ex) { stopAnim(ex); return true; }
    if (!scene3 || !root || !render.detach) return false;
    const mesh = grabMeshOf(part, hit ?? null, meshes);
    const o = mesh ? scene3.getObjectByName(mesh) : undefined;
    if (!mesh || !o) return false;
    const world = o.getWorldPosition(o.position.clone());
    const home = root.worldToLocal(world.clone());
    render.detach(mesh, { instant: true });
    if (!(render.isDetached?.(mesh) ?? true)) return false;
    scene3.attach(o);                            // keep its world transform; it no longer follows him
    o.position.copy(world);
    loose.set(part, { mesh, o, home, temp: false, anim: 0 });
    return true;
  };
  const putBack = async (part: AnatomyPartId, ms = 420): Promise<void> => {
    const l = loose.get(part);
    if (!l || !root) return;
    l.temp = false;
    const to = root.localToWorld(l.home.clone());
    await fly(l, to, ms);
    if (loose.get(part) !== l || l.anim) return;  // grabbed again mid-flight
    render.attach?.(l.mesh);
    loose.delete(part);
  };
  /** Where a part goes when it comes out without being dragged: beside him, on the roomier side. */
  const besideHim = (slot: number, nearHead: boolean) => {
    const body = render.getScreenBounds() ?? { x: size().w / 2 - 60, y: size().h * 0.2, w: 120, h: size().h * 0.6 };
    if (!nearHead) return spotBeside(body, slot, safe());
    const p = spotBeside(body, 0, safe());
    return { x: p.x, y: body.y + body.h * 0.32 };
  };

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
      const l = loose.get(part);
      if (l) { l.temp = false; return true; }    // already out where the student (or he) put it
      if (!pickUp(part)) return false;
      const p = besideHim(slot, false);
      void flyToScreen(loose.get(part)!, p.x, p.y, 450);
      return true;
    },
    attach(part) {
      if (loose.has(part)) { void putBack(part); return; }
      const m = detachMeshOf(part, meshes);
      if (m && render.isDetached?.(m)) render.attach?.(m);
    },
    pickUp,
    moveLoose(part, x, y) {
      const l = loose.get(part);
      if (!l) return;
      stopAnim(l);
      const p = onScreen(l, x, y);
      const to = positionFor(l, p.x, p.y);
      if (to) l.o.position.copy(to);
    },
    looseAt(x, y) {
      const list = [...loose.entries()].reverse();
      for (const [part, l] of list) if (inRect(boundsOfLoose(l), x, y, 10)) return part;
      return null;
    },
    isLoose: (part) => loose.has(part),
    looseCenter(part) {
      const l = loose.get(part);
      const b = l ? boundsOfLoose(l) : null;
      return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
    },
    isTemporary: (part) => !!loose.get(part)?.temp,
    keep(part) { const l = loose.get(part); if (l) l.temp = false; },
    overBody(x, y) { return inRect(render.getScreenBounds(), x, y, 6); },
    putBack,
    present(part) {
      if (!stage || loose.has(part) || !isFree()) return false;
      if (!pickUp(part)) return false;
      const l = loose.get(part)!;
      l.temp = true;
      const p = besideHim(0, true);
      void flyToScreen(l, p.x, p.y, 520);
      return true;
    },
    showView(v, o = {}) {
      view = v;
      const fv = FOCUS_VIEWS[v];
      facing = null;
      camZoom = 1;
      const instant = !!o.instant || reduced();
      // Full views keep where he walked to but go back to home size; close-ups measure him at home.
      if (fv.frame) { cancelTween(); place = { ...HOME_PLACEMENT }; applySlot(); }
      else void tweenTo({ z: HOME_PLACEMENT.z, fy: HOME_PLACEMENT.fy }, instant ? 0 : 420);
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
      cancelTween();
      place = zoomAround(place, factor, safe(), focal);
      applySlot();
    },
    offsetX: () => place.fx,
    walkRange,
    slideTo(fx, ms) { const [lo, hi] = walkRange(); return tweenTo({ fx: clamp(fx, lo, hi) }, ms, (t) => t); },
    stopSlide: cancelTween,
    face(radians) { facing = radians; applyRotation(); },
    setInsets(fn) { insets = fn; applySlot(); },
    regionBounds,
    async dispose() {
      resizeObserver?.disconnect();
      if (reframeTimer) clearTimeout(reframeTimer);
      if (guard) clearInterval(guard);
      cancelTween();
      for (const l of loose.values()) stopAnim(l);
      await rt.dispose();
      stage?.dispose();
    },
  };

  // Re-fit on resize (phone rotation, window resize): he and every loose part stay on screen.
  let reframeTimer: ReturnType<typeof setTimeout> | null = null;
  const refit = () => {
    if (!isFree()) { ctl.showView(view, { instant: true }); return; }
    applySlot();
    for (const [part, l] of loose) {
      if (l.anim) continue;
      const b = boundsOfLoose(l);
      if (b) ctl.moveLoose(part, b.x + b.w / 2, b.y + b.h / 2);
    }
  };
  const resizeObserver = host && typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => {
      if (reframeTimer) clearTimeout(reframeTimer);
      reframeTimer = setTimeout(() => { reframeTimer = null; refit(); }, 120);
    })
    : null;
  if (host) resizeObserver?.observe(host);
  // Safety net, measured on the real model: feet poking under the dock lift him a little; a pose
  // poking past the screen edge (a big dance move) shrinks him a little.
  const guard = stage ? setInterval(() => {
    if (!isFree() || tween) return;
    const b = render.getScreenBounds();
    if (!b) return;
    const { w, h } = size(), s = safe();
    const under = b.y + b.h - (s.y + s.h);
    if (under > 1) { place = { ...place, fy: place.fy - (under + 2) / s.h }; applySlot(); }
    const edge = b.y <= 0.5 || b.x <= 0.5 || b.x + b.w >= w - 0.5 || b.y + b.h >= h - 0.5;
    if (edge && place.z > 0.5) { place = { ...place, z: place.z * 0.96 }; applySlot(); }
  }, 500) : null;
  applySlot();
  return ctl;
}
