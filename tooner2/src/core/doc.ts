// Pure document operations: every function returns a NEW scene (structural sharing), so undo is just keeping old scenes.
import { FORMAT, VERSION, type Doc, type Geom, type Id, type Look, type Scene, type SceneNode, type ShapeNode } from "./types";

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

export const moveBy = (s: Scene, ids: Id[], dx: number, dy: number) => updateNodes(s, ids, (n) => (n.locked ? n : { ...n, t: { ...n.t, x: n.t.x + dx, y: n.t.y + dy } }));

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
  return out;
}

// a generated item = every part with the same generator + index (Stage 2): clicking one part selects the whole tree / rock / clump
export function itemOf(s: Scene, id: Id): Id[] {
  const n = s.nodes[id];
  if (!n || n.kind !== "shape" || n.gi === undefined || !n.parent) return [id];
  const g = s.nodes[n.parent];
  if (!g || g.kind !== "group" || !g.gen) return [id];
  return g.children.filter((c) => { const q = s.nodes[c]; return q && q.kind === "shape" && q.gi === n.gi; });
}
