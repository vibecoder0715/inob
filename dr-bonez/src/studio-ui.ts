// The studio around the stage. The stage fills the screen; on top sit the title, a quiz bar with a
// Stop button, and the dock (chat, Send, Mic, Controls). Everything else lives in the movable,
// minimizable Controls window (hidden until asked for): Quiz, Views, Parts, Moves, Log, Settings.
// Plain DOM built with textContent only.
import type { DisplaySpan } from "@inob/core";
import { FOCUS_VIEWS, PARTS, PART_IDS, type AnatomyPartId, type FocusViewId, type PartCategory } from "./bone-catalog.ts";
import type { AnatomyState, LayerMode } from "./anatomy-store.ts";
import { appendSpans } from "./bubble-overlay.ts";
import { createDecorations } from "./decorations.ts";
import { createFloatWindow, type FloatWindow } from "./float-window.ts";
import { MOVES, type MoveId } from "./motion-director.ts";

export interface Settings { ai: boolean; tts: boolean; mic: boolean; captions: boolean; wander: boolean; reducedMotion: boolean }
export const DEFAULT_SETTINGS: Settings = { ai: true, tts: true, mic: false, captions: true, wander: true, reducedMotion: false };
const SETTINGS_KEY = "dr-bonez.settings";

export function loadSettings(storage: Pick<Storage, "getItem"> | null): Settings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    const out = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) if (typeof v[k] === "boolean") out[k] = v[k];
    out.mic = false;                     // the mic only ever starts from an explicit click
    return out;
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: Settings): void {
  try { storage?.setItem(SETTINGS_KEY, JSON.stringify({ ...s, mic: false })); } catch { /* private mode */ }
}

export interface UiHandlers {
  onView(view: FocusViewId): void;
  onRotate(delta: number): void;
  onZoom(factor: number | "reset"): void;
  onLayer(mode: LayerMode): void;
  onSelect(part: AnatomyPartId): void;
  onToggleDetach(part: AnatomyPartId): void;
  onResetBody(): void;
  onQuizStart(): void;
  onQuizStop(): void;
  /** Ask the current question again. */
  onQuizRepeat(): void;
  /** Reveal the answer, then ask a new question (no marks lost). */
  onQuizChange(): void;
  onMove(move: MoveId): void;
  onSend(text: string): void;
  onMic(on: boolean): void;
  onSettings(s: Settings): void;
  onClearSelection(): void;
  /** Escape outside text fields: stop the quiz, or cut him off mid-sentence. */
  onInterrupt(): void;
}

export interface StudioUi {
  readonly stageHost: HTMLElement;
  readonly controls: FloatWindow;
  /** The chat dock at the bottom (he stays above it). */
  readonly dock: HTMLElement;
  render(state: AnatomyState): void;
  setQuizStatus(text: string): void;
  addTranscript(who: string, spans: DisplaySpan[] | string): void;
  setMicState(on: boolean, note?: string): void;
  setPartial(text: string): void;
  setBusy(text: string | null): void;
  readonly settings: Settings;
}

const CATEGORY_LABEL: Record<PartCategory, string> = { bone: "Bones", joint: "Joints", ligament: "Ligaments", tendon: "Tendons" };
const LAYERS: { mode: LayerMode; label: string }[] = [
  { mode: "all", label: "All Layers" },
  { mode: "soft_focus", label: "Highlight Tendons & Ligaments" },
  { mode: "bones_only", label: "Bones Only" },
];
const VIEW_ORDER: FocusViewId[] = ["front", "back", "skull", "spine", "hand", "foot", "knee"];
const TABS = [
  { id: "quiz", label: "Quiz" }, { id: "views", label: "Views" }, { id: "parts", label: "Parts" },
  { id: "moves", label: "Moves" }, { id: "log", label: "Log" }, { id: "settings", label: "Settings" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function h<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

export function createStudioUi(root: HTMLElement, initial: Settings, on: UiHandlers): StudioUi {
  const doc = root.ownerDocument;
  const settings: Settings = { ...initial };
  root.replaceChildren();
  root.classList.add("studio");

  // ---- stage (full screen) with decorations, quiz bar, busy pill ----
  const stageHost = h(doc, "div", { class: "studio__stage", id: "stage", role: "group", "aria-label": "Dr. Bonez 3D model. Tap a part to learn about it. Hold a part for 1 second, then drag it anywhere to pull it out; drop it on him to put it back. Drag to turn him; scroll or pinch to make him bigger or smaller." });
  const deco = createDecorations(doc);
  const quizBar = h(doc, "div", { class: "bz-quizbar", role: "group", "aria-label": "Quiz in progress" });
  const quizBarStatus = h(doc, "span", { class: "bz-quizbar__status", "aria-live": "polite" });
  const quizBarStop = h(doc, "button", { type: "button", class: "chip chip--danger" }, "✋ Stop Quiz");
  quizBarStop.addEventListener("click", () => on.onQuizStop());
  const quizBtn = (cls: string, icon: string, label: string, hint: string, fn: () => void) => {
    const b = h(doc, "button", { type: "button", class: `chip ${cls}`, "aria-label": hint, title: hint });
    b.append(h(doc, "span", { class: "bz-ico", "aria-hidden": "true" }, icon), h(doc, "span", { class: "bz-lbl" }, label));
    b.addEventListener("click", fn);
    return b;
  };
  const quizBarRepeat = quizBtn("chip--repeat", "🔁", "Repeat", "Repeat the question", () => on.onQuizRepeat());
  const quizBarChange = quizBtn("chip--change", "⏭", "Change", "Change the question: I will show the answer first, and you lose no marks", () => on.onQuizChange());
  quizBar.append(quizBarStatus, quizBarRepeat, quizBarChange, quizBarStop);
  quizBar.hidden = true;
  const busy = h(doc, "div", { class: "studio__busy", "aria-live": "polite" });
  busy.hidden = true;
  stageHost.append(deco.back, deco.front, quizBar, busy);

  // ---- title ----
  const header = h(doc, "header", { class: "studio__top" });
  const title = h(doc, "div", { class: "studio__title" });
  title.append(h(doc, "h1", {}, "Dr. Bonez"), h(doc, "p", {}, "Haunted Anatomy Class"));
  header.append(title);

  // ---- dock: chat, Send, Mic, Controls ----
  const chat = h(doc, "form", { class: "chat bz-dock", "aria-label": "Ask Dr. Bonez" });
  const input = h(doc, "input", { type: "text", class: "chat__input", placeholder: "Ask Dr. Bonez...", "aria-label": "Message to Dr. Bonez", maxlength: "300", autocomplete: "off" });
  const send = h(doc, "button", { type: "submit", class: "chip chip--primary", "aria-label": "Send" });
  send.append(h(doc, "span", { class: "bz-ico", "aria-hidden": "true" }, "➤"), h(doc, "span", { class: "bz-lbl" }, "Send"));
  const mic = h(doc, "button", { type: "button", class: "chip chip--mic", "aria-pressed": "false", "aria-label": "Mic" });
  const micLbl = h(doc, "span", { class: "bz-lbl" }, "Mic");
  mic.append(h(doc, "span", { class: "bz-ico", "aria-hidden": "true" }, "🎤"), micLbl);
  const controlsBtn = h(doc, "button", { type: "button", class: "chip chip--controls", "aria-expanded": "false", "aria-controls": "bz-controls", "aria-label": "Controls" });
  controlsBtn.append(h(doc, "span", { class: "bz-ico", "aria-hidden": "true" }, "🕸"), h(doc, "span", { class: "bz-lbl" }, "Controls"));
  mic.addEventListener("click", () => on.onMic(!settings.mic));
  let voiceFilled = false;
  input.addEventListener("input", () => { voiceFilled = false; });
  const micNote = h(doc, "p", { class: "bz-mic-note", role: "status", "aria-live": "polite" });
  micNote.hidden = true;
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  chat.append(input, send, mic, controlsBtn, micNote);
  chat.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    on.onSend(text);
  });

  // ---- the Controls window ----
  const controls = createFloatWindow(doc, {
    id: "bz-controls",
    title: "Controls",
    returnFocus: () => controlsBtn,
    onChange: (w) => controlsBtn.setAttribute("aria-expanded", String(w.isOpen && !w.isMinimized)),
  });
  controlsBtn.addEventListener("click", () => {
    if (!controls.isOpen) controls.open();
    else if (controls.isMinimized) controls.setMinimized(false);
    else controls.close();
  });
  const tabList = h(doc, "div", { class: "bz-tabs", role: "tablist", "aria-label": "Control sections" });
  const tabs = new Map<TabId, { tab: HTMLButtonElement; panel: HTMLElement }>();
  for (const t of TABS) {
    const tab = h(doc, "button", { type: "button", role: "tab", class: "bz-tab", id: `bz-tab-${t.id}`, "aria-controls": `bz-panel-${t.id}`, "aria-selected": "false", tabindex: "-1", "data-tab": t.id }, t.label);
    const panel = h(doc, "div", { role: "tabpanel", class: `bz-panel bz-panel--${t.id}`, id: `bz-panel-${t.id}`, "aria-labelledby": tab.id });
    panel.hidden = true;
    tab.addEventListener("click", () => selectTab(t.id));
    tabs.set(t.id, { tab, panel });
    tabList.appendChild(tab);
  }
  const selectTab = (id: TabId, focus = false) => {
    for (const [k, { tab, panel }] of tabs) {
      const on = k === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (on && focus) tab.focus();
    }
  };
  tabList.addEventListener("keydown", (e) => {
    const ids = TABS.map((t) => t.id);
    const cur = ids.findIndex((id) => tabs.get(id)!.tab.getAttribute("aria-selected") === "true");
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    selectTab(ids[(cur + step + ids.length) % ids.length]!, true);
  });
  const panel = (id: TabId) => tabs.get(id)!.panel;
  controls.body.append(tabList, ...[...tabs.values()].map((t) => t.panel));
  selectTab("quiz");

  // Quiz
  const quizStart = h(doc, "button", { type: "button", class: "chip chip--primary" }, "Start Quiz");
  const quizStop = h(doc, "button", { type: "button", class: "chip chip--danger" }, "Stop Quiz");
  const quizStatus = h(doc, "p", { class: "quiz__status", "aria-live": "polite" });
  quizStart.addEventListener("click", () => on.onQuizStart());
  quizStop.addEventListener("click", () => on.onQuizStop());
  quizStop.hidden = true;
  quizStatus.hidden = true;
  const quizRow = h(doc, "div", { class: "bz-row" });
  const quizRepeat = h(doc, "button", { type: "button", class: "chip chip--repeat" }, "🔁 Repeat question");
  const quizChange = h(doc, "button", { type: "button", class: "chip chip--change" }, "⏭ Change question");
  quizRepeat.addEventListener("click", () => on.onQuizRepeat());
  quizChange.addEventListener("click", () => on.onQuizChange());
  quizRepeat.hidden = quizChange.hidden = true;
  quizRow.append(quizStart, quizRepeat, quizChange, quizStop);
  panel("quiz").append(
    h(doc, "p", {}, "5 spooky questions. Answer by tapping the bone on Dr. Bonez, picking it under Parts, or saying it."),
    quizRow, quizStatus,
    h(doc, "p", { class: "hint" }, "Missed it? Say \"repeat the question\". Stuck? Say \"change the question\": I show the answer first, you lose no marks. Had enough? Press Stop, hit Esc, or say \"stop\"."),
  );

  // Views: focus views, turning, zoom, layers
  const viewButtons = new Map<FocusViewId, HTMLButtonElement>();
  const viewGrid = h(doc, "div", { class: "bz-grid", role: "group", "aria-label": "Focus views" });
  for (const id of VIEW_ORDER) {
    const b = h(doc, "button", { type: "button", class: `chip view-card view-card--${id}`, "aria-pressed": "false", "data-view": id }, FOCUS_VIEWS[id].label);
    b.addEventListener("click", () => on.onView(id));
    viewButtons.set(id, b);
    viewGrid.appendChild(b);
  }
  const spin = h(doc, "div", { class: "bz-row", role: "group", "aria-label": "Turn and zoom" });
  const mk = (label: string, text: string, fn: () => void) => { const b = h(doc, "button", { type: "button", class: "chip", "aria-label": label }, text); b.addEventListener("click", fn); return b; };
  spin.append(
    mk("Rotate left", "⟲", () => on.onRotate(-Math.PI / 4)),
    mk("Rotate right", "⟳", () => on.onRotate(Math.PI / 4)),
    mk("Make smaller", "−", () => on.onZoom(1 / 1.25)),
    mk("Normal size", "1:1", () => on.onZoom("reset")),
    mk("Make bigger", "+", () => on.onZoom(1.25)),
  );
  const layerBar = h(doc, "div", { class: "layer-bar", role: "radiogroup", "aria-label": "Layer mode" });
  const layerButtons = new Map<LayerMode, HTMLButtonElement>();
  for (const l of LAYERS) {
    const b = h(doc, "button", { type: "button", role: "radio", class: "chip", "aria-checked": "false", "data-layer": l.mode }, l.label);
    b.addEventListener("click", () => on.onLayer(l.mode));
    layerButtons.set(l.mode, b);
    layerBar.appendChild(b);
  }
  panel("views").append(h(doc, "h3", {}, "Look at"), viewGrid, h(doc, "h3", {}, "Turn & size"), spin, h(doc, "h3", {}, "Layers"), layerBar);

  // Parts: keyboard-accessible directory and the popped-out tray
  const list = h(doc, "div", { role: "listbox", "aria-label": "Parts", class: "directory__list" });
  const items = new Map<AnatomyPartId, HTMLElement>();
  for (const cat of ["bone", "joint", "ligament", "tendon"] as PartCategory[]) {
    const group = h(doc, "div", { role: "group", "aria-label": CATEGORY_LABEL[cat], class: `directory__group directory__group--${cat}` });
    list.appendChild(group);
    for (const id of PART_IDS.filter((p) => PARTS[p].category === cat)) {
      const li = h(doc, "div", { role: "option", tabindex: "-1", "aria-selected": "false", "data-part": id, class: `directory__item cat-${cat}` });
      li.append(h(doc, "span", { class: "directory__label" }, PARTS[id].label));
      const tag = h(doc, "span", { class: "directory__out" }, "out");
      tag.hidden = true;
      li.append(tag);
      li.addEventListener("click", () => { focusItem(id); on.onSelect(id); });
      items.set(id, li);
      group.appendChild(li);
    }
  }
  let focused: AnatomyPartId = PART_IDS[0];
  const focusItem = (id: AnatomyPartId, move = true) => {
    items.get(focused)?.setAttribute("tabindex", "-1");
    focused = id;
    const li = items.get(id)!;
    li.setAttribute("tabindex", "0");
    if (move) li.focus();
  };
  focusItem(focused, false);
  list.addEventListener("keydown", (e) => {
    const order = PART_IDS as readonly AnatomyPartId[];
    const i = order.indexOf(focused);
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); focusItem(order[(i + 1) % order.length]!); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); focusItem(order[(i - 1 + order.length) % order.length]!); }
    else if (e.key === "Home") { e.preventDefault(); focusItem(order[0]!); }
    else if (e.key === "End") { e.preventDefault(); focusItem(order[order.length - 1]!); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); on.onSelect(focused); }
    else if (e.key === "d" || e.key === "D") { e.preventDefault(); on.onToggleDetach(focused); }
  });
  const tray = h(doc, "div", { class: "tray", role: "group", "aria-label": "Popped-out parts" });
  const trayList = h(doc, "ul", { class: "tray__list" });
  const putBack = h(doc, "button", { type: "button", class: "chip" }, "Put All Back");
  putBack.addEventListener("click", () => on.onResetBody());
  tray.append(h(doc, "h3", {}, "Torn out"), trayList, putBack);
  tray.hidden = true;
  panel("parts").append(h(doc, "p", { class: "hint" }, "Enter: learn about it · D: tear it out or put it back"), list, tray);

  // Moves
  const moveGrid = h(doc, "div", { class: "bz-grid", role: "group", "aria-label": "Moves" });
  for (const m of MOVES) {
    const b = h(doc, "button", { type: "button", class: "chip", "data-move": m.id }, m.label);
    b.addEventListener("click", () => on.onMove(m.id));
    moveGrid.appendChild(b);
  }
  panel("moves").append(moveGrid, h(doc, "p", { class: "hint" }, "Turn on Wander in Settings and he strolls around by himself when you leave him alone."));

  // Log
  const log = h(doc, "ol", { class: "transcript__log", "aria-live": "off" });
  panel("log").append(log);

  // Settings
  const toggles = {} as Record<keyof Settings, HTMLButtonElement>;
  const toggleDefs: [keyof Settings, string][] = [["ai", "AI"], ["tts", "Voice"], ["captions", "Bubble"], ["wander", "Wander"], ["reducedMotion", "Reduced Motion"]];
  const settingsBar = h(doc, "div", { class: "bz-grid", role: "group", "aria-label": "Settings" });
  for (const [key, label] of toggleDefs) {
    const b = h(doc, "button", { type: "button", class: "chip", "aria-pressed": String(settings[key]), "data-setting": key }, label);
    b.addEventListener("click", () => {
      settings[key] = !settings[key];
      b.setAttribute("aria-pressed", String(settings[key]));
      on.onSettings({ ...settings });
    });
    toggles[key] = b;
    settingsBar.appendChild(b);
  }
  panel("settings").append(settingsBar);

  root.append(stageHost, header, chat, controls.element);

  // global keys (never while typing): Escape stops a quiz or his talking, and clears the selection
  doc.addEventListener("keydown", (e) => {
    if (isTyping(e.target) || e.key !== "Escape") return;
    on.onInterrupt();
    on.onClearSelection();
  });

  const applyMotionClass = () => root.classList.toggle("reduced-motion", settings.reducedMotion);
  applyMotionClass();

  return {
    stageHost,
    controls,
    dock: chat,
    get settings() { return settings; },
    render(s) {
      for (const [id, b] of viewButtons) b.setAttribute("aria-pressed", String(s.focusView === id));
      for (const [m, b] of layerButtons) b.setAttribute("aria-checked", String(s.layerMode === m));
      for (const [id, li] of items) {
        li.setAttribute("aria-selected", String(s.selectedPart === id));
        (li.querySelector(".directory__out") as HTMLElement).hidden = !s.detached.includes(id);
      }
      trayList.replaceChildren(...s.detached.map((p) => {
        const li = h(doc, "li");
        const b = h(doc, "button", { type: "button", class: "chip chip--small", "aria-label": `Put back ${PARTS[p].label}` }, `↩ ${PARTS[p].label}`);
        b.addEventListener("click", () => on.onToggleDetach(p));
        li.appendChild(b);
        return li;
      }));
      tray.hidden = !s.detached.length;
      putBack.disabled = !s.detached.length;
      quizStart.hidden = s.quiz.active;
      quizStop.hidden = !s.quiz.active;
      quizRepeat.hidden = quizChange.hidden = !s.quiz.active;
      for (const b of [quizBarRepeat, quizBarChange, quizRepeat, quizChange]) b.disabled = !s.quiz.awaiting;   // only while a question is open
      quizBar.hidden = !s.quiz.active;
      for (const [k, b] of Object.entries(toggles)) b.setAttribute("aria-pressed", String(settings[k as keyof Settings]));
      applyMotionClass();
    },
    setQuizStatus(text) {
      quizStatus.textContent = text;
      quizStatus.hidden = !text;
      quizBarStatus.textContent = text;
    },
    addTranscript(who, spans) {
      const li = h(doc, "li");
      li.appendChild(h(doc, "strong", {}, `${who}: `));
      const body = h(doc, "span");
      if (typeof spans === "string") body.textContent = spans; else appendSpans(body, spans);
      li.appendChild(body);
      log.appendChild(li);
      while (log.children.length > 80) log.firstElementChild?.remove();
    },
    setMicState(onState, note) {
      settings.mic = onState;
      mic.setAttribute("aria-pressed", String(onState));
      micLbl.textContent = onState ? "Listening" : "Mic";
      chat.classList.toggle("is-listening", onState);
      input.placeholder = onState ? "Listening... just talk" : "Ask Dr. Bonez...";
      if (noteTimer) clearTimeout(noteTimer);
      micNote.textContent = note ?? "";
      micNote.hidden = !note;
      if (note) noteTimer = setTimeout(() => { micNote.hidden = true; }, onState ? 5000 : 9000);
    },
    setPartial(text) {
      if (text === "…") { input.placeholder = "Hearing you..."; return; }
      if (!text) {
        if (voiceFilled) input.value = "";
        voiceFilled = false;
        input.placeholder = settings.mic ? "Listening... just talk" : "Ask Dr. Bonez...";
        return;
      }
      // live words go into the text bar, unless the student is typing there
      if (input.value && !voiceFilled) return;
      input.value = text;
      voiceFilled = true;
    },
    setBusy(text) { busy.hidden = !text; busy.textContent = text ?? ""; },
  };
}
