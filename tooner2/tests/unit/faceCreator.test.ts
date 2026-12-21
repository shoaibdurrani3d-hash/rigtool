import { describe, expect, it } from "vitest";
import { engine, HUMAN_STARTS, CREATURE_STARTS, randomHuman, randomCreature, latticeZero, warpPoint } from "../../src/core/faceCreator";

const seeded = (s: number) => () => ((s = (s * 9301 + 49297) % 233280) / 233280);
const bad = (svg: string) => /NaN|undefined|Infinity/.test(svg);

describe("Face Creator engine", () => {
  it("renders the default face and every start face", () => {
    const E = engine();
    expect(E.S.length).toBeGreaterThan(400);
    for (const st of [{ n: "default", p: {} }, ...HUMAN_STARTS, ...CREATURE_STARTS]) {
      const r = E.render({ ...E.defaults(), ...st.p }, { id: "t" });
      expect(bad(r.svg), st.n).toBe(false);
    }
  });
  it("human faces never show creature settings; creature kind does", () => {
    const E = engine(), demon = CREATURE_STARTS.find((s) => s.n === "Demon")!.p;
    const h = E.derive({ ...E.defaults(), ...demon });
    expect(h.horns).toBe("none"); expect(h.pupilShape).toBe("round"); expect(h.mouthIn).not.toBe("monster"); expect(h.eyeGlow).toBe(0);
    const c = E.derive({ ...E.defaults(), ...demon, kind: "creature" });
    expect(c.horns).toBe("devil"); expect(c.pupilShape).toBe("slit");
  });
  it("random human faces stay inside the classic ranges (as v1) and have no creature parts", () => {
    const E = engine(), r = seeded(7);
    for (let i = 0; i < 25; i++) {
      const P = randomHuman(r);
      for (const s of E.S) if (s.t === "r" && s.a0 != null && E.CLASSIC.has(s.k)) { expect(P[s.k]).toBeGreaterThanOrEqual(s.a0 - 1e-9); expect(P[s.k]).toBeLessThanOrEqual(s.b0! + 1e-9); }
      for (const k of E.CREATURE_KEYS) expect(P[k]).toEqual(E.BY[k].d);
      expect(bad(E.render(P, { id: "r" }).svg)).toBe(false);
    }
  });
  it("caricature only pushes the classic sliders and stays inside range + 50%", () => {
    const E = engine(), s = E.BY.eyeSize, span = s.b0! - s.a0!;
    const P = E.derive({ ...E.defaults(), eyeSize: s.b0, caricature: 2 });
    expect(P.eyeSize).toBeLessThanOrEqual(s.b0! + span * 0.5 + 1e-9);
    const Q = E.derive({ ...E.defaults(), irisGlowOut: 0.5, caricature: 2, kind: "creature" });
    expect(Q.irisGlowOut).toBeCloseTo(0.5);
  });
  it("random creature puts a creature layer on the same human face", () => {
    const E = engine(), base = randomHuman(seeded(3)), C = randomCreature(base, seeded(5));
    expect(C.kind).toBe("creature"); expect(C.faceW).toBe(base.faceW); expect(C.hairStyle).toBe(base.hairStyle);
    expect(bad(E.render(C, { id: "c" }).svg)).toBe(false);
  });
});

describe("Face Creator FFD", () => {
  it("a zero lattice changes nothing; a moved point bends the part", () => {
    const E = engine(), L = latticeZero(3);
    expect(warpPoint(10, 20, [0, 0, 100, 100], L)).toEqual([10, 20]);
    L.d[5] = [0.1, 0];
    const p = warpPoint(33, 33, [0, 0, 100, 100], L); expect(p[0]).toBeGreaterThan(33);
    const a = E.render(E.defaults(), { id: "a" }).svg, b = E.render({ ...E.defaults(), ffd: { nose: L } }, { id: "a" }).svg;
    expect(a).not.toBe(b); expect(bad(b)).toBe(false);
    const c = E.render({ ...E.defaults(), ffd: { eyes: L, hair: L, mouth: L, brows: L, ears: L } }, { id: "c" }).svg;
    expect(bad(c)).toBe(false);
  });
  it("layers mode wraps each face layer", () => {
    const E = engine(), svg = E.render(E.defaults(), { id: "l", layers: true }).svg;
    for (const n of ["Hair back", "Ears", "Face", "Nose", "Mouth", "Eyes", "Brows", "Hair front"]) expect(svg).toContain(`data-layer="${n}"`);
  });
});

import { emptyScene } from "../../src/core/doc";
import { addFaceCreatorChar, applyFace, faceParamsOf, canTakeFace } from "../../src/core/faceCreator/toScene";
import { headLayers, faceLayer } from "../../src/core/headLayers";
import { addStickPerson } from "../../src/core/stickPerson";

describe("Face Creator -> character", () => {
  it("a new character gets the face as named, masked, 360-ready layers", () => {
    const E = engine(), P = { ...E.defaults(), ...HUMAN_STARTS[5].p };
    const { scene, id } = addFaceCreatorChar(emptyScene(), 0, 0, P);
    const rows = headLayers(scene, id), names = rows.map((r) => r.name);
    for (const n of ["head", "Hair back", "Ear L", "Ear R", "Face", "Nose", "Mouth", "Eye L", "Eye R", "Brow L", "Brow R", "Hair front"]) expect(names, n).toContain(n);
    expect(names).not.toContain("Shirt");
    const face = faceLayer(scene, id); expect(face && scene.nodes[face].name).toBe("Face");
    const masked = Object.values(scene.nodes).filter((q) => (q.extra as { mask?: unknown } | undefined)?.mask);
    expect(masked.length).toBeGreaterThan(1);
    expect(faceParamsOf(scene, id)?.hairStyle).toBe(P.hairStyle);
    for (const q of Object.values(scene.nodes)) if (q.kind === "shape" && q.geom.type === "path") expect(/NaN|undefined/.test(q.geom.d), q.name).toBe(false);
  });
  it("Apply again replaces the face (no left-overs), and works on a plain stick person", () => {
    const E = engine(); let { scene, id } = addFaceCreatorChar(emptyScene(), 0, 0, E.defaults());
    const before = Object.keys(scene.nodes).length;
    scene = applyFace(scene, id, { ...E.defaults(), hairStyle: "bald", glasses: "round" });
    expect(Object.keys(scene.nodes).length).toBeLessThan(before + 40);
    expect(headLayers(scene, id).map((r) => r.name)).toContain("Glasses");
    const st = addStickPerson(emptyScene(), 0, 0, 300, "Stick");
    expect(canTakeFace(st.scene, st.id)).toBe(true);
    const out = applyFace(st.scene, st.id, E.defaults());
    expect(headLayers(out, st.id).map((r) => r.name)).toContain("Eye L");
  });
  it("creature face keeps its creature layers on the character", () => {
    const E = engine(), P = { ...E.defaults(), ...CREATURE_STARTS[2].p, kind: "creature" as const };
    const { scene, id } = addFaceCreatorChar(emptyScene(), 0, 0, P);
    expect(headLayers(scene, id).map((r) => r.name)).toContain("Horns");
  });
});

import { addNodes } from "../../src/core/doc";
import { attachFace, addFaceObject, faceParamsFor, fcFaceIn, targetOf } from "../../src/core/faceCreator/toScene";

describe("Face Creator on any object", () => {
  const cup = () => addNodes(emptyScene(), [{ id: "cup", kind: "shape", name: "Cup", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 400, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 160, h: 200 }, fill: { type: "solid", color: "#c04030" }, stroke: null } as never]);
  it("face only goes on a plain object and moves with it", () => {
    const E = engine(), s0 = cup(); expect(targetOf(s0, "cup").kind).toBe("object");
    const r = attachFace(s0, "cup", E.defaults(), "features"); expect(r.face).toBeTruthy();
    const f = r.scene.nodes[r.face!], w = r.scene.nodes[f.parent!] as { children: string[]; name: string };
    expect(w.children).toContain("cup"); expect(w.name).toBe("Cup (with face)");
    const names = (f as { children: string[] }).children.map((c) => r.scene.nodes[c].name);
    expect(names).toEqual(expect.arrayContaining(["Eye L", "Eye R", "Nose", "Mouth"])); expect(names).not.toContain("Hair front"); expect(names).not.toContain("Face");
    expect(fcFaceIn(r.scene, "cup")).toBe(r.face); expect(faceParamsFor(r.scene, "cup")?.eyeSize).toBe(E.defaults().eyeSize);
    // Apply again on the same object = the same face group refilled, no second wrapper
    const r2 = attachFace(r.scene, "cup", { ...E.defaults(), eyeSize: 1.4 }, "head"); expect(r2.face).toBe(r.face);
    expect(r2.scene.root.length).toBe(1); expect((r2.scene.nodes[r.face!] as { children: string[] }).children.map((c) => r2.scene.nodes[c].name)).toContain("Face");
  });
  it("face only on a stick person rides its head bone; whole head replaces it", () => {
    const E = engine(), st = addStickPerson(emptyScene(), 0, 0, 300, "Stick");
    const r = attachFace(st.scene, st.id, E.defaults(), "features"); expect(r.face).toBeTruthy();
    expect(rigOfParts(r.scene, st.id)).toContain(r.face);
    const h = attachFace(st.scene, st.id, E.defaults(), "head"); expect(headLayers(h.scene, st.id).map((q) => q.name)).toContain("Eye L");
  });
  it("nothing picked: the face is an object of its own", () => {
    const E = engine(), r = addFaceObject(emptyScene(), 100, 100, E.defaults(), "head");
    expect(r.scene.root).toContain(r.id); expect((r.scene.nodes[r.id] as { children: string[] }).children.length).toBeGreaterThan(5);
  });
});
import { rigOf } from "../../src/core/rig";
const rigOfParts = (s: ReturnType<typeof emptyScene>, id: string) => rigOf(s.nodes[id])!.parts.map((p) => p.node);
