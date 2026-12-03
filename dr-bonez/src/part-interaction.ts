// Pointer and touch control of Dr. Bonez, plus the anatomy effects applied to the model.
//   tap a part ............................ he explains it (sometimes he takes it out to show you)
//   hold a part 1 s, then drag ............ pull it out; it follows your finger
//   drop it anywhere ...................... it stays exactly there
//   drag a loose part ..................... move it again; drop it on him to put it back
//   drag (or hold < 1 s and drag) ......... turn him
//   wheel / pinch / two fingers ........... bigger or smaller (never off screen)
//   sideways scroll, Shift+wheel .......... turn him
import type { ObjectHandle } from "@inob/runtime";
import {
  FOCUS_VIEWS, LINES, PARTS, factsOf, isPartId, labelOf, regionOf,
  type AnatomyPartId, type RegionId,
} from "./bone-catalog.ts";
import type { AnatomyEffect, AnatomyStore } from "./anatomy-store.ts";
import type { SceneController } from "./scene-controller.ts";

/** Hold a part this long without moving to grab it; moving sooner turns him instead. */
export const LONG_PRESS_MS = 1000;
/** Movement that turns a press into a drag. */
export const MOVE_SLOP_PX = 8;
/** Radians of spin per pixel of horizontal drag. */
export const SPIN_PER_PX = 0.012;
export const WHEEL_TURN_PER_PX = 0.006;
/** Zoom factor per wheel pixel (exponential, so in and out feel the same). */
export const WHEEL_ZOOM_PER_PX = 0.0018;
/** He takes a bone out to show it on every Nth explanation. */
export const SHOW_EVERY = 2;
/** He holds a shown bone at least this long before putting it back. */
export const SHOW_MIN_MS = 3500;
const GESTURES = ["Point", "Wave", "Nod"] as const;

type SceneDeps = Pick<SceneController,
  | "highlightRegion" | "setLayer" | "detach" | "attach" | "showView" | "rotate" | "rotationY" | "zoomAt" | "rt" | "stage"
  | "pickUp" | "moveLoose" | "looseAt" | "looseCenter" | "isLoose" | "isTemporary" | "keep" | "overBody" | "putBack" | "present" | "freeView">;

export interface InteractionDeps {
  store: AnatomyStore;
  scene: SceneDeps;
  /** The user started touching, dragging, or scrolling the stage. */
  onGesture?: () => void;
  obj: Pick<ObjectHandle, "say" | "play" | "playSound" | "id" | "isSpeaking" | "isThinking">;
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
  /** He may take bones out to show them (false: never). */
  showAndTell?: () => boolean;
}

export interface PartInteraction {
  /** Select a region as if it was clicked: highlight, gesture, rattle, and a fact. */
  select(region: RegionId): void;
  toggleDetach(part: AnatomyPartId): void;
  dispose(): void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createPartInteraction(d: InteractionDeps): PartInteraction {
  const factIdx = new Map<RegionId, number>();
  let gestureIdx = 0;
  let explained = 0;

  const cannedFact = (region: RegionId): Promise<void> => {
    const facts = factsOf(region);
    const i = factIdx.get(region) ?? 0;
    factIdx.set(region, i + 1);
    d.setSource?.("Fact");
    return d.obj.say(facts[i % facts.length]!);
  };
  /** The AI explains the part from the catalog facts; the canned fact is the offline fallback. */
  const speakFact = async (region: RegionId): Promise<void> => {
    if (!d.explain) { await cannedFact(region); return; }
    if (!(await d.explain(region))) await cannedFact(region);
  };
  /** Resolves once he has stopped talking and thinking (capped at 30 s). */
  const quiet = async () => {
    const t0 = Date.now();
    await sleep(600);
    while ((d.obj.isSpeaking || d.obj.isThinking) && Date.now() - t0 < 30_000) await sleep(300);
  };

  /** Show-and-tell: he pulls the bone out, explains it, then puts it back (unless you took it). */
  const showWhileExplaining = (part: AnatomyPartId): boolean => {
    const cat = PARTS[part].category;
    if (cat !== "bone" && cat !== "joint") return false;
    if (!(d.showAndTell?.() ?? true) || d.store.state.quiz.active || d.store.state.detached.includes(part) || d.scene.isLoose(part)) return false;
    if (++explained % SHOW_EVERY !== 0 || !d.scene.present(part)) return false;
    d.obj.playSound("detach", { volume: 0.7 });
    const t0 = Date.now();
    void speakFact(part).then(quiet).then(async () => {
      const left = SHOW_MIN_MS - (Date.now() - t0);
      if (left > 0) await sleep(left);
      if (!d.scene.isTemporary(part) || grabbed === part) return;     // the student took it
      d.obj.play("Nod");
      await d.scene.putBack(part, 650);
      d.obj.playSound("attach", { volume: 0.8 });
    });
    return true;
  };

  const select = (region: RegionId) => {
    if (isPartId(region) && d.quizAnswer?.(region)) return;
    if (isPartId(region)) d.store.dispatch({ type: "SELECT_PART", part: region });
    else d.scene.highlightRegion(region);
    d.obj.play(GESTURES[gestureIdx++ % GESTURES.length]!);
    d.obj.playSound("rattle", { volume: 0.6 });
    if (!(isPartId(region) && showWhileExplaining(region))) void speakFact(region);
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
  const el = d.scene.stage?.element;
  type Mode = "idle" | "press-part" | "press-loose" | "turn" | "carry" | "pinch";
  let mode: Mode = "idle";
  let down: { x: number; y: number; region: RegionId | null; mesh: string | null; rot: number; id: number } | null = null;
  let grabbed: AnatomyPartId | null = null;
  let grabOffset = { x: 0, y: 0 };
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let ghost: HTMLElement | null = null;
  let clicked: { region: RegionId | null; mesh: string | null; at: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  const offClick = d.scene.rt.on("click", (c) => {
    if (c.objectId !== d.obj.id) return;
    clicked = { region: regionOf(c.part), mesh: c.part, at: performance.now() };
  });
  const local = (e: { clientX: number; clientY: number }) => { const r = el!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const clearHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null; };
  const dropGhost = () => { ghost?.remove(); ghost = null; el?.classList.remove("is-carrying"); };
  const showGhost = (text: string, p: { x: number; y: number }, ready = false) => {
    if (!ghost) {
      ghost = el!.ownerDocument.createElement("div");
      ghost.className = "bonez-ghost";
      ghost.setAttribute("aria-hidden", "true");
      el!.appendChild(ghost);
    }
    ghost.textContent = text;
    ghost.classList.toggle("is-ready", ready);
    ghost.style.transform = `translate(${Math.round(p.x + 18)}px, ${Math.round(p.y - 44)}px)`;
  };
  const carryHint = (part: AnatomyPartId, p: { x: number; y: number }) => {
    const back = d.scene.overBody(p.x, p.y);
    showGhost(back ? `Drop: put the ${labelOf(part)} back` : `Drop anywhere · on Dr. Bonez to put it back`, p, back);
  };
  /** Start carrying a part that is already loose (or was just pulled out) under the pointer. */
  const startCarry = (part: AnatomyPartId, p: { x: number; y: number }, center: { x: number; y: number }) => {
    clearHold();
    mode = "carry";
    grabbed = part;
    grabOffset = { x: center.x - p.x, y: center.y - p.y };
    el?.classList.add("is-carrying");
    d.scene.highlightRegion(part);
    carryHint(part, p);
  };
  const centerOfLoose = (part: AnatomyPartId, fallback: { x: number; y: number }) => d.scene.looseCenter(part) ?? fallback;
  const resetGesture = () => {
    clearHold();
    dropGhost();
    if (mode === "carry") d.scene.highlightRegion(d.store.state.selectedPart);
    mode = "idle";
    down = null;
    grabbed = null;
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
    const hit = clicked && performance.now() - clicked.at < 50 ? clicked : null;
    clicked = null;
    if (pointers.size >= 2) {                      // second finger: pinch zoom replaces whatever started
      if (mode === "carry" && grabbed) dropAt(grabbed, down ?? p);
      resetGesture();
      mode = "pinch";
      pinchDist = pinchSpan()?.dist ?? 0;
      return;
    }
    try { el!.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const looseHit = d.scene.looseAt(p.x, p.y);
    if (looseHit) {                                // a part lying around: drag it right away
      down = { ...p, region: looseHit, mesh: null, rot: d.scene.rotationY, id: e.pointerId };
      mode = "press-loose";
      return;
    }
    down = { ...p, region: hit?.region ?? null, mesh: hit?.mesh ?? null, rot: d.scene.rotationY, id: e.pointerId };
    mode = "press-part";
    const region = down.region;
    if (region && isPartId(region)) {
      const part = region;
      holdTimer = setTimeout(() => {               // held still for 1 s: pull it out
        holdTimer = null;
        if (mode !== "press-part" || !down) return;
        if (d.store.state.detached.includes(part) || !d.scene.pickUp(part, down.mesh)) {
          showGhost(d.store.state.detached.includes(part) ? `The ${labelOf(part)} is already out` : `The ${labelOf(part)} is stuck on tight!`, down);
          return;
        }
        d.obj.playSound("detach", { volume: 0.6 });
        (globalThis.navigator as Navigator | undefined)?.vibrate?.(30);
        const c = centerOfLoose(part, down);
        startCarry(part, down, c);
        d.scene.moveLoose(part, down.x + grabOffset.x, down.y + grabOffset.y);
      }, LONG_PRESS_MS);
    }
  };
  /** Finish carrying: on his body it goes back, anywhere else it stays exactly where it was dropped. */
  const dropAt = (part: AnatomyPartId, p: { x: number; y: number }) => {
    const inStore = d.store.state.detached.includes(part);
    if (d.scene.overBody(p.x, p.y)) {
      if (inStore) d.store.dispatch({ type: "ATTACH_PART", part });
      else { void d.scene.putBack(part, 300); d.obj.playSound("attach"); }
      return;
    }
    d.scene.keep(part);
    if (!inStore) d.store.dispatch({ type: "DETACH_PART", part });
    else d.obj.playSound("rattle", { volume: 0.3 });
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
    const moved = Math.hypot(dx, dy) > MOVE_SLOP_PX;
    if (mode === "press-loose" && moved && down.region && isPartId(down.region)) startCarry(down.region, down, centerOfLoose(down.region, down));
    else if (mode === "press-part" && moved) { clearHold(); mode = "turn"; }
    if (mode === "turn") d.store.dispatch({ type: "SET_ROTATION", radians: down.rot + dx * SPIN_PER_PX });
    else if (mode === "carry" && grabbed) {
      d.scene.moveLoose(grabbed, p.x + grabOffset.x, p.y + grabOffset.y);
      carryHint(grabbed, p);
    }
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (mode === "pinch") { if (pointers.size < 2) resetGesture(); return; }
    if (!down || e.pointerId !== down.id) return;
    const p = local(e);
    const region = down.region;
    const was = mode, part = grabbed;
    resetGesture();
    if ((was === "press-part" || was === "press-loose") && region) { select(region); return; }
    if (was === "carry" && part) dropAt(part, p);
  };
  const onCancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (mode === "carry" && grabbed && down) dropAt(grabbed, down);
    resetGesture();
  };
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
  const noMenu = (e: Event) => e.preventDefault();  // long press on phones must not open a menu
  el?.addEventListener("pointerdown", onDown);
  el?.addEventListener("pointermove", onMove);
  el?.addEventListener("wheel", onWheel, { passive: false });
  el?.addEventListener("contextmenu", noMenu);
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
      el?.removeEventListener("contextmenu", noMenu);
      globalThis.removeEventListener?.("pointerup", onUp);
      globalThis.removeEventListener?.("pointercancel", onCancel);
    },
  };
}
