// Character Mask (owner 2026-12-09, Cartoon Animator's Mask Editor: "create separate parts from a rasterised image and then animate them
// separately"). A picture (an imported PNG / JPEG or a Paint layer = a rect filled with one image) is split by painted masks into parts.
// Apply: the picture becomes a group that KEEPS the picture's id (its bones / FFD / keys / selection stay on it) holding the rest of the
// picture ("base") + one picture per mask layer, cut to its mask (feathered), each where it was - nothing moves on the page. Each part can
// be bound to a bone: it then follows only that bone and the bones below it (restrictSkin), so an arm can pass in front of the body.
// The masks stay in the group (extra.cmask, PNGs in scene.textures) so they can be edited and applied again.
import type { GroupNode, Id, Scene, SceneNode, ShapeNode, Texture } from "./types";
import { uid } from "./doc";
import type { SkinBind } from "./freeBones";

export interface MaskLayer { id: string; name: string; color: string; node: Id; bone?: string | null; mask?: string; hidden?: boolean; locked?: boolean }      // id "base" = the rest of the picture (no mask)
export interface CMask { src: string; k: number; ox: number; oy: number; W: number; H: number; layers: MaskLayer[]; keep: boolean; feather: number; bg: number | null; baseRest: boolean }      // layers back -> front; bg = Remove Background tolerance (null = off); baseRest = the rest follows only the bones no part uses
export const MASK_COLORS = ["#ff3b30", "#2f6fd0", "#2fb35a", "#ff9f0a", "#af52de", "#00b3c7", "#ff375f", "#ffd60a"];
export const cmaskOf = (n: SceneNode | undefined): CMask | null => (n?.kind === "group" && (n.extra as { cmask?: CMask } | undefined)?.cmask) || null;

// a picture: a rect shape filled with one image texture (its pixel (px, py) is at (ox + px k, oy + py k) in the shape's own units)
export function pictureOf(s: Scene, id: Id | null | undefined): { n: ShapeNode; tex: Texture & { kind: "image" }; k: number; ox: number; oy: number } | null {
  const n = id ? s.nodes[id] : undefined; if (!n || n.kind !== "shape" || n.fill?.type !== "texture" || n.geom.type !== "rect" || n.fill.angle) return null;
  const tex = s.textures?.[n.fill.tex]; if (!tex || tex.kind !== "image") return null;
  return { n, tex, k: n.fill.scale / Math.max(1, tex.w), ox: n.fill.ox, oy: n.fill.oy };
}
// what the Character Mask works on from a selection: an applied group, a part / the rest inside one, or a plain picture
export function maskTarget(s: Scene, id: Id | null | undefined): Id | null {
  if (!id || !s.nodes[id]) return null; if (cmaskOf(s.nodes[id])) return id;
  const par = s.nodes[id].parent; if (par && cmaskOf(s.nodes[par])) return par;
  if (pictureOf(s, id)) return id;
  const n = s.nodes[id]; if (n.kind === "group" && (n.extra as { null?: boolean } | undefined)?.null && n.children[0]) return maskTarget(s, n.children[0]);      // a Null: what it holds
  return null;
}

type Cv = OffscreenCanvas;
export const canvas = (w: number, h: number): Cv => { const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); c.getContext("2d"); return c; };
export async function decode(data: string, w: number, h: number): Promise<Cv> {
  const c = canvas(w, h), bm = await createImageBitmap(await (await fetch(data)).blob()); c.getContext("2d")!.drawImage(bm, 0, 0, c.width, c.height); bm.close?.(); return c;
}
export async function toDataURL(cv: Cv): Promise<string> {
  const b = await cv.convertToBlob({ type: "image/png" });
  return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}

// colour threshold (the magic wand / Remove Background): pixels whose colour is within tol (0..255, the largest channel difference) of
// the seed colour; contiguous = only those joined to the seeds. Returns 1 byte per pixel (1 = in).
export function colourSelect(px: Uint8ClampedArray, W: number, H: number, seeds: number[], tol: number, contiguous = true): Uint8Array {
  const out = new Uint8Array(W * H); if (!seeds.length) return out;
  const s0 = seeds[0] * 4, r0 = px[s0], g0 = px[s0 + 1], b0 = px[s0 + 2], a0 = px[s0 + 3];
  const near = (i: number) => { const j = i * 4; if (a0 < 16 && px[j + 3] < 16) return true; return Math.max(Math.abs(px[j] - r0), Math.abs(px[j + 1] - g0), Math.abs(px[j + 2] - b0), Math.abs(px[j + 3] - a0)) <= tol; };
  if (!contiguous) { for (let i = 0; i < W * H; i++) if (near(i)) out[i] = 1; return out; }
  const st: number[] = []; for (const q of seeds) if (near(q) && !out[q]) { out[q] = 1; st.push(q); }
  while (st.length) { const i = st.pop()!, x = i % W, y = (i - x) / W;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const q = ny * W + nx; if (!out[q] && near(q)) { out[q] = 1; st.push(q); } } }
  return out;
}
// Remove Background: the colour round the picture's edge (its top-left corner), joined to the edge
export function backgroundOf(px: Uint8ClampedArray, W: number, H: number, tol: number): Uint8Array {
  const seeds: number[] = []; for (let x = 0; x < W; x++) seeds.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) seeds.push(y * W, y * W + W - 1);
  return colourSelect(px, W, H, seeds, tol, true);
}
// a 0/1 selection -> a mask canvas (white, alpha = in)
export function selCanvas(sel: Uint8Array, W: number, H: number): Cv {
  const c = canvas(W, H), x = c.getContext("2d")!, im = x.createImageData(W, H);
  for (let i = 0; i < sel.length; i++) if (sel[i]) { const j = i * 4; im.data[j] = im.data[j + 1] = im.data[j + 2] = 255; im.data[j + 3] = 255; }
  x.putImageData(im, 0, 0); return c;
}
const feathered = (m: Cv, f: number): Cv => { if (f <= 0) return m; const c = canvas(m.width, m.height), x = c.getContext("2d")!; x.filter = `blur(${f}px)`; x.drawImage(m, 0, 0); return c; };
function bboxOf(c: Cv, pad = 2): { x: number; y: number; w: number; h: number } | null {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const bindOf = (L: MaskLayer, all: MaskLayer[], baseRest: boolean): SkinBind | undefined => {
  if (L.id !== "base") return L.bone ? { only: [L.bone] } : undefined;
  const used = all.filter((q) => q.id !== "base" && q.bone).map((q) => q.bone!); return baseRest && used.length ? { not: used } : undefined;
};

// Apply: the picture (or an applied group again) -> the group of parts. masks: layer id -> its mask canvas (the picture's pixel size)
export async function applyMask(s: Scene, id: Id, src: Cv, masks: Map<string, Cv>, cm: Omit<CMask, "src" | "k" | "ox" | "oy" | "W" | "H">): Promise<Scene> {
  const old = s.nodes[id], prev = cmaskOf(old), pic = prev ? null : pictureOf(s, id); if (!prev && !pic) throw new Error("not a picture");
  const W = src.width, H = src.height, k = prev ? prev.k : pic!.k, ox = prev ? prev.ox : pic!.ox, oy = prev ? prev.oy : pic!.oy;
  const textures = { ...(s.textures ?? {}) }, nodes = { ...s.nodes };
  const srcTex = prev?.src ?? pic!.tex.id;
  // the old pictures of this group leave the scene (undo keeps them)
  if (prev) { for (const L of prev.layers) { const n = s.nodes[L.node]; if (n?.kind === "shape" && n.fill?.type === "texture" && n.fill.tex !== srcTex) delete textures[n.fill.tex]; if (L.mask) delete textures[L.mask]; } }
  const bg = cm.bg !== null && cm.bg !== undefined ? selCanvas(backgroundOf(src.getContext("2d")!.getImageData(0, 0, W, H).data, W, H, cm.bg), W, H) : null;
  const tmpl: ShapeNode = pic ? pic.n : (Object.values(s.nodes).find((n) => n.parent === id && n.kind === "shape") as ShapeNode);
  const layers: MaskLayer[] = [], kids: Id[] = [];
  for (const L0 of cm.layers) {
    const keepId = !!prev && !!L0.node && s.nodes[L0.node]?.parent === id, L: MaskLayer = { ...L0, node: keepId ? L0.node : uid("s") }, was = keepId ? (s.nodes[L.node] as ShapeNode) : undefined;
    const c = canvas(W, H), x = c.getContext("2d")!;
    let box = { x: 0, y: 0, w: W, h: H };
    if (L.id === "base") {
      x.drawImage(src, 0, 0);
      if (!cm.keep) { x.globalCompositeOperation = "destination-out"; for (const q of cm.layers) { const m = q.id !== "base" ? masks.get(q.id) : null; if (m) x.drawImage(feathered(m, cm.feather), 0, 0); } }
      if (bg) { x.globalCompositeOperation = "destination-out"; x.drawImage(bg, 0, 0); }
    } else {
      const m = masks.get(L.id); if (!m) continue; const mf = feathered(m, cm.feather), bb = bboxOf(mf); if (!bb) continue; box = bb;
      x.drawImage(src, 0, 0); x.globalCompositeOperation = "destination-in"; x.drawImage(mf, 0, 0);
      if (bg) { x.globalCompositeOperation = "destination-out"; x.drawImage(bg, 0, 0); }
      const mt: Texture = { id: uid("cm"), name: L.name + " mask", kind: "image", data: await toDataURL(m), w: W, h: H }; textures[mt.id] = mt; L.mask = mt.id;
    }
    const crop = canvas(box.w, box.h); crop.getContext("2d")!.drawImage(c, -box.x, -box.y);
    const t: Texture = { id: uid("cp"), name: (old.name || "Picture") + " · " + L.name, kind: "image", data: await toDataURL(crop), w: box.w, h: box.h }; textures[t.id] = t;
    const w = box.w * k, h = box.h * k, cx = ox + (box.x + box.w / 2) * k, cy = oy + (box.y + box.h / 2) * k;
    // a part sits where its pixels were, its centre = its pivot; one moved before keeps its own offset from there
    const pcx = Number((was?.extra as { cx?: number } | undefined)?.cx ?? cx), pcy = Number((was?.extra as { cy?: number } | undefined)?.cy ?? cy);
    const ex: Record<string, unknown> = { ...((was?.extra ?? (L.id === "base" ? tmpl.extra : {})) as Record<string, unknown>), cpart: L.id, fbBind: bindOf(L, cm.layers, cm.baseRest), cx, cy }; delete ex.paint;
    const n: ShapeNode = { ...tmpl, ...(was ?? {}), id: L.node, kind: "shape", name: L.name, parent: id, visible: !L.hidden, locked: !!L.locked, opacity: was?.opacity ?? 1, depth: tmpl.depth,
      t: was ? { ...was.t, x: cx + (was.t.x - pcx), y: cy + (was.t.y - pcy) } : { x: cx, y: cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h },
      fill: { type: "texture", tex: t.id, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null, extra: ex };
    nodes[L.node] = n; layers.push(L); kids.push(L.node);
  }
  for (const L of prev?.layers ?? []) if (!layers.some((q) => q.node === L.node)) delete nodes[L.node];      // deleted layers
  const cmask: CMask = { src: srcTex, k, ox, oy, W, H, layers, keep: cm.keep, feather: cm.feather, bg: cm.bg, baseRest: cm.baseRest };
  const g: GroupNode = prev ? { ...(old as GroupNode), children: kids, extra: { ...old.extra, cmask } }
    : { id, kind: "group", name: old.name, parent: old.parent, visible: old.visible, locked: old.locked, opacity: old.opacity, depth: old.depth, t: { ...old.t }, children: kids, extra: { cmask } };
  nodes[id] = g;
  return { ...s, nodes, textures };
}
// the layer's bone binding / visibility / lock / order / name changed (no new pixels): the nodes and the stored layers follow
export function editLayers(s: Scene, id: Id, layers: MaskLayer[], baseRest?: boolean): Scene {
  const g = s.nodes[id] as GroupNode, cm = cmaskOf(g); if (!cm) return s; const br = baseRest ?? cm.baseRest, nodes = { ...s.nodes };
  for (const L of layers) { const n = nodes[L.node] as ShapeNode | undefined; if (!n) continue; nodes[L.node] = { ...n, name: L.name, visible: !L.hidden, locked: !!L.locked, extra: { ...n.extra, fbBind: bindOf(L, layers, br) } }; }
  const kids = layers.map((L) => L.node).filter((n) => nodes[n]);
  nodes[id] = { ...g, children: [...kids, ...g.children.filter((c) => !kids.includes(c))], extra: { ...g.extra, cmask: { ...cm, layers, baseRest: br } } };
  return { ...s, nodes };
}
