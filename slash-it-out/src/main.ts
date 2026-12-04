// Slash It Out! entry point: 3-Act Story Mode, webcam hand-slash & body-dodge (recommended)
// with mouse-drag & keyboard fallback, collapsible right weapon bar, physical jump-bumps,
// GPT-SoVITS / AI voices with browser Web Speech fallback, and procedural SFX.
import { createRuntime, systemClock, type ObjectHandle } from "@inob/runtime";
import { createStage } from "@inob/adapters/render";
import { unlockAudioContext, unlockWebSpeech } from "@inob/adapters/tts";
import { requestStt, serverHealth } from "@inob/proxy/client";
import { WebSpeechStt, isWebSpeechSttSupported, VadSegmentStt, createEnergyVad, encodeWav, bytesToBase64 } from "@inob/tools/stt";
import "@fontsource/cinzel-decorative/400.css";
import "@fontsource/cinzel-decorative/700.css";
import "@fontsource/cinzel/400.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/metal-mania/400.css";
import "@fontsource/skranji/400.css";
import "@fontsource/skranji/700.css";
import "@fontsource/orbitron/600.css";
import "@fontsource/orbitron/700.css";
import "@fontsource/rajdhani/600.css";
import "@fontsource/rajdhani/700.css";
import "./styles.css";
import { createAudioPool } from "./audio-pool.ts";
import { createLegendVoice } from "./legend-voice.ts";
import { createSpeechQueue, SpeechPriority } from "./speech-queue.ts";
import { WEAPONS, appUrl, type WeaponId } from "./bosses/schema.ts";
import { LAVARS_RIDDLES, LEGENDS, formOf } from "./legend-roster.ts";
import { currentLegend, initGameState, stepGame, type GameAction, type GameEvent, type GameState } from "./game-engine.ts";
import { createSceneManager } from "./stage-scene-manager.ts";
import { createSwordDodgeController } from "./sword-dodge-controller.ts";
import { createNegotiationController } from "./negotiation-controller.ts";
import { createArenaHud, loadSettings, saveSettings, type Settings } from "./arena-hud.ts";

const params = new URLSearchParams(location.search);
const storage = (() => { try { return globalThis.localStorage; } catch { return null; } })();
const seed = Number.parseInt(params.get("seed") ?? "", 10);
const devMode = params.get("dev") === "1";
const STEP_MS = 1000 / 60;

async function main(): Promise<void> {
  const root = document.getElementById("app")!;
  const artVars: Record<string, string> = {
    "--art-forest-normal": `url("${appUrl("art/arena-forest-normal.png")}")`,
    "--art-forest-rage": `url("${appUrl("art/arena-forest-rage.png")}")`,
    "--art-lava-normal": `url("${appUrl("art/arena-lava-normal.png")}")`,
    "--art-lava-rage": `url("${appUrl("art/arena-lava-rage.png")}")`,
    "--art-tech-normal": `url("${appUrl("art/arena-tech-normal.png")}")`,
    "--art-tech-rage": `url("${appUrl("art/arena-tech-rage.png")}")`,
    "--ui-ancient-tex": `url("${appUrl("art/ui-ancient-tex.png")}")`,
    "--ui-futuristic-tex": `url("${appUrl("art/ui-futuristic-tex.png")}")`,
  };
  for (const [k, v] of Object.entries(artVars)) root.style.setProperty(k, v);
  let settings: Settings = loadSettings(storage);
  if (params.get("ai") === "off") settings = { ...settings, ai: false };
  if (params.get("tts") === "off") settings = { ...settings, tts: false };
  if (params.get("relaxed") === "on") settings = { ...settings, relaxed: true };

  let state: GameState = initGameState(
    Number.isFinite(seed) ? seed : crypto.getRandomValues(new Uint32Array(1))[0]!,
    settings.relaxed,
  );

  const later: {
    start?: (requireCamera: boolean) => Promise<boolean>;
    send?: (t: string) => void;
    setting?: (k: keyof Settings, v: boolean) => Promise<boolean>;
    calibrate?: () => void;
  } = {};

  const hud = createArenaHud(root, settings, {
    onStart: (cam) => later.start?.(cam),
    onPause: () => togglePause(),
    onResume: () => togglePause(),
    onReplay: () => dispatch({ type: "REPLAY" }),
    onSend: (t) => later.send?.(t),
    onSelectWeapon: (weapon: WeaponId) => dispatch({ type: "SELECT_WEAPON", weapon }),
    onSetting: (k, v) => { void later.setting?.(k, v); },
    onCalibrate: () => later.calibrate?.(),
    onNextStage: () => dispatch({ type: "NEXT_STAGE" }),
  }, { devMode });
  hud.setBusy("Summoning the Local Legends...");

  const stage = await createStage(hud.stageHost, { background: null });
  const voice = createLegendVoice("/api");
  const rt = createRuntime({
    stage,
    features: { ai: settings.ai, tts: settings.tts, mic: true, camera: true },
    pauseOnHidden: true,
    transports: { tts: voice.tts },
  });
  const reduced = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Preload SFX into Web Audio buffer pool (hit uses attack_04.ogg static sound with wav fallback)
  const audioPool = createAudioPool({ maxVoices: 8, minIntervalMs: 35 });
  audioPool.preload({
    hit: [appUrl("sfx/hit.ogg"), appUrl("sfx/hit.wav")],
    victory: [appUrl("sfx/victory.wav")],
    defeat: [appUrl("sfx/defeat.wav")],
    transform: [appUrl("sfx/transform.wav")],
    deflect: [appUrl("sfx/deflect.wav")],
  });
  const sound = (name: string, volume = 0.8) => { audioPool.play(name, volume); };

  const speechQueue = createSpeechQueue();
  const scenes = createSceneManager({
    rt,
    stage,
    clock: systemClock,
    reducedMotion: reduced,
    fx: {
      flash: (c) => hud.flash(c),
      shake: (ms, k) => hud.shake(ms, k),
      sound: (n) => sound(n),
      biome: (c) => hud.biome(c),
      rage: (r) => hud.rage(r),
    },
  });
  const active = (): ObjectHandle | null => scenes.active;
  const speak = (text: string, priority: SpeechPriority = SpeechPriority.ROAST) => {
    const obj = active();
    if (!obj) return;
    if (priority === SpeechPriority.CRITICAL) {
      void speechQueue.enqueue({
        priority,
        onCancel: () => obj.cancelAI(),
        run: () => obj.say(text),
      });
      return;
    }
    void speechQueue.enqueue({
      priority,
      run: () => obj.say(text),
    });
  };

  // ---- engine dispatch & event handler ----
  let lastSource: "ai" | "offline" | "ui" = "ui";
  let unlockedNextForStage: string | null = null;
  function dispatch(a: GameAction, source: "ai" | "offline" | "ui" = "ui"): void {
    lastSource = source;
    const prevStage = state.currentStage;
    const prevRealmCoins = currentLegend(state).totalCoinsAwarded;
    const step = stepGame(state, a);
    state = step.state;
    if (state.currentStage !== prevStage) unlockedNextForStage = null;
    for (const e of step.events) handle(e);
    const curRealmCoins = currentLegend(state).totalCoinsAwarded;
    if (
      state.screen === "playing" &&
      state.currentStage === prevStage &&
      prevRealmCoins < 100 &&
      curRealmCoins >= 100 &&
      curRealmCoins < 200 &&
      state.currentStage !== "tech" &&
      unlockedNextForStage !== state.currentStage
    ) {
      unlockedNextForStage = state.currentStage;
      hud.toast("100+ coins! Click Next Level → or stay for up to 200!", "good");
    }
    render();
  }

  let lastTaskToast = 0;
  let prevStageRendered: string | null = null;
  function handle(e: GameEvent): void {
    const obj = active();
    const spec = LEGENDS[state.currentStage];
    switch (e.type) {
      case "STAGE_ENTERED":
        if (prevStageRendered && prevStageRendered !== e.stage) {
          nego.resetStage();
          speechQueue.cancelAll();
          rt.stopAllSpeech();
          rt.motions.clear();
        }
        prevStageRendered = e.stage;
        void scenes.enterStage(e.stage, e.objectId).then((o) => {
          const l = state.legends[e.stage];
          if (l.status === "slain") { o.play("Death", { hold: true }); o.render.setOpacity(0.35); return; }
          if (l.status === "tamed") { speak(LEGENDS[e.stage].lines.tamed.split(".")[0] + ".", SpeechPriority.CRITICAL); return; }
          const introLine = l.form === 2 ? LEGENDS[e.stage].lines.form2Intro ?? LEGENDS[e.stage].lines.provoked : LEGENDS[e.stage].lines.intro;
          speak(introLine, SpeechPriority.ROAST);
          updateAnchor();
          if (rt.features.tts) void voice.warm(e.objectId, [introLine, LEGENDS[e.stage].lines.hit[0]!, LEGENDS[e.stage].lines.taskStart]);
        });
        break;
      case "ACT_BANNER":
        sound("transform", 0.35);
        break;
      case "ATTACK_SPAWN":
        obj?.play(e.spec.action);
        obj?.playSound(e.spec.sound, { volume: 0.8 });
        hud.toast(e.spec.warn, "bad");
        break;
      case "LEGEND_BUMP":
        void scenes.bumpLane(e.targetLane, e.hitPlayer);
        if (e.hitPlayer) sound("hit", 0.9);
        break;
      case "DEFLECT":
        sword.spark(e.x, e.y, "#bff6ff", 22);
        sound("deflect", 0.75);
        hud.toast(e.counterDamage > 0 ? `Deflected! -${e.counterDamage}` : "Deflected!", "good");
        nego.noteCombat({ kind: "deflect", weapon: state.weapon, detail: `deflected projectile (-${e.counterDamage} HP)` });
        break;
      case "LEGEND_HIT": {
        obj?.play("Hit");
        sound("hit", 0.72);
        scenes.recoil(e.weapon === "bomb");
        const b = scenes.legendBounds();
        if (b) sword.spark(b.x + b.w / 2, b.y + b.h * 0.4, WEAPONS[e.weapon].accent, e.weapon === "bomb" ? 26 : 16);
        hud.toast(e.combo > 2 ? `Combo x${e.combo}! -${e.damage}` : `-${e.damage}`, "good");
        void nego.reactToSlice(e.weapon, e.damage, false);
        break;
      }
      case "WEAK_POINT_BROKEN":
        obj?.play("Hit");
        sound("deflect", 0.95);
        scenes.recoil(true);
        sword.spark(e.x, e.y, "#ffd36b", 32);
        hud.flash("#ffd36b");
        hud.shake(320, 0.75);
        hud.toast(`WEAK POINT! -${e.damage}`, "good");
        void nego.reactToSlice(state.weapon, e.damage, true);
        break;
      case "BOMB_BLAST":
        sword.blast(e.x, e.y);
        hud.flash("#ff9422");
        hud.shake(360, 0.85);
        break;
      case "BOMB_COOLDOWN_DUD": {
        const b = scenes.legendBounds();
        if (b) sword.spark(b.x + b.w / 2, b.y + b.h * 0.45, "#788090", 6);
        break;
      }
      case "BURN_TICK":
        hud.toast(`Burn -${e.damage}`, "good");
        break;
      case "WEAPON_CHANGED":
        sound("deflect", 0.55);
        hud.toast(`${WEAPONS[e.weapon].name} equipped!`, "info");
        nego.noteCombat({ kind: "weapon", weapon: e.weapon, detail: `equipped ${WEAPONS[e.weapon].name}` });
        break;
      case "WEAPON_COOLDOWN":
        hud.toast(`Weapon switch cooldown: ${Math.ceil(e.remainingMs / 1000)}s`, "bad");
        break;
      case "PHASE_CHANGED":
        hud.toast(e.loreLine, "bad");
        hud.shake(420, 0.65);
        speak(e.loreLine);
        break;
      case "HOSTILE":
        obj?.play("Taunt");
        if (lastSource !== "ai") speak(spec.lines.provoked);
        break;
      case "TRANSFORM": {
        const note = `You transformed from ${LEGENDS[e.stage].form1.name} into ${formOf(LEGENDS[e.stage], 2).name} because the player ${e.cause === "slash" ? "attacked you" : "provoked you"}.`;
        void scenes.transform(e.stage, e.fromId, e.toId, note).then(() => {
          if (state.currentStage === e.stage) { speak(LEGENDS[e.stage].lines.form2Intro ?? ""); updateAnchor(); }
        });
        break;
      }
      case "LEGEND_SLAIN":
        speak(LEGENDS[e.stage].lines.slain, SpeechPriority.CRITICAL);
        obj?.playSound(obj.sounds.includes("die") ? "die" : "hit");
        if (obj) void scenes.defeat(obj.id);
        hud.toast(e.healed > 0 ? `+${e.coins} coins · +${e.healed} HP` : `+${e.coins} coins`, "good");
        break;
      case "LEGEND_TAMED":
        obj?.playSound("tame");
        obj?.play(obj.actions.includes("Bow") ? "Bow" : obj.actions.includes("Peace") ? "Peace" : obj.actions.includes("Yawn") ? "Yawn" : "Idle");
        if (lastSource !== "ai") speak(LEGENDS[e.stage].lines.tamed, SpeechPriority.CRITICAL);
        hud.toast(`Tamed! +${e.coins} coins`, "good");
        break;
      case "ACT_CLEARED":
        hud.toast(`${LEGENDS[e.stage].actTitle} Cleared!`, "good");
        break;
      case "SECRET_SOLVED":
        sound("deflect", 0.7);
        hud.toast(`Secret solved! +${e.coins} coins`, "good");
        break;
      case "CALMED":
        obj?.play("Idle");
        hud.toast("Calmed down! Attacks stopped.", "good");
        break;
      case "COINS":
        hud.toast(`+${e.amount} coins`, "good");
        break;
      case "NEED_TRUST":
        if (lastSource !== "ai") speak(spec.lines.needTrust);
        break;
      case "GUILT":
        obj?.play("Taunt");
        hud.flash("#ff1a1a");
        hud.shake(380, 0.75);
        hud.toast(`BETRAYED! Enemy enraged — ${e.damageMultiplier}x damage!`, "bad");
        if (lastSource !== "ai") speak(spec.lines.guilt, SpeechPriority.CRITICAL);
        break;
      case "TASK_STARTED":
        speak(spec.task.kind === "riddle" ? `${spec.lines.taskStart} ${LAVARS_RIDDLES[currentLegend(state).riddle % LAVARS_RIDDLES.length]!.question}` : spec.lines.taskStart);
        break;
      case "TASK_FAILED":
        if (performance.now() - lastTaskToast > 1500) {
          lastTaskToast = performance.now();
          hud.toast("Hold still!", "bad");
          speak(spec.lines.taskFail);
        }
        break;
      case "RIDDLE_WRONG":
        speak(spec.lines.taskFail);
        break;
      case "PLAYER_HIT":
        sound("hit", 0.85);
        hud.shake(260, 0.55);
        hud.flash("#ff1a1a");
        hud.toast(`Ouch! -${e.damage} HP`, "bad");
        break;
      case "DODGED":
        hud.toast("Dodged!", "good");
        nego.noteCombat({ kind: "dodge", detail: `dodged ${e.attack}` });
        break;
      case "PLAYER_DIED":
        sound("defeat");
        speak(spec.lines.gloat, SpeechPriority.CRITICAL);
        obj?.play("Taunt");
        break;
      case "VICTORY":
        sound("victory");
        speechQueue.cancelAll();
        rt.stopAllSpeech();
        break;
      case "REPLAYED":
        nego.resetStage();
        scenes.clearCache();
        speechQueue.cancelAll();
        rt.stopAllSpeech();
        rt.motions.clear();
        break;
    }
  }

  // ---- input ----
  const sword = createSwordDodgeController({
    stageEl: hud.stageHost,
    canvas: hud.canvas,
    reducedMotion: reduced,
    devMode,
    active: () => state.screen === "playing" && !scenes.transforming,
    getWeaponSlotRects: () => hud.weaponSlotRects(),
    onHoverWeapon: (w, p) => hud.setHoverWeapon(w, p),
    input: {
      slash: (path, fast) => {
        const stepBefore = state.legends[state.currentStage].hp;
        dispatch({ type: "SLASH", path, legendBounds: scenes.legendBounds(), fast });
        if (state.legends[state.currentStage].hp === stepBefore) {
          nego.noteCombat({ kind: "slash", weapon: state.weapon, detail: fast ? "fast sword swing (missed/parried)" : "sword swing" });
        }
      },
      lane: (lane) => {
        const prevLane = state.dodgeLane;
        dispatch({ type: "SET_LANE", lane });
        if (lane !== prevLane) nego.noteCombat({ kind: "dodge", detail: `moved to ${lane} lane` });
      },
      duck: (on) => {
        const wasDuck = state.ducking;
        dispatch({ type: "SET_DUCK", ducking: on });
        if (on && !wasDuck) nego.noteCombat({ kind: "duck", detail: "ducked down" });
      },
      peace: (held) => dispatch({ type: "SET_PEACE", held }),
      selectWeapon: (weapon) => dispatch({ type: "SELECT_WEAPON", weapon }),
      autoSlash: () => autoSlash(),
      pause: () => togglePause(),
    },
  });

  function autoSlash(): void {
    if (!devMode || state.screen !== "playing" || scenes.transforming) return;
    const orb = state.attacks
      .filter((a) => (a.kind === "destructible_orb" || a.kind === "bullet_spray") && !a.slashed)
      .sort((a, b) => a.remainingMs - b.remainingMs)[0];
    const wp = currentLegend(state).weakPoint;
    const b = scenes.legendBounds();
    const c = orb ? { x: orb.x, y: orb.y } : wp ? { x: wp.x, y: wp.y } : b ? { x: b.x + b.w / 2, y: b.y + b.h * 0.45 } : null;
    if (!c) return;
    const path = [{ x: c.x - 0.06, y: c.y - 0.05 }, { x: c.x, y: c.y }, { x: c.x + 0.06, y: c.y + 0.05 }];
    sword.spark(c.x, c.y, "#ffffff");
    dispatch({ type: "SLASH", path, legendBounds: b, fast: true });
  }

  function togglePause(): void {
    if (state.screen === "playing") { dispatch({ type: "PAUSE" }); rt.pause(); }
    else if (state.screen === "paused") { rt.resume(); dispatch({ type: "RESUME" }); }
  }
  rt.on("lifecycle", (m) => { if (m.state === "paused" && m.reason === "hidden" && state.screen === "playing") dispatch({ type: "PAUSE" }); });

  const nego = createNegotiationController({
    rt,
    state: () => state,
    dispatch: (a, s) => dispatch(a, s),
    active,
    speak: (t) => speak(t, SpeechPriority.USER_TURN),
    setBusy: (t) => hud.setBusy(t),
    speechQueue,
  });
  later.send = (t) => void nego.talk(t);
  later.calibrate = () => sword.calibrate();
  rt.on("subtitle", (m) => hud.subtitle(m.name, m.display));

  // ---- settings, mic, camera ----
  const unlockAudio = () => {
    unlockAudioContext();
    unlockWebSpeech();
    audioPool.unlock();
  };
  for (const ev of ["pointerdown", "keydown", "click"] as const) {
    window.addEventListener(ev, unlockAudio, { once: true, capture: true, passive: true });
  }

  let stopMic: (() => void) | null = null;
  let micEngine: "browser" | "server" | null = null;
  let micGen = 0;
  const SWITCH_TO_SERVER_STT = new Set(["stt_network", "stt_service-not-allowed", "stt_not-supported", "stt_language-not-supported"]);
  const disableMicWithNote = (msg: string) => {
    ++micGen;
    stopMic?.();
    stopMic = null;
    micEngine = null;
    settings = { ...settings, mic: false };
    hud.setSettings(settings);
    hud.setNote("");
    hud.toast(msg, "bad");
  };
  const attachServerMic = async (seq: number): Promise<boolean> => {
    const health = await serverHealth("/api");
    if (seq !== micGen || !health.stt) return false;
    const vad = createEnergyVad();
    const stt = new VadSegmentStt(vad, async (audio) => {
      const res = await requestStt("/api", {
        audioBase64: bytesToBase64(encodeWav(audio)),
        mimeType: "audio/wav",
        language: "en",
      });
      return res.text;
    });
    const s = await rt.attachMic(stt, { target: () => scenes.activeId, muteWhileSpeaking: true });
    if (seq !== micGen) { s(); return true; }
    stopMic = s;
    micEngine = "server";
    hud.setNote("Listening (cloud voice)... speak, then pause");
    hud.toast("Mic ready (cloud transcription)", "info");
    return true;
  };

  rt.on("error", (e) => {
    if (!settings.mic || !e.code.startsWith("stt_")) return;
    if (e.code === "stt_not-allowed" || e.code === "stt_audio-capture") {
      disableMicWithNote(e.message);
      return;
    }
    if (e.code === "stt_transcribe-failed") {
      hud.toast("Voice missed that — try speaking again.", "info");
      return;
    }
    if (micEngine === "browser" && SWITCH_TO_SERVER_STT.has(e.code)) {
      const seq = micGen;
      stopMic?.();
      stopMic = null;
      micEngine = null;
      void attachServerMic(seq).then((started) => {
        if (!started && seq === micGen) disableMicWithNote(e.message);
      }).catch(() => {
        if (seq === micGen) disableMicWithNote("Microphone blocked. Type instead!");
      });
    }
  });

  const setting = async (k: keyof Settings, v: boolean): Promise<boolean> => {
    let ok = true;
    if (k === "mic") {
      const seq = ++micGen;
      stopMic?.();
      stopMic = null;
      micEngine = null;
      if (!v) {
        hud.setNote("");
      } else {
        unlockAudio();
        rt.stopAllSpeech();
        if (isWebSpeechSttSupported()) {
          try {
            const s = await rt.attachMic(new WebSpeechStt("en-US"), { target: () => scenes.activeId, muteWhileSpeaking: true });
            if (seq !== micGen) { s(); return false; }
            stopMic = s;
            micEngine = "browser";
            hud.setNote("Listening... speak to the legend");
            hud.toast("Mic listening!", "info");
          } catch (err) {
            const msg = String((err as Error)?.message ?? err);
            if (/denied|not ?allowed|permission/i.test(msg)) {
              hud.setNote("");
              hud.toast("Microphone blocked. Allow mic access, then try again.", "bad");
              v = false; ok = false;
            } else {
              try {
                if (!(await attachServerMic(seq))) {
                  hud.setNote("");
                  hud.toast("Voice input unsupported here. Type instead!", "bad");
                  v = false; ok = false;
                }
              } catch {
                hud.setNote("");
                hud.toast("Microphone blocked. Type instead!", "bad");
                v = false; ok = false;
              }
            }
          }
        } else {
          try {
            if (!(await attachServerMic(seq))) {
              hud.setNote("");
              hud.toast("Voice input unsupported here. Type instead!", "bad");
              v = false; ok = false;
            }
          } catch {
            hud.setNote("");
            hud.toast("Microphone blocked. Type instead!", "bad");
            v = false; ok = false;
          }
        }
      }
    }
    if (k === "camera") {
      if (v) {
        hud.setBusy("Starting the camera...");
        const r = await sword.startCamera();
        hud.setBusy(null);
        if (!r.ok) {
          hud.setCameraError(`Camera unavailable (${r.message}). You can retry or play with Mouse & Keyboard.`);
          hud.toast(r.message, "bad");
          v = false;
          ok = false;
        } else {
          hud.setCameraError(null);
          hud.toast("Camera ready! Stand centered for 1s to calibrate.", "info");
        }
      } else sword.stopCamera();
    }
    if (k === "relaxed") dispatch({ type: "SET_RELAXED", on: v });
    settings = { ...settings, [k]: v };
    rt.setFeatures({ ai: settings.ai, tts: settings.tts, camera: settings.camera });
    hud.setSettings(settings);
    saveSettings(storage, settings);
    return ok;
  };
  later.setting = setting;
  rt.on("user_voice", (m) => {
    hud.setNote(settings.mic ? (micEngine === "server" ? "Listening (cloud voice)... speak, then pause" : "Listening... speak to the legend") : "");
    void nego.talk(m.text);
  });
  rt.on("user_voice_partial", (m) => hud.setNote(m.text ? `Hearing: ${m.text}` : (settings.mic ? "Listening... speak to the legend" : "")));

  later.start = async (requireCamera) => {
    unlockAudio();
    if (requireCamera) {
      const camOk = await setting("camera", true);
      if (!camOk) return false;
    }
    dispatch({ type: "START", relaxed: settings.relaxed });
    return true;
  };

  // ---- loop ----
  let anchorAt = 0;
  function updateAnchor(): void {
    const b = scenes.legendBounds();
    if (b) dispatch({ type: "SET_ANCHOR", x: b.x + b.w / 2, y: b.y + b.h * 0.35 });
  }
  let last = performance.now();
  let acc = 0;
  const frame = (t: number) => {
    requestAnimationFrame(frame);
    acc += Math.min(250, t - last);
    last = t;
    const run = state.screen === "playing" && !scenes.transforming;
    let ticks = 0;
    while (acc >= STEP_MS && ticks < 4) {
      acc -= STEP_MS;
      ticks++;
      if (run) {
        const step = stepGame(state, { type: "TICK", dtMs: STEP_MS });
        state = step.state;
        lastSource = "ui";
        step.events.forEach(handle);
      }
    }
    if (run) scenes.updateMotion(t, state);
    if (ticks) render();
    if (t - anchorAt > 400 && run) { anchorAt = t; updateAnchor(); }
    sword.draw(state, t);
  };

  const SCREENS = ["title", "playing", "paused", "victory", "defeat"] as const;
  const STAGES = ["forest", "lava", "tech"] as const;
  const STATUSES = ["neutral", "hostile", "tamed", "slain"] as const;
  const WEAPS = ["silver", "fire", "bomb"] as const;
  const sig = new Float64Array(12 + STAGES.length * 8);
  const prev = new Float64Array(sig.length).fill(Number.NaN);
  function signature(): void {
    let i = 0;
    sig[i++] = SCREENS.indexOf(state.screen);
    sig[i++] = state.coins;
    sig[i++] = state.playerHp;
    sig[i++] = STAGES.indexOf(state.currentStage);
    sig[i++] = WEAPS.indexOf(state.weapon);
    sig[i++] = Math.ceil(state.weaponSwitchCooldownMs / 1000);
    sig[i++] = state.burnRemainingMs > 0 ? 1 : 0;
    sig[i++] = state.actBanner ? state.actBanner.act : 0;
    sig[i++] = sword.cameraOn ? 1 : 0;
    sig[i++] = scenes.transforming ? 1 : 0;
    sig[i++] = active()?.isSpeaking ? 1 : 0;
    sig[i++] = settings.mic ? 1 : 0;
    for (const id of STAGES) {
      const l = state.legends[id];
      sig[i++] = l.form; sig[i++] = l.phase; sig[i++] = l.enraged ? 1 : 0;
      sig[i++] = STATUSES.indexOf(l.status); sig[i++] = l.hp; sig[i++] = l.trust;
      sig[i++] = l.totalCoinsAwarded; sig[i++] = l.weakPoint ? 1 : 0;
    }
  }
  function render(): void {
    signature();
    let same = true;
    for (let i = 0; i < sig.length; i++) if (sig[i] !== prev[i]) { same = false; break; }
    if (same) return;
    prev.set(sig);
    hud.render(state, { cameraOn: sword.cameraOn, transforming: scenes.transforming, speaking: !!active()?.isSpeaking });
  }

  await scenes.enterStage("forest", LEGENDS.forest.form1.objectId);
  if (settings.tts) void voice.warm(LEGENDS.forest.form1.objectId, [LEGENDS.forest.lines.intro]);
  hud.setBusy(null);
  render();
  requestAnimationFrame(frame);
  addEventListener("resize", () => scenes.relayout());

  (globalThis as Record<string, unknown>)["__slash"] = {
    state: () => state,
    active: () => scenes.activeId,
    transforming: () => scenes.transforming,
    ...(devMode ? { dispatch: (a: GameAction) => dispatch(a, "ui"), autoSlash: () => autoSlash() } : {}),
  };
}

main().catch((e: unknown) => {
  const box = document.createElement("div");
  box.className = "fatal";
  box.setAttribute("role", "alert");
  box.textContent = `Slash It Out! could not start: ${String((e as Error)?.message ?? e)}`;
  document.getElementById("app")?.appendChild(box);
  console.error(e);
});
