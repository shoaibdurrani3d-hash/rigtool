// Camera mode (Stage 7): the camera maths (roll, dolly, saved shot on air), moves as normal keys, saved moves, shots + switch track, follow, depth
// blur runs, old files unchanged
import { describe, expect, it } from "vitest";
import { applyPose, CAMK, newAnim, putKey, setKey } from "../../src/core/anim";
import { addMove, applyMove, CAM_MOVES, camShake, captureMove, cutTo, deleteShot, dofRuns, editCam, followObject, moveToShot, saveShot, shotSpans, type CamMoveOpts } from "../../src/core/camera";
import { addNodes, emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { affApply, camAff, camOf, IDA } from "../../src/core/geom";
import { fromJSON, toJSON } from "../../src/core/serialize";
import type { Camera, Scene } from "../../src/core/types";

const W = 1920, H = 1080, at = (c: Camera, d: number, x: number, y: number) => affApply(camAff(c, W, H, d), x, y);
const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), fps: 24, frames: 100 } });
const O: CamMoveOpts = { strength: 1, len: 24, ease: "smooth", dir: "right" };
const cam = (s: Scene, f: number) => camOf(applyPose(s, f));

describe("camera maths", () => {
  it("without the new values = exactly the old camera", () => {
    expect(camAff({ x: 0, y: 0, zoom: 1 }, W, H, 0.4)).toBe(IDA);
    const s = 1 + 0.5 * 0.4; expect(camAff({ x: 100, y: -20, zoom: 1.5 }, W, H, 0.4)).toEqual([s, 0, 0, s, 960 - s * (960 + 40), 540 - s * (540 - 8)]);
    expect(camAff({ x: 0, y: 0, zoom: 1, roll: 0, dolly: 0, blur: 9, shake: 3 }, W, H, 1)).toBe(IDA);
  });
  it("roll: the point the camera looks at stays in the middle, clockwise roll turns the picture the other way, depth 0 stays", () => {
    const c = { x: 200, y: 50, zoom: 2, roll: 90 }, m = at(c, 1, 1160, 590); expect(m[0]).toBeCloseTo(960); expect(m[1]).toBeCloseTo(540);
    const q = at(c, 1, 1260, 590); expect(q[0]).toBeCloseTo(960); expect(q[1]).toBeCloseTo(340);      // right of the subject -> up
    expect(at(c, 0, 10, 20)).toEqual([10, 20]);
  });
  it("dolly zoom: the main plane keeps its size, the background grows, the front shrinks", () => {
    const k = (d: number) => camAff({ x: 0, y: 0, zoom: 1, dolly: 0.8 }, W, H, d)[0];
    expect(k(1)).toBeCloseTo(1); expect(k(0.3)).toBeGreaterThan(1.3); expect(k(1.3)).toBeLessThan(1); expect(k(0)).toBe(1);
  });
  it("shake: nothing when off, the same at the same time, inside its amount, less in the scene when zoomed in", () => {
    expect(camShake({ x: 0, y: 0, zoom: 1 }, 2)).toBeNull();
    const a = camShake({ x: 0, y: 0, zoom: 1, shake: 20, shakeRoll: 1 }, 1.7)!; expect(a).toEqual(camShake({ x: 0, y: 0, zoom: 1, shake: 20, shakeRoll: 1 }, 1.7));
    for (let t = 0; t < 5; t += 0.1) { const q = camShake({ x: 0, y: 0, zoom: 1, shake: 20 }, t)!; expect(Math.abs(q.dx)).toBeLessThanOrEqual(20); }
    expect(camShake({ x: 0, y: 0, zoom: 2, shake: 20 }, 1.7)!.dx).toBeCloseTo(a.dx / 2);
  });
});

describe("moves write normal keys", () => {
  it("zoom in / out", () => {
    const s = addMove(base(), "zoomin", 10, O); expect(s.anim!.tracks[CAMK].zoom.map((k) => [k.f, k.v])).toEqual([[10, 1], [34, 1.5]]);
    expect(cam(s, 22).zoom).toBeCloseTo(1.25); expect(cam(s, 90).zoom).toBe(1.5);
    expect(addMove(base(), "zoomout", 0, O).anim!.tracks[CAMK].zoom.map((k) => k.v)).toEqual([1.5, 1]);      // no room: starts close, ends here
    expect(addMove(s, "zoomout", 40, O).anim!.tracks[CAMK].zoom.map((k) => k.v)).toEqual([1, 1.5, 1.5, 1]);
  });
  it("slide in ends on the picture, slide out leaves it, by direction and strength; whip overshoots", () => {
    const i = addMove(base(), "slidein", 0, O); expect(cam(i, 0).x).toBe(-960); expect(cam(i, 24).x).toBe(0);
    const o = addMove(base(), "slideout", 0, { ...O, dir: "up", strength: 0.5 }); expect(cam(o, 24).y).toBe(-270); expect(o.anim!.tracks[CAMK].x).toBeUndefined();
    const w = addMove(base(), "whip", 0, { ...O, len: 8, ease: "over" }); expect(Math.max(...[4, 5, 6, 7].map((f) => cam(w, f).x))).toBeGreaterThan(1536);
  });
  it("handheld fades in and out and gives back what was there; dolly; every move works and makes the timeline long enough", () => {
    const h = addMove(base(), "hand", 0, { ...O, len: 60 }); expect(cam(h, 0).shake ?? 0).toBe(0); expect(cam(h, 30).shake).toBe(16); expect(cam(h, 60).shake ?? 0).toBe(0);
    expect(cam(addMove(base(), "dolly", 0, O), 24).dolly).toBeCloseTo(0.8);
    for (const m of CAM_MOVES) { const s = addMove(base(), m.id, 90, { ...O, len: 30 }); expect(s.anim!.frames).toBe(120); expect(Object.keys(s.anim!.tracks[CAMK]).length).toBeGreaterThan(0); }
  });
  it("a move replaces only the keys inside it, a later move goes on from there", () => {
    let s = addMove(base(), "zoomin", 0, { ...O, len: 40 }); s = setKey(s, CAMK, "zoom", 20, 3); s = addMove(s, "zoomin", 0, { ...O, len: 40 });
    expect(s.anim!.tracks[CAMK].zoom.map((k) => k.f)).toEqual([0, 40]); expect(cam(addMove(s, "zoomin", 40, O), 64).zoom).toBeCloseTo(2.25);
  });
});

describe("your own moves", () => {
  it("captured as a change, applied elsewhere with strength and length", () => {
    let s = addMove(base(), "zoomin", 10, O); s = addMove(s, "slideout", 10, O); const m = captureMove(s, 10, 34)!;
    expect(Object.keys(m.keys).sort()).toEqual(["x", "zoom"]); expect(captureMove(s, 60, 80)).toBeNull();
    const b = { ...base(), camera: { x: 100, y: 0, zoom: 2 } }, r = applyMove(b, m, 5, 0.5, 48);
    expect(cam(r, 5).zoom).toBe(2); expect(cam(r, 53).zoom).toBeCloseTo(2.5); expect(cam(r, 53).x).toBeCloseTo(100 + 480);
  });
});

describe("shots and the switch track", () => {
  const two = () => { let s: Scene = { ...base(), camera: { x: 300, y: 0, zoom: 2 } }; const a = saveShot(s, "Close"); s = { ...a.scene, camera: { x: 0, y: 0, zoom: 1 } }; return { s, id: a.id }; };
  it("cuts at the frame and back, the main camera's values are not touched", () => {
    const { s: s0, id } = two(); let s = cutTo(s0, id, 40); s = cutTo(s, "", 60);
    expect(cam(s, 39).zoom).toBe(1); expect(cam(s, 40).zoom).toBe(2); expect(cam(s, 59).x).toBe(300); expect(cam(s, 60).zoom).toBe(1); expect(applyPose(s, 45).camera.zoom).toBe(1);
    expect(shotSpans(s)).toEqual([{ f0: 0, f1: 40, id: "" }, { f0: 40, f1: 60, id }, { f0: 60, f1: 100, id: "" }]);
    const d = deleteShot(s, id); expect(d.shots).toEqual([]); expect(cam(d, 45).zoom).toBe(1);
  });
  it("editing while a shot is on air changes the shot; move to a shot = keys", () => {
    const { s: s0, id } = two(), s = editCam(applyPose(cutTo(s0, id, 40), 50), { zoom: 3 }); expect(s.shots![0].cam.zoom).toBe(3); expect(s.camera.zoom).toBe(1);
    const m = moveToShot(s0, id, 10, 20, "smooth"); expect(cam(m, 10).x).toBe(0); expect(cam(m, 30).x).toBe(300); expect(cam(m, 30).zoom).toBe(2);
  });
});

describe("follow an object", () => {
  const mover = () => { const n = makeShape({ type: "ellipse", rx: 50, ry: 50 }, 400, 540, "#fff", "Car"); let s = addNodes(base(), [n]); s = putKey(s, n.id, "t.x", { f: 0, v: 400 }); s = putKey(s, n.id, "t.x", { f: 60, v: 1600 }); return { s, id: n.id }; };
  it("no damping = glued; damping lags and then arrives without going past; look ahead shows more in front", () => {
    const { s, id } = mover(), o = { id, f0: 0, f1: 90, lead: 0, ax: "x" as const, center: false };
    const g = followObject(s, { ...o, damp: 0 }); expect(cam(g, 30).x).toBeCloseTo(600, 0); expect(cam(g, 90).x).toBeCloseTo(1200, 0); expect(g.anim!.tracks[CAMK].y).toBeUndefined(); expect(g.anim!.tracks[CAMK].x.length).toBeLessThan(20);
    const d = followObject(s, { ...o, damp: 50 }); expect(cam(d, 5).x).toBeLessThan(cam(g, 5).x); expect(cam(d, 90).x).toBeCloseTo(1200, -1); for (let f = 0; f <= 90; f++) expect(cam(d, f).x).toBeLessThan(1202);
    const l = followObject(s, { ...o, damp: 0, lead: 20 }); expect(cam(l, 50).x).toBeGreaterThan(cam(g, 50).x + 150);
    expect(g.camFollow).toMatchObject({ id, damp: 0 });
  });
  it("Centre puts the object in the middle", () => { const { s, id } = mover(), g = followObject(s, { id, f0: 0, f1: 60, damp: 0, lead: 0, ax: "xy", center: true }), c = cam(g, 30); expect(at(c, 1, 1000, 540)[0]).toBeCloseTo(960, 0); });
});

describe("depth blur runs", () => {
  it("neighbours with the same blur join, what needs its backdrop is drawn straight, never more than 14 pictures", () => {
    expect(dofRuns([0, 0, 10, 10, 10, 0], [0, 0, 0, 0, 0, 0], 0.5)).toEqual([{ a: 0, b: 2, r: 0 }, { a: 2, b: 5, r: 10 }, { a: 5, b: 6, r: 0 }]);
    expect(dofRuns([8, 8, 8], [0, 1, 0], 0.5).map((q) => q.r)).toEqual([8, 0, 8]);
    const many = Array.from({ length: 300 }, (_, i) => 4 + (i * 7) % 30), r = dofRuns(many, many.map((_, i) => (i % 9 ? 0 : 1)), 0.5); expect(r.filter((q) => q.r > 0).length).toBeLessThanOrEqual(14); expect(r[0].a).toBe(0); expect(r[r.length - 1].b).toBe(300); r.forEach((q, i) => i && expect(q.a).toBe(r[i - 1].b));
  });
});

describe("files", () => {
  it("an old camera loads as it was; the new values, shots and follow are kept", () => {
    const d = newDoc(); expect(fromJSON(toJSON(d)).doc.scene.camera).toEqual({ x: 0, y: 0, zoom: 1 });
    let s = saveShot({ ...base(), camera: { x: 1, y: 2, zoom: 3, roll: 4, blur: 5 } }).scene; s = cutTo(s, s.shots![0].id, 20); s = { ...s, camFollow: { id: "a", f0: 0, f1: 9, damp: 5, lead: 0, ax: "x", center: true } };
    const r = fromJSON(toJSON({ ...d, scene: s })).doc.scene; expect(r.camera).toMatchObject({ x: 1, y: 2, zoom: 3, roll: 4, blur: 5 }); expect(r.shots).toEqual(s.shots); expect(r.camFollow).toEqual(s.camFollow); expect(r.anim!.tracks[CAMK].shot).toEqual(s.anim!.tracks[CAMK].shot);
  });
});
