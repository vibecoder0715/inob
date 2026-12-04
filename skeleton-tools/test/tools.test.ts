// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ClipCache } from "@inob/tools/tts";
import { appendDisplaySpans, createChatBox } from "@inob/tools/ui";
import { createCameraPipeline, createMediaPipeHands, createMediaPipePose } from "@inob/tools/vision";
import { MotionPromptBuffer, FakeClock } from "@inob/runtime";

describe("ClipCache", () => {
  it("evicts oldest entries on overflow and hands out defensive copies", () => {
    const cache = new ClipCache(2);
    cache.set("a", new Uint8Array([1]).buffer);
    cache.set("b", new Uint8Array([2]).buffer);
    cache.get("a");
    cache.set("c", new Uint8Array([3]).buffer);
    expect(cache.get("b")).toBeUndefined();
    const a1 = cache.get("a")!;
    const a2 = cache.get("a")!;
    expect(new Uint8Array(a1)[0]).toBe(1);
    expect(a1).not.toBe(a2);
  });
});

describe("createChatBox & appendDisplaySpans", () => {
  it("submits trimmed text, clears input, and toggles mic state safely", () => {
    const sent: string[] = [];
    const micStates: boolean[] = [];
    const box = createChatBox(document, {
      placeholder: "Ask...",
      showMic: true,
      onSend: (t) => sent.push(t),
      onMicToggle: (on) => micStates.push(on),
    });
    box.input.value = "  hello world  ";
    box.element.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(sent).toEqual(["hello world"]);
    expect(box.input.value).toBe("");
    box.micButton!.click();
    box.setMicActive(true);
    box.micButton!.click();
    expect(micStates).toEqual([true, false]);
    box.dispose();
  });

  it("renders display spans using text nodes without HTML injection", () => {
    const p = document.createElement("p");
    appendDisplaySpans(p, [
      { text: "<script>alert(1)</script> ", bold: false, italic: false },
      { text: "bold", bold: true, italic: false },
      { text: "", bold: false, italic: false, br: true },
      { text: "em", bold: false, italic: true },
    ]);
    expect(p.querySelector("script")).toBeNull();
    expect(p.querySelector("strong")?.textContent).toBe("bold");
    expect(p.querySelector("em")?.textContent).toBe("em");
    expect(p.querySelector("br")).not.toBeNull();
  });
});

describe("MotionPromptBuffer", () => {
  it("coalesces repeated motions and respects cooldowns", () => {
    const clock = new FakeClock();
    const buf = new MotionPromptBuffer({ clock, cooldownMs: 1000 });
    expect(buf.record({ gesture: "wave", ts: 0, x: 0.5, y: 0.5, input: "camera", targetName: "Dr. Bonez" })).toBe(true);
    expect(buf.record({ gesture: "wave", ts: 0, x: 0.5, y: 0.5, input: "camera", targetName: "Dr. Bonez" })).toBe(false);
    clock.advance(1200);
    expect(buf.record({ gesture: "wave", ts: 0, x: 0.5, y: 0.5, input: "camera", targetName: "Dr. Bonez" })).toBe(true);
    const taken = buf.take();
    expect(taken?.summary).toContain("waved hand at Dr. Bonez (x2)");
    expect(buf.peek()).toBeNull();
  });
});

describe("vision resilience & Event error unwrapping", () => {
  it("never surfaces [object Event] when a tracker rejects with a DOM Event and deduplicates concurrent starts", async () => {
    const stage = document.createElement("div");
    let gumCalls = 0;
    const origNav = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          gumCalls++;
          const ms = typeof MediaStream !== "undefined" ? new MediaStream() : ({} as MediaStream);
          Object.defineProperty(ms, "getTracks", { value: () => [{ stop() {} }] });
          return ms;
        },
      },
    });
    const script = document.createElement("script");
    script.src = "https://example.invalid/mediapipe/wasm/vision_wasm_internal.js";
    const errEv = new Event("error");
    Object.defineProperty(errEv, "target", { value: script });

    const pipeline = createCameraPipeline({
      stageEl: stage,
      pointerFallback: false,
      vision: {
        async start() {
          await new Promise((r) => setTimeout(r, 15));
          throw errEv;
        },
        stop() {},
        onHands: () => () => {},
      },
    });

    try {
      const [r1, r2] = await Promise.all([pipeline.startCamera(), pipeline.startCamera()]);
      expect(gumCalls).toBe(1);
      expect(r1.ok).toBe(false);
      expect(r2.ok).toBe(false);
      if (!r1.ok) {
        expect(r1.reason).toBe("tracker-failed");
        expect(r1.message).not.toContain("[object Event]");
        expect(r1.message).toContain("vision_wasm_internal.js");
      }
    } finally {
      pipeline.dispose();
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origNav });
    }
  });

  it("cleans failed wasm script nodes and falls back across wasmFallbacks in createMediaPipePose & createMediaPipeHands", async () => {
    const triedBases: string[] = [];
    const badScript = document.createElement("script");
    badScript.type = "text/plain";
    badScript.src = "https://bad.local/mediapipe/wasm/vision_wasm_internal.js";
    document.body.appendChild(badScript);

    const video = document.createElement("video");
    const mockPose = createMediaPipePose(async () => ({
      FilesetResolver: {
        forVisionTasks: async (base: string) => ({ base }),
      },
      PoseLandmarker: {
        createFromOptions: async (fileset: unknown, opts: Record<string, unknown>) => {
          const base = (fileset as { base: string }).base;
          triedBases.push(`${base}:${String((opts["baseOptions"] as { delegate?: string }).delegate)}`);
          if (base === "https://bad.local/mediapipe/wasm") {
            const ev = new Event("error");
            Object.defineProperty(ev, "target", { value: badScript });
            throw ev;
          }
          if ((opts["baseOptions"] as { delegate?: string }).delegate === "GPU") {
            throw new Error("WebGL2 unsupported");
          }
          return { detectForVideo: () => ({ landmarks: [] }), close() {} };
        },
      },
    }), {
      wasmBase: "https://bad.local/mediapipe/wasm/",
      wasmFallbacks: ["https://cdn.example/mediapipe/wasm/"],
      modelUrl: "https://example.invalid/pose.task",
    });

    await mockPose.start(video);
    expect(document.body.contains(badScript)).toBe(false);
    expect(triedBases).toEqual([
      "https://bad.local/mediapipe/wasm:GPU",
      "https://cdn.example/mediapipe/wasm:GPU",
      "https://cdn.example/mediapipe/wasm:CPU",
    ]);
    mockPose.stop();

    const handTried: string[] = [];
    const mockHands = createMediaPipeHands(async () => ({
      FilesetResolver: { forVisionTasks: async (base: string) => ({ base }) },
      HandLandmarker: {
        createFromOptions: async (fileset: unknown) => {
          const base = (fileset as { base: string }).base;
          handTried.push(base);
          if (base === "/broken") throw new Event("error");
          return { detectForVideo: () => ({ landmarks: [] }), close() {} };
        },
      },
    }), {
      wasmBase: "/broken/",
      wasmFallbacks: ["/good/"],
      modelUrl: "https://example.invalid/hand.task",
    });

    await mockHands.start(video);
    expect(handTried).toEqual(["/broken", "/good"]);
    mockHands.stop();
  });
});
