// Save / load the open "tooner2" JSON format: versioned, validated, migrated; unknown fields are kept (in `extra`) so newer files are not damaged.
import { FORMAT, VERSION, type Doc, type Id, type Look, type SceneNode } from "./types";
import { dropOrphans, emptyScene, defaultLook, defaultWind, DEFAULT_PALETTE } from "./doc";
import { fixArmRests, type Rig } from "./rig";
import { dropFalseHandEdits } from "./rigEdit";
import { healParts } from "./charParts";

export const toJSON = (doc: Doc) => JSON.stringify({ ...doc, format: FORMAT, version: VERSION }, null, 1);

// version -> function that upgrades a raw object from that version to the next one
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // 1 -> 2 (Stage 1): the scene gets look (all effects off), camera (at rest) and palette; old shapes keep their solid fills
  // 2 -> 3 (Stage 2): scene wind; generators / motion are new optional fields
  2: (raw) => { const sc = { ...((raw.scene as Record<string, unknown>) || {}) }; sc.wind ??= defaultWind(); return { ...raw, scene: sc, version: 3 }; },
  1: (raw) => { const sc = { ...((raw.scene as Record<string, unknown>) || {}) }; sc.look ??= defaultLook(); sc.camera ??= { x: 0, y: 0, zoom: 1 }; sc.palette ??= [...DEFAULT_PALETTE]; return { ...raw, scene: sc, version: 2 }; },
};
// merge a stored object onto defaults, keeping only known keys with the right type
function merge<T>(def: T, v: unknown): T {
  if (!v || typeof v !== "object" || Array.isArray(v)) return def;
  const out: Record<string, unknown> = { ...(def as Record<string, unknown>) };
  for (const [k, d] of Object.entries(def as Record<string, unknown>)) {
    const x = (v as Record<string, unknown>)[k];
    if (d && typeof d === "object" && !Array.isArray(d)) out[k] = merge(d, x);
    else if (typeof x === typeof d && (typeof x !== "number" || Number.isFinite(x))) out[k] = x;
  }
  return out as T;
}

const KNOWN = new Set(["id", "kind", "name", "parent", "visible", "locked", "opacity", "depth", "t", "geom", "fill", "stroke", "children", "extra", "blend", "glow", "motion", "gi", "gen", "blur", "water"]);
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export function fromJSON(text: string): { doc: Doc; warnings: string[] } {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text); } catch (e) { throw new Error("Not a valid JSON file: " + (e as Error).message); }
  if (!raw || raw.format !== FORMAT) throw new Error("Not a Tooner 2 scene (format must be \"" + FORMAT + "\")");
  let v = num(raw.version, 0);
  if (v > VERSION) throw new Error(`This scene was made by a newer Tooner 2 (file version ${v}, this app reads up to ${VERSION})`);
  while (v < VERSION) { const m = MIGRATIONS[v]; if (!m) throw new Error("No migration from version " + v); raw = m(raw); v++; }
  const warnings: string[] = [];
  const sc = (raw.scene || {}) as Record<string, unknown>, base = emptyScene();
  const fr = (sc.frame || {}) as Record<string, unknown>;
  const frame = { w: num(fr.w, base.frame.w), h: num(fr.h, base.frame.h), bg: typeof fr.bg === "string" ? fr.bg : base.frame.bg };
  const nodes: Record<Id, SceneNode> = {};
  for (const [id, n0] of Object.entries((sc.nodes || {}) as Record<string, Record<string, unknown>>)) {
    if (!n0 || (n0.kind !== "shape" && n0.kind !== "group")) { warnings.push(`node ${id}: unknown kind "${n0?.kind}" skipped`); continue; }
    const t = (n0.t || {}) as Record<string, unknown>;
    const extra: Record<string, unknown> = { ...((n0.extra as Record<string, unknown>) || {}) };
    for (const k of Object.keys(n0)) if (!KNOWN.has(k)) extra[k] = n0[k];
    const common = { id, name: typeof n0.name === "string" ? n0.name : id, parent: typeof n0.parent === "string" ? n0.parent : null, visible: n0.visible !== false, locked: n0.locked === true,
      opacity: Math.max(0, Math.min(1, num(n0.opacity, 1))), depth: num(n0.depth, 1), t: { x: num(t.x, 0), y: num(t.y, 0), rot: num(t.rot, 0), sx: num(t.sx, 1), sy: num(t.sy, 1), ...(num(t.k, 0) ? { k: num(t.k, 0) } : {}) }, ...(Object.keys(extra).length ? { extra } : {}) };
    if (n0.kind === "group") nodes[id] = { ...common, kind: "group", children: Array.isArray(n0.children) ? (n0.children as Id[]) : [], ...(n0.gen && typeof n0.gen === "object" ? { gen: n0.gen as never } : {}) };
    else {
      const g = n0.geom as SceneNode extends never ? never : Record<string, unknown>;
      if (!g || typeof g.type !== "string") { warnings.push(`node ${id}: no geometry, skipped`); continue; }
      nodes[id] = { ...common, kind: "shape", geom: g as never, fill: (n0.fill as never) ?? null, stroke: (n0.stroke as never) ?? null, ...(typeof n0.blend === "string" && n0.blend !== "normal" ? { blend: n0.blend as never } : {}), ...(n0.glow && typeof n0.glow === "object" ? { glow: n0.glow as never } : {}), ...(Array.isArray(n0.motion) && n0.motion.length ? { motion: n0.motion as never } : {}), ...(typeof n0.gi === "number" ? { gi: n0.gi } : {}), ...(typeof n0.blur === "number" && n0.blur > 0 ? { blur: n0.blur } : {}), ...(n0.water && typeof n0.water === "object" ? { water: n0.water as never } : {}) };
    }
  }
  // characters saved before the 3/4 back arm fix (2026-12-06): their arms lean out from behind (rig.ts fixArmRests)
  for (const n of Object.values(nodes)) { const r = n.kind === "group" ? (n.extra as { rig?: Rig } | undefined)?.rig : undefined; if (r && Array.isArray(r.bones)) { const f = fixArmRests(r); if (f !== r) n.extra = { ...(n.extra as object), rig: f } as never; } }
  // integrity: parents and child lists must point at existing nodes
  for (const n of Object.values(nodes)) {
    if (n.parent && !nodes[n.parent]) { warnings.push(`node ${n.id}: missing parent ${n.parent}, moved to the top level`); n.parent = null; }
    if (n.kind === "group") n.children = n.children.filter((c) => { const ok = !!nodes[c] && nodes[c].parent === n.id; if (!ok) warnings.push(`group ${n.id}: bad child ${c} removed`); return ok; });
  }
  const root = (Array.isArray(sc.root) ? (sc.root as Id[]) : []).filter((id) => nodes[id] && !nodes[id].parent);
  for (const n of Object.values(nodes)) if (!n.parent && !root.includes(n.id)) root.push(n.id);
  const meta = (raw.meta || {}) as Record<string, unknown>;
  const look = merge<Look>(defaultLook(), sc.look), rc = (sc.camera ?? {}) as Record<string, unknown>, cam: typeof base.camera = { ...merge(base.camera, sc.camera), ...Object.fromEntries(["dolly", "roll", "blur", "focus"].filter((k) => Number.isFinite(rc[k])).map((k) => [k, rc[k]])), ...(rc.corners === true ? { corners: true } : {}) };
  const palette = Array.isArray(sc.palette) && sc.palette.every((c) => typeof c === "string") ? (sc.palette as string[]) : [...DEFAULT_PALETTE];
  const out: { doc: Doc; warnings: string[] } = { doc: { format: FORMAT, version: VERSION, meta: { name: typeof meta.name === "string" ? meta.name : "Untitled", app: "Tooner 2" }, scene: { frame, nodes, root, look, camera: cam, palette, wind: merge(defaultWind(), sc.wind), ...(sc.lib && typeof sc.lib === "object" ? { lib: sc.lib as never } : {}), ...(Array.isArray(sc.lights) ? { lights: sc.lights as never } : {}), ...(Array.isArray(sc.shots) ? { shots: (sc.shots as Record<string, unknown>[]).filter((q) => q && typeof q.id === "string" && ["x", "y", "zoom"].every((k) => Number.isFinite(q[k]))) as never } : {}), ...(Array.isArray(sc.pads) ? { pads: (sc.pads as Record<string, unknown>[]).filter((q) => q && typeof q.id === "string" && typeof q.key === "string") } : {}), ...(typeof sc.autoLights === "boolean" ? { autoLights: sc.autoLights } : {}), ...(sc.fxMatch && typeof sc.fxMatch === "object" ? { fxMatch: sc.fxMatch as never } : {}), ...(typeof sc.depthSort === "boolean" ? { depthSort: sc.depthSort } : {}), ...(sc.textures && typeof sc.textures === "object" ? { textures: sc.textures as never } : {}), ...(sc.ground && typeof sc.ground === "object" ? { ground: sc.ground as never } : {}), ...(sc.world && typeof sc.world === "object" ? { world: sc.world as never } : {}), ...(sc.anim && typeof sc.anim === "object" && typeof (sc.anim as { fps?: unknown }).fps === "number" ? { anim: sc.anim as never } : {}), ...(Array.isArray(sc.mods) ? { mods: sc.mods as never } : {}), ...(sc.sun && typeof sc.sun === "object" && typeof (sc.sun as { time?: unknown }).time === "number" ? { sun: sc.sun as never } : {}), ...(sc.lookBase && typeof sc.lookBase === "object" ? { lookBase: sc.lookBase as never } : {}), ...(sc.fonts && typeof sc.fonts === "object" ? { fonts: sc.fonts as never } : {}), ...(sc.audio && typeof sc.audio === "object" && Array.isArray((sc.audio as { clips?: unknown }).clips) ? { audio: sc.audio as never } : {}), ...(sc.story && typeof sc.story === "object" && Array.isArray((sc.story as { nodes?: unknown }).nodes) && Array.isArray((sc.story as { links?: unknown }).links) ? { story: sc.story as never } : {}) } }, warnings };
  out.doc.scene = dropFalseHandEdits(out.doc.scene);      // Phase 0.7: false hand edits from a turn in the 0.5 / 0.6 builds
  out.doc.scene = dropOrphans(out.doc.scene);      // forces left behind by effects deleted in older builds
  out.doc.scene = healParts(out.doc.scene);      // parts of a character that were put into a group (two heads)
  return out;
}
