// Minimalist AAA Arena HUD matching the ancient & futuristic reference screenshots:
// - Player HP bar (top-left, Ancient bronze heart / Futuristic neon ECG)
// - Slim Boss HP bar (top-center, phase dividers + fire DoT badge)
// - Coins pill (top-right, gold star coin + 0/500) + minimal Settings gear
// - Right-side collapsible Weapon Bar (hidden by default; click or camera-hand hover equips)
// - Bottom-center textured Input Bar + floating subtitle
// - Title Screen recommending Webcam play with Mouse & Keyboard fallback
import type { DisplaySpan } from "@inob/core";
import { appendDisplaySpans } from "@inob/tools/ui";
import { WEAPONS, WEAPON_IDS, type WeaponId } from "./bosses/schema.ts";
import { COINS, ENDINGS, LEGENDS, STAGE_IDS, formOf, type StageId } from "./legend-roster.ts";
import { canAdvanceStage, currentLegend, endingOf, potentialCoins, type GameState, type Rect } from "./game-engine.ts";

export interface Settings { ai: boolean; tts: boolean; mic: boolean; camera: boolean; relaxed: boolean }
export const DEFAULT_SETTINGS: Settings = { ai: true, tts: true, mic: false, camera: false, relaxed: false };
const KEY = "slash-it-out.settings";
export function loadSettings(storage: Pick<Storage, "getItem"> | null): Settings {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? "{}") as Partial<Settings>;
    const out = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) if (typeof v[k] === "boolean") out[k] = v[k];
    return { ...out, mic: false, camera: false };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: Settings): void {
  try { storage?.setItem(KEY, JSON.stringify({ ...s, mic: false, camera: false })); } catch { /* private mode */ }
}

export interface HudHandlers {
  onStart(requireCamera: boolean): Promise<boolean> | boolean | void;
  onPause(): void;
  onResume(): void;
  onReplay(): void;
  onSend(text: string): void;
  onSelectWeapon(weapon: WeaponId): void;
  onSetting(key: keyof Settings, value: boolean): void;
  onCalibrate(): void;
  onNextStage(): void;
}

export interface ArenaHud {
  readonly stageHost: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  render(s: GameState, extra: { cameraOn: boolean; transforming: boolean; speaking: boolean }): void;
  subtitle(name: string, spans: DisplaySpan[]): void;
  toast(text: string, tone?: "good" | "bad" | "info"): void;
  setBusy(text: string | null): void;
  setCameraError(message: string | null): void;
  setSettings(s: Settings): void;
  setNote(text: string): void;
  setHoverWeapon(weapon: WeaponId | null, progress: number): void;
  weaponSlotRects(): Record<WeaponId, Rect> | null;
  flash(color: string): void;
  shake(ms: number, strength: number): void;
  biome(className: string): void;
  rage(raged: boolean): void;
  readonly settings: Settings;
}

function h<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

function svgHeart(doc: Document, futuristic: boolean): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", "M12 21s-7.2-4.6-9.4-9.1C.8 8.2 3.1 4 7 4c2.1 0 3.9 1.1 5 2.7C13.1 5.1 14.9 4 17 4c3.9 0 6.2 4.2 4.4 7.9C19.2 16.4 12 21 12 21z");
  path.setAttribute("fill", "#e82222");
  svg.appendChild(path);
  if (futuristic) {
    const pulse = doc.createElementNS(ns, "polyline");
    pulse.setAttribute("points", "4,12 8,12 10,8 12,16 14,10 16,12 20,12");
    pulse.setAttribute("fill", "none");
    pulse.setAttribute("stroke", "#ffffff");
    pulse.setAttribute("stroke-width", "1.6");
    pulse.setAttribute("stroke-linecap", "round");
    svg.appendChild(pulse);
  }
  return svg;
}

function svgStarCoin(doc: Document): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const star = doc.createElementNS(ns, "polygon");
  star.setAttribute("points", "12,2 15,8.6 22,9.3 16.8,14 18.4,21 12,17.3 5.6,21 7.2,14 2,9.3 9,8.6");
  svg.appendChild(star);
  return svg;
}

function svgMic(doc: Document): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const p1 = doc.createElementNS(ns, "path");
  p1.setAttribute("d", "M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11z");
  svg.appendChild(p1);
  return svg;
}

const fmtTime = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function createArenaHud(root: HTMLElement, initial: Settings, on: HudHandlers, opts: { devMode?: boolean } = {}): ArenaHud {
  const doc = root.ownerDocument;
  const settings: Settings = { ...initial };
  root.replaceChildren();
  const rootClasses = ["arena", "biome-forest", "theme-ancient"];
  root.classList.add(...rootClasses);

  const backdrop = h(doc, "div", { class: "arena__backdrop", "aria-hidden": "true" });
  const stageHost = h(doc, "div", { class: "arena__stage", id: "stage", role: "region", "aria-label": "Battle stage" });
  const canvas = h(doc, "canvas", { class: "combat-overlay", id: "combat-overlay", "aria-hidden": "true" });
  const flashEl = h(doc, "div", { class: "flash", "aria-hidden": "true" });
  const toastEl = h(doc, "div", { class: "toast", role: "status", "aria-live": "polite" });
  const busy = h(doc, "div", { class: "busy", "aria-live": "polite" });
  busy.hidden = true;

  const actBanner = h(doc, "div", { class: "act-banner", "aria-live": "polite" });
  actBanner.hidden = true;
  const actEyebrow = h(doc, "p", { class: "act-banner__eyebrow" });
  const actTitle = h(doc, "h2", { class: "act-banner__title" });
  actBanner.append(actEyebrow, actTitle);

  stageHost.append(canvas, flashEl, toastEl, actBanner, busy);

  // ---- Top HUD: Player HP (left), Boss HP (center), Coins Pill + Gear (right) ----
  const top = h(doc, "header", { class: "hud-top" });
  const hpBar = h(doc, "div", { class: "hp-bar" });
  const hpBadge = h(doc, "div", { class: "hp-bar__badge" });
  hpBadge.appendChild(svgHeart(doc, false));
  const hpFrame = h(doc, "div", { class: "hp-bar__frame" });
  const hpTrack = h(doc, "div", { class: "hp-bar__track", role: "progressbar", "aria-label": "Player Health", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "100" });
  const hpFill = h(doc, "div", { class: "hp-bar__fill" });
  const hpNum = h(doc, "span", { class: "hp-bar__num" }, "100 / 100");
  hpTrack.appendChild(hpFill);
  hpFrame.append(hpTrack, hpNum);
  hpBar.append(hpBadge, hpFrame);

  const bossHud = h(doc, "div", { class: "boss-hud" });
  const bossMeta = h(doc, "div", { class: "boss-hud__meta" });
  const bossNameEl = h(doc, "span");
  const bossBurnEl = h(doc, "span", { class: "boss-hud__burn" }, "BURN");
  bossBurnEl.hidden = true;
  bossMeta.append(bossNameEl, bossBurnEl);
  const bossTrack = h(doc, "div", { class: "boss-hud__track", role: "progressbar", "aria-label": "Local Legend Health", "aria-valuemin": "0" });
  const bossFill = h(doc, "div", { class: "boss-hud__fill" });
  const bossTicks = h(doc, "div", { class: "boss-hud__ticks" });
  bossTicks.append(h(doc, "span"), h(doc, "span"), h(doc, "span"));
  const bossHpNum = h(doc, "span", { class: "boss-hud__hp" });
  bossTrack.append(bossFill, bossTicks, bossHpNum);
  bossHud.append(bossMeta, bossTrack);

  const rightTop = h(doc, "div", { class: "hud-right-top" });
  const nextStageBtn = h(doc, "button", { type: "button", class: "next-stage-btn", "aria-label": "Go to Next Level" }, "Next Level →");
  nextStageBtn.hidden = true;
  nextStageBtn.addEventListener("click", () => on.onNextStage());
  const coinsPill = h(doc, "div", { class: "coins-pill", "aria-label": "Coins" });
  const coinIcon = h(doc, "span", { class: "coins-pill__icon" });
  coinIcon.appendChild(svgStarCoin(doc));
  const coinSep = h(doc, "span", { class: "coins-pill__sep", "aria-hidden": "true" });
  const coinVal = h(doc, "span", { class: "coins-pill__val" }, `0/${COINS.WIN}`);
  coinsPill.append(coinIcon, coinSep, coinVal);
  const gearBtn = h(doc, "button", { type: "button", class: "gear-btn", "aria-label": "Settings", "aria-expanded": "false", "aria-controls": "settings" }, "⚙");
  rightTop.append(nextStageBtn, coinsPill, gearBtn);
  top.append(hpBar, bossHud, rightTop);

  // ---- Settings Drawer ----
  const drawer = h(doc, "section", { class: "settings", id: "settings", "aria-label": "Settings" });
  drawer.hidden = true;
  const toggles = new Map<keyof Settings, HTMLButtonElement>();
  const defs: [keyof Settings, string][] = [["ai", "AI Brain"], ["tts", "Voice"], ["mic", "Mic"], ["relaxed", "Relaxed mode"]];
  for (const [k, label] of defs) {
    const b = h(doc, "button", { type: "button", class: "toggle", "aria-pressed": String(settings[k]), "data-setting": k }, label);
    b.addEventListener("click", () => on.onSetting(k, !settings[k]));
    toggles.set(k, b);
    drawer.appendChild(b);
  }
  const calibBtn = h(doc, "button", { type: "button", class: "btn" }, "Re-center camera dodge");
  calibBtn.addEventListener("click", () => on.onCalibrate());
  const pauseBtn = h(doc, "button", { type: "button", class: "btn" }, "Pause Game (P)");
  pauseBtn.addEventListener("click", () => { drawer.hidden = true; gearBtn.setAttribute("aria-expanded", "false"); on.onPause(); });
  drawer.append(calibBtn, pauseBtn);
  gearBtn.addEventListener("click", () => {
    drawer.hidden = !drawer.hidden;
    gearBtn.setAttribute("aria-expanded", String(!drawer.hidden));
  });

  // ---- Right Collapsible Weapon Bar (Hidden by default; mouse-click tab to expand) ----
  const weaponDock = h(doc, "aside", { class: "weapon-dock", "aria-label": "Weapons" });
  const weaponTab = h(doc, "button", { type: "button", class: "weapon-tab", "aria-expanded": "false", "aria-label": "Toggle weapon bar" }, "‹");
  const weaponPanel = h(doc, "div", { class: "weapon-panel" });
  let weaponBarOpen = false;
  let cachedSlotRects: Record<WeaponId, Rect> | null = null;
  const invalidateRects = () => { cachedSlotRects = null; };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(invalidateRects) : null;
  ro?.observe(stageHost);
  weaponTab.addEventListener("click", () => {
    weaponBarOpen = !weaponBarOpen;
    invalidateRects();
    weaponDock.classList.toggle("is-open", weaponBarOpen);
    weaponTab.setAttribute("aria-expanded", String(weaponBarOpen));
    weaponTab.textContent = weaponBarOpen ? "›" : "‹";
  });

  const slotEls = new Map<WeaponId, { btn: HTMLButtonElement; dwell: HTMLElement; cd: HTMLElement }>();
  for (const wid of WEAPON_IDS) {
    const spec = WEAPONS[wid];
    const btn = h(doc, "button", { type: "button", class: "weapon-slot", "data-weapon": wid, "aria-label": spec.name });
    const img = h(doc, "img", { src: spec.icon, alt: spec.name });
    const dwell = h(doc, "div", { class: "weapon-slot__dwell" });
    const cd = h(doc, "div", { class: "weapon-slot__cd" });
    cd.hidden = true;
    btn.append(img, dwell, cd);
    btn.addEventListener("click", () => {
      if (opts.devMode || !lastCameraOn) { on.onSelectWeapon(wid); return; }
      api.toast("Move your camera hand onto the slot to equip!", "info");
    });
    slotEls.set(wid, { btn, dwell, cd });
    weaponPanel.appendChild(btn);
  }
  weaponDock.append(weaponTab, weaponPanel);

  // ---- Bottom-center Floating Subtitle + Textured Input Bar ----
  const bottom = h(doc, "section", { class: "hud-bottom", "aria-label": "Dialogue and Message" });
  const sub = h(doc, "div", { class: "subtitle is-empty", role: "log", "aria-live": "polite", "aria-label": "Dialogue" });
  const subName = h(doc, "strong");
  const subText = h(doc, "span");
  sub.append(subName, subText);

  const chat = h(doc, "form", { class: "chat", "aria-label": "Talk to the legend" });
  const ornament = h(doc, "span", { class: "chat__ornament", "aria-hidden": "true" }, "+");
  const input = h(doc, "input", { type: "text", class: "chat__input", maxlength: "240", autocomplete: "off", "aria-label": "Message to the legend", placeholder: "Write a message..." });
  const statusDot = h(doc, "span", { class: "chat__status-dot", "aria-hidden": "true" });
  const micBtn = h(doc, "button", { type: "button", class: "chat__mic", "aria-label": "Toggle Microphone", "aria-pressed": "false" });
  micBtn.appendChild(svgMic(doc));
  micBtn.addEventListener("click", () => on.onSetting("mic", !settings.mic));
  const wave = h(doc, "div", { class: "chat__wave", "aria-hidden": "true" });
  wave.append(h(doc, "span"), h(doc, "span"), h(doc, "span"), h(doc, "span"));
  chat.append(ornament, input, statusDot, micBtn, wave);
  chat.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = input.value.trim();
    if (t) { input.value = ""; on.onSend(t); }
  });
  bottom.append(sub, chat);

  // ---- Screens ----
  const screen = (id: string, label: string) => {
    const el = h(doc, "section", { class: `screen screen--${id}`, role: "dialog", "aria-modal": "true", "aria-label": label });
    el.hidden = true;
    return el;
  };
  const title = screen("title", "Title");
  const camErr = h(doc, "p", { class: "screen__err" });
  camErr.hidden = true;
  const playCam = h(doc, "button", { type: "button", class: "btn btn--primary btn--big" }, "Enable Camera & Enter Arena (Recommended)");
  playCam.addEventListener("click", () => void on.onStart(true));
  const playFallback = h(doc, "button", { type: "button", class: "btn btn--big" }, opts.devMode ? "Enter Arena (Dev Mode)" : "Play with Mouse & Keyboard");
  playFallback.addEventListener("click", () => void on.onStart(false));
  title.append(
    h(doc, "h2", {}, "SLASH IT OUT!"),
    camErr,
    playCam,
    playFallback,
  );

  const pause = screen("pause", "Paused");
  const resume = h(doc, "button", { type: "button", class: "btn btn--primary btn--big" }, "Resume");
  resume.addEventListener("click", () => on.onResume());
  pause.append(h(doc, "h2", {}, "Paused"), resume);

  const victory = screen("victory", "Victory");
  const vTitle = h(doc, "h2");
  const vLine = h(doc, "p");
  const vStats = h(doc, "ul", { class: "stats" });
  const again = h(doc, "button", { type: "button", class: "btn btn--primary btn--big" }, "Play Again");
  again.addEventListener("click", () => on.onReplay());
  victory.append(h(doc, "p", { class: "eyebrow" }, "Story Complete"), vTitle, vLine, vStats, again);

  const defeat = screen("defeat", "Defeat");
  const dLine = h(doc, "p");
  const replay = h(doc, "button", { type: "button", class: "btn btn--primary btn--big" }, "Retry Story");
  replay.addEventListener("click", () => on.onReplay());
  defeat.append(h(doc, "h2", {}, "Defeated"), h(doc, "p", { class: "coins-lost" }, "Coins lost → 0"), dLine, replay);

  root.append(backdrop, stageHost, top, drawer, weaponDock, bottom, title, pause, victory, defeat);

  let lastScreen = "";
  let lastTheme = "";
  let lastCameraOn = false;
  let lastHpPct = "";
  let lastHpText = "";
  let lastBossName = "";
  let lastBossPct = "";
  let lastBossText = "";
  let lastCoinsText = "";
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let subTimer: ReturnType<typeof setTimeout> | null = null;

  const api: ArenaHud = {
    stageHost, canvas,
    get settings() { return settings; },
    render(s, extra) {
      const spec = LEGENDS[s.currentStage];
      const themeCls = `theme-${spec.uiTheme}`;
      if (lastTheme !== themeCls) {
        lastTheme = themeCls;
        root.classList.remove("theme-ancient", "theme-lava", "theme-futuristic");
        root.classList.add(themeCls);
        hpBadge.replaceChildren(svgHeart(doc, spec.uiTheme === "futuristic"));
      }
      if (lastCameraOn !== extra.cameraOn) {
        lastCameraOn = extra.cameraOn;
        root.classList.toggle("has-camera", extra.cameraOn);
      }

      const hpPct = `${(s.maxPlayerHp > 0 ? Math.max(0, Math.min(100, (s.playerHp / s.maxPlayerHp) * 100)) : 0).toFixed(1)}%`;
      if (lastHpPct !== hpPct) {
        lastHpPct = hpPct;
        hpFill.style.width = hpPct;
        hpTrack.setAttribute("aria-valuenow", String(Math.round(s.playerHp)));
      }
      const hpText = `${Math.round(s.playerHp)} / ${s.maxPlayerHp}`;
      if (lastHpText !== hpText) {
        lastHpText = hpText;
        hpNum.textContent = hpText;
      }

      const l = currentLegend(s);
      const formSpec = formOf(spec, l.form);
      const bName = `${spec.actTitle} · ${formSpec.name}`;
      if (lastBossName !== bName) {
        lastBossName = bName;
        bossNameEl.textContent = bName;
        bossTrack.setAttribute("aria-valuemax", String(l.maxHp));
      }
      bossBurnEl.hidden = s.burnRemainingMs <= 0;
      const bPct = `${(l.maxHp > 0 ? Math.max(0, Math.min(100, (l.hp / l.maxHp) * 100)) : 0).toFixed(1)}%`;
      if (lastBossPct !== bPct) {
        lastBossPct = bPct;
        bossFill.style.width = bPct;
        bossTrack.setAttribute("aria-valuenow", String(Math.round(l.hp)));
      }
      const bText = `${Math.round(l.hp)} / ${l.maxHp}`;
      if (lastBossText !== bText) {
        lastBossText = bText;
        bossHpNum.textContent = bText;
      }

      const cText = `${s.coins}/${COINS.WIN}`;
      if (lastCoinsText !== cText) {
        lastCoinsText = cText;
        coinVal.textContent = cText;
      }
      const nextTarget = canAdvanceStage(s);
      nextStageBtn.hidden = !nextTarget;
      if (nextTarget) {
        nextStageBtn.title = `Realm coins: ${l.totalCoinsAwarded}/${COINS.PER_LEGEND}. Click to enter ${LEGENDS[nextTarget].actTitle} (${LEGENDS[nextTarget].title}) or stay for up to ${COINS.PER_LEGEND} coins.`;
      }

      // Weapons
      const cdSec = Math.ceil(s.weaponSwitchCooldownMs / 1000);
      for (const wid of WEAPON_IDS) {
        const slot = slotEls.get(wid)!;
        const active = s.weapon === wid;
        slot.btn.classList.toggle("is-active", active);
        slot.cd.hidden = active || cdSec <= 0;
        if (!active && cdSec > 0) slot.cd.textContent = `${cdSec}s`;
      }

      // Act / Phase banner
      if (s.actBanner) {
        actBanner.hidden = false;
        actEyebrow.textContent = s.actBanner.title;
        actTitle.textContent = s.actBanner.subtitle;
      } else {
        actBanner.hidden = true;
      }

      wave.classList.toggle("is-active", extra.speaking || settings.mic);
      api.rage(l.enraged);

      const want = s.screen === "playing" ? "" : s.screen;
      if (want !== lastScreen) {
        lastScreen = want;
        for (const [name, el] of [["title", title], ["paused", pause], ["victory", victory], ["defeat", defeat]] as const) {
          el.hidden = want !== name;
        }
        const focusTarget = want === "title" ? playCam : want === "paused" ? resume : want === "victory" ? again : want === "defeat" ? replay : null;
        focusTarget?.focus();
        if (want === "victory") {
          const e = ENDINGS[endingOf(s)];
          vTitle.textContent = e.title;
          vLine.textContent = e.line;
          vStats.replaceChildren(...[
            `Coins: ${s.coins}`, `Time: ${fmtTime(s.stats.elapsedMs)}`, `Tamed: ${s.stats.tamed} · Slain: ${s.stats.slain}`,
            `Attacks dodged: ${s.stats.attacksDodged}`, `Projectiles deflected: ${s.stats.projectilesSlashed}`,
          ].map((x) => h(doc, "li", {}, x)));
        }
        if (want === "defeat") dLine.textContent = `${formSpec.name} overwhelmed you. Every realm resets to Act I.`;
      }
      root.dataset["screen"] = s.screen;
      root.dataset["potential"] = String(potentialCoins(s));
    },
    subtitle(name, spans) {
      subName.textContent = name ? `${name}: ` : "";
      subText.replaceChildren();
      const hasText = spans.some((sp) => !sp.br && sp.text.trim().length > 0);
      appendDisplaySpans(subText, spans);
      sub.classList.toggle("is-empty", !hasText);
      if (subTimer) clearTimeout(subTimer);
      if (hasText) subTimer = setTimeout(() => sub.classList.add("is-empty"), 6500);
    },
    toast(text, tone = "info") {
      toastEl.textContent = text;
      toastEl.dataset["tone"] = tone;
      toastEl.classList.remove("is-on"); void toastEl.offsetWidth; toastEl.classList.add("is-on");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 1550);
    },
    setBusy(t) { busy.hidden = !t; busy.textContent = t ?? ""; playCam.disabled = !!t; },
    setCameraError(msg) {
      camErr.hidden = !msg;
      camErr.textContent = msg ?? "";
      if (msg) playCam.textContent = "Retry Camera";
    },
    setSettings(s) {
      Object.assign(settings, s);
      for (const [k, b] of toggles) b.setAttribute("aria-pressed", String(settings[k]));
      micBtn.setAttribute("aria-pressed", String(settings.mic));
      root.classList.toggle("relaxed", settings.relaxed);
    },
    setNote(t) { input.placeholder = t || "Write a message..."; },
    setHoverWeapon(weapon, progress) {
      for (const wid of WEAPON_IDS) {
        const el = slotEls.get(wid)!.dwell;
        el.style.opacity = weapon === wid ? String(Math.min(1, 0.25 + 0.75 * progress)) : "0";
      }
    },
    weaponSlotRects() {
      if (!weaponBarOpen) return null;
      if (cachedSlotRects) return cachedSlotRects;
      const host = stageHost.getBoundingClientRect();
      if (!host.width || !host.height) return null;
      const out = {} as Record<WeaponId, Rect>;
      for (const wid of WEAPON_IDS) {
        const r = slotEls.get(wid)!.btn.getBoundingClientRect();
        out[wid] = {
          x: (r.left - host.left) / host.width,
          y: (r.top - host.top) / host.height,
          w: r.width / host.width,
          h: r.height / host.height,
        };
      }
      cachedSlotRects = out;
      return out;
    },
    flash(color) {
      flashEl.style.setProperty("--flash", color);
      flashEl.classList.remove("is-on"); void flashEl.offsetWidth; flashEl.classList.add("is-on");
    },
    shake(ms, strength) {
      if (root.classList.contains("reduced-motion") || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      stageHost.style.setProperty("--shake", `${Math.round(4 + 10 * strength)}px`);
      stageHost.style.setProperty("--shake-ms", `${ms}ms`);
      stageHost.classList.remove("is-shaking"); void stageHost.offsetWidth; stageHost.classList.add("is-shaking");
    },
    biome(cls) {
      for (const id of STAGE_IDS) root.classList.remove(LEGENDS[id].biome);
      root.classList.add(cls);
    },
    rage(raged) {
      root.classList.toggle("is-raged", raged);
    },
  };
  api.setSettings(settings);
  return api;
}
