// Dr. Bonez entry point: wires the pure anatomy store to the stage, the bubble, the quiz, the
// studio UI, chat + mic, and the AI with a seamless offline fallback.
import { splitSentences, systemClock } from "@inob/runtime";
import { unlockAudioContext, unlockWebSpeech } from "@inob/adapters/tts";
import { createVoiceInput } from "./voice-input.ts";
import "@fontsource/creepster/400.css";
import "@fontsource/chewy/400.css";
import "./styles.css";
import { FOCUS_VIEWS, LINES, PARTS, anatomyKnowledge, isPartId, labelOf, regionOf, type AnatomyPartId, type FocusViewId, type RegionId } from "./bone-catalog.ts";
import { contextLines, createAnatomyStore } from "./anatomy-store.ts";
import { classifyUserInput, findParts, isCommand, offlineReply, type UserIntent } from "./offline-matcher.ts";
import { OBJECT_ID, bootScene } from "./scene-controller.ts";
import { createBonezVoice } from "./bonez-voice.ts";
import { createBubbleOverlay } from "./bubble-overlay.ts";
import { createQuizController } from "./quiz-controller.ts";
import { createPartInteraction } from "./part-interaction.ts";
import { createStudioUi, loadSettings, saveSettings, type Settings } from "./studio-ui.ts";
import { createMotionDirector, type MoveId } from "./motion-director.ts";

const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get("seed") ?? "", 10);
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
/** Seed for picking a replacement question (fixed by ?seed= so tests can repeat it). */
let changes = 0;
const changeSeed = (): number => (Number.isFinite(seedParam) ? seedParam + 101 * ++changes : randomSeed());
const storage = (() => { try { return globalThis.localStorage; } catch { return null; } })();
const prefersReduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

async function main(): Promise<void> {
  const root = document.getElementById("app")!;
  let settings: Settings = loadSettings(storage);
  if (params.get("ai") === "off") settings = { ...settings, ai: false };
  if (params.get("tts") === "off") settings = { ...settings, tts: false };
  if (params.get("wander") === "off") settings = { ...settings, wander: false };
  const store = createAnatomyStore();
  // Handlers call into controllers created after the stage loads.
  const later: {
    select?: (p: AnatomyPartId) => void; toggle?: (p: AnatomyPartId) => void; send?: (t: string) => void; mic?: (on: boolean) => void;
    settings?: (s: Settings) => void; zoom?: (f: number | "reset") => void; move?: (m: MoveId) => void; interrupt?: (spoken: boolean) => void; activity?: () => void;
  } = {};
  const ui = createStudioUi(root, settings, {
    onView: (view) => { later.activity?.(); store.dispatch({ type: "SET_FOCUS_VIEW", view }); },
    onRotate: (delta) => { later.activity?.(); store.dispatch({ type: "SET_ROTATION", radians: store.state.rotationY + delta }); },
    onZoom: (f) => later.zoom?.(f),
    onMove: (m) => later.move?.(m),
    onInterrupt: () => later.interrupt?.(false),
    onLayer: (mode) => store.dispatch({ type: "SET_LAYER_MODE", mode }),
    onSelect: (p) => later.select?.(p),
    onToggleDetach: (p) => later.toggle?.(p),
    onResetBody: () => store.dispatch({ type: "RESET_BODY" }),
    onQuizStart: () => { later.activity?.(); quiz?.start(Number.isFinite(seedParam) ? seedParam : randomSeed()); },
    onQuizStop: () => quiz?.stop(),
    onQuizRepeat: () => { later.activity?.(); quiz?.repeat(); },
    onQuizChange: () => { later.activity?.(); quiz?.change(changeSeed()); },
    onSend: (t) => later.send?.(t),
    onMic: (on) => later.mic?.(on),
    onSettings: (s) => later.settings?.(s),
    onClearSelection: () => store.dispatch({ type: "CLEAR_SELECTION" }),
  });
  store.subscribe((s) => ui.render(s));
  ui.render(store.state);
  ui.setBusy("Loading Dr. Bonez...");

  const reduced = () => ui.settings.reducedMotion || !!prefersReduced?.matches;
  let quiz: ReturnType<typeof createQuizController> | null = null;
  // Primary voice: cloned GPT-SoVITS when local GPU server is running, falling back to browser WebSpeechTts.
  const voice = createBonezVoice("/api", OBJECT_ID);
  const scene = await bootScene(ui.stageHost, { features: { ai: settings.ai, tts: settings.tts, mic: true, camera: false }, reducedMotion: reduced, transports: { tts: voice.tts } });
  const { rt, obj } = scene;
  ui.setBusy(null);
  // He stays out from under the chat dock (and everything else at the edges) on PC and phone.
  scene.setInsets(() => {
    const s = ui.stageHost.getBoundingClientRect(), d = ui.dock.getBoundingClientRect();
    const narrow = s.width < 700;
    return { top: narrow ? 64 : 14, left: 10, right: 10, bottom: Math.max(12, s.bottom - d.top + 12) };
  });

  const bubble = createBubbleOverlay({
    host: ui.stageHost, rt, objectId: obj.id,
    anchor: () => scene.regionBounds("skull") ?? obj.render.getScreenBounds(),
    partBounds: (p) => obj.render.getPartScreenBounds?.(p) ?? null,
    partHit: (p, x, y) => obj.render.pick(x, y).part === p,
  });
  bubble.setEnabled(settings.captions);
  const setSource = (s: string) => bubble.setSource(s);
  // While his voice renders (a few seconds per line) the bubble shows "..." so he never seems frozen.
  const say0 = obj.say.bind(obj);
  obj.say = (text, o) => { if (rt.features.tts) bubble.waiting(); return say0(text, o); };

  quiz = createQuizController({
    store, rt, obj, clock: systemClock, setSource,
    showAnswer: (p) => scene.highlightRegion(p),
    onStatus: (t) => ui.setQuizStatus(t),
  });
  // ---- body moves: walking, turning, dancing; wandering on his own when left alone ----
  const director = createMotionDirector({
    scene, obj, clock: systemClock,
    turnBy: (delta) => store.dispatch({ type: "SET_ROTATION", radians: store.state.rotationY + delta }),
    canWalk: () => scene.freeView,
    canWander: () => ui.settings.wander && !reduced() && !store.state.quiz.active && !ui.controls.element.matches(".is-dragging") && document.visibilityState === "visible",
  });
  director.setWander(settings.wander);
  later.activity = () => director.noteActivity();
  later.move = (m) => { director.noteActivity(); void director.run(m); };
  later.zoom = (f) => { director.noteActivity(); scene.zoomAt(f === "reset" ? 1 / scene.zoom : f); };
  /** Esc, the Stop button, or "stop!": end the quiz, else cut him off (and say so when asked by voice/text). */
  later.interrupt = (spoken) => {
    director.stop();
    ui.setBusy(null);
    if (store.state.quiz.active) { quiz!.stop(); return; }
    obj.stopSpeaking();
    if (spoken) { setSource("Fact"); obj.play("Nod"); void obj.say(LINES.hush); }
  };

  const interaction = createPartInteraction({
    store, scene, obj, setSource,
    onGesture: () => director.noteActivity(),
    quizAnswer: (p) => quiz!.answerPart(p),
    setCallouts: (v) => bubble.setCallouts(FOCUS_VIEWS[v].callouts ?? null),
    explain: (r) => explain(r),
    showAndTell: () => !reduced(),
  });

  // Views also speak their line.
  store.subscribe((_s, effects) => {
    for (const e of effects) if (e.type === "view") { setSource("Fact"); void obj.say(FOCUS_VIEWS[e.view as FocusViewId].spoken); }
  });

  later.select = (p) => { director.noteActivity(); interaction.select(p); };
  later.toggle = (p) => { director.noteActivity(); interaction.toggleDetach(p); };

  // ---- transcript ----
  rt.on("subtitle", (m) => ui.addTranscript(m.name, m.display));
  rt.on("ai_tag", (m) => {
    if (m.objectId !== obj.id || m.kind !== "part") return;
    const region = regionOf(m.value);
    if (!region) return;
    scene.highlightRegion(region);
  });
  rt.on("ai_thinking", (m) => { if (m.objectId === obj.id) ui.setBusy(LINES.aiThinking); });
  rt.on("ai_loading", (m) => { if (m.objectId === obj.id) ui.setBusy(`Waking up ${m.model}...`); });
  rt.on("ai_token", (m) => { if (m.objectId === obj.id) ui.setBusy(null); });

  // ---- what Dr. Bonez knows: the catalog goes into his prompt, never onto the screen ----
  function aiContext(focus: readonly RegionId[]): string[] {
    const s = store.state;
    const f = [...focus, ...(s.selectedPart ? [s.selectedPart] : [])];
    return [...anatomyKnowledge(f), ...contextLines(s, (p) => PARTS[p].label)];
  }
  /** A clicked part, explained by the AI in his own words (false: speak the canned fact instead). */
  async function explain(region: RegionId): Promise<boolean> {
    if (!rt.features.ai || !obj.hasAI) return false;
    const label = labelOf(region);
    const tag = isPartId(region) ? `[part:${region}]` : "";
    ui.setBusy(LINES.aiThinking);
    const res = await obj.askAI(`Tell me about the ${label}.`, {
      extraContext: aiContext([region]),
      instruction: `The student just clicked your ${label}. Start with [action:Point]${tag ? ` and ${tag}` : ""}, then explain it in 1 or 2 short, exact, funny sentences using the facts you know.`,
      saveToHistory: false,
    });
    ui.setBusy(null);
    return res.ok || res.code === "aborted";
  }

  // ---- chat: commands, quiz answers, AI, offline facts ----
  let factTurn = 0;
  const speakOffline = (intent: UserIntent, source = "Offline Fact") => {
    setSource(source);
    if (intent.kind === "part") { scene.highlightRegion(intent.part); obj.play("Point"); }
    if (intent.kind === "tendon_vs_ligament") { obj.play("Point"); }
    void obj.say(offlineReply(intent, factTurn++));
  };
  const runCommand = (i: UserIntent) => {
    switch (i.kind) {
      case "view": store.dispatch({ type: "SET_FOCUS_VIEW", view: i.view }); break;
      case "layer": store.dispatch({ type: "SET_LAYER_MODE", mode: i.mode }); setSource("Fact"); void obj.say(offlineReply(i)); break;
      case "quiz_start": quiz!.start(Number.isFinite(seedParam) ? seedParam : randomSeed()); break;
      case "quiz_stop": quiz!.stop(); break;
      case "quiz_repeat": quiz!.repeat(); break;
      case "quiz_change": quiz!.change(changeSeed()); break;
      case "hush": later.interrupt!(true); break;
      case "reset_body": store.dispatch({ type: "RESET_BODY" }); break;
      case "detach": if (!store.state.detached.includes(i.part)) store.dispatch({ type: "DETACH_PART", part: i.part }); break;
      default: break;
    }
  };
  const handleText = async (text: string, via: "You" | "You (voice)") => {
    ui.addTranscript(via, text);
    rt.userText(text, obj.id);
    director.noteActivity();
    const intent = classifyUserInput(text, { quiz: store.state.quiz.active });
    // "stop", "repeat the question" and "change the question" always win, even mid-quiz, so they are never graded as answers
    if (intent.kind === "hush" || intent.kind === "quiz_stop" || intent.kind === "quiz_repeat" || intent.kind === "quiz_change") { runCommand(intent); return; }
    if (await quiz!.answerText(text)) return;
    if (isCommand(intent)) { runCommand(intent); return; }
    if (intent.kind === "medical" || !rt.features.ai || !obj.hasAI) { speakOffline(intent, rt.features.ai ? "Fact" : "Offline Fact"); return; }
    ui.setBusy(LINES.aiThinking);
    const res = await obj.askAI(text, { extraContext: aiContext(findParts(text)) });
    ui.setBusy(null);
    if (!res.ok && res.code !== "aborted") speakOffline(intent);
  };
  later.send = (t) => void handleText(t, "You");

  // Unlock browser audio & speechSynthesis on the first user interaction (autoplay policy).
  let audioUnlocked = false;
  const unlockAudio = () => {
    audioUnlocked = true;
    unlockAudioContext();
    unlockWebSpeech();
  };
  for (const ev of ["pointerdown", "keydown", "click"] as const) {
    window.addEventListener(ev, unlockAudio, { once: true, capture: true, passive: true });
  }

  // ---- mic (explicit click only): browser speech, local Whisper, or cloud /api/stt ----
  const voiceIn = createVoiceInput({
    rt, target: obj.id,
    onStatus: (s) => ui.setMicState(s.on, s.note),
    onPartial: (t) => ui.setPartial(t),
  });
  later.mic = (on) => {
    unlockAudio();
    director.noteActivity();
    if (on) rt.stopAllSpeech();
    void voiceIn.setOn(on);
  };
  rt.on("user_voice", (m) => { ui.setPartial(""); void handleText(m.text, "You (voice)"); });

  // ---- live settings ----
  later.settings = (s) => {
    rt.setFeatures({ ai: s.ai, tts: s.tts });
    bubble.setEnabled(s.captions);
    director.setWander(s.wander);
    if (s.reducedMotion) director.stop();
    saveSettings(storage, s);
    ui.render(store.state);
  };

  // ---- go ----
  setSource("Fact");
  obj.play("Wave");
  // Render his most common lines in the background after the greeting, so they play instantly later.
  const common = [...LINES.correct, LINES.wrong, LINES.quizStart, LINES.quizStopped, LINES.hush, LINES.allBack, LINES.unclear, LINES.fallback];
  let userActed = false;
  const markActed = () => { userActed = true; };
  rt.on("user_text", markActed);
  rt.on("user_voice", markActed);
  rt.on("click", markActed);
  let greetBlocked = false;
  const unsubGreet = rt.on("speech_end", (m) => {
    if (m.objectId === obj.id && m.reason === "text_only" && !audioUnlocked && rt.features.tts) {
      greetBlocked = true;
    }
    unsubGreet();
  });
  // If browser autoplay muted the opening greeting before any click, speak once the user clicks the stage.
  window.addEventListener("pointerdown", () => {
    unlockAudio();
    if (greetBlocked && !userActed && rt.features.tts) {
      greetBlocked = false;
      void obj.say(LINES.greet);
    }
  }, { once: true, capture: true, passive: true });
  void obj.say(LINES.greet).then(() => { if (rt.features.tts) void voice.warm(common.flatMap((l) => splitSentences(l).map((s) => s.speech))); });

  // Debug/test handle (read-only views plus the same entry points the UI uses).
  if (params.has("debug")) (globalThis as Record<string, unknown>)["__bonezRender"] = obj.render;
  (globalThis as Record<string, unknown>)["__bonez"] = {
    state: () => store.state,
    parts: () => scene.meshes.slice(),
    select: (p: string) => { if (isPartId(p)) interaction.select(p); },
    bounds: (p: string) => obj.render.getPartScreenBounds?.(p) ?? null,
    pick: (x: number, y: number) => obj.render.pick(x, y).part,
    zoom: () => scene.zoom,
    resetZoom: () => scene.zoomAt(1 / scene.zoom),
    body: () => obj.render.getScreenBounds(),
    loose: (p: string) => (isPartId(p) ? scene.isLoose(p) : false),
    offsetX: () => scene.offsetX(),
    move: (m: MoveId) => director.run(m),
  };
}

main().catch((e: unknown) => {
  const el = document.getElementById("app");
  if (el) {
    const box = document.createElement("div");
    box.className = "fatal";
    box.setAttribute("role", "alert");
    box.textContent = `Dr. Bonez could not start: ${String((e as Error)?.message ?? e)}`;
    el.appendChild(box);
  }
  console.error(e);
});
