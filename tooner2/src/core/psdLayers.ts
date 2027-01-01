// PSD (Photoshop, also saved by Krita, Clip Studio, Affinity, Photopea...) <-> Tooner layers. Reading and writing the file itself is done
// by ag-psd (MIT, loaded only when a PSD is opened or saved: ui/psd.ts); this file is the part in between, with no browser needed:
//  - a read PSD -> Tooner nodes: every layer a picture (its name, place, opacity, eye), every layer group a group, the file's order kept;
//    a layer mask is put into the picture's transparency; empty layers are left out;
//  - rendered Tooner layers -> the layers of a PSD to write (cropped to what is painted).
import type { Id, SceneNode, Texture } from "./types";

export interface Pix { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export interface PLayer { name?: string; left?: number; top?: number; right?: number; bottom?: number; opacity?: number; hidden?: boolean; clipping?: boolean; blendMode?: string; imageData?: Pix; children?: PLayer[]; mask?: { left?: number; top?: number; right?: number; bottom?: number; defaultColor?: number; disabled?: boolean; imageData?: Pix }; adjustment?: unknown; text?: unknown }
export interface PDoc { width: number; height: number; children?: PLayer[]; imageData?: Pix }
const base = (id: Id, name: string, parent: Id | null) => ({ id, name, parent, visible: true, locked: false, opacity: 1, depth: 1 });
/** a layer's pixels with its mask put into their transparency (no mask: the same pixels) */
export function masked(l: PLayer): Pix | null {
  const img = l.imageData; if (!img || !img.width || !img.height) return null; const m = l.mask; if (!m || m.disabled || (!m.imageData && m.defaultColor === undefined)) return img;
  const out = new Uint8ClampedArray(img.data), L = l.left ?? 0, T = l.top ?? 0, ml = m.left ?? 0, mt = m.top ?? 0, mi = m.imageData, def = m.defaultColor ?? 255;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const mx = x + L - ml, my = y + T - mt, v = mi && mx >= 0 && my >= 0 && mx < mi.width && my < mi.height ? mi.data[(my * mi.width + mx) * 4] : def; if (v < 255) { const i = (y * img.width + x) * 4 + 3; out[i] = Math.round((out[i] * v) / 255); } }
  return { width: img.width, height: img.height, data: out };
}
const empty = (p: Pix) => { for (let i = 3; i < p.data.length; i += 4) if (p.data[i] > 2) return false; return true; };
/** the PSD as Tooner nodes: one group for the file (in the middle of the frame, made to fit it) with the layers inside, bottom first */
export function psdToNodes(psd: PDoc, name: string, frame: { w: number; h: number }, toTex: (img: Pix, name: string) => Texture, uid: (p: string) => Id): { nodes: SceneNode[]; root: Id; textures: Texture[]; notes: string[] } {
  const nodes: SceneNode[] = [], textures: Texture[] = [], W = psd.width, H = psd.height, k = Math.min((frame.h * 0.8) / Math.max(1, H), (frame.w * 0.8) / Math.max(1, W)), root = uid("g"); let clip = 0, blend = 0, none = 0, adj = 0;
  const walk = (list: PLayer[], parent: Id): Id[] => { const kids: Id[] = [];
    for (const l of list) { const nm = (l.name ?? "").trim() || "Layer";
      if (l.children) { const gid = uid("g"), ch = walk(l.children, gid); if (!ch.length) continue; nodes.push({ ...base(gid, nm, parent), visible: !l.hidden, opacity: l.opacity ?? 1, kind: "group", t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ch } as SceneNode); kids.push(gid); continue; }
      if (l.adjustment && !l.imageData?.width) { adj++; continue; }
      const img = masked(l); if (!img || empty(img)) { none++; continue; } if (l.clipping) clip++; if (l.blendMode && l.blendMode !== "normal" && l.blendMode !== "pass through") blend++;
      const t = toTex(img, nm), id = uid("s"), w = img.width, h = img.height, cx = (l.left ?? 0) + w / 2 - W / 2, cy = (l.top ?? 0) + h / 2 - H / 2; textures.push(t);
      nodes.push({ ...base(id, nm, parent), visible: !l.hidden, opacity: l.opacity ?? 1, kind: "shape", t: { x: cx, y: cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "texture", tex: t.id, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null } as SceneNode); kids.push(id); }
    return kids; };
  const kids = walk(psd.children ?? [], root);
  if (!kids.length && psd.imageData && !empty(psd.imageData)) { const t = toTex(psd.imageData, name), id = uid("s"); textures.push(t); nodes.push({ ...base(id, name, root), kind: "shape", t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: W, h: H }, fill: { type: "texture", tex: t.id, scale: W, angle: 0, ox: -W / 2, oy: -H / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null } as SceneNode); kids.push(id); }      // a flat file: its picture
  nodes.push({ ...base(root, name, null), kind: "group", t: { x: frame.w / 2, y: frame.h / 2, rot: 0, sx: k, sy: k }, children: kids } as SceneNode);
  const notes: string[] = []; if (blend) notes.push(`${blend} layer${blend > 1 ? "s" : ""} had a blend mode (Multiply, Screen…): shown as Normal`); if (clip) notes.push(`${clip} clipping layer${clip > 1 ? "s" : ""}: shown whole`); if (adj) notes.push(`${adj} adjustment layer${adj > 1 ? "s" : ""} left out`); if (none) notes.push(`${none} empty layer${none > 1 ? "s" : ""} left out`);
  return { nodes, root, textures, notes };
}
/** what is painted of a picture drawn once on black and once on white (the renderer has no see-through background): its own colours and
 *  transparency. Returns the pixels cropped to what is painted, or null when nothing is */
export function cutOut(onBlack: Pix, onWhite: Pix): { pix: Pix; left: number; top: number } | null {
  const w = onBlack.width, h = onBlack.height, B = onBlack.data, Wd = onWhite.data, A = new Uint8ClampedArray(w * h); let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0, p = 0; p < w * h; p++, i += 4) { const a = 255 - Math.max(Wd[i] - B[i], Wd[i + 1] - B[i + 1], Wd[i + 2] - B[i + 2]); A[p] = a < 3 ? 0 : a; if (A[p]) { const x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 < x0) return null; const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const p = (y + y0) * w + x + x0, a = A[p], o = (y * cw + x) * 4; if (!a) continue; out[o] = Math.min(255, Math.round((B[p * 4] * 255) / a)); out[o + 1] = Math.min(255, Math.round((B[p * 4 + 1] * 255) / a)); out[o + 2] = Math.min(255, Math.round((B[p * 4 + 2] * 255) / a)); out[o + 3] = a; }
  return { pix: { width: cw, height: ch, data: out }, left: x0, top: y0 };
}
/** a Tooner layer for the PSD: its name, what was rendered of it alone, or its children */
export interface OutLayer { name: string; cut?: { pix: Pix; left: number; top: number } | null; children?: OutLayer[]; hidden?: boolean }
export function toPsd(w: number, h: number, layers: OutLayer[], whole: Pix): PDoc {
  const conv = (l: OutLayer): PLayer | null => { if (l.children) { const ch = l.children.map(conv).filter((q): q is PLayer => !!q); return ch.length ? { name: l.name, hidden: l.hidden, children: ch, opacity: 1, blendMode: "pass through" } : null; } if (!l.cut) return null; const { pix, left, top } = l.cut; return { name: l.name, hidden: l.hidden, left, top, right: left + pix.width, bottom: top + pix.height, opacity: 1, blendMode: "normal", imageData: pix }; };
  return { width: w, height: h, children: layers.map(conv).filter((q): q is PLayer => !!q), imageData: whole };
}
