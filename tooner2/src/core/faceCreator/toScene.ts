// Face Creator -> character: the face (with its FFD bends) becomes a head made of named Tooner layers, like a head built from your own
// layers (quickFace / F1): Hair back, Ear L / R, Face (skin, shading, outline: the mask for the features), Marks, Nose, Mouth, Eye L / R,
// Brow L / R, Beard, Hair front, Hat, Glasses, Horns... Fills / gradients / lines / blur / glow are kept; SVG clips become Tooner masks
// (extra.mask on a group, the clip shape hidden as extra.isMask); pictures become picture rects. The face's sliders are stored on the head
// group (extra.faceCreator) so "Edit face" opens them again. The head turns with the face's 360 Turn (its angle points become the
// character's head settings: rig.h360, played by core/head360.ts), Quick Head Turn Setup made if the face has none.
import type { Id, Paint, Scene, SceneNode, ShapeNode, Stroke, Texture } from "../types";
import { normalizePath, parseColor, parseTransform, parseXML } from "../../gen/svg";
import { engine, type FaceParams } from "./index";
import { applyFaceEdits } from "./edit";
import type { Edits } from "../bodyMaker/edit";
import type { Blend } from "../meltPass";
import { addStickPerson } from "../stickPerson";
import { applyRigs, bindPart, rigOf, setRig } from "../rig";
import { affApply, affInv, affMul, geomBox, worldAff } from "../geom";
import { ensure360 } from "../head360Edit";
import { headBone, headLayers, setMasked } from "../headLayers";
import { defaultTurn, quickTurn, toCharHead, type FcTurn } from "./turn";

type El = ReturnType<typeof parseXML>;
type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const msc = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const num = (v: string | undefined, d = 0) => { const q = parseFloat(v ?? ""); return Number.isFinite(q) ? q : d; };
const h2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
const withA = (c: string, a: number) => (a < 0.999 ? c.slice(0, 7) + h2(a * 255 * (c.length > 7 ? parseInt(c.slice(7, 9), 16) / 255 : 1)) : c);
const box = (d: string) => { const n = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); } return { x0, y0, x1, y1 }; };

/** Tooner layer name for each engine layer (and the side groups inside it). */
const LAYER: Record<string, string> = { "Hat back": "Hat back", Aura: "Aura", "Hair back": "Hair back", Neck: "Neck", Shirt: "Shirt", Ears: "Ear", Face: "Face", Marks: "Marks", Nose: "Nose", Mouth: "Mouth", Eyes: "Eye", Brows: "Brow", Beard: "Beard", Moustache: "Moustache", "Hair strands": "Hair strands", "Hair tail": "Hair tail", "Hair fall": "Hair fall", Glasses: "Glasses", Hat: "Hat", Horns: "Horns", "Hair front": "Hair front", Accessories: "Accessories", "Creature FX": "Creature FX" };
const PART_NAME: Record<string, string> = { hat: "Hat", glasses: "Glasses", horns: "Horns" };

/** the iris of an eye: a group inside the eye's layer ("L" = the eye on the left of the picture) */
export const irisId = (hid: Id, side: string): Id => `${hid}_Iris_${side}`;
export interface FaceLayers { nodes: Record<Id, SceneNode>; kids: Id[]; textures: Texture[]; names: string[]; blend?: Blend[] }
/** The face as named layers in head space: the face shape `width` wide, its middle at (0, dy). */
export function faceToLayers(P: FaceParams, hid: Id, width: number, dy = 0, opts: { body?: boolean; view?: "side" | "back34"; neck?: [number, number]; neckW?: number; neckCol?: string } = {}): FaceLayers {      // view: the head from the side / from 3/4 back (parts/side.ts), in the front's size and place
  const E = engine(), r = opts.view === "side" ? E.renderSide(P, { ...opts, id: "ap" }) : opts.view ? E.renderBack34(P, { ...opts, id: "ap" }) : E.render(P, { id: "ap", layers: true }), G = r.G;
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  for (const [x, y] of G.dense as [number, number][]) { fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y); }
  const k = width / Math.max(1, fx1 - fx0), root: M = [k, 0, 0, k, -((fx0 + fx1) / 2) * k, -((fy0 + fy1) / 2) * k + dy];
  const doc = parseXML(r.svg), ids = new Map<string, El>();
  const walkAll = (e: El, f: (e: El) => void) => { f(e); e.kids.forEach((q) => walkAll(q, f)); };
  walkAll(doc, (e) => { if (e.attrs.id) ids.set(e.attrs.id, e); });
  const ref = (v: string | undefined) => { const m = /url\(\s*#([^)]+)\)/.exec(v ?? ""); return m ? ids.get(m[1]) ?? null : null; };
  const nodes: Record<Id, SceneNode> = {}, textures: Texture[] = [], kids: Id[] = [], names: string[] = [];
  let n = 0; const nid = (nm: string) => `${hid}_${nm.replace(/\W+/g, "_")}_${++n}`;
  const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const group = (nm: string, parent: Id): SceneNode & { children: Id[] } => { const g = { id: nid(nm), kind: "group", name: nm, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] as Id[] } as unknown as SceneNode & { children: Id[] }; nodes[g.id] = g; return g; };
  const paintOf = (v: string | undefined, a: number, d: string): Paint | null => {
    if (!v || v === "none") return null;
    const g = ref(v);
    if (g) {
      const st = g.kids.filter((q) => q.tag === "stop").map((q) => ({ at: Math.max(0, Math.min(1, num(q.attrs.offset))), color: withA(parseColor(q.attrs["stop-color"]) ?? "#000000", num(q.attrs["stop-opacity"], 1) * a) }));
      if (!st.length) return null;
      const b = box(d), W = b.x1 - b.x0, H = b.y1 - b.y0, u = (x: string | undefined, d0: number) => (x === undefined ? d0 : x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x));
      if (g.tag === "linearGradient") return { type: "linear", x0: b.x0 + W * u(g.attrs.x1, 0), y0: b.y0 + H * u(g.attrs.y1, 0), x1: b.x0 + W * u(g.attrs.x2, 1), y1: b.y0 + H * u(g.attrs.y2, 0), stops: st };
      return { type: "radial", cx: b.x0 + W * u(g.attrs.cx, 0.5), cy: b.y0 + H * u(g.attrs.cy, 0.5), r: Math.max(W, H) * u(g.attrs.r, 0.5), stops: st };
    }
    const c = parseColor(v); return c ? { type: "solid", color: withA(c, a) } : null;
  };
  interface Fx { blur?: number; glow?: { color: string; size: number; strength: number } }
  const fxOf = (e: El, m: M, inh: Fx): Fx => {
    const f = ref(e.attrs.filter); if (!f) return inh;
    let blur = 0, flood: string | null = null, fo = 1;
    walkAll(f, (q) => { if (q.tag === "feGaussianBlur") blur = Math.max(blur, num(q.attrs.stdDeviation)); if (q.tag === "feFlood" && !flood) { flood = parseColor(q.attrs["flood-color"]); fo = num(q.attrs["flood-opacity"], 1); } });
    return flood ? { ...inh, glow: { color: flood, size: blur * 2 * msc(m), strength: Math.min(2, fo * 1.4) } } : { ...inh, blur: blur * msc(m) };
  };
  const shapeD = (e: El): string => {
    const a = e.attrs;
    if (e.tag === "path") return a.d || "";
    if (e.tag === "rect") { const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height); return w > 0 && h > 0 ? `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z` : ""; }
    if (e.tag === "circle" || e.tag === "ellipse") { const rx = e.tag === "circle" ? num(a.r) : num(a.rx), ry = e.tag === "circle" ? num(a.r) : num(a.ry), cx = num(a.cx), cy = num(a.cy); const kx = rx * 0.5522847, ky = ry * 0.5522847; return rx > 0 && ry > 0 ? `M ${cx - rx} ${cy} C ${cx - rx} ${cy + ky} ${cx - kx} ${cy + ry} ${cx} ${cy + ry} C ${cx + kx} ${cy + ry} ${cx + rx} ${cy + ky} ${cx + rx} ${cy} C ${cx + rx} ${cy - ky} ${cx + kx} ${cy - ry} ${cx} ${cy - ry} C ${cx - kx} ${cy - ry} ${cx - rx} ${cy - ky} ${cx - rx} ${cy} Z` : ""; }      // (always four curves: the same circle, moved or sized, has the same points - core/faceDraw.ts)
    if (e.tag === "polygon" || e.tag === "polyline") { const p = (a.points || "").trim(); return p ? "M " + p + (e.tag === "polygon" ? " Z" : "") : ""; }
    if (e.tag === "line") return `M ${num(a.x1)} ${num(a.y1)} L ${num(a.x2)} ${num(a.y2)}`;
    return "";
  };
  const artDims = (href: string) => { for (const key of Object.keys(P)) if (key.startsWith("art_") && P[key] === href) return [num(String(P[key + "_w"]), 100), num(String(P[key + "_h"]), 100)]; return [100, 100]; };
  // one element -> nodes under `parent`
  const visit = (e: El, m: M, op: number, inh: Record<string, string>, fx: Fx, parent: SceneNode & { children: Id[] }) => {
    if (["defs", "clipPath", "mask", "filter", "linearGradient", "radialGradient", "title", "style"].includes(e.tag)) return;
    const st: Record<string, string> = { ...inh }; for (const a of ["fill", "stroke", "stroke-width", "fill-opacity", "stroke-opacity", "fill-rule"]) if (e.attrs[a] !== undefined) st[a] = e.attrs[a];
    if (e.attrs.style) for (const kv of e.attrs.style.split(";")) { const i = kv.indexOf(":"); if (i > 0) st[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
    const mm = mul(m, parseTransform(e.attrs.transform)), o = op * num(e.attrs.opacity, 1), f2 = fxOf(e, mm, fx);
    if (e.tag === "g" || e.tag === "svg") {
      let into = parent; const clip = ref(e.attrs["clip-path"]);
      if (clip) {      // SVG clip -> Tooner mask: a hidden shape (the clip's outline) cuts a group holding the clipped drawing
        const cd = clip.kids.map((q) => shapeD(q) && normalizePath(shapeD(q), mul(mm, parseTransform(q.attrs.transform)))).filter(Boolean).join(" ");
        if (cd) {
          const mk = { id: nid("Mask"), kind: "shape", name: parent.name + " mask", parent: parent.id, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: { type: "path", d: cd }, fill: { type: "solid", color: "#ffffff" }, stroke: null, extra: { isMask: true } } as ShapeNode;
          nodes[mk.id] = mk; parent.children.push(mk.id);
          into = group(parent.name + " (masked)", parent.id); parent.children.push(into.id); (into as SceneNode).extra = { mask: { id: mk.id, mode: "alpha", invert: false } };
        }
      }
      // the iris (iris, pupil, shine) is a layer of its own inside its eye: "Iris L / R" in the 360 turn; it moves inside the eye's white and
      // stays under the lids. Its id is a fixed one, so every other shape keeps the id it always had (the drawn expressions go by them)
      const sd = e.attrs["data-part"] === "iris" ? /^Eye ([LR])/.exec(parent.name)?.[1] : undefined;
      if (sd && !nodes[irisId(hid, sd)]) { const g = { id: irisId(hid, sd), kind: "group", name: "Iris " + sd, parent: into.id, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] as Id[] } as unknown as SceneNode & { children: Id[] }; nodes[g.id] = g; into.children.push(g.id); into = g; }
      for (const q of e.kids) visit(q, e.tag === "svg" ? I : mm, o, st, f2, into);
      if (sd && into.id === irisId(hid, sd) && !into.children.length) { const up = nodes[into.parent!] as SceneNode & { children: Id[] }; up.children.splice(up.children.indexOf(into.id), 1); delete nodes[into.id]; }
      return;
    }
    if (e.tag === "image") {
      const href = e.attrs.href || e.attrs["xlink:href"]; if (!href) return;
      const x = num(e.attrs.x), y = num(e.attrs.y), w = num(e.attrs.width), h = num(e.attrs.height), cx = x + w / 2, cy = y + h / 2;
      const p = [mm[0] * cx + mm[2] * cy + mm[4], mm[1] * cx + mm[3] * cy + mm[5]], sx = Math.hypot(mm[0], mm[1]), sy = Math.hypot(mm[2], mm[3]), rot = Math.atan2(mm[1], mm[0]);
      const [tw, th] = artDims(href), tx: Texture = { id: nid("art"), name: parent.name + " picture", kind: "image", data: href, w: tw, h: th }; textures.push(tx);
      const W = w * sx, H = h * sy;
      const sh = { id: nid("Picture"), kind: "shape", name: parent.name + " picture", parent: parent.id, visible: true, locked: false, opacity: Math.max(0, Math.min(1, o)), depth: 1, t: { x: p[0], y: p[1], rot, sx: Math.sign(mm[0] * mm[3] - mm[1] * mm[2]) || 1, sy: 1 }, geom: { type: "rect", w: W, h: H }, fill: { type: "texture", tex: tx.id, scale: W, angle: 0, ox: -W / 2, oy: -H / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null } as ShapeNode;
      nodes[sh.id] = sh; parent.children.push(sh.id); return;
    }
    const d0 = shapeD(e); if (!d0) return;
    const d = normalizePath(d0, mm); if (!d) return;
    const fill = e.tag === "line" || e.tag === "polyline" ? null : paintOf(st.fill ?? "#000000", num(st["fill-opacity"], 1), d);
    const sp = st.stroke && st.stroke !== "none" ? paintOf(st.stroke, num(st["stroke-opacity"], 1), d) : null;
    const stroke: Stroke | null = sp ? { color: sp.type === "solid" ? sp.color : sp.type === "linear" || sp.type === "radial" ? sp.stops[0].color : "#000000", width: num(st["stroke-width"], 1) * msc(mm) } : null;
    if (!fill && !stroke) return;
    if (stroke && stroke.width <= 0.001 && !fill) return;
    const sh = { id: nid("Shape"), kind: "shape", name: parent.name + " " + (parent.children.length + 1), parent: parent.id, visible: true, locked: false, opacity: Math.max(0, Math.min(1, o)), depth: 1, t: { ...T0 }, geom: { type: "path", d, ...(st["fill-rule"] === "evenodd" ? { evenodd: true } : {}) }, fill, stroke, ...(f2.blur ? { blur: f2.blur } : {}), ...(f2.glow ? { glow: f2.glow } : {}), ...(/mix-blend-mode:\s*multiply/.test(e.attrs.style || "") ? { blend: "multiply" } : {}) } as ShapeNode;      // stubble multiplies (darkens only)
    nodes[sh.id] = sh; parent.children.push(sh.id);
  };
  // the layers, in draw order (back first)
  const layers: { name: string; el: El; m: M; op: number }[] = [];
  const find = (e: El, m: M, op: number) => { const mm = e.tag === "svg" ? m : mul(m, parseTransform(e.attrs.transform)), o = op * num(e.attrs.opacity, 1); if (e.attrs["data-layer"]) { layers.push({ name: e.attrs["data-layer"], el: e, m: mm, op: o }); return; } for (const q of e.kids) find(q, mm, o); };
  find(doc, root, 1);
  for (const L of layers) {
    const base = LAYER[L.name]; if (!base || (!opts.body && (base === "Neck" || base === "Shirt"))) continue;
    const top = (nm: string) => { const g = group(nm, hid); kids.push(g.id); names.push(nm); return g; };
    if (base === "Ear" || base === "Eye" || base === "Brow" || base === "Accessories" || base === "Creature FX") {      // one layer per side / per part
      const rest: El[] = [];
      for (const q of L.el.kids) {
        const side = q.attrs["data-side"], part = q.attrs["data-part"];
        if (q.tag === "g" && side && (base === "Ear" || base === "Eye" || base === "Brow")) { visit(q, L.m, L.op, {}, {}, top(`${base} ${+side < 0 ? "L" : "R"}`)); continue; }
        if (q.tag === "g" && part && PART_NAME[part]) { visit(q, L.m, L.op, {}, {}, top(PART_NAME[part])); continue; }
        rest.push(q);
      }
      if (rest.length) { const g = top(base === "Ear" || base === "Eye" || base === "Brow" ? base + "s" : base); for (const q of rest) visit(q, L.m, L.op, {}, {}, g); }
    } else if (base === "Face") {      // the skin, its shading and lines in ONE "Face" layer: the head shape (it stays when the head turns and masks the features)
      const g = top("Face");
      for (const q of L.el.kids) visit(q, L.m, L.op, {}, {}, g);
      const first = g.children.find((c, i) => (i || !opts.neck) && nodes[c]?.kind === "shape" && (nodes[c] as ShapeNode).fill); if (first) nodes[first] = { ...nodes[first], name: "Skin" };
    } else { const g = top(base); for (const q of L.el.kids) visit(q, L.m, L.op, {}, {}, g); }
  }
  // drop empty layers
  for (const id of [...kids]) { const q = nodes[id]; if (q?.kind === "group" && !q.children.length) { delete nodes[id]; const i = kids.indexOf(id); kids.splice(i, 1); names.splice(i, 1); } }
  const L: FaceLayers = { nodes, kids, textures, names }; if (P.ed && !opts.view) L.blend = applyFaceEdits(L, P.ed as Edits, width, dy); return L;      // your own changes on the drawing (core/faceCreator/edit.ts)
}

const R = 33;      // the stick person's head radius (quickFace)
/** The head group id of a character's Face Creator face (or null). */
export function fcHeadOf(s: Scene, charId: Id): Id | null {
  const ch = s.nodes[charId]; if (!ch || ch.kind !== "group") return null;
  return ch.children.find((c) => (s.nodes[c]?.extra as { faceCreator?: unknown } | undefined)?.faceCreator) ?? null;
}
export const faceParamsOf = (s: Scene, charId: Id): FaceParams | null => { const h = fcHeadOf(s, charId); return h ? (((s.nodes[h].extra as { faceCreator?: FaceParams }).faceCreator) ?? null) : null; };
/** Can this character take a Face Creator head? (a face made here before, or a stick-type head: Head / Face nodes on the head bone) */
export function canTakeFace(s: Scene, charId: Id): boolean {
  const ch = s.nodes[charId]; if (!ch || ch.kind !== "group" || !rigOf(ch)) return false;
  return !!fcHeadOf(s, charId) || ch.children.some((c) => s.nodes[c]?.name === "Head");
}
/** Put the face on the character as its head (replacing a stick head or the face made here before). */
export function applyFace(s: Scene, charId: Id, P: FaceParams): Scene {
  const ch = s.nodes[charId] as SceneNode & { children: Id[] }, rig = rigOf(ch); if (!rig) return s;
  const prev = fcHeadOf(s, charId);
  const old = prev ? [prev] : ch.children.filter((c) => /^(Head|Face|head)$/.test(s.nodes[c]?.name ?? "") && s.nodes[c]?.kind !== undefined);
  const headId = prev ?? old.find((c) => s.nodes[c].name === "Head") ?? old[0]; if (!headId) return s;
  const part = rig.parts.find((p) => p.node === headId) ?? rig.parts.find((p) => old.includes(p.node)); if (!part) return s;
  const hid = prev ?? charId + "_fchead";
  const nodes: Record<Id, SceneNode> = { ...s.nodes };
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; };
  for (const c of old) drop(c);
  const L = faceToLayers(P, hid, R * 1.9, R * 0.05);
  Object.assign(nodes, L.nodes);
  const keep: FaceParams = { ...P };
  nodes[hid] = { id: hid, kind: "group", name: "head", parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: L.kids, extra: { faceCreator: keep, ...(L.blend?.length ? { fcBlend: L.blend } : {}) } } as SceneNode;
  nodes[charId] = { ...ch, children: ch.children.flatMap((c) => (c === headId ? [hid] : old.includes(c) ? [] : [c])) } as SceneNode;
  let out: Scene = { ...s, nodes, textures: { ...(s.textures ?? {}), ...Object.fromEntries(L.textures.map((t) => [t.id, t])) } };
  if (!prev) out = setRig(out, charId, (q) => ({ ...q, parts: [...q.parts.filter((p) => !old.includes(p.node)), { node: hid, bone: part.bone, bind: part.bind }], order: q.order ? Object.fromEntries(Object.entries(q.order).map(([k, v]) => [k, (v ?? []).flatMap((c) => (c === headId ? [hid] : old.includes(c) ? [] : [c]))])) : q.order }));
  out = turnOnChar(ensure360(out, charId).scene, charId, hid, P, R * 1.9);
  return applyRigs(out);
}
/** A new stick person with this face as its head. */
export function addFaceCreatorChar(s: Scene, x: number, y: number, P: FaceParams, name = "Face Creator character"): { scene: Scene; id: Id } {
  const r = addStickPerson(s, x, y, 300, name);
  return { scene: applyFace(r.scene, r.id, P), id: r.id };
}

// ---- the face on ANY object (owner 2026-12-21: "face could be created and assign or attach to any object") ----
export type FaceWhat = "head" | "features";
/** Face only = the features for an object (a cup, a rock, a tree): no skin, hair, ears or neck. */
const FEATURES = new Set(["Eye L", "Eye R", "Eyes", "Brow L", "Brow R", "Brows", "Nose", "Mouth", "Marks", "Glasses", "Beard", "Moustache"]);
interface FcExtra { faceCreator: FaceParams; fcWhat?: FaceWhat; fcW?: number }
const fcOf = (n: SceneNode | undefined) => (n?.extra as Partial<FcExtra> | undefined)?.faceCreator ? (n!.extra as unknown as FcExtra) : null;
/** The Face Creator face an object / selection means: the face group itself, a part in it, the object wrapped with it, or a character's. */
export function fcFaceIn(s: Scene, id: Id | null | undefined): Id | null {
  for (let q = id ? s.nodes[id] : undefined, i = 0; q && i < 12; q = q.parent ? s.nodes[q.parent] : undefined, i++) {
    if (fcOf(q)) return q.id;
    if (q.kind === "group") { const c = q.children.find((k) => fcOf(s.nodes[k])); if (c) return c; }
  }
  return null;
}
/** What Apply does with this object: replace its stick head, put the face on a character's head bone, or on a plain object. */
export function targetOf(s: Scene, id: Id | null): { kind: "replace" | "rig" | "object" | "none"; id: Id | null; name: string } {
  if (!id || !s.nodes[id]) return { kind: "none", id: null, name: "" };
  let ch: SceneNode | undefined = s.nodes[id]; while (ch && !rigOf(ch) && ch.parent) ch = s.nodes[ch.parent];
  if (ch && rigOf(ch)) return { kind: canTakeFace(s, ch.id) ? "replace" : "rig", id: ch.id, name: ch.name };
  const f = fcFaceIn(s, id), host = f ? s.nodes[f].parent : null;
  if (f && host) { const w = s.nodes[host] as SceneNode & { children: Id[] }; const obj = w.children.find((c) => c !== f); return { kind: "object", id: obj ?? f, name: (obj ? s.nodes[obj].name : s.nodes[f].name) }; }
  return { kind: "object", id, name: s.nodes[id].name };
}
const boxOf = (s: Scene, ids: Id[], to: ReturnType<typeof affInv>) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (k: Id) => { const n = s.nodes[k]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape" || (n.extra as { isMask?: boolean } | undefined)?.isMask) return;
    const b = geomBox(n.geom), M = affMul(to, worldAff(s, n, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const q = affApply(M, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); } };
  ids.forEach(walk); return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
};
/** Fill (or refill) a face group with the face's layers; `what` = whole head or face only. */
export function fillFace(s: Scene, gid: Id, P: FaceParams, what: FaceWhat, width: number): Scene {
  const nodes = { ...s.nodes }, g = nodes[gid] as SceneNode & { children: Id[] };
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; };
  g.children.forEach(drop);
  const L = faceToLayers(P, gid, width, 0);
  let kids = L.kids;
  if (what === "features") { kids = L.kids.filter((k) => FEATURES.has(L.nodes[k].name)); const keep = new Set<Id>(); const mark = (k: Id) => { keep.add(k); const q = L.nodes[k]; if (q?.kind === "group") q.children.forEach(mark); }; kids.forEach(mark); for (const k of Object.keys(L.nodes)) if (!keep.has(k)) delete L.nodes[k]; }
  Object.assign(nodes, L.nodes);
  nodes[gid] = { ...g, children: kids, extra: { ...(g.extra ?? {}), faceCreator: { ...P }, fcWhat: what, fcW: width, fcBlend: L.blend?.length ? L.blend : undefined } } as SceneNode;
  return { ...s, nodes, textures: { ...(s.textures ?? {}), ...Object.fromEntries(L.textures.map((x) => [x.id, x])) } };
}
let FN = 0; const fid = (p: string) => p + Date.now().toString(36) + (++FN).toString(36);
/** Put the face on whatever is picked: a stick head is replaced; any other character gets it on its head bone; any object is wrapped with
 *  it (the object's place, keys and modifiers move to the group, as the Face step's object faces); a face made here before is refilled. */
export function attachFace(s: Scene, id: Id, P: FaceParams, what: FaceWhat): { scene: Scene; face: Id | null } {
  const tg = targetOf(s, id); if (!tg.id) return { scene: s, face: null };
  if (tg.kind === "replace" && what === "head") { const out = applyFace(s, tg.id, P); return { scene: out, face: fcHeadOf(out, tg.id) }; }
  const prev = fcFaceIn(s, tg.id);
  if (prev && (tg.kind !== "replace" || !fcHeadOf(s, tg.id))) { const w = (s.nodes[prev].extra as unknown as FcExtra).fcW ?? 60; let out = fillFace(s, prev, P, what, w); if (tg.kind !== "object") out = applyRigs(out); return { scene: out, face: prev }; }
  if (tg.kind === "replace" || tg.kind === "rig") {      // on the head bone, over the head's own drawing
    const ch = s.nodes[tg.id] as SceneNode & { children: Id[] }, r = rigOf(ch)!, hb = headBone(s, tg.id); if (!hb) return { scene: s, face: null };
    const heads = r.parts.filter((q) => q.bone === hb).map((q) => q.node), inv = affInv(worldAff(s, ch, false)), b = boxOf(s, heads, inv); if (!b) return { scene: s, face: null };
    const w = b.x1 - b.x0, h = b.y1 - b.y0, gid = fid(tg.id + "_fc"), width = Math.min(w, h) * (what === "head" ? 1 : 0.95);
    let out: Scene = { ...s, nodes: { ...s.nodes, [gid]: { id: gid, kind: "group", name: what === "head" ? "head (Face Creator)" : "Face (Face Creator)", parent: tg.id, visible: true, locked: false, opacity: 1, depth: 1, t: { x: (b.x0 + b.x1) / 2, y: b.y0 + h * (what === "head" ? 0.52 : 0.56), rot: 0, sx: 1, sy: 1 }, children: [] } as SceneNode, [tg.id]: { ...ch, children: [...ch.children, gid] } as SceneNode } };
    if (what === "head") for (const k of heads) out = { ...out, nodes: { ...out.nodes, [k]: { ...out.nodes[k], visible: false } } };      // the old head drawing is hidden (show it again in Layers)
    out = fillFace(out, gid, P, what, width);
    out = bindPart(out, tg.id, gid, hb);
    if (what === "head") out = turnOnChar(ensure360(out, tg.id).scene, tg.id, gid, P, width);      // the whole head turns with the face's 360 Turn
    return { scene: applyRigs(out), face: gid };
  }
  // any object: wrap it with the face
  const n = s.nodes[tg.id], b = boxOf(s, [tg.id], affInv(worldAff(s, n, false))); if (!b) return { scene: s, face: null };
  const w = b.x1 - b.x0, h = b.y1 - b.y0, wid = fid("fcw"), gid = fid("fc");
  const width = what === "head" ? Math.min(w, h) * 0.8 : Math.min(w, h * 1.1) * 0.85;
  const W: SceneNode = { id: wid, kind: "group", name: n.name + " (with face)", parent: n.parent, visible: n.visible, locked: false, opacity: 1, depth: n.depth, t: n.t, children: [tg.id, gid] } as SceneNode;
  const F: SceneNode = { id: gid, kind: "group", name: what === "head" ? "head (Face Creator)" : "Face (Face Creator)", parent: wid, visible: true, locked: false, opacity: 1, depth: n.depth, t: { x: (b.x0 + b.x1) / 2, y: b.y0 + h * (h > w * 1.4 ? 0.38 : 0.5), rot: 0, sx: 1, sy: 1 }, children: [] } as SceneNode;
  const nodes: Record<Id, SceneNode> = { ...s.nodes, [wid]: W, [gid]: F, [tg.id]: { ...n, parent: wid, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as SceneNode };
  let root = s.root;
  if (n.parent) { const pg = nodes[n.parent] as SceneNode & { children: Id[] }; nodes[n.parent] = { ...pg, children: pg.children.map((c) => (c === tg.id ? wid : c)) } as SceneNode; }
  else root = root.map((c) => (c === tg.id ? wid : c));
  let out: Scene = { ...s, nodes, root };
  const tr = s.anim?.tracks[tg.id];      // its move / turn / size keys now move the group (face and all)
  if (tr && Object.keys(tr).some((k) => k.startsWith("t."))) { const mine = Object.fromEntries(Object.entries(tr).filter(([k]) => k.startsWith("t."))), rest = Object.fromEntries(Object.entries(tr).filter(([k]) => !k.startsWith("t."))); out = { ...out, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [tg.id]: rest, [wid]: { ...(s.anim!.tracks[wid] ?? {}), ...mine } } } }; }
  if (s.mods?.some((m) => m.targets.includes(tg.id!))) out = { ...out, mods: s.mods.map((m) => (m.targets.includes(tg.id!) ? { ...m, targets: m.targets.map((x) => (x === tg.id ? wid : x)) } : m)) };
  return { scene: fillFace(out, gid, P, what, width), face: gid };
}
/** The face as an object of its own (nothing picked): a group of its layers at (x, y), `width` wide. */
export function addFaceObject(s: Scene, x: number, y: number, P: FaceParams, what: FaceWhat, width = 220): { scene: Scene; id: Id } {
  const gid = fid("fc"), out: Scene = { ...s, nodes: { ...s.nodes, [gid]: { id: gid, kind: "group", name: P.kind === "creature" ? "Creature face" : "Face", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [] } as SceneNode }, root: [...s.root, gid] };
  return { scene: fillFace(out, gid, P, what, width), id: gid };
}
/** The sliders of the Face Creator face this object / character carries (to edit it again). */
export function faceParamsFor(s: Scene, id: Id | null): FaceParams | null {
  if (!id) return null; const tg = targetOf(s, id), f = tg.id ? (tg.kind === "object" ? fcFaceIn(s, tg.id) : fcHeadOf(s, tg.id) ?? fcFaceIn(s, tg.id)) : null;
  return f ? (s.nodes[f].extra as unknown as FcExtra).faceCreator : null;
}

/** The face's 360 Turn on the character: its angle points, lattices and orders as the head's settings (Quick setup made if none), and its
 *  ✂ masks (clipped by the Face in every view - Cartoon Animator's masks are the same at every point). */
export function turnOnChar(s: Scene, charId: Id, hid: Id, P: FaceParams, width: number): Scene {
  const T: FcTurn = P.turn && Object.keys((P.turn as FcTurn).pts ?? {}).length ? (P.turn as FcTurn) : quickTurn(P, (P.turn as FcTurn) ?? defaultTurn());
  const g = s.nodes[hid] as SceneNode & { children: Id[] }; if (!g) return s;
  const ids: Record<string, Id> = {}; for (const c of g.children) { const n = s.nodes[c]; if (n && !ids[n.name]) ids[n.name] = c; }
  const inner: Record<string, Id> = {}; for (const sd of ["L", "R"]) if (s.nodes[irisId(hid, sd)]) inner["Iris " + sd] = irisId(hid, sd);      // the iris inside each eye: its own moves at the points
  let out = setRig(s, charId, (r) => ({ ...r, h360: toCharHead(T, hid, { ...ids, ...inner }, width), hx: r.hx ?? 0, hy: r.hy ?? 0 }));
  const melt = (g.extra as { fcBlend?: Blend[] } | undefined)?.fcBlend; out = setRig(out, charId, (r) => { const rest = (r.blend ?? []).filter((b) => !b.id.startsWith("fc")); return melt?.length || r.blend ? { ...r, blend: [...rest, ...(melt ?? [])] } : r; });      // 🫧 parts of the face that melt together
  const masked = Object.entries(T.mask ?? {}).filter(([, on]) => on).map(([n]) => ids[n]).filter(Boolean), face = ids.Face;
  if (face && headLayers(out, charId).length) { const all = Object.values(ids).filter((q) => q !== face); out = setMasked(out, charId, all, false, face); if (masked.length) out = setMasked(out, charId, masked, true, face); }
  return out;
}
