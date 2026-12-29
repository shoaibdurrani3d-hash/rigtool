// Dexter-style characters: the builder's own code (run without a browser) hands over a character -> a rigged Tooner character.
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { geomBox } from "../../src/core/geom";
import { addDexChar, applyDexChar, dexOf, lineUp, sameWay, type DexData } from "../../src/core/dexter/toRig";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { fixOnRig, headAt, setFix, withWas } from "../../src/core/turnRig";
import { VISEMES } from "../../src/core/visemes";
import type { Id, Scene, ShapeNode } from "../../src/core/types";

const DIR = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(DIR + n + ".js", "utf8")).join("\n");
const ctx = createContext({ console, document: { createElement: () => ({ getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() { /* no pictures here */ } }), toDataURL: () => "" }) } });
runInContext(src, ctx);
const make = (sex: "m" | "f", i: number, more = ""): DexData => JSON.parse(runInContext(`(()=>{const s=character(CHARS[${sex === "m" ? 0 : 6}+${i}]);s.mode='body';s.B=newBody('${sex}');Object.assign(s.B,OUTFITS['${sex}'][${i}]);setBody(s);${more};const e=tnExport(s);e.state=s;return JSON.stringify(e)})()`, ctx) as string);
const man = make("m", 0), long = make("f", 2), M = addDexChar(emptyScene(), man, 100, 200), at = (s: Scene, id: Id, more: object) => applyRigs(setRig(s, id, (r) => ({ ...r, ...more })));
const under = (s: Scene, id: Id): ShapeNode[] => { const n = s.nodes[id]; return !n ? [] : n.kind === "shape" ? [n] : n.kind === "group" ? n.children.flatMap((c) => under(s, c)) : []; };
const named = (s: Scene, id: Id, name: string) => { const w = (q: Id): Id | null => { const n = s.nodes[q]; if (!n) return null; if (n.name === name) return q; return n.kind === "group" ? n.children.map(w).find((z) => !!z) ?? null : null; }; return w(id)!; };
const box = (s: Scene, ids: ShapeNode[]) => { const b = ids.filter((q) => q.visible && !(q.extra as { isMask?: boolean })?.isMask).map((q) => geomBox(q.geom)); return [Math.min(...b.map((q) => q.x0)), Math.max(...b.map((q) => q.x1))]; };
const shown = (s: Scene, id: Id, name: string) => { const g = named(s, id, name); return !!g && under(s, g).some((q) => q.visible); };

describe("Dexter characters in Tooner", () => {
  it("the builder hands over all angles, hands and mouths, without holes", () => {
    for (const D of [man, long]) { expect(JSON.stringify(D)).not.toMatch(/NaN|undefined|Infinity/); expect(Object.keys(D.views)).toHaveLength(5); expect(D.hands.L).toHaveLength(28); expect(Object.keys(D.mouths).sort()).toEqual([...VISEMES].sort()); }
  });
  it("becomes a rigged person with a 360 head, named features, sprites for the hands and the builder's file on it", () => {
    const r = rigOf(M.scene.nodes[M.id])!; expect(r.template).toBe("biped"); expect(r.headViews).toBe(true); expect(r.h360?.layout).toBe("full"); expect(r.hl).toBe(-45); expect(r.fx).toBeTruthy();
    for (const n of ["eye_l", "eye_r", "iris_l", "iris_r", "brow_l", "brow_r", "nose", "mouth", "white_l", "lid_l", ...VISEMES]) expect(named(M.scene, M.id, n), n).toBeTruthy();
    const hand = r.parts.map((p) => M.scene.nodes[p.node]).find((n) => n.name === "hand_L")!; expect((hand.extra as { spr?: { list: unknown[] } }).spr?.list).toHaveLength(28);
    expect((dexOf(M.scene, M.id) as { parts: unknown[] }).parts.length).toBeGreaterThan(20); expect(dexOf(M.scene, "nope")).toBeNull();
    expect(M.scene.nodes[M.id].t).toMatchObject({ x: 100, y: 200 });
  });
  it("turns from the front to the back without a jump: every outline moves a little per degree, features go before the back is seen", () => {
    for (const D of [man, long]) { const C = addDexChar(emptyScene(), D, 0, 0); let last: Map<Id, number[]> | null = null, worst = 0;
      for (let v = 0; v <= 180; v += 3) { const s = at(C.scene, C.id, { view: v, hl: 0 }), now = new Map(under(s, C.id).filter((q) => q.visible && / line$|^Face$|^Tee$|^Torso$/.test(q.name)).map((q) => { const b = geomBox(q.geom); return [q.id, [b.x0, b.y0, b.x1, b.y1]]; }));
        if (last) for (const [id, b] of now) { const a = last.get(id); if (a) worst = Math.max(worst, ...a.map((q, i) => Math.abs(q - b[i]))); } last = now; }
      expect(worst).toBeLessThan(9);      // (of 300: the character's height)
      expect(shown(at(C.scene, C.id, { view: 90, hl: 0 }), C.id, "iris_l")).toBe(true); expect(shown(at(C.scene, C.id, { view: 135, hl: 0 }), C.id, "iris_l")).toBe(false); expect(shown(at(C.scene, C.id, { view: 180, hl: 0 }), C.id, "mouth")).toBe(false); }
  });
  it("arms, legs, hands and shoes never get thin between two angles, and a hand keeps its round fingertips", () => {
    const width = (s: Scene, name: string) => { const g = named(s, M.id, name), n = under(s, g).filter((q) => q.visible && q.fill && !/line/.test(q.name))[0], b = geomBox(n.geom); return b.x1 - b.x0; }, all = Array.from({ length: 37 }, (_, i) => at(M.scene, M.id, { view: i * 5, hl: 0 }));
    for (const name of ["arm_L", "arm_R", "leg_L", "leg_R", "hand_L", "hand_R", "shoe_L", "shoe_R"]) all.forEach((s, i) => { const k = Math.min(3, Math.floor((i * 5) / 45)); expect(width(s, name), `${name} at ${i * 5}`).toBeGreaterThan(0.85 * Math.min(width(all[k * 9], name), width(all[(k + 1) * 9], name))); });
    const pts = (g: unknown) => ((g as { d: string }).d.match(/[CL]/g) ?? []).length, v = (under(M.scene, named(M.scene, M.id, "hand_L"))[0].extra as { views: Record<number, unknown> }).views, own = /<path d="([^"]+)" fill="#/.exec(man.views[0].find((q) => q[0] === "handL")![1])![1]; expect(pts(v[0])).toBe((own.match(/[CL]/g) ?? []).length);
  });
  it("exactly half way between two angles the drawings and the layer order agree (no face over the hair at 112.5)", () => {
    for (const v of [22.5, 67.5, 112.5, 157.5]) { const a = at(M.scene, M.id, { view: v, hl: 0 }), b = at(M.scene, M.id, { view: v - 0.01, hl: 0 }), vis = (s: Scene) => under(s, M.id).filter((q) => q.visible).map((q) => q.id); expect(vis(a)).toEqual(vis(b)); }
  });
  it("looks left at the front, straight ahead from the side; its own head turn works on top", () => {
    const f = named(M.scene, M.id, "eye_l"), g = named(M.scene, M.id, "eye_r"), x = (s: Scene, f0 = f) => { const b = box(s, under(s, f0)); return (b[0] + b[1]) / 2; }; const L = x(at(M.scene, M.id, { view: 0, hl: -45 }), g), C = x(at(M.scene, M.id, { view: 0, hl: 0 })), R = x(at(M.scene, M.id, { view: 0, hl: 45 }));
    expect(L).toBeCloseTo(-R, 0); expect(C).not.toBeCloseTo(R, 0); expect(x(at(M.scene, M.id, { view: 90, hl: -45 }))).toBeCloseTo(x(at(M.scene, M.id, { view: 90, hl: 0 })), 3);
  });
  it("an expression held while the head looks left is not taken for an edit (also after the file was saved and opened)", () => {
    const e = named(M.scene, M.id, "white_l"), bx = (s: Scene) => under(s, e).filter((q) => q.visible).map((q) => { const b = geomBox(q.geom); return [b.x0, b.y0, b.x1, b.y1].map((n) => +n.toFixed(2)); });
    const views = (s: Scene) => under(s, M.id).map((q) => JSON.stringify((q.extra as { views?: unknown })?.views)), a = at(M.scene, M.id, { fv: { "eyeL.Blink": 0.5, "eyeR.Blink": 0.5 } }), again = applyRigs(applyRigs(a)), opened = applyRigs(JSON.parse(JSON.stringify(a)) as Scene);
    expect(bx(again)).toEqual(bx(a)); expect(bx(opened)).toEqual(bx(a)); expect(views(again)).toEqual(views(M.scene)); expect(views(opened)).toEqual(views(M.scene));
  });
  it("changed in the builder: new drawings on the same character; place, pose, keys and turn stay", () => {
    const s = at(M.scene, M.id, { view: 45, pose: { uaL: -60 }, hl: 0 }), n = applyDexChar(s, M.id, make("m", 0, "s.col.hair='#c03020'")), r = rigOf(n.nodes[M.id])!;
    expect(r.view).toBe(45); expect(r.pose.uaL).toBe(-60); expect(r.hl).toBe(0); expect(n.nodes[M.id].t).toMatchObject({ x: 100, y: 200 });
    expect((dexOf(n, M.id) as { col: { hair: string } }).col.hair).toBe("#c03020"); expect(Object.values(n.nodes).every((q) => !q.parent || !!n.nodes[q.parent])).toBe(true);
  });
  it("the head crosses the front without a jump: a little left and a little right of the front are the same face", () => {
    for (const D of [man, long, make("f", 0)]) { const C = addDexChar(emptyScene(), D, 0, 0), boxes = (hl: number) => new Map(under(at(C.scene, C.id, { view: 0, hl }), named(C.scene, C.id, "head")).filter((q) => q.visible && q.fill && !/cut$|_cap_\d+$/.test(q.id)).map((q) => { const b = geomBox(q.geom); return [q.id, [b.x0, b.y0, b.x1, b.y1]]; }));      // (the cap and the cut lie under the front hair)
      const a = boxes(-1), b = boxes(1); let n = 0, worst = 0; for (const [id, q] of a) { const o = b.get(id); if (!o) continue; n++; worst = Math.max(worst, ...q.map((v, i) => Math.abs(v - o[i]))); }
      expect(n).toBeGreaterThan(20); expect(worst).toBeLessThan(2.5); }      // (of 300: the character's height)
  });
  it("🔄 360 Turn: a part moved at a point moves there, not at the front; another face from the builder keeps it", () => {
    const set = setFix(M.scene, M.id, { ...fixOnRig(M.scene, M.id), pts: { "1:0": { xf: { Nose: { x: 0.3 } } } } }), moved = (hx: number) => { const a = headAt(set, M.id, hx, 0).T.Nose ?? [1, 0, 0, 1, 0, 0], b = headAt(M.scene, M.id, hx, 0).T.Nose ?? [1, 0, 0, 1, 0, 0]; return Math.abs(a[4] - b[4]); };
    expect(moved(0)).toBeLessThan(0.01); expect(moved(1)).toBeGreaterThan(8);
    const other = applyDexChar(set, M.id, make("m", 0, "s.col.hair='#c03020'")); expect(rigOf(other.nodes[M.id])!.h360!.fix?.pts["1:0"]).toEqual({ xf: { Nose: { x: 0.3 } } });
  });
  it("🔄 360 Turn: a new order at a point moves only that part (the far ear and the side nose's line stay where they were)", () => {
    const h0 = 40 / 90, kids = (s: Scene) => { const q = at(s, M.id, { view: 0, hl: 0, hx: h0 }), f = rigOf(q.nodes[M.id])!.h360!.frame; return (q.nodes[f] as { children: Id[] }).children.map((c) => q.nodes[c].name); };
    const posed = at(M.scene, M.id, { view: 0, hl: 0, hx: h0 }), was = headAt(posed, M.id, h0, 0).order, put = (o: string[]) => { const f = fixOnRig(M.scene, M.id); return setFix(M.scene, M.id, withWas(M.scene, M.id, { ...f, pts: { "1:0": { order: { head: o } } } }, undefined)); };
    expect(kids(put(was))).toEqual(kids(M.scene));
    const up = was.filter((n) => n !== "Mouth"); up.splice(up.indexOf("Hair front") + 1, 0, "Mouth"); const a = kids(M.scene).filter((n) => n !== "mouth"), b = kids(put(up)); expect(b.filter((n) => n !== "mouth")).toEqual(a); expect(b.indexOf("mouth")).toBeGreaterThan(b.indexOf("hair_front"));
  });
  it("a mirrored outline is only read backwards: its points stay exactly where they are", () => {
    const a = "M 0 0 L 10 0 L 12 20 L 0 20 Z", b = "M 0 0 L 0 20 L 12 20 L 10 0 Z", [x, y] = sameWay([a, b]); expect(x).toBe(a); expect(y!.replace(/[^\d.\s-]/g, "").trim().split(/\s+/).slice(0, 2)).toEqual(["0", "0"]);
    const p = (d: string, x0 = 0, sig = "#111111") => ({ d, fill: { type: "solid" as const, color: sig }, stroke: null, op: 1, blur: 0, clip: [], tag: "", ...(x0 ? {} : {}) });
    const box0 = { ...p("M 0 0 L 100 0 L 100 100 L 0 100 Z", 0, "#eeeeee"), main: true }, m = lineUp({ 0: [box0, p("M 10 10 L 20 10 L 20 12 Z")], 45: [box0, p("M 80 90 L 90 90 L 90 92 Z")] }, [0, 45]); expect(m).toHaveLength(3);      // two lines at opposite corners are not the same line
  });
  it("360 Turn names: the iris is apart from its eye - it goes with the eye, and moves on its own inside it", () => {
    const h = rigOf(M.scene.nodes[M.id])!.h360!, names = Object.keys(h.sets ?? {});
    for (const n of ["Eye L", "Eye R", "Iris L", "Iris R"]) expect(names).toContain(n);
    expect(h.sets!["Eye L"].some((q) => /^iris/.test(M.scene.nodes[q].name))).toBe(false); expect(h.sets!["Iris L"].every((q) => /^iris/.test(M.scene.nodes[q].name))).toBe(true);
    const fx = (xf: Record<string, { x?: number; y?: number }>) => setFix(M.scene, M.id, { ...fixOnRig(M.scene, M.id), pts: { "1:0": { xf } } }), T = (s: Scene, n: string) => headAt(s, M.id, 0.5, 0).T[n] ?? [1, 0, 0, 1, 0, 0];
    const eye = fx({ "Eye L": { y: -0.1 } }), iris = fx({ "Iris L": { x: 0.05 } }), both = fx({ "Eye L": { y: -0.1 }, "Iris L": { x: 0.05 } });
    expect(T(eye, "Eye L")[5]).toBeLessThan(-1); expect(T(eye, "Iris L")[5]).toBeCloseTo(T(eye, "Eye L")[5], 6); expect(T(eye, "Iris R")[5]).toBeCloseTo(0, 6);      // the eye takes its iris along
    expect(T(iris, "Iris L")[4]).toBeGreaterThan(0.5); expect(T(iris, "Eye L")[4]).toBeCloseTo(0, 6);      // the iris alone
    expect(T(both, "Iris L")[4]).toBeCloseTo(T(iris, "Iris L")[4], 6); expect(T(both, "Iris L")[5]).toBeCloseTo(T(eye, "Eye L")[5], 6);      // both: its own move on top of the eye's
    // drawn: the iris LAYER really moves with its eye (and the other eye's iris stays)
    const ty = (s: Scene, nm: string) => s.nodes[named(s, M.id, nm)].t.y, a0 = at(M.scene, M.id, { view: 0, hl: 0, hx: 0.5 }), a1 = at(eye, M.id, { view: 0, hl: 0, hx: 0.5 });
    const dI = [ty(a1, "iris_r") - ty(a0, "iris_r"), ty(a1, "iris_l") - ty(a0, "iris_l")].map(Math.abs), dE = [ty(a1, "eye_r") - ty(a0, "eye_r"), ty(a1, "eye_l") - ty(a0, "eye_l")].map(Math.abs);
    expect(Math.max(...dI)).toBeGreaterThan(1); expect(Math.min(...dI)).toBeLessThan(0.01); expect(Math.max(...dI)).toBeCloseTo(Math.max(...dE), 3); expect(dI.indexOf(Math.max(...dI))).toBe(dE.indexOf(Math.max(...dE)));
  });
});
