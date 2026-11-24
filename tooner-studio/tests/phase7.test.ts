import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { importKit } from "../src/facekit/import";
import { KIT_TEMPLATE } from "../src/facekit/kitTemplate";
import { TEMPLATE_SVG } from "../src/facerig/sets";
import { newFaceKit } from "../src/facekit/new";
import { kitFrame, blinkAmount, layerShape } from "../src/facekit/kit";
import { applyExpression, blinkKeys, editPoints, exprSpan, moveExpr, pathOffsetAt, removeExpr, replaceArt, setPathKey, setPose } from "../src/facekit/ops";
import { applyLipSync, mouthMap, textToShapes, timeShapes, DEFAULT_TIMING } from "../src/facekit/lipsync";
import { bbox, parsePath, flatB } from "../src/facekit/bez";
import { insertUnder } from "../src/ui/store";
import { newProject, newCharacter } from "../src/engine/project";
import type { FaceKitLayer, Layer } from "../src/engine/types";

const USER = readFileSync(new URL("./fixtures/user-eyes.svg", import.meta.url), "utf8");
const kit = (svg?: string): FaceKitLayer => ({ ...newFaceKit(svg), id: "k1", name: "Face", x: 0, y: 0 } as FaceKitLayer);
const fps = 24;

describe("svg templates are valid XML", () => {
  for (const [name, svg] of [["face kit", KIT_TEMPLATE], ["face rig", TEMPLATE_SVG]] as const) {
    it(name + ": header, no -- in comments, unique ids", () => {
      expect(svg.startsWith("<?xml")).toBe(true);
      for (const m of svg.matchAll(/<!--([\s\S]*?)-->/g)) expect(m[1].includes("--")).toBe(false);
      const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      // balanced tags (rough well-formedness)
      const open = (svg.match(/<g[\s>]/g) || []).length, close = (svg.match(/<\/g>/g) || []).length;
      expect(open).toBe(close);
    });
  }
});

describe("importer", () => {
  it("reads the user's eye sheet (their naming): eyes + brows with angry / bored / sad", () => {
    const r = importKit(USER);
    const eyes = r.parts.filter((p) => p.kind === "eye"), brows = r.parts.filter((p) => p.kind === "brow");
    expect(eyes.length).toBe(2);
    expect(brows.length).toBe(2);
    for (const p of [...eyes, ...brows]) for (const pose of ["angry", "bored", "sad"]) expect(p.poses).toContain(pose);
    const e = eyes[0];
    const roles = e.layers.map((l) => l.role);
    for (const r0 of ["ball", "cornea", "lid"]) expect(roles).toContain(r0);
    // lids are clipped inside the ball
    expect(e.layers.find((l) => l.role === "lid")!.clip).toBe("ball");
    // brow: back stroke and front stroke
    expect(brows[0].layers.map((l) => l.role).sort()).toEqual(["browBack", "browFront"]);
  });
  it("reads the premade template: head, nose, mouth with the phoneme shapes", () => {
    const r = importKit(KIT_TEMPLATE);
    const mouth = r.parts.find((p) => p.kind === "mouth")!;
    expect(r.parts.some((p) => p.kind === "nose")).toBe(true);
    expect(r.parts.some((p) => p.kind === "head")).toBe(true);
    for (const s of ["AEI", "O", "U", "E", "L", "FV", "MBP", "CDK"]) expect(mouth.poses).toContain(s);
    expect(mouth.marks).toBeTruthy();
    // mouth "L" is a pose, not a side
    expect(r.parts.filter((p) => p.kind === "mouth").length).toBe(1);
  });
  it("closing Z snaps the end to the start (no tiny extra segment)", () => {
    const [b] = parsePath("M0 0 C10 0 10 10 0 10 C-10 10 -10 0 0 0.01 Z");
    expect(b.closed).toBe(true);
    expect(b.segs.length).toBe(2);
  });
});

describe("kit frame", () => {
  const L = kit();
  const eye = L.parts.find((p) => p.kind === "eye")!;
  const shapeOf = (K: FaceKitLayer, role: string, pid = eye.id) => kitFrame(K, 0, fps).parts.find((q) => q.part.id === pid)!.draws.find((d) => d.layer.role === role)!.shape;
  it("upper lid close moves the lid down but keeps a line", () => {
    const K = structuredClone(L);
    const open = bbox([shapeOf(K, "lid")]);
    K.tracks["fk." + eye.id + ".close"] = [{ t: 0, v: 1 }];
    const shut = bbox([shapeOf(K, "lid")]);
    expect(shut.y1).toBeGreaterThan(open.y1 + 5);
  });
  it("lid rotation and lower lid rotation are separate", () => {
    const K = structuredClone(L);
    const lid0 = flatB(shapeOf(K, "lid")), low0 = flatB(shapeOf(K, "lower"));
    K.tracks["fk." + eye.id + ".lid.rot"] = [{ t: 0, v: 20 }];
    expect(flatB(shapeOf(K, "lid"))).not.toEqual(lid0);
    expect(flatB(shapeOf(K, "lower"))).toEqual(low0);
    K.tracks["fk." + eye.id + ".lower.rot"] = [{ t: 0, v: -15 }];
    expect(flatB(shapeOf(K, "lower"))).not.toEqual(low0);
  });
  it("brow straight <-> curve: 0 puts the stroke on the line between its ends", () => {
    const K = structuredClone(L), brow = K.parts.find((p) => p.kind === "brow")!;
    K.tracks["fk." + brow.id + ".smooth"] = [{ t: 0, v: 0 }];
    const s = shapeOf(K, "browFront", brow.id);
    const A = s.start, B = s.segs[s.segs.length - 1][2];
    const off = (p: [number, number]) => Math.abs((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0])) / Math.hypot(B[0] - A[0], B[1] - A[1]);
    for (const sg of s.segs) expect(off(sg[2])).toBeLessThan(0.5);
  });
  it("poses blend over the key's frames", () => {
    const K = structuredClone(L);
    setPose(K, [eye.id], "angry", 0, { ease: "linear", frames: 10 });
    const a = flatB(layerShape(K, eye, eye.layers.find((l) => l.role === "lid")!, 0, fps)!);
    const m = flatB(layerShape(K, eye, eye.layers.find((l) => l.role === "lid")!, 5 / fps, fps)!);
    const b = flatB(layerShape(K, eye, eye.layers.find((l) => l.role === "lid")!, 10 / fps, fps)!);
    expect(a).not.toEqual(b);
    for (let i = 0; i < a.length; i++) expect(m[i]).toBeCloseTo((a[i] + b[i]) / 2, 3);
  });
});

describe("expressions, blink, path keys, replace art", () => {
  it("an expression is one removable block", () => {
    const K = kit();
    const id = applyExpression(K, "angry", 1, { ease: "smooth", frames: 6 });
    expect(Object.values(K.poseKeys).flat().filter((k) => k.src === id).length).toBeGreaterThan(2);
    const [a] = exprSpan(K, id, fps);
    expect(a).toBeCloseTo(1);
    moveExpr(K, id, 0.5);
    expect(exprSpan(K, id, fps)[0]).toBeCloseTo(1.5);
    removeExpr(K, id);
    expect(Object.values(K.poseKeys).flat().length).toBe(0);
    expect(K.exprs?.length).toBe(0);
  });
  it("auto blink follows its timing; a keyed blink closes and opens", () => {
    const K = kit();
    expect(blinkAmount(K, 1, fps)).toBe(0);
    K.blink = { ...K.blink, auto: true, every: 2, random: 0, seed: 1 };
    let hits = 0;
    for (let f = 0; f < 10 * fps; f++) if (blinkAmount(K, f / fps, fps) > 0.9) hits++;
    expect(hits).toBeGreaterThan(3);
    const K2 = kit();
    blinkKeys(K2, 1, fps, 6);
    // a keyed blink is its own layer on top of the lid animation (it never rewrites lid keys)
    expect(K2.blinks?.length).toBe(1);
    expect(blinkAmount(K2, 1 + 3 / fps, fps)).toBeGreaterThan(0.9);
    expect(blinkAmount(K2, 1 + 7 / fps, fps)).toBe(0);
    expect(Object.keys(K2.tracks).length).toBe(0);
  });
  it("path keyframes: dragging an anchor moves its handles, keys interpolate", () => {
    const K = kit();
    const e = K.parts.find((p) => p.kind === "eye")!, ly = e.layers.find((l) => l.role === "ball")!;
    const base = layerShape(K, e, ly, 0, fps)!, n = flatB(base).length;
    const pt = editPoints(base).find((q) => q.kind === "a")!;
    expect(pt.moves.length).toBeGreaterThanOrEqual(2);
    const d = pathOffsetAt(ly, 1, n);
    for (const i of pt.moves) d[i] += 10;
    setPathKey(ly, 1, d);
    setPathKey(ly, 0, new Array(n).fill(0));
    const at1 = flatB(layerShape(K, e, ly, 1, fps)!), at05 = flatB(layerShape(K, e, ly, 0.5, fps)!), at0 = flatB(layerShape(K, e, ly, 0, fps)!);
    expect(at1[pt.at] - at0[pt.at]).toBeCloseTo(10, 3);
    expect(at05[pt.at] - at0[pt.at]).toBeGreaterThan(0);
    expect(at05[pt.at] - at0[pt.at]).toBeLessThan(10);
  });
  it("replacing the art keeps the animation", () => {
    const K = kit();
    applyExpression(K, "angry", 0, { ease: "smooth", frames: 6 });
    const before = Object.values(K.poseKeys).flat().length;
    const imp = importKit(USER);
    replaceArt(K, [...imp.parts, ...K.parts.filter((p) => p.kind === "mouth" || p.kind === "nose" || p.kind === "head")], imp.radius);
    expect(Object.values(K.poseKeys).flat().length).toBe(before);
    expect(() => kitFrame(K, 0.2, fps)).not.toThrow();
  });
});

describe("lip sync", () => {
  it("text -> shapes", () => {
    const s = textToShapes("Mama, fee!").map((q) => q.shape);
    expect(s[0]).toBe("MBP");
    expect(s).toContain("AEI");
    expect(s).toContain("FV");
    expect(s).toContain("E");
    expect(s[s.length - 1]).toBe("REST");
  });
  it("hold frames and speed control how long each mouth stays", () => {
    const seq = textToShapes("ma");
    const T = { ...DEFAULT_TIMING, hold: { ...DEFAULT_TIMING.hold, MBP: 6, AEI: 8 } };
    const c = timeShapes(seq, T, fps);
    expect(c[0].frames).toBe(6);
    expect(c[1].frames).toBe(8);
    const fast = timeShapes(seq, { ...T, speed: 2 }, fps);
    expect(fast[0].frames).toBe(3);
    const fit = timeShapes(seq, { ...T, fitSeconds: 2 }, fps);
    const last = fit[fit.length - 1];
    expect(last.t + last.frames / fps).toBeCloseTo(2, 1);
  });
  it("writes one removable block of mouth pose keys mapped to the sheet", () => {
    const K = kit();
    const mouth = K.parts.find((p) => p.kind === "mouth")!;
    const map = mouthMap(K, mouth);
    expect(map.O).toBe("O");
    const { id, cues } = applyLipSync(K, "Hello world", 1, fps, DEFAULT_TIMING);
    expect(K.poseKeys[mouth.id].length).toBe(cues.length);
    expect(K.poseKeys[mouth.id][0].t).toBeCloseTo(1);
    removeExpr(K, id);
    expect(K.poseKeys[mouth.id].length).toBe(0);
  });
});

describe("timeline order", () => {
  it("a face goes right under its character (after its other faces)", () => {
    const p = newProject();
    const a = newCharacter(p, "man"); p.layers.push(a);
    const b = newCharacter(p, "woman"); p.layers.push(b);
    const f1 = { ...kit(), id: "f1", attach: { layer: a.id } } as Layer;
    const f2 = { ...kit(), id: "f2", attach: { layer: a.id } } as Layer;
    const f3 = { ...kit(), id: "f3", attach: { layer: b.id } } as Layer;
    insertUnder(p, f1); insertUnder(p, f3); insertUnder(p, f2);
    expect(p.layers.map((l) => l.id)).toEqual([a.id, "f1", "f2", b.id, "f3"]);
  });
});
