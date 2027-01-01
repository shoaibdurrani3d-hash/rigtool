// Pure document operations: every function returns a NEW scene (structural sharing), so undo is just keeping old scenes.
import { FORMAT, VERSION, type Doc, type Geom, type GroupNode, type Id, type Look, type Scene, type SceneNode, type ShapeNode, type Transform } from "./types";
import { dropAreas } from "./fxArea";
import { dropBurns } from "./fxBurn";
import { bindCopy } from "./charParts";
import { affInv, affMul, affOf, worldAff, type Aff } from "./geom";

let seq = 0;
export const uid = (p = "n") => p + Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

export const defaultLook = (): Look => ({
  haze: { color: "#8fb4e8", strength: 0 }, fog: { color: "#c8d8f0", density: 0, top: 0.6, bottom: 1 }, bloom: { strength: 0, threshold: 0.7, radius: 24 },
  rays: { x: 0.75, y: 0.2, color: "#fff2d0", strength: 0, length: 0.6 }, grain: { amount: 0, size: 1.5 }, vignette: 0,
  grade: { exposure: 0, contrast: 0, saturation: 0, tint: "#ffffff", tintAmount: 0 }, kit: "night-flat-grain",
});
export const DEFAULT_PALETTE = ["#0b1430", "#14244f", "#1f3a73", "#2c5596", "#4a7bc0", "#8fb4e8", "#e9f0ff", "#3a2a5e", "#6a4c9c", "#f6c35b", "#ff8a3d", "#2e5e3a", "#1d3b26", "#0d1a12"];
export const emptyScene = (): Scene => ({ frame: { w: 1920, h: 1080, bg: "#1b2a4a" }, nodes: {}, root: [], look: defaultLook(), camera: { x: 0, y: 0, zoom: 1 }, palette: [...DEFAULT_PALETTE], wind: defaultWind() });
export function defaultWind() { return { strength: 0.5, direction: 1, gustSize: 600, gustSpeed: 120 }; }
export const newDoc = (name = "Untitled"): Doc => ({ format: FORMAT, version: VERSION, meta: { name, app: "Tooner 2" }, scene: emptyScene() });

export function makeShape(geom: Geom, x: number, y: number, color: string, name?: string): ShapeNode {
  return { id: uid("s"), kind: "shape", name: name || geom.type[0].toUpperCase() + geom.type.slice(1), parent: null, visible: true, locked: false, opacity: 1, depth: 1,
    t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color }, stroke: null };
}

const childList = (s: Scene, parent: Id | null): Id[] => (parent ? (s.nodes[parent] as { children?: Id[] })?.children ?? [] : s.root);
function withChildren(s: Scene, parent: Id | null, list: Id[], nodes: Record<Id, SceneNode>): Scene {
  if (!parent) return { ...s, nodes, root: list };
  const g = nodes[parent];
  return g && g.kind === "group" ? { ...s, nodes: { ...nodes, [parent]: { ...g, children: list } } } : { ...s, nodes };
}

export function addNodes(s: Scene, add: SceneNode[], parent: Id | null = null, index?: number): Scene {
  const nodes = { ...s.nodes };
  for (const n of add) nodes[n.id] = { ...n, parent };
  const list = [...childList(s, parent)];
  list.splice(index ?? list.length, 0, ...add.map((n) => n.id));
  return withChildren(s, parent, list, nodes);
}

export function updateNodes(s: Scene, ids: Id[], f: (n: SceneNode) => SceneNode): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id of ids) { const n = s.nodes[id]; if (!n) continue; const m = f(n); if (m !== n) { nodes ??= { ...s.nodes }; nodes[id] = m; } }
  return nodes ? { ...s, nodes } : s;
}

/** moved by what is SEEN (scene units): inside a scaled / turned group and under a zoomed camera a node still stays under the pointer */
export const moveBy = (s: Scene, ids: Id[], dx: number, dy: number) => { const free = ids.filter((id) => !isLocked(s, id)); return updateNodes(s, free, (n) => { const m = affMul(worldAff(s, n), affInv(affOf(n.t))), k = m[0] * m[3] - m[1] * m[2], same = Math.abs(k) < 1e-9 || (m[0] === 1 && m[3] === 1 && !m[1] && !m[2]); return { ...n, t: { ...n.t, x: n.t.x + (same ? dx : (m[3] * dx - m[2] * dy) / k), y: n.t.y + (same ? dy : (m[0] * dy - m[1] * dx) / k) } }; }); };

// a node and everything under it
export function subtree(s: Scene, id: Id, out: Id[] = []): Id[] {
  const n = s.nodes[id];
  if (!n) return out;
  out.push(id);
  if (n.kind === "group") for (const c of n.children) subtree(s, c, out);
  return out;
}

// delete from the UI: generated items are remembered as erased by their generator (a reroll does not bring them back),
// and a generator whose last item is deleted goes too (no empty groups left in the outliner)
export function deleteSelection(s: Scene, ids: Id[]): Scene {
  const nodes = { ...s.nodes };
  for (const id of ids) {
    const n = s.nodes[id];
    if (!n || n.kind !== "shape" || n.gi === undefined || !n.parent) continue;
    const g = nodes[n.parent];
    if (g && g.kind === "group" && g.gen) nodes[g.id] = { ...g, gen: { ...g.gen, edits: { ...g.gen.edits, [n.gi]: { ...g.gen.edits?.[n.gi], del: true } } } };
  }
  // what comes off a deleted object (its fire, its ash, its aura) goes with it
  const gone = new Set(ids.flatMap((id) => subtree(s, id))), tied = Object.values(s.nodes).filter((n) => { const e = (n.extra as { emit?: { src?: Id; p?: { zone?: unknown } } } | undefined)?.emit; return !!e?.src && e.p?.zone === "shape" && gone.has(e.src) && !gone.has(n.id); }).map((n) => n.id);
  let out = deleteNodes({ ...s, nodes }, [...ids, ...tied]);
  // generators and characters whose last part went go too (a character's skeleton never stays behind without its art)
  const empty = Object.values(out.nodes).filter((n) => n.kind === "group" && (n.gen || (n.extra as { rig?: unknown } | undefined)?.rig) && !n.children.length).map((n) => n.id);
  if (empty.length) out = deleteNodes(out, empty);
  // an effect whose last layer went: its empty group goes too
  const bare = Object.values(out.nodes).filter((n) => n.kind === "group" && !n.children.length && (s.nodes[n.id] as GroupNode | undefined)?.children.some((c) => (s.nodes[c]?.extra as { emit?: unknown } | undefined)?.emit)).map((n) => n.id);
  if (bare.length) out = deleteNodes(out, bare);
  return dropHolds(dropAreas(dropBurns(dropOrphans(out, s), s), s));
}

// forces and other modifiers whose objects are all gone, and the keys of what is gone: nothing of a deleted effect stays in the timeline
// 🤝 a hold (core/holds.ts) of a character or onto a thing that is gone goes too
function dropHolds(s0: Scene): Scene { const l = (s0 as Scene & { holds?: { char: Id; to: Id }[] }).holds; if (!l) return s0; const k = l.filter((h) => s0.nodes[h.char] && s0.nodes[h.to]); if (k.length === l.length) return s0;
  let nodes: Record<Id, SceneNode> | null = null; for (const id in s0.nodes) { const n = s0.nodes[id], r = (n.extra as { rig?: { hp?: unknown } } | undefined)?.rig; if (r?.hp) { const { hp: _p, ...rest } = r; void _p; (nodes ??= { ...s0.nodes })[id] = { ...n, extra: { ...(n.extra as object), rig: rest } } as SceneNode; } }      // (the locks of this frame: the hands are free at once; the holds that stay are made again at the next pose)
  const q = (nodes ? { ...s0, nodes } : s0) as Scene & { holds?: unknown }; if (k.length) return { ...q, holds: k } as Scene; const { holds: _h, ...rest } = q; void _h; return rest as Scene; }
export function dropOrphans(s: Scene, before?: Scene): Scene {
  const mods = (s.mods ?? []).filter((m) => !m.targets.length || m.targets.some((t) => s.nodes[t])), T = s.anim?.tracks, gone = new Set<string>((s.mods ?? []).filter((m) => !mods.includes(m)).map((m) => "mod:" + m.id));
  if (before) for (const id of Object.keys(before.nodes)) if (!s.nodes[id]) gone.add(id);
  if (!gone.size) return s;
  return { ...s, ...(s.mods ? { mods: mods.map((m) => (m.targets.every((t) => s.nodes[t]) ? m : { ...m, targets: m.targets.filter((t) => s.nodes[t]) })) } : {}), ...(T && Object.keys(T).some((k) => gone.has(k)) ? { anim: { ...s.anim!, tracks: Object.fromEntries(Object.entries(T).filter(([k]) => !gone.has(k))) } } : {}) };
}

export function deleteNodes(s: Scene, ids: Id[]): Scene {
  const gone = new Set<Id>();
  for (const id of ids) subtree(s, id, []).forEach((x) => gone.add(x));
  if (!gone.size) return s;
  const nodes: Record<Id, SceneNode> = {};
  for (const [id, n] of Object.entries(s.nodes)) if (!gone.has(id)) nodes[id] = n.kind === "group" ? { ...n, children: n.children.filter((c) => !gone.has(c)) } : n;
  return { ...s, nodes, root: s.root.filter((id) => !gone.has(id)) };
}

// duplicates top-level selected nodes (with their subtrees), placed right after each original, offset by (dx, dy). Returns the new scene + the new ids.
export function duplicateNodes(s: Scene, ids: Id[], dx = 20, dy = 20): { scene: Scene; ids: Id[] } {
  let out = s;
  const made: Id[] = [];
  const top = ids.filter((id) => s.nodes[id] && !ids.some((o) => o !== id && subtree(s, o, []).includes(id)));
  for (const id of top) {
    const map = new Map<Id, Id>();
    for (const x of subtree(s, id, [])) map.set(x, uid(s.nodes[x].kind === "group" ? "g" : "s"));
    const copies: SceneNode[] = [];
    for (const [oldId, newId] of map) {
      const n = s.nodes[oldId], c = JSON.parse(JSON.stringify(n)) as SceneNode;
      c.id = newId; c.parent = oldId === id ? n.parent : map.get(n.parent!)!;
      if (c.kind === "group") c.children = c.children.map((k) => map.get(k)!);
      if (oldId === id) { c.t = { ...c.t, x: c.t.x + dx, y: c.t.y + dy }; c.name = n.name + " copy"; }
      const rig = (c.extra as { rig?: { parts?: { node: Id }[]; order?: Record<string, Id[]>; shape?: Record<Id, number>; clip?: Record<string, Record<Id, { by: Id; out?: boolean }>> } } | undefined)?.rig;
      if (rig) {      // a character: its rig drives the COPIED parts (not the original's)
        const mp = (k: Id) => map.get(k) ?? k;
        rig.parts = rig.parts?.map((q) => ({ ...q, node: mp(q.node) }));
        if (rig.order) for (const k of Object.keys(rig.order)) rig.order[k] = rig.order[k].map(mp);
        if (rig.shape) rig.shape = Object.fromEntries(Object.entries(rig.shape).map(([k, v]) => [mp(k), v]));
        const R = rig as unknown as Record<string, Record<string, unknown> | undefined>;      // 3D-9: the part-keyed maps too (bone hands, hands facing, sprites, flips, 360 pads, finger keys)
        for (const k of ["bh", "hf", "sprite", "flip", "a360"]) if (R[k]) R[k] = Object.fromEntries(Object.entries(R[k]!).map(([q, v]) => [mp(q), v]));
        if (R.fc) R.fc = Object.fromEntries(Object.entries(R.fc).map(([q, v]) => { const i = q.indexOf("."); return [i > 0 ? mp(q.slice(0, i)) + q.slice(i) : q, v]; }));
        if (rig.clip) for (const q of Object.keys(rig.clip)) rig.clip[q] = Object.fromEntries(Object.entries(rig.clip[q]).map(([k, v]) => [mp(k), { ...v, by: mp(v.by) }]));
      }
      copies.push(c);
    }
    const parent = s.nodes[id].parent, list = childList(out, parent), at = list.indexOf(id) + 1;
    const nodes = { ...out.nodes };
    for (const c of copies) nodes[c.id] = c;
    const nl = [...list]; nl.splice(at, 0, map.get(id)!);
    out = withChildren(out, parent, nl, nodes);
    out = bindCopy(out, id, map.get(id)!);      // a copy of a character's part hangs on the same bone
    made.push(map.get(id)!);
  }
  return { scene: out, ids: made };
}

// every visible shape in draw order (back to front), groups expanded
// siblings in drawing order: by Z when any of them has one (further first, nearer drawn on top; equal Z keeps the layer order)
export function zSorted(s: Scene, ids: Id[]): Id[] {
  let any = false; for (const id of ids) if (s.nodes[id]?.t.z) { any = true; break; }
  if (!any) return ids;
  // scenery (a generator's sky, hills, grass) without a Z of its own keeps its place: a dog that runs behind the fountain does not go behind the sky
  const still = (id: Id) => { const n = s.nodes[id]; return n?.kind === "group" && !!n.gen && !n.t.z; }, slots = ids.flatMap((id, i) => (still(id) ? [] : [i])), out = [...ids];
  slots.map((i) => [ids[i], s.nodes[ids[i]]?.t.z ?? 0, i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).forEach((q, k) => { out[slots[k]] = q[0]; }); return out;
}
export function drawOrder(s: Scene): ShapeNode[] {
  const out: ShapeNode[] = [];
  const walk = (ids: Id[]) => { for (const id of zSorted(s, ids)) { const n = s.nodes[id]; if (!n || !n.visible) continue; if (n.kind === "group") walk(n.children); else out.push(n); } };
  walk(s.root);
  return depthSortRuns(s, out, (n) => n);
}
// Depth sorting across generators (Stage 3): neighbouring generators of standing items (trees, rocks, grass, buildings...) are merged and their
// items drawn back to front by ground line, so a far tree is behind near grass whatever the generator order. Cast shadows of the run go first.
// Layers (sky, mountains, hills, water, skyline) and sky things (clouds, stars, moon) stay where they are and split the runs.
const NO_SORT = new Set(["sky", "mountains", "hills", "water", "skyline", "stars", "moon", "cloud"]);
// a road / path among the items: ground cover (grass, flowers) first, then the road, then everything standing (by distance)
const BANDS = new Set(["road", "dirtpath", "bricks"]), COVER = new Set(["grass", "flowers"]);
export function depthSortRuns<T>(s: Scene, list: T[], nodeOf: (t: T) => ShapeNode): T[] {
  if (s.depthSort === false) return list;
  const sortable = (n: ShapeNode) => { if (n.gi === undefined || !n.parent) return false; const g = s.nodes[n.parent]; return !!g && g.kind === "group" && !!g.gen && !NO_SORT.has(g.gen.asset) && !g.parent && !(g.gen.mode === "path" && (g.gen.pathAlign ?? "up") !== "up"); };      // items following a path keep their order
  const out: T[] = [];
  for (let i = 0; i < list.length;) {
    if (!sortable(nodeOf(list[i]))) { out.push(list[i++]); continue; }
    let j = i; while (j < list.length && sortable(nodeOf(list[j]))) j++;
    const run = list.slice(i, j), gens = new Set(run.map((t) => nodeOf(t).parent));
    if (gens.size < 2) { out.push(...run); i = j; continue; }      // one generator: already back to front
    const base = new Map<string, number>(), seq = new Map<string, number>();
    run.forEach((t, k) => { const n = nodeOf(t), key = n.parent + ":" + n.gi; if (!seq.has(key)) seq.set(key, k); if (!base.has(key) && !n.name.endsWith("cast shadow")) base.set(key, n.t.y); });
    const shadows = run.filter((t) => nodeOf(t).name.endsWith("cast shadow")), items = run.filter((t) => !nodeOf(t).name.endsWith("cast shadow"));
    const assetOf = (t: T) => { const n = nodeOf(t), g = s.nodes[n.parent!]; return g?.kind === "group" ? g.gen?.asset ?? "" : ""; };
    const hasBand = [...gens].some((gid) => { const g = s.nodes[gid!]; return g?.kind === "group" && !!g.gen && BANDS.has(g.gen.asset); });
    const rank = (t: T) => { if (!hasBand) return 0; const a = assetOf(t); return COVER.has(a) ? 0 : BANDS.has(a) ? 1 : 2; };
    const ky = (t: T) => { const n = nodeOf(t), key = n.parent + ":" + n.gi; return [rank(t), base.get(key) ?? n.t.y, seq.get(key)!] as const; };
    items.sort((a, b) => { const [ra, ya, sa] = ky(a), [rb, yb, sb] = ky(b); return ra - rb || ya - yb || sa - sb; });      // stable: parts of one item keep their order
    out.push(...shadows, ...items); i = j;
  }
  return out;
}

// layer order (Ctrl+] / Ctrl+[ like Illustrator; Shift = to the front / back): moves the selected layers among their siblings.
// A generated item stands for its generator (inside a generator the order is by depth). Locked layers do not move.
export type Order = "forward" | "backward" | "front" | "back";
export function layerOf(s: Scene, id: Id): Id {
  const n = s.nodes[id];
  if (n && n.kind === "shape" && n.gi !== undefined && n.parent) { const g = s.nodes[n.parent]; if (g && g.kind === "group" && g.gen) return g.id; }
  return id;
}
export function reorder(s: Scene, ids: Id[], how: Order): Scene {
  const want = new Set(ids.map((id) => layerOf(s, id)).filter((id) => s.nodes[id] && !isLocked(s, id)));
  if (!want.size) return s;
  const byParent = new Map<Id | null, Id[]>();
  for (const id of want) { const p = s.nodes[id].parent; byParent.set(p, [...(byParent.get(p) ?? []), id]); }
  let root = s.root; const nodes = { ...s.nodes };
  for (const [p, mine] of byParent) {
    const list = [...(p ? (nodes[p] as GroupNode).children : root)], sel = new Set(mine);
    if (how === "front" || how === "back") { const rest = list.filter((id) => !sel.has(id)), moved = list.filter((id) => sel.has(id)); list.splice(0, list.length, ...(how === "front" ? [...rest, ...moved] : [...moved, ...rest])); }
    else if (how === "forward") { for (let i = list.length - 2; i >= 0; i--) if (sel.has(list[i]) && !sel.has(list[i + 1])) [list[i], list[i + 1]] = [list[i + 1], list[i]]; }
    else { for (let i = 1; i < list.length; i++) if (sel.has(list[i]) && !sel.has(list[i - 1])) [list[i], list[i - 1]] = [list[i - 1], list[i]]; }
    if (p) nodes[p] = { ...(nodes[p] as GroupNode), children: list }; else root = list;
  }
  return { ...s, nodes, root };
}
// locked = the node or any group it is inside (locking a group locks everything in it)
export function isLocked(s: Scene, id: Id): boolean {
  for (let n = s.nodes[id]; n; n = n.parent ? s.nodes[n.parent] : undefined!) if (n.locked) return true;
  return false;
}

// a generated item = every part with the same generator + index (Stage 2): clicking one part selects the whole tree / rock / clump
export function itemOf(s: Scene, id: Id): Id[] {
  const n = s.nodes[id];
  if (!n || n.kind !== "shape" || n.gi === undefined || !n.parent) return [id];
  const g = s.nodes[n.parent];
  if (!g || g.kind !== "group" || !g.gen) return [id];
  return g.children.filter((c) => { const q = s.nodes[c]; return q && q.kind === "shape" && q.gi === n.gi; });
}

// copy / paste (also between open files): the selected nodes with everything under them, as plain data
export interface Clip { roots: Id[]; nodes: Record<Id, SceneNode> }
export function copyNodes(s: Scene, ids: Id[]): Clip | null {
  const top = ids.filter((id) => s.nodes[id] && !ids.some((o) => o !== id && subtree(s, o, []).includes(id)));
  if (!top.length) return null;
  const nodes: Record<Id, SceneNode> = {};
  for (const id of top) for (const x of subtree(s, id, [])) {
    const n = JSON.parse(JSON.stringify(s.nodes[x])) as SceneNode;
    if (x === id && n.parent) { const W = worldTransformOf(s, n.parent); n.t = composeT(W, n.t); }      // a copied child keeps where it is on the page
    nodes[x] = n;
  }
  return { roots: top, nodes };
}
export function pasteNodes(s: Scene, clip: Clip, dx = 0, dy = 0): { scene: Scene; ids: Id[] } {
  const map = new Map<Id, Id>(); for (const id of Object.keys(clip.nodes)) map.set(id, uid(clip.nodes[id].kind === "group" ? "g" : "s"));
  const nodes = { ...s.nodes }, made: Id[] = [];
  for (const [oldId, newId] of map) {
    const c = JSON.parse(JSON.stringify(clip.nodes[oldId])) as SceneNode, root = clip.roots.includes(oldId);
    c.id = newId; c.parent = root ? null : map.get(c.parent!) ?? null;
    if (c.kind === "group") c.children = c.children.map((k) => map.get(k)!).filter(Boolean);
    if (root) { c.t = { ...c.t, x: c.t.x + dx, y: c.t.y + dy }; made.push(newId); if (c.kind === "shape") delete c.gi; }
    nodes[newId] = c;
  }
  return { scene: { ...s, nodes, root: [...s.root, ...made] }, ids: made };
}
// a group chain's transform folded into a child's own (translate / rotate / scale; skewed parents keep the child's local transform)
function worldTransformOf(s: Scene, id: Id): Transform[] { const out: Transform[] = []; for (let n = s.nodes[id]; n; n = n.parent ? s.nodes[n.parent] : undefined!) out.unshift(n.t); return out; }
function composeT(chain: Transform[], t: Transform): Transform {
  let r = { ...t };
  for (let i = chain.length - 1; i >= 0; i--) {
    const p = chain[i], a = (p.rot * Math.PI) / 180, x = r.x * p.sx, y = r.y * p.sy;
    r = { x: p.x + x * Math.cos(a) - y * Math.sin(a), y: p.y + x * Math.sin(a) + y * Math.cos(a), rot: r.rot + p.rot, sx: r.sx * p.sx, sy: r.sy * p.sy };
  }
  return r;
}

// ---- group / ungroup (every shape stays exactly where it is on the page) -------------------------------------
const tOfAff = (m: Aff): Transform => { const sx = Math.hypot(m[0], m[1]) || 1e-9; return { x: m[4], y: m[5], rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI, sx, sy: (m[0] * m[3] - m[1] * m[2]) / sx }; };
const parentAff = (s: Scene, parent: Id | null): Aff => (parent && s.nodes[parent] ? worldAff(s, s.nodes[parent], false) : [1, 0, 0, 1, 0, 0]);
// the selected nodes (their top-most ones) into a new group, placed where the front-most of them was
export function groupNodes(s: Scene, ids: Id[], name = "Group"): { scene: Scene; id: Id | null } {
  const top = ids.filter((id) => s.nodes[id] && !isLocked(s, id) && !ids.some((o) => o !== id && subtree(s, o, []).includes(id)));
  if (!top.length) return { scene: s, id: null };
  const parents = new Set(top.map((id) => s.nodes[id].parent)), parent = parents.size === 1 ? s.nodes[top[0]].parent : null;
  const order = drawOrderIds(s), front = [...top].sort((a, b) => order.indexOf(a) - order.indexOf(b));      // keep their stacking order (back to front)
  const pl = childList(s, parent), at = Math.max(...front.filter((id) => s.nodes[id].parent === parent).map((id) => pl.indexOf(id)), -1);
  const gid = uid("g"), nodes = { ...s.nodes }, Pinv = affInv(parentAff(s, parent));
  for (const id of front) {      // re-parent: the same world matrix in the new parent's space
    const n = s.nodes[id], W = worldAff(s, n, false);
    nodes[id] = { ...n, parent: gid, t: n.parent === parent ? n.t : tOfAff(affMul(Pinv, W)) } as SceneNode;
    const op = n.parent;
    if (op && nodes[op]?.kind === "group") nodes[op] = { ...(nodes[op] as GroupNode), children: (nodes[op] as GroupNode).children.filter((c) => c !== id) };
  }
  const g: GroupNode = { id: gid, kind: "group", name, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: front };
  nodes[gid] = g;
  const out: Scene = { ...s, nodes, root: s.root.filter((id) => !top.includes(id)) };
  const list = childList(out, parent).filter((id) => !top.includes(id)), idx = at < 0 ? list.length : Math.min(list.length, at - pl.slice(0, at).filter((id) => top.includes(id)).length);
  list.splice(idx, 0, gid);
  return { scene: withChildren(out, parent, list, out.nodes), id: gid };
}
// a group's children move up into its parent (same place on the page, its opacity / hidden / locked carried over)
export function ungroupNodes(s: Scene, ids: Id[]): { scene: Scene; ids: Id[] } {
  let out = s; const freed: Id[] = [];
  for (const id of ids) {
    const g = out.nodes[id]; if (!g || g.kind !== "group" || isLocked(out, id)) continue;
    const parent = g.parent, G = affOf(g.t), nodes = { ...out.nodes };
    for (const c of g.children) {
      const n = nodes[c]; if (!n) continue;
      const m: SceneNode = { ...n, parent, t: tOfAff(affMul(G, affOf(n.t))), opacity: n.opacity * g.opacity, visible: n.visible && g.visible, locked: n.locked || g.locked } as SceneNode;
      if (m.kind === "shape" && g.gen) delete m.gi;      // a generator's items become plain shapes
      nodes[c] = m; freed.push(c);
    }
    delete nodes[id];
    const list = [...childList(out, parent)], at = list.indexOf(id); list.splice(at, 1, ...g.children.filter((c) => nodes[c]));
    out = withChildren({ ...out, nodes }, parent, list, nodes);
  }
  return { scene: out, ids: freed };
}
function drawOrderIds(s: Scene): Id[] { const o: Id[] = []; const walk = (ids: Id[]) => { for (const id of ids) { const n = s.nodes[id]; if (!n) continue; o.push(id); if (n.kind === "group") walk(n.children); } }; walk(s.root); return o; }

// what a click on a shape selects: the top-most plain group it is in (like Illustrator); deep (Ctrl+click) = the shape / generated item itself
export function clickTarget(s: Scene, hit: Id, deep = false): Id[] {
  if (deep) return itemOf(s, hit);
  let top: Id | null = null, prev: Id = hit;
  for (let n = s.nodes[s.nodes[hit]?.parent ?? ""]; n; n = n.parent ? s.nodes[n.parent] : undefined!) {
    const link = n.kind === "group" ? (n.extra as { link?: string } | undefined)?.link : undefined;      // owner 2026-12-10 links (core/link.ts): a click on the parent = its link group (moves them all), on a linked child = the child
    if (link && prev !== link && !(s.nodes[prev]?.kind === "group" && (s.nodes[prev] as GroupNode).children.includes(link))) return top ? [top] : itemOf(s, hit);
    if (n.kind === "group" && !n.gen && !n.locked && !(n.extra as { linkOff?: boolean } | undefined)?.linkOff) top = n.id;
    prev = n.id;
  }
  return top ? [top] : itemOf(s, hit);
}
