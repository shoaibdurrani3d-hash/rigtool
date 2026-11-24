// Generators: a group node holding a GenSpec; its children are made from the spec (same spec + seed = same result, always).
// Area mode places items with blue noise (far = smaller, denser, hazier via depth), brush / single modes use a point list.
// Each generator builds a small set of VARIANTS and reuses them (flip / scale per item): few unique bitmaps = fast, small GPU memory.
// Regenerate keeps locked items; reroll = a new seed; bake = turn the items into ordinary shapes.
import { uid } from "../core/doc";
import type { AssetId, GenSpec, GroupNode, Id, Motion, Scene, SceneNode, ShapeNode } from "../core/types";
import { ASSETS, type Item, type Part } from "./assets";
import { clamp, fbm2, lerp, poisson, range, rng } from "./rand";

export interface Inst { x: number; y: number; s: number; flip: number; variant: number; depth: number; gi: number; layer: number; persp: number }
export const MAX_ITEMS = 2500;

export const variantCount = (spec: GenSpec) => (ASSETS[spec.asset].kind === "layer" ? 1 : Math.round(3 + clamp(spec.variation) * 13));
const cache = new Map<string, Item>();
export function buildVariant(spec: GenSpec, v: number, w = 0, h = 0, layer = 0, layers = 1): Item {
  const key = JSON.stringify([spec.asset, spec.seed, v, spec.size, spec.colors, spec.opts, w, h, layer, layers]);
  let it = cache.get(key);
  if (!it) {
    if (cache.size > 600) cache.clear();
    it = ASSETS[spec.asset].build(rng(spec.seed * 7919 + v * 104729 + layer * 31), { size: spec.size, w, h, colors: spec.colors, opts: spec.opts ?? {}, layer, layers });
    cache.set(key, it);
  }
  return it;
}

// where the items go (sorted back to front)
export function instances(spec: GenSpec, skip: Set<number> = new Set(), avoid: [number, number][] = []): Inst[] {
  const meta = ASSETS[spec.asset], V = variantCount(spec), out: Inst[] = [], vr = clamp(spec.variation);
  const dF = spec.depthFar ?? meta.depth ?? 1, dN = spec.depthNear ?? meta.depth ?? 1;
  let next = 0;
  const giNext = () => { while (skip.has(next)) next++; return next++; };
  if (meta.kind === "layer") {
    const a = spec.area ?? { x0: 0, y0: 0, x1: 1920, y1: 1080 }, n = Math.max(1, Math.min(4, Number(spec.opts?.layers ?? 1)));
    for (let k = 0; k < n; k++) { const t = n > 1 ? k / (n - 1) : 1; out.push({ x: a.x0, y: a.y1, s: 1, flip: 1, variant: 0, depth: lerp(dF, dN, t), gi: k, layer: k, persp: 1 }); }
    return out;
  }
  if (spec.mode === "area" && spec.area) {
    const a = spec.area, x0 = Math.min(a.x0, a.x1), x1 = Math.max(a.x0, a.x1), y0 = Math.min(a.y0, a.y1), y1 = Math.max(a.y0, a.y1);
    const r = rng(spec.seed * 31 + 7), persp = meta.flat ? 1 : Number(spec.opts?.persp ?? 0.5), dens = Math.max(0.002, spec.density ?? meta.density);
    const rNear = Math.sqrt(7000 / dens), ty = (y: number) => (y1 > y0 ? (y - y0) / (y1 - y0) : 1), sAt = (y: number) => lerp(persp, 1, ty(y));
    const cl = clamp(spec.cluster ?? 0), clS = rNear * 3.5;
    const pts = poisson(r, x0, y0, x1, y1, (_x, y) => rNear * sAt(y), MAX_ITEMS * 2);
    for (const [x, y] of pts) {
      if (cl > 0 && fbm2(x / clS, y / clS, spec.seed) < 0.3 + cl * 0.32) continue;      // clearings
      if (avoid.some(([ax, ay]) => Math.hypot(ax - x, ay - y) < rNear * sAt(y) * 0.7)) continue;
      const pr = rng(Math.floor(x * 13 + y * 7) ^ spec.seed);
      out.push({ x, y, s: sAt(y) * (1 + (pr() * 2 - 1) * 0.3 * vr), flip: meta.flip !== false && pr() < 0.5 ? -1 : 1, variant: Math.floor(pr() * V), depth: lerp(dF, dN, ty(y)), gi: 0, layer: 0, persp: sAt(y) });
      if (out.length >= MAX_ITEMS) break;
    }
  } else {
    for (const [pi, p] of (spec.points ?? []).entries()) {
      const pr = rng(p.seed ^ (spec.seed * 2654435761));
      out.push({ x: p.x, y: p.y, s: p.s * (1 + (pr() * 2 - 1) * 0.25 * vr), flip: meta.flip !== false && pr() < 0.5 ? -1 : 1, variant: Math.floor(pr() * V), depth: dN, gi: pi, layer: 0, persp: 1 });
    }
  }
  out.sort((p, q) => p.y - q.y);
  if (spec.mode === "area") for (const it of out) it.gi = giNext();
  return out.filter((it) => !skip.has(it.gi) || spec.mode === "area");
}

// one instance -> its part shapes (children of the generator group gid)
function motionFor(m: Motion | null | undefined, part: Part, item: Item, inst: Inst, gi: number, seed: number): Motion[] | undefined {
  if (!m || part.move === false) return undefined;
  const ps = part.s ?? 1;
  if (m.type === "sway") return [{ ...m, root: -(part.y ?? 0) / ps, h: item.h / ps }];
  if (m.type === "drift") return [{ type: "drift", speed: m.speed * (0.35 + 0.65 * inst.persp) * (0.8 + 0.4 * rng(gi * 977 + seed)()) }];
  if (m.type === "twinkle") { const r = rng(gi * 131 + seed); return [{ type: "twinkle", amount: m.amount * range(r, 0.4, 1), speed: m.speed * range(r, 0.5, 1.6) }]; }
  return [m];
}
// ids = (item index : part index) -> id of the previous build: kept so the selection survives a reroll and the renderer shows the old bitmap until the new one is ready
export function nodesFor(spec: GenSpec, gid: Id, inst: Inst, ids?: Map<string, Id>): ShapeNode[] {
  const meta = ASSETS[spec.asset], a = spec.area ?? { x0: 0, y0: 0, x1: 1920, y1: 1080 };
  const item = meta.kind === "layer" ? buildVariant(spec, 0, Math.abs(a.x1 - a.x0), Math.abs(a.y1 - a.y0), inst.layer, Math.max(1, Number(spec.opts?.layers ?? 1))) : buildVariant(spec, inst.variant);
  return item.parts.map((p, k) => {
    const ps = p.s ?? 1, fx = inst.flip;
    return { id: ids?.get(inst.gi + ":" + k) ?? uid("s"), kind: "shape", name: `${meta.label} ${inst.gi + 1} · ${p.name}`, parent: gid, visible: true, locked: false, opacity: p.opacity ?? 1, depth: inst.depth,
      t: { x: inst.x + inst.s * fx * (p.x ?? 0), y: inst.y + inst.s * (p.y ?? 0), rot: 0, sx: inst.s * fx * ps, sy: inst.s * ps },
      geom: p.geom ?? { type: "path", d: p.d || "M 0 0 Z" }, fill: p.fill, stroke: null, gi: inst.gi,
      ...(p.blend ? { blend: p.blend } : {}), ...(p.glow ? { glow: p.glow } : {}), ...(() => { const mo = motionFor(spec.motion, p, item, inst, inst.gi, spec.seed); return mo ? { motion: mo } : {}; })() } as ShapeNode;
  });
}

export function defaultSpec(asset: AssetId, mode: GenSpec["mode"], colors?: string[], extra: Partial<GenSpec> = {}): GenSpec {
  const m = ASSETS[asset];
  return { asset, mode, seed: Math.floor(Math.random() * 1e6), size: m.size, variation: 0.6, colors: colors ?? [...m.colors], motion: m.motion ? { ...m.motion } : null, density: m.density, cluster: 0, ...extra };
}
const genName = (spec: GenSpec) => `${ASSETS[spec.asset].label}${spec.mode === "area" ? " (area)" : spec.mode === "brush" ? " (brush)" : ""}`;

// the children of a generator, rebuilt (keeps locked items, and the order back to front)
function rebuild(scene: Scene, g: GroupNode, spec: GenSpec): Scene {
  const old = g.children.map((id) => scene.nodes[id]).filter(Boolean) as SceneNode[];
  const lockedGi = new Set(old.filter((n) => n.locked && n.kind === "shape" && n.gi !== undefined).map((n) => (n as ShapeNode).gi!));
  const kept = old.filter((n) => n.kind === "shape" && n.gi !== undefined && lockedGi.has(n.gi));
  const avoid: [number, number][] = [];
  for (const gi of lockedGi) { const p = kept.find((n) => (n as ShapeNode).gi === gi); if (p) avoid.push([p.t.x, p.t.y]); }
  const ids = new Map<string, Id>(), seen = new Map<number, number>();
  for (const n of old) if (n.kind === "shape" && n.gi !== undefined && !lockedGi.has(n.gi)) { const k = seen.get(n.gi) ?? 0; seen.set(n.gi, k + 1); ids.set(n.gi + ":" + k, n.id); }
  const made: { y: number; nodes: SceneNode[] }[] = instances(spec, lockedGi, spec.mode === "area" ? avoid : []).filter((it) => !lockedGi.has(it.gi)).map((it) => ({ y: it.y, nodes: nodesFor(spec, g.id, it, ids) }));
  for (const gi of lockedGi) { const ns = kept.filter((n) => (n as ShapeNode).gi === gi); if (ns.length) made.push({ y: ns[0].t.y, nodes: ns }); }
  if (ASSETS[spec.asset].kind !== "layer") made.sort((a, b) => a.y - b.y);
  const nodes: Record<Id, SceneNode> = {};
  for (const [id, n] of Object.entries(scene.nodes)) if (n.parent !== g.id || lockedGi.has((n as ShapeNode).gi ?? -1)) nodes[id] = n;
  const children: Id[] = [];
  for (const m of made) for (const n of m.nodes) { nodes[n.id] = n; children.push(n.id); }
  nodes[g.id] = { ...g, gen: spec, children };
  return { ...scene, nodes };
}

export function addGenerator(scene: Scene, spec: GenSpec, name?: string, index?: number): { scene: Scene; id: Id } {
  const id = uid("g"), g: GroupNode = { id, kind: "group", name: name ?? genName(spec), parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], gen: spec };
  const root = [...scene.root]; root.splice(index ?? root.length, 0, id);
  return { scene: rebuild({ ...scene, nodes: { ...scene.nodes, [id]: g }, root }, g, spec), id };
}
export function regenerate(scene: Scene, gid: Id, patch: Partial<GenSpec> = {}): Scene {
  const g = scene.nodes[gid];
  if (!g || g.kind !== "group" || !g.gen) return scene;
  return rebuild(scene, g, { ...g.gen, ...patch });
}
export const reroll = (scene: Scene, gid: Id) => regenerate(scene, gid, { seed: Math.floor(Math.random() * 1e6) });
export const generators = (scene: Scene) => Object.values(scene.nodes).filter((n): n is GroupNode => n.kind === "group" && !!n.gen);
export function rerollAll(scene: Scene) { let s = scene; for (const g of generators(scene)) s = reroll(s, g.id); return s; }
// the generator a node belongs to (the group itself or its parent)
export function genOf(scene: Scene, id: Id): GroupNode | null {
  const n = scene.nodes[id];
  if (!n) return null;
  if (n.kind === "group" && n.gen) return n;
  const p = n.parent ? scene.nodes[n.parent] : null;
  return p && p.kind === "group" && p.gen ? p : null;
}
// lock / unlock whole items (every part of each touched item)
export function lockItems(scene: Scene, ids: Id[], lock: boolean): Scene {
  const want = new Set<string>();
  for (const id of ids) { const n = scene.nodes[id]; if (n?.kind === "shape" && n.gi !== undefined && n.parent) want.add(n.parent + ":" + n.gi); }
  const nodes = { ...scene.nodes };
  let changed = false;
  for (const n of Object.values(scene.nodes)) if (n.kind === "shape" && n.gi !== undefined && want.has(n.parent + ":" + n.gi) && n.locked !== lock) { nodes[n.id] = { ...n, locked: lock }; changed = true; }
  return changed ? { ...scene, nodes } : scene;
}
export function unlockAll(scene: Scene, gid: Id): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group") return scene;
  return lockItems(scene, g.children, false);
}
// bake: the items become ordinary shapes in an ordinary group (no more regenerate)
export function bake(scene: Scene, gid: Id): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) return scene;
  const { gen: _g, ...rest } = g;
  return { ...scene, nodes: { ...scene.nodes, [gid]: { ...rest, name: g.name + " (baked)" } } };
}
// add points to a single / brush generator (stable: old items keep their look)
export function addPoints(scene: Scene, gid: Id, pts: { x: number; y: number; s: number }[]): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) return scene;
  return regenerate(scene, gid, { points: [...(g.gen.points ?? []), ...pts.map((p) => ({ ...p, seed: Math.floor(Math.random() * 1e9) }))] });
}
export function newPoints(pts: { x: number; y: number; s: number }[]) { return pts.map((p) => ({ ...p, seed: Math.floor(Math.random() * 1e9) })); }
