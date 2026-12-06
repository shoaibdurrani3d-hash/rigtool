// Import art onto the canvas (owner 2026-12-07: "add the import option in app for SVG imports or image imports like png and jpeg files so I
// can test FFD and other tools"). An SVG = one group (its shapes inside, the file's own colours); a PNG / JPEG / WebP = a picture (a
// rectangle filled with the image, so FFD, free bones, warp... bend it like any shape). Placed in the middle of the frame, 60 % of its
// height, selected. Top bar > Import.
import type { Id, Scene, SceneNode, Texture } from "../core/types";
import { uid } from "../core/doc";
import { svgToParts } from "../gen/svg";
import { textureFromFile, withTexture } from "./textures";
import { useApp } from "./store";

const base = (id: Id, name: string, parent: Id | null) => ({ id, name, parent, visible: true, locked: false, opacity: 1, depth: 1 });
const fit = (s: Scene, w: number, h: number) => { const f = s.frame, k = (f.h * 0.6) / Math.max(1e-6, h); return Math.min(k, (f.w * 0.8) / Math.max(1e-6, w)); };

export function artFromSvg(s: Scene, src: string, name: string): { scene: Scene; id: Id } {
  const { parts, box } = svgToParts(src); if (!parts.length) throw new Error("no shapes in this SVG");
  const gid = uid("g"), nodes: Record<Id, SceneNode> = { ...s.nodes }, kids: Id[] = [], cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  for (const q of parts) {
    const id = uid("s"); kids.push(id);
    nodes[id] = { ...base(id, q.name || name, gid), opacity: q.opacity ?? 1, kind: "shape", t: { x: -cx, y: -cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...((q as { evenodd?: boolean }).evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke } as SceneNode;
  }
  const k = fit(s, box.x1 - box.x0, box.y1 - box.y0);
  nodes[gid] = { ...base(gid, name, null), kind: "group", t: { x: s.frame.w / 2, y: s.frame.h / 2, rot: 0, sx: k, sy: k }, children: kids } as SceneNode;
  return { scene: { ...s, nodes, root: [...s.root, gid] }, id: gid };
}

export function artFromImage(s: Scene, t: Texture): { scene: Scene; id: Id } {
  const id = uid("s"), w = t.w, h = t.h, k = fit(s, w, h), s1 = withTexture(s, t);
  const n = { ...base(id, t.name, null), kind: "shape", t: { x: s.frame.w / 2, y: s.frame.h / 2, rot: 0, sx: k, sy: k },
    geom: { type: "rect", w, h }, fill: { type: "texture", tex: t.id, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null } as SceneNode;
  return { scene: { ...s1, nodes: { ...s1.nodes, [id]: n }, root: [...s1.root, id] }, id };
}

export const IMPORT_ACCEPT = ".svg,image/svg+xml,image/png,image/jpeg,image/webp";
export async function importFiles(files: FileList | File[] | null | undefined) {
  const st = useApp.getState(), list = [...(files ?? [])]; if (!list.length) return;
  let s = st.doc.scene; const ids: Id[] = [], bad: string[] = [];
  for (const f of list) {
    const name = f.name.replace(/\.[^.]+$/, "");
    try {
      if (/\.svg$/i.test(f.name) || f.type === "image/svg+xml") { const r = artFromSvg(s, await f.text(), name); s = r.scene; ids.push(r.id); }
      else if (/^image\//.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)) { const r = artFromImage(s, await textureFromFile(f)); s = r.scene; ids.push(r.id); }
      else bad.push(f.name);
    } catch (e) { bad.push(`${f.name} (${(e as Error).message})`); }
  }
  if (ids.length) { st.setScene(s, ids.length > 1 ? `Import ${ids.length} files` : "Import " + list[0].name); useApp.getState().select(ids); }
  useApp.getState().say(bad.length ? "Could not import: " + bad.join(", ") : `Imported ${ids.length} file${ids.length > 1 ? "s" : ""} - selected (Animate > FFD / Bones to bend it)`);
}
