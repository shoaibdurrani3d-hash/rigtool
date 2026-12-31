// H1 AI views: a picture of the scene (or of what is picked) and a text go to any AI picture tool by copy and paste; what comes back is pasted
// (Ctrl+V anywhere, or dropped) into the gallery and becomes the background, a layer, or vector shapes. The app itself talks to no service.
import { create } from "zustand";
import { useState } from "react";
import { uid } from "../core/doc";
import type { Id, Scene, SceneNode, Texture } from "../core/types";
import { renderFrames } from "../render/exporter";
import { saveBinary } from "../platform";
import { artFromImage } from "./importArt";
import { openTrace } from "./traceWindow";
import { useApp } from "./store";

const S = () => useApp.getState();
interface Got { id: string; name: string; data: string; w: number; h: number }
export const useAI = create<{ got: Got[]; watch: boolean }>(() => ({ got: [], watch: false }));
const readFile = (f: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
/** pictures that come back go into the gallery (newest first) */
export async function takePictures(files: File[]) { for (const f of files) try { const data = await readFile(f), im = new Image(); im.src = data; await im.decode(); useAI.setState((q) => ({ got: [{ id: uid("ai"), name: `Picture ${q.got.length + 1}`, data, w: im.naturalWidth, h: im.naturalHeight }, ...q.got].slice(0, 24) })); } catch { S().say("This is not a picture that can be read"); } if (files.length) S().say("The picture is in AI views: use it as the background, a layer or shapes"); }

export const ASKS: { id: string; n: string; t: (what: string) => string }[] = [
  { id: "bg", n: "A background for it", t: (w) => `Paint the place around ${w}: a wide cartoon background only, without any character in it, in the same flat colours and the same clean dark lines as the attached picture. Keep the middle calm so a character can stand there. 16:9.` },
  { id: "left", n: "From the left", t: (w) => `Draw exactly the same ${w} as in the attached picture, seen from its left side, at the same size and height. Same colours, same line width, same clothes, plain white background.` },
  { id: "right", n: "From the right", t: (w) => `Draw exactly the same ${w} as in the attached picture, seen from its right side, at the same size and height. Same colours, same line width, same clothes, plain white background.` },
  { id: "back", n: "From behind", t: (w) => `Draw exactly the same ${w} as in the attached picture, seen from behind, at the same size and height. Same colours, same line width, plain white background.` },
  { id: "sheet", n: "All sides on one sheet", t: (w) => `A turnaround sheet of the same ${w} as in the attached picture: front, three-quarter, side, three-quarter back, back, next to each other, the same height, the same colours and lines, plain white background, no text.` },
  { id: "night", n: "The same at night", t: () => "The same picture at night: moonlight, warm light in the windows, nothing moved, the same flat cartoon colours and lines." },
  { id: "winter", n: "The same in winter", t: () => "The same picture in winter: snow on the ground, on roofs and branches, nothing moved, the same flat cartoon colours and lines." },
  { id: "clean", n: "Cleaner drawing", t: (w) => `Draw ${w} from the attached picture again as a clean flat cartoon: few colours, smooth dark outlines of one width, no texture, no text, plain white background.` }];

async function picture(only: boolean): Promise<Blob> {
  const s = S(), sc = s.doc.scene, f = Math.round(s.frame); let use: Scene = sc;
  if (only) { const tops = new Set<Id>(s.selection.map((q) => { let n = sc.nodes[q]; while (n?.parent && sc.nodes[n.parent]) n = sc.nodes[n.parent]; return n?.id; }).filter((q): q is Id => !!q)); use = { ...sc, root: sc.root.filter((q) => tops.has(q)), frame: { ...sc.frame, bg: "#ffffff" }, camera: sc.camera }; }
  let out: Blob | null = null; await renderFrames(use, { from: f, to: f, fps: sc.anim?.fps ?? 24, scale: 1, format: "png" }, { cancel: false }, async (cv) => { if (out) return; const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; c.getContext("2d")!.drawImage(cv, 0, 0); out = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png")); }); if (!out) throw new Error("the picture could not be made"); return out;
}
function background(sc: Scene, q: Got): Scene { const t: Texture = { id: uid("tx"), name: "Background " + q.name, kind: "image", data: q.data, w: q.w, h: q.h }, r = artFromImage(sc, t), n = r.scene.nodes[r.id], k = Math.max(sc.frame.w / q.w, sc.frame.h / q.h); return { ...r.scene, nodes: { ...r.scene.nodes, [r.id]: { ...n, name: "Background", depth: 0.3, t: { ...n.t, x: sc.frame.w / 2, y: sc.frame.h / 2, sx: k * 1.12, sy: k * 1.12 } } as SceneNode }, root: [r.id, ...r.scene.root.filter((z) => z !== r.id)] }; }      // (a little larger than the frame: it may slide with the camera)

export function AIViews() {
  const { got } = useAI(), sel = useApp((s) => s.selection), sc = useApp((s) => s.doc.scene), [only, setOnly] = useState(false), [ask, setAsk] = useState("bg"), [text, setText] = useState<string | null>(null), [busy, setBusy] = useState(""), one = sel.length > 0, name = one ? sc.nodes[sel[0]]?.name ?? "it" : "", what = only && one ? `the character or thing "${name}"` : "the scene", auto = ASKS.find((q) => q.id === ask)!.t(what), T = text ?? auto;
  const run = async (k: string, f: () => Promise<string>) => { setBusy(k); try { S().say(await f()); } catch (e) { S().say("⚠ " + (e as Error).message); } setBusy(""); };
  const copyPic = () => run("pic", async () => { const b = picture(only && one); try { await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); return "The picture is copied: paste it in your AI picture tool (Ctrl+V)"; } catch { const n = await saveBinary("scene.png", await b, { name: "Picture", extensions: ["png"] }); return n ? `Copying is not allowed here, so it is saved: ${n}` : "Not copied"; } });
  return <div className="aiv" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const l = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")); if (l.length) { e.preventDefault(); e.stopPropagation(); void takePictures(l); } }}>
    <div className="prop"><span>Picture of</span><div className="seg aiv-what"><button className={!only || !one ? "on" : ""} onClick={() => setOnly(false)}>The scene</button><button className={only && one ? "on" : ""} disabled={!one} title={one ? "Only what is picked, on white" : "Pick something first"} onClick={() => setOnly(true)}>{one ? name.slice(0, 14) : "What is picked"}</button></div></div>
    <div className="aiv-asks">{ASKS.map((q) => <button key={q.id} data-ask-ai={q.id} className={ask === q.id && text === null ? "on" : ""} onClick={() => { setAsk(q.id); setText(null); }}>{q.n}</button>)}</div>
    <textarea className="aiv-text" rows={5} value={T} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
    <div className="row"><button className="primary aiv-pic" disabled={!!busy} onClick={() => void copyPic()}>① {busy === "pic" ? "…" : "Copy the picture"}</button><button className="aiv-copy" onClick={() => void run("text", async () => { await navigator.clipboard.writeText(T); return "The text is copied"; })}>② Copy the text</button><button title="Save the picture as a PNG" className="aiv-save" disabled={!!busy} onClick={() => void run("save", async () => { const n = await saveBinary("scene.png", await picture(only && one), { name: "Picture", extensions: ["png"] }); return n ? "Saved " + n : "Not saved"; })}>⇩</button></div>
    <p className="dim">Paste both into the AI picture tool you use. Copy the result there, come back and press Ctrl+V here (or drop the file).</p>
    {got.map((q) => <div key={q.id} className="aiv-got" data-got={q.id}><img src={q.data} alt="" /><div><b>{q.name}</b> <span className="dim">{q.w} × {q.h}</span><div className="row"><button data-aig="bg" onClick={() => { S().setScene(background(S().doc.scene, q), "Background picture"); S().say("It is behind everything. Its Depth is 0.3: it moves a little with the camera"); }}>Background</button><button data-aig="layer" onClick={() => { const r = artFromImage(S().doc.scene, { id: uid("tx"), name: q.name, kind: "image", data: q.data, w: q.w, h: q.h }); S().setScene(r.scene, "Picture layer"); S().select([r.id]); }}>Layer</button><button data-aig="shapes" onClick={() => openTrace({ data: q.data, name: q.name })}>✨ Shapes</button><button title="Out of the list" onClick={() => useAI.setState((z) => ({ got: z.got.filter((w) => w.id !== q.id) }))}>✕</button></div></div></div>)}
  </div>;
}
