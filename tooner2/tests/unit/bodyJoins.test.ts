// owner 2026-12-31: "body parts are working separately on bone and keep showing up disconnected": the shirt's hem stays on the hips, the neck in the
// collar and under the jaw, the top of a leg on the trousers, however the body leans; a skirt is over the legs
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { newAnim } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { addDexChar, joinOld, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { affApply, affInv, worldAff } from "../../src/core/geom";
import { cleanLimb } from "../../src/core/limbClean";
import { parseD } from "../../src/core/paths";
import { applyRigs, poseBones, rigOf, setRig } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import type { Id, Scene } from "../../src/core/types";

const dex = (who = "CHARS[0]", b = "m"): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(${who});s.mode='body';s.B=newBody('${b}');setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
const pts = (s: Scene, id: Id, part: RegExp, bone: string): [number, number][] => { const ch = s.nodes[id] as { children: Id[] }, r = rigOf(s.nodes[id])!, inv = affInv(poseBones(r, r.view).get(bone)!), C = affInv(worldAff(s, s.nodes[id], false)), k = r.parts.find((p) => part.test(s.nodes[p.node].name) && ch.children.includes(p.node))!.node, g = s.nodes[k] as { children: Id[] }, m = g.children.map((c) => s.nodes[c]).find((n) => n.kind === "shape" && n.fill && n.visible)!; if (m.kind !== "shape" || m.geom.type !== "path") return []; const W = worldAff(s, m, false); return parseD(m.geom.d).flatMap((q) => q.nodes.map((n) => affApply(inv, ...affApply(C, ...affApply(W, n.x, n.y))) as [number, number])); };
const lean = (s: Scene, id: Id) => applyRigs(setRig(s, id, (r) => ({ ...r, pose: { ...r.pose, chest: 22, neck: 20, thR: -30, thL: 25 } })));
// how far the edge nearest a bone's own start (the hem, the foot of the neck) moved against that bone
const near = (a: [number, number][], b: [number, number][], n: number) => { const o = a.map((_, i) => i).sort((i, j) => a[i][0] - a[j][0]), pick = (P: [number, number][]) => { const q = P.map((p) => p[0]).sort((x, y) => x - y).slice(0, n); return q.reduce((x, y) => x + y, 0) / n; }; void o; return Math.abs(pick(a) - pick(b)); };
describe("a body holds together", () => {
  beforeAll(() => { skinMode.mesh = false; });
  it("a character of the builder: hem on the hips, neck in the collar, leg on the trousers", () => {
    const r = addDexChar({ ...emptyScene(), anim: newAnim() }, dex(), 0, 0), a = applyRigs(r.scene), b = lean(r.scene, r.id), R = rigOf(r.scene.nodes[r.id])!;
    expect(R.parts.filter((p) => p.bone === "chest").every((p) => p.skin?.bones.join() === "hips,chest")).toBe(true); expect(R.parts.find((p) => p.bone === "neck")!.skin!.bones).toEqual(["chest", "neck", "head"]);
    const top = r.scene.nodes[R.parts.filter((p) => p.bone === "chest").pop()!.node].name, H = (s: Scene) => pts(s, r.id, new RegExp("^" + top + "$"), "hips"); expect(near(H(a), H(b), 3)).toBeLessThan(1.2);
    const N = (s: Scene) => pts(s, r.id, /^neck$/, "chest"); expect(near(N(a), N(b), 2)).toBeLessThan(1.5);
    const L = (s: Scene) => pts(s, r.id, /^leg_R$/, "hips").sort((p, q) => q[0] - p[0]).slice(0, 2); const la = L(a), lb = L(b); expect(Math.hypot(la[0][0] - lb[0][0], la[0][1] - lb[0][1])).toBeLessThan(2.5);
  });
  it("a body of the Body Creator: the neck too; and files made before get it when they are opened", () => {
    const r = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 0, 0), nk = (s: Scene) => rigOf(s.nodes[r.id])!.parts.find((p) => p.bone === "neck")!; expect(nk(r.scene).skin!.bones).toEqual(["chest", "neck", "head"]);
    const old = setRig(r.scene, r.id, (q) => ({ ...q, parts: q.parts.map((p) => (p.bone === "neck" ? { node: p.node, bone: p.bone, bind: p.bind } : p)) })); expect(nk(old).skin).toBeUndefined(); expect(nk(joinOld(old)).skin!.bones.length).toBe(3); expect(joinOld(r.scene)).toBe(r.scene);
  });
  it("the inner line of a bent elbow has no loop", () => {
    // a straight side line of a tube, bent by 110 degrees at the joint (0, 0): it would cross itself
    const t = (110 * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), I = [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number], chain = { c: [...I, -100, 0, 0, 0, c, s, -s, c, 0, 0, 0, 0, 100, 0], z: [20, 20], r: 0.4, keep: 0.1, clean: 0.5 } as never;
    const d = cleanLimb([{ closed: false, nodes: [-90, -45, 0, 45, 90].map((x) => ({ x, y: 18, ix: -15, iy: 0, ox: 15, oy: 0 })) }], I, I, chain, true)!, P = parseD(d).flatMap((q) => q.nodes); let cross = 0;
    for (let i = 0; i < P.length - 1; i++) for (let j = i + 2; j < P.length - 1; j++) { const a = P[i], b = P[i + 1], e = P[j], f = P[j + 1], o = (p: typeof a, q: typeof a, r: typeof a) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); if (o(a, b, e) !== o(a, b, f) && o(e, f, a) !== o(e, f, b)) cross++; } expect(P.length).toBeGreaterThan(4); expect(cross).toBe(0);
  });
});
