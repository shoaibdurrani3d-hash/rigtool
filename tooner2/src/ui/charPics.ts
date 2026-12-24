// Pictures of a character drawn by the app's own renderer (the same bends, masks, shading as on the canvas), one after the other in one
// hidden WebGL canvas: the Composer's preview and part pictures.
import type { Renderer } from "../render/renderer";
import type { Id, Scene } from "../core/types";
import { emptyScene } from "../core/doc";

export interface Box { x0: number; y0: number; x1: number; y1: number }
let G: { rd: Renderer; cv: HTMLCanvasElement; dirty: boolean } | null = null, Q: Promise<unknown> = Promise.resolve();
export const PIC_BG = "#ece6d8";
/** Draws character `id` of the scene (as posed) into `out`, the box fitted with a margin. Waits its turn; `live` = false when no longer wanted. */
export function drawChar(s: Scene, id: Id, box: Box, out: HTMLCanvasElement, live: () => boolean = () => true, bg = PIC_BG): Promise<void> {
  const job = Q.then(async () => {
    if (!live() || !out.width || !out.height) return;
    if (!G) { const { Renderer } = await import("../render/renderer"), cv = document.createElement("canvas"), rd = new Renderer(cv), g = { rd, cv, dirty: false }; rd.showFrame = false; rd.onDirty = () => { g.dirty = true; }; G = g; }
    const g = G, W = out.width, H = out.height; if (g.cv.width !== W || g.cv.height !== H) { g.cv.width = W; g.cv.height = H; }
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, m = Math.max(bw, bh) * 0.05, zoom = Math.min(W / (bw + 2 * m), H / (bh + 2 * m)), e = emptyScene();
    // only this character, on a frame that covers the picture (its background colour is the paper)
    const fw = Math.max(1, W / zoom), fh = Math.max(1, H / zoom), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, root = s.nodes[id], t = root.t;
    const sc: Scene = { ...e, textures: s.textures, lib: s.lib, fonts: s.fonts, frame: { w: fw, h: fh, bg }, nodes: { ...s.nodes, [id]: { ...root, parent: null, visible: true, opacity: 1, t: { ...t, x: t.x - cx + fw / 2, y: t.y - cy + fh / 2 } } }, root: [id] };
    const view = { cx: fw / 2, cy: fh / 2, zoom }; g.dirty = false;
    let st = g.rd.render(sc, view, W, H, 1, undefined, 0);
    for (let k = 0; k < 40 && (st.queued > 0 || g.dirty); k++) { g.dirty = false; await g.rd.idle(); if (!st.queued) await new Promise((r) => setTimeout(r, 16)); if (G !== g || !live()) return; st = g.rd.render(sc, view, W, H, 1, undefined, 0); }
    const x = out.getContext("2d"); if (!x) return; x.clearRect(0, 0, W, H); x.drawImage(g.cv, 0, 0);
  });
  Q = job.catch((e) => { console.error("character picture:", e); }); return Q as Promise<void>;
}
export function releaseCharPics() { const g = G; G = null; if (g) { g.rd.dispose(); (g.cv.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); } }
