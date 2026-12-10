// Cartoon Animator's Spring templates (Props › _Spring › Template, owner 2026-12-09: "with Spring templates"): 14 ready rigs - bones made
// in the Bone Editor and put in a spring group with a fitting preset. Drop one in, drag it (or its Null) and it springs; "Use my art"
// puts your own drawing in place of its sprite (the butterfly wings in the tutorial). _Dummy = the same rig hanging from a root bone that
// does not spring (turn / move the whole thing by it, the rest follows).
import type { GroupNode, Id, Scene, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";
import { newMod } from "./mods";
import { newAnim } from "./anim";
import { GROUP_COLORS, springOf, type FBone, type SpringGroup } from "./freeBones";

type P = [number, number];
export interface SpringTemplate { id: string; name: string; preset: string; chains: P[][]; dummy?: boolean; disc?: number; tip?: "arrow" | "ball"; note: string; pins?: P[] }      // tip: an arrowhead / a weight on the end of the first chain
// chains: each a list of points, root first (a chain starting on another chain's point hangs from that bone); units: a ~200 box round 0,0
const up = (x: number, y0: number, y1: number, n: number): P[] => Array.from({ length: n + 1 }, (_, i) => [x, y0 + ((y1 - y0) * i) / n] as P);
const ray = (a: number, r0: number, r1: number, n: number, c: P = [0, 0]): P[] => Array.from({ length: n + 1 }, (_, i) => { const r = r0 + ((r1 - r0) * i) / n; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] as P; });
const D = Math.PI / 180;
const BASE: SpringTemplate[] = [
  { id: "arrow", name: "Arrow", preset: "default", tip: "arrow", chains: [up(0, 90, -90, 4)], note: "one strand standing up (an antenna, a plant, a tail)" },
  { id: "ttype", name: "T Type", preset: "default", chains: [up(0, 90, -20, 2), [[0, -20], [-35, -25], [-70, -35], [-100, -50]], [[0, -20], [35, -25], [70, -35], [100, -50]]], note: "a stem with two arms (a sign, a bird's wings)" },
  { id: "xtype", name: "X Type", preset: "rubbery", chains: [45, 135, 225, 315].map((a) => ray(a * D, 0, 100, 3)), note: "four arms from the middle (a starfish, a pinwheel)" },
  { id: "trident", name: "Trident", preset: "fast", chains: [up(0, 90, 10, 2), [[0, 10], [-40, -10], [-55, -50], [-60, -90]], up(0, 10, -95, 3), [[0, 10], [40, -10], [55, -50], [60, -90]]], note: "a stem with three prongs (a crown, a plant, fingers)" },
  { id: "utype", name: "U Type", preset: "slow", chains: [[[0, 80], [-40, 70], [-70, 30], [-80, -20], [-80, -80]], [[0, 80], [40, 70], [70, 30], [80, -20], [80, -80]]], note: "two arms rising from the bottom (a horseshoe, ears, a jelly)" },
  { id: "ztype", name: "Z Type", preset: "stretchy", chains: [[[-90, -80], [0, -80], [80, -80], [0, 0], [-80, 80], [0, 80], [90, 80]]], note: "a zigzag chain (a spring, lightning, a snake)" },
  { id: "round", name: "Round", preset: "squashy", disc: 45, chains: [0, 60, 120, 180, 240, 300].map((a) => ray((a - 90) * D, 40, 100, 2)), note: "a round body with petals / rays (a flower, a sun, a splash)" },
  { id: "multi", name: "Multiple Pieces", preset: "default", chains: [-60, 0, 60].map((x) => up(x, 90, -90, 3)), note: "separate strands side by side (grass, hair strands, tentacles)" },
  { id: "multisoft", name: "Multiple Pieces_Soft", preset: "smooth", chains: [-60, 0, 60].map((x) => up(x, 90, -90, 3)), note: "the same strands, soft and slow (seaweed, ribbons)" },
  { id: "overlap", name: "Overlapping", preset: "default", chains: [[[0, 90], [-20, 30], [-30, -30], [-30, -90]], [[0, 90], [10, 40], [30, -20], [50, -80]], [[0, 90], [25, 50], [60, 10], [95, -30]]], note: "strands that cross and overlap (feathers, leaves, a fan)" },
  { id: "hanging", name: "Hanging", preset: "weighted", tip: "ball", chains: [up(0, -100, 100, 4)], note: "hangs from the top and swings (a lamp, a chain, a rope)" },
];
// the 14 in CTA's order: 01 Arrow, 02 Arrow_Dummy, 03 T Type, 04 T Type_Dummy, 05 X Type, 06 X Type_Dummy, 07 Trident ... 14 Hanging
export const SPRING_TEMPLATES: SpringTemplate[] = (() => {
  const out: SpringTemplate[] = [], by = (id: string) => BASE.find((t) => t.id === id)!;
  for (const id of ["arrow", "ttype", "xtype"]) { const t = by(id); out.push(t, { ...t, id: t.id + "_dummy", name: t.name + "_Dummy", dummy: true, note: t.note + "; turn the whole thing by its root bone (it does not spring)" }); }
  for (const id of ["trident", "utype", "ztype", "round", "multi", "multisoft", "overlap", "hanging"]) out.push(by(id));
  return out.map((t, i) => ({ ...t, name: String(i + 1).padStart(2, "0") + "_" + t.name }));
})();

// the bones of a template: each chain a run of connected bones; a chain whose first point is another chain's joint hangs from that bone
export function templateBones(t: SpringTemplate): { bones: FBone[]; spring: string[] } {
  const bones: FBone[] = [], spring: string[] = [], at = (p: P) => bones.find((b) => Math.hypot(b.t[0] - p[0], b.t[1] - p[1]) < 1e-6);
  let root: string | null = null;
  if (t.dummy) { const p0 = t.chains[0][0], b: FBone = { id: "bd" + uid("").slice(-5), n: "Dummy", par: null, h: [p0[0], p0[1] + 40], t: [p0[0], p0[1]] }; bones.push(b); root = b.id; }      // below the root: the bone that does not spring
  t.chains.forEach((c, ci) => {
    let par: string | null = at(c[0])?.id ?? (root && Math.hypot(c[0][0] - t.chains[0][0][0], c[0][1] - t.chains[0][0][1]) < 1e-6 ? root : null);
    for (let i = 1; i < c.length; i++) { const b: FBone = { id: "b" + uid("").slice(-6) + ci + i, n: `Bone ${ci + 1}-${i}`, par, h: [...c[i - 1]] as P, t: [...c[i]] as P }; bones.push(b); spring.push(b.id); par = b.id; }
  });
  return { bones, spring };
}
const pathOf = (t: SpringTemplate) => t.chains.map((c) => "M " + c.map((p) => p.map((v) => Math.round(v * 10) / 10).join(" ")).join(" L ")).join(" ");
const shape = (name: string, d: string, color: string, w: number, fill: string | null = null): ShapeNode => ({ id: uid("s"), kind: "shape", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: fill ? { type: "solid", color: fill } : null, stroke: { color, width: w } });
// the tip of the first chain: an arrowhead (a triangle along its last bone) or a weight (a ball)
function tipOf(t: SpringTemplate): { d: string } | { c: P; r: number } | null {
  if (!t.tip) return null; const c = t.chains[0], E = c[c.length - 1], A = c[c.length - 2], L = Math.hypot(E[0] - A[0], E[1] - A[1]) || 1, ux = (E[0] - A[0]) / L, uy = (E[1] - A[1]) / L;
  if (t.tip === "ball") return { c: E, r: 26 };
  const q = (a: number, b: number) => `${Math.round((E[0] + ux * a - uy * b) * 10) / 10} ${Math.round((E[1] + uy * a + ux * b) * 10) / 10}`;
  return { d: `M ${q(28, 0)} L ${q(-14, 26)} L ${q(-14, -26)} Z` };
}
const disc = (r: number, color: string): ShapeNode => ({ id: uid("s"), kind: "shape", name: "Disc", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: r, ry: r }, fill: { type: "solid", color }, stroke: { color: "#2a2f3a", width: 5 } });

// add a template at (x, y): a group (the rig's target) holding its sprite; the bones modifier with one spring group "Default"
// P3 step 4: art = the sprite's shapes instead of the white strands (the Spring Library's samples); pins = free pins holding a part still
export function addSpringTemplate(sc: Scene, t: SpringTemplate, x: number, y: number, size = 1, art?: ShapeNode[]): { scene: Scene; id: Id } {
  const gid = uid("g"), sid = uid("g"), d = pathOf(t);
  const outline = shape("Outline", d, "#2a2f3a", 26), body = shape("Body", d, "#ffffff", 18), parts: ShapeNode[] = art ?? [outline, ...(t.disc ? [disc(t.disc, "#ffffff")] : []), body], tp = art ? null : tipOf(t);
  if (tp && "d" in tp) parts.push({ ...shape("Arrowhead", tp.d, "#2a2f3a", 5, "#ffffff") });
  if (tp && "c" in tp) parts.push({ ...disc(tp.r, "#ffffff"), name: "Weight", t: { x: tp.c[0], y: tp.c[1], rot: 0, sx: 1, sy: 1 } });
  const sprite: GroupNode = { id: sid, kind: "group", name: "Sprite", parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], extra: { springSprite: true } };
  const g: GroupNode = { id: gid, kind: "group", name: t.name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: size, sy: size }, children: [], extra: { springTemplate: t.id } };
  let s = addNodes(sc, [g]); s = addNodes(s, [sprite], gid); s = addNodes(s, parts, sid);
  const { bones, spring } = templateBones(t), grp: SpringGroup = { id: "g" + uid("").slice(-6), name: "Default", bones: spring, preset: t.preset, color: GROUP_COLORS[0], ...springOf(t.preset) };
  const m = newMod("bones", [gid]); m.p = { ...m.p, bones: JSON.stringify(bones), pins: JSON.stringify(t.pins ?? []), spr: JSON.stringify([grp]) };
  return { scene: { ...s, anim: s.anim ?? newAnim(), mods: [...(s.mods ?? []), m] }, id: gid };
}
const tipSvg = (t: SpringTemplate, tr: (p: P) => string) => { const tp = tipOf(t); if (!tp) return ""; if ("c" in tp) { const [x, y] = tr(tp.c).split(" "); return `<circle cx="${x}" cy="${y}" r="${tp.r * 0.38}" fill="#fff" stroke="#2a2f3a" stroke-width="2"/>`; }
  return `<path d="${tp.d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => tr([+a, +b]))}" fill="#fff" stroke="#2a2f3a" stroke-width="2" stroke-linejoin="round"/>`; };
// a small picture of a template (the panel's thumbnails): its strands as an SVG path in a 0..100 box
export function templateSvg(t: SpringTemplate): string {
  const tr = (p: P) => `${50 + p[0] * 0.38} ${50 + p[1] * 0.38}`, d = t.chains.map((c) => "M " + c.map(tr).join(" L ")).join(" ");
  const dummy = t.dummy ? `<path d="M ${tr(t.chains[0][0])} L ${tr([t.chains[0][0][0], t.chains[0][0][1] + 40])}" stroke="#8a93a6" stroke-width="5" stroke-dasharray="4 3"/>` : "";
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${dummy}<path d="${d}" fill="none" stroke="#2a2f3a" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>${t.disc ? `<circle cx="50" cy="50" r="${t.disc * 0.38}" fill="#fff" stroke="#2a2f3a" stroke-width="2"/>` : ""}<path d="${d}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>${tipSvg(t, tr)}</svg>`;
}
