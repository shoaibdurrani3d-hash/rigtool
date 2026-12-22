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

import { defaultTurn, quickTurn, turnSVG, layersAt, mirrorTurnPoint, layerCentre, setPointXf, toCharHead } from "../../src/core/faceCreator/turn";
import { padPoints, pkey } from "../../src/core/head360";
import { applyRigs, setRig } from "../../src/core/rig";

describe("360 Turn", () => {
  const face = (more = {}) => { const E = engine(), P: any = { ...E.defaults(), ...HUMAN_STARTS[6].p, ...more }; return P; };
  it("Quick Head Turn Setup fills every point of every layout; frames draw clean (ball optional)", () => {
    for (const layout of ["quick", "9", "25", "full"] as const) for (const ball of [false, true]) {
      const P = face(); P.turn = quickTurn(P, { ...defaultTurn(), layout, ball });
      for (const [x, y] of padPoints(layout)) if (pkey(x, y) !== "0:0") expect(P.turn.pts[pkey(x, y)], layout + pkey(x, y)).toBeTruthy();
      for (const hx of [-2, -1, -0.5, 0, 0.3, 1, 2]) for (const hy of [-1, 0, 1]) expect(/NaN|undefined|Infinity/.test(turnSVG(P, hx, hy, { id: "q" })), `${layout} ${ball} ${hx} ${hy}`).toBe(false);
    }
  });
  it("turns smoothly: no part jumps between two angles 1% apart (no flipping drawings)", () => {
    const P = face(); P.turn = quickTurn(P, defaultTurn());
    for (const n of ["Eye L", "Eye R", "Nose", "Mouth", "Brow R", "Hair front", "Ear L"]) {
      let prev = layerCentre(P, -1, 0.3, n)!, worst = 0;
      for (let i = 1; i <= 200; i++) { const c = layerCentre(P, -1 + i / 100, 0.3, n)!; worst = Math.max(worst, Math.hypot(c[0] - prev[0], c[1] - prev[1])); prev = c; }
      expect(worst, n).toBeLessThan(2.5);      // svg units (the face is ~200 wide): small even steps
    }
  });
  it("the far eye narrows, the near ear comes over the face, the eyes are clipped by the Face", () => {
    const P = face(); P.turn = quickTurn(P, defaultTurn());
    const r = layersAt(P, P.turn, 1, 0); expect(r.at["Eye R"].T![0]).toBeLessThan(r.at["Eye L"].T![0]);
    expect(r.order.indexOf("Ear L")).toBeGreaterThan(r.order.indexOf("Face"));
    expect(turnSVG(P, 0.8, 0, { id: "m" })).toContain('clip-path="url(#m_fm)"');
    expect(turnSVG(P, 0.8, 0, { id: "m", masked: false })).not.toContain('clip-path="url(#m_fm)"');
  });
  it("Mirror copies a point to the other side with left / right swapped", () => {
    const P = face(); let t = setPointXf(quickTurn(P, defaultTurn()), "1:0", "Eye L", { x: 0.3 });
    t = mirrorTurnPoint(t, "1:0"); expect(t.pts["-1:0"].xf!["Eye R"].x).toBeCloseTo(-0.3);
  });
  it("Apply: the character's head gets the face's points (layer ids, head units) and turns with rig.hx", () => {
    const P = face(); P.turn = quickTurn(P, defaultTurn());
    const { scene, id } = addFaceCreatorChar(emptyScene(), 0, 0, P);
    const h = rigOf(scene.nodes[id])!.h360!; expect(h.auto).toBe(false); expect(h.layout).toBe("9");
    const eyeL = headLayers(scene, id).find((q) => q.name === "Eye L")!.id; expect(h.pts["1:0"].xf![eyeL]).toBeTruthy();
    const at = (hx: number) => { const s = applyRigs(setRig(scene, id, (r) => ({ ...r, hx }))); return s.nodes[eyeL].t.x; };
    const a = at(0), b = at(0.5), c = at(0.51); expect(b).not.toBeCloseTo(a, 3); expect(Math.abs(c - b)).toBeLessThan(0.5);
    expect(toCharHead(P.turn, "h", { "Eye L": "e" }, 60).pts["1:0"].xf!.e.x).toBeCloseTo(P.turn.pts["1:0"].xf["Eye L"].x * 60);
  });
});

describe("Face Creator round 2", () => {
  const E = engine(), layer = (svg: string, n: string) => { const a = svg.indexOf(`<g data-layer="${n}">`); if (a < 0) return null; const s = a + n.length + 17, b = svg.indexOf(`<g data-layer="`, s); return svg.slice(s, b < 0 ? svg.length : b); };
  const man = { ...E.defaults(), beardStyle: "goatee", stache: "chevron", stubble: 0 };
  it("Beard and Moustache are two parts and two layers: bending one leaves the other", () => {
    const s0 = E.render(man, { id: "m", layers: true }).svg;
    const beard = layer(s0, "Beard")!, st = layer(s0, "Moustache")!;
    expect(st).toContain('data-part="moust"'); expect(beard).toContain('data-part="fhair"'); expect(beard).not.toContain('data-part="moust"');
    const only = layer(E.render({ ...man, beardStyle: "none" }, { id: "m", layers: true }).svg, "Beard")!;
    expect(only.replace(/<[^>]*data-part="fhair"[^>]*>|<\/g>/g, "").trim()).toBe("");      // the moustache style no longer draws inside the Beard layer
    const L = latticeZero(3); L.d[3] = [0.3, -0.4];
    const s1 = E.render({ ...man, ffd: { moust: L } }, { id: "m", layers: true }).svg;
    expect(layer(s1, "Moustache")).not.toBe(st); expect(layer(s1, "Beard")).toBe(beard);
  });
  it("the iris is its own layer inside each eye (drag + FFD); FFD has 8x8", () => {
    const s0 = E.render(E.defaults(), { id: "e" }).svg;
    expect(s0.match(/data-part="iris"/g)?.length).toBe(2);
    const L = latticeZero(7); expect(L.d.length).toBe(64); L.d[10] = [0.2, 0.1];
    const s1 = E.render({ ...E.defaults(), ffd: { iris: L } }, { id: "e" }).svg, s2 = E.render({ ...E.defaults(), iris_mx: 4 }, { id: "e" }).svg;
    expect(s1).not.toBe(s0); expect(bad(s1)).toBe(false); expect(s2).toContain('data-part="iris" transform=');
  });
  it("lashes follow the lid: width points, ends, hairs (upper / lower); Classic keeps the old lashes", () => {
    const P = { ...E.defaults(), lashes: 0.8, luN: 10, lowLash: 0.6, lowLashN: 6 }, s = (q: object) => E.render({ ...P, ...q }, { id: "l" }).svg;
    const a = s({}), cls = s({ lashSys: "classic" });
    expect(bad(a)).toBe(false); expect(a).not.toBe(cls);
    expect(s({ luStops: [{ t: 0, w: 0.2 }, { t: 1, w: 2.5 }] })).not.toBe(a);
    expect(s({ luCapOut: "round", luCapIn: "bevel" })).not.toBe(a);
    expect(s({ luN: 0 })).not.toBe(a); expect(s({ luWave: 0.8, luFrizz: 0.6, luClump: 0.5 })).not.toBe(a);
    expect(s({ llLink: "same as upper", luCurl: 1.2 })).not.toBe(s({ luCurl: 1.2 }));
    expect(engine().lashWidthAt([{ t: 0, w: 1 }, { t: 1, w: 3 }], 0.5)).toBeCloseTo(2, 5);
  });
  it("teeth follow the mouth arc with their tops behind the gums; drawn lips (symmetry on / off)", () => {
    const P: Record<string, any> = { ...E.defaults(), mouthOpen: 0.8, mouthIn: "detailed", gums: 0.6, lowerTeeth: 0.6 }, s = (q: object) => E.render({ ...P, ...q }, { id: "t" }).svg;
    const a = s({}); expect(bad(a)).toBe(false);
    const gum = a.lastIndexOf(`fill="${P.gumCol}"`), tooth = a.indexOf(`fill="${P.teethCol}"`);
    expect(gum).toBeGreaterThan(tooth);      // the gums are drawn after (over) the teeth
    expect(s({ teethFollow: 0 })).not.toBe(a); expect(s({ gumScallop: 0 })).not.toBe(a);
    const style = s({ mouthOpen: 0 }), drawn = s({ mouthOpen: 0, lipShape: "drawn" });
    expect(bad(drawn)).toBe(false); expect(drawn.length).toBeGreaterThan(style.length * 0.9);
    const own = s({ mouthOpen: 0, lipShape: "drawn", lipU: [[0, -0.1], [0.3, -0.5], [0.7, -0.3]], lipL: [[0.6, 0.3], [0, 0.55]] });
    expect(own).not.toBe(drawn); expect(s({ mouthOpen: 0, lipShape: "drawn", lipSym: "off", lipUL: [[0, -0.1], [0.5, -0.2]] })).not.toBe(drawn);
    const I = engine() as unknown as { lipInfo(p: object): { hw: number; dU: number[][] } }; expect(I.lipInfo(P).hw).toBeGreaterThan(5);
  });
  it("skin fill: flat / linear / radial / free gradient points (relative to the face, follow its shape)", () => {
    const s = (q: object) => E.render({ ...E.defaults(), ...q }, { id: "k" }).svg, flat = s({});
    for (const g of ["linear", "radial", "free"]) { const v = s({ skG: g }); expect(bad(v)).toBe(false); expect(v).not.toBe(flat); }
    expect(s({ skG: "free" })).toMatch(/<ellipse [^>]*fill="url\(#\w*skp0\)"/);
    const one = s({ skG: "free", skPts: [{ x: 0.5, y: 0.5, r: 0.4, col: "#ff0000", op: 0.8 }] });
    expect(one).toContain('stop-color="#ff0000"'); const oval = s({ skG: "free", skPts: [{ x: 0.5, y: 0.5, r: 0.4, w: 2, h: 0.5, a: 30, col: "#ff0000", op: 0.8 }] }); expect(oval).not.toBe(one); expect(oval).toMatch(/<ellipse [^>]*transform="rotate\(30 /); expect(s({ skG: "free", faceW: 1.3, skPts: [{ x: 0.5, y: 0.5, r: 0.4, col: "#ff0000", op: 0.8 }] })).not.toBe(one);
  });
  it("own shades: every kind, clipped by the part picked, moved / bent like a part, both sides", () => {
    const X = E as unknown as { SHADE_KINDS: string[]; SHADE_CLIPS: string[]; newShade(k: string, pts?: number[][]): Record<string, unknown> };
    const sh = (k: string, q: object = {}) => ({ ...X.newShade(k), id: "a", ...q }), s = (q: object) => E.render({ ...E.defaults(), ...q }, { id: "h", layers: true }).svg;
    for (const k of X.SHADE_KINDS) { const v = s({ shades: [sh(k)] }); expect(bad(v), k).toBe(false); expect(v, k).toContain('data-part="shd_a"'); }
    const face = layer(s({ shades: [sh("cheekbone")] }), "Face")!; expect(face).toContain('clip-path="url(#fh_shc_a)"'); expect(face.match(/data-part="shd_a"/g)?.length).toBe(2);      // both sides
    expect(layer(s({ shades: [sh("nose side", { clip: "Nose" })] }), "Nose")).toContain("shd_a");
    expect(layer(s({ shades: [sh("under lip", { clip: "Lips" })] }), "Mouth")).toContain("shd_a");
    expect(layer(s({ shades: [sh("jaw", { clip: "Neck" })] }), "Neck")).toContain("shd_a");
    const L = latticeZero(7); L.d[20] = [0.2, 0.3];
    const a = s({ shades: [sh("temple")] }), b = s({ shades: [sh("temple")], ffd: { shd_a: L } }), c = s({ shades: [sh("temple")], shd_a_mx: 5, shd_a_my: 0, shd_a_ms: 1, shd_a_mr: 0 });
    expect(b).not.toBe(a); expect(c).toContain('data-part="shd_a" transform=');
    expect(s({ shades: [sh("drawn", { pts: [[-0.5, 0.5], [-0.2, 0.5], [-0.3, 0.7]] })] })).toContain("shd_a");
    expect(s({ shades: [sh("temple", { hide: true })] })).not.toContain("shd_a");
  });
  it("hair locks: 3 layers (back / strands / front), every preset, own locks and per-lock changes", () => {
    const X = E as unknown as { HL_PRESETS: Record<string, unknown>; hlApplyPreset(P: object, n: string): Record<string, any>; derive(P: object): object; geom(P: object): object; hlPresetRel(P: object, G: object, k: string): { g: number[][] }[] };
    const s = (q: object) => E.render({ ...E.defaults(), ...q }, { id: "h", layers: true }).svg;
    expect(layer(s({}), "Hair strands")).toBeNull();                                         // the old style system is unchanged
    for (const k of Object.keys(X.HL_PRESETS)) {
      const P = X.hlApplyPreset({ ...E.defaults(), hairSys: "locks" }, k), v = s(P);
      expect(bad(v), k).toBe(false);
      for (const n of ["Hair back", "Hair front"]) expect(layer(v, n), k + " " + n).toBeTruthy();
    }
    const P = X.hlApplyPreset({ ...E.defaults(), hairSys: "locks" }, "long"), base = s(P);
    expect(layer(base, "Hair strands")).toBeTruthy();
    const D = X.derive(P), G = X.geom(D), fr = X.hlPresetRel(D, G, "front");
    expect(fr.length).toBeGreaterThan(2);
    const moved = fr.map((l, i) => (i === 0 ? { g: l.g.map(([x, y]) => [x + 0.2, y + 0.1]) } : l));
    const v2 = s({ ...P, hlFront: moved });
    expect(layer(v2, "Hair front")).not.toBe(layer(base, "Hair front")); expect(layer(v2, "Hair back")).toBe(layer(base, "Hair back"));
    expect(layer(s({ ...P, hlFront: fr.map((l, i) => (i === 0 ? { ...l, len: 2, w: 2, tip: "split" } : l)) }), "Hair front")).not.toBe(layer(base, "Hair front"));
    expect(layer(s({ ...P, hlStrands: [] }), "Hair strands")).toBeNull();                    // a cleared layer draws nothing
  });
});

describe("Face Creator fix round 3", () => {
  const E = engine() as unknown as Record<string, any>;
  const ys = (d: string) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number).filter((_, i) => i % 2 === 1);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  it("lower lash hairs grow down out of the eye (or up when asked); upper ones grow up", () => {
    const P = { ...E.defaults(), lowLash: 0.6, lowLashN: 10 }, D = E.derive(P), G = E.geom(D), SH = E.eyeOutline(D, G);
    const all = [...SH.up, ...SH.lo], ec = [mean(all.map((p: number[]) => p[0])), mean(all.map((p: number[]) => p[1]))];
    const H = { n: 10, a0: 0.2, a1: 0.9, len: 8, lenIn: 0.6, follow: 0.4, curl: 0, random: 0, wave: 0, frizz: 0, clump: 0, width: 1, seed: 9, ec };
    const loY = mean(SH.lo.map((p: number[]) => p[1])), upY = mean(SH.up.map((p: number[]) => p[1]));
    expect(mean(ys(E.lashHairs(SH.lo, H, -1)))).toBeGreaterThan(loY);                         // below the lower lid
    expect(mean(ys(E.lashHairs(SH.lo, { ...H, dir: "in" }, -1)))).toBeLessThan(loY);            // "up (in)" on request
    expect(mean(ys(E.lashHairs(SH.up, H, 1)))).toBeLessThan(upY);                              // upper hairs above the upper lid
    const s = (q: object) => E.render({ ...E.defaults(), lowLash: 0.5, lowLashN: 8, ...q }, { id: "l" }).svg;
    expect(s({ llWing: 0.6 })).not.toBe(s({})); expect(s({ llClump: 0.8 })).not.toBe(s({})); expect(s({ llLenIn: 0.1 })).not.toBe(s({}));
  });
  it("lid smoothness reshapes only when asked, and keeps the eye about the same size", () => {
    const P = { ...E.defaults(), eyeOpen: 1.3 }, G = E.geom(E.derive(P)), a = E.eyeOutline(E.derive(P), G), b = E.eyeOutline(E.derive({ ...P, lidSmT: 0.8, lidSmB: 0.8 }), G);
    expect(b.path).not.toBe(a.path); expect(E.eyeOutline(E.derive({ ...P, lidSmT: 0, lidSmB: 0 }), G).path).toBe(a.path);
    const h = (S: { up: number[][]; lo: number[][] }) => Math.max(...S.lo.map((p) => p[1])) - Math.min(...S.up.map((p) => p[1]));
    expect(Math.abs(h(b) - h(a)) / h(a)).toBeLessThan(0.25);
    expect(bad(E.render({ ...P, lidSmT: 1, lidSmB: 1 }, { id: "s" }).svg)).toBe(false);
  });
  it("stubble multiplies (no light box over shades), its area / edge can be set, and the blend reaches the character", () => {
    const P = { ...E.defaults(), ...HUMAN_STARTS.find((s) => s.n === "Realistic man")!.p }, svg = E.render(P, { id: "b" }).svg;
    expect(svg).toContain("mix-blend-mode:multiply");
    expect(E.render({ ...P, stubbleCov: 0.2 }, { id: "b" }).svg).not.toBe(svg); expect(E.render({ ...P, stubbleSoft: 1 }, { id: "b" }).svg).not.toBe(svg);
    const { scene } = addFaceCreatorChar(emptyScene(), 0, 0, P);
    expect(Object.values(scene.nodes).some((q) => q.kind === "shape" && (q as { blend?: string }).blend === "multiply")).toBe(true);
  });
});
