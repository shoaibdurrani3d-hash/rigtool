// Face library (port of FaceRigPanel): SVG packs -> feature variants whose
// contours are normalised (same point count, aligned start) so any eye, brow or
// mouth morphs smoothly into any other. Character packs give head, hair, beard...
import { collect, findFirst, mul, ownStyle, parseCss, parseTransform, parseXml, walkAll, type Style, type VecItem, type XNode } from "../rig/svg";
import type { P2, VNode, VPath } from "../vector/geom";
import { CHARS, EMOTIONS_SVG, FEATURES_SVG } from "./packdata";
import { KAOMOJI_SVG } from "./marks";

export interface Part { role: string; contours: VPath[]; fill: string | null; stroke: string | null; sw: number }
export interface Group { id: string; pivot: P2 | null; parts: Part[]; anchors: Record<string, P2> }
export interface FamLook { c: VPath; fill: string | null; stroke: string | null; sw: number }
export interface Variant { name: string; fam: Record<string, FamLook> }
export interface FamDef { key: string; role: string; slot: number; closed: boolean; n: number; z: number; fill: string | null; stroke: string | null }
export interface FType { variants: Record<string, Variant>; names: string[]; roles: string[]; fams: FamDef[] }
export interface CharPack { slots: Record<string, Group>; anchors: Record<string, P2> }
export interface FaceLib { types: Record<"eye" | "brow" | "mouth" | "extra", FType>; chars: Record<string, CharPack> }

const PREFIX = /^(eye_|brow_|mouth_|extra_|head_|hairBack_|hairFront_|beard_|mustache_|glasses_|hat_|anchors_)/;
const clean = (s?: string) => (s || "").replace(/_x([0-9a-fA-F]{2,4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/_\d+_$/, "");
function bboxCentre(paths: VPath[]): P2 | null {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
  return x0 > x1 ? null : [(x0 + x1) / 2, (y0 + y1) / 2];
}
function looks(items: VecItem[]): { fill: string | null; stroke: string | null; sw: number } {
  const ap = items[0]?.appearance.items || [];
  const f = ap.find((a) => a.kind === "fill"), s = ap.find((a) => a.kind === "stroke");
  return { fill: f && f.paint.type === "solid" ? f.paint.color : null, stroke: s && s.paint.type === "solid" ? s.paint.color : null, sw: s && s.kind === "stroke" ? s.width : 0 };
}
// SVG text -> prefixed groups, each split into role parts (white, pupil, line, inner...)
export function svgToGroups(text: string): Group[] {
  const doc = parseXml(text), svg = findFirst(doc, "svg");
  if (!svg) return [];
  let css: Record<string, Style> = {};
  walkAll(svg, (n) => { if (n.tag === "style") css = { ...css, ...parseCss(n.text) }; });
  const ids: Record<string, XNode> = {};
  walkAll(svg, (n) => { if (n.attrs.id) ids[n.attrs.id] = n; });
  const res: Group[] = [];
  const I: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  const walk = (n: XNode, M: typeof I, st: Style) => {
    for (const c of n.children) {
      if (c.tag !== "g") continue;
      const M2 = mul(M, parseTransform(c.attrs.transform)), s2 = { ...st, ...ownStyle(c, css) }, id = clean(c.attrs.id);
      if (id.startsWith("_")) continue;
      if (PREFIX.test(id)) res.push(readGroup(c, id, M2, s2));
      else walk(c, M2, s2);
    }
  };
  const readGroup = (c: XNode, id: string, M: typeof I, st: Style): Group => {
    const out: Group = { id, pivot: null, parts: [], anchors: {} }, byRole: Record<string, Part> = {};
    for (const kid of c.children) {
      const items: VecItem[] = [];
      collect(kid, M, st, items as never, css, ids, [], 1);
      const vec = items.filter((i) => i.kind === "vector");
      if (!vec.length) continue;
      const paths = vec.flatMap((i) => i.paths);
      const role0 = clean(kid.attrs.id);
      if (id.startsWith("anchors_")) { const pc = bboxCentre(paths); if (pc) out.anchors[role0.replace(/^anchor_/, "")] = pc; continue; }
      if (role0 === "pivot") { out.pivot = bboxCentre(paths); continue; }
      const role = role0 && !/^shape/.test(role0) ? role0 : "shape";
      let part = byRole[role];
      if (!part) { part = { role, contours: [], ...looks(vec) }; byRole[role] = part; out.parts.push(part); }
      part.contours.push(...paths);
    }
    return out;
  };
  walk(svg, parseTransform(svg.attrs.transform), ownStyle(svg, css));
  return res;
}

// ------------------------------------------------------------ morph prep
const cloneC = (c: VPath): VPath => ({ closed: c.closed, nodes: c.nodes.map((n) => ({ ...n })) });
function segLen(c: VPath, a: number) {
  const n = c.nodes.length, b = (a + 1) % n, A = c.nodes[a], B = c.nodes[b];
  const p1 = [A.x + A.ox, A.y + A.oy], p2 = [B.x + B.ix, B.y + B.iy];
  return Math.hypot(p1[0] - A.x, p1[1] - A.y) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(B.x - p2[0], B.y - p2[1]);
}
// split the longest segment at t = 0.5 (same outline, one more node)
function subdivide(c: VPath) {
  const n = c.nodes.length, last = c.closed ? n : n - 1;
  let best = 0, bl = -1;
  for (let k = 0; k < last; k++) { const l = segLen(c, k); if (l > bl) { bl = l; best = k; } }
  const a = best, b = (a + 1) % n, A = c.nodes[a], B = c.nodes[b];
  const p0: P2 = [A.x, A.y], p1: P2 = [A.x + A.ox, A.y + A.oy], p2: P2 = [B.x + B.ix, B.y + B.iy], p3: P2 = [B.x, B.y];
  const mid = (p: P2, q: P2): P2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const p01 = mid(p0, p1), p12 = mid(p1, p2), p23 = mid(p2, p3), p012 = mid(p01, p12), p123 = mid(p12, p23), m = mid(p012, p123);
  A.ox = p01[0] - p0[0]; A.oy = p01[1] - p0[1]; B.ix = p23[0] - p3[0]; B.iy = p23[1] - p3[1];
  c.nodes.splice(a + 1, 0, { x: m[0], y: m[1], ix: p012[0] - m[0], iy: p012[1] - m[1], ox: p123[0] - m[0], oy: p123[1] - m[1] });
}
const area = (c: VPath) => { let s = 0; const n = c.nodes.length; for (let k = 0; k < n; k++) { const p = c.nodes[k], q = c.nodes[(k + 1) % n]; s += p.x * q.y - q.x * p.y; } return s; };
function reverseC(c: VPath): VPath {
  const o: VNode[] = c.nodes.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
  if (c.closed) o.unshift(o.pop()!);
  return { closed: c.closed, nodes: o };
}
const d2 = (p: VNode, q: VNode) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
// same vertex count as ref and the matching start vertex, so the two morph cleanly
function alignTo(c: VPath, ref: VPath): VPath {
  const n = c.nodes.length;
  if (c.closed) {
    if ((area(c) < 0) !== (area(ref) < 0)) c = reverseC(c);
    let best = 0, bs = Infinity;
    for (let s = 0; s < n; s++) { let t = 0; for (let k = 0; k < n; k++) t += d2(c.nodes[(k + s) % n], ref.nodes[k]); if (t < bs) { bs = t; best = s; } }
    if (best) c = { closed: true, nodes: c.nodes.map((_, k) => c.nodes[(k + best) % n]) };
  } else if (d2(c.nodes[0], ref.nodes[0]) + d2(c.nodes[n - 1], ref.nodes[n - 1]) > d2(c.nodes[0], ref.nodes[n - 1]) + d2(c.nodes[n - 1], ref.nodes[0])) c = reverseC(c);
  return c;
}
const COLLAPSED = new Map<string, VPath>();
// a family squashed to a point (shared and read-only: built once per size)
export const collapsed = (n: number, closed: boolean): VPath => {
  const k = n + (closed ? "c" : "o");
  let c = COLLAPSED.get(k);
  if (!c) { c = { closed, nodes: Array.from({ length: n }, () => ({ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 })) }; COLLAPSED.set(k, c); }
  return c;
};
const ROLEORDER: Record<string, string[]> = { eye: ["white", "pupil", "shine", "spiral"], mouth: ["line", "inner", "tongue", "teeth", "detail", "tongueout"] };
function normalize(T: FType, type: string) {
  const fams: Record<string, { key: string; role: string; slot: number; closed: boolean; list: FamLook[] }> = {}, keys: string[] = [];
  for (const nm of T.names) for (const [key, look] of Object.entries(T.variants[nm].fam)) {
    if (!fams[key]) { fams[key] = { key, role: key.split("#")[0], slot: parseInt(key.split("#")[1], 10), closed: /c$/.test(key), list: [] }; keys.push(key); }
    fams[key].list.push(look);
  }
  const out: FamDef[] = [];
  for (const key of keys) {
    const f = fams[key];
    let M = f.closed ? 3 : 2;
    for (const l of f.list) M = Math.max(M, l.c.nodes.length);
    for (const l of f.list) while (l.c.nodes.length < M) subdivide(l.c);
    const ref = f.list[0].c;
    for (let i = 1; i < f.list.length; i++) f.list[i].c = alignTo(f.list[i].c, ref);
    const ro = (ROLEORDER[type] || []).indexOf(f.role);
    const z = (ro >= 0 ? ro : 50 + T.roles.indexOf(f.role)) * 10 + f.slot;
    out.push({ key, role: f.role, slot: f.slot, closed: f.closed, n: M, z, fill: f.list.find((l) => l.fill)?.fill || null, stroke: f.list.find((l) => l.stroke)?.stroke || null });
  }
  out.sort((a, b) => a.z - b.z);
  T.fams = out;
}
export function addFeatures(L: FaceLib, groups: Group[]) {
  for (const g of groups) {
    const t = g.id.slice(0, g.id.indexOf("_")) as keyof FaceLib["types"], name = g.id.slice(g.id.indexOf("_") + 1);
    const T = L.types[t];
    if (!T) continue;
    const piv = g.pivot || bboxCentre(g.parts.flatMap((p) => p.contours)) || [0, 0];
    const v: Variant = { name, fam: {} };
    for (const p of g.parts) {
      if (!T.roles.includes(p.role)) T.roles.push(p.role);
      p.contours.forEach((c0, ci) => {
        const c = cloneC(c0);
        for (const n of c.nodes) { n.x -= piv[0]; n.y -= piv[1]; }
        v.fam[p.role + "#" + ci + (c.closed ? "c" : "o")] = { c, fill: p.fill, stroke: p.stroke, sw: p.stroke ? p.sw : 0 };
      });
    }
    if (!T.variants[name]) T.names.push(name);
    T.variants[name] = v;
  }
}
export function finishLib(L: FaceLib) { for (const t of ["eye", "brow", "mouth"] as const) normalize(L.types[t], t); }
export function addChar(L: FaceLib, name: string, groups: Group[]) {
  const ch: CharPack = { slots: {}, anchors: {} };
  for (const g of groups) {
    const us = g.id.lastIndexOf("_"), slot = g.id.slice(0, us);
    if (slot === "anchors") ch.anchors = g.anchors; else ch.slots[slot] = g;
  }
  L.chars[name] = ch;
}
const newType = (): FType => ({ variants: {}, names: [], roles: [], fams: [] });
let LIB: FaceLib | null = null;
const extraSources: string[] = [];
// extra feature SVGs (kaomoji / anime shapes, user packs) join the library
export function registerFeatures(svg: string) { extraSources.push(svg); LIB = null; }
export function faceLib(): FaceLib {
  if (LIB) return LIB;
  const L: FaceLib = { types: { eye: newType(), brow: newType(), mouth: newType(), extra: newType() }, chars: {} };
  addFeatures(L, svgToGroups(FEATURES_SVG));
  addFeatures(L, svgToGroups(EMOTIONS_SVG));
  addFeatures(L, svgToGroups(KAOMOJI_SVG));
  for (const s of extraSources) addFeatures(L, svgToGroups(s));
  finishLib(L);
  for (const [n, s] of Object.entries(CHARS)) addChar(L, n, svgToGroups(s));
  LIB = L;
  return L;
}
// the look of one family for a variant (or collapsed when the variant lacks it)
export function famTarget(f: FamDef, v: Variant | undefined): FamLook & { used: boolean } {
  const d = v ? v.fam[f.key] : undefined;
  if (!d) return { c: collapsed(f.n, f.closed), fill: f.fill, stroke: f.stroke, sw: 0, used: false };
  return { c: d.c, fill: d.fill || f.fill, stroke: d.stroke || f.stroke, sw: d.sw, used: true };
}
