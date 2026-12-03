// Where Dr. Bonez stands and how big he is, kept so his WHOLE body (raised hands included) always
// stays inside the safe area of the stage: the screen minus the chat dock, on PC and phone alike.
// Pure geometry, no DOM.
import type { StageRect } from "@inob/adapters/render";

export interface Insets { top: number; right: number; bottom: number; left: number }
/** His size `z` (1 = home size) and where his body sits: `fx` = body center offset from the safe
 * area's center (share of its width), `fy` = feet offset from the safe area's bottom (share of its
 * height; negative = higher up). */
export interface Placement { z: number; fx: number; fy: number }
export const HOME_PLACEMENT: Readonly<Placement> = Object.freeze({ z: 1, fx: 0, fy: -0.02 });

/** Share of the safe height his body fills at home size (room to grow, walk, and shrink). */
export const HOME_BODY = 0.7;
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 3;
/** Body width as a share of its height, generous enough for dancing and turning sideways. */
export const BODY_ASPECT = 0.86;            // measured idle pose: ~0.81 of body height
/** Raised hands (Wave, Cheer) reach this far above the head, as a share of body height. */
export const HEADROOM = 0.14;
/** The feet are drawn this share of body height above the box bottom (their soles and perspective). */
export const FEET_LIFT = 0.02;

export function safeRect(w: number, h: number, ins: Insets): StageRect {
  const x = Math.max(0, ins.left), y = Math.max(0, ins.top);
  return { x, y, w: Math.max(40, w - x - Math.max(0, ins.right)), h: Math.max(60, h - y - Math.max(0, ins.bottom)) };
}

/** The screen box his body takes for a placement (head to feet, plus headroom for raised hands). */
export function bodyRect(p: Placement, safe: StageRect): StageRect {
  const bh = HOME_BODY * safe.h * p.z;
  const bw = BODY_ASPECT * bh;
  const cx = safe.x + safe.w / 2 + p.fx * safe.w;
  const feet = safe.y + safe.h + p.fy * safe.h;
  const top = feet - bh * (1 + HEADROOM);
  return { x: cx - bw / 2, y: top, w: bw, h: feet - top };
}

/**
 * The stage slot that draws his body at `bodyRect` (the renderer stands the model on the slot's
 * bottom 95% line and fits 85% of the slot height; a square slot keeps the height the limit).
 */
export function slotFor(p: Placement, safe: StageRect): StageRect {
  const bh = HOME_BODY * safe.h * p.z;
  const sh = bh / 0.85;
  const cx = safe.x + safe.w / 2 + p.fx * safe.w;
  const feet = safe.y + safe.h + p.fy * safe.h;
  return { x: cx - sh / 2, y: feet - FEET_LIFT * bh - 0.95 * sh, w: sh, h: sh };
}

const clamp = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** The largest size at which his whole body still fits the safe area. */
export function maxFitZoom(safe: StageRect): number {
  const byH = 0.96 / (HOME_BODY * (1 + HEADROOM));     // 4% spare: perspective makes the feet look a bit lower
  const byW = safe.w / (BODY_ASPECT * HOME_BODY * safe.h);
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, byH, byW));
}

/** The nearest placement whose whole body is inside the safe area. Pure, idempotent. */
export function fitPlacement(p: Placement, safe: StageRect): Placement {
  const z = clamp(Number.isFinite(p.z) ? p.z : 1, ZOOM_MIN, maxFitZoom(safe));
  const bh = HOME_BODY * safe.h * z;
  const halfW = (BODY_ASPECT * bh) / 2;
  // body center x within [left + halfW, right - halfW]
  const fx = clamp(Number.isFinite(p.fx) ? p.fx : 0, (halfW - safe.w / 2) / safe.w, (safe.w / 2 - halfW) / safe.w);
  // feet no lower than the safe bottom, head (with headroom) no higher than its top
  const fy = clamp(Number.isFinite(p.fy) ? p.fy : 0, (bh * (1 + HEADROOM) - safe.h) / safe.h, 0);
  return { z, fx, fy };
}

/**
 * Resize by `factor` keeping the screen point `focal` on the same spot of his body (zoom toward the
 * cursor or the pinch), then fit. Bad factors change nothing. Pure.
 */
export function zoomAround(p: Placement, factor: number, safe: StageRect, focal?: { x: number; y: number } | null): Placement {
  if (!Number.isFinite(factor) || factor <= 0) return p;
  const z = clamp(p.z * factor, ZOOM_MIN, maxFitZoom(safe));
  if (Math.abs(z - p.z) < 1e-9) return fitPlacement(p, safe);
  const k = z / p.z;
  const cx = safe.x + safe.w / 2 + p.fx * safe.w;
  const feet = safe.y + safe.h + p.fy * safe.h;
  const f = focal ?? { x: cx, y: feet };          // buttons: grow from the feet, so he stays standing
  const cx2 = f.x - (f.x - cx) * k, feet2 = f.y - (f.y - feet) * k;
  return fitPlacement({ z, fx: (cx2 - safe.x - safe.w / 2) / safe.w, fy: (feet2 - safe.y - safe.h) / safe.h }, safe);
}

/** A point clamped so a w x h box centered on it stays inside the safe area. Pure. */
export function keepInside(pt: { x: number; y: number }, w: number, h: number, safe: StageRect): { x: number; y: number } {
  return { x: clamp(pt.x, safe.x + w / 2, safe.x + safe.w - w / 2), y: clamp(pt.y, safe.y + h / 2, safe.y + safe.h - h / 2) };
}

/**
 * Where the `slot`-th part popped out from the directory goes: in a column beside his body on the
 * side with more room, inside the safe area. Pure.
 */
export function spotBeside(body: StageRect, slot: number, safe: StageRect): { x: number; y: number } {
  const s = Math.max(0, Math.floor(slot));
  const row = s % 4, col = Math.floor(s / 4) % 3;
  const roomRight = safe.x + safe.w - (body.x + body.w), roomLeft = body.x - safe.x;
  const step = Math.max(60, Math.min(140, body.w * 0.45));
  const right = roomRight >= roomLeft;
  const x = right ? body.x + body.w + step * (0.6 + col) : body.x - step * (0.6 + col);
  const y = body.y + body.h * (0.2 + row * 0.2);
  return keepInside({ x, y }, 50, 50, safe);
}

/** True when a point is inside a rect grown by `pad`. */
export const inRect = (r: StageRect | null, x: number, y: number, pad = 0): boolean =>
  !!r && x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
