import { describe, expect, it } from "vitest";
import { newFaceKit } from "../src/facekit/new";
import { importKit } from "../src/facekit/import";
import { kitFrame, drawKit, layerShape, canonical, poseAt } from "../src/facekit/kit";
import { editPoints, importParts, mirrorPart, pathOffsetAt, savePose, setPathKey, setPose, transferPose, updatePose } from "../src/facekit/ops";
import { flatB, pointAt, bbox } from "../src/facekit/bez";
import { KIT_PART_TEMPLATES } from "../src/facekit/kitTemplate";
import { useStore } from "../src/ui/store";
import { newProject } from "../src/engine/project";
import type { FaceKitLayer } from "../src/engine/types";

const fps = 24;
const kit = (): FaceKitLayer => ({ ...newFaceKit(), id: "k1", name: "Face", x: 0, y: 0 } as FaceKitLayer);
const eyeOf = (K: FaceKitLayer) => K.parts.find((p) => p.kind === "eye" && p.side === "L") || K.parts.find((p) => p.kind === "eye")!;
const draw = (K: FaceKitLayer, pid: string, role: string, t = 0) => kitFrame(K, t, fps).parts.find((q) => q.part.id === pid)!.draws.find((d) => d.layer.role === role)!;

describe("lid shadow and open paths", () => {
  it("an open filled path (the user's lid shadow) is filled", () => {
    const K = kit(), e = eyeOf(K);
    setPose(K, [e.id], "bored", 0, { ease: "smooth", frames: 0 });
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_o, k) => (k === "globalAlpha" ? 1 : (...a: unknown[]) => { if (k === "fill") calls.push("fill"); void a; }), set: () => true }) as unknown as CanvasRenderingContext2D;
    const F = kitFrame(K, 0, fps);
    const sh = F.parts.find((q) => q.part.id === e.id)!.draws.find((d) => d.layer.role === "lidShadow")!;
    expect(sh.shape.closed).toBe(false);
    drawKit(ctx, { parts: [{ ...F.parts.find((q) => q.part.id === e.id)!, draws: [sh] }] });
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("point editing", () => {
  it("dragging one lid point moves only that point (and its handles)", () => {
    const K = kit(), e = eyeOf(K), lid = e.layers.find((l) => l.role === "lid")!;
    setPose(K, [e.id], "bored", 0, { ease: "smooth", frames: 0 });
    const d0 = draw(K, e.id, "lid"), n = flatB(d0.base).length;
    const pt = editPoints(d0.base).find((q) => q.kind === "a" && q.at > 0)!;
    const off = pathOffsetAt(lid, 0, n, d0.pose);
    for (const i of pt.moves) off[i] += 8;
    setPathKey(lid, 0, off, d0.pose);
    const a = flatB(d0.shape), b = flatB(draw(K, e.id, "lid").shape);
    const changed = a.map((v, i) => Math.abs(v - b[i]) > 1e-6 ? i - (i % 2) : -1).filter((i) => i >= 0);
    expect(new Set(changed)).toEqual(new Set(pt.moves));
  });
  it("points slider adds one point at a time without changing the shape", () => {
    const K = kit(), e = eyeOf(K), ball = e.layers.find((l) => l.role === "ball")!;
    const n0 = canonical(ball, e)[e.rest].segs.length;
    ball.extra = 1;
    const C = canonical(ball, e)[e.rest];
    expect(C.segs.length).toBe(n0 + 1);
    ball.extra = 0;
    const A = canonical({ ...ball, poses: { ...ball.poses } }, e)[e.rest];
    // same outline: sample both
    const sample = (b: typeof C, k = 8) => { const out: number[][] = []; let p0 = b.start; for (const s of b.segs) { for (let i = 0; i < k; i++) out.push(pointAt(p0, s, i / k)); p0 = s[2]; } return out; };
    const near = (p: number[], list: number[][]) => Math.min(...list.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
    const sa = sample(A, 200), sc = sample(C);
    for (const p of sc) expect(near(p, sa)).toBeLessThan(1.5);
  });
  it("path edits belong to their pose: an expression still shows cleanly", () => {
    const K = kit(), e = eyeOf(K), ball = e.layers.find((l) => l.role === "ball")!;
    const d0 = draw(K, e.id, "ball"), n = flatB(d0.base).length;
    const off = new Array(n).fill(0); off[0] = 12;
    setPathKey(ball, 0, off, d0.pose);                            // edited on the rest pose
    setPose(K, [e.id], "angry", 1, { ease: "linear", frames: 0 });
    const angry = flatB(canonical(ball, e).angry), shown = flatB(layerShape(K, e, ball, 1, fps)!);
    shown.forEach((v, i) => expect(v).toBeCloseTo(angry[i], 4));
    expect(flatB(layerShape(K, e, ball, 0, fps)!)[0]).toBeCloseTo(flatB(canonical(ball, e)[e.rest])[0] + 12, 4);
  });
  it("handles know their anchor and the opposite handle", () => {
    const K = kit(), e = eyeOf(K);
    const pts = editPoints(draw(K, e.id, "ball").base);
    const h = pts.filter((q) => q.kind === "h");
    expect(h.length).toBeGreaterThan(2);
    expect(h.every((q) => q.anchorAt !== undefined)).toBe(true);
    expect(h.some((q) => q.opp !== undefined)).toBe(true);
  });
});

describe("poses: save, update, mirror, expression sliders", () => {
  it("save as new pose: the edited shape becomes a pose and keeps blending", () => {
    const K = kit(), e = eyeOf(K), ball = e.layers.find((l) => l.role === "ball")!;
    const d0 = draw(K, e.id, "ball"), n = flatB(d0.base).length;
    const off = new Array(n).fill(0); off[1] = -6;
    setPathKey(ball, 0, off, d0.pose);
    const want = flatB(layerShape(K, e, ball, 0, fps)!);
    expect(savePose(K, e.id, "squint", 0, fps)).toBe(true);
    expect(e.poses).toContain("squint");
    expect(poseAt(K, e, 0, fps).b).toBe("squint");
    flatB(layerShape(K, e, ball, 0, fps)!).forEach((v, i) => expect(v).toBeCloseTo(want[i], 3));
    setPose(K, [e.id], "angry", 1, { ease: "linear", frames: 0 });
    expect(flatB(layerShape(K, e, ball, 1, fps)!)).toEqual(flatB(canonical(ball, e).angry));
  });
  it("update pose bakes the edit into the pose", () => {
    const K = kit(), e = eyeOf(K), ball = e.layers.find((l) => l.role === "ball")!;
    const d0 = draw(K, e.id, "ball"), n = flatB(d0.base).length;
    const off = new Array(n).fill(0); off[2] = 5;
    setPathKey(ball, 0, off, d0.pose);
    updatePose(K, e.id, e.rest, 0, fps);
    expect(ball.pathKeys?.length || 0).toBe(0);
    expect(flatB(canonical(ball, e)[e.rest])[2]).toBeCloseTo(flatB(d0.base)[2] + 5, 3);
  });
  it("mirror copies shapes, path keys and values flipped to the other side", () => {
    const K = kit(), L = K.parts.find((p) => p.kind === "eye" && p.side === "L")!, R = K.parts.find((p) => p.kind === "eye" && p.side === "R")!;
    const ball = L.layers.find((l) => l.role === "ball")!, n = flatB(draw(K, L.id, "ball").base).length;
    const off = new Array(n).fill(0); off[0] = 7; off[1] = 3;
    setPathKey(ball, 0, off, L.rest);
    K.tracks["fk." + L.id + ".lid.rot"] = [{ t: 0, v: 12 }];
    K.tracks["fk." + L.id + ".close"] = [{ t: 0, v: 0.4 }];
    mirrorPart(K, L.id);
    const R2 = K.parts.find((p) => p.id === R.id)!, rb = R2.layers.find((l) => l.role === "ball")!;
    expect(rb.pathKeys![0].d[0]).toBe(-7);
    expect(rb.pathKeys![0].d[1]).toBe(3);
    expect(K.tracks["fk." + R.id + ".lid.rot"][0].v).toBe(-12);
    expect(K.tracks["fk." + R.id + ".close"][0].v).toBe(0.4);
    const lb = bbox([ball.poses[L.rest]]), rbb = bbox([rb.poses[R2.rest]]);
    expect(rbb.cx).toBeCloseTo(-lb.cx, 3);
  });
  it("expression sliders add a pose by weight (mixable, can exaggerate)", () => {
    const K = kit(), e = eyeOf(K), ball = e.layers.find((l) => l.role === "ball")!;
    K.tracks["fk.x.angry"] = [{ t: 0, v: 1 }];
    const C = canonical(ball, e);
    flatB(layerShape(K, e, ball, 0, fps)!).forEach((v, i) => expect(v).toBeCloseTo(flatB(C.angry)[i], 4));
    K.tracks["fk.x.angry"] = [{ t: 0, v: 0.5 }];
    const half = flatB(layerShape(K, e, ball, 0, fps)!), r = flatB(C[e.rest]), a = flatB(C.angry);
    half.forEach((v, i) => expect(v).toBeCloseTo((r[i] + a[i]) / 2, 4));
    const mouth = K.parts.find((p) => p.kind === "mouth")!, lip = mouth.layers.find((l) => l.role === "lip")!;
    expect(flatB(layerShape(K, mouth, lip, 0, fps)!)).not.toEqual(flatB(canonical(lip, mouth)[mouth.rest]));
  });
});

describe("blink modes, turn, features", () => {
  it("whole-eye blink squashes the eye; dot eyes (no ball) blink too", () => {
    const K = kit(), e = eyeOf(K);
    e.blink = "eye";
    const h0 = bbox([draw(K, e.id, "ball").shape]).h;
    K.tracks["fk." + e.id + ".close"] = [{ t: 0, v: 1 }];
    expect(bbox([draw(K, e.id, "ball").shape]).h).toBeLessThan(h0 * 0.2);
    const D = kit(), de = eyeOf(D);
    de.layers = de.layers.filter((l) => l.role === "cornea"); de.blink = undefined;
    const c0 = bbox([draw(D, de.id, "cornea").shape]).h;
    D.tracks["fk." + de.id + ".close"] = [{ t: 0, v: 1 }];
    expect(bbox([draw(D, de.id, "cornea").shape]).h).toBeLessThan(c0 * 0.2);
  });
  it("head turn slides the features round the sphere and clips them to the head", () => {
    const K = kit(), e = eyeOf(K);
    K.sphere = { on: true, flat: 0, auto: true };
    const x0 = bbox([draw(K, e.id, "ball").shape]).cx;
    const F = kitFrame(K, 0, fps, { turn: 30 });
    const x1 = bbox([F.parts.find((q) => q.part.id === e.id)!.draws.find((d) => d.layer.role === "ball")!.shape]).cx;
    expect(x1).toBeGreaterThan(x0 + 20);
    expect(F.clip).toBeTruthy();
    expect(kitFrame(K, 0, fps).clip).toBeUndefined();
  });
  it("feature size and spacing are separate from the face size", () => {
    const K = kit(), e = eyeOf(K);
    const b0 = bbox([draw(K, e.id, "ball").shape]);
    K.tracks["fk.feat.eye.scale"] = [{ t: 0, v: 1.5 }];
    expect(bbox([draw(K, e.id, "ball").shape]).w).toBeCloseTo(b0.w * 1.5, 1);
  });
});

describe("one part file at a time", () => {
  it("importing only eyes changes only the eyes, fitted in place", () => {
    const K = kit(), before = K.parts.find((p) => p.kind === "mouth")!;
    const old = eyeOf(K), ob = bbox(old.layers.map((l) => l.poses[old.rest]).filter(Boolean));
    const imp = importKit(KIT_PART_TEMPLATES.eyes);
    importParts(K, imp.parts, imp.radius, { fit: true, borrow: true, browsFollow: true });
    expect(K.parts.find((p) => p.kind === "mouth")).toBe(before);
    const ne = K.parts.find((p) => p.id === old.id)!, nb = bbox(ne.layers.map((l) => l.poses[ne.rest]).filter(Boolean));
    expect(nb.cx).toBeCloseTo(ob.cx, 0);
    expect(K.parts.filter((p) => p.kind === "head").length).toBe(1);
  });
  it("a simple style (dot eyes, no poses) borrows the old poses", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g id="eye_left" data-name="eye left"><circle data-name="eye cornea" cx="140" cy="180" r="12" fill="#333"/></g><g data-name="eye right"><circle data-name="eye cornea" cx="260" cy="180" r="12" fill="#333"/></g></svg>`;
    const K = kit();
    const imp = importKit(svg);
    const notes = importParts(K, imp.parts, imp.radius, { fit: true, borrow: true, browsFollow: true });
    const e = eyeOf(K);
    for (const p of ["angry", "sad", "bored"]) expect(e.poses).toContain(p);
    expect(notes.join(" ")).toMatch(/borrowed/);
    expect(() => kitFrame(K, 0, fps)).not.toThrow();
  });
  it("transferPose moves a new drawing the way the old one moved", () => {
    const sq = (k: number) => ({ start: [0, 0] as [number, number], closed: true, segs: [[[k, 0], [k, 0], [k, 0]], [[k, k], [k, k], [k, k]], [[0, k], [0, k], [0, k]], [[0, 0], [0, 0], [0, 0]]] as [number, number][][] }) as never;
    const up = (b: never) => { const q = b as { start: number[]; segs: number[][][]; closed: boolean }; return { start: [q.start[0], q.start[1] + 5], closed: true, segs: q.segs.map((s) => s.map((p) => [p[0], p[1] + 5])) } as never; };
    const moved = transferPose(sq(20), sq(10), up(sq(10))) as unknown as { start: number[]; segs: number[][][] };
    expect(moved.start[1]).toBeCloseTo(5, 3);
    expect(moved.segs[1][2][1]).toBeCloseTo(25, 3);
  });
});

describe("keyframe copy / paste on a face", () => {
  it("copies pose and value keys and pastes them at the playhead", () => {
    const p = newProject();
    const K = kit();
    const e = eyeOf(K);
    setPose(K, [e.id], "angry", 0.5, { ease: "smooth", frames: 4 });
    K.tracks["fk." + e.id + ".close"] = [{ t: 0.5, v: 0.7 }]; K.trackAnim = { ["fk." + e.id + ".close"]: true };
    p.layers.push(K);
    const st = useStore.getState();
    st.load(p);
    useStore.setState({ selection: K.id, selKeys: [{ owner: K.id, track: "pose." + e.id, t: 0.5 }, { owner: K.id, track: "fk." + e.id + ".close", t: 0.5 }] });
    useStore.getState().copySel();
    useStore.getState().setTime(2);
    useStore.getState().pasteKeys();
    const L = useStore.getState().project.layers.find((l) => l.id === K.id) as FaceKitLayer;
    expect(L.poseKeys[e.id].map((k) => [k.t, k.v])).toEqual([[0.5, "angry"], [2, "angry"]]);
    expect(L.tracks["fk." + e.id + ".close"].map((k) => k.t)).toEqual([0.5, 2]);
  });
});
