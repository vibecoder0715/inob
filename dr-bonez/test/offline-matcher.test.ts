import { describe, expect, it } from "vitest";
import { LINES, PARTS, PART_IDS } from "../src/bone-catalog.ts";
import { classifyUserInput, findParts, gradeAnswer, isCommand, offlineReply } from "../src/offline-matcher.ts";

describe("offline matcher", () => {
  it.each([
    ["show me your back view", { kind: "view", view: "back" }],
    ["zoom to the knee", { kind: "view", view: "knee" }],
    ["show skull", { kind: "view", view: "skull" }],
    ["show the hand please", { kind: "view", view: "hand" }],
    ["show foot", { kind: "view", view: "foot" }],
    ["show spine", { kind: "view", view: "spine" }],
    ["front view", { kind: "view", view: "front" }],
    ["toggle x-ray", { kind: "layer", mode: "soft_focus" }],
    ["highlight tendons and ligaments", { kind: "layer", mode: "soft_focus" }],
    ["bones only", { kind: "layer", mode: "bones_only" }],
    ["normal view", { kind: "layer", mode: "all" }],
    ["start quiz", { kind: "quiz_start" }],
    ["stop the quiz", { kind: "quiz_stop" }],
    ["no more questions please", { kind: "quiz_stop" }],
    ["stop!", { kind: "hush" }],
    ["okay stop it", { kind: "hush" }],
    ["be quiet", { kind: "hush" }],
    ["put all back", { kind: "reset_body" }],
    ["pop out the femur", { kind: "detach", part: "femur" }],
  ])("command %s", (text, intent) => {
    const i = classifyUserInput(text);
    expect(i).toEqual(intent);
    expect(isCommand(i)).toBe(true);
  });

  it("a long question that only contains 'stop' is not an interruption", () => {
    expect(classifyUserInput("what bone helps me stop when I run fast").kind).not.toBe("hush");
  });

  it("answers the tendon vs ligament question exactly", () => {
    const i = classifyUserInput("What is the difference between a tendon and a ligament?");
    expect(i).toEqual({ kind: "tendon_vs_ligament" });
    expect(offlineReply(i)).toBe(LINES.tendonVsLigament);
    expect(offlineReply(i)).toMatch(/tendon connects muscle to bone/i);
    expect(offlineReply(i)).toMatch(/ligament connects bone to bone/i);
  });

  it("knows bone counts", () => {
    expect(classifyUserInput("how many bones in the hand?")).toEqual({ kind: "part", part: "hand" });
    expect(offlineReply({ kind: "part", part: "hand" })).toContain("27 bones");
    expect(classifyUserInput("How many bones does the body have?")).toEqual({ kind: "bone_count" });
    expect(offlineReply({ kind: "bone_count" })).toContain("206");
  });

  it("recognizes every structure by its label and its keywords", () => {
    for (const id of PART_IDS) {
      expect(findParts(`tell me about the ${PARTS[id].label}`)[0]).toBe(id);
      expect(classifyUserInput(`what is the ${PARTS[id].label}?`)).toEqual({ kind: "part", part: id });
    }
    expect(classifyUserInput("tell me about the femur")).toEqual({ kind: "part", part: "femur" });
    expect(classifyUserInput("what is a tendon?")).toEqual({ kind: "part", part: "patellar_tendon" });
    expect(classifyUserInput("explain the ACL")).toEqual({ kind: "part", part: "knee_ligament" });
  });

  it("redirects personal medical questions", () => {
    const i = classifyUserInput("my knee hurts what should I do");
    expect(i).toEqual({ kind: "medical" });
    expect(offlineReply(i)).toMatch(/parent, teacher, or doctor/);
  });

  it("falls back helpfully on nonsense", () => {
    expect(classifyUserInput("banana spaceship")).toEqual({ kind: "unknown" });
    expect(offlineReply({ kind: "unknown" })).toBe(LINES.fallback);
  });

  it("grades typed answers", () => {
    expect(gradeAnswer("it is the thigh bone", "femur", ["femur", "thigh bone"])).toBe("correct");
    expect(gradeAnswer("the skull", "femur", ["femur"])).toBe("wrong");
    expect(gradeAnswer("the band that ties muscle to your heel", "achilles_tendon", ["achilles"])).toBe("unclear");
    expect(gradeAnswer("banana", "femur", ["femur"])).toBe("unclear");
  });

  it("rotates through a part's facts", () => {
    const f = PARTS.foot.facts;
    expect(offlineReply({ kind: "part", part: "foot" }, 0)).toBe(f[0]);
    expect(offlineReply({ kind: "part", part: "foot" }, 1)).toBe(f[1]);
    expect(offlineReply({ kind: "part", part: "foot" }, f.length)).toBe(f[0]);
  });

  describe("quiz routes (only while a quiz is running)", () => {
    const q = { quiz: true };
    it.each([
      "repeat", "Repeat the question", "repeat question please", "can you repeat that?", "say it again", "what was the question?", "pardon", "once more", "Dr. Bonez, could you repeat the question",
    ])("%s -> repeat", (text) => expect(classifyUserInput(text, q)).toEqual({ kind: "quiz_repeat" }));
    it.each([
      "change question", "change the question", "Can you change the question?", "next question", "skip", "skip this one", "another question", "give me a different question", "I don't know", "no idea", "new question please",
    ])("%s -> change", (text) => expect(classifyUserInput(text, q)).toEqual({ kind: "quiz_change" }));
    it("they are commands, never sent to the AI or graded as answers", () => {
      expect(isCommand(classifyUserInput("repeat the question", q))).toBe(true);
      expect(isCommand(classifyUserInput("change the question", q))).toBe(true);
    });
    it("outside a quiz the same words are ordinary chat", () => {
      for (const text of ["repeat the question", "change the question", "skip", "next question"]) {
        expect(["quiz_repeat", "quiz_change"]).not.toContain(classifyUserInput(text).kind);
      }
    });
    it("real answers and long questions are not hijacked", () => {
      expect(classifyUserInput("the femur", q)).toEqual({ kind: "part", part: "femur" });
      expect(classifyUserInput("is it the bone that helps me skip rope without hurting my knees", q).kind).not.toBe("quiz_change");
      expect(classifyUserInput("tell me about the femur again and again and again please", q).kind).not.toBe("quiz_repeat");
      expect(classifyUserInput("stop the quiz", q)).toEqual({ kind: "quiz_stop" });
    });
  });
});