import { describe, expect, it } from "vitest";
import { addShot, applyMove, camAt, camKeys, clearCam, editShot, fewKeys, follow, FOLLOW, frameCam, goShot, MOVES, setCam, shotCam, softRuns, targetAt } from "../../src/core/camera";
import { addStickPerson } from "../../src/core/stickPerson";
import { setKey, valueAt } from "../../src/core/anim";
import { emptyScene, newDoc } from "../../src/core/doc";
import { affApply, affInv, camAff, camView, onScreen, worldAff } from "../../src/core/geom";
import type { Scene } from "../../src/core/types";
import { fromJSON, toJSON } from "../../src/core/serialize";

const man = (): { s: Scene; id: string } => { const r = addStickPerson(emptyScene(), 700, 900); return { s: { ...r.scene, anim: { fps: 24, frames: 120, tracks: {} } }, id: r.id }; };
const seen = (s: Scene, f: number, p: [number, number]) => affApply(camAff(camAt(s, f), s.frame.w, s.frame.h, 1), p[0], p[1]);
describe("camera (H3)", () => {
  it("by hand: stands at frame 0, keyed later with the old place kept at frame 0", () => {
    let s = setCam(man().s, { x: 100, zoom: 2 }, 0, true); expect(camKeys(s, "x").length).toBe(0); expect(s.camera.x).toBe(100);
    s = setCam(s, { x: 300 }, 24, true); expect(camKeys(s, "x").map((k) => [k.f, k.v])).toEqual([[0, 100], [24, 300]]); expect(camAt(s, 24).zoom).toBe(2);
    expect(camKeys(clearCam(s, -Infinity, Infinity, 24), "x")).toEqual([]); expect(clearCam(s, -Infinity, Infinity, 24).camera.x).toBe(300);
  });
  it("a cut holds the old view up to the frame before; a glide does not start early", () => {
    const s = goShot(goShot(man().s, { x: 400, y: 0, zoom: 2 }, 30), { x: 0, y: 0, zoom: 1 }, 60, 20);
    expect(camAt(s, 29).x).toBe(0); expect(camAt(s, 30)).toMatchObject({ x: 400, zoom: 2 }); expect(camAt(s, 59).x).toBeCloseTo(400, 3); expect(camAt(s, 70).x).toBeGreaterThan(100); expect(camAt(s, 70).x).toBeLessThan(300); expect(camAt(s, 80)).toMatchObject({ x: 0, zoom: 1 });
    const again = goShot(s, { x: -200, y: 0, zoom: 1 }, 45); expect(camAt(again, 44).x).toBeCloseTo(400, 3); expect(camAt(again, 45).x).toBe(-200);
  });
  it("frames a character: closer sizes are larger, the head stays in the picture", () => {
    const { s, id } = man(); let z = 0; for (const k of ["wide", "full", "medium", "close", "eyes"] as const) { const c = frameCam(s, [id], k)!; expect(c.zoom).toBeGreaterThan(z); z = c.zoom; const q = { ...s, camera: c }, h = seen(q, 0, targetAt(s, id)!.head); expect(h[0]).toBeGreaterThan(0); expect(h[0]).toBeLessThan(1920); expect(h[1]).toBeGreaterThan(-20); expect(h[1]).toBeLessThan(1100); }
  });
  it("every move starts where the camera was, uses few keys, and stays inside the numbers a camera can have", () => {
    const s0 = setCam(man().s, { x: 50, zoom: 1.5 }, 0, false);
    for (const m of MOVES) { const n = Math.round(m.sec * 24), s = applyMove(s0, m.id, 12, n, 1), a = camAt(s, 12), T = ["x", "y", "zoom", "dolly", "roll", "blur", "focus"].reduce((t, p) => t + camKeys(s, p as "x").length, 0); expect(a.x, m.id).toBeCloseTo(50, 1); expect(a.zoom, m.id).toBeCloseTo(1.5, 2); expect(camAt(s, 5).x, m.id).toBeCloseTo(50, 1); expect(camAt(s, 12 + n).zoom, m.id).toBeGreaterThan(0.5); if (!["hand", "shake", "sway", "dazed"].includes(m.id)) expect(T, m.id).toBeLessThan(26); }
  });
  it("tilt: the frame stays inside what the picture showed, unless the corners may show; captions stay where they are", () => {
    const w = 1920, h = 1080; for (const roll of [3, 12, -30, 90, 180]) for (const c of [{ x: 0, y: 0, zoom: 1 }, { x: 200, y: -60, zoom: 2 }]) { const V = camView({ ...c, roll }, w, h)!, I = affInv(V), z = c.zoom, X0 = z === 1 ? 0 : w / 2 - z * (w / 2 + c.x), X1 = X0 + z * w, Y0 = z === 1 ? 0 : h / 2 - z * (h / 2 + c.y), Y1 = Y0 + z * h;
      for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { const [a, b] = affApply(I, x, y); expect(a).toBeGreaterThan(X0 - 0.01); expect(a).toBeLessThan(X1 + 0.01); expect(b).toBeGreaterThan(Y0 - 0.01); expect(b).toBeLessThan(Y1 + 0.01); } }
    expect(camView({ x: 0, y: 0, zoom: 1 }, w, h)).toBeNull(); const V = camView({ x: 0, y: 0, zoom: 1, roll: 90, corners: true }, w, h)!; expect(affApply(V, w / 2, 0)[0]).toBeCloseTo(w / 2 - h / 2, 3);      // leans right by 90: the top goes to the left, at the same size
    const mk = (id: string, depth: number) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x: 300, y: 200, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 10, h: 10 }, fill: null, stroke: null }) as never;
    const s: Scene = { ...emptyScene(), nodes: { sky: mk("sky", 0), man: mk("man", 1), cap: mk("cap", 0) }, root: ["sky", "man", "cap"], camera: { x: 0, y: 0, zoom: 1, roll: 20 } }; expect([onScreen(s, s.nodes.sky), onScreen(s, s.nodes.man), onScreen(s, s.nodes.cap)]).toEqual([false, false, true]);
    const T = camView(s.camera, s.frame.w, s.frame.h)!, at = affApply(T, ...(affApply(worldAff(s, s.nodes.cap), 0, 0) as [number, number])); expect(at[0]).toBeCloseTo(300, 3); expect(at[1]).toBeCloseTo(200, 3);
  });
  it("tilt, blur and the sharp depth: keyed, saved in shots and files, nothing left when at rest", () => {
    let s = setCam(man().s, { roll: 10, blur: 30 }, 0, true); expect(s.camera).toEqual({ x: 0, y: 0, zoom: 1, roll: 10, blur: 30 }); s = setCam(s, { focus: 0.4 }, 24, true); expect(camKeys(s, "focus").map((k) => [k.f, k.v])).toEqual([[0, 1], [24, 0.4]]); expect(camAt(s, 24).roll).toBe(10);
    const a = addShot(s, 24), q = a.scene.shots![0]; expect(shotCam(q)).toEqual({ x: 0, y: 0, zoom: 1, dolly: 0, roll: 10, blur: 30, focus: 0.4 }); const b = goShot(goShot(a.scene, shotCam({ x: 0, y: 0, zoom: 1 }), 40), shotCam(q), 60); expect(camAt(b, 40)).toMatchObject({ roll: 0, blur: 0 }); expect(camAt(b, 60)).toMatchObject({ roll: 10, blur: 30, focus: 0.4 });
    const d = newDoc(); expect(fromJSON(toJSON({ ...d, scene: { ...d.scene, camera: s.camera } })).doc.scene.camera).toEqual(s.camera); expect(setCam(man().s, { x: 5 }, 0, true).camera).toEqual({ x: 5, y: 0, zoom: 1 });
  });
  it("blur by depth: neighbours are blurred together, blends that need what is under them are not, never too many", () => {
    expect(softRuns([10, 10.4, 10, 0, 0, 5], [0, 0, 0, 0, 0, 0]).map((q) => [q.a, q.b, Math.round(q.r)])).toEqual([[0, 3, 10], [3, 5, 0], [5, 6, 5]]); expect(softRuns([10, 10, 10], [0, 1, 5]).map((q) => [q.a, q.b, q.r > 0])).toEqual([[0, 2, true], [2, 3, false]]);
    const many = softRuns(Array.from({ length: 200 }, (_, i) => 2 + (i % 40) * 3), []); expect(many.length).toBeLessThanOrEqual(14); expect(many[0].a).toBe(0); expect(many[many.length - 1].b).toBe(200);
  });
  it("dolly zoom: the main plane keeps its size, the background grows", () => {
    const s = applyMove(man().s, "vertigo", 0, 48, 1), c = camAt(s, 48); expect(camAff(c, 1920, 1080, 1)[0]).toBeCloseTo(1, 6); expect(camAff(c, 1920, 1080, 0.2)[0]).toBeGreaterThan(1.4);
  });
  it("follows: a walker stays where it was in the picture; chase lags behind", () => {
    let { s, id } = man(); s = setKey(setKey(s, id, "t.x", 0, 700), id, "t.x", 100, 2700); const q = follow(s, [id], 0, 100, FOLLOW), at = (sc: typeof s, f: number) => seen(sc, f, [700 + 20 * f, 500])[0];
    for (const f of [0, 30, 60, 100]) expect(Math.abs(at(q, f) - 700)).toBeLessThan(6); expect(camKeys(q, "x").length).toBeLessThan(12); expect(camKeys(q, "y").length).toBe(0);
    const ch = follow(s, [id], 0, 100, { ...FOLLOW, how: "chase" }); expect(at(ch, 50)).toBeGreaterThan(780);
    const mid = follow(s, [id], 0, 100, { ...FOLLOW, keep: false }); expect(Math.abs(at(mid, 50) - 960)).toBeLessThan(30);
  });
  it("few keys follow any curve", () => { const v = Array.from({ length: 90 }, (_, i) => Math.sin(i / 9) * 200), k = fewKeys(v, 10, 2); expect(k.length).toBeLessThan(40); v.forEach((x, i) => expect(Math.abs(Number(valueAt(k, 10 + i)) - x)).toBeLessThan(2.1)); });
  it("shots are saved in the file", () => { const d = newDoc(), a = addShot({ ...d.scene, camera: { x: 5, y: 6, zoom: 2 } }, 0, "Close"), b = fromJSON(toJSON({ ...d, scene: a.scene })).doc.scene; expect(b.shots).toEqual([{ id: a.id, name: "Close", x: 5, y: 6, zoom: 2 }]); expect(editShot(b, a.id, null).shots).toBeUndefined(); });
});
