import { guideFor } from "../../src/ui/guides";
// F1: the effects library (23 categories), the whole-effect controls, effects on a character, "always there" drawings, your own effects
import { beforeEach, describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { FX_CATS, FX_LIBRARY } from "../../src/core/fxLibrary";
import { addForce, fxLayers, masterOf, packFx, setMaster, turnHue, unpackFx } from "../../src/core/fxScene";
import { addEmitter, presetOf, VFX_PRESETS } from "../../src/core/particlePresets";
import { EM_BY, INST, drawnAt, emitOf, resetParticles, setEmit, snapAt } from "../../src/core/particles";
import { ART } from "../../src/core/particleArt";
import { SH_BY, SH_KINDS } from "../../src/core/shaderKinds";
import { KINDS } from "../../src/render/shaderSprites";
import type { Scene, ShapeNode } from "../../src/core/types";

const base = (): Scene => ({ ...emptyScene(), wind: { strength: 0, direction: 1, gustSize: 600, gustSpeed: 120 }, anim: { fps: 24, frames: 240, tracks: {} } });
const P = (s: Scene, id: string) => emitOf(s.nodes[id])!.p, at = (s: Scene, id: string, f: number) => drawnAt(s, s.nodes[id] as ShapeNode, f / 24, s.camera);
beforeEach(resetParticles);

describe("the library", () => {
  it("10 or more in every category, no doubles", () => {
    const cards = VFX_PRESETS.filter((q) => !q.part && !q.old); for (const [c] of FX_CATS) expect(cards.filter((q) => q.cat === c).length, c).toBeGreaterThanOrEqual(10);
    expect(cards.every((q) => FX_CATS.some((c) => c[0] === q.cat))).toBe(true); expect(new Set(VFX_PRESETS.map((q) => q.id)).size).toBe(VFX_PRESETS.length); expect(new Set(cards.map((q) => q.cat + q.label)).size).toBe(cards.length);
  });
  it("every layer uses settings, drawings and shaders that exist, in range", () => {
    for (const q of FX_LIBRARY) for (const l of q.layers) { const w = q.id + " / " + l.name; expect(!!ART[l.art], w).toBe(true); if (l.p.sh) expect(SH_BY.has(String(l.p.sh)), w).toBe(true);
      for (const k in l.p) { const d = EM_BY.get(k); expect(!!d, `${w}: ${k}`).toBe(true); expect(Number.isNaN(l.p[k]), `${w}: ${k}`).toBe(false); if (/^k\d$/.test(k)) expect(Number(l.p[k]) >= 0 && Number(l.p[k]) <= 1, `${w}: ${k}`).toBe(true); if (d!.color) expect(String(l.p[k]), `${w}: ${k}`).toMatch(/^#[0-9a-f]{3,6}$/i); } }
  });
  it("every shader drawing has its program", () => { for (const k of SH_KINDS) { expect(KINDS[k.id], k.id).toBeTruthy(); expect(k.k.length).toBe(6); } });
});
describe("the whole effect", () => {
  const mk = () => { const r = addEmitter(base(), "boom-classic", [500, 500]); return { s: r.scene, L: fxLayers(r.scene, r.id)! }; };
  it("a layer and the group find the same effect", () => { const { s, L } = mk(); expect(L.list.length).toBeGreaterThan(4); expect(fxLayers(s, L.list[2])).toEqual(L); });
  it("size, speed, start and repeat reach every layer, and go back", () => {
    const { s, L } = mk(), a = L.list.map((id) => ({ ...P(s, id) })); let q = setMaster(s, L, { size: 2 }); L.list.forEach((id, i) => expect(P(q, id).size).toBeCloseTo(Number(a[i].size) * 2, 0)); expect(masterOf(q, L.top).size).toBe(2); q = setMaster(q, L, { size: 1 }); L.list.forEach((id, i) => expect(P(q, id).size).toBeCloseTo(Number(a[i].size), 0));
    q = setMaster(s, L, { time: 2 }); L.list.forEach((id, i) => expect(P(q, id).life).toBeCloseTo(Number(a[i].life) / 2, 2)); q = setMaster(s, L, { start: 30, every: 0 }); expect(L.list.every((id) => Number(P(q, id).start) >= 30 && P(q, id).every === 0)).toBe(true); expect(at(q, L.list[3], 20)).toBeNull(); expect(at(q, L.list[3], 33)!.n).toBeGreaterThan(0); expect(at(q, L.list[3], 130)).toBeNull();
  });
  it("turning the colours back gives them back exactly", () => { const { s, L } = mk(), a = L.list.map((id) => P(s, id).c1); let q = s; for (const h of [40, 95, -120, 170, 0]) q = setMaster(q, L, { hue: h }); expect(L.list.map((id) => P(q, id).c1)).toEqual(a); expect(turnHue("#ff0000", 120)).toBe("#00ff00"); expect(turnHue("#888888", 90)).toBe("#888888"); });
  it("your own effect: saved and put back somewhere else, layers, forces and all", () => {
    let { s, L } = mk(); s = addForce(s, "vortex", L.list[3], L.top); const pack = JSON.parse(JSON.stringify(packFx(s, L.top))) as ReturnType<typeof packFx>, r = unpackFx(base(), pack, [900, 300], "Mine"), M = fxLayers(r.scene, r.id)!; expect(M.list.length).toBe(L.list.length); expect(r.scene.nodes[r.id].t.x).toBe(900); expect(r.scene.nodes[r.id].name).toBe("Mine"); expect(r.scene.mods![0].targets).toEqual([M.list[3]]); expect(at(r.scene, M.list[3], 8)!.n).toBeGreaterThan(0);
  });
});
describe("on an object", () => {
  it("one part behind it, one in front, one effect to edit; it goes along when the object moves", () => {
    const box = makeShape({ type: "rect", w: 200, h: 400 }, 600, 500, "#ff0000"), s0 = { ...base(), nodes: { [box.id]: box }, root: [box.id] } as Scene, r = addEmitter(s0, "bo-power", undefined, undefined, box.id), s = r.scene; expect(s.root.length).toBe(3); expect(s.root[1]).toBe(box.id); const L = fxLayers(s, r.id)!; expect(L.list.length).toBe(3); expect(new Set(L.list.map((id) => s.nodes[id].parent)).size).toBe(2);
    const big = L.list.find((id) => P(s, id).mode === "hold")!, x = (q: Scene) => at(q, big, 20)!.data[0], x0 = x(s); expect(x0).toBeCloseTo(600, 0); expect(x({ ...s, nodes: { ...s.nodes, [box.id]: { ...box, t: { ...box.t, x: 900 } } } })).toBeCloseTo(900, 0);
  });
});
describe("new settings", () => {
  it("always there: appears at its start, stays, leaves at its stop", () => { const r = addEmitter(base(), "mag-portal"), id = fxLayers(r.scene, r.id)!.list[0], n = r.scene.nodes[id], s = { ...r.scene, nodes: { ...r.scene.nodes, [id]: setEmit(n, {}, { pre: 0, start: 10, stop: 80, life: 1 }) } }; expect(at(s, id, 5)).toBeNull(); const o = (f: number) => at(s, id, f)?.data[7] ?? 0; expect(o(12)).toBeLessThan(o(30)); expect(o(40)).toBeCloseTo(1, 2); expect(o(78)).toBeLessThan(1); expect(o(81)).toBe(0); });
  it("its own fall and its own ground", () => { const r = addEmitter(base(), "sparks", [500, 300]), n = r.scene.nodes[r.id], s = { ...r.scene, mods: [], nodes: { ...r.scene.nodes, [r.id]: setEmit(n, {}, { mode: "burst", count: 20, every: 0, speed: 0, life: 9, lifeVar: 0, wan: 0, grav: 900, gnd: 200, land: "stay" }) } }, q = snapAt(s, r.id, 60)!; for (let i = 0; i < q.n; i++) expect(q.s[i * 20 + 3]).toBeCloseTo(500, 0); });
  it("a flat ring keeps its shape as it runs outward", () => { const r = addEmitter(base(), "shock-dust", [500, 500]), id = fxLayers(r.scene, r.id)!.list[0], d = at(r.scene, id, 12)!; let w = 0, h = 0; for (let i = 0; i < d.n; i++) { w = Math.max(w, Math.abs(d.data[i * INST] - 500)); h = Math.max(h, Math.abs(d.data[i * INST + 1] - 500)); } expect(w / h).toBeGreaterThan(2.4); expect(w).toBeGreaterThan(250); });
  it("every section of the VFX panel has its guide, and the guide's pictures exist", () => {
    for (const id of ["vfx-lib", "vfx-whole", "vfx-emit", "vfx-look", "vfx-move", "vfx-force", "vfx-shader", "vfx-shlook", "vfx-shtime"]) {
      const g = guideFor(id)!; expect(g, id).toBeTruthy(); const ids = (JSON.stringify(g).match(/"ids":\[[^\]]*\]/g) ?? []).flatMap((q) => JSON.parse(q.slice(6)) as string[]);
      for (const q of ids) expect(q.startsWith("kind:") ? SH_BY.has(q.slice(5)) : !!presetOf(q), q).toBe(true);
    }
  });
});
