// VFX areas and drawn ground (F1): shapes that are never painted themselves.
//   area   = an effect is born there (inside it or along its edges) and then flies free, as from burning paint; cut off at the edge only when
//            you ask for it (clip: a window, a lake)
//   ground = where falling pieces land: any outline, several of them at different depths (the balcony outside, the floor in the room)
// They are normal shapes in the scene (extra.fxg + isMask), so the Pen, Direct Select, keys, links and the Layers panel all work on them.
import { addNodes, uid } from "./doc";
import { emitOf } from "./particles";
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";

export interface Guide { role: "area" | "ground"; far?: number; bounce?: number; slide?: number; share?: number; aim?: number }      // far = the size of things at its back edge (1 = as big as in front); aim = how much the pieces are thrown toward it
export const GROUND_DEF = { far: 0.7, bounce: 0.35, slide: 0.5, share: 1, aim: 0.6 };
export const guideOf = (n: SceneNode | undefined): Guide | undefined => (n?.extra as { fxg?: Guide } | undefined)?.fxg;
export const setGuide = (n: SceneNode, g: Partial<Guide>): SceneNode => ({ ...n, extra: { ...(n.extra ?? {}), fxg: { ...guideOf(n)!, ...g } } }) as SceneNode;
export const guides = (s: Scene, role?: Guide["role"]): ShapeNode[] => Object.values(s.nodes).filter((n): n is ShapeNode => { const g = guideOf(n); return n.kind === "shape" && !!g && (!role || g.role === role); });
// what one layer does with them (kept on every layer of the effect)
export interface FxArea { areas: Id[]; inv?: boolean; soft?: number; born?: "in" | "edge" | ""; far?: number; noGround?: boolean; clip?: boolean; way?: "" | "out" | "in"; size?: number; dens?: number }      // clip = nothing shows outside; way = it flies straight out of the edge / inwards instead of its own way; size, dens = times what fits the place by itself
export const cutsOff = (a: FxArea | undefined): boolean => !!a?.areas.length && (!!a.clip || !!a.inv || !a.born);      // born in its own place (also files from before): the drawing is its window
export const areaOf = (n: SceneNode | undefined): FxArea | undefined => (n?.extra as { fxa?: FxArea } | undefined)?.fxa;
export const areaNodes = (s: Scene, a: FxArea | undefined): ShapeNode[] => (a?.areas ?? []).map((id) => s.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape" && n.visible);
export function setArea(s: Scene, layers: Id[], p: Partial<FxArea>): Scene {
  const nodes = { ...s.nodes }; for (const id of layers) { const n = nodes[id]; if (!n) continue; const a: FxArea = { ...(areaOf(n) ?? { areas: [] }), ...p }, x = { ...(n.extra ?? {}) } as Record<string, unknown>; if (!a.areas.length && !a.noGround) delete x.fxa; else x.fxa = a; nodes[id] = { ...n, extra: x } as SceneNode; }
  return { ...s, nodes };
}
export function addGuide(s: Scene, role: Guide["role"], geom: Geom, x: number, y: number, depth: number, brush = 0): { scene: Scene; id: Id } {
  const id = uid("s"), k = guides(s, role).length + 1, n: ShapeNode = { id, kind: "shape", name: `${role === "area" ? "Effect area" : "Ground"} ${k}`, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: null, stroke: brush ? { color: "#4dd0ff", width: brush } : null, extra: { isMask: true, fxg: role === "ground" ? { role, ...GROUND_DEF } : { role } } } as ShapeNode;
  return { scene: addNodes(s, [n]), id };
}
// an area that no effect uses any more goes with its effect
export function dropAreas(s: Scene, before: Scene): Scene {
  const uses = (q: Scene) => new Set(Object.values(q.nodes).flatMap((n) => (emitOf(n) ? areaOf(n)?.areas ?? [] : []))), was = uses(before), now = uses(s), gone = [...was].filter((id) => !now.has(id) && s.nodes[id] && guideOf(s.nodes[id])); if (!gone.length) return s;
  const G = new Set(gone); return { ...s, nodes: Object.fromEntries(Object.entries(s.nodes).filter(([id]) => !G.has(id)).map(([id, n]) => [id, n.kind === "group" && n.children.some((c) => G.has(c)) ? { ...n, children: n.children.filter((c) => !G.has(c)) } : n])), root: s.root.filter((id) => !G.has(id)) };
}
// a ground under a place x: its back line and its front line there (null = nothing to stand on)
export function spanAt(loops: ArrayLike<number>[], x: number): [number, number] | null {
  let a = Infinity, b = -Infinity; for (const p of loops) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const x0 = p[j], x1 = p[i]; if (x0 > x === x1 > x) continue; const y = p[j + 1] + ((p[i + 1] - p[j + 1]) * (x - x0)) / (x1 - x0); if (y < a) a = y; if (y > b) b = y; }
  return b >= a ? [a, b] : null;
}
