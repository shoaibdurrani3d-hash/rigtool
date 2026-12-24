import { describe, expect, it } from "vitest";
import { KEY_VIEWS, PRESETS, buildStandin, drawView, makeBody, silhouettePts, viewOf, type PresetId } from "../../src/core/bodyCreator";
import { bipedBones } from "../../src/core/rig";

const IDS = Object.keys(PRESETS) as PresetId[];
const bad = (s: string) => /NaN|undefined|Infinity/.test(s);
const cmds = (d: string) => (d.match(/[MCLZ]/g) || []).length;
const width = (pts: [number, number][]) => Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));

describe("Character Creator C1 engine", () => {
  it("draws every preset in all 5 key views with the 7 body parts", () => {
    for (const id of IDS) for (const v of KEY_VIEWS) {
      const r = drawView(PRESETS[id], v);
      expect(bad(r.svg), `${id} ${v}`).toBe(false);
      expect(r.parts.map((p) => p.name).sort()).toEqual(["Arm L", "Arm R", "Head", "Leg L", "Leg R", "Neck", "Torso"]);
    }
  });
  it("outlines keep the same number of points in every view (so turning can morph)", () => {
    for (const id of IDS) {
      const n = KEY_VIEWS.map((v) => drawView(PRESETS[id], v).outline);
      expect(new Set(n.map((o) => cmds(o.torso))).size).toBe(1);
      expect(new Set(n.map((o) => cmds(o.head))).size).toBe(1);
    }
  });
  it("front and back are the same width; the side view is narrower for anatomy bodies; 3/4 sits between", () => {
    for (const id of IDS) {
      const S = buildStandin(PRESETS[id]), w = (v: number) => width(silhouettePts(S.torso, v));
      expect(w(180)).toBeCloseTo(w(0), 3);
      if (PRESETS[id].mode === "anat") { expect(w(90)).toBeLessThan(w(0)); expect(w(45)).toBeLessThan(w(0) + 1e-6); expect(w(45)).toBeGreaterThan(w(90)); }
    }
  });
  it("views over 180 are the mirror of 360 - view", () => {
    expect(viewOf(315)).toEqual({ view: 45, flip: true });
    expect(viewOf(-90)).toEqual({ view: 90, flip: true });
    const r = drawView(PRESETS.tvflat, 270);
    expect(r.view).toBe(90); expect(r.flip).toBe(true); expect(r.svg.startsWith('<g transform="scale(-1 1)">')).toBe(true);
  });
  it("joints carry every stick person bone name (for the rig in C3)", () => {
    const J = buildStandin(PRESETS.stylised).joints;
    for (const b of bipedBones(300)) expect(J[b.id], b.id).toBeTruthy();
    expect(J.uaR[0]).toBeLessThan(0); expect(J.uaL[0]).toBeGreaterThan(0);         // R = screen-left from the front, as in the rig
    expect(J.headTop[1]).toBeCloseTo(-PRESETS.stylised.H);
  });
  it("in the side view the near arm is drawn over the torso and the far arm under it", () => {
    const order = drawView(PRESETS.stylised, 90).parts.map((p) => p.name), t = order.indexOf("Torso");
    expect(order.indexOf("Arm R")).toBeGreaterThan(t); expect(order.indexOf("Arm L")).toBeLessThan(t);
  });
  it("sliders change the stand-in: heads tall, leg length, body shape", () => {
    const a = buildStandin(makeBody("stylised")), b = buildStandin(makeBody("stylised", { heads: 3 }));
    expect(b.hh).toBeGreaterThan(a.hh * 2);
    const c = buildStandin(makeBody("stylised", { legF: 0.4 }));
    expect(c.crY).toBeGreaterThan(a.crY);
    const pear = buildStandin(makeBody("retro", { shape: { type: "pear" } })).torso.lv, top = pear[2].hw, low = pear[pear.length - 3].hw;
    expect(low).toBeGreaterThan(top * 1.5);
    expect(makeBody("retro", { shape: { type: "pear" } }).shape.W).toBe(PRESETS.retro.shape.W);   // nested values are merged, not replaced
  });
});
