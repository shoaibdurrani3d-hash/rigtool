import { guideFor } from "../../src/ui/guides";
// F1: the effects library (real maps), the whole-effect controls, effects on a character, "always there" drawings, your own effects
import { beforeEach, describe, expect, it } from "vitest";
import { emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { boltSegs } from "../../src/core/bolts";
import { effectLight, envFor, keyDir, MATCH_DEF, matchOf, ownOf, PLAIN, sceneLight, setOwn } from "../../src/core/fxMatch";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { plantSegs } from "../../src/core/plants";
import { FX_CATS, FX_LIBRARY } from "../../src/core/fxLibrary";
import { addForce, fxLayers, masterOf, packFx, setMaster, turnHue, unpackFx } from "../../src/core/fxScene";
import { addEmitter, presetOf, VFX_PRESETS } from "../../src/core/particlePresets";
import { EM_BY, REAL, rnd, type RealFx, drawnAt, emitOf, lightReal, resetParticles, setEmit, snapAt, zoneNode } from "../../src/core/particles";
import { ART } from "../../src/core/particleArt";
import { SH_BY, SH_KINDS } from "../../src/core/shaderKinds";
import { KINDS } from "../../src/render/shaderSprites";
import type { Scene, ShapeNode } from "../../src/core/types";

const base = (): Scene => ({ ...emptyScene(), wind: { strength: 0, direction: 1, gustSize: 600, gustSpeed: 120 }, anim: { fps: 24, frames: 240, tracks: {} } });
const P = (s: Scene, id: string) => emitOf(s.nodes[id])!.p, at = (s: Scene, id: string, f: number) => drawnAt(s, s.nodes[id] as ShapeNode, f / 24, s.camera);
beforeEach(resetParticles);

describe("the library", () => {
  it("enough in every category, no doubles", () => {
    const cards = VFX_PRESETS.filter((q) => !q.part && !q.old); for (const [c] of FX_CATS) expect(cards.filter((q) => q.cat === c).length, c).toBeGreaterThanOrEqual(5);
    expect(cards.every((q) => FX_CATS.some((c) => c[0] === q.cat))).toBe(true); expect(new Set(VFX_PRESETS.map((q) => q.id)).size).toBe(VFX_PRESETS.length); expect(new Set(cards.map((q) => q.cat + q.label)).size).toBe(cards.length);
  });
  it("every layer uses settings, drawings and shaders that exist, in range", () => {
    for (const q of FX_LIBRARY) for (const l of q.layers) { const w = q.id + " / " + l.name; expect(!!ART[l.art], w).toBe(true); expect(EM_BY.get("real")!.options!.map((o) => o[0]), w).toContain(l.p.real);
      for (const k in l.p) { const d = EM_BY.get(k); expect(!!d, `${w}: ${k}`).toBe(true); expect(Number.isNaN(l.p[k]), `${w}: ${k}`).toBe(false); if (/^k\d$/.test(k)) expect(Number(l.p[k]) >= 0 && Number(l.p[k]) <= 1, `${w}: ${k}`).toBe(true); if (d!.color) expect(String(l.p[k]), `${w}: ${k}`).toMatch(/^#[0-9a-f]{3,6}$/i); } }
  });
  it("every shader drawing has its program", () => { for (const k of SH_KINDS) { expect(KINDS[k.id], k.id).toBeTruthy(); expect(k.k.length).toBe(6); } });
});
describe("the whole effect", () => {
  const mk = () => { const r = addEmitter(base(), "boom-fuel", [500, 500]); return { s: r.scene, L: fxLayers(r.scene, r.id)! }; };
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
    const box = makeShape({ type: "rect", w: 200, h: 400 }, 600, 500, "#ff0000"), s0 = { ...base(), nodes: { [box.id]: box }, root: [box.id] } as Scene, r = addEmitter(s0, "bo-blue", undefined, undefined, box.id), s = r.scene; expect(s.root.length).toBe(3); expect(s.root[1]).toBe(box.id); const L = fxLayers(s, r.id)!; expect(L.list.length).toBe(3); expect(new Set(L.list.map((id) => s.nodes[id].parent)).size).toBe(2);
    const x = (q: Scene) => { const d = at(q, L.list[0], 20)!.real!; let m = 0; for (let i = 0; i < d.n; i++) m += d.data[i * REAL] / d.n; return m; }; expect(Math.abs(x(s) - 600)).toBeLessThan(60); expect(Math.abs(x({ ...s, nodes: { ...s.nodes, [box.id]: { ...box, t: { ...box.t, x: 900 } } } }) - 900)).toBeLessThan(60);
  });
});
describe("a drawing of many shapes", () => {
  it("only its outer line gives particles, not the small shapes inside it", () => {
    const body = makeShape({ type: "rect", w: 200, h: 400 }, 0, 0, "#ff0000"), eyes = [...Array(30)].map((_, i) => makeShape({ type: "ellipse", rx: 9, ry: 9 }, -70 + (i % 6) * 28, -170 + Math.floor(i / 6) * 22, "#ffffff")), z = zoneNode({ nodes: Object.fromEntries([body, ...eyes].map((q) => [q.id, q])) } as unknown as Scene, { id: "g", kind: "group", children: [body, ...eyes].map((q) => q.id), visible: true, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as unknown as Parameters<typeof zoneNode>[1]);
    expect(z.cum[z.cum.length - 1]).toBeCloseTo(1200, 0); expect(z.loops.length).toBe(31);
  });
});
describe("new settings", () => {
  it("always there: appears at its start, stays, leaves at its stop", () => { const r = addEmitter(base(), "cloud-one"), id = fxLayers(r.scene, r.id)!.list[0], n = r.scene.nodes[id], s = { ...r.scene, nodes: { ...r.scene.nodes, [id]: setEmit(n, {}, { pre: 0, start: 10, stop: 80, life: 1 }) } }; expect(at(s, id, 5)).toBeNull(); const o = (f: number) => at(s, id, f)?.real?.data[11] ?? 0; expect(o(12)).toBeLessThan(o(30)); expect(o(40)).toBeCloseTo(o(60), 2); expect(o(78)).toBeLessThan(1); expect(o(81)).toBe(0); });
  it("its own fall and its own ground", () => { const r = addEmitter(base(), "sparks", [500, 300]), n = r.scene.nodes[r.id], s = { ...r.scene, mods: [], nodes: { ...r.scene.nodes, [r.id]: setEmit(n, {}, { mode: "burst", count: 20, every: 0, speed: 0, life: 9, lifeVar: 0, wan: 0, grav: 900, gnd: 200, land: "stay" }) } }, q = snapAt(s, r.id, 60)!; for (let i = 0; i < q.n; i++) expect(q.s[i * 20 + 3]).toBeCloseTo(500, 0); });
  it("every section of the VFX panel has its guide, and the guide's pictures exist", () => {
    for (const id of ["vfx-lib", "vfx-match", "vfx-whole", "vfx-emit", "vfx-look", "vfx-move", "vfx-force", "vfx-shader", "vfx-shlook", "vfx-shtime"]) {
      const g = guideFor(id)!; expect(g, id).toBeTruthy(); const ids = (JSON.stringify(g).match(/"ids":\[[^\]]*\]/g) ?? []).flatMap((q) => JSON.parse(q.slice(6)) as string[]);
      for (const q of ids) expect(q.startsWith("kind:real-") ? !!EM_BY.get("real")!.options!.some((o) => o[0] === q.slice(10)) : q.startsWith("kind:") ? SH_BY.has(q.slice(5)) : !!presetOf(q), q).toBe(true);
    }
  });
});
describe("a burst over time", () => { it("gives its whole count one after the other, and again at every repeat", () => { const r = addEmitter(base(), "sparks", [500, 300]), n = r.scene.nodes[r.id], s = { ...r.scene, nodes: { ...r.scene.nodes, [r.id]: setEmit(n, {}, { mode: "burst", count: 24, over: 1, every: 60, life: 2, lifeVar: 0, start: 0 }) } }, c = (f: number) => snapAt(s, r.id, f)?.n ?? 0; expect(c(6)).toBeLessThan(9); expect(c(30)).toBe(24); expect(c(58)).toBeLessThan(18); expect(c(90)).toBe(24); }); });
describe("start frame and copies", () => {
  it("nothing is there before a later start frame, although the effect has a pre-run", () => { const r = addEmitter(base(), "fire-camp", [500, 500]), L = fxLayers(r.scene, r.id)!; expect(at(r.scene, L.list[1], 0)?.n ?? 0).toBeGreaterThan(0); const s = setMaster(r.scene, L, { start: 40 }); for (const id of L.list) { expect(at(s, id, 39)).toBeNull(); expect(at(s, id, 80)!.n).toBeGreaterThan(0); } });
  it("the same effect twice, and two effects of one kind, do not look the same", () => { const a = addEmitter(base(), "boom-fuel", [500, 500]), b = addEmitter(a.scene, "boom-fuel", [500, 500]), sd = (id: string) => P(b.scene, fxLayers(b.scene, id)!.list[3]).seed; expect(sd(a.id)).not.toBe(sd(b.id)); expect(new Set(FX_LIBRARY.map((q) => q.layers[0].p.seed)).size).toBeGreaterThan(FX_LIBRARY.length * 0.9); });
});
describe("real maps", () => {
  const real = (id: string, f: number, w = base()) => { const r = addEmitter(w, id, [800, 700]), L = fxLayers(r.scene, r.id)!; return L.list.map((q) => at(r.scene, q, f)?.real).filter((q) => !!q) as RealFx[]; };
  it("every map file is in the app, small enough", async () => { const { statSync } = (await import("node:fs" as string)) as { statSync: (p: string) => { size: number } }; for (const k of ["flame", "boom", "smoke", "wisp", "crown", "column", "splat", "gush", "ring", "crack", "split", "glass", "dry", "frost", "flake"]) for (const n of [1, 2]) for (const ab of ["ring", "crack", "split", "glass", "dry", "frost", "flake"].includes(k) ? ["a"] : ["a", "b"]) { const z = statSync(`public/vfx/${k}${n}_${ab}.webp`).size; expect(z, k + n + ab).toBeGreaterThan(50000); expect(z, k + n + ab).toBeLessThan(1200000); } });
  it("every effect gives whole numbers for the graphics card at any moment, light included", () => { for (const q of FX_LIBRARY) { let some = 0; for (const f of [4, 20, 60, 130]) { const L = real(q.id, f); lightReal(L); for (const d of L) { some += d.n; expect(d.data.subarray(0, d.n * REAL).every(Number.isFinite), `${q.id} ${f}`).toBe(true); } } expect(some, q.id).toBeGreaterThan(0); } });
  it("water stands on its spot, plays its simulation once and carries its own settings; it is never hot", () => { const a = real("wa-splash", 3), b = real("wa-splash", 20), c = (L: RealFx[]) => L.find((q) => q.kind === "crown")!; expect(c(a).water!.clear).toBeGreaterThan(0.5); expect(c(b).data[6]).toBeGreaterThan(c(a).data[6] + 10); expect(c(a).data[1]).toBeLessThan(700); expect(c(b).data[1]).toBeCloseTo(c(a).data[1], 0); for (const q of b.filter((w) => w.water)) for (let i = 0; i < q.n; i++) expect(q.data[i * REAL + 12]).toBe(0); expect(real("fire-camp", 40).every((q) => !q.water)).toBe(true); });
  it("lightning runs unbroken from its start to its end, branches, and is the same bolt every time", () => {
    const run = (grow: number, fork: number) => { const o: number[] = []; boltSegs(o, { ax: 100, ay: 0, bx: 160, by: 900, w: 4, I: 1, jag: 0.6, fork, bow: 0, grow, sway: 0, px: 1 }, (i, c) => rnd(7, i, c)); return o; }, a = run(1, 0), n = a.length / 8;
    expect([a[0], a[1]]).toEqual([100, 0]); expect(a[(n - 1) * 8 + 2]).toBeCloseTo(160, 3); expect(a[(n - 1) * 8 + 3]).toBeCloseTo(900, 3); for (let i = 1; i < n; i++) { expect(a[i * 8]).toBe(a[i * 8 - 6]); expect(a[i * 8 + 1]).toBe(a[i * 8 - 5]); }
    expect(run(1, 1).length).toBeGreaterThan(a.length * 1.5); expect(run(0.4, 0).length).toBeLessThan(a.length * 0.45); expect(run(1, 1)).toEqual(run(1, 1));
  });
  it("lightning strikes the object it is told to, also when that object moves", () => {
    const box = makeShape({ type: "rect", w: 100, h: 100 }, 1500, 800, "#ff0000"), r = addEmitter({ ...base(), nodes: { [box.id]: box }, root: [box.id] } as Scene, "zap-arc", [300, 300]), id = fxLayers(r.scene, r.id)!.list[0], s = { ...r.scene, nodes: { ...r.scene.nodes, [id]: setEmit(r.scene.nodes[id], { to: box.id }, { bfork: 0, count: 1 }) } }, end = (q: Scene) => { const d = at(q, id, 30)!.real!; return [d.data[(d.n - 1) * REAL + 2], d.data[(d.n - 1) * REAL + 3]]; };
    expect(end(s)[0]).toBeCloseTo(1500, 0); expect(end(s)[1]).toBeCloseTo(800, 0); expect(end({ ...s, nodes: { ...s.nodes, [box.id]: { ...box, t: { ...box.t, x: 900 } } } })[0]).toBeCloseTo(900, 0); const gone = { ...s, nodes: { ...s.nodes } }; delete gone.nodes[box.id]; expect(at(gone, id, 30)!.real!.n).toBeGreaterThan(3);
  });
  it("debris: solid pieces keep a true turn, throw a shadow on their ground, come to rest there and do not look alike", () => {
    const s = (f: number) => real("de-wood", f).find((q) => q.kind === "wood")!, pcs = (d: RealFx) => [...Array(d.n)].map((_, i) => [...d.data.subarray(i * REAL, i * REAL + REAL)]), dot = (a: number[], i: number, j: number) => a[i] * a[j] + a[i + 1] * a[j + 1] + a[i + 2] * a[j + 2];
    for (const f of [3, 12, 70]) { const all = pcs(s(f)), body = all.filter((a) => a[3] === 0), sh = all.filter((a) => a[3] === 1); expect(body.length).toBe(34); expect(sh.length).toBeGreaterThan(8); for (const a of body) { for (const i of [4, 8, 12]) expect(dot(a, i, i)).toBeCloseTo(1, 4); expect(dot(a, 4, 8)).toBeCloseTo(0, 4); expect(dot(a, 4, 12)).toBeCloseTo(0, 4); } expect(new Set(body.map((a) => a[7].toFixed(4))).size).toBe(34); }
    const y = (f: number) => pcs(s(f)).filter((a) => a[3] === 0).map((a) => a[1]); expect(Math.min(...y(10))).toBeLessThan(560); expect(Math.min(...y(72))).toBeGreaterThan(640); expect(Math.max(...y(72))).toBeLessThan(810);
  });
  it("a shockwave runs outward fast, then slower; the one that pulls in runs inward", () => { const w = (id: string, f: number) => real(id, f).find((q) => q.kind === "wave")!.data[2]; const a = w("sh-air", 2), b = w("sh-air", 5), c = w("sh-air", 8); expect(b).toBeGreaterThan(a); expect(b - a).toBeGreaterThan(c - b); expect(w("sh-implode", 12)).toBeLessThan(w("sh-implode", 3)); });
  it("a cut runs from its start to its end, then its tail follows; the sparks lie on its way", () => {
    const c = (f: number) => real("sl-sword", f).filter((q) => q.kind === "slash")[1], a = c(1), b = c(2), d = c(9); expect(a.slash!.arc).toBeCloseTo((172 * Math.PI) / 180, 4); expect(b.data[6]).toBeGreaterThan(a.data[6]); expect(d.data[6]).toBe(1); expect(a.data[16]).toBe(0); expect(d.data[16]).toBeGreaterThan(0.3); expect(real("sl-up", 2).find((q) => q.kind === "slash")!.data[7]).toBe(1);
    const r = addEmitter(base(), "sl-ice", [800, 700]), L = fxLayers(r.scene, r.id)!, id = L.list.find((q) => P(r.scene, q).real === "ice")!, s = { ...r.scene, nodes: { ...r.scene.nodes, [id]: setEmit(r.scene.nodes[id], {}, { speed: 0, grav: 0 }) } }, q = snapAt(s, id, 6)!; expect(q.n).toBeGreaterThan(5); for (let i = 0; i < q.n; i++) expect(Math.abs(Math.hypot(q.s[i * 20 + 2] - 800, q.s[i * 20 + 3] - 700) - 312)).toBeLessThan(6);
  });
  it("leaves keep a true turn in space, and a whirl goes round its middle", () => {
    const L = real("na-whirl", 40).filter((q) => q.sheet), d = L[0].data, dot = (o: number, i: number, j: number) => d[o + i] * d[o + j] + d[o + i + 1] * d[o + j + 1] + d[o + i + 2] * d[o + j + 2]; let left = 0, right = 0; for (let i = 0; i < L[0].n; i++) { const o = i * REAL; if (d[o + 3] === 1) continue; expect(dot(o, 4, 4)).toBeCloseTo(1, 4); expect(dot(o, 4, 12)).toBeCloseTo(0, 4); if (d[o] < 800) left++; else right++; } expect(left).toBeGreaterThan(3); expect(right).toBeGreaterThan(3);
  });
  it("a plant grows from its root, piece on piece, and is the same plant every time; leaves and flowers lie in front of the stems", () => {
    const run = (grow: number) => { const S: number[] = [], L: number[] = [], F: number[] = []; plantSegs(S, L, F, { x: 100, y: 900, a: -Math.PI / 2, len: 300, w: 9, curl: 0.3, fork: 0, leaves: 0.8, leaf: 40, flowers: 1, thorns: 0, up: 0.3, grow, sway: 0, at: 0, c: [[0, 1, 0], [0, 1, 0], [1, 0, 0]], vary: 0.4 }, (i, c) => rnd(3, i, c)); return { S, L, F }; }, a = run(450), b = run(100); expect([a.S[0], a.S[1]]).toEqual([100, 900]); for (let i = 1; i < a.S.length / 12; i++) { expect(a.S[i * 12]).toBeCloseTo(a.S[i * 12 - 10], 6); expect(a.S[i * 12 + 1]).toBeCloseTo(a.S[i * 12 - 9], 6); }
    expect(a.S[a.S.length - 9]).toBeLessThan(720); expect(b.S.length).toBeLessThan(a.S.length * 0.5); expect(b.F.length).toBe(0); expect(a.F.length).toBe(12); expect(a.L.length).toBeGreaterThan(60); expect(run(450)).toEqual(a); const k = (f: number) => { const q = real("na-flowers", f)[1]; return [...Array(q.n)].map((_, i) => q.data[i * REAL + 6]); }; expect(k(10).includes(2)).toBe(false); const l = k(70); expect(l.includes(2)).toBe(true); expect(l.lastIndexOf(1)).toBeLessThan(9000);
  });
  it("an ice crystal comes out of the ground and stays cut off at it; an icicle hangs down", () => { const c = (id: string, f: number) => real(id, f).find((q) => q.kind === "spike")!, up = c("ic-crystal", 40), low = c("ic-crystal", 1); for (let i = 0; i < up.n; i++) { const o = i * REAL; expect(up.data[o + 1]).toBeLessThan(700); expect(up.data[o + 22]).toBeGreaterThan(690); expect(up.data[o + 22]).toBeLessThan(712); } expect(low.data[1]).toBeGreaterThan(up.data[1]); const h = c("ic-icicles", 20); expect(h.data[1]).toBeGreaterThan(155); expect(h.data[23]).toBe(-1); expect(real("ic-freeze", 60).find((q) => q.kind === "frost")!.data[6]).toBe(63); });
  it("fire tails fly with their burning stones", () => { const L = real("de-meteor", 40), r = L.find((q) => q.kind === "rock")!, t = L.find((q) => q.kind === "flame")!; expect(t.n).toBe(r.n); });
  it("a crack runs out from the hit and then stays open", () => { const p = (f: number) => real("cr-ground", f).find((q) => q.kind === "crack")!.data[6]; expect(p(1)).toBeGreaterThan(0); expect(p(3)).toBeGreaterThan(p(1)); expect(p(20)).toBe(63); expect(p(60)).toBe(63); });
  it("a fire ball starts hot, cools, and turns from light into smoke", () => { const mean = (f: number, i: number) => { const d = real("boom-small", f)[0]; let m = 0; for (let k = 0; k < d.n; k++) m += d.data[k * REAL + i] / d.n; return m; }; expect(mean(3, 12)).toBeGreaterThan(mean(20, 12) * 1.3); expect(mean(1, 15)).toBeGreaterThan(mean(20, 15)); expect(mean(20, 18)).toBeGreaterThan(mean(3, 18)); });
  it("they are not copies: size, turn, map, colour and heat differ from one to the next", () => { const d = real("boom-fuel", 14).find((q) => q.kind === "boom")!; for (const i of [2, 3, 6, 8, 12, 18]) expect(new Set([...Array(d.n)].map((_, k) => d.data[k * REAL + i].toFixed(4))).size, "value " + i).toBeGreaterThan(d.n * 0.7); });
  it("smoke in front of the light throws shade on what is behind it", () => { const L = real("smoke-black", 60); lightReal(L); const d = L[0], v = [...Array(d.n)].map((_, k) => d.data[k * REAL + 13]); expect(Math.min(...v)).toBeLessThan(0.75); expect(Math.max(...v)).toBeGreaterThan(Math.min(...v) + 0.1); });
  it("a trail on something that moves stays behind it, whichever way it goes", () => { const r = addEmitter(base(), "trail-smoke", [400, 500]), id = fxLayers(r.scene, r.id)!.list[0], go = (dx: number) => { const s: Scene = { ...r.scene, anim: { fps: 24, frames: 240, tracks: { [r.id]: { "t.x": [{ f: 0, v: 400 }, { f: 100, v: 400 + dx }].map((k) => ({ ...k, i: "linear" as const, o: "linear" as const })) } } } }, d = at(s, id, 60)!.real!; let m = 0; for (let k = 0; k < d.n; k++) m += d.data[k * REAL] / d.n; return m - (400 + dx * 0.6); }; expect(go(2000)).toBeLessThan(-40); expect(go(-2000)).toBeGreaterThan(40); });
});
describe("Match scene", () => {
  const gen = (asset: string, colors: string[], x: number, y: number, opts = {}) => ({ id: asset, kind: "group", name: asset, parent: null, visible: true, locked: false, opacity: 1, depth: 0.04, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [asset + "1"], gen: { asset, colors, opts }, _c: { ...makeShape({ type: "ellipse", rx: 50, ry: 50 }, x, y, colors[0]), id: asset + "1", parent: asset } }) as unknown as Scene["nodes"][string] & { _c: ShapeNode };
  const world = (sky: string[], moon: Scene["nodes"][string] & { _c: ShapeNode }): Scene => { const k = gen("sky", sky, 0, 0); return { ...base(), nodes: { sky: k, sky1: k._c, moon, moon1: moon._c }, root: ["sky", "moon"] }; };
  const day = world(["#2f6fd0", "#78b0ea", "#d4ebf8"], gen("moon", ["#fffbea", "#ffe2a0", "#ffeeb0"], 1600, 200, { sun: true })), night = world(["#0b1430", "#14244f", "#1f3a73"], gen("moon", ["#e8eefc", "#c0cce8", "#dfe8ff"], 300, 150));
  const layers = (s: Scene, id: string, f: number) => { const r = addEmitter(s, id, [960, 800]), L = fxLayers(r.scene, r.id)!; return L.list.map((q) => at(r.scene, q, f)?.real).filter((q) => !!q) as RealFx[]; };
  it("the light comes from where the sun or moon stands; night is darker and bluer than day", () => {
    const D = sceneLight(day, null), N = sceneLight(night, null); expect(keyDir(D, 960, 800)![0]).toBeGreaterThan(0.5); expect(keyDir(N, 960, 800)![0]).toBeLessThan(-0.5); expect(keyDir(D, 960, 800)![1]).toBeLessThan(0); expect(N.keyK).toBeLessThan(D.keyK * 0.7); expect(N.skyK).toBeLessThan(D.skyK); expect(N.key[2]).toBeGreaterThan(N.key[0]); expect(D.day).toBeGreaterThan(0.8); expect(N.day).toBeLessThan(0.2);
    const k = sceneLight({ ...day, lights: [{ id: "k", type: "sun", on: true, angle: 180, color: "#ff8040", intensity: 1 }] as unknown as Scene["lights"] }, null); expect(keyDir(k, 0, 0)![0]).toBeCloseTo(-1, 5); expect(k.key[0]).toBeGreaterThan(k.key[2] * 2); expect(keyDir(sceneLight(base(), null), 5, 5)).toBeNull();
  });
  it("fire gives light where it burns, in its own colour; smoke and water give none", () => {
    const L = effectLight(layers(day, "fire-camp", 60), 2.5, 1)!; expect(Math.abs(L.x - 960)).toBeLessThan(90); expect(L.y).toBeGreaterThan(550); expect(L.y).toBeLessThan(830); expect(L.r).toBeGreaterThan(250); expect(L.col[0]).toBeGreaterThan(L.col[2] * 1.8); const b = effectLight(layers(day, "fire-blue", 60), 2.5, 1)!; expect(b.col[2]).toBeGreaterThan(b.col[0]); for (const q of ["smoke-chimney", "wa-splash", "na-flowers"]) expect(effectLight(layers(day, q, 20), 1, 1), q).toBeNull(); expect(effectLight(layers(day, "fire-camp", 60), 2.5, 1)).toEqual(L);
  });
  it("on: painted and lit by the scene; off for the scene or for one effect: exactly as it was made", () => {
    const I: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0], N = sceneLight(night, null), a = layers(night, "smoke-chimney", 60), was = a.map((q) => [q.toon, q.ldir]), e = envFor(matchOf(night), {}, N, a, I, []); expect(e.paint).toBe(MATCH_DEF.paint); expect(a[0].toon).toBeCloseTo(MATCH_DEF.paint, 5); expect(Math.cos((a[0].ldir * Math.PI) / 180)).toBeLessThan(-0.4); expect(e.key[0]).toBeLessThan(0.9);
    for (const [m, own] of [[{ ...matchOf(night), on: false }, {}], [matchOf(night), { off: true }]] as const) { const b = layers(night, "smoke-chimney", 60); expect(envFor(m, own, N, b, I, [])).toEqual(PLAIN); expect(b.map((q) => [q.toon, q.ldir])).toEqual(was); }
    const c = layers(night, "smoke-chimney", 60); expect(envFor(matchOf(night), { paint: 0.2 }, N, c, I, []).paint).toBe(0.2);
  });
  it("a sunset sun is warm, a noon sun nearly white; thin fog stays soft, thick smoke is painted", () => {
    const low = world(["#3d5fae", "#e98f6c", "#ffcf8c"], gen("moon", ["#fff4cc", "#ffc867", "#ffd890"], 1600, 300, { sun: true })), D = sceneLight(day, null), W = sceneLight(low, null); expect(D.key[2]).toBeGreaterThan(0.85); expect(W.key[2]).toBeLessThan(0.75); expect(W.key[0]).toBeGreaterThan(W.key[2] * 1.3); expect(W.day).toBeLessThan(D.day);
    const toon = (id: string) => { const L = layers(day, id, 60); envFor(matchOf(day), {}, D, L, [1, 0, 0, 1, 0, 0], []); return L[0].toon; }; expect(toon("fog-ground")).toBeLessThan(0.1); expect(toon("fog-thick")).toBeLessThan(0.3); expect(toon("smoke-black")).toBeCloseTo(MATCH_DEF.paint, 5);
  });
  it("is kept in the file, for the scene and for one effect", () => {
    const r = addEmitter({ ...base(), fxMatch: { paint: 0.3 } }, "fire-camp", [500, 500]), top = fxLayers(r.scene, r.id)!.top, s = { ...r.scene, nodes: { ...r.scene.nodes, [top]: setOwn(r.scene.nodes[top], { cast: 2 }) } }, d = fromJSON(toJSON({ ...newDoc("x"), scene: s })).doc.scene; expect(matchOf(d)).toEqual({ ...MATCH_DEF, paint: 0.3 }); expect(ownOf(d.nodes[top]).cast).toBe(2); expect(ownOf(setOwn(s.nodes[top], { cast: undefined }))).toEqual({});
  });
});
