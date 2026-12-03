// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { Emitter } from "@inob/runtime";
import { FOCUS_VIEWS } from "../src/bone-catalog.ts";
import { SPIKE_REACH, burstPoints, createBubbleOverlay, placeBubble, placeCallouts } from "../src/bubble-overlay.ts";

const STAGE = { w: 800, h: 600 };

describe("placeBubble", () => {
  it("sits to the upper right of the head, tail at mouth level", () => {
    const p = placeBubble({ x: 360, y: 80, w: 80, h: 90 }, { w: 260, h: 100 }, STAGE);
    expect(p.side).toBe("right");
    expect(p.x).toBe(360 + 80 + 18 + SPIKE_REACH);
    expect(p.aimX).toBeGreaterThan(360);
    expect(p.aimX).toBeLessThanOrEqual(440);
    expect(p.tailX).toBe(p.x);
    expect(p.tailY).toBeGreaterThanOrEqual(p.y);
    expect(p.tailY).toBeLessThanOrEqual(p.y + 100);
  });
  it("flips left near the right edge and always stays inside the stage", () => {
    const phone = placeBubble({ x: 150, y: 300, w: 90, h: 100 }, { w: 240, h: 90 }, { w: 390, h: 800 });
    expect(phone.side).toBe("top");
    expect(phone.y + 90).toBeLessThanOrEqual(300);
    expect(phone.x).toBeGreaterThanOrEqual(12 + SPIKE_REACH);
    const p = placeBubble({ x: 700, y: 5, w: 80, h: 90 }, { w: 260, h: 100 }, STAGE);
    expect(p.side).toBe("left");
    expect(p.tailX).toBe(p.x + 260);
    for (const a of [{ x: -50, y: -50, w: 10, h: 10 }, { x: 900, y: 900, w: 10, h: 10 }, null]) {
      const q = placeBubble(a, { w: 260, h: 100 }, STAGE);
      // spikes included
      expect(q.x - SPIKE_REACH).toBeGreaterThanOrEqual(12);
      expect(q.y - SPIKE_REACH).toBeGreaterThanOrEqual(12);
      expect(q.x + 260 + SPIKE_REACH).toBeLessThanOrEqual(STAGE.w - 12);
      expect(q.y + 100 + SPIKE_REACH).toBeLessThanOrEqual(STAGE.h - 12);
    }
  });
});

describe("burstPoints (comic shout bubble)", () => {
  const W = 240, H = 110;
  it("is deterministic, jagged around the whole box, and never cuts into the text area", () => {
    const a = burstPoints(W, H, { x: -60, y: 90 });
    expect(burstPoints(W, H, { x: -60, y: 90 })).toEqual(a);
    expect(a).toHaveLength(36);
    // valleys (even) sit on the ellipse around the box; spikes (odd) reach further out
    const norm = ([x, y]: [number, number]) => ((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2;
    a.forEach((p, i) => { if (i % 2 === 0) expect(norm(p)).toBeGreaterThan(0.95); else expect(norm(p)).toBeGreaterThan(1.05); });
    // the padded text area (CSS padding 40 / 30) lies inside the valley ellipse
    expect(norm([40, 30])).toBeLessThan(1);
    expect(norm([W - 40, H - 30])).toBeLessThan(1);
  });
  it("stretches one spike toward the jaw, at most 70 px past the bubble", () => {
    const aim = { x: -50, y: 100 };
    const pts = burstPoints(W, H, aim);
    const d = pts.map(([x, y]) => Math.hypot(x - aim.x, y - aim.y));
    const tip = pts[d.indexOf(Math.min(...d))]!;
    expect(Math.min(...d)).toBeLessThan(25);
    expect(tip[0]).toBeLessThan(0);
    const far = burstPoints(W, H, { x: -500, y: 55 });
    expect(Math.min(...far.map(([x]) => x))).toBeGreaterThan(-75);
  });
});

describe("placeCallouts", () => {
  it("puts cards on alternating sides inside the stage; missing anchors give null", () => {
    const [a, b, c] = placeCallouts([{ x: 380, y: 300, w: 40, h: 40 }, { x: 390, y: 340, w: 30, h: 30 }, null], { w: 150, h: 48 }, STAGE);
    expect(a!.x).toBeLessThan(a!.ax);
    expect(b!.x).toBeGreaterThan(b!.ax);
    expect(c).toBeNull();
  });
});

function setup() {
  const host = document.createElement("div");
  Object.defineProperty(host, "clientWidth", { value: STAGE.w });
  Object.defineProperty(host, "clientHeight", { value: STAGE.h });
  document.body.appendChild(host);
  const ev = new Emitter();
  const timers: (() => void)[] = [];
  const overlay = createBubbleOverlay({
    host, rt: ev, objectId: "dr-bonez",
    anchor: () => ({ x: 360, y: 80, w: 80, h: 90 }),
    partBounds: (p) => (p === "knee_ligament" ? { x: 380, y: 400, w: 30, h: 30 } : p === "patellar_tendon" ? { x: 385, y: 380, w: 20, h: 30 } : null),
    raf: () => 0, cancelRaf: () => {},
    setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: () => {},
  });
  return { host, ev, overlay, timers };
}

describe("bubble overlay", () => {
  it("renders subtitles as text nodes only (no HTML injection)", () => {
    const { ev, overlay } = setup();
    ev.emit("subtitle", { objectId: "dr-bonez", name: "Dr. Bonez", text: "", subtitleOnly: true, utteranceId: "u1", display: [{ text: "<img src=x onerror=alert(1)>" }, { text: " bold", bold: true }] });
    const el = overlay.element;
    expect(el.hidden).toBe(false);
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("strong")!.textContent).toBe(" bold");
    expect(el.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(el.getAttribute("role")).toBe("status");
    expect(el.getAttribute("aria-live")).toBe("polite");
  });

  it("streams AI tokens, shows the provider, and hides after speech ends", () => {
    const { ev, overlay, timers } = setup();
    ev.emit("ai_start", { objectId: "dr-bonez", requestId: "r1" });
    expect(overlay.element.querySelector(".bonez-bubble__dots")).not.toBeNull();
    ev.emit("ai_token", { objectId: "dr-bonez", requestId: "r1", text: "Hehehe " });
    ev.emit("ai_token", { objectId: "dr-bonez", requestId: "r1", text: "**gaga**!" });
    expect(overlay.element.querySelector(".bonez-bubble__text")!.textContent).toBe("Hehehe gaga!");
    ev.emit("ai_reply", { objectId: "dr-bonez", requestId: "r1", text: "Hehehe gaga!", provider: "ollama", model: "qwen3:8b" });
    expect(overlay.element.querySelector(".bonez-bubble__source")!.textContent).toBe("AI · ollama");
    ev.emit("speech_end", { objectId: "dr-bonez", utteranceId: "u", kind: "reply", reason: "done" });
    timers.forEach((t) => t());
    expect(overlay.element.hidden).toBe(true);
  });

  it("ignores other objects and positions inside the stage", () => {
    const { ev, overlay } = setup();
    ev.emit("subtitle", { objectId: "someone-else", name: "X", text: "", subtitleOnly: true, utteranceId: "u", display: [{ text: "hi" }] });
    expect(overlay.element.hidden).toBe(true);
    overlay.show("Click-clack!", "Fact");
    expect(overlay.element.style.transform).toMatch(/translate\(\d+px, \d+px\)/);
    expect(overlay.element.querySelector(".bonez-bubble__source")!.textContent).toBe("Fact");
  });

  it("draws the knee callout pins: Ligament (Bone to Bone) and Tendon (Muscle to Bone)", () => {
    const { host, overlay } = setup();
    overlay.setCallouts(FOCUS_VIEWS.knee.callouts!);
    const cards = [...host.querySelectorAll(".bonez-callout")];
    expect(cards.map((c) => c.textContent)).toEqual(["Ligament", "Tendon"]);
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["Ligament: Bone to Bone", "Tendon: Muscle to Bone"]);
    expect(host.querySelectorAll("line")).toHaveLength(2);
    expect(host.querySelector("line")!.getAttribute("x2")).toBe("383");    // the anchor: 10% across the ligament box
    overlay.setCallouts(null);
    expect(host.querySelectorAll(".bonez-callout")).toHaveLength(0);
  });
});
