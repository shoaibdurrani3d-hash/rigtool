// P3 step 2: Cartoon Animator's Mask Editor on a LAYER (owner-approved mockup p3_mock; CTA transcripts: Duplicate Layer -> "edit mask for the
// newly added layer" -> mask out everything but the limb -> Remove Background -> fix the Root's mask with the eraser).
// Brush = mask out (hide), Eraser = bring back, Lasso = fill an area fast (Alt = bring back), Magic Wand = by colour (Tolerance); Feather,
// Size, Hardness, Strength, Clear; Mask Color / Opacity; Show Reference Point (the bones). The editor stays open while you click other
// layers (on the canvas or in the Layer Manager): it works on the selected layer. Each stroke is applied at once (one undo step);
// Cancel puts back every layer as it was when the editor opened. Remove Background ▸ fix parent: this layer's visible part is cut out of
// the layer it was made from, and the editor goes to that layer with the Eraser ready.
import { create } from "zustand";
import { useEffect } from "react";
import type { Id, Scene, ShapeNode, Texture } from "../core/types";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { GuideButton } from "./guideView";
import { affApply, affInv, worldAff } from "../core/geom";
import { canvas, colourSelect, decode, selCanvas } from "../core/charMask";
import { addImageToBone, bakeLayer, cutFromParent, duplicateLayer, layerPicture, lmaskOf, objectToBone, parentLayerOf, toCharGroup, type Crop, type LMask } from "../core/layerMask";
import { isBoneChar, layerOf } from "../core/freeBones";
import { hitTest } from "./hit";
import { boneHooks, curLayer, drawBones, fbMod, fbTarget, registerBoneAction, targetOf, useBoneEd } from "./boneEditor";
import { wm } from "./editorWindows";
import { uid } from "../core/doc";

type Mode = "brush" | "eraser" | "lasso" | "wand";
type Cv = OffscreenCanvas;
interface LMk { mode: Mode; size: number; hard: number; strength: number; tol: number; feather: number; color: string; opacity: number; refs: boolean; rev: number; set: (p: Partial<LMk>) => void }
export const useLMk = create<LMk>((set) => ({ mode: "brush", size: 40, hard: 1, strength: 1, tol: 32, feather: 0, color: "#4650ff", opacity: 0.55, refs: true, rev: 0, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), C = () => useLMk.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const bump = () => useLMk.setState((s) => ({ rev: s.rev + 1 }));

// the layer the editor works on: the selected layer of a bone character (a picture), or a lone picture (its Root)
export function maskLayer(sc: Scene): Id | null {
  const id = S().selection[0]; if (!id || !sc.nodes[id]) return null; const t = targetOf(sc, id);
  if (t && isBoneChar(sc.nodes[t])) { const L = curLayer(sc, t); return L && layerPicture(sc, L) ? L : null; }
  return layerPicture(sc, t ?? id) ? (t ?? id) : null;
}
// ---------------- a session per layer: the original picture's pixels + the mask (white = hidden) ----------------
interface Sess { id: Id; srcTex: string; src: Cv; px: Uint8ClampedArray; W: number; H: number; mask: Cv; undo: ImageData[]; rev: number; tint?: { rev: number; key: string; cv: Cv } }
const SESS = new Map<Id, Sess>(), LOADING = new Set<Id>(), ORIG = new Map<Id, { tex: string; lmask: LMask | null }>();
const sessOf = (sc: Scene, id: Id | null): Sess | null => { if (!id) return null; const s = SESS.get(id), pic = layerPicture(sc, id); return s && pic && s.srcTex === pic.src.id ? s : null; };
async function load(sc: Scene, id: Id): Promise<Sess | null> {
  const have = sessOf(sc, id); if (have) return have; if (LOADING.has(id)) return null; LOADING.add(id);
  try {
    const pic = layerPicture(sc, id); if (!pic) return null; const src = await decode(pic.src.data, pic.src.w, pic.src.h), W = src.width, H = src.height, lm = lmaskOf(pic.n), mt = lm?.mask ? sc.textures?.[lm.mask] : null;
    const s: Sess = { id, srcTex: pic.src.id, src, px: src.getContext("2d")!.getImageData(0, 0, W, H).data, W, H, mask: mt && mt.kind === "image" ? await decode(mt.data, W, H) : canvas(W, H), undo: [], rev: 0 };
    SESS.set(id, s); return s;
  } finally { LOADING.delete(id); bump(); repaint(); }
}
const cur = (): { sess: Sess; id: Id } | null => { const sc = S().doc.scene, id = maskLayer(sc), sess = sessOf(sc, id); return sess && id ? { sess, id } : null; };
const remember = (id: Id) => { if (ORIG.has(id)) return; const n = S().doc.scene.nodes[id] as ShapeNode | undefined; if (n?.fill?.type === "texture") ORIG.set(id, { tex: n.fill.tex, lmask: lmaskOf(n) }); };
// a stroke applied: the layer shows its picture minus the mask (queued so strokes apply in order)
let queue: Promise<void> = Promise.resolve();
function apply(id: Id, label = "Mask") {
  const s = SESS.get(id); if (!s) return; s.rev++; bump(); repaint(); remember(id);
  queue = queue.then(async () => { const out = await bakeLayer(S().doc.scene, id, s.src, s.mask, C().feather); S().setScene(out, label); const n = out.nodes[id]; if (n) s.srcTex = layerPicture(out, id)?.src.id ?? s.srcTex; }).catch((e) => S().say("Mask: " + (e as Error).message));
}
const pushUndo = (s: Sess) => { s.undo.push(s.mask.getContext("2d")!.getImageData(0, 0, s.W, s.H)); if (s.undo.length > 30) s.undo.shift(); };

export const maskOps = {
  clear() { const c = cur(); if (!c) return; pushUndo(c.sess); c.sess.mask.getContext("2d")!.clearRect(0, 0, c.sess.W, c.sess.H); apply(c.id, "Clear mask"); },
  // Remove Background: this layer's visible part is hidden in the layer it was made from; then that layer is the one being edited, Eraser on
  async removeBackground() {
    const c = cur(); if (!c) return; const sc = S().doc.scene, par = parentLayerOf(sc, c.id); if (!par) { S().say("Remove Background: this layer has no layer under it to cut from"); return; }
    const ps = await load(sc, par); if (!ps) { S().say("Remove Background: the parent layer is not a picture"); return; }
    if (ps.W !== c.sess.W || ps.H !== c.sess.H) { S().say("Remove Background: the two layers are different pictures"); return; }
    pushUndo(ps); ps.mask = cutFromParent(ps.mask, c.sess.src, c.sess.mask); apply(par, "Remove background");
    S().select([par]); C().set({ mode: "eraser" }); S().say(`Background mask removed: ${S().doc.scene.nodes[c.id]?.name} is cut out of ${S().doc.scene.nodes[par]?.name} - now erase on ${S().doc.scene.nodes[par]?.name} to bring back what should stay (round the joint, the outline)`);
  },
  ok() { ORIG.clear(); wm.close("cmask"); },
  // Cancel: every layer back as it was when the editor opened
  cancel() {
    if (ORIG.size) { const sc = S().doc.scene, nodes = { ...sc.nodes }; for (const [id, o] of ORIG) { const n = nodes[id] as ShapeNode | undefined; if (n?.fill?.type === "texture") nodes[id] = { ...n, fill: { ...n.fill, tex: o.tex }, extra: { ...n.extra, lmask: o.lmask ?? undefined } } as ShapeNode; SESS.delete(id); }
      S().setScene({ ...sc, nodes }, "Cancel mask"); ORIG.clear(); }
    wm.close("cmask");
  },
  zoom(f: number) { const v = S().view; S().setView({ ...v, zoom: Math.max(0.05, Math.min(40, v.zoom * f)) }); },
  fit() { const c = cur(); if (!c) return; const sc = S().doc.scene, n = sc.nodes[c.id] as ShapeNode, W = worldAff(sc, n), g = n.geom as { w: number; h: number }, a = affApply(W, -g.w / 2, -g.h / 2), b = affApply(W, g.w / 2, g.h / 2), r = document.querySelector(".t2-viewport")?.getBoundingClientRect();
    if (!r) return; const w = Math.abs(b[0] - a[0]) || 1, h = Math.abs(b[1] - a[1]) || 1; S().setView({ cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, zoom: Math.min(r.width / w, r.height / h) * 0.85 }); },
};
// ⧉ Duplicate Layer (+ Mask): a bone selected; a lone picture becomes a character with its layer Root first (CTA)
export function duplicateLayerAndMask() {
  let sc = S().doc.scene; const t = fbTarget(sc), sel = useBoneEd.getState().sel; if (!t || !sel) { S().say("Duplicate Layer: select a bone first (the arm's first bone)"); return; }
  if (!isBoneChar(sc.nodes[t])) { if (!layerPicture(sc, t)) { S().say("Duplicate Layer works on a picture (PNG / JPEG): use the parts of a vector drawing as they are"); return; } sc = toCharGroup(sc, t).scene; }
  const r = duplicateLayer(sc, t, sel); if (!r) { S().say("Duplicate Layer: the selected bone's layer is not a picture"); return; }
  S().setScene(r.scene, "Duplicate layer"); S().select([r.layer]); useBoneEd.getState().set({ sel }); S().setTool("cmask"); wm.open("lmgr", false);
  S().say(`Added ${r.scene.nodes[r.layer].name}: mask out everything but the part (Brush hides, Lasso fills fast, Eraser brings back) - then Remove Background ▸ fix parent`);
}
registerBoneAction({ id: "duplayer", icon: "⧉", label: "Duplicate Layer + Mask", key: "L", bar: true, run: duplicateLayerAndMask });

// ---------------- painting ----------------
function dab(x: OffscreenCanvasRenderingContext2D, cx: number, cy: number, r: number, hard: number) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(Math.max(0.01, Math.min(0.99, hard)), "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
}
export function layerMaskTool(): ToolHandler {
  let stroke: null | { base: Cv; buf: Cv; last: [number, number]; erase: boolean } = null, lasso: [number, number][] | null = null, lassoErase = false, hover: [number, number] | null = null;
  const pic = (id: Id) => layerPicture(S().doc.scene, id)!;
  const toPx = (id: Id, p: Ptr): [number, number] => { const sc = S().doc.scene, P = pic(id), q = affApply(affInv(worldAff(sc, sc.nodes[id])), p.wx, p.wy); return [(q[0] - P.ox) / P.k, (q[1] - P.oy) / P.k]; };
  const compose = (s: Sess) => { if (!stroke) return; const x = s.mask.getContext("2d")!; x.save(); x.globalCompositeOperation = "copy"; x.drawImage(stroke.base, 0, 0); x.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over"; x.globalAlpha = C().strength; x.drawImage(stroke.buf, 0, 0); x.restore(); s.rev++; };
  const paintTo = (s: Sess, q: [number, number]) => { if (!stroke) return; const r = Math.max(0.5, C().size / 2), bx = stroke.buf.getContext("2d")!, [x0, y0] = stroke.last, d = Math.hypot(q[0] - x0, q[1] - y0), n = Math.max(1, Math.ceil(d / Math.max(0.5, r * 0.25)));
    for (let i = 1; i <= n; i++) dab(bx, x0 + ((q[0] - x0) * i) / n, y0 + ((q[1] - y0) * i) / n, r, C().hard); stroke.last = q; compose(s); repaint(); };
  // a click on another layer's art = edit that layer (CTA: pick the layer); on another picture = that picture
  const pick = (p: Ptr): boolean => { const sc = S().doc.scene, hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) return false; const t = targetOf(sc, hit);
    const L = t && isBoneChar(sc.nodes[t]) ? layerOf(sc, t, hit) : t; if (!L || !layerPicture(sc, L)) { S().say("The Mask Editor works on picture layers (PNG / JPEG)"); return true; }
    S().select([L]); void load(sc, L); return true; };
  return {
    down(p) {
      const sc = S().doc.scene, id = maskLayer(sc);
      if (!id) { if (!pick(p)) S().say("Mask Editor: click a picture layer (or pick it in the Layer Manager)"); return; }
      const s = sessOf(sc, id); if (!s) { void load(sc, id); S().say("Loading the layer's picture..."); return; }
      const q = toPx(id, p), out = q[0] < -s.W * 0.02 || q[1] < -s.H * 0.02 || q[0] > s.W * 1.02 || q[1] > s.H * 1.02;
      if (out && pick(p)) return;
      const mode = C().mode;
      if (mode === "wand") { pushUndo(s); const sel = colourSelect(s.px, s.W, s.H, [Math.max(0, Math.min(s.H - 1, Math.floor(q[1]))) * s.W + Math.max(0, Math.min(s.W - 1, Math.floor(q[0])))], C().tol, true), x = s.mask.getContext("2d")!;
        x.save(); x.globalCompositeOperation = p.alt ? "destination-out" : "source-over"; x.drawImage(selCanvas(sel, s.W, s.H), 0, 0); x.restore(); apply(id, "Mask: magic wand"); return; }
      if (mode === "lasso") { lasso = [q]; lassoErase = p.alt; return; }
      pushUndo(s); const base = canvas(s.W, s.H); base.getContext("2d")!.drawImage(s.mask, 0, 0);
      stroke = { base, buf: canvas(s.W, s.H), last: q, erase: mode === "eraser" || p.alt }; paintTo(s, [q[0] + 0.01, q[1]]);
    },
    move(p) {
      const c = cur(); if (!c) { hover = null; return; } const q = toPx(c.id, p); hover = q;
      if (stroke && p.buttons) paintTo(c.sess, q); else if (lasso && p.buttons) { const l = lasso[lasso.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1.5) lasso.push(q); repaint(); } else repaint();
    },
    up() {
      const c = cur(); if (!c) { stroke = null; lasso = null; return; }
      if (stroke) { stroke = null; apply(c.id, C().mode === "eraser" ? "Mask: eraser" : "Mask: brush"); return; }
      if (lasso) { const pts = lasso; lasso = null; if (pts.length > 2) { pushUndo(c.sess); const x = c.sess.mask.getContext("2d")!; x.save(); x.globalCompositeOperation = lassoErase ? "destination-out" : "source-over"; x.fillStyle = "#fff"; x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fill(); x.restore(); apply(c.id, "Mask: lasso"); } repaint(); }
    },
    key(e) {
      const c = cur(), k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey && c && c.sess.undo.length) { c.sess.mask.getContext("2d")!.putImageData(c.sess.undo.pop()!, 0, 0); apply(c.id, "Mask: undo"); return true; }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (k === "[") { C().set({ size: Math.max(2, Math.round(C().size / 1.2)) }); return true; } if (k === "]") { C().set({ size: Math.min(600, Math.round(C().size * 1.2)) }); return true; }
      const mm: Record<string, Mode> = { b: "brush", e: "eraser", l: "lasso", w: "wand" }; if (mm[k] && !e.shiftKey) { C().set({ mode: mm[k] }); return true; }
      if (k === "escape" && lasso) { lasso = null; repaint(); return true; }
      return false;
    },
    overlay(x, px) {
      const sc = S().doc.scene, id = maskLayer(sc), s = sessOf(sc, id); if (!id) return; if (!s) { void load(sc, id); return; }
      const P = pic(id), W = worldAff(sc, sc.nodes[id]), st = C(), key = st.color + st.opacity;
      x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); x.transform(P.k, 0, 0, P.k, P.ox, P.oy);
      const lw = px / (Math.hypot(W[0], W[1]) * P.k);
      if (!s.tint || s.tint.rev !== s.rev || s.tint.key !== key) { const cv = s.tint?.cv && s.tint.cv.width === s.W ? s.tint.cv : canvas(s.W, s.H), cx = cv.getContext("2d")!; cx.globalCompositeOperation = "copy"; cx.drawImage(s.mask, 0, 0); cx.globalCompositeOperation = "source-in"; cx.fillStyle = st.color; cx.fillRect(0, 0, s.W, s.H); s.tint = { rev: s.rev, key, cv }; }
      x.globalAlpha = st.opacity; x.drawImage(s.tint.cv, 0, 0); x.globalAlpha = 1;      // the masked (hidden) area in the mask colour
      x.setLineDash([4 * lw, 4 * lw]); x.lineWidth = lw; x.strokeStyle = "rgba(255,207,74,0.8)"; x.strokeRect(0, 0, s.W, s.H); x.setLineDash([]);
      if (lasso && lasso.length > 1) { x.beginPath(); lasso.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.strokeStyle = "#fff"; x.lineWidth = 1.5 * lw; x.stroke(); }
      if (hover && (st.mode === "brush" || st.mode === "eraser")) { x.beginPath(); x.arc(hover[0], hover[1], st.size / 2, 0, Math.PI * 2); x.strokeStyle = st.mode === "eraser" ? "#3ddc84" : "#fff"; x.lineWidth = 1.5 * lw; x.stroke(); }
      x.font = `${12 * lw}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a"; x.fillText(`Mask Editor · ${sc.nodes[id].name} · ${{ brush: "Brush (hide)", eraser: "Eraser (bring back)", lasso: "Lasso (Alt = bring back)", wand: "Magic Wand" }[st.mode]}`, 0, -10 * lw);
      x.restore();
      if (st.refs) { const t = targetOf(sc, id), m = t ? fbMod(sc, t) : null; if (m) drawBones(x, px, sc, m, useBoneEd.getState().sel, true); }      // Show Reference Point: the bones
    },
    hovers: () => true,
    busy: () => true,
    cancel() { const c = cur(); if (stroke && c) { const x = c.sess.mask.getContext("2d")!; x.save(); x.globalCompositeOperation = "copy"; x.drawImage(stroke.base, 0, 0); x.restore(); c.sess.rev++; } stroke = null; lasso = null; repaint(); },
    hint: () => (maskLayer(S().doc.scene) ? "Mask Editor: Brush = hide · Eraser = bring back · Lasso = fill fast · click another layer = edit it · Space + drag = pan" : "Mask Editor: click a picture layer (or pick it in the Layer Manager)"),
  };
}

// ---------------- the window (Cartoon Animator's layout) ----------------
const Sl = ({ label, v, min, max, step = 1, set, cls, off }: { label: string; v: number; min: number; max: number; step?: number; set: (v: number) => void; cls: string; off?: boolean }) =>
  <label className={"prop slider" + (off ? " off" : "")}><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} disabled={off} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v * 100) / 100}</code></label>;
export function LayerMaskPanel() {
  const sc = useApp((s) => s.doc.scene); useApp((s) => s.selection); const st = useLMk(), id = maskLayer(sc), sess = sessOf(sc, id);
  useEffect(() => { if (id && !sess) void load(sc, id); }, [id, sess, sc]);
  const T = (m: Mode, ic: string, tip: string) => <button className={"lmk-t" + (st.mode === m ? " on" : "")} data-lmk={m} title={tip} onClick={() => st.set({ mode: m })}>{ic}</button>;
  return <div className="lmk-panel cta-be">
    <h4><GuideButton id="char-mask" />🎭 Mask Editor</h4>
    <div className="be-info lmk-on">{id ? <>Layer <b>{sc.nodes[id].name}</b>{sess ? "" : " · loading…"}</> : "Click a picture layer (or pick it in the 🗂 Layer Manager)"}</div>
    <div className="lmk-row"><span className="dim">Control Tools:</span><button title="Pan: Space + drag (or drag with the middle button)" onClick={() => S().say("Pan: hold Space and drag (or drag with the middle mouse button); Alt + wheel / wheel = zoom")}>✋</button><button data-lmk="zoomout" title="Zoom out" onClick={() => maskOps.zoom(1 / 1.25)}>🔍−</button><button data-lmk="zoomin" title="Zoom in" onClick={() => maskOps.zoom(1.25)}>🔍+</button><button data-lmk="fit" title="Fit the layer" onClick={maskOps.fit}>⤢</button></div>
    <fieldset className="lmk-grp"><legend>Brush</legend>
      <div className="lmk-row">{T("brush", "🖌", "Brush: mask out (hide) - B")}{T("eraser", "⌫", "Eraser: bring back - E")}{T("lasso", "◌", "Lasso: fill an area fast (Alt = bring back) - L")}{T("wand", "✶", "Magic Wand: by colour (Tolerance) - W")}</div>
      <Sl label="Feather" v={st.feather} min={0} max={20} step={0.5} cls="lmk-feather" set={(v) => { st.set({ feather: v }); if (id) apply(id, "Mask feather"); }} />
      <Sl label="Size" v={st.size} min={2} max={600} cls="lmk-size" set={(v) => st.set({ size: v })} />
      <Sl label="Hardness" v={st.hard} min={0.05} max={1} step={0.05} cls="lmk-hard" set={(v) => st.set({ hard: v })} />
      <Sl label="Strength" v={st.strength} min={0.05} max={1} step={0.05} cls="lmk-strength" set={(v) => st.set({ strength: v })} />
      <Sl label="Tolerance" v={st.tol} min={0} max={255} cls="lmk-tol" off={st.mode !== "wand"} set={(v) => st.set({ tol: v })} />
      <button className="cta-wide lmk-clear" disabled={!sess} onClick={maskOps.clear}>Clear</button>
    </fieldset>
    <fieldset className="lmk-grp"><legend>Mask</legend>
      <label className="prop"><span>Color</span><input type="color" value={st.color} onChange={(e) => st.set({ color: e.target.value })} /></label>
      <Sl label="Opacity" v={st.opacity} min={0} max={1} step={0.05} cls="lmk-op" set={(v) => st.set({ opacity: v })} />
    </fieldset>
    <label className="prop chk"><input type="checkbox" className="lmk-refs" checked={st.refs} onChange={(e) => st.set({ refs: e.target.checked })} /><span>Show Reference Point</span></label>
    <button className="cta-wide be-makebtn lmk-removebg" disabled={!sess || !parentLayerOf(sc, id!)} title="Cut this layer's visible part out of the layer it was made from (the limb leaves the body), then edit that layer with the Eraser" onClick={() => void maskOps.removeBackground()}>Remove Background ▸ fix parent</button>
    <div className="lmk-row lmk-end"><button className="lmk-ok" onClick={maskOps.ok}>OK</button><button className="lmk-cancel" onClick={maskOps.cancel}>Cancel</button></div>
  </div>;
}

// ---------------- P3 step 3: ＋ Add Image to the selected bone (CTA: Keep Parent Transform) ----------------
interface AddImg { bone: string | null; keep: boolean; picking: string | null }
const loadKeep = () => { try { return localStorage.getItem("t2.addImgKeep") !== "0"; } catch { return true; } };
export const useAddImg = create<AddImg>(() => ({ bone: null, keep: loadKeep(), picking: null }));
const setKeep = (keep: boolean) => { useAddImg.setState({ keep }); try { localStorage.setItem("t2.addImgKeep", keep ? "1" : "0"); } catch { /* fine */ } };
const charNow = (): Id | null => fbTarget(S().doc.scene);
// files onto a bone: a picture = a new layer on it; an SVG = its drawing (a group) on it
// owner 2026-12-10: "when we add an image to a bone it just needs the bounding box around the image" - the empty (transparent) margin of
// the file is cut off; crop says where the picture sat in the file (Keep Parent Transform still lands it in place)
export async function trimTexture(t: Texture & { kind: "image" }): Promise<{ tex: Texture & { kind: "image" }; crop: Crop }> {
  const full = { tex: t, crop: { x: 0, y: 0, W: t.w, H: t.h } };
  const img = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = t.data; }); if (!img) return full;
  const cv = document.createElement("canvas"); cv.width = t.w; cv.height = t.h; const x = cv.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0, t.w, t.h);
  const px = x.getImageData(0, 0, t.w, t.h).data; let x0 = t.w, y0 = t.h, x1 = -1, y1 = -1;
  for (let y = 0; y < t.h; y++) for (let xx = 0; xx < t.w; xx++) if (px[(y * t.w + xx) * 4 + 3] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return full; x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(t.w - 1, x1 + 1); y1 = Math.min(t.h - 1, y1 + 1);      // a pixel of room for the soft edge
  const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w >= t.w - 2 && h >= t.h - 2) return full;
  const c2 = document.createElement("canvas"); c2.width = w; c2.height = h; c2.getContext("2d")!.drawImage(cv, x0, y0, w, h, 0, 0, w, h);
  return { tex: { ...t, id: uid("tx"), data: c2.toDataURL("image/png"), w, h }, crop: { x: x0, y: y0, W: t.w, H: t.h } };
}
export async function addFilesToBone(files: File[], bone: string, keep = useAddImg.getState().keep) {
  const { textureFromFile } = await import("./textures"), { artFromSvg } = await import("./importArt");
  let made: Id | null = null;
  for (const f of files) {
    const ch = charNow(); if (!ch) return; let sc = S().doc.scene;
    try {
      if (/\.svg$/i.test(f.name) || f.type === "image/svg+xml") {
        const r = artFromSvg(sc, await f.text(), f.name.replace(/\.[^.]+$/, "")); sc = r.scene;
        const m = fbMod(sc, ch), b = m ? (JSON.parse(String(m.p.bones || "[]")) as { id: string; h: [number, number] }[]).find((q) => q.id === bone) : null, W = worldAff(sc, sc.nodes[ch]);
        if (b) { const at = affApply(W, b.h[0], b.h[1]), n = sc.nodes[r.id]; sc = { ...sc, nodes: { ...sc.nodes, [r.id]: { ...n, t: { ...n.t, x: at[0], y: at[1], sx: n.t.sx * 0.4, sy: n.t.sy * 0.4 } } } }; }
        const o = objectToBone(sc, ch, bone, r.id, (s2, id) => worldAff(s2, s2.nodes[id], false)); if (o) { sc = o.scene; made = o.layer; }
      } else if (/^image\//.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)) {
        const t0 = await textureFromFile(f); if (t0.kind !== "image") continue;
        const { tex: t, crop } = await trimTexture(t0), r = addImageToBone(sc, ch, bone, t, keep, crop); if (r) { sc = r.scene; made = r.layer; }
      } else continue;
      S().setScene(sc, "Add image to bone");
    } catch (e) { S().say("Add Image: " + (e as Error).message); }
  }
  if (made) { S().select([made]); useBoneEd.getState().set({ sel: bone }); S().say(`${S().doc.scene.nodes[made]?.name} added on the bone (at the top of the Layer Manager) - mask out the old part underneath if it shows`); }
}
boneHooks.drop = (files, bone) => { void addFilesToBone(files, bone); return true; };
boneHooks.picking = () => useAddImg.getState().picking;
boneHooks.cancelPick = () => { useAddImg.setState({ picking: null }); S().say(null); repaint(); };
boneHooks.pick = (p) => {
  const bone = useAddImg.getState().picking; if (!bone) return false; const sc = S().doc.scene, ch = charNow(); if (!ch) { useAddImg.setState({ picking: null }); return false; }
  const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) { S().say("Add Image: click an object (right-click = cancel)"); return true; }
  let top = hit; for (let q = sc.nodes[hit]; q?.parent && sc.nodes[q.parent]; q = sc.nodes[q.parent]) top = q.parent;
  if (top === ch || targetOf(sc, hit) === ch) { S().say("Add Image: that is the character itself - click another object"); return true; }
  const r = objectToBoneNow(sc, ch, bone, top); useAddImg.setState({ picking: null });
  if (r) { S().setScene(r.scene, "Object onto bone"); S().select([r.layer]); useBoneEd.getState().set({ sel: bone }); S().say(`${r.scene.nodes[r.layer].name} is now a layer on the bone (it stayed where it was)`); }
  return true;
};
const objectToBoneNow = (s: Scene, c: Id, b: string, o: Id) => objectToBone(s, c, b, o, (s2, id) => worldAff(s2, s2.nodes[id], false));
export function openAddImage() { const sel = useBoneEd.getState().sel; if (!sel) { S().say("Add Image: select a bone first (the hand)"); return; } useAddImg.setState({ bone: sel }); }
registerBoneAction({ id: "addimg", icon: "🖼", label: "Add Image here… (or drop a PNG / SVG on the bone)", bar: true, run: openAddImage });
// the dialog (CTA's "Add Image": Keep Parent Transform + Import), plus "pick an object on the canvas"
export function AddImageDialog() {
  const st = useAddImg(), sc = useApp((s) => s.doc.scene); if (!st.bone) return null;
  const ch = fbTarget(sc), m = ch ? fbMod(sc, ch) : null, b = m ? (JSON.parse(String(m.p.bones || "[]")) as { id: string; n: string }[]).find((q) => q.id === st.bone) : null;
  const close = () => useAddImg.setState({ bone: null });
  return <div className="ai-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}><div className="ai-dlg" data-addimg>
    <div className="ai-t">Add Image · {b?.n ?? "bone"}</div>
    <label className="prop chk"><input type="checkbox" className="ai-keep" checked={st.keep} onChange={(e) => setKeep(e.target.checked)} /><span>Keep Parent Transform</span></label>
    <p className="dim">On: the picture fills the bone's layer's picture box - a PNG saved on the parent's canvas lands exactly in place. Off: its own size, on the bone's joint.</p>
    <div className="ai-btns">
      <label className="ai-file be-makebtn">Image file… (PNG / JPEG / SVG)<input type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { const f = [...(e.target.files ?? [])], bone = st.bone!; close(); if (f.length) void addFilesToBone(f, bone); }} /></label>
      <button className="ai-pick" onClick={() => { useAddImg.setState({ picking: st.bone, bone: null }); S().say("Add Image: click the object on the canvas that should go on the bone (right-click = cancel)"); repaint(); }}>Pick an object on the canvas</button>
      <button className="ai-cancel" onClick={close}>Cancel</button>
    </div>
    <p className="dim">Quicker: drag a PNG / SVG file straight onto the bone.</p>
  </div></div>;
}
