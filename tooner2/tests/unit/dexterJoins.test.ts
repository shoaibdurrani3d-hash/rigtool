// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDexChar, farFront, hipJoin, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { geomBox } from "../../src/core/geom";
import { parseD } from "../../src/core/paths";
import { SLOTS, type Views } from "../../src/core/rig";
import type { Id, Scene, ShapeNode } from "../../src/core/types";
const dex = (shoe: string, top = "Jacket"): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(CHARS[3]);s.mode='body';s.B=newBody('m');s.B.shoe='${shoe}';s.B.top='${top}';setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
const all = (s: Scene, re: RegExp) => Object.values(s.nodes).filter((n): n is ShapeNode => n.kind === "shape" && re.test(n.name)), V = (n: ShapeNode) => (n.extra as { views: Views }).views;
describe("the clothes of the ready people meet", () => {
  let s: Scene, id: Id; beforeAll(() => { const r = addDexChar(emptyScene(), dex("Boots"), 0, 0); s = r.scene; id = r.id; });
  it("an open jacket: the far front is a thin strip on the edge from the side (it went out all at once at 67 degrees)", () => { const L = all(s, /^left (jacket front|lapel)/i), R = all(s, /^right jacket front$/i)[0], b = geomBox(V(R)[90]!); expect(L.length).toBeGreaterThan(3); for (const n of L) { const g = V(n)[90]!; expect(g, n.name).toBeTruthy(); const q = geomBox(g), ar = (z: unknown) => { const P = parseD((z as { d: string }).d)[0].nodes; let a = 0; P.forEach((u, i) => { const w = P[(i + 1) % P.length]; a += u.x * w.y - w.x * u.y; }); return Math.abs(a); }; expect(ar(g)).toBeLessThan(ar(V(n)[45]) * 0.3); expect(q.x1).toBeGreaterThan(b.x0); expect(parseD((g as { d: string }).d)[0].nodes.length).toBe(parseD((V(n)[45] as { d: string }).d)[0].nodes.length); } expect(farFront(s, id)).toBe(s); });
  it("the trousers' top ends on the legs, at every angle, and its line does not run on across them", () => { const l = all(s, /^trousers top line$/i)[0]; for (const v of SLOTS) { const N = parseD((V(l)[v] as { d: string }).d)[0].nodes; expect(N.length).toBe(parseD((V(l)[0] as { d: string }).d)[0].nodes.length); const lo = Math.max(...N.map((q) => q.y)); expect(Math.min(N[0].y, N[N.length - 1].y)).toBeGreaterThan(lo - 3); } expect(hipJoin(s, id)).toBe(s); });
});
