// H1 hands of any shape (core/bodyCreator/hand2.ts + the Hands sliders in creator.ts)
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { HAND0, HAND_STYLES, PRESETS, addBodyChar, buildStandin, clone, drawView, getVal, loadBody, saveBody, setVal, type HandParams } from "../../src/core/bodyCreator";
import { handDrawing, handLook } from "../../src/core/bodyCreator/hand2";
import type { Scene, SceneNode } from "../../src/core/types";

const HANDS: [string, Partial<HandParams>][] = [
  ...Object.entries(HAND_STYLES),
  ["3 fat stubby", { fingers: 3, fingerL: 0.4, fingerW: 1.3, palmW: 1.6, thumb: 1.6 }],
  ["5 thin long spread", { fingers: 5, fingerL: 1.6, fingerW: 0.5, palmW: 0.6, palmL: 1.5, spread: 1, split: 1 }],
  ["pointed claws", { fingers: 4, tip: 1, claw: 1, spread: 0.6, thumb: 0.4 }],
];
const full = (h: Partial<HandParams>): HandParams => ({ ...HAND0, fingers: 4, size: 0.4, ...h }) as HandParams;
const finite = (q: number[][]) => q.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

describe("H1 hands of any shape", () => {
  it("every style and extreme slider set: one piece per finger + thumb, finite points, the same number of points at every angle", () => {
    for (const [, h0] of HANDS) {
      const h = full(h0), ref = handLook(0, h);
      expect(ref.digits.length).toBe(h.fingers); expect(ref.lines.length).toBe(4);
      for (let psi = 0; psi < 360; psi += 15) {
        const L = handLook(psi, h);
        expect(L.palm.length).toBe(ref.palm.length); expect(L.digits.map((d) => d.length)).toEqual(ref.digits.map((d) => d.length)); expect(L.lines.map((l) => l.length)).toEqual(ref.lines.map((l) => l.length));
        for (const q of [L.palm, ...L.digits, ...L.lines]) expect(finite(q)).toBe(true);
      }
    }
  });
  it("turning is smooth: between angles 1 degree apart no point of the outline or a detail line jumps", () => {
    for (const [name, h0] of HANDS) {
      const h = full(h0); let prev = handLook(0, h), shape = 0, lines = 0;
      const step = (a: number[][], b: number[][]) => a.reduce((m, p, i) => Math.max(m, Math.hypot(p[0] - b[i][0], p[1] - b[i][1])), 0);
      for (let psi = 1; psi <= 360; psi++) {
        const L = handLook(psi, h);
        shape = Math.max(shape, step([prev.palm, ...prev.digits].flat(), [L.palm, ...L.digits].flat())); lines = Math.max(lines, step(prev.lines.flat(), L.lines.flat()));
        prev = L;
      }
      // hand units (the hand is ~0.8 long): a degree moves the outline a hair; a detail line grows / shrinks over several degrees, never jumps
      expect(shape, name).toBeLessThan(0.02); expect(lines, name).toBeLessThan(0.06);
    }
  });
  it("the palm is open at the wrist and as wide as the arm there (inset for the rig's arm line) in every view", () => {
    const P = clone(PRESETS.tvflat), S = buildStandin(P);
    for (const v of [0, 45, 90, 135, 180]) for (const s of ["R", "L"] as const) {
      const Hd = handDrawing(P, S, s, v, P.style.ow / 2), a = Hd.fill[0][0], b = Hd.fill[0][Hd.fill[0].length - 1];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(S.arms[s].w[4] - P.style.ow, 1);
      expect(Hd.ink[0][0]).toEqual(a);      // the palm's ink starts at the wrist corner and ends at the other: no line across
    }
  });
  it("sliders: Hand style sets the values, fingers 3 / 4 / 5, Save / Open keeps them, old files open with the standard hand", () => {
    const P = setVal(clone(PRESETS.retro), "hand.style", "claw");
    expect(P.hand.claw).toBe(HAND_STYLES.claw.claw); expect(getVal(P, "hand.style")).toBe("claw");
    setVal(P, "hand.fingers", "3"); setVal(P, "hand.thumb", 1.4); expect(P.hand.fingers).toBe(3);
    const Q = loadBody(saveBody(P)); expect(Q.hand).toEqual(P.hand);
    const old = loadBody(JSON.stringify({ tooner: "body", v: 1, body: { preset: "retro", hand: { fingers: 5, size: 0.4 } } }));
    expect(old.hand.fingers).toBe(5); expect(old.hand.palmW).toBe(PRESETS.retro.hand.palmW);
    expect(loadBody(JSON.stringify({ body: { preset: "retro", hand: { fingers: 7 } } })).hand.fingers).toBe(4);
  });
  it("every hand draws in the creator and goes onto the rig with the same points in every key view", () => {
    for (const [, h0] of HANDS) {
      const P = clone(PRESETS.stylised); Object.assign(P.hand, h0);
      for (const a of [0, 45, 90, 135, 180, 270]) expect(drawView(P, a).svg).not.toMatch(/NaN/);
      const { scene, id } = addBodyChar(emptyScene(), 0, 0, P), kids = (s: Scene, n: string) => (s.nodes[n] as SceneNode & { children: string[] }).children;
      const hand = kids(scene, id).find((c) => scene.nodes[c].name === "Hand L")!;
      for (const c of kids(scene, hand)) { const v = (scene.nodes[c].extra as { views: Record<string, { d: string }> }).views, cnt = (d: string) => (d.match(/[ML] /g) ?? []).length; expect(Object.values(v).every((g) => !/NaN/.test(g.d))).toBe(true); expect(new Set(Object.values(v).map((g) => cnt(g.d))).size).toBe(1); }
    }
  });
});
