// ⤳ Paths, as the Path Animation chapter of Cartoon Animator's manual: pick a path, Progression keys, more than one round, jump between paths,
// detach at a frame, path keys shared by objects, ready paths; the line is not in the film
import { describe, expect, it } from "vitest";
import { applyPose, MODK, newAnim, setKey } from "../../src/core/anim";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { keysOnPath, letGo, newPathNode, noRoutes, paceAt, setPace, pathAtFrame, pickPath, progressKey, READY_PATHS, routeOf, saveOnPath, shapePath, useReady } from "../../src/core/routes";
import type { Id, Scene, ShapeNode } from "../../src/core/types";

const S0 = (): { s: Scene; a: Id; b: Id; p: Id; q: Id } => { let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 120 } }; const a = makeShape({ type: "rect", w: 40, h: 40 }, 50, 900, "#c33", "Ball"), b = makeShape({ type: "rect", w: 40, h: 40 }, 80, 80, "#33c", "Cube"), p = newPathNode(s, "One", "M 200 500 L 1000 500"), q = newPathNode(s, "Two", "M 1200 300 L 1200 900"); s = addNodes(s, [p, q, a, b], null); return { s, a: a.id, b: b.id, p: p.id, q: q.id }; };
const at = (s: Scene, id: Id, f: number): [number, number] => { const n = applyPose(s, f).nodes[id]; return [Math.round(n.t.x), Math.round(n.t.y)]; };
describe("⤳ paths", () => {
  it("pick a path at a frame: before it the object's own keys, from there the path; Progression keys move it; 200 % = twice", () => {
    const { s, a, p } = S0(); let o = setKey(setKey(s, a, "t.x", 0, 50), a, "t.x", 20, 200); o = pickPath(o, a, p, 20); o = progressKey(o, a, 60, 100); expect([0, 10, 20, 40, 60, 90].map((f) => at(o, a, f)[0])).toEqual([50, 125, 200, 600, 1000, 1000]); expect(at(o, a, 40)[1]).toBe(500);
    const two = progressKey(o, a, 60, 200); expect(at(two, a, 30)[0]).toBe(600); expect(at(two, a, 40)[0]).toBe(1000); expect(at(two, a, 50)[0]).toBe(600); expect(at(two, a, 60)[0]).toBe(1000);
  });
  it("jump to another path, then let go and move freely", () => {
    const { s, a, p, q } = S0(); let o = progressKey(pickPath(s, a, p, 0), a, 30, 100); o = progressKey(pickPath(o, a, q, 31), a, 61, 100); expect([at(o, a, 0), at(o, a, 15), at(o, a, 30), at(o, a, 31), at(o, a, 46), at(o, a, 61)]).toEqual([[200, 500], [600, 500], [1000, 500], [1200, 300], [1200, 600], [1200, 900]]);
    const m = routeOf(o, a)!; expect([pathAtFrame(o, m, 10), pathAtFrame(o, m, 40)]).toEqual([p, q]); o = letGo(o, a, 46); expect(at(o, a, 46)).toEqual([1200, 600]); expect(at(o, a, 45)[1]).toBeCloseTo(580, 0); o = setKey(o, a, "t.x", 66, 100); expect(at(o, a, 66)).toEqual([100, 600]); expect(at(o, a, 15)).toEqual([600, 500]); expect(at(o, a, 56)[0]).toBe(650);
  });
  it("keys kept on the path: another object goes the same way, later, with its offsets", () => {
    const { s, a, b, p } = S0(); let o = progressKey(progressKey(pickPath(s, a, p, 0), a, 10, 80), a, 40, 100); const mk = MODK + routeOf(o, a)!.id; o = setKey(setKey(o, mk, "p.oy", 0, 0), mk, "p.oy", 40, -100); o = saveOnPath(o, a)!.scene; expect(keysOnPath(o.nodes[p])!.len).toBe(40);
    const c = pickPath(o, b, p, 20, { keys: true }); for (const f of [0, 5, 10, 25, 40]) expect(at(c, b, f + 20)).toEqual(at(c, a, f)); expect(at(pickPath(o, b, p, 20), b, 50)).toEqual([200, 500]);      // Default = it only snaps to the point
  });
  it("ready paths start where the object is, take it along and are valid lines; the line is not in the film", () => {
    const { s, a } = S0(); expect(READY_PATHS.length).toBeGreaterThan(10);
    for (const q of READY_PATHS) { const r = useReady(s, a, q.id, 0)!; const p0 = at(r.scene, a, 0), mid = at(r.scene, a, Math.round(q.len * 0.4)); expect(Math.hypot(p0[0] - 50, p0[1] - 900), q.id).toBeLessThan(3); expect(Math.hypot(mid[0] - 50, mid[1] - 900), q.id).toBeGreaterThan(60); if (q.closed) { const e = at(r.scene, a, q.len); expect(Math.hypot(e[0] - p0[0], e[1] - p0[1]), q.id).toBeLessThan(3); } const f = noRoutes(r.scene); expect(f.nodes[r.path].visible).toBe(false); expect(f.nodes[a].visible).toBe(true); }
  });
  it("the whole line: Linear, Smooth, closed, turned round", () => {
    const { s, a } = S0(), r = useReady(s, a, "s", 0)!, d = (q: Scene) => (q.nodes[r.path] as ShapeNode & { geom: { d: string } }).geom.d, lin = shapePath(r.scene, r.path, "linear"); expect(d(lin)).not.toBe(d(r.scene)); expect(d(shapePath(lin, r.path, "smooth"))).toBe(d(r.scene)); expect(/z/i.test(d(shapePath(r.scene, r.path, "close")))).toBe(true);
    const b = shapePath(r.scene, r.path, "back"); expect(at(b, a, 0)).toEqual(at(r.scene, a, 200)); expect(at(b, a, 200)).toEqual(at(r.scene, a, 0));
  });
  it("Speed here: only the stretch at the playhead speeds up or slows down", () => {
    const { s, a, p } = S0(), o = progressKey(progressKey(pickPath(s, a, p, 0), a, 40, 50), a, 80, 100), u = setPace(o, a, 10, "up"); expect(at(o, a, 20)[0]).toBe(400); expect(at(u, a, 20)[0]).toBeLessThan(390); expect(at(u, a, 40)[0]).toBe(600); expect(at(u, a, 60)[0]).toBe(800); expect(paceAt(u, a, 10)).toBe("up"); expect(paceAt(u, a, 60)).toBe("even"); expect(at(setPace(o, a, 60, "down"), a, 60)[0]).toBeGreaterThan(810);
  });
});
