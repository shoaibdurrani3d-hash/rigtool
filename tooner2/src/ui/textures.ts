// Texture fills (Stage 3): upload a picture (downscaled to <= 1024 px, kept in the scene) or make a custom vector pattern tile from selected shapes.
// The textures used by a scene live in scene.textures; "My textures" (localStorage, best effort) remembers them for other scenes.
import { geomBox, worldAff } from "../core/geom";
import { uid } from "../core/doc";
import type { Id, Scene, ShapeNode, Texture, TileShape } from "../core/types";

const KEY = "t2.mytex";
export function myTextures(): Texture[] { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
export function rememberTexture(t: Texture) {
  try { const all = [t, ...myTextures().filter((q) => q.id !== t.id)].slice(0, 24); localStorage.setItem(KEY, JSON.stringify(all)); }
  catch { /* storage full: the texture still lives in the scene file */ }
}
export function forgetTexture(id: string) { try { localStorage.setItem(KEY, JSON.stringify(myTextures().filter((q) => q.id !== id))); } catch { /* */ } }
export const withTexture = (s: Scene, t: Texture): Scene => (s.textures?.[t.id] ? s : { ...s, textures: { ...(s.textures ?? {}), [t.id]: t } });

// a picture file -> texture (longest side <= 1024 px; JPEG unless the picture has transparency)
export async function textureFromFile(file: File): Promise<Texture> {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const x = cv.getContext("2d")!; x.drawImage(bmp, 0, 0, w, h); bmp.close();
  const px = x.getImageData(0, 0, w, h).data; let alpha = false; for (let i = 3; i < px.length; i += 16) if (px[i] < 250) { alpha = true; break; }
  return { id: uid("tx"), name: file.name.replace(/\.[^.]+$/, ""), kind: "image", data: cv.toDataURL(alpha ? "image/png" : "image/jpeg", 0.86), w, h };
}
// selected shapes -> a vector pattern tile (their box is the tile; spacing adds room around them)
export function patternFromShapes(s: Scene, ids: Id[], spacing = 0): Texture | null {
  const shapes = ids.map((id) => s.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
  if (!shapes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const parts = shapes.map((n) => {
    const m = worldAff(s, n, false), b = geomBox(n.geom);
    for (const [px, py] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const X = m[0] * px + m[2] * py + m[4], Y = m[1] * px + m[3] * py + m[5]; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
    const sx = Math.hypot(m[0], m[1]) || 1, rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sy = (m[0] * m[3] - m[1] * m[2]) / sx;
    return { n, m, sx, sy, rot };
  });
  const pad = Math.max(0, spacing);
  const tile: TileShape[] = parts.map(({ n, m, sx, sy, rot }) => ({ geom: n.geom, fill: n.fill, stroke: n.stroke, t: { x: m[4] - x0 + pad, y: m[5] - y0 + pad, rot, sx, sy } }));
  return { id: uid("tx"), name: shapes.length === 1 ? shapes[0].name + " pattern" : "Pattern " + shapes.length + " shapes", kind: "vector", w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, shapes: tile };
}
