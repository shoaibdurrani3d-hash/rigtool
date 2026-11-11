import { describe, expect, it } from "vitest";
import { faceTurn, wrap180 } from "../src/face/draw";
import { newFace } from "../src/face/face";
import { applyLipSync8, SHAPE_VIS } from "../src/face/lipsync";
import { DEFAULT_TIMING } from "../src/facekit/lipsync";
import { swapState, slotsOf, type ShapeFeature } from "../src/engine/faceSwap";
import { liveCorners, maxCornerR, type VPath } from "../src/vector/geom";
import { superB } from "../src/facekit/kit";
import { poseInClip } from "../src/engine/timeline";
import { frontWeight } from "../src/engine/skeleton3d";
import { attachBones, boneFrame } from "../src/engine/props";
import { newProject } from "../src/engine/project";
import { useStore } from "../src/ui/store";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { chainPaths } from "../src/engine/motionChain";
import type { CharacterLayer, Clip, FaceLayer } from "../src/engine/types";

describe("8.1 face turn all the way round", () => {
  it("wraps and hides features on the back of the head", () => {
    expect(wrap180(270)).toBe(-90); expect(wrap180(-450)).toBe(-90); expect(wrap180(180)).toBe(-180);
    const F = { ...newFace("Man"), id: "f", name: "F", x: 0, y: 0 } as FaceLayer;
    expect(faceTurn(F, 0, 0).op).toBe(1);
    expect(faceTurn(F, 0, 180).op).toBe(0);
    expect(faceTurn(F, 0, 60).op).toBe(1);
    const side = faceTurn(F, 0, 120);
    expect(side.F.tracks.turn[0].v).toBe(90);               // the drawing stops at profile, then fades out
    expect(side.op).toBeLessThan(1);
  });
});
describe("8.1 legacy 8-mouth lip sync", () => {
  it("writes one removable block of mouth keys from text", () => {
    const F = { ...newFace("Man"), id: "f", name: "F", x: 0, y: 0 } as FaceLayer;
    const n = applyLipSync8(F, "Hello, bob.", 1, 30, DEFAULT_TIMING);
    expect(n).toBeGreaterThan(4);
    expect(F.exprs!.length).toBe(1);
    const own = F.feat.mouth.filter((k) => k.src === F.exprs![0].id);
    expect(own.length).toBe(n);
    expect(own.every((k) => Object.values(SHAPE_VIS).includes(k.v))).toBe(true);
    expect(own.some((k) => k.v === SHAPE_VIS.MBP)).toBe(true);    // the b in "bob"
  });
});
describe("8.1 shapes as face parts", () => {
  it("both eyes / brows, and keyed swaps with effects", () => {
    expect(slotsOf("eyes")).toEqual(["eyeL", "eyeR"]); expect(slotsOf("mouth")).toEqual(["mouth"]);
    const f: ShapeFeature = { layer: "x", part: "eyes" };
    expect(swapState(f, 0).shape.a).toBe(1); expect(swapState(f, 0).orig.a).toBe(0);
    const k: ShapeFeature = { layer: "x", part: "eyes", keyed: true, dur: 0.4, swaps: [{ t: 1, on: true, fx: "pop" }, { t: 3, on: false, fx: "fade" }] };
    expect(swapState(k, 0.5).orig.a).toBe(1);                 // before the first key: the original
    expect(swapState(k, 0.5).shape.a).toBe(0);
    const mid = swapState(k, 1.1);                             // popping: the original shrinks first
    expect(mid.orig.k).toBeLessThan(1); expect(mid.shape.a).toBe(0);
    expect(swapState(k, 2).shape.a).toBe(1);
    expect(swapState(k, 3.2).orig.a).toBeCloseTo(0.5, 1);       // fading back
    expect(swapState(k, 4).orig.a).toBe(1);
  });
});
describe("8.1 live corners", () => {
  const sq: VPath = { closed: true, nodes: [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) };
  it("rounds the corners that have a radius, clamped to half a side", () => {
    expect(liveCorners(sq)).toBe(sq);
    const r = { ...sq, nodes: sq.nodes.map((n, i) => ({ ...n, r: i === 1 ? 20 : 0 })) };
    const out = liveCorners(r);
    expect(out.nodes.length).toBe(5);
    expect(out.nodes[1].x).toBeCloseTo(80); expect(out.nodes[2].y).toBeCloseTo(20);
    expect(maxCornerR(sq, 1)).toBeCloseTo(50);
    const big = liveCorners({ ...sq, nodes: sq.nodes.map((n) => ({ ...n, r: 500 })) });
    expect(big.nodes.length).toBe(8);
    expect(Math.min(...big.nodes.map((n) => n.x))).toBeGreaterThanOrEqual(-1e-6);
  });
  it("face plate corners: superellipse in the same box", () => {
    const circle = { start: [0, -50] as [number, number], closed: true, segs: [] as [[number, number], [number, number], [number, number]][] };
    const b = superB({ ...circle, segs: [[[50, -50], [50, 50], [0, 50]], [[-50, 50], [-50, -50], [0, -50]]] }, 0);
    expect(b.closed).toBe(true); expect(b.segs.length).toBe(32);
  });
});
describe("8.1 posing helpers", () => {
  it("a clip can be turned to face front / side", () => {
    const c: Clip = { id: "c", kind: "pose", ref: "relaxed", start: 0, dur: 1, speed: 1, blend: 0, travel: false };
    expect(frontWeight(poseInClip({ ...c, fv: 0 }, 0.5))).toBe(0);
    expect(frontWeight(poseInClip({ ...c, fv: 1 }, 0.5))).toBe(1);
  });
  it("keep facing: a new clip faces the way the one before does", () => {
    const st = useStore.getState();
    st.load(newProject()); st.addCharacter("man");
    st.setKeepFacing(true);
    st.setTime(0); st.addClip("pose", "relaxed");
    const L0 = useStore.getState().project.layers.find((l) => l.kind === "character") as CharacterLayer;
    st.updateClip(L0.clips[0].id, { fv: 0 });
    st.setTime(1); st.addClip("pose", "relaxed");
    const L = useStore.getState().project.layers.find((l) => l.kind === "character") as CharacterLayer;
    expect(L.clips.length).toBe(2); expect(L.clips[1].fv).toBe(0);
    st.setKeepFacing(false);
  });
  it("face parts are attach points (head when there is no face); motion chain samples", () => {
    const p = newProject();
    useStore.getState().load(p); useStore.getState().addCharacter("man");
    const P = useStore.getState().project, c = P.layers.find((l) => l.kind === "character") as CharacterLayer;
    expect(attachBones(c).some((b) => b.key === "face:eyeL")).toBe(true);
    const cam = makeProjector(cameraStateAt(P.camera, 0), P.width, P.height);
    expect(boneFrame(P, c, "face:mouth", 1, 0, cam)).toBeTruthy();
    const ch = chainPaths(c, P, 0.5, cam, null, 4);
    expect(Object.keys(ch).length).toBe(5);
    expect(Object.values(ch)[0].length).toBeGreaterThan(3);
  });
});
