// PSD in and out (File menu; a .psd dropped on the canvas). The PSD library (ag-psd) is loaded only here, when it is needed.
//  - Open / import: every layer a picture with its name, place, opacity and eye; layer groups are groups; in Animate it is a bone character
//    at once, one part per layer (as an SVG with groups).
//  - Save as PSD: every top layer of the scene is a PSD layer (see-through where nothing is painted); a character or a group is a PSD
//    group with one layer per part. Drawn as the scene looks at the playhead.
import { uid } from "../core/doc";
import { cutOut, psdToNodes, toPsd, type OutLayer, type PDoc, type Pix } from "../core/psdLayers";
import type { Id, Scene, SceneNode, Texture } from "../core/types";
import { saveBinary } from "../platform";
import { renderStills } from "../render/exporter";
import { useApp } from "./store";
import { withTexture } from "./textures";

const MAX = 1536;      // a layer's longest side in the project (a PSD of a character has many layers: the file stays small enough)
function texOf(img: Pix, name: string): Texture {
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const k = Math.min(1, MAX / Math.max(img.width, img.height)); let out = cv; if (k < 1) { out = document.createElement("canvas"); out.width = Math.max(1, Math.round(img.width * k)); out.height = Math.max(1, Math.round(img.height * k)); const x = out.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, out.width, out.height); }
  return { id: uid("tx"), name, kind: "image", data: out.toDataURL("image/png"), w: out.width, h: out.height } as Texture;
}
/** a PSD file as a group of picture layers in the scene */
export async function artFromPsd(s: Scene, file: File): Promise<{ scene: Scene; id: Id; notes: string[]; layers: number }> {
  const { readPsd } = await import("ag-psd"), name = file.name.replace(/\.[^.]+$/, "");
  let psd: PDoc; try { psd = readPsd(await file.arrayBuffer(), { useImageData: true, skipThumbnail: true }) as unknown as PDoc; } catch (e) { throw new Error("not a PSD file this can read: " + (e as Error).message); }
  const r = psdToNodes(psd, name, s.frame, texOf, uid); let out = s; for (const t of r.textures) out = withTexture(out, t);
  const nodes = { ...out.nodes }; for (const n of r.nodes) nodes[n.id] = n; const layers = r.nodes.filter((n) => n.kind === "shape").length; if (!layers) throw new Error("no layers with a picture in it");
  return { scene: { ...out, nodes, root: [...out.root, r.root] }, id: r.root, notes: r.notes, layers };
}
const only = (s: Scene, rootId: Id, child?: Id): Scene => { const g = s.nodes[rootId]; return { ...s, root: [rootId], nodes: child && g.kind === "group" ? { ...s.nodes, [rootId]: { ...g, children: [child] } as SceneNode } : s.nodes }; };
/** the scene as it looks at the playhead, as the layers of a PSD file (null = nothing to save) */
export async function psdOfScene(scene: Scene, frame: number, onProgress?: (done: number, total: number) => void): Promise<Uint8Array | null> {
  type Job = { sc: Scene; out: OutLayer }; const jobs: Job[] = [], top: OutLayer[] = [];      // (every layer of the file is known before anything is drawn: the file has the order of the scene)
  for (const rid of scene.root) { const n = scene.nodes[rid]; if (!n || n.visible === false) continue; const kids = n.kind === "group" && !(n as { gen?: unknown }).gen ? n.children.filter((c) => scene.nodes[c] && scene.nodes[c].visible !== false) : [];
    if (kids.length > 1 && kids.length <= 80) { const g: OutLayer = { name: n.name, children: [] }; top.push(g); for (const c of kids) { const l: OutLayer = { name: scene.nodes[c].name }; g.children!.push(l); jobs.push({ sc: only(scene, rid, c), out: l }); } }
    else { const l: OutLayer = { name: n.name }; top.push(l); jobs.push({ sc: only(scene, rid), out: l }); } }
  if (!jobs.length) return null; const scale = Math.min(1, 4096 / Math.max(scene.frame.w, scene.frame.h)); let black: ImageData | null = null, whole: Pix | null = null;
  const size = await renderStills([...jobs.map((j) => j.sc), scene], frame, scale, ["#000000", "#ffffff"], (pix, i, b) => {
    if (i === jobs.length) { if (b === 0) whole = pix; return; }      // the whole picture (what programs show that do not read layers)
    if (b === 0) black = pix; else jobs[i].out.cut = cutOut(black!, pix);
  }, { cancel: false, onProgress });
  const { writePsdUint8Array } = await import("ag-psd"); return writePsdUint8Array(toPsd(size.w, size.h, top, whole!) as never, { generateThumbnail: false });
}
export async function savePsd() {
  const st = useApp.getState(); st.say("Making the PSD: every layer is drawn by itself…");
  try { const data = await psdOfScene(st.doc.scene, st.frame, (d, t) => { if (d % 6 === 0) useApp.getState().say(`Making the PSD: ${Math.round((d / t) * 100)} %`); }); if (!data) { st.say("Nothing to save: the scene is empty"); return; }
    const name = (st.doc.meta.name || "scene").replace(/[^\w.-]+/g, "_") + ".psd", got = await saveBinary(name, new Blob([data as BlobPart], { type: "image/vnd.adobe.photoshop" }), { name: "Photoshop file", extensions: ["psd"] });
    useApp.getState().say(got ? `Saved ${got}: the scene at frame ${st.frame}, one PSD layer per layer, a character as a group of its parts` : "Not saved"); }
  catch (e) { useApp.getState().say("Could not make the PSD: " + (e as Error).message); }
}
