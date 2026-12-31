import { describe, expect, it } from "vitest";
import { addShot, applyMove, camAt, camKeys, clearCam, editShot, fewKeys, follow, FOLLOW, frameCam, goShot, MOVES, setCam, targetAt } from "../../src/core/camera";
import { addStickPerson } from "../../src/core/stickPerson";
import { setKey, valueAt } from "../../src/core/anim";
import { emptyScene, newDoc } from "../../src/core/doc";
import { affApply, camAff } from "../../src/core/geom";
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
    for (const m of MOVES) { const n = Math.round(m.sec * 24), s = applyMove(s0, m.id, 12, n, 1), a = camAt(s, 12), T = ["x", "y", "zoom", "dolly"].reduce((t, p) => t + camKeys(s, p as "x").length, 0); expect(a.x, m.id).toBeCloseTo(50, 1); expect(a.zoom, m.id).toBeCloseTo(1.5, 2); expect(camAt(s, 5).x, m.id).toBeCloseTo(50, 1); expect(camAt(s, 12 + n).zoom, m.id).toBeGreaterThan(0.5); if (!["hand", "shake"].includes(m.id)) expect(T, m.id).toBeLessThan(26); }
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
