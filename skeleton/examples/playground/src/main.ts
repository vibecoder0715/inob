// inob playground: several objects (a GLB goblin and a 2D ghost) on one stage, each with its own
// state, rules, persona, and voice. Uses only public package APIs.
import { createRuntime, connectMic, gestureToEvents } from "@inob/runtime";
import { createStage } from "@inob/adapters/render";
import { createCameraPipeline, type Gesture } from "@inob/adapters/vision";
import { WebSpeechStt } from "@inob/adapters/stt";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stageEl = $("stage");
const status = $("status");
const subs = $("subs");
const log = $("log");
const targetSel = $<HTMLSelectElement>("target");

// The Vite dev server forwards /api/* to the local dev proxy (npm run dev:proxy). Keys stay there.
const proxyUrl = (import.meta.env["VITE_INOB_PUBLIC_PROXY_URL"] as string | undefined) ?? `${location.origin}/api`;

const stage = await createStage(stageEl, { background: "#15121c" });
const rt = createRuntime({ proxyUrl, stage });

const { loaded, failed } = await rt.addObjectsByTag("./objects/objects-index.json", ["monster"]);
for (const id of loaded) {
  const o = rt.getObject(id)!;
  targetSel.append(new Option(o.config.name, id));
}
status.textContent = `${loaded.length} object(s) loaded${failed.length ? `, ${failed.length} failed` : ""}. AI via ${proxyUrl}`;

// Subtitles: text nodes only, so model output can never inject HTML.
rt.on("subtitle", (s) => {
  const div = document.createElement("div");
  div.className = "sub" + (s.subtitle_only ? " only" : "");
  const who = document.createElement("b");
  who.className = "who";
  who.textContent = s.name;
  div.append(who);
  for (const span of s.display) {
    if (span.br) { div.append(document.createElement("br")); continue; }
    const el = document.createElement(span.bold ? "strong" : span.italic ? "em" : "span");
    el.textContent = span.text;
    div.append(el);
  }
  subs.append(div);
  while (subs.children.length > 4) subs.firstElementChild?.remove();
  setTimeout(() => div.remove(), 8000);
});

const line = (s: string) => { log.textContent = (s + "\n" + (log.textContent ?? "")).slice(0, 6000); };
rt.on("event", (e) => line(`event  ${e.target} ${e.name} ${JSON.stringify(e.payload).slice(0, 80)}`));
rt.on("tier", (t) => line(`tier   ${t.object_id} ${t.tier} ${t.provider ?? t.source ?? ""}`));
rt.on("reaction", (r) => line(`react  ${r.object_id} ${r.source}:${r.kind} ${typeof r.value === "string" ? r.value : JSON.stringify(r.value)}`));
rt.on("error", (e) => line(`error  ${e.object_id ?? "-"} ${e.code} ${e.message}`));

// Text box (required: judges may have no microphone).
const send = () => {
  const input = $<HTMLInputElement>("text");
  const text = input.value.trim();
  if (!text) return;
  rt.say(text, targetSel.value);
  input.value = "";
};
$("send").onclick = send;
$<HTMLInputElement>("text").addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

// Mic: opened only when the user presses the button.
let stopMic: (() => void) | null = null;
$("mic").onclick = async () => {
  const b = $("mic");
  if (stopMic) { stopMic(); stopMic = null; b.setAttribute("aria-pressed", "false"); return; }
  const stt = new WebSpeechStt();
  if (!stt.isAvailable()) { status.textContent = "Speech recognition is not supported here. Type instead."; return; }
  stopMic = await connectMic(rt, stt, { target: () => targetSel.value, onPartial: (p) => { status.textContent = `hearing: ${p}`; } });
  b.setAttribute("aria-pressed", "true");
};

// Gestures: drags/arrow keys always work; the camera is optional (see recipes/camera-vision.md for MediaPipe).
const hitTest = (g: Gesture) => {
  const { x, y } = stage.toPixels(g.x, g.y);
  for (const id of loaded) {
    const b = rt.getObject(id)?.render.getScreenBounds();
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return id;
  }
  return undefined;
};
const camera = createCameraPipeline({ stageEl, onGesture: (g) => { if (hitTest(g)) gestureToEvents(rt, g, { hitTest }); } });
$("cam").onclick = async () => {
  const ok = await camera.startCamera();
  status.textContent = ok ? "camera on" : "No hand tracker plugged in (see skeleton/recipes/camera-vision.md). Mouse and keys still work.";
};

$("pause").onclick = () => {
  if (rt.isPaused()) rt.resume(); else rt.pause();
  $("pause").setAttribute("aria-pressed", String(rt.isPaused()));
};
$("debug").onclick = () => { log.classList.toggle("on"); $("debug").setAttribute("aria-pressed", String(log.classList.contains("on"))); };

Object.assign(globalThis, { inob: rt });   // poke at it from the console: inob.publish({ name: "click", target: "grub" })
