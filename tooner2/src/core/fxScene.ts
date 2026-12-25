// VFX in a scene (F1): which layers an effect is made of, attaching it, forces, saving one of your own and putting it back, the ▶ Demo.
import { MODK, newAnim, type Key } from "./anim";
import { emptyScene, subtree, uid } from "./doc";
import { affApply, worldAff } from "./geom";
import { newMod, type ModType, type Modifier } from "./mods";
import { addEmitter } from "./particlePresets";
import { emitOf, setEmit, type EmitVal } from "./particles";
import { sfxOf } from "./shaderFx";
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";

export const isFx = (n: SceneNode | undefined) => !!emitOf(n) || !!sfxOf(n);
// the effect a selected object belongs to: top = what moves as one (the group of a layered effect, or the object itself), list = its layers
export function fxLayers(s: Scene, id: Id | undefined): { top: Id; list: Id[] } | null {
  const n = id ? s.nodes[id] : undefined; if (!n) return null;
  const kids = (g: SceneNode) => (g.kind === "group" ? g.children.filter((c) => isFx(s.nodes[c])) : []);
  const whole = (g: SceneNode | undefined): boolean => g?.kind === "group" && g.children.length > 1 && kids(g).length === g.children.length;
  if (whole(n)) return { top: n.id, list: kids(n) };
  if (isFx(n)) { const p = n.parent ? s.nodes[n.parent] : undefined; return p && whole(p) ? { top: p.id, list: kids(p) } : { top: n.id, list: [n.id] }; }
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

// ---- your own effects: the layers, their forces and keys, in one piece of JSON ----
export interface FxPack { nodes: Record<Id, SceneNode>; top: Id; mods: Modifier[]; tracks: Record<string, Record<string, Key[]>>; at: [number, number] }
export function packFx(s: Scene, top: Id): FxPack {
  const ids = subtree(s, top, []), nodes: FxPack["nodes"] = {}, set = new Set(ids), at = affApply(worldAff(s, s.nodes[top], false), 0, 0);
  for (const id of ids) { const n = s.nodes[id], e = emitOf(n); nodes[id] = e ? setEmit(n, { src: undefined, pics: undefined }, ["shape", "cursor"].includes(String(e.p.zone)) ? { zone: "point" } : {}) : n; }      // (what it came from / your own drawings stay in their scene)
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

// ---- ▶ Demo: both systems in one evening scene ----
export async function fxDemo(): Promise<Scene> {
  const { quickScene } = await import("../gen/quick"); let s: Scene = quickScene("mountains", "night", emptyScene());
  s = { ...s, anim: { fps: 24, frames: 144, tracks: {} } };
  const put = (id: string, at?: [number, number], p?: Record<string, EmitVal>) => { const r = addEmitter(s, id, at); s = r.scene; if (p) s = { ...s, nodes: { ...s.nodes, [r.id]: setEmit(s.nodes[r.id], {}, p) } }; return r.id; };
  put("snow"); put("fire", [560, s.frame.h - 110]); put("glowfire", [1380, s.frame.h - 110]);
  // a trail made by its own movement: it flies in an arc, so its speed is low and the tail lies along the flight
  const id = put("comet", [250, 620], { speed: 120, life: 0.75, size: 60, wave: 14 }), K = (list: [number, number][]): Key[] => list.map(([f, v]) => ({ f, v, i: "ease", o: "ease" }));
  s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [id]: { "t.x": K([[0, 250], [72, 1650], [144, 250]]), "t.y": K([[0, 620], [36, 250], [72, 520], [108, 250], [144, 620]]) } } } };
  return s;
}
