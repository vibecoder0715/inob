// Minimal shared stage: one three.js renderer for 3D objects, one PixiJS layer for 2D objects,
// slot layout for several objects, click picking, resize, and a freeze switch for pause.
import * as THREE from "three";
import { Application, Container } from "pixi.js";
import type { PickResult, RenderAdapter, StageContext, StageRect } from "./render-adapter.js";
import { layoutSlots, toNormalized, toPixels } from "./geometry.js";

export interface StageOptions {
  background?: string | null;          // CSS color, or null for transparent
  enable2d?: boolean;                  // create the PixiJS layer (default true)
  cameraZ?: number;
}

export interface StageClick { objectId: string; x: number; y: number; pick: PickResult }

export interface Stage {
  context(): StageContext;
  attachObject(id: string, render: RenderAdapter): void;
  detachObject(id: string): void;
  /** Override automatic slots: rects in Stage_Pixels by object id. */
  setSlots(slots: Record<string, StageRect> | null): void;
  setFrozen(frozen: boolean): void;
  onClick(fn: (c: StageClick) => void): () => void;
  toPixels(nx: number, ny: number): { x: number; y: number };
  toNormalized(px: number, py: number): { x: number; y: number };
  readonly element: HTMLElement;
  dispose(): void;
}

export async function createStage(host: HTMLElement, opts: StageOptions = {}): Promise<Stage> {
  host.style.position ||= "relative";
  const size = () => ({ w: host.clientWidth || 1, h: host.clientHeight || 1 });

  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: opts.background === null });
  gl.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  gl.outputColorSpace = THREE.SRGBColorSpace;
  Object.assign(gl.domElement.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  host.appendChild(gl.domElement);

  const scene = new THREE.Scene();
  if (opts.background !== null) scene.background = new THREE.Color(opts.background ?? "#15121c");
  scene.add(new THREE.HemisphereLight(0xffffff, 0x302040, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(0, 1.1, opts.cameraZ ?? 5);
  camera.lookAt(0, 0.9, 0);

  let app: Application | null = null;
  let layer2d: Container | null = null;
  if (opts.enable2d ?? true) {
    app = new Application();
    await app.init({ backgroundAlpha: 0, resizeTo: host, antialias: true, autoDensity: true, resolution: Math.min(2, globalThis.devicePixelRatio || 1) });
    Object.assign(app.canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
    host.appendChild(app.canvas);
    layer2d = new Container();
    app.stage.addChild(layer2d);
    app.ticker.stop();
  }

  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const ctx: StageContext = { scene, camera, layer2d, size, reducedMotion: () => !!reduced?.matches };
  const objects = new Map<string, RenderAdapter>();
  let manualSlots: Record<string, StageRect> | null = null;
  let frozen = false;
  const clickFns = new Set<(c: StageClick) => void>();

  const relayout = () => {
    const ids = [...objects.keys()];
    const auto = layoutSlots(ids.length, size());
    ids.forEach((id, i) => objects.get(id)!.place(manualSlots?.[id] ?? auto[i]!));
  };
  const resize = () => {
    const { w, h } = size();
    gl.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    app?.renderer.resize(w, h);
    relayout();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let last = performance.now();
  let raf = 0;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (frozen) return;                         // keep the last frame while paused
    for (const r of objects.values()) r.update(dt);
    gl.render(scene, camera);
    app?.render();
  };
  raf = requestAnimationFrame(frame);

  const onPointer = (ev: PointerEvent) => {
    const rect = host.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    for (const [objectId, r] of objects) {
      const pick = r.pick(x, y);
      if (pick.hit) { for (const fn of clickFns) fn({ objectId, x, y, pick }); return; }
    }
  };
  gl.domElement.addEventListener("pointerdown", onPointer);

  return {
    element: host,
    context: () => ctx,
    attachObject(id, render) { objects.set(id, render); relayout(); },
    detachObject(id) { objects.delete(id); relayout(); },
    setSlots(slots) { manualSlots = slots; relayout(); },
    setFrozen(f) { frozen = f; if (!f) last = performance.now(); },
    onClick(fn) { clickFns.add(fn); return () => clickFns.delete(fn); },
    toPixels: (nx, ny) => toPixels(nx, ny, size()),
    toNormalized: (px, py) => toNormalized(px, py, size()),
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      gl.domElement.removeEventListener("pointerdown", onPointer);
      for (const r of objects.values()) r.dispose();
      objects.clear();
      gl.dispose();
      gl.domElement.remove();
      app?.destroy(true);
    },
  };
}
