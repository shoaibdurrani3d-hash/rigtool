// owner 2026-12-31 (video, a run toward the camera): boots drawn from the side beside the leg, a head that jumps left and right, bare skin beside the
// jacket from behind. The foot is made from the character's own shoe and turned like the foot in the motion
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDexChar, joinOld, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { parseD } from "../../src/core/paths";
import { applyRigs, footPics, footShows, poseBones, rigOf, setRig, toeSeen, type Rig } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import type { Id, Scene } from "../../src/core/types";

const dex = (shoe: string, top = "Jacket"): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(CHARS[3]);s.mode='body';s.B=newBody('m');s.B.shoe='${shoe}';s.B.top='${top}';setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
const kid = (s: Scene, id: Id, n: string) => (s.nodes[id] as { children: Id[] }).children.find((k) => s.nodes[k].name === n)!;
const pts = (s: Scene, id: Id, want?: RegExp): [number, number][] => { const o: [number, number][] = [], w = (k: Id) => { const n = s.nodes[k]; if (!n?.visible) return; if (n.kind === "group") n.children.forEach(w); else if (n.geom.type === "path" && (!want || want.test(n.name))) for (const q of parseD(n.geom.d)) for (const v of q.nodes) o.push(affApply(worldAff(s, n, false), v.x, v.y)); }; w(id); return o; };
const wide = (P: [number, number][]) => Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0])), high = (P: [number, number][]) => Math.max(...P.map((p) => p[1])) - Math.min(...P.map((p) => p[1]));
let B: { s: Scene; id: Id }; const at = (p: Partial<Rig>) => applyRigs(setRig(B.s, B.id, (r) => ({ ...r, ...p })));
describe("a foot in 3D", () => {
  beforeAll(() => { skinMode.mesh = false; const r = addDexChar(emptyScene(), dex("Boots"), 0, 0); B = { s: r.scene, id: r.id }; });
  it("standing: the character's own drawing; in a motion from the front: toe on, narrow, on the ankle; from the side its own drawing again", () => {
    const rest = at({ view: 0 }), run = at({ view: 0, mc: 1 }), sideA = at({ view: 90 }), sideB = at({ view: 90, mc: 1 }), shoe = kid(rest, B.id, "shoe_R"); expect(wide(pts(run, shoe))).toBeLessThan(wide(pts(rest, shoe)) * 0.75); expect(pts(sideB, shoe)).toEqual(pts(sideA, shoe));
    for (const v of [0, 20, 170, 340, 190]) for (const p of [{}, { fw: { thR: -30, shR: 70, thL: 20 } }] as Partial<Rig>[]) { const s = at({ view: v, mc: 1, ...p }), r = rigOf(s.nodes[B.id])!; for (const q of ["shoe_R", "shoe_L"]) { const n = r.parts.find((z) => z.node === kid(s, B.id, q))!; void n; const P = pts(s, kid(s, B.id, q)), L = pts(s, kid(s, B.id, q.replace("shoe", "leg"))), low = Math.max(...L.map((z) => z[1])), near = P.reduce((m, a) => L.reduce((k, b) => Math.min(k, Math.hypot(a[0] - b[0], a[1] - b[1])), m), Infinity); void low; expect(near).toBeLessThan(6); } }
  });
  it("toes down is long from the front, and by hand every view is there", () => {
    const flat = at({ view: 0, mc: 1, fq: { ftR: 0 } }), down = at({ view: 0, mc: 1, fq: { ftR: 80 } }), shoe = kid(flat, B.id, "shoe_R"); expect(high(pts(down, shoe, /^/))).toBeGreaterThan(high(pts(flat, shoe)) + 8);
    const R = at({ view: 0, fd: { ftR: 4 } }), L = at({ view: 0, fd: { ftR: 5 } }), M = (s: Scene) => poseBones(rigOf(s.nodes[B.id])!, 0).get("ftR")![4], mid = (s: Scene) => { const P = pts(s, shoe).map((p) => p[0]); return (Math.max(...P) + Math.min(...P)) / 2 - M(s); }; expect(mid(R)).toBeGreaterThan(5); expect(mid(L)).toBeLessThan(-5);
    const r = rigOf(B.s.nodes[B.id])!; expect(footShows(r, 0, "ftR", false)).toBeNull(); expect(footShows({ ...r, fd: { ftR: 1 } }, 0, "ftR", true)).toBeNull(); expect(footPics(B.s, B.id, shoe)!.size).toBe(6); const t = toeSeen({ ...r, fd: { ftR: 6 } }, 0, poseBones(r, 0), "ftR", false)!, a = poseBones(r, 0).get("ftR")!; expect(t[1] - a[5]).toBeGreaterThan(5); expect(Math.abs(t[0] - a[4])).toBeLessThan(2);
  });
  it("in a motion the head goes through the front without a jump", () => {
    const X = (v: number) => { const s = at({ view: 2, mc: 1, vo: { head: v } }), P = pts(s, kid(s, B.id, "head"), /^Face$/), ear = pts(s, kid(s, B.id, "head"), /ear/i); void ear; return (Math.min(...P.map((p) => p[0])) + Math.max(...P.map((p) => p[0]))) / 2; }; let was = X(-14); for (let v = -12; v <= 12; v += 2) { const x = X(v); expect(Math.abs(x - was)).toBeLessThan(4); was = x; }
  });
  it("an open jacket has a back; an older file gets it too", () => {
    const L = (s: Scene) => (s.nodes[kid(s, B.id, "left jacket front")] as { children: Id[] }).children.map((c) => s.nodes[c]).filter((n) => /^Jacket back/.test(n.name)); expect(L(at({ view: 180 })).every((n) => n.visible)).toBe(true); expect(L(at({ view: 0 })).some((n) => n.visible)).toBe(false); expect(joinOld(B.s)).toBe(B.s);
    const lf = kid(B.s, B.id, "left jacket front"), g = B.s.nodes[lf] as { children: Id[] }, old = { ...B.s, nodes: { ...B.s.nodes, [lf]: { ...B.s.nodes[lf], children: g.children.filter((c) => !/^Jacket back/.test(B.s.nodes[c].name)) } } } as Scene; expect(L(joinOld(old)).length).toBe(2);
  });
});
