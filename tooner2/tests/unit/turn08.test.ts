// Phase 0.8 (owner 2026-12-20 "make exactly the same head turn as Cartoon Animator or better"): the SMOOTHNESS GRID of the face model's
// head turn, every 1.5 deg, on five kinds of face:
//   max / mia   - drawn in every view (3D model): the views turn on the ball between the angles (Auto turn)
//   quick       - ONE front drawing of named layers (example 39): Auto turn on a ball, Full 360
//   facestep    - a Face step face on the stick person, turned by the 360 head's pad
//   cup         - a Face step face on an object (a cup), turned by its Turn
// Each step: what is SEEN of every element of the head (each layer: hair, face, eyes... with its GPU bend, drawing order and opacity) per
// cell of a 32 x 32 grid in a fixed box - a drawing swapping INSIDE the outline counts, not just the outline. A turn is smooth
// when no step pops: no 1.5 deg step changes more than 2.5 % of the head's box while being over 3.2 x the median of its 9 neighbours (a
// hard switch of two drawings is ~10 % in one step) and never blank (the head always shows at least 40 % of its front area). TURN08_OUT=<file.json> writes the per-step numbers.
// Plus the options: Auto turn off / on, Smooth Mode width, element depth / turn, Fill all points, sprite cross-fade, save / open.
import { describe, expect, it } from "vitest";
import { emptyScene, newDoc } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { addQuickFaceChar } from "../../src/modes/quickFace";
import { addFace, addFaceTo, faceOfChar, setFace } from "../../src/core/face";
import { affApply, worldAff } from "../../src/core/geom";
import { warpPoint } from "../../src/core/warp";
import { geomToPaths, parseD, type SubPath } from "../../src/core/paths";
import { ensure360, setHeadTurn, setSpr } from "../../src/core/head360Edit";
import { autoElements, faceElements, faceSource, fillFromAuto, setAuto, setEl, setSmooth } from "../../src/core/faceModel";
import { pkey } from "../../src/core/head360";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { importCharacter } from "../../src/modes/character";
import { autoAttachByNames } from "../../src/core/charImport";
import type { Geom, Id, Scene, ShapeNode } from "../../src/core/types";

const env = ((globalThis as { process?: { env?: Record<string, string> } }).process?.env ?? {}) as Record<string, string>;
const SPIKE = 3.2, STEP = 1.5, POP = 0.025;      // a pop: a 1.5 deg step that changes more than 2.5 % of the head's box AND over 3.2 x its neighbours (a hard swap of two drawings is ~10 %)
const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 24 } } as Scene);
const pathsOf = (g: Geom): SubPath[] => (g.type === "path" ? parseD(g.d) : geomToPaths(g));
const visible = (sc: Scene, id: Id) => { for (let n = sc.nodes[id]; n; n = n.parent ? sc.nodes[n.parent] : (undefined as never)) if (n.visible === false || n.opacity < 0.02) return false; return true; };
const shapes = (sc: Scene, id: Id): ShapeNode[] => { const n = sc.nodes[id]; if (!n) return []; return n.kind === "shape" ? [n] : n.kind === "group" ? n.children.flatMap((c) => shapes(sc, c)) : []; };
// the outline points (with the GPU bend) in world space
function pts(sc: Scene, n: ShapeNode): [number, number][][] {
  const W = worldAff(sc, n, false);
  return pathsOf(n.geom).map((sp) => { const N = sp.nodes, out: [number, number][] = [], segs = sp.closed ? N.length : N.length - 1;
    for (let i = 0; i < segs; i++) { const a = N[i], b = N[(i + 1) % N.length]; for (let t = 0; t < 6; t++) { const u = t / 6, v = 1 - u;
      const x = v * v * v * a.x + 3 * v * v * u * (a.x + a.ox) + 3 * v * u * u * (b.x + b.ix) + u * u * u * b.x, y = v * v * v * a.y + 3 * v * v * u * (a.y + a.oy) + 3 * v * u * u * (b.y + b.iy) + u * u * u * b.y;
      const q = n.warp ? warpPoint(n.warp, x, y) : [x, y]; out.push(affApply(W, q[0], q[1]) as [number, number]); } }
    return out; });
}
const G = 32;
// per cell of a 32 x 32 grid in a fixed box: how much of each COLOUR (hair, skin, eye white...) is SEEN there, with the drawing order and
// opacity (front to back, alpha over) - a drawing swapping inside the outline counts (the hair parting jumping, an eye
// popping), a layer hidden under another does not, a fade counts as the fade it is
const opOf = (sc: Scene, id: Id) => { let o = 1; for (let n = sc.nodes[id]; n; n = n.parent ? sc.nodes[n.parent] : (undefined as never)) { if (n.visible === false) return 0; o *= n.opacity; } return o; };
function mask(sc: Scene, ids: Id[], box: { x0: number; y0: number; x1: number; y1: number }): Map<string, Float32Array> {
  const w = box.x1 - box.x0, h = box.y1 - box.y0, keyOf = (n: ShapeNode) => { let q = n as { id: Id; parent: Id | null }, prev = q; while (q.parent && !ids.includes(q.id)) { prev = q; q = sc.nodes[q.parent] as never; } return ids.includes(q.id) ? (prev === q ? q.id : prev.id) : n.id; };
  const top = sc.nodes[sc.nodes[ids[0]]?.parent ?? ""] as { children?: Id[] } | undefined, ordered = top?.children ? top.children.filter((c) => ids.includes(c)) : ids;      // back to front, as drawn
  const layers: { k: string; o: number; m: Uint8Array }[] = [];
  for (const n of ordered.flatMap((id) => shapes(sc, id))) { const o = opOf(sc, n.id); if (o < 0.01 || !n.fill) continue; const P = pts(sc, n).filter((L) => L.length > 2), m = new Uint8Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = box.x0 + ((i + 0.5) / G) * w, y = box.y0 + ((j + 0.5) / G) * h; let inside = false;
      for (const L of P) for (let k2 = 0, l = L.length - 1; k2 < L.length; l = k2++) { const a = L[k2], c = L[l]; if ((a[1] > y) !== (c[1] > y) && x < ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1] || 1e-9) + a[0]) inside = !inside; }
      if (inside) m[j * G + i] = 1; }
    layers.push({ k: n.fill.type === "solid" ? n.fill.color.toLowerCase() : keyOf(n), o, m }); }      // what the eye sees: the colour on top (a hair layer swapped for another of the same colour is not a change)
  const out = new Map<string, Float32Array>();
  for (let q = 0; q < G * G; q++) { let rest = 1; for (let i = layers.length - 1; i >= 0 && rest > 1e-3; i--) { const L = layers[i]; if (!L.m[q]) continue; const c = rest * L.o; rest -= c; let a = out.get(L.k); if (!a) out.set(L.k, (a = new Float32Array(G * G))); a[q] += c; } }
  return out;
}
const diff = (A: Map<string, Float32Array>, B: Map<string, Float32Array>) => { let d = 0; const Z = new Float32Array(G * G); for (const k of new Set([...A.keys(), ...B.keys()])) { const a = A.get(k) ?? Z, b = B.get(k) ?? Z; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); } return d / 2 / (G * G); };
const area = (A: Map<string, Float32Array>) => { let t = 0; for (const a of A.values()) for (const v of a) t += v; return t; };
function boxOf(sc: Scene, ids: Id[], pad = 0.35) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const n of ids.flatMap((id) => shapes(sc, id))) { if (!visible(sc, n.id)) continue; for (const L of pts(sc, n)) for (const [x, y] of L) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } const w = x1 - x0, h = y1 - y0; return { x0: x0 - w * pad, y0: y0 - h * pad, x1: x1 + w * pad, y1: y1 + h * pad }; }
// run a turn: frame(deg) -> scene; head ids; returns spikes / blanks
function grid(name: string, angles: number[], frame: (deg: number) => Scene, headIds: (sc: Scene) => Id[]) {
  const f0 = frame(0), ids0 = headIds(f0), box = boxOf(f0, ids0), m0 = mask(f0, ids0, box), a0 = area(m0);
  const masks = angles.map((a) => { const sc = frame(a); return mask(sc, headIds(sc), box); });
  const steps = masks.slice(1).map((m, i) => diff(m, masks[i])), spikes: string[] = [], blanks: string[] = [];
  steps.forEach((d, i) => { const nb = steps.slice(Math.max(0, i - 4), i + 5).filter((_, k, arr) => arr.length < 2 || k !== Math.min(4, i)).sort((p, q) => p - q), med = nb[Math.floor(nb.length / 2)] ?? 0;
    if (d > SPIKE * Math.max(med, 0.004) && d > POP && env.TURN08_DEBUG) { const A = masks[i], B = masks[i + 1], per = [...new Set([...A.keys(), ...B.keys()])].map((k) => { const a = A.get(k), b = B.get(k); let x = 0; for (let q = 0; q < G * G; q++) x += Math.abs((a?.[q] ?? 0) - (b?.[q] ?? 0)); return [k, Math.round(x)] as const; }).sort((p, q) => q[1] - p[1]).slice(0, 3); console.log("T08K", name, angles[i], per.map(([k, x]) => (f0.nodes[k]?.name ?? k) + ":" + x).join(" ")); }
    if (d > SPIKE * Math.max(med, 0.004) && d > POP) spikes.push(`${angles[i]}->${angles[i + 1]} (${(d * 100).toFixed(1)} % vs ${(med * 100).toFixed(1)} %)`); });
  masks.forEach((m, i) => { if (area(m) < 0.4 * a0) blanks.push(`${angles[i]}`); });
  if (env.TURN08_DEBUG) console.log("T08", name, JSON.stringify({ spikes, blanks }));
  return { spikes, blanks, steps, max: Math.max(...steps), med: [...steps].sort((p, q) => p - q)[Math.floor(steps.length / 2)] };
}
const range = (a: number, b: number) => { const o: number[] = []; for (let v = a; v <= b + 1e-9; v += STEP) o.push(+v.toFixed(2)); return o; };
const headOf = (sc: Scene, id: Id): Id[] => { const r = rigOf(sc.nodes[id])!, hb = r.bones.find((b) => b.role === "head")!.id; return r.parts.filter((p) => p.bone === hb).map((p) => p.node); };
const turnTo = (s: Scene, id: Id, deg: number) => applyRigs(setHeadTurn(s, id, deg / 90, 0));
const report: Record<string, unknown> = {};

describe("Phase 0.8 smoothness grid (every 1.5 deg)", () => {
  for (const who of ["max", "mia"] as const) it(`${who}: drawn views turn on the ball, no pops, never blank`, async () => {
    const r = addBaseChar(base(), await loadBaseChar(who), 600, 900), s = r.scene;
    const g = grid(who, range(-180, 180), (a) => turnTo(s, r.id, a), (sc) => headOf(sc, r.id)); report[who] = g;
    expect(faceSource(s, r.id)).toBe("views");
    expect(g.blanks, "blank frames").toEqual([]); expect(g.spikes, `pops (median step ${(g.med * 100).toFixed(1)} %)`).toEqual([]);
  }, 120000);
  it("max: the whole body turned (the head follows; the left side is the right one mirrored) - no pops", async () => {
    const r = addBaseChar(base(), await loadBaseChar("max"), 600, 900), s = r.scene;
    const g = grid("maxbody", range(0, 360), (a) => applyRigs(setRig(s, r.id, (q) => ({ ...q, view: a % 360 }))), (sc) => headOf(sc, r.id)); report.maxbody = g;
    expect(g.blanks).toEqual([]); expect(g.spikes, `pops (median ${(g.med * 100).toFixed(1)} %)`).toEqual([]);
  }, 120000);
  it("the grid catches the 0.7 turn (switch, 8 deg) and a hard swap as pops - so green above means something", async () => {
    const r = addBaseChar(base(), await loadBaseChar("max"), 600, 900), s7 = setSmooth(setAuto(r.scene, r.id, false), r.id, 8), s0 = setSmooth(r.scene, r.id, 0);
    const g7 = grid("max07", range(0, 180), (a) => turnTo(s7, r.id, a), (sc) => headOf(sc, r.id)), g0 = grid("max0", range(0, 180), (a) => turnTo(s0, r.id, a), (sc) => headOf(sc, r.id)); report.max07 = g7;
    expect(g7.spikes.length, "0.7 pops").toBeGreaterThan(0); expect(g0.spikes.length, "hard swap pops").toBeGreaterThan(2);
  }, 120000);
  it("quick face (one front drawing): Auto turn on a ball in 360, no pops, never blank", () => {
    const r = addQuickFaceChar(base(), 600, 900), s = r.scene;
    expect(faceSource(s, r.id)).toBe("layers"); expect(autoElements(s, r.id).length).toBeGreaterThan(6);
    const g = grid("quick", range(-180, 180), (a) => turnTo(s, r.id, a), (sc) => headOf(sc, r.id)); report.quick = g;
    expect(g.blanks).toEqual([]); expect(g.spikes, `pops (median ${(g.med * 100).toFixed(1)} %)`).toEqual([]);
    // the features really move: the mouth slides right on a right turn and is hidden from behind
    const mouth = Object.values(s.nodes).find((n) => n.name === "Mouth" && n.parent?.startsWith(r.id))!.id, cx = (sc: Scene) => { const p = pts(sc, sc.nodes[mouth] as ShapeNode).flat(); return p.reduce((t, q) => t + q[0], 0) / p.length; };
    expect(cx(turnTo(s, r.id, 40)) - cx(turnTo(s, r.id, 0))).toBeGreaterThan(8); expect(visible(turnTo(s, r.id, 180), mouth)).toBe(false);
  }, 120000);
  it("Face step face on a character turns with the 360 head's pad, smoothly", () => {
    const st = addStickPerson(base(), 600, 900); let s = addFace(st.scene, st.id, "round").scene; s = ensure360(applyRigs(s), st.id).scene;
    expect(faceSource(s, st.id)).toBe("face");
    const g = grid("facestep", range(-60, 60), (a) => turnTo(s, st.id, a), (sc) => [faceOfChar(sc, st.id)!]); report.facestep = g;
    expect(g.blanks).toEqual([]); expect(g.spikes).toEqual([]); expect(g.max).toBeGreaterThan(0);
  }, 60000);
  it("Face step face on an object (cup) turns with its Turn, smoothly", () => {
    let s = base(); const cup: ShapeNode = { id: "cup", kind: "shape", name: "Cup", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 600, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 170, h: 200, r: 18 }, fill: { type: "solid", color: "#e8eef8" }, stroke: { color: "#2a2a30", width: 3 } };
    s = { ...s, nodes: { ...s.nodes, cup }, root: [...s.root, "cup"] }; const c = addFaceTo(s, "cup", "chibi")!; s = c.scene;
    const g = grid("cup", range(-60, 60), (a) => applyRigs(setFace(s, c.id, { turn: a })), () => [c.id]); report.cup = g;
    expect(g.blanks).toEqual([]); expect(g.spikes).toEqual([]);
  }, 60000);
  it("(report)", () => { if (env.TURN08_OUT) (globalThis as unknown as { __t08: unknown }).__t08 = report; expect(Object.keys(report).length).toBeGreaterThan(3); });
});

describe("Phase 0.8 face model options", () => {
  it("Auto turn off = the 0.7 switch (no ball bend on Max's views); on = bent on the GPU (warp), the drawing itself unchanged", async () => {
    const r = addBaseChar(base(), await loadBaseChar("max"), 600, 900), s = r.scene, bent = (sc: Scene) => headOf(sc, r.id).flatMap((p) => shapes(sc, p)).filter((n) => (n.extra as { bw?: unknown } | undefined)?.bw).length;
    expect(bent(turnTo(s, r.id, 30))).toBeGreaterThan(0);
    const off = setAuto(s, r.id, false); expect(bent(turnTo(off, r.id, 30))).toBe(0);
    expect(bent(turnTo(setAuto(off, r.id, true), r.id, 30))).toBeGreaterThan(0);
  }, 60000);
  it("Smooth Mode: 0 = a hard swap (no blended drawing), 8 = blended near the switch, 20 = blended further from it", async () => {
    const r = addBaseChar(base(), await loadBaseChar("max"), 600, 900), s = r.scene;
    const baked = (sc: Scene) => headOf(sc, r.id).flatMap((p) => shapes(sc, p)).filter((n) => visible(sc, n.id) && (n.extra as { views?: Record<string, Geom> } | undefined)?.views && !Object.values((n.extra as { views: Record<string, Geom> }).views).some((g) => g && JSON.stringify(g) === JSON.stringify(n.geom)) && !(n.extra as { bw?: unknown }).bw).length;
    expect(baked(turnTo(setSmooth(s, r.id, 0), r.id, 21))).toBe(0);
    expect(baked(turnTo(setSmooth(s, r.id, 8), r.id, 22))).toBeGreaterThan(0); expect(baked(turnTo(setSmooth(s, r.id, 8), r.id, 17))).toBe(0);
    expect(baked(turnTo(setSmooth(s, r.id, 20), r.id, 17))).toBeGreaterThan(0);
  }, 60000);
  it("element depth and turn: a deeper nose slides further; Stays keeps it still; Points only = no Auto turn", () => {
    const r = addQuickFaceChar(base(), 600, 900), s = r.scene, nose = Object.values(s.nodes).find((n) => n.name === "Nose" && n.parent?.startsWith(r.id))!.id;
    const cx = (sc: Scene) => { const p = pts(sc, sc.nodes[nose] as ShapeNode).flat(); return p.reduce((t, q) => t + q[0], 0) / p.length; }, x0 = cx(turnTo(s, r.id, 0));
    const d13 = cx(turnTo(s, r.id, 40)) - x0, d20 = cx(turnTo(setEl(s, r.id, nose, { d: 2 }), r.id, 40)) - x0;
    expect(d20).toBeGreaterThan(d13 + 2);
    expect(Math.abs(cx(turnTo(setEl(s, r.id, nose, { t: "fixed" }), r.id, 40)) - x0)).toBeLessThan(0.5);
    expect(Math.abs(cx(turnTo(setEl(s, r.id, nose, { t: "sprite" }), r.id, 40)) - x0)).toBeLessThan(0.5);
    const row = faceElements(setEl(s, r.id, nose, { d: 2 }), r.id).find((q) => q.id === nose)!; expect(row.depth).toBe(2); expect(row.role).toBe("nose");
  });
  it("Fill all points from Auto turn: every point set, the same look at the points, the layers then follow the points", () => {
    const r = addQuickFaceChar(base(), 600, 900), s = r.scene, f = fillFromAuto(s, r.id), h = rigOf(f.nodes[r.id])!.h360!;
    expect(Object.keys(h.pts).length).toBe(44);      // Full 360: 9 x 5 - the front
    expect(autoElements(f, r.id)).toEqual([]);
    const mouth = Object.values(s.nodes).find((n) => n.name === "Mouth" && n.parent?.startsWith(r.id))!.id, cx = (sc: Scene) => { const p = pts(sc, sc.nodes[mouth] as ShapeNode).flat(); return p.reduce((t, q) => t + q[0], 0) / p.length; };
    expect(cx(applyRigs(setHeadTurn(f, r.id, 0.5, 0)))).toBeCloseTo(cx(applyRigs(setHeadTurn(s, r.id, 0.5, 0))), 0);
  });
  it("Smooth Mode on sprite layers: the next element fades in over the old one near the switch (8 deg), a hard swap at 0", () => {
    const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400"><g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g><g id="nose"><g id="nose_front"><circle cx="100" cy="55" r="3"/></g><g id="nose_side"><path d="M100 50 L108 58 L100 60 Z"/></g></g></g><g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
    const im = importCharacter(base(), SVG, "biped"), id = im.id!; let s = ensure360(applyRigs(autoAttachByNames(im.scene, id).scene), id).scene;
    const nose = Object.values(s.nodes).find((n) => n.name === "nose")!, [front, side] = (nose as { children: Id[] }).children; s = setSpr(s, id, pkey(1, 0), nose.id, 1);
    const at = (sc: Scene, x: number) => applyRigs(setHeadTurn(sc, id, x, 0));
    let t = at(s, 0.5); expect(t.nodes[front].visible && t.nodes[side].visible).toBe(true); expect(t.nodes[side].opacity).toBeGreaterThan(0.2); expect(t.nodes[side].opacity).toBeLessThan(0.8); expect(t.nodes[front].opacity).toBe(1);
    t = at(s, 0.7); expect(t.nodes[front].visible).toBe(false); expect(t.nodes[side].opacity).toBe(1);
    t = at(setSmooth(s, id, 0), 0.52); expect(t.nodes[front].visible).toBe(false); expect(t.nodes[side].opacity).toBe(1);
  });
  it("save + open keeps the face model (elements, Auto turn, Smooth Mode) and the same drawing at 30 deg", () => {
    const r = addQuickFaceChar(base(), 600, 900); let s = setSmooth(setEl(r.scene, r.id, Object.values(r.scene.nodes).find((n) => n.name === "Nose")!.id, { d: 1.6 }), r.id, 12);
    s = turnTo(s, r.id, 30); const d = { ...newDoc(), scene: s }, back = fromJSON(toJSON(d)).doc.scene, h0 = rigOf(s.nodes[r.id])!.h360!, h1 = rigOf(back.nodes[r.id])!.h360!;
    expect(h1.el).toEqual(h0.el); expect(h1.auto).toBe(true); expect(h1.smooth).toBe(12);
    const sig = (sc: Scene) => JSON.stringify(headOf(sc, r.id).flatMap((p) => shapes(sc, p)).map((n) => [n.visible, n.geom, worldAff(sc, n, false).map((v) => Math.round(v * 100))]));
    expect(sig(applyRigs(back))).toBe(sig(applyRigs(s)));
  });
});
