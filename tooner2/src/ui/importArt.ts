// Import art onto the canvas (owner 2026-12-07: "add the import option in app for SVG imports or image imports like png and jpeg files so I
// can test FFD and other tools"). An SVG = one group (its shapes inside, the file's own colours); a PNG / JPEG / WebP = a picture (a
// rectangle filled with the image, so FFD, free bones, warp... bend it like any shape). Placed in the middle of the frame, 60 % of its
// height, selected. Top bar > Import.
import type { Id, Scene, SceneNode, Texture } from "../core/types";
import { uid } from "../core/doc";
import { svgToParts } from "../gen/svg";
import { textureFromFile, withTexture } from "./textures";
import { useApp } from "./store";
import { makeBoneChar } from "../core/boneChar";
import { wm } from "./editorWindows";

const base = (id: Id, name: string, parent: Id | null) => ({ id, name, parent, visible: true, locked: false, opacity: 1, depth: 1 });
const fit = (s: Scene, w: number, h: number) => { const f = s.frame, k = (f.h * 0.6) / Math.max(1e-6, h); return Math.min(k, (f.w * 0.8) / Math.max(1e-6, w)); };

export function artFromSvg(s: Scene, src: string, name: string): { scene: Scene; id: Id } {
  const { parts, box, chains = [], groupNames = {} } = svgToParts(src); if (!parts.length) throw new Error("no shapes in this SVG");
  const gid = uid("g"), nodes: Record<Id, SceneNode> = { ...s.nodes }, kids: Id[] = [], cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  // P2 (owner: "SVG groups become layers"): the drawing's own groups (<g>) become groups inside it - a layered SVG = one part per group,
  // which the Bone Editor's Make Bone Character turns into one layer each. Groups that hold everything (a file's "Layer 1") are skipped.
  let lv = 0; while (chains.length && chains.every((c) => c.length > lv && c[lv] === chains[0][lv])) lv++;
  // an unnamed group that only wraps named groups (Ben's file: the body parts in one plain <g>, the face layers beside it) is looked through:
  // its named groups are the layers (it gave one "Group 1" layer for the whole body)
  const lvOf = (i: number) => { const c = chains[i] ?? []; let j = lv; while (j + 1 < c.length && !groupNames[c[j]] && c.slice(j + 1).some((g) => groupNames[g])) j++; return j; };
  const keyOf = (i: number) => (chains[i]?.[lvOf(i)] !== undefined ? "g" + chains[i][lvOf(i)] : "p" + i), count = new Map<string, number>(); parts.forEach((_, i) => count.set(keyOf(i), (count.get(keyOf(i)) ?? 0) + 1));
  const subs = new Map<string, Id>();
  parts.forEach((q, i) => {
    const key = keyOf(i), gn = key[0] === "g" ? groupNames[chains[i][lvOf(i)]] : undefined, many = (count.get(key) ?? 0) > 1;
    let par = gid; if (many) { let sg = subs.get(key); if (!sg) { sg = uid("g"); subs.set(key, sg); kids.push(sg); nodes[sg] = { ...base(sg, gn || "Group " + subs.size, gid), kind: "group", t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] } as SceneNode; } par = sg; }
    const id = uid("s"); if (par === gid) kids.push(id); else (nodes[par] as { children: Id[] }).children.push(id);
    nodes[id] = { ...base(id, (!many && gn) || q.name || name, par), opacity: q.opacity ?? 1, kind: "shape", t: { x: -cx, y: -cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...((q as { evenodd?: boolean }).evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke } as SceneNode;
  });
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

export const IMPORT_ACCEPT = ".svg,image/svg+xml,image/png,image/jpeg,image/webp,.psd,image/vnd.adobe.photoshop";
// at = where it was dropped on the canvas (world units); P3 (Cartoon Animator): in Animate an import is a bone character at once - a picture
// = the layer "Root" with Add Bone on; an SVG = one layer per group, each with a bone in its middle named after it; the Bone Editor and
// the Layer Manager open
export async function importFiles(files: FileList | File[] | null | undefined, at?: [number, number]) {
  const st = useApp.getState(), list = [...(files ?? [])]; if (!list.length) return;
  let s = st.doc.scene; const ids: Id[] = [], bad: string[] = [], psd: string[] = [];
  for (const f of list) {
    const name = f.name.replace(/\.[^.]+$/, "");
    try {
      if (/\.svg$/i.test(f.name) || f.type === "image/svg+xml") { const r = artFromSvg(s, await f.text(), name); s = r.scene; ids.push(r.id); }
      else if (/\.psd$/i.test(f.name) || f.type === "image/vnd.adobe.photoshop") { const { artFromPsd } = await import("./psd"), r = await artFromPsd(s, f); s = r.scene; ids.push(r.id); psd.push(`${f.name}: ${r.layers} layer${r.layers > 1 ? "s" : ""}${r.notes.length ? " (" + r.notes.join("; ") + ")" : ""}`); }
      else if (/^image\//.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)) { const r = artFromImage(s, await textureFromFile(f)); s = r.scene; ids.push(r.id); }
      else bad.push(f.name);
    } catch (e) { bad.push(`${f.name} (${(e as Error).message})`); }
  }
  const anim = st.mode === "animate";
  if (at) ids.forEach((id, i) => { const n = s.nodes[id]; if (n) s = { ...s, nodes: { ...s.nodes, [id]: { ...n, t: { ...n.t, x: at[0] + i * 30, y: at[1] + i * 30 } } } }; });
  if (anim) for (const id of ids) if (s.nodes[id]?.kind === "group" && (s.nodes[id] as { children: Id[] }).children.length > 1) s = makeBoneChar(s, id);
  if (ids.length) { st.setScene(s, ids.length > 1 ? `Import ${ids.length} files` : "Import " + list[0].name); useApp.getState().select(ids.slice(0, anim ? 1 : ids.length)); }
  if (anim && ids.length) { useApp.getState().setTool("fbones"); wm.open("lmgr", false); }
  useApp.getState().say(bad.length ? "Could not import: " + bad.join(", ") : psd.length && !anim ? "PSD opened, " + psd.join(" · ") + ". Every layer is a picture in the group: Layers panel" : anim && ids.length ? (s.nodes[ids[0]]?.kind === "group" ? "Imported as a bone character: one layer per group, each with a bone in its middle - Transform Bone (3) puts each on its joint, Connect joins them" : "Imported: Add Bone is on - click the joints (hip, chest, neck, head...), right-click ends a chain") : `Imported ${ids.length} file${ids.length > 1 ? "s" : ""} - selected (Animate > FFD / Bones to bend it)`);
}
