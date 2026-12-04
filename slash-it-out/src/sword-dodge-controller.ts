// Sword, Body-Dodge, and Hand Weapon-Pickup controller + AAA 2D Combat VFX.
// Webcam hand/body tracking is recommended; mouse-drag slash and keyboard dodge/slash/peace
// fallback work in normal mode too. Scrolling never triggers sword slashes.
import {
  SwipeDetector, DEFAULT_SWIPE, attachPointerFallback, bodyBaseline, classifyBodyDodge,
  createCameraPipeline, createMediaPipePose, mapBodyPose, POSE_LANDMARKS, CENTER_DODGE,
  type BodyBaseline, type BodyDodgeState, type CameraPipeline, type CameraStartResult, type Gesture, type PoseTasksModule,
} from "@inob/tools/vision";
import { WEAPON_IDS, appUrl, type WeaponId } from "./bosses/schema.ts";
import type { StageId } from "./legend-roster.ts";
import type { DodgeLane, GameState, Point, Rect } from "./game-engine.ts";

export interface CombatInput {
  slash(path: Point[], fast: boolean): void;
  lane(lane: DodgeLane): void;
  duck(on: boolean): void;
  peace(held: boolean): void;
  selectWeapon(weapon: WeaponId): void;
  autoSlash(): void;
  pause(): void;
}

export interface SwordDodgeOptions {
  stageEl: HTMLElement;
  canvas: HTMLCanvasElement;
  input: CombatInput;
  active: () => boolean;
  devMode?: boolean;
  getWeaponSlotRects?: () => Record<WeaponId, Rect> | null;
  onHoverWeapon?: (weapon: WeaponId | null, progress: number) => void;
  wasmBase?: string;
  wasmFallbacks?: readonly string[];
  poseModelUrl?: string;
  handModelUrl?: string;
  reducedMotion?: () => boolean;
}

export interface SwordDodgeController {
  startCamera(): Promise<CameraStartResult>;
  stopCamera(): void;
  readonly cameraOn: boolean;
  calibrate(): void;
  readonly dodge: BodyDodgeState;
  draw(state: GameState, nowMs: number): void;
  spark(x: number, y: number, color?: string, count?: number): void;
  blast(x: number, y: number): void;
  dispose(): void;
}

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

export const DEFAULT_MODELS = {
  wasmBase: appUrl("mediapipe/wasm"),
  wasmFallbacks: [
    "/mediapipe/wasm",
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm",
    "https://unpkg.com/@mediapipe/tasks-vision@1.2.3/wasm",
  ] as const,
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
};

const DWELL_PICKUP_MS = 350;
const MAX_TRAIL_POINTS = 48;
const MAX_SPARKS = 120;

function sceneCanvasFont(stage: StageId, px: number, weight = "700"): string {
  if (stage === "lava") return `${weight} ${px}px "Metal Mania", "Skranji", fantasy`;
  if (stage === "tech") return `${weight} ${px}px "Orbitron", "Rajdhani", sans-serif`;
  return `${weight} ${px}px "Cinzel Decorative", "Cinzel", serif`;
}

function sceneLabelFill(stage: StageId): string {
  if (stage === "tech") return "#ff4d5a";
  if (stage === "lava") return "#ffbe55";
  return "#fff4cf";
}

export function createSwordDodgeController(o: SwordDodgeOptions): SwordDodgeController {
  const ctx = o.canvas.getContext("2d");
  const trail: { x: number; y: number; t: number; weapon: WeaponId }[] = [];
  let trailHead = 0;
  const sparks: { x: number; y: number; vx: number; vy: number; life: number; size: number; color: string }[] = [];
  const shockwaves: { x: number; y: number; life: number; color: string }[] = [];
  const laneDanger: [boolean, boolean, boolean] = [false, false, false];
  let cachedW = o.stageEl.clientWidth || 1;
  let cachedH = o.stageEl.clientHeight || 1;
  const stageRo = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => { cachedW = o.stageEl.clientWidth || 1; cachedH = o.stageEl.clientHeight || 1; })
    : null;
  stageRo?.observe(o.stageEl);
  let sparkSeed = 7;
  const rnd = () => { sparkSeed = (sparkSeed * 1103515245 + 12345) >>> 0; return sparkSeed / 4294967296; };
  const now = () => performance.now();

  let activeWeapon: WeaponId = "silver";
  const addTrail = (pts: { x: number; y: number }[], weapon: WeaponId) => {
    const t = now();
    for (const p of pts) trail.push({ x: p.x, y: p.y, t, weapon });
    if (trail.length - trailHead > MAX_TRAIL_POINTS) {
      trailHead = trail.length - MAX_TRAIL_POINTS;
    }
    if (trailHead > 32) {
      trail.splice(0, trailHead);
      trailHead = 0;
    }
  };

  // Explicit no-op wheel listener so scrolling never translates into slash damage.
  const onWheel = () => {};
  o.stageEl.addEventListener("wheel", onWheel, { passive: true });

  // ---- keyboard (P/Esc pause; A/D/S/Space/V work in fallback mode; J auto-aims in devMode) ----
  const held = new Set<string>();
  const laneFromKeys = (): DodgeLane =>
    held.has("left") && !held.has("right") ? "left" : held.has("right") && !held.has("left") ? "right" : "center";
  const keyName = (e: KeyboardEvent): string | null => {
    switch (e.key) {
      case "a": case "A": case "ArrowLeft": return "left";
      case "d": case "D": case "ArrowRight": return "right";
      case "s": case "S": case "ArrowDown": return "duck";
      default: return null;
    }
  };
  const keydown = (e: KeyboardEvent) => {
    if (isTyping(e.target) && e.key !== "Escape") return;
    if (e.key === "p" || e.key === "P" || e.key === "Escape") { o.input.pause(); return; }
    if (!o.active()) return;
    if (e.key === " " && (e.target as HTMLElement | null)?.tagName === "BUTTON") return;
    if ((e.key === "j" || e.key === "J") && o.devMode) { e.preventDefault(); if (!e.repeat) o.input.autoSlash(); return; }
    if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) {
        if (o.devMode) { o.input.autoSlash(); return; }
        const path = [{ x: 0.34, y: 0.44 }, { x: 0.5, y: 0.44 }, { x: 0.66, y: 0.44 }];
        addTrail(path, activeWeapon);
        o.input.slash(path, true);
      }
      return;
    }
    if (e.key === "v" || e.key === "V") {
      if (!e.repeat) { peaceSince = now() + 60_000; o.input.peace(true); }
      return;
    }
    const k = keyName(e);
    if (!k) return;
    e.preventDefault();
    held.add(k);
    if (k === "duck") o.input.duck(true); else o.input.lane(laneFromKeys());
  };
  const keyup = (e: KeyboardEvent) => {
    if (e.key === "v" || e.key === "V") { peaceSince = 0; o.input.peace(false); return; }
    const k = keyName(e);
    if (!k || !held.has(k)) return;
    held.delete(k);
    if (k === "duck") o.input.duck(false); else o.input.lane(laneFromKeys());
  };
  globalThis.addEventListener("keydown", keydown);
  globalThis.addEventListener("keyup", keyup);
  const blur = () => {
    held.clear(); peaceSince = 0; o.input.lane("center"); o.input.duck(false); o.input.peace(false);
  };
  globalThis.addEventListener("blur", blur);

  // ---- pointer fallback (mouse/touch drag slash when camera is off) ----
  const pointer = attachPointerFallback(o.stageEl, (g) => {
    if (!o.active() || api.cameraOn || g.name !== "swipe") return;
    addTrail(g.path, activeWeapon);
    o.input.slash(g.path.length ? g.path : [{ x: g.x, y: g.y }], g.speed > 1.2);
  }, DEFAULT_SWIPE, { keyboard: false });

  // ---- camera: MediaPipe Pose + Hands ----
  let dodge: BodyDodgeState = CENTER_DODGE;
  let baseline: BodyBaseline | null = null;
  let wantCalibrate = true;
  let calibFrames: BodyBaseline[] = [];
  const tip = new SwipeDetector(DEFAULT_SWIPE, "camera");
  let peaceSince = 0;
  let handPos: Point | null = null;
  let hoverWeapon: WeaponId | null = null;
  let hoverStartMs = 0;
  let hoverProgress = 0;
  let pipeline: CameraPipeline | null = null;

  const onSwipe = (g: Gesture) => {
    if (!o.active() || g.name !== "swipe") return;
    addTrail(g.path, activeWeapon);
    o.input.slash(g.path.length ? g.path : [{ x: g.x, y: g.y }], g.speed > 1.2);
  };

  const checkWeaponHover = (pt: Point, t: number) => {
    const rects = o.getWeaponSlotRects?.();
    if (!rects) {
      if (hoverWeapon) { hoverWeapon = null; hoverProgress = 0; o.onHoverWeapon?.(null, 0); }
      return;
    }
    let hit: WeaponId | null = null;
    for (const wid of WEAPON_IDS) {
      const r = rects[wid];
      if (pt.x >= r.x - 0.02 && pt.x <= r.x + r.w + 0.02 && pt.y >= r.y - 0.02 && pt.y <= r.y + r.h + 0.02) {
        hit = wid;
        break;
      }
    }
    if (!hit) {
      if (hoverWeapon) { hoverWeapon = null; hoverProgress = 0; o.onHoverWeapon?.(null, 0); }
      return;
    }
    if (hit !== hoverWeapon) {
      hoverWeapon = hit;
      hoverStartMs = t;
      hoverProgress = 0;
      o.onHoverWeapon?.(hit, 0);
      return;
    }
    hoverProgress = Math.min(1, (t - hoverStartMs) / DWELL_PICKUP_MS);
    o.onHoverWeapon?.(hit, hoverProgress);
    if (hoverProgress >= 1) {
      o.input.selectWeapon(hit);
      hoverStartMs = t + 450;
      hoverProgress = 0;
      o.onHoverWeapon?.(null, 0);
    }
  };

  const ensurePipeline = (): CameraPipeline => {
    if (pipeline) return pipeline;
    pipeline = createCameraPipeline({
      stageEl: o.stageEl,
      pointerFallback: false,
      showPreview: true,
      previewOpacity: 0.70,
      mirror: true,
      fps: 24,
      gate: () => o.active(),
      vision: async () => {
        const pose = createMediaPipePose(() => import("@mediapipe/tasks-vision") as unknown as Promise<PoseTasksModule>, {
          wasmBase: o.wasmBase ?? DEFAULT_MODELS.wasmBase,
          wasmFallbacks: o.wasmFallbacks ?? DEFAULT_MODELS.wasmFallbacks,
          modelUrl: o.poseModelUrl ?? DEFAULT_MODELS.pose,
          hands: { modelUrl: o.handModelUrl ?? DEFAULT_MODELS.hand, numHands: 1 },
        });
        pose.onPose((poses, _ts, video) => {
          const p0 = poses[0];
          if (!p0 || !o.active()) return;
          const stage = { w: cachedW, h: cachedH };
          const p = mapBodyPose(p0, video, stage, true);
          if (wantCalibrate) {
            const b = bodyBaseline(p);
            if (b) calibFrames.push(b);
            if (calibFrames.length >= 10) {
              const avg = (k: keyof BodyBaseline) => calibFrames.reduce((s, x) => s + x[k], 0) / calibFrames.length;
              baseline = { x: avg("x"), y: avg("y"), shoulderWidth: avg("shoulderWidth") };
              wantCalibrate = false;
              calibFrames = [];
            }
            return;
          }
          if (baseline) {
            const next = classifyBodyDodge(p, baseline, { previous: dodge });
            if (next.lane !== dodge.lane) o.input.lane(next.lane);
            if (next.ducking !== dodge.ducking) o.input.duck(next.ducking);
            dodge = next;
          }
          const li = p.landmarks[POSE_LANDMARKS.LEFT_INDEX], ri = p.landmarks[POSE_LANDMARKS.RIGHT_INDEX];
          const pick = [li, ri].filter((l) => l && (l.visibility ?? 1) > 0.45).sort((a, b) => (b!.visibility ?? 1) - (a!.visibility ?? 1))[0];
          if (pick) {
            const t = now();
            handPos = { x: pick.x, y: pick.y };
            checkWeaponHover(handPos, t);
            addTrail([{ x: pick.x, y: pick.y }], activeWeapon);
            const g = tip.push({ x: pick.x, y: pick.y, t });
            if (g) onSwipe({ ...g, input: "camera" });
          } else {
            handPos = null;
          }
        });
        return pose;
      },
      onMotion: (m) => {
        const calm = m.gesture === "open_palm" || m.gesture === "peace";
        if (calm) { peaceSince = now(); o.input.peace(true); }
      },
    });
    return pipeline;
  };
  const peaceTimer = setInterval(() => { if (peaceSince && now() - peaceSince > 700) { peaceSince = 0; o.input.peace(false); } }, 200);

  const resize = () => {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = cachedW, h = cachedH;
    const tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (o.canvas.width !== tw || o.canvas.height !== th) {
      o.canvas.width = tw; o.canvas.height = th;
      o.canvas.style.width = `${w}px`; o.canvas.style.height = `${h}px`;
    }
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  };

  const api: SwordDodgeController = {
    async startCamera() { wantCalibrate = true; calibFrames = []; return ensurePipeline().startCamera(); },
    stopCamera() { pipeline?.stopCamera(); dodge = CENTER_DODGE; handPos = null; o.input.lane("center"); o.input.duck(false); o.input.peace(false); },
    get cameraOn() { return pipeline?.cameraOn ?? false; },
    calibrate() { wantCalibrate = true; calibFrames = []; },
    get dodge() { return dodge; },

    spark(x, y, color = "#fff6b0", count = 20) {
      const n = Math.min(MAX_SPARKS - sparks.length, o.reducedMotion?.() ? 6 : count);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, v = 0.16 + rnd() * 0.52;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, size: 2 + rnd() * 3.5, color });
      }
    },

    blast(x, y) {
      shockwaves.push({ x, y, life: 1, color: "#ff9b2a" });
      shockwaves.push({ x, y, life: 0.8, color: "#ff2a2a" });
      api.spark(x, y, "#ffd23f", 34);
      api.spark(x, y, "#ff4824", 24);
    },

    draw(state, t) {
      if (!ctx) return;
      activeWeapon = state.weapon;
      const { w, h } = resize();
      ctx.clearRect(0, 0, w, h);
      const tNow = now();
      const l = state.legends[state.currentStage];

      // 1. Lane Hazards (dodge_lane, lava_spread 2-lane hazard, dodge_overhead)
      laneDanger[0] = false; laneDanger[1] = false; laneDanger[2] = false;
      let hasSpread = false;
      const lblFill = sceneLabelFill(state.currentStage);
      for (const a of state.attacks) {
        const k = 1 - Math.max(0, a.remainingMs) / a.totalMs;
        const pulse = 0.45 + 0.45 * Math.abs(Math.sin(t / 85));
        if (a.kind === "lava_spread" && a.targetLanes) {
          hasSpread = true;
          for (const dl of a.targetLanes) {
            const idx = dl === "left" ? 0 : dl === "center" ? 1 : 2;
            laneDanger[idx] = true;
            const lx = (idx * w) / 3, lw = w / 3, ly = h * 0.54, lh = h * 0.46;
            const grd = ctx.createLinearGradient(lx, ly + lh, lx, ly);
            if (state.currentStage === "lava") {
              grd.addColorStop(0, `rgba(255, 65, 5, ${0.42 + 0.42 * k * pulse})`);
              grd.addColorStop(0.6, `rgba(255, 145, 20, ${0.22 + 0.35 * k})`);
              grd.addColorStop(1, "rgba(255, 60, 0, 0)");
            } else if (state.currentStage === "tech") {
              grd.addColorStop(0, `rgba(255, 24, 65, ${0.40 + 0.40 * k * pulse})`);
              grd.addColorStop(1, "rgba(255, 24, 65, 0.04)");
            } else {
              grd.addColorStop(0, `rgba(40, 220, 75, ${0.34 + 0.38 * k * pulse})`);
              grd.addColorStop(1, "rgba(15, 130, 35, 0.03)");
            }
            ctx.fillStyle = grd;
            ctx.fillRect(lx, ly, lw, lh);
            ctx.strokeStyle = state.currentStage === "lava" ? "#ff8c24" : state.currentStage === "tech" ? "#ff2a48" : "#5bff6d";
            ctx.lineWidth = 3;
            ctx.strokeRect(lx + 3, ly + 3, lw - 6, lh - 6);
            ctx.fillStyle = lblFill;
            ctx.font = sceneCanvasFont(state.currentStage, 20, "700");
            ctx.textAlign = "center";
            ctx.fillText(state.currentStage === "lava" ? "LAVA!" : state.currentStage === "tech" ? "LASER!" : "VENOM!", lx + lw / 2, ly + 36);
          }
        } else if (a.kind === "dodge_lane" && a.targetLane) {
          const i = a.targetLane === "left" ? 0 : a.targetLane === "center" ? 1 : 2;
          const cx = (i * w) / 3 + w / 6, cy = h * 0.77;
          ctx.fillStyle = `rgba(255, 110, 20, ${0.14 + 0.32 * k * pulse})`;
          ctx.fillRect((i * w) / 3, h * 0.56, w / 3, h * 0.44);
          ctx.strokeStyle = `rgba(255, 165, 50, ${0.55 + 0.45 * k})`;
          ctx.lineWidth = 3.5;
          ctx.strokeRect((i * w) / 3 + 3, h * 0.56, w / 3 - 6, h * 0.44 - 3);
          // Contracting impact ring
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(16, (1 - k) * 90), 0, Math.PI * 2);
          ctx.strokeStyle = "#ffd36b";
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = lblFill;
          ctx.font = sceneCanvasFont(state.currentStage, 22, "700");
          ctx.textAlign = "center";
          ctx.fillText("DODGE!", cx, h * 0.63);
        } else if (a.kind === "dodge_overhead") {
          const y = h * 0.36;
          ctx.strokeStyle = `rgba(255, 36, 70, ${0.38 + 0.62 * k})`;
          ctx.lineWidth = 6 + 12 * k * k;
          ctx.shadowColor = "#ff2446"; ctx.shadowBlur = 18;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.fillStyle = lblFill;
          ctx.font = sceneCanvasFont(state.currentStage, 26, "700");
          ctx.textAlign = "center";
          ctx.fillText("▼ DUCK! ▼", w / 2, y - 18);
        }
      }

      if (hasSpread) {
        const safeIdx = laneDanger.indexOf(false);
        if (safeIdx !== -1 && laneDanger.filter((x) => !x).length === 1) {
          const lx = (safeIdx * w) / 3, lw = w / 3;
          ctx.fillStyle = "rgba(38, 225, 255, 0.14)";
          ctx.fillRect(lx, h * 0.58, lw, h * 0.42);
          ctx.strokeStyle = "rgba(91, 232, 255, 0.85)";
          ctx.lineWidth = 2.5;
          ctx.setLineDash([8, 6]);
          ctx.strokeRect(lx + 4, h * 0.58, lw - 8, h * 0.42 - 4);
          ctx.setLineDash([]);
          ctx.fillStyle = state.currentStage === "tech" ? "#ff6b78" : "#8bf2ff";
          ctx.font = sceneCanvasFont(state.currentStage, 18, "700");
          ctx.textAlign = "center";
          ctx.fillText("SAFE ZONE", lx + lw / 2, h * 0.64);
        }
      }

      // 2. Weak Point Target
      if (l.weakPoint) {
        const wp = l.weakPoint;
        const wx = wp.x * w, wy = wp.y * h, wr = Math.max(24, wp.radius * Math.min(w, h));
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(t * 0.0025);
        ctx.strokeStyle = state.currentStage === "tech" ? "#ff4757" : "#ffd36b";
        ctx.lineWidth = 3;
        ctx.shadowColor = state.currentStage === "tech" ? "#ff2a38" : "#ffaa2b";
        ctx.shadowBlur = 20;
        ctx.setLineDash([10, 6]);
        ctx.beginPath(); ctx.arc(0, 0, wr, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(0, 0, wr * 0.52, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        ctx.shadowBlur = 0;
        ctx.fillStyle = lblFill;
        ctx.font = sceneCanvasFont(state.currentStage, 14, "700");
        ctx.textAlign = "center";
        ctx.fillText(`BREAK! ${wp.label}`, wx, wy - wr - 10);
      }

      // 3. Projectiles (destructible_orb & bullet_spray)
      for (const a of state.attacks) {
        if (a.kind !== "destructible_orb" && a.kind !== "bullet_spray") continue;
        const x = a.x * w, y = a.y * h, r = Math.max(8, a.radius * Math.min(w, h));
        const pal =
          state.currentStage === "forest" ? ["#d4ff6b", "#1fa328", "#65ff5b"]
          : state.currentStage === "lava" ? ["#ffe27a", "#d93008", "#ff841a"]
          : ["#8ef4ff", "#d4145a", "#ff4a8a"];

        // Motion tail from boss anchor
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (a.sx * w - x) * 0.25, y + (a.sy * h - y) * 0.25);
        ctx.strokeStyle = pal[2]!;
        ctx.lineWidth = a.kind === "bullet_spray" ? r * 0.85 : r * 0.65;
        ctx.globalAlpha = 0.35;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.globalAlpha = 1;

        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.35, pal[0]!);
        g.addColorStop(1, pal[1]!);
        ctx.fillStyle = g;
        ctx.shadowColor = pal[2]!; ctx.shadowBlur = 22;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = "rgba(255,255,255,0.88)"; ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.arc(x, y, r + 9, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = lblFill; ctx.font = sceneCanvasFont(state.currentStage, 12, "700"); ctx.textAlign = "center";
        ctx.fillText(a.kind === "bullet_spray" ? "DEFLECT!" : "SLASH!", x, y - r - 14);
      }

      // 4. Shockwaves (Bomb Sword explosions)
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i]!;
        sw.life -= 0.04;
        if (sw.life <= 0) { shockwaves.splice(i, 1); continue; }
        const rad = (1 - sw.life) * Math.min(w, h) * 0.28 + 14;
        ctx.beginPath();
        ctx.arc(sw.x * w, sw.y * h, rad, 0, Math.PI * 2);
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.life;
        ctx.lineWidth = 8 * sw.life;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 5. Weapon-Themed Blade Trail
      while (trailHead < trail.length && tNow - trail[trailHead]!.t > 240) trailHead++;
      if (trail.length - trailHead > 1) {
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        const wId = trail[trail.length - 1]!.weapon;
        const glow = wId === "fire" ? "#ff6a14" : wId === "bomb" ? "#ffd23f" : "#80e8ff";
        const outer = wId === "fire" ? "rgba(255, 90, 18, 0.72)" : wId === "bomb" ? "rgba(255, 200, 40, 0.72)" : "rgba(120, 225, 255, 0.62)";
        const core = wId === "fire" ? "#fff0b5" : wId === "bomb" ? "#fff7c8" : "#ffffff";
        for (let pass = 0; pass < 2; pass++) {
          ctx.beginPath();
          for (let i = trailHead; i < trail.length; i++) {
            const p = trail[i]!;
            const X = p.x * w, Y = p.y * h;
            if (i > trailHead) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          ctx.strokeStyle = pass ? core : outer;
          ctx.lineWidth = pass ? 4 : wId === "bomb" ? 18 : 14;
          ctx.shadowColor = glow; ctx.shadowBlur = pass ? 0 : 24;
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
        if (wId === "fire" && trail.length - trailHead > 2 && rnd() > 0.4 && sparks.length < MAX_SPARKS) {
          const lastPt = trail[trail.length - 1]!;
          sparks.push({ x: lastPt.x, y: lastPt.y, vx: (rnd() - 0.5) * 0.15, vy: -0.25 - rnd() * 0.25, life: 0.7, size: 3, color: "#ff9b30" });
        }
      }

      // 6. Camera Hand Reticle
      if (handPos && api.cameraOn) {
        const hx = handPos.x * w, hy = handPos.y * h;
        ctx.beginPath();
        ctx.arc(hx, hy, 12, 0, Math.PI * 2);
        ctx.strokeStyle = hoverWeapon ? "#ffd36b" : "rgba(255, 255, 255, 0.75)";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        if (hoverWeapon && hoverProgress > 0) {
          ctx.beginPath();
          ctx.arc(hx, hy, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hoverProgress);
          ctx.strokeStyle = "#5be8ff";
          ctx.lineWidth = 4;
          ctx.stroke();
        }
      }

      // 7. Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]!;
        sp.life -= 0.036; sp.x += sp.vx * 0.016; sp.y += sp.vy * 0.016; sp.vy += 0.008;
        if (sp.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = sp.life;
        ctx.fillRect(sp.x * w - sp.size / 2, sp.y * h - sp.size / 2, sp.size, sp.size);
        ctx.globalAlpha = 1;
      }
    },

    dispose() {
      stageRo?.disconnect();
      pointer.dispose();
      pipeline?.dispose();
      clearInterval(peaceTimer);
      o.stageEl.removeEventListener("wheel", onWheel);
      globalThis.removeEventListener("keydown", keydown);
      globalThis.removeEventListener("keyup", keyup);
      globalThis.removeEventListener("blur", blur);
    },
  };
  return api;
}
