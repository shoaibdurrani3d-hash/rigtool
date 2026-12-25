// F3 (face mockup sheet F3): the 🙂 Facial Animation Setup window (Cartoon Animator's Facial Animation Setup) + its canvas tool.
// Face part (Brow / Eye / Iris L R, Nose, Mouth) -> its expressions; the picked one shows on the character. Adjust it by Deform (the
// 12-point box on the canvas: drag a handle; Mirror points, Control Area, ＋ / － Strength, ⇄ Flip, ⧉ Copy / 📋 Paste box), Transform
// (drag the layer: move, Shift = turn, Alt = size; or type), or Element (Sprite Mode: the drawing to show). Smooth Mode: every layer under
// the feature can be adjusted (eyelids). Mirror Options (current / all expressions onto the other side), ▶ Preview, ↺ Reset, ✕ Clear.
import { create } from "zustand";
import { useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { rigOf } from "../core/rig";
import { emptyHead, latticeFrame, xfAff, ZERO } from "../core/head360";
import { clearExp, ensureFx, expList, featureLayer, FEAT_LABEL, FEATS, flipExp, fxOf, getExp, mirrorExp, modeKey, partnerOf, putExp, REST12, resetExp, setArea, setExpLayer, setMode, showExp, strength, targetsOf, type FFeat } from "../core/faceSetup";
import { charNow } from "./charMode";
import { thumbOf } from "./layerManager";
import type { ToolHandler } from "./tools";

interface FUI { feat: FFeat; exp: string | null; adj: "deform" | "transform" | "element"; layer: Id | null; mirrorPts: boolean; box: number[] | null; which: "current" | "all"; set: (p: Partial<FUI>) => void }
export const useFAS = create<FUI>((set) => ({ feat: "eyeL", exp: null, adj: "deform", layer: null, mirrorPts: true, box: null, which: "current", set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useFAS.getState();
const edit = (f: (s: Scene) => Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) S().setScene(s1, label); };
// what each expression asks for (the panel's guide line)
const HINT: Record<string, string> = { Blink: "the eye shut: the top lid down to the bottom", "Half Close": "the lid half way down", Squint: "top down a little, bottom up", Wide: "the eye opened wide", Happy: "the bottom pushed up in a curve (a smiling eye)", Sad: "the outer top corner down", Angry: "the inner top corner down", Surprise: "round and big", Sleepy: "heavy lids", "Look Up": "lids up a little", "Look Down": "lids down", Disgust: "squeezed from the bottom", Open: "the jaw dropped: the bottom lip down", Smile: "the corners up", "Smile Open": "corners up + open", Frown: "the corners down", Pucker: "narrow and round", Raise: "the whole brow up", Drop: "the brow down", "Inner Up": "the inner end up (worried)", "Outer Up": "the outer end up", Squeeze: "both brows toward the nose", "Look Left": "the iris to the left", "Look Right": "the iris to the right", Small: "a smaller iris", Big: "a bigger iris", Wrinkle: "the nose scrunched up", Flare: "wider nostrils" };
const pickExp = (charId: Id, f: FFeat, e: string) => { U().set({ feat: f, exp: e }); S().setScene(showExp(S().doc.scene, charId, f, e, 1), "Show expression: " + e); };

function Num({ label, v, set, suffix }: { label: string; v: number; set: (v: number) => void; suffix?: string }) {
  const [t, setT] = useState<string | null>(null);
  return <label className="h3-num"><span>{label}</span><input type="number" value={t ?? String(+v.toFixed(2))} onFocus={() => setT(String(+v.toFixed(2)))} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = parseFloat(t ?? ""); setT(null); if (Number.isFinite(n) && n !== v) set(n); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{suffix ? <i>{suffix}</i> : null}</label>;
}

export function FaceSetupPanel() {
  const sc = useApp((s) => s.doc.scene), ui = useFAS(), charId = charNow(sc), [playing, setPlaying] = useState(false);
  if (!charId) return <div className="fas"><p className="dim">Select a character (or one of its head layers).</p></div>;
  const fx = fxOf(sc, charId);
  if (!fx) return <div className="fas"><p className="ced-p">Give every face feature its expressions (blink, smile, raise...): each made by bending (a 12-point box), moving or switching the drawing of your own layers. They start from made defaults, so the face works at once.</p>
    <button className="mini fas-start" onClick={() => { const e = ensureFx(S().doc.scene, charId); if (!e.ok) S().say(e.why ?? ""); else S().setScene(e.scene, "Facial Animation Setup"); }}>🙂 Make the expressions</button></div>;
  const f = ui.feat, list = expList(fx, f), e = ui.exp && list.includes(ui.exp) ? ui.exp : null, mk = modeKey(f), targets = targetsOf(sc, charId, fx, f), lay = ui.layer && targets.includes(ui.layer) ? ui.layer : targets[0] ?? null;
  const X = e ? getExp(fx, f, e) : null, L = X && lay ? X.layers[lay] ?? {} : null, ln = lay ? sc.nodes[lay] : undefined, els = ln?.kind === "group" && ln.children.length >= 2 ? ln.children : [];
  const preview = () => { if (!e || playing) return; setPlaying(true); const base = S().doc.scene, t0 = performance.now(); const tick = (t: number) => { const u = (t - t0) / 1600; if (u >= 1) { S().preview(base); setPlaying(false); return; } S().preview(showExp(base, charId, f, e, Math.sin(Math.PI * u))); requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  return <div className="fas" data-fas-char={charId}>
    <div className="fas-hint"><b>{e ?? "—"}</b> <span className="dim">{e ? (HINT[e] ?? (f === "mouth" && list.indexOf(e) >= 11 ? "the lip-sync mouth shape " + e : "draw it as the name says (Sprite Mode: pick its drawing)")) : "pick an expression"}</span></div>
    <div className="fas-parts">{FEATS.map((q) => <button key={q} data-feat={q} className={"mini" + (q === f ? " on" : "")} disabled={!featureLayer(sc, charId, q)} title={featureLayer(sc, charId, q) ? FEAT_LABEL[q] + " = " + featureLayer(sc, charId, q)!.name : "No layer found for " + FEAT_LABEL[q] + " (name one like it)"} onClick={() => U().set({ feat: q, exp: null, layer: null })}>{FEAT_LABEL[q]}</button>)}</div>
    {mk ? <div className="row wrap fas-mode">{(["sprite", "smooth"] as const).map((m) => <button key={m} data-fmode={m} className={"mini" + (fx.mode[mk] === m ? " on" : "")} title={m === "sprite" ? `Sprite Mode: ${mk === "eye" ? 18 : 23} expressions, pictures can switch (the layer's drawings)` : `Smooth Mode: ${mk === "eye" ? 12 : 11} expressions made by bending / moving the ${mk} and the layers under it`} onClick={() => { if (fx.mode[mk] === m) return; if (!window.confirm(`Switch the ${mk === "eye" ? "eyes" : "mouth"} to ${m === "sprite" ? "Sprite" : "Smooth"} Mode? Their expressions are made again (your changes to them are cleared).`)) return; U().set({ exp: null }); edit((s) => setMode(s, charId, mk, m), "Face: " + m + " mode"); }}>{m === "sprite" ? "Sprite Mode" : "Smooth Mode"}</button>)}</div> : null}
    <div className="fas-exps">{list.map((x) => { const has = Object.keys(getExp(fx, f, x).layers).length > 0; return <button key={x} data-exp={x} className={"fas-exp" + (x === e ? " on" : "") + (has ? " set" : "")} title={(HINT[x] ?? x) + (has ? "" : " (neutral: nothing made yet)")} onClick={() => pickExp(charId, f, x)}>{x}</button>; })}</div>
    {e && X ? <>
      {targets.length > 1 ? <div className="fas-layers"><span className="dim">Layer:</span>{targets.map((q) => <button key={q} data-flayer={q} className={"mini" + (q === lay ? " on" : "")} onClick={() => U().set({ layer: q })}>{sc.nodes[q]?.name}</button>)}</div> : null}
      <div className="h3-tabs">{(["deform", "transform", "element"] as const).map((a) => <button key={a} data-adj={a} className={ui.adj === a ? "on" : ""} disabled={a === "element" && !els.length} title={a === "element" && !els.length ? "Element: the layer needs several drawings (its own groups)" : undefined} onClick={() => U().set({ adj: a })}>{{ deform: "Deform", transform: "Transform", element: "Element" }[a]}</button>)}</div>
      {ui.adj === "deform" ? <div className="fas-deform">
        <p className="dim">Drag the 12 handles of the box on the canvas (🙂 tool).</p>
        <label className="h3-chk"><input type="checkbox" checked={ui.mirrorPts} onChange={(ev) => U().set({ mirrorPts: ev.target.checked })} /> Mirror points (the opposite handle moves too)</label>
        <label className="h3-q"><span>Control Area</span><input type="range" min={50} max={150} step={5} value={Math.round((X.area ?? 1) * 100)} data-fas="area" onChange={(ev) => edit((s) => setArea(s, charId, f, e, +ev.target.value / 100), "Face: control area")} /><b>{(X.area ?? 1).toFixed(2)}</b></label>
        <div className="row wrap"><button className="mini" data-fasb="plus" onClick={() => edit((s) => strength(s, charId, f, e, 1.2), "Face: stronger")}>＋ Strength</button><button className="mini" data-fasb="minus" onClick={() => edit((s) => strength(s, charId, f, e, 1 / 1.2), "Face: weaker")}>－ Strength</button>
          <button className="mini" data-fasb="flip" disabled={!L?.dv && !L?.xf} onClick={() => edit((s) => flipExp(s, charId, f, e, lay!), "Face: flip")}>⇄ Flip</button>
          <button className="mini" data-fasb="copy" disabled={!L?.dv} title="Copy this expression's box" onClick={() => U().set({ box: L!.dv! })}>⧉ Copy box</button>
          <button className="mini" data-fasb="paste" disabled={!ui.box} title="Paste the copied box onto this expression" onClick={() => edit((s) => setExpLayer(s, charId, f, e, lay!, { dv: [...ui.box!] }), "Face: paste box")}>📋 Paste box</button></div>
      </div> : ui.adj === "transform" ? <div className="h3-nums">
        <Num label="Move X" v={L?.xf?.x ?? 0} set={(v) => edit((s) => setExpLayer(s, charId, f, e, lay!, { xf: { ...(L?.xf ?? {}), x: v } }), "Face: move")} />
        <Num label="Move Y" v={L?.xf?.y ?? 0} set={(v) => edit((s) => setExpLayer(s, charId, f, e, lay!, { xf: { ...(L?.xf ?? {}), y: v } }), "Face: move")} />
        <Num label="Turn" suffix="°" v={L?.xf?.r ?? 0} set={(v) => edit((s) => setExpLayer(s, charId, f, e, lay!, { xf: { ...(L?.xf ?? {}), r: v } }), "Face: turn")} />
        <Num label="Width" suffix="%" v={(L?.xf?.sx ?? 1) * 100} set={(v) => edit((s) => setExpLayer(s, charId, f, e, lay!, { xf: { ...(L?.xf ?? {}), sx: v / 100 } }), "Face: width")} />
        <Num label="Height" suffix="%" v={(L?.xf?.sy ?? 1) * 100} set={(v) => edit((s) => setExpLayer(s, charId, f, e, lay!, { xf: { ...(L?.xf ?? {}), sy: v / 100 } }), "Face: height")} />
        <p className="dim fas-span">Or drag it on the canvas (🙂 tool): drag = move, Shift = turn, Alt = size.</p>
      </div> : <div className="h3-els">{els.map((c, i) => <button key={c} data-fel={i} className={"h3-el" + (L?.spr === i ? " on set" : "")} onClick={() => edit((s) => setExpLayer(s, charId, f, e, lay!, { spr: i }), "Face: element")}><img alt="" src={thumbOf(sc, c)} /><span>{sc.nodes[c]?.name}</span></button>)}
        <button className="mini" data-fasb="noel" disabled={L?.spr === undefined} onClick={() => { const x = getExp(fx, f, e), q = { ...(x.layers[lay!] ?? {}) }; delete q.spr; edit((s) => putExp(s, charId, f, e, { ...x, layers: { ...x.layers, [lay!]: q } }), "Face: no element"); }}>No switch</button></div>}
      {partnerOf(f) && featureLayer(sc, charId, partnerOf(f)!) ? <div className="fas-mirror row wrap"><b>◫ Mirror Options</b><label><input type="radio" checked={ui.which === "current"} onChange={() => U().set({ which: "current" })} /> Current expression</label><label><input type="radio" checked={ui.which === "all"} onChange={() => U().set({ which: "all" })} /> All expressions</label>
        <button className="mini" data-fasb="mirror" onClick={() => edit((s) => mirrorExp(s, charId, f, ui.which === "all" ? "all" : e), "Face: mirror to " + FEAT_LABEL[partnerOf(f)!])}>Apply → {FEAT_LABEL[partnerOf(f)!]}</button></div> : null}
      <div className="row wrap"><button className="mini" data-fasb="preview" disabled={playing} onClick={preview}>▶ Preview</button><button className="mini" data-fasb="reset" title="Back to the made default" onClick={() => edit((s) => resetExp(s, charId, f, e), "Face: reset " + e)}>↺ Reset</button><button className="mini" data-fasb="clear" title="Neutral: this expression changes nothing" onClick={() => edit((s) => clearExp(s, charId, f, e), "Face: clear " + e)}>✕ Clear</button><button className="mini" data-fasb="neutral" title="Show no expression" onClick={() => { U().set({ exp: null }); edit((s) => showExp(s, charId, null, null), "Face: neutral"); }}>Neutral</button></div>
    </> : <p className="dim">Pick an expression: it shows on the character; adjust it, then ▶ Preview.</p>}
  </div>;
}

// ---- the 🙂 tool: the picked expression's 12-point box handles (Deform) / drag the layer (Transform) ----
export function boxNow(sc: Scene, charId: Id) {
  const fx = fxOf(sc, charId), u = U(), r = rigOf(sc.nodes[charId]); if (!fx || !u.exp || !r) return null;
  const targets = targetsOf(sc, charId, fx, u.feat), lay = u.layer && targets.includes(u.layer) ? u.layer : targets[0]; if (!lay) return null;
  const h = r.h360 ?? emptyHead(fx.frame), fr = latticeFrame((q) => sc.nodes[q], charId, h, lay, r.hx ?? 0, r.hy ?? 0), H = sc.nodes[h.frame]; if (!fr || !H) return null;
  const X = getExp(fx, u.feat, u.exp), L = X.layers[lay] ?? {}, a = X.area ?? 1, cx = fr.x0 + fr.w / 2, cy = fr.y0 + fr.h / 2, w = fr.w * a, hh = fr.h * a;
  const ex = L.xf ? { ...ZERO, x: L.xf.x ?? 0, y: L.xf.y ?? 0, r: L.xf.r ?? 0, sx: L.xf.sx ?? 1, sy: L.xf.sy ?? 1 } : ZERO;
  const M: Aff = affMul(affMul(worldAff(sc, H), fr.T), xfAff(ex, cx, cy)), dv = L.dv ?? new Array(24).fill(0);
  const pts = REST12.map(([pu, pv], k) => affApply(M, cx - w / 2 + (pu + dv[2 * k]) * w, cy - hh / 2 + (pv + dv[2 * k + 1]) * hh));
  return { lay, dv, pts, M, Mi: affInv(M), cx, cy, w, hh, xf: L.xf ?? {} };
}
export function faceSetupTool(): ToolHandler {
  let d: { base: Scene; charId: Id; lay: Id; k: number; dv: number[]; Mi: Aff; x0: number; y0: number; w: number; hh: number; cx: number; cy: number } | null = null;
  let m: { base: Scene; charId: Id; lay: Id; x0: number; y0: number; xf: { x?: number; y?: number; r?: number; sx?: number; sy?: number }; Mi: Aff; c: [number, number]; mode: "move" | "turn" | "size" } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, charId = charNow(sc); if (!charId) return; const b = boxNow(sc, charId), u = U();
      if (!b || !u.exp) { S().say("Pick an expression in the 🙂 Facial Animation Setup first"); return; }
      if (u.adj === "deform") { const k = b.pts.findIndex(([X, Y]) => Math.hypot(X - p.wx, Y - p.wy) < 9 / (p.zoom || 1)); if (k >= 0) d = { base: sc, charId, lay: b.lay, k, dv: [...b.dv], Mi: b.Mi, x0: b.cx - b.w / 2, y0: b.cy - b.hh / 2, w: b.w, hh: b.hh, cx: b.cx, cy: b.cy }; return; }
      if (u.adj === "transform") { const c = affApply(affInv(b.Mi), b.cx, b.cy) as [number, number]; m = { base: sc, charId, lay: b.lay, x0: p.wx, y0: p.wy, xf: b.xf, Mi: b.Mi, c, mode: p.shift ? "turn" : p.alt ? "size" : "move" }; }
    },
    move(p) {
      const u = U(); if (!u.exp || !p.buttons) return;
      if (d) { const [X, Y] = affApply(d.Mi, p.wx, p.wy), dv = [...d.dv], [ru, rv] = REST12[d.k]; dv[2 * d.k] = (X - d.x0) / d.w - ru; dv[2 * d.k + 1] = (Y - d.y0) / d.hh - rv;
        if (u.mirrorPts) { const mi = REST12.findIndex(([a, bb]) => Math.abs(a - (1 - ru)) < 1e-6 && Math.abs(bb - rv) < 1e-6); if (mi !== d.k) { dv[2 * mi] = -dv[2 * d.k]; dv[2 * mi + 1] = dv[2 * d.k + 1]; } }
        S().preview(setExpLayer(d.base, d.charId, u.feat, u.exp, d.lay, { dv })); return; }
      if (m) { const L0 = [m.Mi[0], m.Mi[1], m.Mi[2], m.Mi[3], 0, 0] as Aff, xf = { ...m.xf };
        if (m.mode === "move") { const [dx, dy] = affApply(L0, p.wx - m.x0, p.wy - m.y0); xf.x = (m.xf.x ?? 0) + dx; xf.y = (m.xf.y ?? 0) + dy; }
        else if (m.mode === "turn") xf.r = (m.xf.r ?? 0) + ((Math.atan2(p.wy - m.c[1], p.wx - m.c[0]) - Math.atan2(m.y0 - m.c[1], m.x0 - m.c[0])) * 180) / Math.PI;
        else { const k = Math.max(0.05, Math.hypot(p.wx - m.c[0], p.wy - m.c[1]) / Math.max(1e-3, Math.hypot(m.x0 - m.c[0], m.y0 - m.c[1]))); xf.sx = (m.xf.sx ?? 1) * k; xf.sy = (m.xf.sy ?? 1) * k; }
        S().preview(setExpLayer(m.base, m.charId, u.feat, u.exp, m.lay, { xf })); }
    },
    up() { const u = U(); if (d) { S().commitFrom(d.base, "Face: " + (u.exp ?? "") + " box"); d = null; } if (m) { S().commitFrom(m.base, "Face: " + (u.exp ?? "") + " " + m.mode); m = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, charId = charNow(sc); if (!charId || U().adj !== "deform") return; const b = boxNow(sc, charId); if (!b) return;
      const at = (uu: number, vv: number) => affApply(b.M, b.cx - b.w / 2 + uu * b.w, b.cy - b.hh / 2 + vv * b.hh);      // the box as drawn (dashed)
      x.save(); x.strokeStyle = "rgba(255,138,216,.85)"; x.lineWidth = px; x.beginPath(); b.pts.forEach(([X, Y], k) => (k ? x.lineTo(X, Y) : x.moveTo(X, Y))); x.closePath(); x.stroke();
      x.setLineDash([3 * px, 3 * px]); x.strokeStyle = "rgba(255,138,216,.4)"; x.beginPath(); const r0 = at(0, 0), r1 = at(1, 0), r2 = at(1, 1), r3 = at(0, 1); x.moveTo(r0[0], r0[1]); x.lineTo(r1[0], r1[1]); x.lineTo(r2[0], r2[1]); x.lineTo(r3[0], r3[1]); x.closePath(); x.stroke(); x.setLineDash([]);
      x.fillStyle = "#fff"; x.strokeStyle = "#e0469e"; for (const [X, Y] of b.pts) { x.beginPath(); x.arc(X, Y, 4 * px, 0, Math.PI * 2); x.fill(); x.stroke(); } x.restore();
    },
    busy: () => true,
    cancel() { if (d) { S().preview(d.base); d = null; } if (m) { S().preview(m.base); m = null; } },
    hint: () => (!U().exp ? "🙂 Pick an expression in the Facial Animation Setup" : U().adj === "deform" ? "🙂 " + U().exp + ": drag the box's handles (Mirror points moves the opposite one too)" : U().adj === "transform" ? "🙂 " + U().exp + ": drag = move · Shift = turn · Alt = size" : "🙂 " + U().exp + ": pick its drawing in the window"),
  };
}
