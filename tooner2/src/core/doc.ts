// Pure document operations: every function returns a NEW scene (structural sharing), so undo is just keeping old scenes.
import { FORMAT, VERSION, type Doc, type Geom, type GroupNode, type Id, type Look, type Scene, type SceneNode, type ShapeNode, type Transform } from "./types";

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

export const moveBy = (s: Scene, ids: Id[], dx: number, dy: number) => { const free = ids.filter((id) => !isLocked(s, id)); return updateNodes(s, free, (n) => ({ ...n, t: { ...n.t, x: n.t.x + dx, y: n.t.y + dy } })); };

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
  let out = deleteNodes({ ...s, nodes }, ids);
  const empty = Object.values(out.nodes).filter((n) => n.kind === "group" && n.gen && !n.children.length).map((n) => n.id);
  if (empty.length) out = deleteNodes(out, empty);
  return out;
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
      copies.push(c);
    }
    const parent = s.nodes[id].parent, list = childList(out, parent), at = list.indexOf(id) + 1;
    const nodes = { ...out.nodes };
    for (const c of copies) nodes[c.id] = c;
    const nl = [...list]; nl.splice(at, 0, map.get(id)!);
    out = withChildren(out, parent, nl, nodes);
    made.push(map.get(id)!);
  }
  return { scene: out, ids: made };
}

// every visible shape in draw order (back to front), groups expanded
export function drawOrder(s: Scene): ShapeNode[] {
  const out: ShapeNode[] = [];
  const walk = (ids: Id[]) => { for (const id of ids) { const n = s.nodes[id]; if (!n || !n.visible) continue; if (n.kind === "group") walk(n.children); else out.push(n); } };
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
