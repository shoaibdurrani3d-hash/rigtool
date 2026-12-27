// Character Mask (owner 2026-12-09, Cartoon Animator's Mask Editor: "create separate parts from a rasterised image and then animate them
// separately"). A picture (an imported PNG / JPEG or a Paint layer = a rect filled with one image) is split by painted masks into parts.
// Apply: the picture becomes a group that KEEPS the picture's id (its bones / FFD / keys / selection stay on it) holding the rest of the
// picture ("base") + one picture per mask layer, cut to its mask (feathered), each where it was - nothing moves on the page. Each part can
// be bound to a bone: it then follows only that bone and the bones below it (restrictSkin), so an arm can pass in front of the body.
// The masks stay in the group (extra.cmask, PNGs in scene.textures) so they can be edited and applied again.
import type { Id, Scene, SceneNode, ShapeNode, Texture } from "./types";

export interface MaskLayer { id: string; name: string; color: string; node: Id; bone?: string | null; mask?: string; hidden?: boolean; locked?: boolean }      // id "base" = the rest of the picture (no mask)
export interface CMask { src: string; k: number; ox: number; oy: number; W: number; H: number; layers: MaskLayer[]; keep: boolean; feather: number; bg: number | null; baseRest: boolean }      // layers back -> front; bg = Remove Background tolerance (null = off); baseRest = the rest follows only the bones no part uses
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

