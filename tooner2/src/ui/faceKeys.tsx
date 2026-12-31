// F4 (face mockup sheet F4): the 😀 Face Key Editor window (Cartoon Animator's Face Key Editor, Stage, Ctrl+K) + its canvas tool.
// Tabs: Morph (pick features on the face dummy - click; drag in the pane = keys at the playhead; Head Orientation / Head Tilting buttons
// = head keys; Clear Selection; Default Key; Detail Settings), Template (style list, expression buttons, Expression strength), Transform /
// Deform (one feature or the whole Face at this frame: drag on the canvas or type; Reset Sprite / Reset All / Default Pose; Mirror Forward
// / Reverse). Every change is a key at the playhead (Head / Face / Eye / Face motion rows on the timeline).
import { create } from "zustand";
import { useRef, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { rigOf } from "../core/rig";
import { emptyHead, latticeFrame, xfAff, ZERO } from "../core/head360";
import { ensureFx, exprOut, FEAT_LABEL, fxOf, mergeFrameKeys, REST12, type FFeat } from "../core/faceSetup";
import { applyTemplate, defaultKey, FPICKS, fpickLayer, frameDv, frameXf, headBoneOf, headVals, keyFrameDv, keyFrameXf, keyMany, mirrorFrame, morphVals, PICK_LABEL, resetAll, resetSliders, resetSprite, sliders, TEMPLATE_STYLES, templateVals, valNow, type FPick, type FXf, type MorphPick } from "../core/faceKeys";
import { applyOwn, faceP, freeName, MINE, mixNow, ownList, ownVals, removeExp, startP, type OwnExp } from "../core/faceExpr";
import { exprPic, readyPic } from "../core/faceCreator/exprHost";
import { deletePreset, savePreset, usePresetList } from "./presetStore";
import { myExprs, openExprMaker } from "./exprMaker";
import { charNow } from "./charMode";
import type { ToolHandler } from "./tools";

type Tab = "morph" | "template" | "transform" | "deform";
interface FKUI { tab: Tab; picks: MorphPick[]; head: "turn" | "tilt" | null; style: string; tpl: string | null; k: number; detail: boolean; fp: FPick; lock: boolean; set: (p: Partial<FKUI>) => void }
export const useFKE = create<FKUI>((set) => ({ tab: "morph", picks: [], head: null, style: "Comic", tpl: null, k: 100, detail: false, fp: "mouth", lock: true, set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useFKE.getState();
// the character the face windows work on: the selected one (or one of its layers), else the only character with a face set up
export const faceChar = (sc: Scene): Id | null => { const c = charNow(sc); if (c) return c; const list = Object.values(sc.nodes).filter((n) => n.kind === "group" && rigOf(n)?.fx); return list.length === 1 ? list[0].id : null; };
const edit = (f: (s: Scene) => Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) S().setScene(s1, label); };
const TPL_ICON: Record<string, string> = { Happy: "😄", Sad: "😢", Angry: "😠", Surprise: "😮", Evil: "😈", Scared: "😨", Smug: "😏", Blink: "😑", Neutral: "😐", Smile: "🙂", Laugh: "😆", Cry: "😭", Disgust: "🤢", Shy: "😊", Sleepy: "😪", Thinking: "🤔" };

// the face dummy: where each pick sits (200 × 200)
const DUMMY: { p: MorphPick; d: string; label: [number, number] }[] = [
  { p: "browL", d: "M58,66 Q76,54 94,64 L94,72 Q76,63 58,74 Z", label: [76, 52] },
  { p: "browR", d: "M106,64 Q124,54 142,66 L142,74 Q124,63 106,72 Z", label: [124, 52] },
  { p: "eyeL", d: "M60,90 Q77,74 94,90 Q77,104 60,90 Z", label: [77, 112] },
  { p: "eyeR", d: "M106,90 Q123,74 140,90 Q123,104 106,90 Z", label: [123, 112] },
  { p: "look", d: "M70,90 a7,7 0 1,0 14,0 a7,7 0 1,0 -14,0 M116,90 a7,7 0 1,0 14,0 a7,7 0 1,0 -14,0", label: [100, 84] },
  { p: "nose", d: "M94,104 L100,124 L106,104 Z", label: [118, 120] },
  { p: "mouth", d: "M76,144 Q100,162 124,144 Q100,152 76,144 Z", label: [100, 172] },
];
function Dummy({ charId }: { charId: Id }) {
  const ui = useFKE(), sc = useApp((s) => s.doc.scene), ref = useRef<SVGSVGElement>(null), [drag, setDrag] = useState(false);
  const st = useRef<{ x: number; y: number; s0: Scene; f: number; moved: boolean; hit: MorphPick | "scale" | null } | null>(null);
  const toggle = (p: MorphPick) => U().set({ head: null, picks: ui.picks.includes(p) ? ui.picks.filter((q) => q !== p) : [...ui.picks, p] });
  const down = (e: React.PointerEvent) => { const t = (e.target as Element).closest("[data-fk]")?.getAttribute("data-fk") as MorphPick | null; (e.currentTarget as Element).setPointerCapture(e.pointerId); st.current = { x: e.clientX, y: e.clientY, s0: S().doc.scene, f: S().frame, moved: false, hit: t }; };
  const move = (e: React.PointerEvent) => {
    const q = st.current, r = ref.current?.getBoundingClientRect(); if (!q || !r) return;
    if (!q.moved && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 4) return; q.moved = true; setDrag(true);
    const dx = (e.clientX - q.x) / (r.width / 2), dy = (e.clientY - q.y) / (r.height / 2), base = (p: string) => valNow(q.s0, charId, p);
    const u = U(), vals = u.head ? headVals(q.s0, charId, u.head, base, dx, dy) : morphVals(q.s0, charId, u.picks, base, dx, dy);
    if (Object.keys(vals).length) S().preview(keyMany(q.s0, charId, q.f, vals));
  };
  const up = () => { const q = st.current; st.current = null; setDrag(false); if (!q) return;
    if (!q.moved) { if (q.hit) toggle(q.hit as MorphPick); return; }
    const u = U(); if (!u.head && !u.picks.length) { S().say("Pick a feature on the face (or a head button) first, then drag in the pane"); return; }
    if (S().doc.scene !== q.s0) S().commitFrom(q.s0, u.head ? "Head key" : "Face key: " + u.picks.map((p) => PICK_LABEL[p]).join(", ")); };
  const has = (p: MorphPick) => !!fxOf(sc, charId) && (p === "look" || p === "scale" ? true : !!fxOf(sc, charId)?.exp[p as FFeat]);
  return <div className="fk-pane-wrap">
    <svg ref={ref} className={"fk-pane" + (drag ? " drag" : "")} viewBox="0 0 200 200" data-fk-pane onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <ellipse cx="100" cy="108" rx="70" ry="86" className="fk-face" />
      {DUMMY.map((q) => <path key={q.p} d={q.d} data-fk={q.p} className={"fk-feat" + (ui.picks.includes(q.p) ? " on" : "") + (has(q.p) ? "" : " off")}><title>{PICK_LABEL[q.p]}</title></path>)}
      {ui.picks.map((p) => { const q = DUMMY.find((d) => d.p === p); return q ? <text key={p} x={q.label[0]} y={q.label[1]} className="fk-lbl">{PICK_LABEL[p]}</text> : null; })}
    </svg>
    <div className="fk-headbtns">
      <button className={"mini" + (ui.head === "turn" ? " on" : "")} data-fkb="turn" disabled={!rigOf(sc.nodes[charId])?.h360} title={rigOf(sc.nodes[charId])?.h360 ? "Head Orientation: drag in the pane = the head turns (left / right, up / down) - a head key" : "Make the 360 head first: Character › step 4 🔄 360 Turn makes one"} onClick={() => U().set({ head: ui.head === "turn" ? null : "turn", picks: [] })}>⟲ Head Orientation</button>
      <button className={"mini" + (ui.head === "tilt" ? " on" : "")} data-fkb="tilt" disabled={!headBoneOf(sc, charId)} title="Head Tilting: drag left / right in the pane = the head tilts - a head key" onClick={() => U().set({ head: ui.head === "tilt" ? null : "tilt", picks: [] })}>↻ Head Tilting</button>
      <button className="mini" data-fkb="gizmo" disabled={!rigOf(sc.nodes[charId])?.h360} title="The head-turn gizmo on the canvas (H): drag the blue dot = turn, the orange handle = tilt" onClick={() => S().setTool("hturn")}>🎯 On the canvas</button>
      <button className={"mini" + (ui.picks.includes("scale") ? " on" : "")} data-fk="scale" title="Eye Scale: drag up = bigger irises, down = smaller (Eye track)" onClick={() => toggle("scale")}>◉ Eye Scale</button>
    </div>
  </div>;
}

function Num({ label, v, set, suffix }: { label: string; v: number; set: (v: number) => void; suffix?: string }) {
  const [t, setT] = useState<string | null>(null);
  return <label className="h3-num"><span>{label}</span><input type="number" data-fkn={label} value={t ?? String(+v.toFixed(2))} onFocus={() => setT(String(+v.toFixed(2)))} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = parseFloat(t ?? ""); setT(null); if (Number.isFinite(n) && n !== v) set(n); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{suffix ? <i>{suffix}</i> : null}</label>;
}

function Detail({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), list = sliders(sc, charId), r = rigOf(sc.nodes[charId]);
  const s0 = useRef<Scene | null>(null);
  const groups: [string, typeof list][] = []; for (const q of list) { const g = FEAT_LABEL[q.f]; const at = groups.find((x) => x[0] === g); if (at) at[1].push(q); else groups.push([g, [q]]); }
  return <div className="fk-detail" data-fk-detail>
    <div className="row"><b>Detail Settings</b><span className="dim"> · keys at frame {f}</span><button className="mini" data-fkb="dreset" style={{ marginLeft: "auto" }} onClick={() => edit((s) => resetSliders(s, charId, f), "Face: reset sliders")}>↺ Reset</button></div>
    {groups.map(([g, qs]) => <details key={g} className="fk-dgroup" open={g === "Mouth" || g === "Eye L"}><summary>{g}{qs[0].track === "eye" ? " · Eye track" : ""}</summary>
      {qs.map((q) => { const v = r?.fv?.[`${q.f}.${q.e}`] ?? 0; return <label key={q.prop} className="h3-q fk-sl"><span>{q.e}</span><input type="range" min={0} max={100} value={Math.round(v * 100)} data-fks={q.prop}
        onPointerDown={() => { s0.current = S().doc.scene; }} onChange={(e) => { const b = s0.current ?? S().doc.scene; S().preview(keyMany(b, charId, f, { [q.prop]: +e.target.value / 100 })); if (!s0.current) S().commitFrom(b, "Face: " + q.e); }}
        onPointerUp={() => { if (s0.current && S().doc.scene !== s0.current) S().commitFrom(s0.current, "Face: " + q.e); s0.current = null; }} /><b>{Math.round(v * 100)}</b></label>; })}
    </details>)}
  </div>;
}

export function FaceKeyPanel() {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), ui = useFKE(), charId = faceChar(sc), kBase = useRef<Scene | null>(null);
  if (!charId) return <div className="fk"><p className="dim">Click a character first: every head from the Face Creator has its expressions ready.</p></div>;
  const fx = fxOf(sc, charId);
  if (!fx) return <div className="fk"><p className="ced-p">The face has no expressions yet. They come from the 🙂 Facial Animation Setup (made defaults, one click).</p>
    <button className="mini fk-start" onClick={() => { const e = ensureFx(S().doc.scene, charId); if (!e.ok) S().say(e.why ?? ""); else S().setScene(e.scene, "Facial Animation Setup"); }}>🙂 Make the expressions</button></div>;
  const own = faceP(sc, charId), tpls = TEMPLATE_STYLES[ui.style] ?? [], lay = fpickLayer(sc, charId, ui.fp);
  const applyTpl = (name: string, k: number) => { const t = tpls.find((q) => q.name === name); if (!t) return; U().set({ tpl: name }); S().setScene(applyTemplate(S().doc.scene, charId, f, t, k / 100), "Template: " + name); };
  return <div className="fk" data-fk-char={charId}>
    <div className="fk-frame dim">Keys at frame <b>{f}</b> (move the playhead for the next key)</div>
    <div className="h3-tabs fk-tabs">{(["morph", "template", "transform", "deform"] as const).map((t) => <button key={t} data-fktab={t} className={ui.tab === t ? "on" : ""} onClick={() => U().set({ tab: t })}>{{ morph: "Morph", template: "Template", transform: "Transform", deform: "Deform" }[t]}</button>)}</div>
    {ui.tab === "morph" ? <>
      <Dummy charId={charId} />
      <p className="dim fk-help">{ui.head === "turn" ? "Drag in the pane: the head turns with the mouse - a head key." : ui.head === "tilt" ? "Drag left / right in the pane: the head tilts - a head key." : ui.picks.length ? "Drag in the pane: " + ui.picks.map((p) => PICK_LABEL[p]).join(", ") + " change - a face key (up / down, left / right)." : "Click features on the face to pick them (several = Solo Feature Selection), then drag in the pane."}</p>
      <div className="row wrap"><button className="mini" data-fkb="clear" onClick={() => U().set({ picks: [], head: null })}>✕ Clear Selection</button>
        <button className="mini" data-fkb="default" title="Neutral Head, Face and Eye at this frame (a key)" onClick={() => edit((s) => defaultKey(s, charId, f), "Default Key")}>⊙ Default Key</button>
        <button className={"mini" + (ui.detail ? " on" : "")} data-fkb="detail" onClick={() => U().set({ detail: !ui.detail })}>☰ Detail Settings</button></div>
    </> : ui.tab === "template" ? <>
      <label className="h3-q"><span>Expression Style</span><select data-fk="style" value={ui.style} onChange={(e) => U().set({ style: e.target.value, tpl: null })}>{[...Object.keys(TEMPLATE_STYLES), MINE].map((k) => <option key={k}>{k}</option>)}</select></label>
      {ui.style === MINE ? <Mine charId={charId} f={f} /> : <><div className="fk-tpls">{tpls.map((t) => <button key={t.name} data-tpl={t.name} className={"fk-tpl" + (ui.tpl === t.name ? " on" : "")} onClick={() => applyTpl(t.name, ui.k)}>{own ? <span className="fk-pic" dangerouslySetInnerHTML={{ __html: readyPic(own, templateVals(sc, charId, t, 1)) }} /> : <span className="fk-ico">{TPL_ICON[t.name] ?? "🙂"}</span>}{t.name}</button>)}</div>
        <div className="row wrap"><button className="mini pri" data-fkb="xnew" title="The Face Creator's sliders for eyes, brows, nose and mouth: make your own expression" onClick={() => openExprMaker(charId)}>😀 Make an expression…</button>{own && ui.tpl && tpls.some((q) => q.name === ui.tpl) ? <button className="mini" data-fkb="xfrom" title="Opens it in the Expression editor as a start for your own" onClick={() => openExprMaker(charId, undefined, startP(S().doc.scene, charId, tpls.find((q) => q.name === ui.tpl)!) ?? undefined)}>✎ Change {ui.tpl}</button> : null}</div></>}
      <label className="h3-q"><span>Expression</span><input type="range" min={0} max={100} value={ui.k} data-fk="strength" onPointerDown={() => { kBase.current = S().doc.scene; }} onChange={(e) => { U().set({ k: +e.target.value }); if (!ui.tpl) return; const t = tpls.find((q) => q.name === ui.tpl), b = kBase.current ?? S().doc.scene; if (ui.style !== MINE && !t) return; S().preview(t ? applyTemplate(b, charId, f, t, +e.target.value / 100) : keyMany(b, charId, f, ownVals(b, charId, ui.tpl, +e.target.value / 100))); if (!kBase.current) S().commitFrom(b, "Template strength"); }} onPointerUp={() => { if (kBase.current && S().doc.scene !== kBase.current) S().commitFrom(kBase.current, "Template strength"); kBase.current = null; }} /><b>{ui.k}</b></label>
      <div className="row wrap"><button className={"mini" + (ui.detail ? " on" : "")} data-fkb="detail" onClick={() => U().set({ detail: !ui.detail })}>☰ Detail Settings</button><button className="mini" data-fkb="default" onClick={() => edit((s) => defaultKey(s, charId, f), "Default Key")}>⊙ Default Key</button></div>
    </> : <>
      <div className="fas-parts fk-fparts">{FPICKS.map((p) => <button key={p} data-fp={p} className={"mini" + (p === ui.fp ? " on" : "")} disabled={!fpickLayer(sc, charId, p)} onClick={() => U().set({ fp: p })}>{p === "face" ? "🙂 Face" : FEAT_LABEL[p]}</button>)}</div>
      {lay ? ui.tab === "transform" ? <XfNums charId={charId} lay={lay} f={f} /> : <p className="dim">Drag the 12 handles of the box on the canvas: the {ui.fp === "face" ? "face" : FEAT_LABEL[ui.fp as FFeat].toLowerCase()} bends at this frame.</p> : null}
      <div className="row wrap"><button className="mini" data-fkb="rsprite" disabled={!lay} onClick={() => edit((s) => resetSprite(s, charId, f, lay!, ui.tab as "transform" | "deform"), "Reset Sprite")}>↺ Reset Sprite</button>
        <button className="mini" data-fkb="rall" onClick={() => edit((s) => resetAll(s, charId, f, ui.tab as "transform" | "deform"), "Reset All")}>↺ Reset All</button>
        <button className="mini" data-fkb="dpose" title="Transform and Deform of every feature back to as drawn (keys at this frame)" onClick={() => edit((s) => resetAll(s, charId, f, "both"), "Default Pose")}>⊙ Default Pose</button></div>
      {ui.fp !== "face" && ui.fp !== "nose" && ui.fp !== "mouth" ? <div className="row wrap fk-mirror"><span className="dim">Mirror</span><button className="mini" data-fkb="mfwd" onClick={() => edit((s) => mirrorFrame(s, charId, f, ui.fp, ui.tab as "transform" | "deform", false), "Mirror Forward")}>⇉ Forward (to the pair)</button><button className="mini" data-fkb="mrev" onClick={() => edit((s) => mirrorFrame(s, charId, f, ui.fp, ui.tab as "transform" | "deform", true), "Mirror Reverse")}>⇇ Reverse (from the pair)</button></div> : null}
    </>}
    {ui.detail && (ui.tab === "morph" || ui.tab === "template") ? <Detail charId={charId} /> : null}
  </div>;
}
/** ★ your own expressions: a click = on the character at the playhead, as a key */
function Mine({ charId, f }: { charId: Id; f: number }) {
  const sc = useApp((s) => s.doc.scene), ui = useFKE(), own = faceP(sc, charId); usePresetList("fexpr"); const L = myExprs(charId), on = L.find((q) => q.o.n === ui.tpl);
  const put = (o: OwnExp) => { U().set({ tpl: o.n }); S().setScene(applyOwn(S().doc.scene, charId, f, o, ui.k / 100), `Expression "${o.n}" at ${f}`, null, true); };
  const now = () => { const s = S().doc.scene, o = mixNow(s, charId, freeName(s, charId, `Face ${ownList(s, charId).length + 1}`)); if (!Object.keys(o.mix!).length) { S().say("The face is neutral here: set sliders in ☰ Detail Settings first, then keep it"); return; } S().setScene(applyOwn(s, charId, f, o), `Keep the face as "${o.n}"`, null, true); void savePreset<OwnExp>("fexpr", o.n, o); U().set({ tpl: o.n }); };
  const del = () => { if (!on) return; const n = on.o.n; S().setScene(removeExp(S().doc.scene, charId, n), `Delete expression "${n}"`, null, true); if (on.id) void deletePreset("fexpr", on.id); U().set({ tpl: null }); S().say(`"${n}" is deleted (Ctrl+Z brings it back on this character)`); };
  return <>{L.length ? <div className="fk-tpls">{L.map(({ o, here }) => <button key={o.n} data-own={o.n} className={"fk-tpl" + (ui.tpl === o.n ? " on" : "")} title={here ? "On this character. Click = shown from this frame" : "From your library. Click = on this character too"} onClick={() => put(o)}>{own && !o.mix ? <span className="fk-pic" dangerouslySetInnerHTML={{ __html: exprPic(own, o) }} /> : own ? <span className="fk-pic" dangerouslySetInnerHTML={{ __html: readyPic(own, templateVals(sc, charId, { name: o.n, v: o.mix ?? {} }, 1)) }} /> : <span className="fk-ico">🙂</span>}{o.n}</button>)}</div> : <p className="dim">Nothing here yet. Make your first expression: the same sliders as in the Face Creator, for the eyes, brows, nose and mouth.</p>}
    <div className="row wrap"><button className="mini pri" data-fkb="xnew" onClick={() => openExprMaker(charId)}>😀 Make an expression…</button>{on && !on.o.mix ? <button className="mini" data-fkb="xedit" onClick={() => openExprMaker(charId, on.o)}>✎ Change</button> : null}{on ? <button className="mini" data-fkb="xdel" onClick={del}>🗑 Delete</button> : null}<button className="mini" data-fkb="xkeep" title="What the sliders of ☰ Detail Settings show now becomes an expression in this list" onClick={now}>＋ Keep the face of this frame</button></div></>;
}
function XfNums({ charId, lay, f }: { charId: Id; lay: Id; f: number }) {
  const sc = useApp((s) => s.doc.scene), ui = useFKE(), q = frameXf(sc, charId, lay);
  const put = (p: FXf, label: string) => edit((s) => keyFrameXf(s, charId, f, lay, { ...frameXf(s, charId, lay), ...p }), label);
  return <div className="h3-nums">
    <Num label="X" v={q.x ?? 0} set={(v) => put({ x: v }, "Face key: move")} /><Num label="Y" v={q.y ?? 0} set={(v) => put({ y: v }, "Face key: move")} />
    <Num label="W" suffix="%" v={(1 + (q.sx ?? 0)) * 100} set={(v) => put(ui.lock ? { sx: v / 100 - 1, sy: v / 100 - 1 } : { sx: v / 100 - 1 }, "Face key: size")} />
    <Num label="H" suffix="%" v={(1 + (q.sy ?? 0)) * 100} set={(v) => put(ui.lock ? { sx: v / 100 - 1, sy: v / 100 - 1 } : { sy: v / 100 - 1 }, "Face key: size")} />
    <Num label="R" suffix="°" v={q.r ?? 0} set={(v) => put({ r: v }, "Face key: turn")} />
    <label className="h3-chk"><input type="checkbox" checked={ui.lock} onChange={(e) => U().set({ lock: e.target.checked })} /> Lock ratio</label>
    <p className="dim fas-span">Or drag it on the canvas: drag = move, Shift = turn, Alt = size.</p>
  </div>;
}

// ---- the 😀 tool: Transform = drag the feature, Deform = the 12-point box at this frame ----
function boxNow(sc: Scene, charId: Id) {
  const r = rigOf(sc.nodes[charId]), fx = fxOf(sc, charId), u = U(); if (!r || !fx) return null; const lay = fpickLayer(sc, charId, u.fp); if (!lay) return null;
  const h = r.h360 ?? emptyHead(fx.frame), fr = latticeFrame((q) => sc.nodes[q], charId, h, lay, r.hx ?? 0, r.hy ?? 0), H = sc.nodes[h.frame]; if (!fr || !H) return null;
  const all = mergeFrameKeys(exprOut(fx, r.fv ?? {}), r.fk)?.xf.get(lay), cx = fr.x0 + fr.w / 2, cy = fr.y0 + fr.h / 2;
  const ex = all ? { ...ZERO, ...all } : ZERO, M: Aff = affMul(affMul(worldAff(sc, H), fr.T), xfAff(ex, cx, cy)), dv = frameDv(sc, charId, lay);
  const pts = REST12.map(([pu, pv], k) => affApply(M, fr.x0 + (pu + dv[2 * k]) * fr.w, fr.y0 + (pv + dv[2 * k + 1]) * fr.h));
  return { lay, dv, pts, M, Mi: affInv(M), x0: fr.x0, y0: fr.y0, w: fr.w, hh: fr.h, cx, cy };
}
export function faceKeyTool(): ToolHandler {
  let d: { base: Scene; charId: Id; lay: Id; k: number; dv: number[]; Mi: Aff; x0: number; y0: number; w: number; hh: number; f: number } | null = null;
  let m: { base: Scene; charId: Id; lay: Id; x0: number; y0: number; xf: FXf; Mi: Aff; c: [number, number]; mode: "move" | "turn" | "size"; f: number } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, charId = faceChar(sc), u = U(); if (!charId) return; if (u.tab !== "transform" && u.tab !== "deform") return; const b = boxNow(sc, charId); if (!b) return;
      if (u.tab === "deform") { const k = b.pts.findIndex(([X, Y]) => Math.hypot(X - p.wx, Y - p.wy) < 9 / (p.zoom || 1)); if (k >= 0) d = { base: sc, charId, lay: b.lay, k, dv: [...b.dv], Mi: b.Mi, x0: b.x0, y0: b.y0, w: b.w, hh: b.hh, f: S().frame }; return; }
      const c = affApply(affInv(b.Mi), b.cx, b.cy) as [number, number]; m = { base: sc, charId, lay: b.lay, x0: p.wx, y0: p.wy, xf: frameXf(sc, charId, b.lay), Mi: b.Mi, c, mode: p.shift ? "turn" : p.alt ? "size" : "move", f: S().frame };
    },
    move(p) {
      if (!p.buttons) return;
      if (d) { const [X, Y] = affApply(d.Mi, p.wx, p.wy), dv = [...d.dv], [ru, rv] = REST12[d.k]; dv[2 * d.k] = (X - d.x0) / d.w - ru; dv[2 * d.k + 1] = (Y - d.y0) / d.hh - rv; S().preview(keyFrameDv(d.base, d.charId, d.f, d.lay, dv)); return; }
      if (m) { const L0 = [m.Mi[0], m.Mi[1], m.Mi[2], m.Mi[3], 0, 0] as Aff, xf = { ...m.xf };
        if (m.mode === "move") { const [dx, dy] = affApply(L0, p.wx - m.x0, p.wy - m.y0); xf.x = (m.xf.x ?? 0) + dx; xf.y = (m.xf.y ?? 0) + dy; }
        else if (m.mode === "turn") xf.r = (m.xf.r ?? 0) + ((Math.atan2(p.wy - m.c[1], p.wx - m.c[0]) - Math.atan2(m.y0 - m.c[1], m.x0 - m.c[0])) * 180) / Math.PI;
        else { const k = Math.max(0.05, Math.hypot(p.wx - m.c[0], p.wy - m.c[1]) / Math.max(1e-3, Math.hypot(m.x0 - m.c[0], m.y0 - m.c[1]))); xf.sx = (1 + (m.xf.sx ?? 0)) * k - 1; xf.sy = (1 + (m.xf.sy ?? 0)) * k - 1; }
        S().preview(keyFrameXf(m.base, m.charId, m.f, m.lay, xf)); }
    },
    up() { if (d) { if (S().doc.scene !== d.base) S().commitFrom(d.base, "Face key: deform"); d = null; } if (m) { if (S().doc.scene !== m.base) S().commitFrom(m.base, "Face key: " + m.mode); m = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, charId = faceChar(sc), u = U(); if (!charId || (u.tab !== "deform" && u.tab !== "transform")) return; const b = boxNow(sc, charId); if (!b) return;
      const at = (uu: number, vv: number) => affApply(b.M, b.x0 + uu * b.w, b.y0 + vv * b.hh);
      x.save(); x.setLineDash([3 * px, 3 * px]); x.strokeStyle = "rgba(90,170,255,.6)"; x.lineWidth = px; x.beginPath(); const r0 = at(0, 0), r1 = at(1, 0), r2 = at(1, 1), r3 = at(0, 1); x.moveTo(r0[0], r0[1]); x.lineTo(r1[0], r1[1]); x.lineTo(r2[0], r2[1]); x.lineTo(r3[0], r3[1]); x.closePath(); x.stroke(); x.setLineDash([]);
      if (u.tab === "deform") { x.strokeStyle = "rgba(90,170,255,.95)"; x.beginPath(); b.pts.forEach(([X, Y], k) => (k ? x.lineTo(X, Y) : x.moveTo(X, Y))); x.closePath(); x.stroke(); x.fillStyle = "#fff"; x.strokeStyle = "#2f7de1"; for (const [X, Y] of b.pts) { x.beginPath(); x.arc(X, Y, 4 * px, 0, Math.PI * 2); x.fill(); x.stroke(); } }
      x.restore();
    },
    busy: () => true,
    cancel() { if (d) { S().preview(d.base); d = null; } if (m) { S().preview(m.base); m = null; } },
    hint: () => { const u = U(); return u.tab === "deform" ? "😀 Deform: drag the box's handles - the feature bends at this frame (a key)" : u.tab === "transform" ? "😀 Transform: drag = move · Shift = turn · Alt = size (a key at this frame)" : "😀 Face Key Editor: pick features on the dummy, drag in its pane = keys at the playhead"; },
  };
}
