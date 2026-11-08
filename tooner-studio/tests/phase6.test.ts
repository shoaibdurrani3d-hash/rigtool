import { describe, expect, it } from "vitest";
import { faceLib } from "../src/face/lib";
import { curve, newFace, slotState, overlayAt } from "../src/face/face";
import { applyRecipe, applyEmotion, blink, captureClip, applyFaceClip, recipeByName } from "../src/face/ops";
import { parseRhubarb, applyCues, textCues } from "../src/face/lipsync";
import { eventWeight, COLOR_EVENTS } from "../src/face/colors";
import { MARKS, EMO_PRESETS } from "../src/face/marks";
import { CHARS, RECIPES, IDLE, ACTIONS } from "../src/face/packdata";
import type { FaceLayer } from "../src/engine/types";

const mk = (char = "Man") => ({ ...newFace(char), id: "f1", name: "Face", x: 0, y: 0 }) as FaceLayer;
const A = { style: 3, dur: 6, amt: 0, cyc: 0 };

describe("face library", () => {
  it("has the full packs", () => {
    const L = faceLib();
    expect(L.types.eye.names.length).toBe(16 + 11);   // 16 pack eyes + kaomoji/anime eyes
    expect(L.types.brow.names.length).toBe(8);
    expect(L.types.mouth.names.filter((n) => !n.startsWith("kao_")).length).toBe(22);
    for (const v of "XABCDEFGH") expect(L.types.mouth.variants["vis_" + v]).toBeTruthy();
    expect(L.types.extra.names.length).toBeGreaterThanOrEqual(42);
    expect(Object.keys(L.chars).length).toBe(Object.keys(CHARS).length);
    expect(Object.keys(CHARS).length).toBe(11);
    expect((RECIPES as unknown[]).length).toBe(35);
    expect((IDLE as unknown[]).length + (ACTIONS as unknown[]).length).toBeGreaterThanOrEqual(80);
  });
  it("morph families line up across variants", () => {
    const T = faceLib().types.mouth;
    for (const d of T.fams) for (const n of T.names) {
      const f = T.variants[n].fam[d.key];
      if (f) expect(f.c.nodes.length).toBe(d.n);
    }
  });
});

describe("face animation", () => {
  it("curves start at 0 and settle at 1", () => {
    for (let s = 0; s < 12; s++) { if (s === 5) continue; expect(curve(s, 18, 1, 0)).toBeCloseTo(0, 1); expect(curve(s, 18, 1, 1)).toBeCloseTo(1, 1); }
  });
  it("a recipe morphs from the previous shape", () => {
    const F = mk();
    applyRecipe(F, recipeByName("Happy")!, 1, A);
    const before = slotState(F, "mouth", 0.5, 24), mid = slotState(F, "mouth", 1 + 3 / 24, 24), after = slotState(F, "mouth", 2, 24);
    expect(before.f).toBe(1);
    expect(mid.f).toBeGreaterThan(0.05); expect(mid.f).toBeLessThan(0.95);
    expect(after.cur).toBe((recipeByName("Happy") as Record<string, string>).m);
  });
  it("blink closes then reopens", () => {
    const F = mk(); blink(F, 1, 24);
    expect(slotState(F, "eyeL", 1.01, 24).cur).toBe("blink");
    expect(slotState(F, "eyeL", 1 + 3 / 24, 24).cur).not.toBe("blink");
  });
  it("idle loops move the face only inside their range", () => {
    const F = mk(); F.idles.push({ id: "i", name: (IDLE as { n: string }[])[0].n, t0: 1, t1: 3, speed: 1, amount: 1 });
    const o0 = JSON.stringify(overlayAt(F, 0.5)), o1 = JSON.stringify(overlayAt(F, 2.13));
    expect(o0).not.toBe(o1);
  });
  it("emotion presets add marks and a colour", () => {
    expect(EMO_PRESETS.length).toBeGreaterThanOrEqual(32);
    expect(Object.keys(MARKS).length).toBeGreaterThanOrEqual(29);
    const F = mk(); const P = EMO_PRESETS.find((p) => p.marks.length && p.color)!;
    applyEmotion(F, P.n, 1, A, { style: "sticker", mix: false, color: true, hold: 2 });
    expect(F.extras.filter((e) => e.kind === "mark").length).toBe(P.marks.length);
    expect(F.colorEvents[0].kind).toBe(P.color);
  });
  it("face clips round-trip at a new time", () => {
    const F = mk(); applyRecipe(F, recipeByName("Angry")!, 1, A);
    const c = captureClip(F, "c", 0.5, 2); const G = mk(); applyFaceClip(G, c, 5);
    expect(G.feat.mouth[0].t).toBeCloseTo(5.5);
  });
});

describe("lip sync + colour events", () => {
  it("reads Rhubarb JSON and TSV", () => {
    const j = parseRhubarb(JSON.stringify({ mouthCues: [{ start: 0, end: 0.2, value: "X" }, { start: 0.2, end: 0.5, value: "D" }] }));
    expect(j[1].value).toBe("D");
    const t = parseRhubarb("0.00\tX\n0.20\tB\n0.40\tE");
    expect(t.length).toBe(3); expect(t[1].end).toBeCloseTo(0.4);
    const F = mk(); expect(applyCues(F, t, 2, 24, 1)).toBe(3);
    expect(slotState(F, "mouth", 2.25, 24).cur).toBe("vis_B");
  });
  it("text gives mouth shapes", () => { expect(textCues("Bob", 1).map((c) => c.value).join("")).toBe("AEAX"); });
  it("events fade in, hold and fade out", () => {
    expect(Object.keys(COLOR_EVENTS).length).toBe(10);
    const e = { id: "e", kind: "rage", t: 1, dur: 0.8, hold: 1, amount: 1 };
    expect(eventWeight(e, 0.9)).toBe(0); expect(eventWeight(e, 1.1)).toBeGreaterThan(0); expect(eventWeight(e, 1.6)).toBeCloseTo(1); expect(eventWeight(e, 3)).toBe(0);
  });
});
