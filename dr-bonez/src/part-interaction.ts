// Tap to select, hold a part and drag it away to tear it out, drag to spin, scroll or pinch to
// zoom, and the anatomy effects (highlight, detach, attach, layers, views) applied to the model.
import type { ObjectHandle } from "@inob/runtime";
import {
  FOCUS_VIEWS, LINES, PARTS, factsOf, isPartId, labelOf, regionOf,
  type AnatomyPartId, type RegionId,
} from "./bone-catalog.ts";
import type { AnatomyEffect, AnatomyStore } from "./anatomy-store.ts";
import type { SceneController } from "./scene-controller.ts";

/** How far a held part must be dragged before dropping it tears it out. */
export const DETACH_DRAG_PX = 80;
/** Hold a part this long (without moving) to grab it. */
export const LONG_PRESS_MS = 420;
/** Movement that turns a press into a turning drag. */
export const MOVE_SLOP_PX = 8;
/** Radians of spin per pixel of horizontal drag. */
export const SPIN_PER_PX = 0.012;
export const WHEEL_TURN_PER_PX = 0.006;
/** Zoom factor per wheel pixel (exponential, so in and out feel the same). */
export const WHEEL_ZOOM_PER_PX = 0.0018;
const GESTURES = ["Point", "Wave", "Nod"] as const;

export interface InteractionDeps {
  store: AnatomyStore;
  scene: Pick<SceneController, "highlightRegion" | "setLayer" | "detach" | "attach" | "showView" | "rotate" | "rotationY" | "zoomAt" | "rt" | "stage">;
  /** The user started touching, dragging, or scrolling the stage. */
  onGesture?: () => void;
  obj: Pick<ObjectHandle, "say" | "play" | "playSound" | "id">;
  /** Quiz first: returns true when the part was taken as a quiz answer. */
  quizAnswer?: (part: AnatomyPartId) => boolean;
  setSource?: (source: string) => void;
  setCallouts?: (view: keyof typeof FOCUS_VIEWS) => void;
  /** A region was selected. */
  onSelect?: (region: RegionId) => void;
  /**
   * Let the AI explain a selected region in Dr. Bonez's words. Resolves false when it could not
   * (AI off, no brain, failure), and the canned fact is spoken instead. Omit for canned facts only.
   */
  explain?: (region: RegionId) => Promise<boolean>;
}

export interface PartInteraction {
  /** Select a region as if it was clicked: highlight, gesture, rattle, and a fact. */
  select(region: RegionId): void;
  toggleDetach(part: AnatomyPartId): void;
  dispose(): void;
}

export function createPartInteraction(d: InteractionDeps): PartInteraction {
  const factIdx = new Map<RegionId, number>();
  let gestureIdx = 0;

  const cannedFact = (region: RegionId) => {
    const facts = factsOf(region);
    const i = factIdx.get(region) ?? 0;
    factIdx.set(region, i + 1);
    d.setSource?.("Fact");
    void d.obj.say(facts[i % facts.length]!);
  };
  /** The AI explains the part from the catalog facts; the canned fact is the offline fallback. */
  const speakFact = (region: RegionId) => {
    if (!d.explain) { cannedFact(region); return; }
    void d.explain(region).then((ok) => { if (!ok) cannedFact(region); });
  };

  const select = (region: RegionId) => {
    if (isPartId(region) && d.quizAnswer?.(region)) return;
    if (isPartId(region)) d.store.dispatch({ type: "SELECT_PART", part: region });
    else d.scene.highlightRegion(region);
    d.obj.play(GESTURES[gestureIdx++ % GESTURES.length]!);
    d.obj.playSound("rattle", { volume: 0.6 });
    speakFact(region);
    d.onSelect?.(region);
  };

  const toggleDetach = (part: AnatomyPartId) => {
    const out = d.store.state.detached.includes(part);
    d.store.dispatch({ type: out ? "ATTACH_PART" : "DETACH_PART", part });
  };

  const apply = (e: AnatomyEffect) => {
    switch (e.type) {
      case "highlight": d.scene.highlightRegion(e.part); break;
      case "detach":
        if (d.scene.detach(e.part, e.slot)) {
          d.obj.playSound("detach");
          d.setSource?.("Fact");
          void d.obj.say(PARTS[e.part].detachQuip);
        } else {
          d.setSource?.("Fact");
          void d.obj.say(`Hehehe, my ${PARTS[e.part].label.toLowerCase()} is stuck on tight!`);
        }
        break;
      case "attach": d.scene.attach(e.part); d.obj.playSound("attach"); break;
      case "attach_all":
        for (const p of e.parts) d.scene.attach(p);
        d.obj.playSound("attach");
        d.setSource?.("Fact");
        void d.obj.say(LINES.allBack);
        break;
      case "layer": d.scene.setLayer(e.mode); if (e.mode !== "all") d.obj.playSound("xray"); break;
      case "view":
        d.scene.showView(e.view);
        d.setCallouts?.(e.view);
        break;
      case "rotate": d.scene.rotate(e.radians); break;
      default: break;
    }
  };
  const unsub = d.store.subscribe((_s, effects) => effects.forEach(apply));

  // ---- pointer gestures ----
  // tap a part: select it | hold a part, drag it away, drop: tear it out | drag: turn him
  // mouse wheel / trackpad pinch / two-finger pinch: zoom | sideways scroll or Shift+wheel: turn
  const el = d.scene.stage?.element;
  type Mode = "idle" | "press" | "turn" | "grab" | "pinch";
  let mode: Mode = "idle";
  let down: { x: number; y: number; region: RegionId | null; rot: number; id: number } | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let ghost: HTMLElement | null = null;
  let clicked: { region: RegionId | null; at: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  const offClick = d.scene.rt.on("click", (c) => {
    if (c.objectId !== d.obj.id) return;
    clicked = { region: regionOf(c.part), at: performance.now() };
  });
  const local = (e: { clientX: number; clientY: number }) => { const r = el!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const clearHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null; };
  const dropGhost = () => { ghost?.remove(); ghost = null; };
  const showGhost = (part: AnatomyPartId, p: { x: number; y: number }, dist: number) => {
    if (!ghost) {
      ghost = el!.ownerDocument.createElement("div");
      ghost.className = "bonez-ghost";
      ghost.setAttribute("aria-hidden", "true");
      el!.appendChild(ghost);
    }
    const ready = dist >= DETACH_DRAG_PX;
    ghost.textContent = d.store.state.detached.includes(part) ? `${labelOf(part)} (already out)` : ready ? `Drop to tear out the ${labelOf(part)}!` : `Drag the ${labelOf(part)} away...`;
    ghost.classList.toggle("is-ready", ready);
    ghost.style.transform = `translate(${Math.round(p.x + 14)}px, ${Math.round(p.y - 10)}px)`;
  };
  const resetGesture = () => {
    clearHold();
    dropGhost();
    if (mode === "grab") d.scene.highlightRegion(d.store.state.selectedPart);
    mode = "idle";
    down = null;
  };
  const pinchSpan = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : null;
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // only presses on the 3D canvas; buttons on the stage (Stop Quiz) keep their own clicks
    if ((e.target as Element | null)?.tagName !== "CANVAS") return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    d.onGesture?.();
    // The stage's own pointerdown (on the canvas) fires first and reports what was hit.
    const hit = clicked && performance.now() - clicked.at < 50 ? clicked.region : null;
    clicked = null;
    if (pointers.size >= 2) {                      // second finger: pinch zoom replaces whatever started
      resetGesture();
      mode = "pinch";
      pinchDist = pinchSpan()?.dist ?? 0;
      return;
    }
    try { el!.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    down = { ...p, region: hit, rot: d.scene.rotationY, id: e.pointerId };
    mode = "press";
    if (hit && isPartId(hit) && !d.store.state.detached.includes(hit)) {
      const part = hit;
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (mode !== "press" || !down) return;
        mode = "grab";
        d.scene.highlightRegion(part);
        d.obj.playSound("rattle", { volume: 0.35 });
        (globalThis.navigator as Navigator | undefined)?.vibrate?.(25);
        showGhost(part, down, 0);
      }, LONG_PRESS_MS);
    }
  };
  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (mode === "pinch") {
      const s = pinchSpan();
      if (s && pinchDist > 0 && s.dist > 0) { d.scene.zoomAt(s.dist / pinchDist, s.mid); pinchDist = s.dist; }
      return;
    }
    if (!down || e.pointerId !== down.id) return;
    const dx = p.x - down.x, dy = p.y - down.y;
    const dist = Math.hypot(dx, dy);
    if (mode === "press" && dist > MOVE_SLOP_PX) { clearHold(); mode = "turn"; }
    if (mode === "turn") d.store.dispatch({ type: "SET_ROTATION", radians: down.rot + dx * SPIN_PER_PX });
    else if (mode === "grab" && down.region && isPartId(down.region)) showGhost(down.region, p, dist);
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (mode === "pinch") { if (pointers.size < 2) resetGesture(); return; }
    if (!down || e.pointerId !== down.id) return;
    const p = local(e);
    const dist = Math.hypot(p.x - down.x, p.y - down.y);
    const region = down.region;
    const was = mode;
    resetGesture();
    if (was === "press" && region) { select(region); return; }
    if (was === "grab" && region && isPartId(region) && dist >= DETACH_DRAG_PX && !d.store.state.detached.includes(region)) {
      d.store.dispatch({ type: "DETACH_PART", part: region });
    }
  };
  const onCancel = (e: PointerEvent) => { pointers.delete(e.pointerId); resetGesture(); };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    d.onGesture?.();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.ctrlKey) { d.scene.zoomAt(Math.exp(-dy * 0.01), local(e)); return; }        // trackpad pinch
    if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
      const turn = (e.shiftKey && !dx ? dy : dx) * WHEEL_TURN_PER_PX;
      d.store.dispatch({ type: "SET_ROTATION", radians: d.store.state.rotationY + turn });
      return;
    }
    d.scene.zoomAt(Math.exp(-Math.max(-120, Math.min(120, dy)) * WHEEL_ZOOM_PER_PX), local(e));
  };
  el?.addEventListener("pointerdown", onDown);
  el?.addEventListener("pointermove", onMove);
  el?.addEventListener("wheel", onWheel, { passive: false });
  globalThis.addEventListener?.("pointerup", onUp);
  globalThis.addEventListener?.("pointercancel", onCancel);

  return {
    select,
    toggleDetach,
    dispose() {
      unsub(); offClick(); resetGesture();
      el?.removeEventListener("pointerdown", onDown);
      el?.removeEventListener("pointermove", onMove);
      el?.removeEventListener("wheel", onWheel);
      globalThis.removeEventListener?.("pointerup", onUp);
      globalThis.removeEventListener?.("pointercancel", onCancel);
    },
  };
}
