import { describe, expect, it } from "vitest";
import { importFaceSvg } from "../src/facerig/import";
import { STARTER_SETS, TEMPLATE_SVG } from "../src/facerig/sets";
import { newFaceRig } from "../src/facerig/new";
import { applyExpression, applyVisemes, removeExpr, EXPRESSIONS, cv, exprSpan } from "../src/facerig/controls";
import { rigFrame, proj3 } from "../src/facerig/draw";
import { bbox } from "../src/vector/geom";
import { newProject, newCharacter, makeClip } from "../src/engine/project";
import { hostYaw } from "../src/engine/render";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { FaceRigLayer } from "../src/engine/types";

const rig = (set = "classic") => ({ ...newFaceRig({ set }), id: "r", name: "R", x: 0, y: 0 }) as FaceRigLayer;
const setV = (L: FaceRigLayer, k: string, v: number) => { L.tracks[k] = [{ t: 0, v }]; };
const pieceBox = (L: FaceRigLayer, role: string, sub: string, side = "") => {
  const P = rigFrame(L, 0).parts.find((q) => q.P.role === role && q.P.side === side)!;
  const d = P.draw.find((q) => q.sub.name === sub)!;
  return bbox(d.items.flatMap((i) => i.paths));
};

describe("face SVG naming scheme", () => {
  it("reads parts, sub-parts and hidden shape keys; mirrors one-sided parts", () => {
    const r = importFaceSvg(TEMPLATE_SVG);
    const names = r.parts.map((p) => p.role + p.side);
    expect(names).toEqual(expect.arrayContaining(["head", "eyeL", "eyeR", "browL", "browR", "mouth"]));
    expect(r.parts.find((p) => p.role === "eye" && p.side === "R")!.mirrored).toBe(true);
    const mouth = r.parts.find((p) => p.role === "mouth")!;
    expect(mouth.sub.map((q) => q.name)).toEqual(expect.arrayContaining(["inner", "teeth_top", "tongue"]));
    expect(Object.keys(mouth.sub.find((q) => q.name === "inner")!.keys)).toEqual(expect.arrayContaining(["smile", "open", "frown", "wide", "narrow"]));
    const eyeR = r.parts.find((p) => p.role === "eye" && p.side === "R")!;
    expect(eyeR.anchor[0]).toBeGreaterThan(25); expect(eyeR.anchor[0]).toBeLessThan(36);
  });
  it("scales to a 100-unit head and splits a both-eyes drawing", () => {
    const svg = `<svg viewBox="0 0 400 400"><circle id="head" cx="200" cy="200" r="150" fill="#fc0"/><g id="eyes"><circle cx="150" cy="180" r="10"/><circle cx="250" cy="180" r="10"/></g><path id="mouth" d="M170 260 Q200 280 230 260" fill="none" stroke="#000"/></svg>`;
    const r = importFaceSvg(svg);
    const head = r.parts.find((p) => p.role === "head")!, eL = r.parts.find((p) => p.role === "eye" && p.side === "L")!;
    expect(bbox(head.sub[0].items.flatMap((i) => i.paths)).x1).toBeCloseTo(100, 0);
    expect(eL.anchor[0]).toBeCloseTo(-33.3, 0);
    expect(r.parts.filter((p) => p.role === "eye").length).toBe(2);
  });
  it("tells you when nothing is named", () => {
    expect(() => importFaceSvg(`<svg><circle r="5"/></svg>`)).toThrow(/naming|named/);
  });
  it("all starter sets load", () => { for (const s of STARTER_SETS) expect(importFaceSvg(s.svg).parts.length).toBeGreaterThanOrEqual(6); });
});

describe("controls drive the face", () => {
  it("mouth opens, smiles and goes wide", () => {
    const L = rig(), b0 = pieceBox(L, "mouth", "inner");
    setV(L, "mouth.open", 1); const b1 = pieceBox(L, "mouth", "inner");
    expect(b1.y1 - b1.y0).toBeGreaterThan((b0.y1 - b0.y0) + 25);
    setV(L, "mouth.open", 0); setV(L, "mouth.wide", 1); const b2 = pieceBox(L, "mouth", "inner");
    expect(b2.x1 - b2.x0).toBeGreaterThan((b0.x1 - b0.x0) * 1.2);
  });
  it("a line-only mouth gets an opening and opens", () => {
    const L = rig("minimal");
    expect(L.parts.find((q) => q.role === "mouth")!.sub.map((q) => q.name)).toContain("inner");
    const h0 = pieceBox(L, "mouth", "inner"); setV(L, "mouth.open", 0.8); const h1 = pieceBox(L, "mouth", "inner");
    expect(h1.y1 - h1.y0).toBeGreaterThan(h0.y1 - h0.y0 + 8);
  });
  it("brows raise and pupils look", () => {
    const L = rig(), b0 = pieceBox(L, "brow", "main", "L"), p0 = pieceBox(L, "eye", "pupil", "L");
    setV(L, "browL.raise", 1); setV(L, "look.x", 1);
    expect(pieceBox(L, "brow", "main", "L").y0).toBeLessThan(b0.y0 - 4);
    expect(pieceBox(L, "eye", "pupil", "L").x0).toBeGreaterThan(p0.x0 + 4);
  });
  it("blink collapses the eye shape to its lid line; eye styles replace it", () => {
    const L = rig(), h0 = pieceBox(L, "eye", "white", "L"); setV(L, "eyeL.blink", 1);
    const h1 = pieceBox(L, "eye", "white", "L");
    expect(h1.y1 - h1.y0).toBeLessThan((h0.y1 - h0.y0) * 0.3);
    setV(L, "eye.swap", 3);
    expect(rigFrame(L, 0).parts.find((q) => q.P.role === "eye")!.draw.map((d) => d.sub.name)).toEqual(["swap"]);
  });
});

describe("expressions are control snapshots in removable blocks", () => {
  it("applies, spans and removes", () => {
    const L = rig();
    const happy = EXPRESSIONS.find((e) => e.n === "Happy")!;
    const id = applyExpression(L, "Happy", happy.v, 1, 24, { ease: "smooth", frames: 6 });
    expect(cv(L, "mouth.smile", 0.5)).toBe(0);
    expect(cv(L, "mouth.smile", 2)).toBeCloseTo(0.8);
    const [a, b] = exprSpan(L, id); expect(a).toBeCloseTo(1); expect(b).toBeGreaterThan(1.2);
    removeExpr(L, id);
    expect(cv(L, "mouth.smile", 2)).toBe(0);
  });
  it("lip sync writes mouth controls as one block", () => {
    const L = rig();
    const n = applyVisemes(L, [{ start: 0, end: 0.2, value: "X" }, { start: 0.2, end: 0.5, value: "D" }, { start: 0.5, end: 0.8, value: "F" }], 1, 24);
    expect(n).toBe(3);
    expect(cv(L, "mouth.open", 1.2)).toBeCloseTo(0.9);
    expect(cv(L, "mouth.wide", 1.5)).toBeLessThan(-0.8);
    expect(L.exprs!.length).toBe(1);
  });
});

describe("sphere head", () => {
  it("is optional and blends flat <-> full", () => {
    expect(proj3({ on: false, flat: 1, yaw: 0.5, pitch: 0 }, 30, 10, 0)).toEqual({ x: 30, y: 10, z: 100 });
    const full = proj3({ on: true, flat: 1, yaw: 0.6, pitch: 0 }, -60, 0, 0), flat = proj3({ on: true, flat: 0, yaw: 0.6, pitch: 0 }, -60, 0, 0);
    expect(full.x).not.toBeCloseTo(flat.x, 0);
  });
  it("a nose pokes past the outline in profile; features fade on the far side", () => {
    const n = proj3({ on: true, flat: 1, yaw: (85 * Math.PI) / 180, pitch: 0 }, 0, 15, 24);
    expect(Math.hypot(n.x, n.y)).toBeGreaterThan(100);
    const L = rig(); setV(L, "head.turn", -80);
    const eyeR = rigFrame(L, 0).parts.find((q) => q.P.role === "eye" && q.P.side === "L")!;
    expect(eyeR.op).toBeLessThan(0.5);
  });
  it("auto-turn follows which way the character faces (only with the 14O 'Turn with facing' switch on; off = 0)", () => {
    const p = newProject(), c = newCharacter(p, "man"); c.turn3d = true; c.clips.push(makeClip("pose", "relaxed", 0)); p.layers.push(c);
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const front = hostYaw(c, p, 0.5, cam);
    const w = newCharacter(p, "man"); w.clips.push(makeClip("anim", "walk", 0)); p.layers.push(w);
    expect(hostYaw(w, p, 0.5, cam)).toBe(0);      // switch off: the face stays on the head
    w.turn3d = true;
    const side = hostYaw(w, p, 0.5, cam);
    expect(Math.abs(front)).toBeLessThan(20);
    expect(Math.abs(side)).toBeGreaterThan(60);
  });
});

import { controlValues } from "../src/facerig/controls";
import { align, samplePath, toPath } from "../src/facerig/morph";
describe("professional morphing", () => {
  it("angry cuts a straight bevel into the eye, low at the inner corner", () => {
    const L = rig(); setV(L, "eyeL.lid", 1);
    const E = rigFrame(L, 0).parts.find((q) => q.P.role === "eye" && q.P.side === "L")!;
    const pts = E.draw.find((d) => d.sub.name === "white")!.items[0].paths[0].nodes;
    const b = bbox([{ closed: true, nodes: pts }]), topAt = (x: number) => Math.min(...pts.filter((n) => Math.abs(n.x - x) < 3).map((n) => n.y));
    expect(topAt(b.x1 - 4)).toBeGreaterThan(topAt(b.x0 + 4) + 6);        // inner (right) corner lower
  });
  it("pose sliders mix whole expressions; typed values stay in range", () => {
    const L = rig(); setV(L, "pose.angry", 1); setV(L, "mouth.smile", -5);
    const v = controlValues(L, 0);
    expect(v["browL.inner"]).toBeCloseTo(-1); expect(v["eyeL.lid"]).toBeGreaterThan(0.8);
    expect(v["mouth.smile"]).toBeGreaterThanOrEqual(-1);
  });
  it("outlines are matched point for point (rotated / reversed)", () => {
    const sq = (o: number) => toPath([[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => ({ x: x + o, y })) .map((q) => [q.x, q.y] as [number, number]), true);
    const a = samplePath(sq(0), 40), b = samplePath(sq(0), 40).slice().reverse();
    const m = align(a, b.map((q, i) => b[(i + 7) % 40]), true);
    expect(Math.hypot(m[0][0] - a[0][0], m[0][1] - a[0][1])).toBeLessThan(1e-6);
  });
});
