// VFX in a scene (F1): which layers an effect is made of, attaching it, forces, saving one of your own and putting it back, the ▶ Demo.
import { MODK, newAnim, type Key } from "./anim";
import { emptyScene, subtree, uid } from "./doc";
import { affApply, worldAff } from "./geom";
import { newMod, type ModType, type Modifier } from "./mods";
import { addEmitter, scaleGeom, scaleP } from "./particlePresets";
import { EM_BY, emitOf, setEmit, type EmitVal } from "./particles";
import { sfxOf } from "./shaderFx";
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";

const pairOf = (n: SceneNode | undefined) => (n?.extra as { fxp?: string } | undefined)?.fxp;
export const isFx = (n: SceneNode | undefined) => !!emitOf(n) || !!sfxOf(n);
// the effect a selected object belongs to: top = what moves as one (the group of a layered effect, or the object itself), list = its layers
export function fxLayers(s: Scene, id: Id | undefined): { top: Id; list: Id[] } | null {
  const n = id ? s.nodes[id] : undefined; if (!n) return null;
  const kids = (g: SceneNode) => (g.kind === "group" ? g.children.filter((c) => isFx(s.nodes[c])) : []);
  const whole = (g: SceneNode | undefined): boolean => g?.kind === "group" && g.children.length > 1 && kids(g).length === g.children.length;
  const all = (g: SceneNode) => { const f = pairOf(g); return f ? s.root.flatMap((r) => { const q = s.nodes[r]; return q && pairOf(q) === f ? kids(q) : []; }) : []; };      // (an aura: a group behind the character and one in front)
  const of = (g: SceneNode) => { const a = all(g); return { top: g.id, list: a.length ? a : kids(g) }; };
  if (whole(n) || (pairOf(n) && kids(n).length)) return of(n);
  if (isFx(n)) { const p = n.parent ? s.nodes[n.parent] : undefined; return p && (whole(p) || pairOf(p)) ? of(p) : { top: n.id, list: [n.id] }; }
  if (n.kind === "group" && kids(n).length) return { top: kids(n)[0], list: kids(n) };      // a link group with an effect in it
  for (let q = n.parent ? s.nodes[n.parent] : undefined; q; q = q.parent ? s.nodes[q.parent] : undefined) if (sfxOf(q)) return { top: q.id, list: [q.id] };      // a part of a character that has an aura
  return null;
}
export const fxNodes = (s: Scene) => Object.values(s.nodes).filter((n): n is ShapeNode => n.visible && (!!emitOf(n) || (!!sfxOf(n)?.hide)));
// the thing an effect stands on: the emitter's own point / line / box when "Comes from" changes
export function zoneGeom(zone: string, g: Geom): Geom {
  if (zone === "line") return g.type === "path" ? g : { type: "path", d: "M -150 0 L 150 0" };
  if (zone === "area") return g.type === "rect" ? g : { type: "rect", w: 400, h: 200 };
  if (zone === "point") return g.type === "ellipse" ? g : { type: "ellipse", rx: 6, ry: 6 };
  return g;
}
export const FORCES: [ModType, string][] = [["gravity", "Gravity"], ["air", "Air flow"], ["drag", "Drag"], ["vortex", "Vortex"], ["attract", "Attractor"], ["buoyancy", "Water"], ["collide", "Ground"], ["path", "Follow a path"]];
// a force on one emitter, starting where it makes sense (a path moves the whole effect)
export function addForce(s: Scene, type: ModType, id: Id, top: Id): Scene {
  const n = s.nodes[id], F = s.frame, [x, y] = affApply(worldAff(s, n, false), 0, 0), m = newMod(type, [type === "path" ? top : id]), p: Modifier["p"] = { ...m.p };
  if (type === "collide") { p.floor = Math.round(Math.max(y + 60, F.h * 0.85)); p.px = Math.round(x); p.walls = false; p.bodies = false; }
  if (type === "buoyancy") p.surface = Math.round(F.h * 0.65);
  if (type === "attract" || type === "vortex") { p.cx = Math.round(x); p.cy = Math.round(y - 200); }
  return { ...s, anim: s.anim ?? newAnim(), mods: [...(s.mods ?? []), { ...m, p, name: `${s.nodes[type === "path" ? top : id].name}: ${m.name}` }] };
}

// ---- the whole effect at once: size, speed, colour, when it starts, how often it comes again ----
export interface FxMaster { size: number; time: number; hue: number }
export const masterOf = (s: Scene, top: Id): FxMaster => ({ size: 1, time: 1, hue: 0, ...((s.nodes[top]?.extra as { fxm?: Partial<FxMaster> } | undefined)?.fxm ?? {}) });
export function turnHue(c: string, deg: number): string {
  const v = parseInt(c.replace("#", "").slice(0, 6), 16) || 0, r = (v >> 16 & 255) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2; if (d < 1e-6) return c;
  const sat = d / (1 - Math.abs(2 * l - 1)), h = ((mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + deg + 720) % 360, k = (1 - Math.abs(2 * l - 1)) * sat, x = k * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - k / 2;
  const q = h < 60 ? [k, x, 0] : h < 120 ? [x, k, 0] : h < 180 ? [0, k, x] : h < 240 ? [0, x, k] : h < 300 ? [x, 0, k] : [k, 0, x]; return "#" + q.map((w) => Math.round(Math.max(0, Math.min(1, w + m)) * 255).toString(16).padStart(2, "0")).join("");
}
const HUES = ["c0", "c1", "c2", "c3", "rc4", "dkc", "lc", "cols", "fc0", "fc1", "fc2"], turnAll = (v: string, deg: number) => v.split(",").map((c) => turnHue(c, deg)).join(",");
// one step of the clock for every layer: k = 2 plays it twice as fast
function timeP(p: Record<string, EmitVal>, k: number, start: number): Record<string, EmitVal> {
  const o = { ...p }, mul = (q: string, w: number, r = 100) => { if (typeof o[q] === "number") o[q] = Math.round((o[q] as number) * w * r) / r; };
  if (o.mode !== "hold") mul("life", 1 / k, 1000); mul("over", 1 / k, 1000); mul("speed", k); mul("rate", k); mul("spin", k); mul("wan", k); mul("wanf", k); mul("wavef", k); mul("damp", k); mul("grav", k * k); mul("twf", k); mul("rflow", k); mul("cool", k); mul("turb", k); mul("turbf", k); if (o.real === "flame") o.pace = Math.round(((o.pace as number | undefined) ?? 1) * k * 100) / 100; o.shv = Math.round(((o.shv as number | undefined) ?? 1) * (o.mode === "hold" ? k : k) * 100) / 100;
  if (Number(o.every) > 0) o.every = Math.max(2, Math.round(Number(o.every) / k)); if (typeof o.start === "number") o.start = Math.round(start + (o.start - start) / k); if (Number(o.stop) > 0) o.stop = Math.max(1, Math.round(start + (Number(o.stop) - start) / k)); return o;
}
export const startOf = (s: Scene, list: Id[]) => Math.min(...list.map((id) => Number(emitOf(s.nodes[id])?.p.start ?? 0)));
export function setMaster(s: Scene, L: { top: Id; list: Id[] }, to: Partial<FxMaster> & { start?: number; every?: number }): Scene {
  const m = masterOf(s, L.top), nodes = { ...s.nodes }, s0 = startOf(s, L.list), ks = to.size !== undefined ? to.size / m.size : 1, kt = to.time !== undefined ? to.time / m.time : 1;
  for (const id of L.list) {
    let n = nodes[id] as ShapeNode; const e = emitOf(n); if (!e) continue; let p = e.p;
    if (ks !== 1) { p = scaleP(p, ks); n = { ...n, geom: scaleGeom(n.geom, ks), t: L.top === id ? n.t : { ...n.t, x: n.t.x * ks, y: n.t.y * ks } }; }
    if (kt !== 1) p = timeP(p, kt, s0);
    if (to.hue !== undefined && p.real) p = { ...Object.fromEntries(["fc0", "fc1", "fc2"].map((q) => [q, EM_BY.get(q)!.def])), ...p } as typeof p;      // fire in its usual colours turns too
    if (to.hue !== undefined) {      // turned from the colours it had, so moving the slider back gives them back exactly
      const x = (n.extra as { fxb?: Record<string, string> } | undefined)?.fxb, now = Object.fromEntries(HUES.filter((q) => typeof p[q] === "string").map((q) => [q, String(p[q])])), same = x && Object.keys(now).every((q) => x[q] && turnAll(x[q], m.hue) === now[q]), base = same ? x : Object.fromEntries(Object.entries(now).map(([q, c]) => [q, turnAll(c, -m.hue)]));
      p = { ...p, ...Object.fromEntries(Object.entries(base).map(([q, c]) => [q, to.hue ? turnAll(c, to.hue) : c])) }; n = { ...n, extra: { ...(n.extra ?? {}), fxb: base } } as ShapeNode;
    }
    if (to.start !== undefined) p = { ...p, start: Math.max(0, Number(p.start ?? 0) + to.start - s0), ...(Number(p.stop) > 0 ? { stop: Math.max(1, Number(p.stop) + to.start - s0) } : {}) };
    if (to.every !== undefined && p.mode === "burst") p = { ...p, every: to.every };
    nodes[id] = { ...n, extra: { ...(n.extra ?? {}), emit: { ...e, p } } } as ShapeNode;
  }
  const { start: _a, every: _b, ...mm } = to, T = nodes[L.top]; nodes[L.top] = { ...T, extra: { ...(T.extra ?? {}), fxm: { ...m, ...mm } } } as SceneNode;
  return { ...s, nodes };
}

// ---- your own effects: the layers, their forces and keys, in one piece of JSON ----
export interface FxPack { nodes: Record<Id, SceneNode>; top: Id; mods: Modifier[]; tracks: Record<string, Record<string, Key[]>>; at: [number, number] }
export function packFx(s: Scene, top: Id): FxPack {
  const ids = subtree(s, top, []), nodes: FxPack["nodes"] = {}, set = new Set(ids), at = affApply(worldAff(s, s.nodes[top], false), 0, 0);
  for (const id of ids) { const n = s.nodes[id], e = emitOf(n); nodes[id] = e ? setEmit(n, { src: undefined, to: undefined, pics: undefined }, ["shape", "cursor"].includes(String(e.p.zone)) ? { zone: "point" } : {}) : n; }      // (what it came from / your own drawings stay in their scene)
  nodes[top] = { ...nodes[top], parent: null, t: { ...nodes[top].t, x: 0, y: 0 } };
  const mods = (s.mods ?? []).filter((m) => m.type !== "path" && m.targets.length > 0 && m.targets.every((t) => set.has(t))), tracks: FxPack["tracks"] = {};
  for (const id of [...ids, ...mods.map((m) => MODK + m.id)]) { const tr = s.anim?.tracks[id]; if (!tr) continue; const keep = Object.fromEntries(Object.entries(tr).filter(([k]) => !(id === top && k.startsWith("t.")))); if (Object.keys(keep).length) tracks[id] = keep; }
  return JSON.parse(JSON.stringify({ nodes, top, mods, tracks, at })) as FxPack;
}
export function unpackFx(s: Scene, q: FxPack, atXY?: [number, number], name?: string): { scene: Scene; id: Id } {
  const [x, y] = atXY ?? q.at, dy = y - q.at[1], dx = x - q.at[0], ids = new Map(Object.keys(q.nodes).map((id) => [id, uid("fx")])), N = { ...s.nodes }, of = (id: Id) => ids.get(id) ?? id, mid = new Map<string, string>();
  for (const [id, n] of Object.entries(q.nodes)) { const c = JSON.parse(JSON.stringify(n)) as SceneNode; c.id = of(id); c.parent = c.parent ? of(c.parent) : null; if (c.kind === "group") c.children = c.children.map(of); if (id === q.top) { c.t = { ...c.t, x, y }; if (name) c.name = name; } N[c.id] = c; }
  const mods = q.mods.map((m, i) => { const nid = uid("m") + i; mid.set(m.id, nid); const p = { ...m.p }; if (typeof p.cx === "number") p.cx += dx; if (typeof p.cy === "number") p.cy += dy; return { ...m, id: nid, targets: m.targets.map(of), p }; });      // a ground keeps its height, a centre goes along
  const A = s.anim ?? newAnim(), tracks = { ...A.tracks }; for (const [id, tr] of Object.entries(q.tracks)) tracks[id.startsWith(MODK) ? MODK + mid.get(id.slice(MODK.length)) : of(id)] = tr;
  return { scene: { ...s, nodes: N, root: [...s.root, of(q.top)], mods: [...(s.mods ?? []), ...mods], anim: { ...A, tracks } }, id: of(q.top) };
}

// ---- ▶ Demo: a wizard's evening - the effects together, one after the other on the timeline ----
export async function fxDemo(): Promise<Scene> {
  const [{ quickScene }, { withMax }] = await Promise.all([import("../gen/quick"), import("../ui/fxThumbs")]); let s: Scene = quickScene("mountains", "night", emptyScene()); const w = s.frame.w, h = s.frame.h;
  s = { ...s, anim: { fps: 24, frames: 316, tracks: {} } };
  const put = (id: string, at?: [number, number], o: { p?: Record<string, EmitVal>; start?: number; every?: number; onto?: Id; size?: number } = {}) => { const r = addEmitter(s, id, at, undefined, o.onto); s = r.scene; const L = fxLayers(s, r.id)!; if (o.size || o.start !== undefined || o.every !== undefined) s = setMaster(s, L, { ...(o.size ? { size: o.size } : {}), ...(o.start !== undefined ? { start: o.start } : {}), ...(o.every !== undefined ? { every: o.every } : {}) }); if (o.p) for (const q of L.list) s = { ...s, nodes: { ...s.nodes, [q]: setEmit(s.nodes[q], {}, o.p) } }; return L; };
  const K = (list: [number, number][]): Key[] => list.map(([f, v]) => ({ f, v, i: "linear", o: "linear" }));
  // at the end a second fire ball falls into the lake (behind everything on the shore)
  const Q = put("trail-fire", [w * 0.72, -h * 0.1], { size: 0.55, start: 134, p: { stop: 149 } }).top; s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [Q]: { "t.x": K([[0, w * 0.72], [134, w * 0.72], [150, w * 0.6], [264, w * 0.6]]), "t.y": K([[0, -h * 0.1], [134, -h * 0.1], [150, h * 0.77], [264, h * 0.77]]) } } } };
  put("wa-dive", [w * 0.6, h * 0.79], { start: 150, every: 0, size: 0.75 }); put("smoke-steam", [w * 0.6, h * 0.78], { start: 156, size: 0.9 });
  put("fog-ground", [w / 2, h * 0.9], { p: { op: 0.2, c0: "#a8b8e0", c1: "#a8b8e0", c2: "#a8b8e0" } }); put("magic-circle", [w * 0.24, h * 0.9], { size: 0.6 }); const c = await withMax(s, w * 0.24, h * 0.9); s = c.scene; put("bo-violet", undefined, { onto: c.id });
  put("fire-camp", [w * 0.4, h * 0.975], { size: 0.62 });
  const T = put("trail-fire", [w * 0.3, h * 0.55], { size: 0.8, start: 40, p: { stop: 57 } }).top;      // a trail that lies along its own flight
  s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [T]: { "t.x": K([[0, w * 0.3], [40, w * 0.3], [58, w * 0.8], [168, w * 1.6]]), "t.y": K([[0, h * 0.55], [40, h * 0.55], [49, h * 0.42], [58, h * 0.78], [168, h * 0.78]]) } } } };
  put("boom-fuel", [w * 0.8, h * 0.88], { start: 58, every: 0, size: 0.8 }); put("fire-ground", [w * 0.8, h * 0.9], { start: 74, size: 0.6 }); put("spark-fireworks", [w * 0.55, h * 0.27], { start: 112, every: 0, size: 0.6 });
  put("cr-lava", [w * 0.385, h * 0.97], { start: 214, every: 0, size: 0.62 }); put("zap-strike", [w * 0.385, h * 0.97], { start: 212, every: 0, size: 0.72 }); put("sh-ground", [w * 0.385, h * 0.97], { start: 215, every: 0, size: 0.6 }); put("de-stone", [w * 0.385, h * 0.97], { start: 215, every: 0, size: 0.75 });
  // Max sends a blade of light over the fire; the hot crack freezes; flowers and fireflies all evening
  put("na-flowers", [w * 0.68, h * 0.985], { start: 88, every: 0, size: 0.6, p: { sunl: 0.4, amb: 0.5 } }); put("na-fireflies", [w * 0.5, h * 0.6], { size: 0.9 });
  put("sl-flying", [w * 0.27, h * 0.7], { start: 186, every: 0, size: 0.62 }); put("ic-nova", [w * 0.385, h * 0.97], { start: 262, every: 0, size: 0.75 });
  return s;
}
// the second demo: drawn areas, depth, grounds, things that burn and fall apart, keys that reach only new particles
export async function fxDemo2(): Promise<Scene> {
  const [{ quickScene }, { withMax, burnArt }, A, B] = await Promise.all([import("../gen/quick"), import("../ui/fxThumbs"), import("./fxArea"), import("./fxBurn")]); let s: Scene = quickScene("mountains", "golden", emptyScene()); const w = s.frame.w, h = s.frame.h; s = { ...s, anim: { fps: 24, frames: 288, tracks: {} } };
  const K = (l: [number, number][]): Key[] => l.map(([f, v]) => ({ f, v, i: "linear", o: "linear" })), track = (id: Id, t: Record<string, Key[]>) => { s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [id]: { ...(s.anim!.tracks[id] ?? {}), ...t } } } }; }, each = (list: Id[], p: Record<string, EmitVal>) => { const nodes = { ...s.nodes }; for (const q of list) nodes[q] = setEmit(nodes[q], {}, p); s = { ...s, nodes }; };
  const put = (id: string, at?: [number, number], onto?: Id, m: Parameters<typeof setMaster>[2] = {}) => { const r = addEmitter(s, id, at, undefined, onto); s = r.scene; const L = fxLayers(s, r.id)!; if (Object.keys(m).length) s = setMaster(s, L, m); return L; };
  const box = (role: "area" | "ground", x0: number, y0: number, x1: number, y1: number) => { const g = A.addGuide(s, role, { type: "path", d: `M ${x0} ${y0} L ${x1} ${y0} L ${x1} ${y1} L ${x0} ${y1} Z` }, 0, 0, 1); s = g.scene; return g.id; }, late = (id: Id, f: number, len: number) => { s = { ...s, nodes: { ...s.nodes, [id]: B.setBurnP(s.nodes[id], { from: f, len }) } }; };
  // rings and small waves only on the lake, smaller toward the far shore
  const lake = box("area", -40, h * 0.742, w + 40, h * 0.838), rings = put("wa-lake", [w / 2, h * 0.79]); s = A.setArea(s, rings.list, { areas: [lake], born: "in", clip: true, soft: 5, far: 0.45 });
  // fire balls out of the distance
  const F = put("dp-fireballs", [w * 0.62, h * 0.12]); each(F.list, { start: 40, stop: 190, pre: 0, dty: h * 0.62, dtx: w * 0.05, de: 0.62 });
  // a blast on the shore: some pieces land on the far bank, small, the others in front
  const far = box("ground", w * 0.52, h * 0.705, w * 0.98, h * 0.735), near = box("ground", -200, h * 0.87, w + 200, h * 1.0); s = { ...s, nodes: { ...s.nodes, [far]: A.setGuide(s.nodes[far], { far: 0.3, share: 0.7, aim: 0.9 }), [near]: A.setGuide(s.nodes[near], { far: 0.8 }) } }; put("de-stone", [w * 0.5, h * 0.88], undefined, { start: 196, every: 0, size: 0.8 }); put("boom-small", [w * 0.5, h * 0.86], undefined, { start: 196, every: 0, size: 0.8 });
  // smoke whose scale has keys: the big puff climbs up through the small ones
  const S2 = put("smoke-chimney", [w * 0.88, h * 0.93], undefined, { size: 0.5 }); track(S2.top, { "t.sx": K([[0, 1], [60, 1], [72, 2.4], [84, 1]]), "t.sy": K([[0, 1], [60, 1], [72, 2.4], [84, 1]]) });
  const L1 = burnArt(s, true, w * 0.2, h * 0.52); s = L1.scene; put("bu-paper", undefined, L1.id); late(L1.id, 14, 92);
  const M = await withMax(s, w * 0.5, h * 0.93); s = M.scene; put("bu-dust", undefined, M.id); late(M.id, 108, 80); return s;
}
