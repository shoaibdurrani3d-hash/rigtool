import { describe, expect, it } from "vitest";
import { newFaceKit } from "../src/facekit/new";
import { kitFrame, blinkAmount } from "../src/facekit/kit";
import { applyExpression, bakeExpr, blinkKeys, editPoints, exprSpan, mirrorMark, pathOffsetAt, saveFacePose, setPathKey, setPose, trimExpr, expressionNames } from "../src/facekit/ops";
import { flatB, bbox } from "../src/facekit/bez";
import type { FaceKitLayer } from "../src/engine/types";

const fps = 30;
const kit = (): FaceKitLayer => ({ ...newFaceKit(), id: "k1", name: "Face", x: 0, y: 0 } as FaceKitLayer);
const eyeOf = (K: FaceKitLayer) => K.parts.find((p) => p.kind === "eye" && p.side === "L")!;
const draw = (K: FaceKitLayer, pid: string, role: string, t = 0) => kitFrame(K, t, fps).parts.find((q) => q.part.id === pid)!.draws.find((d) => d.layer.role === role)!;

describe("points stay put (the user's eye bug)", () => {
  for (const role of ["ball", "lid", "lower"]) it(`scaled eye: dragging the left point of the ${role} moves nothing else`, () => {
    const K = kit(), e = eyeOf(K);
    K.tracks["fk." + e.id + ".scale"] = [{ t: 0, v: 1.6 }];
    setPose(K, [e.id], "bored", 0, { ease: "smooth", frames: 0 });
    const d0 = draw(K, e.id, role), ly = e.layers.find((l) => l.role === role)!;
    const left = editPoints(d0.base).filter((q) => q.kind === "a").reduce((a, b) => (b.p[0] < a.p[0] ? b : a));
    const off = pathOffsetAt(ly, 0, flatB(d0.base).length, d0.pose);
    for (const i of left.moves) off[i] -= 12;
    setPathKey(ly, 0, off, d0.pose);
    const fr = kitFrame(K, 0, fps).parts.find((q) => q.part.id === e.id)!;
    for (const d of fr.draws) {
      const before = flatB(kitFrame({ ...K, parts: K.parts.map((p) => (p.id === e.id ? { ...p, layers: p.layers.map((l) => (l.role === role ? { ...l, pathKeys: [] } : l)) } : p)) }, 0, fps).parts.find((q) => q.part.id === e.id)!.draws.find((x) => x.layer.role === d.layer.role)!.shape);
      const now = flatB(d.shape);
      for (let i = 0; i < now.length; i += 2) {
        const moved = Math.hypot(now[i] - before[i], now[i + 1] - before[i + 1]) > 1e-6;
        if (d.layer.role === role && left.moves.includes(i)) continue;
        expect(moved, `${d.layer.role} point ${i / 2}`).toBe(false);
      }
    }
  });
});

describe("X / Y scale, part opacity, line lips", () => {
  it("scale X stretches one way only", () => {
    const K = kit(), e = eyeOf(K), b0 = bbox([draw(K, e.id, "ball").shape]);
    K.tracks["fk." + e.id + ".sx"] = [{ t: 0, v: 2 }];
    const b1 = bbox([draw(K, e.id, "ball").shape]);
    expect(b1.w).toBeCloseTo(b0.w * 2, 1);
    expect(b1.h).toBeCloseTo(b0.h, 1);
  });
  it("part opacity fades every layer; 0 hides the part", () => {
    const K = kit(), e = eyeOf(K);
    K.tracks["fk." + e.id + ".op"] = [{ t: 0, v: 0.5 }];
    expect(draw(K, e.id, "ball").op).toBeCloseTo(0.5);
    K.tracks["fk." + e.id + ".op"] = [{ t: 0, v: 0 }];
    expect(kitFrame(K, 0, fps).parts.some((q) => q.part.id === e.id)).toBe(false);
  });
  it("simple line lips: a single open stroke when closed, the mouth shape when open", () => {
    const K = kit(), m = K.parts.find((p) => p.kind === "mouth")!;
    expect(m.lips?.style).toBe("line");                                   // the default
    const ds = kitFrame(K, 0, fps).parts.find((q) => q.part.id === m.id)!.draws;
    const line = ds.find((d) => d.line)!;
    expect(line.shape.closed).toBe(false);
    expect(line.style.fill).toBeNull();
    expect(line.op).toBeGreaterThan(0.95);
    expect(ds.filter((d) => !d.line).every((d) => d.op < 0.05)).toBe(true);
    setPose(K, [m.id], "AEI", 0, { ease: "smooth", frames: 0 });
    const open = kitFrame(K, 0, fps).parts.find((q) => q.part.id === m.id)!.draws;
    expect(open.find((d) => d.line)).toBeUndefined();
    expect(open.find((d) => d.layer.role === "lip")!.op).toBeGreaterThan(0.95);
  });
  it("eye lines take the brow controls; smooth / rough / weight profile change the stroke", () => {
    const K = kit(), e = eyeOf(K);
    K.tracks["fk." + e.id + ".lineTop"] = [{ t: 0, v: 1 }];
    const a = flatB(draw(K, e.id, "lineTop").shape);
    K.tracks["fk." + e.id + ".lineTop.curve"] = [{ t: 0, v: 0.8 }];
    expect(flatB(draw(K, e.id, "lineTop").shape)).not.toEqual(a);
    const ball = e.layers.find((l) => l.role === "ball")!, b0 = flatB(draw(K, e.id, "ball").shape);
    ball.smooth = 1;
    expect(flatB(draw(K, e.id, "ball").shape)).not.toEqual(b0);
    ball.smooth = 0; ball.rough = 2;
    expect(draw(K, e.id, "ball").shape.segs.length).toBeGreaterThan(3);
  });
  it("mirror the left corner mark to the right", () => {
    const K = kit(), m = K.parts.find((p) => p.kind === "mouth")!;
    m.marks!.L = { ...m.marks!.L, curve: 0.7, len: 22, on: true };
    K.tracks["fk." + m.id + ".markL.rot"] = [{ t: 0, v: 15 }];
    mirrorMark(K, m.id, "L");
    expect(m.marks!.R.curve).toBe(0.7);
    expect(m.marks!.R.len).toBe(22);
    expect(K.tracks["fk." + m.id + ".markR.rot"][0].v).toBe(-15);
  });
});

describe("poses: end key, bake, trim, save for the whole face", () => {
  it("a pose with a hold gets an end key that returns to the pose before", () => {
    const K = kit(), e = eyeOf(K);
    setPose(K, [e.id], "angry", 1, { ease: "smooth", frames: 6, hold: 24, back: true }, "x1", fps);
    expect(K.poseKeys[e.id].map((k) => [k.t.toFixed(2), k.v])).toEqual([["1.00", "angry"], ["2.00", e.rest]]);
    setPose(K, [e.id], "sad", 3, { ease: "smooth", frames: 6, hold: 12, back: false }, "x2", fps);
    expect(K.poseKeys[e.id].slice(-1)[0].v).toBe("sad");
  });
  it("the block's end can be dragged; bake makes plain keys", () => {
    const K = kit(), e = eyeOf(K);
    const id = applyExpression(K, "angry", 1, { ease: "smooth", frames: 6, hold: 24, back: true }, fps);
    const [, b0] = exprSpan(K, id, fps);
    trimExpr(K, id, 3, fps);
    const [, b1] = exprSpan(K, id, fps);
    expect(b1).toBeGreaterThan(b0 + 0.5);
    bakeExpr(K, id);
    expect(K.exprs?.some((x) => x.id === id)).toBe(false);
    expect(K.poseKeys[e.id].length).toBe(2);
    expect(K.poseKeys[e.id].every((k) => !k.src)).toBe(true);
  });
  it("save pose for the whole face: every part gets it and Whole face lists it", () => {
    const K = kit(), e = eyeOf(K);
    K.tracks["fk.x.angry"] = [{ t: 0, v: 0.5 }];
    const n = saveFacePose(K, K.parts.filter((p) => p.kind !== "head").map((p) => p.id), "grumpy", 0, fps);
    expect(n).toBeGreaterThanOrEqual(6);
    expect(expressionNames(K)).toContain("grumpy");
    for (const p of K.parts.filter((q) => q.kind !== "head")) expect(p.poses).toContain("grumpy");
    void e;
  });
});

describe("blinks never rewrite the lid animation", () => {
  it("a keyed blink adds on top: lid keys before / after stay the same", () => {
    const K = kit(), e = eyeOf(K);
    K.tracks["fk." + e.id + ".close"] = [{ t: 0, v: 0.3 }, { t: 2, v: 0.6 }];
    K.trackAnim = { ["fk." + e.id + ".close"]: true };
    const before = JSON.stringify(K.tracks);
    blinkKeys(K, 1, fps, 6);
    expect(JSON.stringify(K.tracks)).toBe(before);
    expect(blinkAmount(K, 1 + 3 / fps, fps)).toBeGreaterThan(0.9);
    const lid = (t: number) => bbox([draw(K, e.id, "lid", t).shape]).y1;
    expect(lid(1 + 3 / fps)).toBeGreaterThan(lid(0.9) + 3);
  });
});

// ---- 7.7: the 35-expression set and the eyes' detail lines
import { EXPRESSION_NAMES, addExpressionSet } from "../src/facekit/expressions";
import { importKit } from "../src/facekit/import";
import { KIT_TEMPLATE } from "../src/facekit/kitTemplate";
import { fastClone } from "../src/engine/clone";
describe("expression set", () => {
  it("a new face has all 35 on eyes, brows and mouth; drawn poses are kept", () => {
    const K = kit(), e = eyeOf(K), drawn = importKit(KIT_TEMPLATE).parts.find((p) => p.id === e.id)!;
    for (const kind of ["eye", "brow", "mouth"]) for (const p of K.parts.filter((q) => q.kind === kind)) for (const n of EXPRESSION_NAMES) expect(p.poses, p.name + " " + n).toContain(n);
    const ball = e.layers.find((l) => l.role === "ball")!;
    expect(ball.poses.angry).toEqual(drawn.layers.find((l) => l.role === "ball")!.poses.angry);
    expect(expressionNames(K).length).toBeGreaterThanOrEqual(36);
  });
  it("each expression slider changes the face; the set can be added to an older face", () => {
    const rest = JSON.stringify(kitFrame(kit(), 0, fps).parts.map((p) => p.draws.map((d) => flatB(d.shape))));
    for (const n of EXPRESSION_NAMES.filter((x) => x !== "calm")) { const K = kit(); K.tracks["fk.x." + n] = [{ t: 0, v: 1 }]; expect(JSON.stringify(kitFrame(K, 0, fps).parts.map((p) => p.draws.map((d) => flatB(d.shape)))), n).not.toBe(rest); }
    const old = { ...kit(), parts: importKit(KIT_TEMPLATE).parts } as FaceKitLayer;
    expect(addExpressionSet(old)).toBeGreaterThan(100);
    expect(addExpressionSet(old)).toBe(0);
  });
  it("detail lines hide at rest, show in the poses that use them or with their own value", () => {
    const K = kit(), e = eyeOf(K);
    const roles = (L: FaceKitLayer) => kitFrame(L, 0, fps).parts.find((q) => q.part.id === e.id)!.draws.map((d) => d.layer.role);
    expect(roles(K)).not.toContain("lineBottom");
    K.tracks["fk.x.tired"] = [{ t: 0, v: 1 }];
    expect(roles(K)).toContain("lineBottom");
    const M = kit(); M.tracks["fk." + e.id + ".lineTop"] = [{ t: 0, v: 1 }];
    expect(roles(M)).toContain("lineTop");
  });
  it("copies share the pose shapes (cheap edits with many expressions)", () => {
    const K = kit(), c = fastClone(K);
    expect(c.parts[1].layers[0].poses).toBe(K.parts[1].layers[0].poses);
    expect(c.parts[1].layers[0]).not.toBe(K.parts[1].layers[0]);
  });
});

import { clipPoseAt } from "../src/engine/timeline";
import { newProject, newCharacter, makeClip } from "../src/engine/project";
describe("overlay clips (animation blending)", () => {
  it("an overlay adds its motion on top of the base clip on the same frames", () => {
    const p = newProject(), c = newCharacter(p, "man");
    c.clips.push({ ...makeClip("anim", "walk", 0), dur: 3 });
    const base = JSON.stringify(clipPoseAt(c, 1.03));
    c.clips.push({ ...makeClip("anim", "wave", 0.5), dur: 2, over: true, blend: 0.2 });
    expect(JSON.stringify(clipPoseAt(c, 1.03))).not.toBe(base);          // changed while the overlay plays
    expect(JSON.stringify(clipPoseAt(c, 2.9))).toBe(JSON.stringify(clipPoseAt({ ...c, clips: [c.clips[0]] }, 2.9)));   // the base alone after it
    c.clips[1].weight = 0;
    expect(JSON.stringify(clipPoseAt(c, 1.03))).toBe(base);
  });
});
