// 🎭 Character Mask (Animate; Cartoon Animator's Mask Editor, owner 2026-12-09: "create separate parts from a rasterised image and then
// animate them separately"). Select a picture (an imported PNG / JPEG or a Paint layer), pick a part in the Layer Manager and paint its
// mask: Brush / Eraser (Size, Hardness, Strength), Lasso, Colour threshold (the magic wand: Tolerance, Contiguous); Alt = take away.
// Mask colour / opacity, Switch View (only the current part, the rest dimmed), Clear, Remove Background, Feather, Keep the picture under
// the parts. Apply (or Auto Apply Mask) cuts the picture into the parts (core/charMask.ts). The Layer Manager: each part's draw order,
// visibility, lock, name and bone - a part bound to a bone follows only it and the bones below it (an arm in front of the body).
// Ctrl+Z (while painting, before Apply) undoes a stroke; [ / ] = brush size; B / E / L / W = Brush / Eraser / Lasso / Wand.
import { create } from "zustand";
import { useEffect } from "react";
import type { Id, Scene } from "../core/types";
import { affApply, affInv, worldAff } from "../core/geom";
import { rootOf } from "../core/anim";
import { MASK_COLORS, applyMask, canvas, cmaskOf, colourSelect, decode, editLayers, maskTarget, pictureOf, selCanvas, type MaskLayer } from "../core/charMask";
import { fbDef } from "../core/freeBones";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { GuideButton } from "./guideView";
import { fbMod, useBoneEd } from "./boneEditor";

type Mode = "brush" | "eraser" | "lasso" | "wand";
type Cv = OffscreenCanvas;
interface CM { mode: Mode; size: number; hard: number; strength: number; tol: number; contig: boolean; opacity: number; view: "mask" | "part"; auto: boolean; rev: number; open: Record<string, boolean>; set: (p: Partial<CM>) => void }
export const useCM = create<CM>((set) => ({ mode: "brush", size: 30, hard: 0.7, strength: 1, tol: 32, contig: true, opacity: 0.55, view: "mask", auto: false, rev: 0, open: { layers: true, tools: true, pic: true }, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), C = () => useCM.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const bump = () => useCM.setState((s) => ({ rev: s.rev + 1 }));

// ---------------- the session: the picture's pixels + a mask canvas per part (kept while the app runs) ----------------
interface Sess { id: Id; srcTex: string; src: Cv; px: Uint8ClampedArray; W: number; H: number; k: number; ox: number; oy: number; masks: Map<string, Cv>; layers: MaskLayer[]; cur: string;
  keep: boolean; feather: number; bg: number | null; baseRest: boolean; undo: { lid: string; im: ImageData }[]; dirty: boolean; tint: Map<string, { rev: number; cv: Cv }>; rev: number }
const SESS = new Map<Id, Sess>(), LOADING = new Set<Id>();
const srcTexOf = (sc: Scene, id: Id) => cmaskOf(sc.nodes[id])?.src ?? pictureOf(sc, id)?.tex.id ?? null;
export function sessOf(sc: Scene, id: Id | null): Sess | null { if (!id) return null; const s = SESS.get(id); return s && s.srcTex === srcTexOf(sc, id) ? s : null; }
async function load(sc: Scene, id: Id): Promise<void> {
  if (sessOf(sc, id) || LOADING.has(id)) return; LOADING.add(id);
  try {
    const cm = cmaskOf(sc.nodes[id]), pic = cm ? null : pictureOf(sc, id), srcTex = cm ? cm.src : pic!.tex.id, t = sc.textures?.[srcTex]; if (!t || t.kind !== "image") return;
    const src = await decode(t.data, t.w, t.h), W = src.width, H = src.height, masks = new Map<string, Cv>();
    let layers: MaskLayer[];
    if (cm) { layers = cm.layers.map((L) => ({ ...L })); for (const L of layers) if (L.id !== "base") { const mt = L.mask ? sc.textures?.[L.mask] : null; masks.set(L.id, mt && mt.kind === "image" ? await decode(mt.data, W, H) : canvas(W, H)); } }
    else { layers = [{ id: "base", name: "Rest of picture", color: "#9aa3b5", node: "" }, { id: "p1", name: "Part 1", color: MASK_COLORS[0], node: "", bone: boneSel(sc, id) }]; masks.set("p1", canvas(W, H)); }
    SESS.set(id, { id, srcTex, src, px: src.getContext("2d")!.getImageData(0, 0, W, H).data, W, H, k: cm ? cm.k : pic!.k, ox: cm ? cm.ox : pic!.ox, oy: cm ? cm.oy : pic!.oy, masks, layers, cur: layers.find((L) => L.id !== "base")?.id ?? "base",
      keep: cm?.keep ?? false, feather: cm?.feather ?? 1.5, bg: cm?.bg ?? null, baseRest: cm?.baseRest ?? true, undo: [], dirty: false, tint: new Map(), rev: 0 });
  } finally { LOADING.delete(id); bump(); repaint(); }
}
const boneSel = (sc: Scene, id: Id) => { const sel = useBoneEd.getState().sel, m = fbMod(sc, id); return sel && m && fbDef(m.p).bones.some((b) => b.id === sel) ? sel : null; };
const cur = (): { sess: Sess; id: Id } | null => { const sc = S().doc.scene, id = maskTarget(sc, S().selection[0]); const sess = sessOf(sc, id); return sess && id ? { sess, id } : null; };
const touched = (s: Sess) => { s.rev++; s.dirty = true; bump(); repaint(); if (C().auto) scheduleApply(); };

// ---------------- Apply ----------------
let applyT = 0, applying = false;
const scheduleApply = () => { clearTimeout(applyT); applyT = window.setTimeout(() => void cmOps.apply(), 350); };
export const cmOps = {
  async apply() {
    const c = cur(); if (!c || applying) return; applying = true; const { sess, id } = c;
    try {
      const out = await applyMask(S().doc.scene, id, sess.src, sess.masks, { layers: sess.layers, keep: sess.keep, feather: sess.feather, bg: sess.bg, baseRest: sess.baseRest });
      S().setScene(out, "Character Mask: apply"); const res = cmaskOf(out.nodes[id])!; sess.srcTex = res.src;
      sess.layers = sess.layers.map((L) => ({ ...L, node: res.layers.find((q) => q.id === L.id)?.node ?? "" })); sess.dirty = false; bump();
      const n = res.layers.length - 1; S().say(n ? `Cut into ${n} part${n > 1 ? "s" : ""} + the rest of the picture: select a part to animate it (Ctrl+click on the canvas)` : "Nothing painted yet: paint a part's mask first");
    } catch (e) { S().say("Character Mask: " + (e as Error).message); } finally { applying = false; }
  },
  // the structure changed (no new pixels): an applied picture follows at once, else it waits for Apply
  layers(fn: (ls: MaskLayer[]) => MaskLayer[], label: string, pixels = false) {
    const c = cur(); if (!c) return; c.sess.layers = fn(c.sess.layers.map((L) => ({ ...L }))); c.sess.rev++; bump(); repaint();
    if (cmaskOf(S().doc.scene.nodes[c.id])) { if (pixels) void cmOps.apply(); else S().setScene(editLayers(S().doc.scene, c.id, c.sess.layers, c.sess.baseRest), label); }
  },
  addPart() { const c = cur(); if (!c) return; const used = new Set(c.sess.layers.map((L) => L.color)), n = c.sess.layers.length, id = "p" + Date.now().toString(36).slice(-5);
    c.sess.masks.set(id, canvas(c.sess.W, c.sess.H)); c.sess.cur = id;
    cmOps.layers((ls) => [...ls, { id, name: "Part " + n, color: MASK_COLORS.find((q) => !used.has(q)) ?? MASK_COLORS[n % MASK_COLORS.length], node: "", bone: boneSel(S().doc.scene, c.id) }], "Add mask part"); },
  removePart() { const c = cur(); if (!c || c.sess.cur === "base") return; const gone = c.sess.cur; c.sess.masks.delete(gone); c.sess.cur = c.sess.layers.find((L) => L.id !== gone && L.id !== "base")?.id ?? "base";
    cmOps.layers((ls) => ls.filter((L) => L.id !== gone), "Delete mask part", true); },
  move(id: string, d: number) { cmOps.layers((ls) => { const i = ls.findIndex((L) => L.id === id), j = i + d; if (i < 0 || j < 0 || j >= ls.length) return ls; const o = [...ls]; [o[i], o[j]] = [o[j], o[i]]; return o; }, "Part order"); },
  clear() { const c = cur(); if (!c) return; const m = c.sess.masks.get(c.sess.cur); if (!m) return; pushUndo(c.sess); m.getContext("2d")!.clearRect(0, 0, m.width, m.height); touched(c.sess); },
  invert() { const c = cur(); if (!c) return; const m = c.sess.masks.get(c.sess.cur); if (!m) return; pushUndo(c.sess); const x = m.getContext("2d")!, t = canvas(m.width, m.height), tx = t.getContext("2d")!; tx.fillStyle = "#fff"; tx.fillRect(0, 0, m.width, m.height); tx.globalCompositeOperation = "destination-out"; tx.drawImage(m, 0, 0); x.clearRect(0, 0, m.width, m.height); x.drawImage(t, 0, 0); touched(c.sess); },
  pic(patch: Partial<Pick<Sess, "keep" | "feather" | "bg" | "baseRest">>) { const c = cur(); if (!c) return; Object.assign(c.sess, patch); c.sess.rev++; bump(); repaint();
    if (cmaskOf(S().doc.scene.nodes[c.id])) { if ("baseRest" in patch && Object.keys(patch).length === 1) S().setScene(editLayers(S().doc.scene, c.id, c.sess.layers, c.sess.baseRest), "Rest of picture bones"); else { c.sess.dirty = true; if (C().auto) scheduleApply(); } } else c.sess.dirty = true; },
};
function pushUndo(s: Sess) { const m = s.masks.get(s.cur); if (!m) return; s.undo.push({ lid: s.cur, im: m.getContext("2d")!.getImageData(0, 0, m.width, m.height) }); if (s.undo.length > 30) s.undo.shift(); }

// ---------------- painting ----------------
function dab(x: OffscreenCanvasRenderingContext2D, cx: number, cy: number, r: number, hard: number) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(Math.max(0.01, Math.min(0.99, hard)), "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
}
export function charMaskTool(): ToolHandler {
  let stroke: null | { base: Cv; buf: Cv; last: [number, number]; erase: boolean } = null, lasso: [number, number][] | null = null, lassoSub = false, hover: [number, number] | null = null;
  const toPx = (sess: Sess, p: Ptr): [number, number] => { const sc = S().doc.scene, W = worldAff(sc, sc.nodes[sess.id]), q = affApply(affInv(W), p.wx, p.wy); return [(q[0] - sess.ox) / sess.k, (q[1] - sess.oy) / sess.k]; };
  const compose = (sess: Sess) => { if (!stroke) return; const m = sess.masks.get(sess.cur)!, x = m.getContext("2d")!; x.save(); x.globalCompositeOperation = "copy"; x.drawImage(stroke.base, 0, 0); x.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over"; x.globalAlpha = C().strength; x.drawImage(stroke.buf, 0, 0); x.restore(); sess.rev++; };
  const paintTo = (sess: Sess, q: [number, number]) => { if (!stroke) return; const r = Math.max(0.5, C().size / 2), bx = stroke.buf.getContext("2d")!, [x0, y0] = stroke.last, d = Math.hypot(q[0] - x0, q[1] - y0), n = Math.max(1, Math.ceil(d / Math.max(0.5, r * 0.25)));
    for (let i = 1; i <= n; i++) dab(bx, x0 + ((q[0] - x0) * i) / n, y0 + ((q[1] - y0) * i) / n, r, C().hard); stroke.last = q; compose(sess); };
  const pick = (p: Ptr) => { const sc = S().doc.scene, hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) return false; const t = maskTarget(sc, hit) ?? maskTarget(sc, rootOf(sc, hit)); if (!t) { S().say("Character Mask works on a picture (an imported PNG / JPEG or a Paint layer)"); return true; } S().select([t]); void load(S().doc.scene, t); return true; };
  return {
    down(p) {
      const c = cur();
      if (!c) { const sc = S().doc.scene, id = maskTarget(sc, S().selection[0]); if (id) { void load(sc, id); S().say("Loading the picture..."); return; } if (!pick(p)) S().say("Click a picture (an imported PNG / JPEG or a Paint layer)"); return; }
      const { sess } = c, q = toPx(sess, p), out = q[0] < -sess.W * 0.05 || q[1] < -sess.H * 0.05 || q[0] > sess.W * 1.05 || q[1] > sess.H * 1.05;
      if (out) { const sc = S().doc.scene, hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (hit && maskTarget(sc, hit) !== c.id && pick(p)) return; }
      const L = sess.layers.find((q2) => q2.id === sess.cur); if (!L || L.id === "base") { S().say("The rest of the picture has no mask: pick or add a part (＋ Part) to paint"); return; }
      if (L.locked) { S().say(L.name + " is locked"); return; }
      const m = sess.masks.get(sess.cur)!, mode = C().mode;
      if (mode === "wand") { pushUndo(sess); const sel = colourSelect(sess.px, sess.W, sess.H, [Math.max(0, Math.min(sess.H - 1, Math.floor(q[1]))) * sess.W + Math.max(0, Math.min(sess.W - 1, Math.floor(q[0])))], C().tol, C().contig), x = m.getContext("2d")!;
        x.save(); x.globalCompositeOperation = p.alt ? "destination-out" : "source-over"; x.drawImage(selCanvas(sel, sess.W, sess.H), 0, 0); x.restore(); touched(sess); return; }
      if (mode === "lasso") { lasso = [q]; lassoSub = p.alt; return; }
      pushUndo(sess); const base = canvas(sess.W, sess.H); base.getContext("2d")!.drawImage(m, 0, 0);
      stroke = { base, buf: canvas(sess.W, sess.H), last: q, erase: mode === "eraser" || p.alt }; paintTo(sess, [q[0] + 0.01, q[1]]); repaint();
    },
    move(p) {
      const c = cur(); if (!c) return; const q = toPx(c.sess, p); hover = q;
      if (stroke && p.buttons) paintTo(c.sess, q); else if (lasso && p.buttons) { const l = lasso[lasso.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1.5) lasso.push(q); }
      repaint();
    },
    up() {
      const c = cur(); if (!c) { stroke = null; lasso = null; return; }
      if (stroke) { stroke = null; touched(c.sess); return; }
      if (lasso) { const pts = lasso; lasso = null; if (pts.length > 2) { pushUndo(c.sess); const x = c.sess.masks.get(c.sess.cur)!.getContext("2d")!; x.save(); x.globalCompositeOperation = lassoSub || C().mode === "eraser" ? "destination-out" : "source-over"; x.fillStyle = "#fff"; x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fill(); x.restore(); touched(c.sess); } repaint(); }
    },
    key(e) {
      const c = cur(), k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey && c && c.sess.undo.length) { const u = c.sess.undo.pop()!, m = c.sess.masks.get(u.lid); if (m) { m.getContext("2d")!.putImageData(u.im, 0, 0); c.sess.cur = u.lid; touched(c.sess); } return true; }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (k === "[") { C().set({ size: Math.max(2, Math.round(C().size / 1.2)) }); return true; } if (k === "]") { C().set({ size: Math.min(400, Math.round(C().size * 1.2)) }); return true; }
      const mm: Record<string, Mode> = { b: "brush", e: "eraser", l: "lasso", w: "wand" }; if (mm[k] && !e.shiftKey) { C().set({ mode: mm[k] }); return true; }
      if (k === "escape" && lasso) { lasso = null; repaint(); return true; }
      return false;
    },
    overlay(x, px) {
      const sc = S().doc.scene, id = maskTarget(sc, S().selection[0]), sess = sessOf(sc, id); if (!id || !sess) return;
      const W = worldAff(sc, sc.nodes[id]), st = C();
      x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); x.transform(sess.k, 0, 0, sess.k, sess.ox, sess.oy);
      const sx = Math.hypot(W[0], W[1]) * sess.k, lw = px / sx;      // one screen pixel in picture pixels
      for (const L of sess.layers) { if (L.id === "base" || L.hidden) continue; const m = sess.masks.get(L.id); if (!m) continue;
        let t = sess.tint.get(L.id); if (!t || t.rev !== sess.rev) { const cv = t?.cv && t.cv.width === sess.W ? t.cv : canvas(sess.W, sess.H), cx = cv.getContext("2d")!; cx.globalCompositeOperation = "copy"; cx.drawImage(m, 0, 0); cx.globalCompositeOperation = "source-in"; cx.fillStyle = L.color; cx.fillRect(0, 0, sess.W, sess.H); t = { rev: sess.rev, cv }; sess.tint.set(L.id, t); }
        if (st.view === "mask") { x.globalAlpha = st.opacity * (L.id === sess.cur ? 1 : 0.6); x.drawImage(t.cv, 0, 0); } }
      if (st.view === "part") {      // Switch View: only the current part shows, the rest of the picture is dimmed
        let v = sess.tint.get("__veil"); if (!v || v.rev !== sess.rev) { const cv = canvas(sess.W, sess.H), cx = cv.getContext("2d")!; cx.fillStyle = "rgba(12,14,22,0.82)"; cx.fillRect(0, 0, sess.W, sess.H); cx.globalCompositeOperation = "destination-out";
          if (sess.cur === "base") { cx.fillRect(0, 0, sess.W, sess.H); cx.globalCompositeOperation = "source-over"; for (const L of sess.layers) { const m = sess.masks.get(L.id); if (m && L.id !== "base") cx.drawImage(m, 0, 0); } } else { const m = sess.masks.get(sess.cur); if (m) cx.drawImage(m, 0, 0); }
          v = { rev: sess.rev, cv }; sess.tint.set("__veil", v); }
        x.globalAlpha = 1; x.drawImage(v.cv, 0, 0);
      }
      x.globalAlpha = 1; x.setLineDash([4 * lw, 4 * lw]); x.lineWidth = lw; x.strokeStyle = "rgba(255,207,74,0.8)"; x.strokeRect(0, 0, sess.W, sess.H); x.setLineDash([]);
      if (lasso && lasso.length > 1) { x.beginPath(); lasso.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.strokeStyle = "#fff"; x.lineWidth = 1.5 * lw; x.stroke(); x.setLineDash([3 * lw, 3 * lw]); x.strokeStyle = "#000"; x.stroke(); x.setLineDash([]); }
      if (hover && (st.mode === "brush" || st.mode === "eraser")) { x.beginPath(); x.arc(hover[0], hover[1], st.size / 2, 0, Math.PI * 2); x.strokeStyle = "#fff"; x.lineWidth = 1.5 * lw; x.stroke(); x.strokeStyle = "rgba(0,0,0,0.6)"; x.lineWidth = 0.7 * lw; x.stroke(); }
      const L = sess.layers.find((q) => q.id === sess.cur); x.font = `${12 * lw}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(`Character Mask · ${L?.name ?? ""} · ${{ brush: "Brush", eraser: "Eraser", lasso: "Lasso", wand: "Colour threshold" }[st.mode]}${sess.dirty ? " · not applied" : ""} (Alt = take away)`, 0, -24 * lw);
      x.restore();
    },
    hovers: () => true,
    busy: () => true,      // its keys (Ctrl+Z on a stroke, [ ], B E L W) reach it; anything else goes on to the app
    cancel() { const c = cur(); if (stroke && c) { const m = c.sess.masks.get(c.sess.cur); if (m) { const x = m.getContext("2d")!; x.globalCompositeOperation = "copy"; x.drawImage(stroke.base, 0, 0); x.globalCompositeOperation = "source-over"; } } stroke = null; lasso = null; },
  };
}

// ---------------- the panel ----------------
const Sl = ({ label, v, min, max, step = 1, set, cls, fmt }: { label: string; v: number; min: number; max: number; step?: number; set: (v: number) => void; cls: string; fmt?: (v: number) => string }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><code>{fmt ? fmt(v) : Math.round(v * 100) / 100}</code></label>;
export function CharMaskPanel() {
  const sc = useApp((s) => s.doc.scene), selection = useApp((s) => s.selection), st = useCM(), id = maskTarget(sc, selection[0]), sess = sessOf(sc, id);
  useEffect(() => { if (id && !sess) void load(sc, id); }, [id, sess, sc]);
  const m = id ? fbMod(sc, id) : null, bones = m ? fbDef(m.p).bones : [], applied = !!(id && cmaskOf(sc.nodes[id])), bar = (k: string, label: string) => <button className="cta-bar" onClick={() => st.set({ open: { ...st.open, [k]: !st.open[k] } })}><span>{st.open[k] ? "−" : "+"}</span>{label}</button>;
  if (!id) return <div className="cmask-panel cta-be"><h4><GuideButton id="char-mask" />🎭 Character Mask</h4><p className="dim">Click a picture on the canvas: an imported PNG / JPEG (top bar › Import) or a Paint layer. Then paint each part (an arm, the head, a tail...) and Apply: the picture is cut into parts you can animate on their own.</p></div>;
  if (!sess) return <div className="cmask-panel cta-be"><h4><GuideButton id="char-mask" />🎭 Character Mask</h4><p className="dim">Loading the picture...</p></div>;
  const L = sess.layers.find((q) => q.id === sess.cur), set = (fn: (L: MaskLayer) => MaskLayer, label: string, lid = sess.cur) => cmOps.layers((ls) => ls.map((q) => (q.id === lid ? fn(q) : q)), label);
  return <div className="cmask-panel cta-be">
    <h4><GuideButton id="char-mask" />🎭 Character Mask <span className="dim">· {sc.nodes[id].name}</span></h4>
    {bar("layers", "Layer Manager")}
    {st.open.layers ? <div className="cm-layers">
      {[...sess.layers].reverse().map((q) => <div key={q.id} className={"cm-layer" + (q.id === sess.cur ? " on" : "")} data-layer={q.id} onClick={() => { sess.cur = q.id; sess.rev++; bump(); repaint(); }}>
        {q.id === "base" ? <span className="cm-sw" style={{ background: "repeating-linear-gradient(45deg,#777 0 3px,#aaa 3px 6px)" }} /> : <input type="color" className="cm-color" value={q.color} onClick={(e) => e.stopPropagation()} onChange={(e) => set((x) => ({ ...x, color: e.target.value }), "Mask colour", q.id)} />}
        <input className="cm-name" value={q.name} onChange={(e) => set((x) => ({ ...x, name: e.target.value }), "Rename part", q.id)} />
        <button className={"cm-eye" + (q.hidden ? "" : " on")} title="Show / hide" onClick={(e) => { e.stopPropagation(); set((x) => ({ ...x, hidden: !x.hidden }), "Part visibility", q.id); }}>{q.hidden ? "◌" : "👁"}</button>
        <button className={"cm-lock" + (q.locked ? " on" : "")} title="Lock (its mask can't be painted; on the canvas it can't be picked)" onClick={(e) => { e.stopPropagation(); set((x) => ({ ...x, locked: !x.locked }), "Part lock", q.id); }}>{q.locked ? "🔒" : "🔓"}</button>
        <button title="Up (in front)" onClick={(e) => { e.stopPropagation(); cmOps.move(q.id, 1); }}>▲</button><button title="Down (behind)" onClick={(e) => { e.stopPropagation(); cmOps.move(q.id, -1); }}>▼</button>
        {bones.length ? <select className="cm-bone" title={q.id === "base" ? "The rest of the picture: every bone, or only the bones no part uses" : "The bone this part follows (and the bones below it)"} value={q.id === "base" ? (sess.baseRest ? "rest" : "") : q.bone ?? ""} onClick={(e) => e.stopPropagation()}
          onChange={(e) => q.id === "base" ? cmOps.pic({ baseRest: e.target.value === "rest" }) : set((x) => ({ ...x, bone: e.target.value || null }), "Part bone", q.id)}>
          {q.id === "base" ? <><option value="">All bones</option><option value="rest">Bones no part uses</option></> : <><option value="">All bones</option>{bones.map((b) => <option key={b.id} value={b.id}>🦴 {b.n}</option>)}</>}
        </select> : null}
      </div>)}
      <div className="row"><button className="cm-add" onClick={cmOps.addPart} title="A new part to paint (bound to the bone selected in the Bone Editor)">＋ Part</button><button className="cm-del" disabled={sess.cur === "base"} onClick={cmOps.removePart} title="Delete this part (its pixels go back to the picture)">− Delete</button></div>
      {!bones.length ? <p className="dim">Tip: make bones first (🦴 Bone Editor), then bind each part to its bone here - the part follows only that bone.</p> : null}
    </div> : null}
    {bar("tools", "Mask Tools")}
    {st.open.tools ? <div className="cm-tools">
      <div className="seg cm-modes">{(["brush", "eraser", "lasso", "wand"] as Mode[]).map((q) => <button key={q} data-cm={q} className={st.mode === q ? "on" : ""} onClick={() => st.set({ mode: q })} title={{ brush: "Brush (B): paint the part", eraser: "Eraser (E): take it away", lasso: "Lasso (L): draw round an area (Alt = take away)", wand: "Colour threshold (W): click a colour - the area of that colour (Alt = take away)" }[q]}>{{ brush: "🖌 Brush", eraser: "⌫ Eraser", lasso: "➰ Lasso", wand: "🪄 Colour" }[q]}</button>)}</div>
      {st.mode === "brush" || st.mode === "eraser" ? <>
        <Sl label="Size" cls="cm-size" v={st.size} min={2} max={400} set={(v) => st.set({ size: v })} />
        <Sl label="Hardness" cls="cm-hard" v={st.hard} min={0} max={1} step={0.05} set={(v) => st.set({ hard: v })} />
        <Sl label="Strength" cls="cm-strength" v={st.strength} min={0.05} max={1} step={0.05} set={(v) => st.set({ strength: v })} />
      </> : null}
      {st.mode === "wand" ? <><Sl label="Tolerance" cls="cm-tol" v={st.tol} min={0} max={160} set={(v) => st.set({ tol: v })} /><label className="prop chk"><input type="checkbox" checked={st.contig} onChange={(e) => st.set({ contig: e.target.checked })} /><span>Contiguous</span></label></> : null}
      <label className="prop"><span>Mask colour</span><input type="color" disabled={!L || L.id === "base"} value={L && L.id !== "base" ? L.color : "#9aa3b5"} onChange={(e) => set((x) => ({ ...x, color: e.target.value }), "Mask colour")} /></label>
      <Sl label="Mask opacity" cls="cm-opacity" v={st.opacity} min={0.1} max={1} step={0.05} set={(v) => st.set({ opacity: v })} />
      <div className="cta-grid">
        <button className="cm-clear" disabled={!L || L.id === "base"} onClick={cmOps.clear} title="Clear this part's mask">Clear</button>
        <button className="cm-invert" disabled={!L || L.id === "base"} onClick={cmOps.invert} title="Everything this part's mask leaves out">Invert</button>
        <button className={"cta-wide cm-view" + (st.view === "part" ? " on" : "")} onClick={() => st.set({ view: st.view === "mask" ? "part" : "mask" })} title="Switch View: the mask colours / only the current part (the rest dimmed)">Switch View ({st.view === "mask" ? "masks" : "this part"})</button>
      </div>
    </div> : null}
    {bar("pic", "Picture")}
    {st.open.pic ? <div className="cm-pic">
      <Sl label="Feather" cls="cm-feather" v={sess.feather} min={0} max={12} step={0.5} set={(v) => cmOps.pic({ feather: v })} fmt={(v) => v + " px"} />
      <label className="prop chk" title="The picture's background colour (from its edge) becomes see-through"><input className="cm-bg" type="checkbox" checked={sess.bg !== null} onChange={(e) => cmOps.pic({ bg: e.target.checked ? 24 : null })} /><span>Remove Background</span></label>
      {sess.bg !== null ? <Sl label="Background tolerance" cls="cm-bgtol" v={sess.bg} min={0} max={120} set={(v) => cmOps.pic({ bg: v })} /> : null}
      <label className="prop chk" title="Off: the parts are cut out of the picture (a hole where they were). On: the whole picture stays under them"><input className="cm-keep" type="checkbox" checked={sess.keep} onChange={(e) => cmOps.pic({ keep: e.target.checked })} /><span>Keep the picture under the parts</span></label>
    </div> : null}
    <div className="row cm-bottom">
      <label className="prop chk" title="Every stroke is applied at once"><input className="cm-auto" type="checkbox" checked={st.auto} onChange={(e) => st.set({ auto: e.target.checked })} /><span>Auto Apply Mask</span></label>
      <button className="cm-apply pri" onClick={() => void cmOps.apply()}>Apply{sess.dirty ? " •" : ""}</button>
    </div>
    <p className="dim">{applied ? `${sess.layers.length - 1} part${sess.layers.length > 2 ? "s" : ""} · select one (Ctrl+click) to move / key / bend it on its own.` : "Paint a part, then Apply."}</p>
  </div>;
}
