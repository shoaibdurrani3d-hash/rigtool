// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDexChar, farFront, hipJoin, napeTuck, softSwitch, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { geomBox } from "../../src/core/geom";
import { parseD } from "../../src/core/paths";
import { SLOTS, curveAt, rigOf, type Views } from "../../src/core/rig";
import type { Id, Scene, ShapeNode } from "../../src/core/types";
const dex = (shoe: string, top = "Jacket"): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(CHARS[3]);s.mode='body';s.B=newBody('m');s.B.shoe='${shoe}';s.B.top='${top}';setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
const all = (s: Scene, re: RegExp) => Object.values(s.nodes).filter((n): n is ShapeNode => n.kind === "shape" && re.test(n.name)), V = (n: ShapeNode) => (n.extra as { views: Views }).views;
describe("the clothes of the ready people meet", () => {
  let s: Scene, id: Id; beforeAll(() => { const r = addDexChar(emptyScene(), dex("Boots"), 0, 0); s = r.scene; id = r.id; });
  it("an open jacket: the far front is a thin strip on the edge from the side (it went out all at once at 67 degrees)", () => { const L = all(s, /^left (jacket front|lapel)/i), R = all(s, /^right jacket front$/i)[0], b = geomBox(V(R)[90]!); expect(L.length).toBeGreaterThan(3); for (const n of L) { const g = V(n)[90]!; expect(g, n.name).toBeTruthy(); const q = geomBox(g), ar = (z: unknown) => { const P = parseD((z as { d: string }).d)[0].nodes; let a = 0; P.forEach((u, i) => { const w = P[(i + 1) % P.length]; a += u.x * w.y - w.x * u.y; }); return Math.abs(a); }; expect(ar(g)).toBeLessThan(ar(V(n)[45]) * 0.3); expect(q.x1).toBeGreaterThan(b.x0); expect(parseD((g as { d: string }).d)[0].nodes.length).toBe(parseD((V(n)[45] as { d: string }).d)[0].nodes.length); } expect(farFront(s, id)).toBe(s); });
  it("the trousers' top ends on the legs, at every angle, and its line does not run on across them", () => { const l = all(s, /^trousers top line$/i)[0]; for (const v of SLOTS) { const N = parseD((V(l)[v] as { d: string }).d)[0].nodes; expect(N.length).toBe(parseD((V(l)[0] as { d: string }).d)[0].nodes.length); const lo = Math.max(...N.map((q) => q.y)); expect(Math.min(N[0].y, N[N.length - 1].y)).toBeGreaterThan(lo - 3); } expect(hipJoin(s, id)).toBe(s); });
});
// owner's list 2027-01-01 ("drawing faults"): looked at every 2 to 5 degrees on Brock, Max and Zara
describe("nothing jumps or peeks out while the body turns", () => {
  let s: Scene, id: Id, tee: Scene; beforeAll(() => { const r = addDexChar(emptyScene(), dex("Boots"), 0, 0); s = r.scene; id = r.id; tee = addDexChar(emptyScene(), dex("Boots", "T-shirt"), 0, 0).scene; });
  const x0 = (g: unknown) => geomBox(g as never).x0, x1 = (g: unknown) => geomBox(g as never).x1;
  it("the shirt under a jacket stays under it between 45 and 90 degrees (a light sliver showed at the jacket's back edge from 68 to 82)", () => {
    const shirt = all(s, /^shirt under it$/i)[0], jk = all(s, /^right jacket front$/i)[0]; expect(V(shirt)[180]).toBeFalsy();
    for (let a = 46; a < 90; a += 2) expect(x0(curveAt(V(shirt), a)), "at " + a).toBeGreaterThan(x0(curveAt(V(jk), a)) - 0.25);
    const mid = x0(curveAt(V(shirt), 70)), lin = x0(V(shirt)[45]) + (x0(V(shirt)[90]) - x0(V(shirt)[45])) * (25 / 45); expect(Math.abs(mid - lin)).toBeGreaterThan(0.05);      // on the curve now, not on a straight line
  });
  it("a lapel turns away bit by bit and is gone at the 3/4 back view; it does not pull the drawings before the side view", () => {
    const lap = all(s, /^right lapel$/i)[0], w = (a: number) => { const P = parseD((curveAt(V(lap), a) as { d: string }).d)[0].nodes; let ar = 0; P.forEach((u, i) => { const q = P[(i + 1) % P.length]; ar += u.x * q.y - q.x * u.y; }); return Math.abs(ar) / 2; };
    expect((V(lap)[135] as { flat?: number }).flat).toBe(1); expect((lap.extra as { span: number[] }).span).toEqual([-1, 134]); expect(w(100)).toBeLessThan(w(90)); expect(w(120)).toBeLessThan(w(100) * 0.75); expect(w(133)).toBeLessThan(w(90) * 0.2);
    for (let a = 50; a < 90; a += 5) { expect(x0(curveAt(V(lap), a))).toBeGreaterThan(Math.min(x0(V(lap)[45]), x0(V(lap)[90])) - 0.3); expect(x1(curveAt(V(lap), a))).toBeLessThan(Math.max(x1(V(lap)[45]), x1(V(lap)[90])) + 0.3); }
  });
  it("the back of the jacket is the side of the body at 90 degrees; the collar at the back comes round the back edge, over the neck", () => {
    const back = all(s, /^jacket back$/i)[0], jk = all(s, /^right jacket front$/i)[0], col = all(s, /^collar at the back$/i)[0], r = rigOf(s.nodes[id])!;
    expect(V(back)[90]).toBeTruthy(); expect(x0(V(back)[90])).toBeGreaterThan(x0(V(jk)[90]) - 0.5); expect(x1(V(back)[90])).toBeLessThan(x1(V(jk)[90]) + 0.5);
    if (col) { const g = V(col)[90]!; expect(x1(g) - x0(g)).toBeLessThan((x1(V(col)[135]) - x0(V(col)[135])) * 0.35); expect(x1(g)).toBeLessThan(0); const o = r.order![90]!, neck = r.parts.find((p) => p.bone === "neck")!.node; expect(o.indexOf(col.parent!)).toBeGreaterThan(o.indexOf(neck)); }
    expect(softSwitch(s, id)).toBe(s);
  });
  it("from the side the top corner of a T-shirt ends on the neck, not as a spike behind it", () => {
    const top = all(tee, /^(tee|t-shirt)$/i)[0], neck = Object.values(tee.nodes).find((n): n is ShapeNode => n.kind === "shape" && /^neck$/i.test(n.name) && !!n.fill)!, P = parseD((V(top)[90] as { d: string }).d)[0].nodes, b = geomBox(V(top)[90]!), hi = P.filter((q) => q.y < b.y0 + 1);
    expect(hi.length).toBeGreaterThan(0); for (const q of hi) expect(q.x).toBeGreaterThan(geomBox(V(neck)[90]!).x0 + 0.3); expect(napeTuck(tee, Object.keys(tee.nodes).find((k) => rigOf(tee.nodes[k]))!)).toBe(tee);
  });
});
