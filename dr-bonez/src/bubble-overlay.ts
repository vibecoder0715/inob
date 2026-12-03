// Floating comic speech bubble anchored to Dr. Bonez's skull, plus anatomical callout pins.
// Dr. Bonez's comic "shout" speech bubble: a jagged burst with a halftone dot shadow and one long
// spike aimed at his jaw, anchored to the skull every frame. Plus the knee callout pins.
// Text is built from @inob/core display spans as DOM text nodes only (no innerHTML).
import { toDisplaySpans, type DisplaySpan } from "@inob/core";
import type { Runtime } from "@inob/runtime";
import type { StageRect } from "@inob/adapters/render";
import type { Callout } from "./bone-catalog.ts";

export interface Size { w: number; h: number }
export interface BubblePlacement {
  x: number; y: number; side: "right" | "left" | "top" | "bottom";
  /** Where the bubble's edge meets the tail, and the point on the head the tail aims at (Stage_Pixels). */
  tailX: number; tailY: number; aimX: number; aimY: number;
}

/** How far the burst's spikes reach past the bubble box (px); placement keeps them on stage. */
export const SPIKE_REACH = 24;

/**
 * Points of a comic burst around a w x h box (box coordinates, origin top-left). The valleys sit
 * on an ellipse that just contains the box, the spikes alternate long and short with a seeded
 * jitter, and the spike pointing closest to `aim` is stretched toward it (at most `maxTail` px
 * past the ellipse). Deterministic for a given seed. Pure.
 */
export function burstPoints(w: number, h: number, aim: { x: number; y: number } | null, seed = 7, spikes = 18, maxTail = 70): [number, number][] {
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const cx = w / 2, cy = h / 2, rx = w / 2, ry = h / 2;
  const at = (a: number, k: number): [number, number] => [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  const aimAngle = aim ? Math.atan2((aim.y - cy) / ry, (aim.x - cx) / rx) : null;
  let tailIdx = -1;
  if (aimAngle !== null) {
    let best = Infinity;
    for (let i = 0; i < spikes; i++) {
      const a = ((i + 0.5) / spikes) * Math.PI * 2;
      const d = Math.abs(Math.atan2(Math.sin(a - aimAngle), Math.cos(a - aimAngle)));
      if (d < best) { best = d; tailIdx = i; }
    }
  }
  const pts: [number, number][] = [];
  for (let i = 0; i < spikes; i++) {
    const a0 = (i / spikes) * Math.PI * 2;
    pts.push(at(a0 + (rnd() - 0.5) * 0.08, 1 + rnd() * 0.04));                // valley
    const a1 = ((i + 0.5) / spikes) * Math.PI * 2 + (rnd() - 0.5) * 0.12;
    if (i === tailIdx && aim) {
      const [ex, ey] = at(a1, 1);
      const dx = aim.x - ex, dy = aim.y - ey, len = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, maxTail / len);
      pts.push([ex + dx * k, ey + dy * k]);
    } else {
      const reach = (i % 2 ? 0.55 : 1) * SPIKE_REACH * (0.75 + rnd() * 0.25);
      const [ex, ey] = at(a1, 1);
      const nx = Math.cos(a1) / rx, ny = Math.sin(a1) / ry, nl = Math.hypot(nx, ny) || 1;   // ellipse normal
      pts.push([ex + (nx / nl) * reach, ey + (ny / nl) * reach]);
    }
  }
  return pts;
}

/**
 * Where the bubble goes: above and to the right of the head (left when there is no room), always
 * fully inside the stage, spikes included. The tail aims at the head's jaw. Pure.
 */
export function placeBubble(anchor: StageRect | null, bubble: Size, stage: Size, margin = 12 + SPIKE_REACH): BubblePlacement {
  const a = anchor ?? { x: stage.w / 2 - 40, y: stage.h * 0.12, w: 80, h: 80 };
  const gap = 18 + SPIKE_REACH;
  const rightX = a.x + a.w + gap;
  const leftX = a.x - gap - bubble.w;
  const fitsRight = rightX + bubble.w <= stage.w - margin, fitsLeft = leftX >= margin;
  const clampV = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  // Narrow screens (phones): no room beside the head, so the bubble goes above it (or below).
  const aboveY = a.y - gap - bubble.h, belowY = a.y + a.h + gap;
  if (!fitsRight && !fitsLeft && (aboveY >= margin || belowY + bubble.h <= stage.h - margin)) {
    const x = clampV(a.x + a.w / 2 - bubble.w / 2, margin, stage.w - margin - bubble.w);
    const up = aboveY >= margin;
    const y = up ? aboveY : belowY;
    const aimX = a.x + a.w / 2;
    return { x, y, side: up ? "top" : "bottom", tailX: clampV(aimX, x + 14, x + bubble.w - 14), tailY: up ? y + bubble.h : y, aimX, aimY: up ? a.y + a.h * 0.15 : a.y + a.h * 0.85 };
  }
  const side: "right" | "left" = fitsRight || !fitsLeft ? "right" : "left";
  const rawX = side === "right" ? rightX : leftX;
  const rawY = a.y - bubble.h * 0.55;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const x = clamp(rawX, margin, stage.w - margin - bubble.w);
  const y = clamp(rawY, margin, stage.h - margin - bubble.h);
  const mouthY = a.y + a.h * 0.72;
  const tailX = side === "right" ? x : x + bubble.w;
  const tailY = clamp(mouthY, y + 14, y + bubble.h - 10);
  const aimX = side === "right" ? a.x + a.w * 0.85 : a.x + a.w * 0.15;
  return { x, y, side, tailX, tailY, aimX, aimY: mouthY };
}

/** Callout card centers beside their parts: first to the left, then alternating sides. Pure. */
export function placeCallouts(anchors: (StageRect | null)[], card: Size, stage: Size, margin = 10, at: ({ x: number; y: number } | undefined)[] = []): ({ x: number; y: number; ax: number; ay: number } | null)[] {
  return anchors.map((a, i) => {
    if (!a) return null;
    const f = at[i] ?? { x: 0.5, y: 0.5 };
    const ax = a.x + a.w * f.x, ay = a.y + a.h * f.y;
    const left = i % 2 === 0;
    const dx = Math.max(a.w / 2 + 50, 90);
    const cx = Math.max(margin + card.w / 2, Math.min(stage.w - margin - card.w / 2, left ? ax - dx - card.w / 2 : ax + dx + card.w / 2));
    const cy = Math.max(margin + card.h / 2, Math.min(stage.h - margin - card.h / 2, ay + (left ? -30 : 30)));
    return { x: cx, y: cy, ax, ay };
  });
}

export function appendSpans(el: HTMLElement, spans: DisplaySpan[]): void {
  const doc = el.ownerDocument;
  for (const s of spans) {
    if (s.br) { el.appendChild(doc.createElement("br")); continue; }
    const node = doc.createElement(s.bold ? "strong" : s.italic ? "em" : "span");
    node.textContent = s.text;
    el.appendChild(node);
  }
}

export interface BubbleDeps {
  host: HTMLElement;
  rt: Pick<Runtime, "on">;
  objectId: string;
  /** Head rectangle in Stage_Pixels (skull), or null. */
  anchor: () => StageRect | null;
  partBounds: (part: string) => StageRect | null;
  /** True when the visible surface at (x, y) belongs to part (a raycast). Pins then sit on the part itself. */
  partHit?: (part: string, x: number, y: number) => boolean;
  raf?: (fn: () => void) => number;
  cancelRaf?: (id: number) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  hideAfterMs?: number;
}

export interface BubbleOverlay {
  readonly element: HTMLElement;
  /** Show a line right away (before or instead of speech). */
  show(text: string, source?: string): void;
  setSource(source: string): void;
  /** A line is coming but its voice is still rendering: show "..." until the words arrive. */
  waiting(): void;
  setCallouts(callouts: readonly Callout[] | null): void;
  setEnabled(on: boolean): void;
  hide(): void;
  /** Position bubble and callouts once (called every animation frame). */
  layout(): void;
  dispose(): void;
}

let bubbleSeq = 0;

export function createBubbleOverlay(d: BubbleDeps): BubbleOverlay {
  const doc = d.host.ownerDocument;
  const raf = d.raf ?? ((fn) => requestAnimationFrame(fn));
  const caf = d.cancelRaf ?? ((id) => cancelAnimationFrame(id));
  const setTimer = d.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = d.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const hideAfter = d.hideAfterMs ?? 5000;

  const bubble = doc.createElement("div");
  bubble.className = "bonez-bubble";
  bubble.setAttribute("role", "status");
  bubble.setAttribute("aria-live", "polite");
  bubble.hidden = true;
  // the source ("Fact", "AI · ollama") is for screen readers and tests only: the bubble shows words
  const pill = doc.createElement("span");
  pill.className = "bonez-bubble__source";
  const text = doc.createElement("p");
  text.className = "bonez-bubble__text";
  const NS = "http://www.w3.org/2000/svg";
  const shape = doc.createElementNS(NS, "svg");
  shape.setAttribute("class", "bonez-bubble__shape");
  shape.setAttribute("aria-hidden", "true");
  const dotsId = `bonez-dots-${++bubbleSeq}`;
  const defs = doc.createElementNS(NS, "defs");
  const pattern = doc.createElementNS(NS, "pattern");
  pattern.setAttribute("id", dotsId);
  pattern.setAttribute("width", "6"); pattern.setAttribute("height", "6");
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  pattern.setAttribute("patternTransform", "rotate(45)");
  const dot = doc.createElementNS(NS, "circle");
  dot.setAttribute("cx", "3"); dot.setAttribute("cy", "3"); dot.setAttribute("r", "1.6");
  dot.setAttribute("fill", "#16120c");
  pattern.appendChild(dot);
  defs.appendChild(pattern);
  const shadow = doc.createElementNS(NS, "polygon");
  shadow.setAttribute("class", "bonez-bubble__shadow");
  shadow.setAttribute("fill", `url(#${dotsId})`);
  const body = doc.createElementNS(NS, "polygon");
  body.setAttribute("class", "bonez-bubble__body");
  shape.append(defs, shadow, body);
  bubble.append(shape, pill, text);
  let drawn = "";
  /** Redraw the burst when the bubble's size or its aim moved by more than a few pixels. */
  const drawBurst = (w: number, h: number, aim: { x: number; y: number }) => {
    const key = [w, h, aim.x, aim.y].map((v) => Math.round(v / 3)).join(",");
    if (key === drawn) return;
    drawn = key;
    const pad = SPIKE_REACH + 80;                       // room for spikes and the tail
    shape.setAttribute("width", String(w + pad * 2));
    shape.setAttribute("height", String(h + pad * 2));
    shape.setAttribute("viewBox", `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`);
    shape.style.left = `${-pad}px`;
    shape.style.top = `${-pad}px`;
    const pts = burstPoints(w, h, aim, 11);
    const str = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    body.setAttribute("points", str);
    shadow.setAttribute("points", pts.map(([x, y]) => `${(x + 9).toFixed(1)},${(y + 10).toFixed(1)}`).join(" "));
  };

  const pins = doc.createElement("div");
  pins.className = "bonez-callouts";
  pins.setAttribute("aria-hidden", "false");
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "bonez-callouts__lines");
  svg.setAttribute("aria-hidden", "true");
  pins.appendChild(svg);
  d.host.append(pins, bubble);

  let enabled = true;
  let hideTimer: unknown = null;
  let aiActive = false;
  let aiText = "";
  let utterance: string | null = null;
  let sentences: DisplaySpan[][] = [];
  let callouts: { c: Callout; card: HTMLElement; line: SVGLineElement; dot: SVGCircleElement; at?: { x: number; y: number } | undefined }[] = [];
  let layouts = 0;
  /** The point inside the part's box nearest its preferred anchor where the part is really visible. */
  const findAnchor = (c: Callout, r: StageRect): { x: number; y: number } | undefined => {
    if (!d.partHit) return undefined;
    const want = c.anchor ?? { x: 0.5, y: 0.5 };
    const pts: { x: number; y: number; d: number }[] = [];
    const N = 12;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const fx = 0.04 + (0.92 * i) / N, fy = 0.04 + (0.92 * j) / N;
      pts.push({ x: fx, y: fy, d: (fx - want.x) ** 2 + (fy - want.y) ** 2 });
    }
    pts.sort((a, b) => a.d - b.d);
    for (const q of pts.slice(0, 40)) if (d.partHit(c.part, r.x + r.w * q.x, r.y + r.h * q.y)) return { x: q.x, y: q.y };
    return undefined;
  };
  let frame = 0;

  const cancelHide = () => { if (hideTimer !== null) { clearTimer(hideTimer); hideTimer = null; } };
  const render = (spans: DisplaySpan[], thinking = false) => {
    text.replaceChildren();
    if (thinking) {
      const dots = doc.createElement("span");
      dots.className = "bonez-bubble__dots";
      dots.textContent = "...";
      text.appendChild(dots);
    } else appendSpans(text, spans);
    cancelHide();
    if (enabled) {
      const fresh = bubble.hidden;
      bubble.hidden = false;
      if (fresh) { bubble.classList.remove("is-popping"); void bubble.offsetWidth; bubble.classList.add("is-popping"); }
    }
    api.layout();
  };
  const renderSentences = () => render(sentences.flatMap((s, i) => (i ? [{ text: " " }, ...s] : s)));
  const scheduleHide = () => { cancelHide(); hideTimer = setTimer(() => { hideTimer = null; bubble.hidden = true; }, hideAfter); };

  const offs = [
    d.rt.on("ai_start", (m) => { if (m.objectId !== d.objectId) return; aiActive = true; aiText = ""; utterance = null; pill.textContent = "AI"; render([], true); }),
    d.rt.on("ai_token", (m) => { if (m.objectId !== d.objectId || !aiActive) return; aiText += m.text; render(toDisplaySpans(aiText)); }),
    d.rt.on("ai_reply", (m) => { if (m.objectId !== d.objectId) return; aiActive = false; pill.textContent = `AI · ${m.provider || "brain"}`; }),
    d.rt.on("ai_failed", (m) => { if (m.objectId !== d.objectId) return; aiActive = false; if (!aiText) bubble.hidden = true; }),
    d.rt.on("subtitle", (m) => {
      if (m.objectId !== d.objectId || (aiActive && aiText)) return;
      if (m.utteranceId !== utterance) { utterance = m.utteranceId; sentences = []; }
      sentences.push(m.display);
      renderSentences();
    }),
    d.rt.on("speech_start", (m) => { if (m.objectId === d.objectId) cancelHide(); }),
    d.rt.on("speech_end", (m) => { if (m.objectId === d.objectId && !aiActive) scheduleHide(); }),
  ];

  const tick = () => { api.layout(); frame = raf(tick); };

  const api: BubbleOverlay = {
    element: bubble,
    show(line, source) {
      if (source) pill.textContent = source;
      aiActive = false; aiText = ""; utterance = "__shown";
      sentences = [toDisplaySpans(line)];
      renderSentences();
    },
    setSource(source) { pill.textContent = source; },
    waiting() {
      if (aiActive) return;
      utterance = null;                     // the next subtitle starts a fresh bubble
      sentences = [];
      render([], true);
    },
    setCallouts(list) {
      for (const c of callouts) { c.card.remove(); c.line.remove(); c.dot.remove(); }
      callouts = (list ?? []).map((c) => {
        const card = doc.createElement("div");
        card.className = `bonez-callout bonez-callout--${c.title.toLowerCase()}`;
        // a label only: the explanation ("bone to bone") comes from Dr. Bonez in his bubble
        card.setAttribute("aria-label", `${c.title}: ${c.detail}`);
        const t = doc.createElement("strong");
        t.textContent = c.title;
        card.append(t);
        const line = doc.createElementNS("http://www.w3.org/2000/svg", "line");
        const dot = doc.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("r", "5");
        svg.append(line, dot);
        pins.appendChild(card);
        return { c, card, line, dot };
      });
      layouts = 0;
      api.layout();
    },
    setEnabled(on) { enabled = on; if (!on) bubble.hidden = true; },
    hide() { cancelHide(); bubble.hidden = true; },
    layout() {
      const stage = { w: d.host.clientWidth || 1, h: d.host.clientHeight || 1 };
      if (!bubble.hidden) {
        const size = { w: bubble.offsetWidth || 280, h: bubble.offsetHeight || 90 };
        const p = placeBubble(d.anchor(), size, stage);
        bubble.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
        bubble.dataset["side"] = p.side;
        drawBurst(size.w, size.h, { x: p.aimX - p.x, y: p.aimY - p.y });
      }
      if (callouts.length) {
        svg.setAttribute("viewBox", `0 0 ${stage.w} ${stage.h}`);
        const size = { w: callouts[0]!.card.offsetWidth || 150, h: callouts[0]!.card.offsetHeight || 48 };
        const rects = callouts.map((c) => d.partBounds(c.c.part));
        // pick while the camera eases into the view (a raycast costs a few ms), then keep the points
        const n = layouts++;
        if (n === 0 || n === 30 || n === 75) callouts.forEach((c, i) => { const r = rects[i]; if (r) c.at = findAnchor(c.c, r) ?? c.at; });
        const places = placeCallouts(rects, size, stage, 10, callouts.map((c) => c.at ?? c.c.anchor));
        callouts.forEach((c, i) => {
          const p = places[i];
          c.card.hidden = !p;
          c.line.style.display = c.dot.style.display = p ? "" : "none";
          if (!p) return;
          c.card.style.transform = `translate(${Math.round(p.x - size.w / 2)}px, ${Math.round(p.y - size.h / 2)}px)`;
          const ex = p.x + (p.ax < p.x ? -size.w / 2 : size.w / 2);
          c.line.setAttribute("x1", String(Math.round(ex))); c.line.setAttribute("y1", String(Math.round(p.y)));
          c.line.setAttribute("x2", String(Math.round(p.ax))); c.line.setAttribute("y2", String(Math.round(p.ay)));
          c.dot.setAttribute("cx", String(Math.round(p.ax))); c.dot.setAttribute("cy", String(Math.round(p.ay)));
        });
      }
    },
    dispose() { caf(frame); cancelHide(); offs.forEach((f) => f()); bubble.remove(); pins.remove(); },
  };
  frame = raf(tick);
  return api;
}
