// F1 particles: same frame = same picture, forces, keys, landing, cursor, burst
import { beforeEach, describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { addEmitter, applyVfx, moodColors, VFX_PRESETS } from "../../src/core/particlePresets";
import { F_N, REAL, INST, MAX_ALIVE, PF, aliveAt, cursorAt, drawnAt, emitOf, resetParticles, setEmit, snapAt, type EmitVal, ribbonStrip } from "../../src/core/particles";
import { applyPose, getProp, setKey } from "../../src/core/anim";
import { newMod } from "../../src/core/mods";
import { setSfx, sfxAmount, sfxOf } from "../../src/core/shaderFx";
import { physicsAt } from "../../src/core/physics";
import type { Scene, ShapeNode } from "../../src/core/types";

const F = F_N;
const base = (): Scene => ({ ...emptyScene(), anim: { fps: 24, frames: 240, tracks: {} } });
const one = (p: Record<string, EmitVal>, s0 = base()): { s: Scene; id: string } => { const r = addEmitter(s0, "smoke", [500, 500]); return { id: r.id, s: { ...r.scene, wind: { ...r.scene.wind, strength: 0 }, nodes: { ...r.scene.nodes, [r.id]: setEmit(r.scene.nodes[r.id], {}, { wan: 0, wind: 0, ...p }) } } }; };
const pic = (s: Scene, id: string, t: number) => { const d = drawnAt(s, s.nodes[id] as ShapeNode, t, s.camera); return !d ? [] : d.ribbon ? [...d.ribbon.pts, d.ribbon.hw, ...d.ribbon.c.flat()] : d.real ? Array.from(d.real.data.slice(0, d.real.n * REAL)) : Array.from(d.data.slice(0, d.n * INST)); };
beforeEach(resetParticles);

describe("same frame = same picture", () => {
  for (const q of VFX_PRESETS) it(q.id + ": playing, jumping and scrubbing back agree", () => {
    const w = base(), o = q.id.startsWith("bu-") ? makeShape({ type: "rect", w: 300, h: 420 }, 800, 600, "#cc8844") : null, r = addEmitter(o ? { ...w, nodes: { [o.id]: o }, root: [o.id] } : w, q.id, undefined, undefined, o?.id), s = r.scene, g = s.nodes[r.id], ids = g.kind === "group" ? g.children : [r.id], FR = [3, 16, 97, 98, 109, 131];      // (an effect of several layers is a group)
    const all = (f: number) => ids.flatMap((id) => pic(s, id, f / 24));
    const played: number[][] = []; for (let f = 0; f <= 150; f++) { const a = all(f); if (FR.includes(f)) played.push(a); }
    expect(played.flat().length).toBeGreaterThan(0);
    const back = FR.map(all); resetParticles(); const jump = [...FR].reverse().map(all).reverse();
    expect(jump).toEqual(played); expect(back).toEqual(played);
  });
  it("between two frames too (60 fps preview, export at any rate)", () => { const { scene: s, id } = addEmitter(base(), "sparks"); for (let f = 0; f < 60; f++) pic(s, id, f / 24); const a = pic(s, id, 60.4 / 24); resetParticles(); expect(pic(s, id, 60.4 / 24)).toEqual(a); });
  it("another seed = another picture", () => { const a = one({ seed: 1 }), b = one({ seed: 2 }); expect(pic(a.s, a.id, 2)).not.toEqual(pic(b.s, b.id, 2)); });
});
describe("birth and life", () => {
  it("rate x life = how many are alive", () => { const { s, id } = one({ rate: 48, life: 2, lifeVar: 0, pre: 5 }); expect(Math.abs(aliveAt(s, id, 100) - 96)).toBeLessThan(5); });
  it("a burst comes at its frame and repeats", () => { const { s, id } = one({ mode: "burst", count: 30, start: 10, every: 50, life: 1, lifeVar: 0 }); expect([9, 10, 40, 60].map((f) => aliveAt(s, id, f))).toEqual([0, 30, 0, 30]); });
  it("a keyed amount changes over time and is still the same after a jump", () => { let { s, id } = one({ life: 0.5, lifeVar: 0, pre: 0 }); s = setKey(setKey(s, id, "em.rate", 0, 0), id, "em.rate", 100, 200); expect(aliveAt(s, id, 5)).toBeLessThan(aliveAt(s, id, 90)); const a = pic(s, id, 90 / 24); resetParticles(); expect(pic(s, id, 90 / 24)).toEqual(a); expect(getProp(applyPose(s, 50).nodes[id], "em.rate")).toBeCloseTo(100, 0); });
  it("stays under the limit", () => { const { s, id } = one({ rate: 1e6, life: 4, lifeVar: 0, pre: 4 }); expect(aliveAt(s, id, 100)).toBeLessThanOrEqual(MAX_ALIVE + 2); });
});
describe("forces = the physics modifiers", () => {
  it("gravity pulls like on any object; the emitter itself stays", () => {
    const { s: s0, id } = one({ mode: "burst", count: 1, speed: 0, life: 9, lifeVar: 0, spin: 0 }), box = makeShape({ type: "rect", w: 60, h: 60 }, 500, 500, "#ff0000"), s = { ...s0, nodes: { ...s0.nodes, [box.id]: box }, root: [...s0.root, box.id], mods: [newMod("gravity", [id, box.id])] };
    const y = snapAt(s, id, 24)!.s[PF.y] - 500, ph = physicsAt(s, 24)!; expect(ph.has(id)).toBe(false); expect(Math.abs(y - ph.get(box.id)!.dy)).toBeLessThan(25); expect(y).toBeGreaterThan(400);
  });
  it("attractor pulls in, a repulsor pushes away", () => { const d = (mode: string) => { const { s, id } = one({ mode: "burst", count: 1, speed: 0, life: 9, lifeVar: 0 }); const m = newMod("attract", [id]); const q = snapAt({ ...s, mods: [{ ...m, p: { ...m.p, cx: 800, cy: 500, mode } }] }, id, 20)!; return q.s[PF.x]; }; expect(d("attract")).toBeGreaterThan(520); expect(d("repel")).toBeLessThan(480); });
  it("the ground: bounce stays above it, splash / vanish end there", () => {
    for (const land of ["bounce", "splash", "gone", "stay"]) { const { s: s0, id } = one({ mode: "burst", count: 20, speed: 0, life: 6, lifeVar: 0, land, strip: 0 }), g = newMod("gravity", [id]), c = newMod("collide", [id]), s = { ...s0, mods: [g, { ...c, p: { ...c.p, floor: 700, walls: false } }] }, q = snapAt(s, id, 60);
      if (land === "splash" || land === "gone") expect(q?.n ?? 0).toBe(0); else { expect(q!.n).toBe(20); for (let i = 0; i < 20; i++) expect(q!.s[i * F + PF.y]).toBeLessThanOrEqual(701); } }
  });
});
describe("where it comes from", () => {
  it("along another shape's edge", () => { const { s: s0, id } = one({ zone: "shape", edge: "edge", mode: "burst", count: 60, speed: 0, life: 9 }), e = makeShape({ type: "ellipse", rx: 200, ry: 200 }, 900, 400, "#00ff00"), s = { ...s0, nodes: { ...s0.nodes, [e.id]: e, [id]: setEmit(s0.nodes[id], { src: e.id }) } }, q = snapAt(s, id, 0)!; for (let i = 0; i < q.n; i++) expect(Math.abs(Math.hypot(q.s[i * F + PF.x] - 900, q.s[i * F + PF.y] - 400) - 200)).toBeLessThan(4); });
  it("from a recorded cursor, only while pressed", () => { const cur = [10, 100, 100, 1, 20, 300, 100, 0]; expect(cursorAt(cur, 15)).toEqual([200, 100]); expect(cursorAt(cur, 5)).toBeNull(); expect(cursorAt(cur, 25)).toBeNull(); const { s: s0, id } = one({ zone: "cursor", rate: 240, life: 0.5, lifeVar: 0 }), s = { ...s0, nodes: { ...s0.nodes, [id]: setEmit(s0.nodes[id], { cur }) } }; expect(aliveAt(s, id, 9)).toBe(0); expect(aliveAt(s, id, 18)).toBeGreaterThan(50); expect(aliveAt(s, id, 60)).toBe(0); });
  it("a moving emitter leaves a trail where it was", () => { let { s, id } = one({ rate: 100, speed: 0, life: 2, lifeVar: 0, pre: 0 }); s = setKey(setKey(s, id, "t.x", 0, 0), id, "t.x", 40, 1000); const q = snapAt(s, id, 40)!, xs = Array.from({ length: q.n }, (_, i) => q.s[i * F + PF.x]); expect(Math.min(...xs)).toBeLessThan(80); expect(Math.max(...xs)).toBeGreaterThan(900); });
});
describe("presets", () => {
  it("changing the preset replaces its own forces", () => { const r = addEmitter(base(), "confetti"), n = r.scene.mods!.length, s = applyVfx(r.scene, r.id, "fireflies"); expect(n).toBe(3); expect(s.mods).toHaveLength(0); expect(emitOf(s.nodes[r.id])!.art).toBe("firefly"); });
  it("smoke is darker in a night scene", () => { const day = { ...base(), frame: { w: 1920, h: 1080, bg: "#ffffff" } }, q = { v: 1 as const, art: "smoke", p: { c0: "#cccccc", c1: "#cccccc", c2: "#cccccc" } }; expect(moodColors(day, q).p.c0).toBe("#cccccc"); expect(parseInt(String(moodColors({ ...day, frame: { ...day.frame, bg: "#0a1430" } }, q).p.c0).slice(1, 3), 16)).toBeLessThan(0x90); });
});
describe("merged blobs, layers, following", () => {
  it("fire = shader smoke + shader flames + ember particles in one group", () => {
    const r = addEmitter(base(), "fire", [700, 800]), g = r.scene.nodes[r.id]; expect(g.kind).toBe("group"); if (g.kind !== "group") return;
    const kids = g.children.map((id) => r.scene.nodes[id]); expect(kids.map((n) => sfxOf(n)?.preset ?? emitOf(n)?.preset)).toEqual(["sx-smoke", "sx-flame", "fire"]);
    expect(sfxOf(kids[0])!.hide).toBe(true); const q = snapAt(r.scene, kids[2].id, 48)!; let sx = 0; for (let i = 0; i < q.n; i++) sx += q.s[i * F + PF.x] / q.n; expect(Math.abs(sx - 700)).toBeLessThan(90);      // embers are born where the group stands
  });
  it("merged puffs: some cut holes, the rest carry how young they are", () => {
    const r = addEmitter(base(), "blacksmoke"), n = r.scene.nodes[r.id] as ShapeNode, d = drawnAt(r.scene, n, 2, r.scene.camera)!; expect(d.blob).toBeTruthy(); let cut = 0; for (let i = 0; i < d.n; i++) cut += d.data[i * INST + 6]; expect(cut).toBeGreaterThan(0); expect(cut).toBeLessThan(d.n / 2);
  });
  it("a shader effect goes on a character and its settings are keyable", () => {
    const s0 = base(), a = makeShape({ type: "rect", w: 100, h: 200 }, 500, 500, "#ff0000"), s1 = setSfx({ ...s0, nodes: { [a.id]: a }, root: [a.id] }, a.id, "sx-shadow"), fx = sfxOf(s1.nodes[a.id])!;
    expect(fx.hide).toBeFalsy(); expect(fx.passes[0].p.rim).toBeGreaterThan(0); expect(getProp(s1.nodes[a.id], "sx.0.reach")).toBe(sfxOf(s1.nodes[a.id])!.passes[0].p.reach); expect([0, 5, 10, 95, 100].map((f) => Math.round(sfxAmount({ name: "", p: { from: 0, tin: 10, to: 100, tout: 10 } }, 1, f) * 100))).toEqual([0, 50, 100, 50, 0]);
    const s2 = setKey(setKey(s1, a.id, "sx.0.reach", 0, 0), a.id, "sx.0.reach", 100, 400); expect(getProp(applyPose(s2, 50).nodes[a.id], "sx.0.reach")).toBeCloseTo(200, 0);
    expect(sfxOf(setSfx(s1, a.id, null).nodes[a.id])).toBeUndefined();
  });
  it("follows a character: born on the outline of all its parts, and moves with it", () => {
    const { s: s0, id } = one({ zone: "shape", edge: "edge", mode: "burst", count: 80, speed: 0, life: 9 }), a = makeShape({ type: "rect", w: 100, h: 100 }, -100, 0, "#ff0000"), b = makeShape({ type: "rect", w: 100, h: 100 }, 100, 0, "#00ff00"), gid = "g1";
    const grp = { id: gid, kind: "group" as const, name: "Max", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 1000, y: 300, rot: 0, sx: 1, sy: 1 }, children: [a.id, b.id] };
    const s = { ...s0, nodes: { ...s0.nodes, [a.id]: { ...a, parent: gid }, [b.id]: { ...b, parent: gid }, [gid]: grp, [id]: setEmit(s0.nodes[id], { src: gid }) }, root: [...s0.root, gid] }, q = snapAt(s, id, 0)!; let L = 0, R = 0;
    for (let i = 0; i < q.n; i++) { const x = q.s[i * F + PF.x] - 1000, y = q.s[i * F + PF.y] - 300; expect(Math.abs(y)).toBeLessThanOrEqual(51); expect(Math.abs(Math.abs(x) - 100)).toBeLessThanOrEqual(51); if (x < 0) L++; else R++; }
    expect(L).toBeGreaterThan(15); expect(R).toBeGreaterThan(15);
  });
  it("follows a path: an emitter on a Path follow modifier is born along the path", () => {
    let { s, id } = one({ rate: 120, speed: 0, life: 3, lifeVar: 0, pre: 0 }); const road = { ...makeShape({ type: "path", d: "M 0 0 L 1000 0" }, 400, 700, "#000000") }, m = newMod("path", [id]);
    s = { ...s, nodes: { ...s.nodes, [road.id]: road }, root: [...s.root, road.id], mods: [{ ...m, p: { ...m.p, path: road.id, speed: 0.5, auto: true } }] };
    const q = snapAt(s, id, 40)!, xs = Array.from({ length: q.n }, (_, i) => q.s[i * F + PF.x]), ys = Array.from({ length: q.n }, (_, i) => q.s[i * F + PF.y]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500); for (const y of ys) expect(Math.abs(y - 700)).toBeLessThan(30);
  });
  it("a ribbon's strip never folds over itself, also on a sharp corner or a start from standing still", () => {
    const N = 40, corner = new Float32Array(N * 2), start = new Float32Array(N * 2); for (let i = 0; i < N; i++) { corner[i * 2] = i < 6 ? -i * 30 : -180 - (i - 6) * 28; corner[i * 2 + 1] = i < 6 ? -i * 32 : -192 + (i - 6) * 9; start[i * 2] = i < 5 ? -i * 45 : -225 - Math.min(80, (i - 5) * 3); start[i * 2 + 1] = i < 5 ? i * 14 : 70 + Math.sin(i) * 2; }
    for (const P of [corner, start]) {
      const { v, len } = ribbonStrip(P, N, 58); expect(len).toBeGreaterThan(200); expect([...v].every(Number.isFinite)).toBe(true);
      for (let o = 8; o + 12 < v.length; o += 8) for (const c of [0, 4]) { const tx = (v[o + 8] + v[o + 12] - v[o] - v[o + 4]), ty = (v[o + 9] + v[o + 13] - v[o + 1] - v[o + 5]); expect((v[o + 8 + c] - v[o + c]) * tx + (v[o + 9 + c] - v[o + 1 + c]) * ty).toBeGreaterThan(-1); }
    }
  });
});
