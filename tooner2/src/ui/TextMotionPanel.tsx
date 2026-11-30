// Text Motion editor (Properties, for a selected Text Motion block): text ({accent words}, new lines), aside line, looks, font and type
// settings, colours / gradient / accent, outlines, extrude, shadow, glow, and the animation - unit, In / Emphasis / Out with timing.
import { useState } from "react";
import { FONTS, fontCss } from "../core/fonts";
import { TM_EM, TM_IN, TM_LOOKS, TM_OUT, lookSpec, setTM, tmOf, tmTimes, layoutTM, unitIndex, type TMAnim, type TMSpec, type TMStyle } from "../core/textmotion";
import type { Id } from "../core/types";
import { defaultArrow, type ArrowSpec, type Callout } from "../core/callout";
import { SFX } from "../core/sfx";
import { preview as listen } from "./audioPlayer";
import { useApp } from "./store";

const S = () => useApp.getState();
function N({ label, value, min, max, step = 1, on, cls }: { label: string; value: number; min?: number; max?: number; step?: number; on: (v: number) => void; cls?: string }) {
  return <label className="prop"><span>{label}</span><input type="number" className={cls} min={min} max={max} step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) on(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); }} /></label>;
}
function C({ label, value, on, cls }: { label: string; value: string; on: (v: string) => void; cls?: string }) {
  return <label className="prop"><span>{label}</span><input type="color" className={cls} value={value.slice(0, 7)} onChange={(e) => on(e.target.value)} /></label>;
}
export function TextMotionEditor({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), spec = tmOf(sc.nodes[id]), [tab, setTab] = useState<"text" | "style" | "anim" | "place">("text");
  if (!spec) return null;
  const st = spec.style, an = spec.anim;
  const put = (p: { text?: string; aside?: string; style?: Partial<TMStyle>; anim?: Partial<TMAnim> }, label: string) => S().setScene(setTM(S().doc.scene, id, p), "Text motion: " + label, "tm:" + id + label);
  const ss = (p: Partial<TMStyle>, label: string) => put({ style: p }, label), sa = (p: Partial<TMAnim>, label: string) => put({ anim: p }, label);
  const look = (lid: string, withSample: boolean) => { const g = S().doc.scene.nodes[id], cur = tmOf(g)!, next: TMSpec = lookSpec(cur, lid, withSample); S().setScene(setTM(S().doc.scene, id, next), "Text motion look: " + lid); };
  const n = unitIndex(layoutTM(spec).units).n, T = tmTimes(an, n);
  const preview = () => { const A = S().doc.scene.anim; if (!A || A.frames < (Number.isFinite(T.end) ? T.end : T.inEnd + 24) + 4) { const sc0 = S().doc.scene; S().setScene({ ...sc0, anim: { ...(sc0.anim ?? { fps: 24, frames: 120, tracks: {} }), frames: Math.max(sc0.anim?.frames ?? 120, Math.ceil((Number.isFinite(T.end) ? T.end : T.inEnd + 48) + 12)) } }, "Timeline length for text", null, true); } useApp.setState({ timeline: true }); S().setFrame(Math.max(0, an.at - 2)); useApp.setState({ playing: true }); };
  return <div className="tm-editor">
    <h5>✦ Text motion <button className="mini tm-preview" title="Play it from its start" onClick={preview}>▶ Preview</button></h5>
    <div className="row seg tm-tabs">{(["text", "style", "anim", "place"] as const).map((t) => <button key={t} data-v={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "text" ? "Text & looks" : t === "style" ? "Style" : t === "anim" ? "Animation" : "Place & arrow"}</button>)}</div>
    {tab === "text" ? <>
      <textarea className="tm-text" rows={3} value={spec.text} onChange={(e) => put({ text: e.target.value }, "text")} />
      <p className="dim">New line = Enter. Put {"{braces}"} around words for the accent colour.</p>
      <label className="prop"><span>Aside</span><input className="tm-aside" placeholder="(a small line under it)" value={spec.aside} onChange={(e) => put({ aside: e.target.value }, "aside")} /></label>
      <div className="tm-looks">{TM_LOOKS.map((L) => <button key={L.id} data-look={L.id} className="tm-look" title={`${L.label} (Shift+click: with its sample text)`} style={{ fontFamily: fontCss(L.style.font) }} onClick={(e) => look(L.id, e.shiftKey)}>{L.label}</button>)}</div>
      <p className="dim">{n} {an.unit === "letter" ? "letters" : an.unit === "word" ? "words" : "lines"} · in at frame {an.at} · fully in at {Math.round(T.inEnd)}{Number.isFinite(T.outStart) ? ` · out ${Math.round(T.outStart)}–${Math.round(T.end)}` : " · stays"}</p>
    </> : null}
    {tab === "style" ? <>
      <label className="prop"><span>Font</span><select className="tm-font" value={st.font} style={{ fontFamily: fontCss(st.font) }} onChange={(e) => ss({ font: e.target.value }, "font")}>{FONTS.map((f) => <option key={f.id} value={f.id} style={{ fontFamily: fontCss(f.id) }}>{f.label}</option>)}{Object.keys(sc.fonts ?? {}).map((fam) => <option key={fam} value={fam}>{sc.fonts![fam].name} (yours)</option>)}</select></label>
      <label className="prop"><span>Your font</span><input type="file" className="tm-font-file" accept=".ttf,.otf,.woff,.woff2" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => { const fam = "U " + f.name.replace(/\.[^.]+$/, ""), sc1 = S().doc.scene; S().setScene({ ...sc1, fonts: { ...(sc1.fonts ?? {}), [fam]: { name: f.name, data: String(r.result) } } }, "Add font"); setTimeout(() => ss({ font: fam }, "font"), 400); }; r.readAsDataURL(f); }} /></label>
      <N label="Size" cls="tm-size" value={st.size} min={6} max={1000} on={(v) => ss({ size: v }, "size")} />
      <N label="Slant°" cls="tm-skew" value={st.skew} min={-30} max={30} on={(v) => ss({ skew: v }, "slant")} />
      <N label="Letter spacing" cls="tm-track" value={st.track} min={-0.2} max={1} step={0.01} on={(v) => ss({ track: v }, "spacing")} />
      <N label="Line height" value={st.lead} min={0.6} max={3} step={0.05} on={(v) => ss({ lead: v }, "line height")} />
      <div className="row seg tm-align">{(["left", "center", "right"] as const).map((a) => <button key={a} className={st.align === a ? "on" : ""} onClick={() => ss({ align: a }, "align")}>{a}</button>)}</div>
      <label className="prop chk"><input type="checkbox" className="tm-caps" checked={st.caps} onChange={(e) => ss({ caps: e.target.checked }, "caps")} /><span>CAPS</span></label>
      <C label="Colour" cls="tm-fill" value={st.fill} on={(v) => ss({ fill: v }, "colour")} />
      <label className="prop chk"><input type="checkbox" className="tm-grad" checked={!!st.fill2} onChange={(e) => ss({ fill2: e.target.checked ? "#ffb070" : null }, "gradient")} /><span>Gradient</span></label>
      {st.fill2 ? <><C label="To colour" value={st.fill2} on={(v) => ss({ fill2: v }, "gradient colour")} /><N label="Gradient angle°" value={st.gradAngle} min={0} max={359} on={(v) => ss({ gradAngle: v }, "gradient angle")} /></> : null}
      <C label="Accent {words}" cls="tm-accent" value={st.accent} on={(v) => ss({ accent: v }, "accent")} />
      <N label="Accent size ×" value={st.accentScale} min={0.3} max={3} step={0.05} on={(v) => ss({ accentScale: v }, "accent size")} />
      <h6>Outlines</h6>
      {st.outlines.map((o, i) => <div key={i} className="row tm-outline"><input type="color" value={o.color} onChange={(e) => ss({ outlines: st.outlines.map((q, k) => (k === i ? { ...q, color: e.target.value } : q)) }, "outline colour")} /><input type="number" className="tm-ol-w" min={0} max={60} value={o.width} onChange={(e) => ss({ outlines: st.outlines.map((q, k) => (k === i ? { ...q, width: Math.max(0, +e.target.value) } : q)) }, "outline width")} /><button className="mini" onClick={() => ss({ outlines: st.outlines.filter((_, k) => k !== i) }, "remove outline")}>×</button></div>)}
      {st.outlines.length < 3 ? <button className="mini tm-add-outline" onClick={() => ss({ outlines: [...st.outlines, { color: st.outlines.length % 2 ? "#ffffff" : "#1a1420", width: 5 }] }, "add outline")}>+ outline</button> : null}
      <label className="prop chk"><input type="checkbox" className="tm-extrude" checked={!!st.extrude} onChange={(e) => ss({ extrude: e.target.checked ? { depth: 12, angle: 60, color: "#3a2050" } : null }, "extrude")} /><span>Extrude (3D depth)</span></label>
      {st.extrude ? <><N label="Depth" value={st.extrude.depth} min={1} max={80} on={(v) => ss({ extrude: { ...st.extrude!, depth: v } }, "extrude depth")} /><N label="Angle°" value={st.extrude.angle} min={-180} max={180} on={(v) => ss({ extrude: { ...st.extrude!, angle: v } }, "extrude angle")} /><C label="Side colour" value={st.extrude.color} on={(v) => ss({ extrude: { ...st.extrude!, color: v } }, "extrude colour")} /></> : null}
      <label className="prop chk"><input type="checkbox" className="tm-shadow" checked={!!st.shadow} onChange={(e) => ss({ shadow: e.target.checked ? { dx: 0, dy: 8, blur: 6, color: "#000000", opacity: 0.45 } : null }, "shadow")} /><span>Drop shadow</span></label>
      {st.shadow ? <><N label="Shadow X" value={st.shadow.dx} min={-200} max={200} on={(v) => ss({ shadow: { ...st.shadow!, dx: v } }, "shadow x")} /><N label="Shadow Y" value={st.shadow.dy} min={-200} max={200} on={(v) => ss({ shadow: { ...st.shadow!, dy: v } }, "shadow y")} /><N label="Shadow blur" value={st.shadow.blur} min={0} max={80} on={(v) => ss({ shadow: { ...st.shadow!, blur: v } }, "shadow blur")} /><N label="Shadow opacity" value={st.shadow.opacity} min={0} max={1} step={0.05} on={(v) => ss({ shadow: { ...st.shadow!, opacity: v } }, "shadow opacity")} /><C label="Shadow colour" value={st.shadow.color} on={(v) => ss({ shadow: { ...st.shadow!, color: v } }, "shadow colour")} /></> : null}
      <label className="prop chk"><input type="checkbox" className="tm-glow" checked={!!st.glow} onChange={(e) => ss({ glow: e.target.checked ? { color: "#ffb050", size: 24, strength: 0.8 } : null }, "glow")} /><span>Glow</span></label>
      {st.glow ? <><C label="Glow colour" value={st.glow.color} on={(v) => ss({ glow: { ...st.glow!, color: v } }, "glow colour")} /><N label="Glow size" value={st.glow.size} min={1} max={200} on={(v) => ss({ glow: { ...st.glow!, size: v } }, "glow size")} /><N label="Glow strength" value={st.glow.strength} min={0} max={3} step={0.05} on={(v) => ss({ glow: { ...st.glow!, strength: v } }, "glow strength")} /></> : null}
      {spec.aside.trim() ? <><h6>Aside line</h6><label className="prop"><span>Font</span><select value={st.asideFont} onChange={(e) => ss({ asideFont: e.target.value }, "aside font")}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label><C label="Colour" value={st.asideColor} on={(v) => ss({ asideColor: v }, "aside colour")} /><N label="Size ×" value={st.asideSize} min={0.1} max={1} step={0.02} on={(v) => ss({ asideSize: v }, "aside size")} /></> : null}
    </> : null}
    {tab === "anim" ? <>
      <div className="row seg tm-unit">{(["letter", "word", "line"] as const).map((u) => <button key={u} data-v={u} className={an.unit === u ? "on" : ""} onClick={() => sa({ unit: u }, "unit")}>{u === "letter" ? "Letters" : u === "word" ? "Words" : "Lines"}</button>)}</div>
      <h6>In</h6>
      <div className="tm-presets tm-in">{Object.entries(TM_IN).map(([k, v]) => <button key={k} data-p={k} className={an.inP === k ? "on" : ""} onClick={() => sa({ inP: k }, "in")}>{v.label}</button>)}</div>
      <N label="In length (frames)" cls="tm-indur" value={an.inDur} min={0} max={600} on={(v) => sa({ inDur: v }, "in length")} />
      <N label="Stagger (frames)" cls="tm-stagger" value={an.stagger} min={0} max={60} step={0.5} on={(v) => sa({ stagger: v }, "stagger")} />
      <label className="prop"><span>Order</span><select className="tm-order" value={an.order} onChange={(e) => sa({ order: e.target.value as TMAnim["order"] }, "order")}><option value="forward">first → last</option><option value="backward">last → first</option><option value="center">from the centre</option><option value="edges">from the edges</option><option value="random">random</option></select></label>
      <h6>Emphasis (while on screen)</h6>
      <label className="prop"><span>Emphasis</span><select className="tm-em" value={an.emP} onChange={(e) => sa({ emP: e.target.value }, "emphasis")}>{Object.entries(TM_EM).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
      {an.emP !== "none" ? <N label="Strength" value={an.emAmt} min={0} max={5} step={0.1} on={(v) => sa({ emAmt: v }, "emphasis strength")} /> : null}
      <h6>Out</h6>
      <div className="tm-presets tm-out">{Object.entries(TM_OUT).map(([k, v]) => <button key={k} data-p={k} className={an.outP === k ? "on" : ""} onClick={() => sa({ outP: k }, "out")}>{v.label}</button>)}</div>
      {an.outP !== "stay" ? <><N label="Out length (frames)" value={an.outDur} min={0} max={600} on={(v) => sa({ outDur: v }, "out length")} /><N label="Out stagger" value={an.outStagger} min={0} max={60} step={0.5} on={(v) => sa({ outStagger: v }, "out stagger")} /><N label="Hold (frames on screen)" cls="tm-hold" value={an.hold} min={0} max={100000} on={(v) => sa({ hold: v }, "hold")} /></> : null}
      <h6>Sound</h6>
      <div className="row"><select className="tm-sfx" value={spec.sound?.sfx ?? ""} onChange={(e) => S().setScene(setTM(S().doc.scene, id, { sound: e.target.value ? { each: false, vol: 0.7, ...(spec.sound ?? {}), sfx: e.target.value } : null }), "Text motion: sound")}><option value="">no sound</option>{SFX.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
        {spec.sound?.sfx ? <button className="mini" title="Listen" onClick={() => listen(S().doc.scene, "sfx:" + spec.sound!.sfx)}>▶</button> : null}</div>
      {spec.sound?.sfx ? <><label className="prop chk"><input type="checkbox" className="tm-sfx-each" checked={spec.sound.each} onChange={(e) => S().setScene(setTM(S().doc.scene, id, { sound: { ...spec.sound!, each: e.target.checked } }), "Text motion: sound per unit")} /><span>One per {an.unit} as it comes in</span></label>
        <N label="Volume %" value={spec.sound.vol * 100} min={0} max={300} on={(v) => S().setScene(setTM(S().doc.scene, id, { sound: { ...spec.sound!, vol: v / 100 } }), "Text motion: sound volume", "tmsv" + id)} /></> : null}
      <div className="row"><N label="Starts at frame" cls="tm-at" value={an.at} min={0} max={100000} on={(v) => sa({ at: v }, "start")} /><button className="mini tm-at-now" title="Start at the playhead" onClick={() => sa({ at: S().frame }, "start")}>⌖ playhead</button></div>
    </> : null}
    {tab === "place" ? <PlaceTab id={id} spec={spec} /> : null}
  </div>;
}

// Place & arrow: the callout (target, arrow style, head, draw-on), pinned to the screen or the world, corner placement, plate, perspective
function PlaceTab({ id, spec }: { id: Id; spec: TMSpec }) {
  const sc = useApp((s) => s.doc.scene), g = sc.nodes[id], c = spec.callout, st = spec.style;
  const putC = (p: Partial<Callout> | null, label: string) => S().setScene(setTM(S().doc.scene, id, { callout: p === null ? null : { ...(c ?? { target: null, px: g.t.x, py: g.t.y + 200, side: "auto", follow: false, arrow: defaultArrow() }), ...p } }), "Callout: " + label, "co:" + id + label);
  const putA = (p: Partial<ArrowSpec>, label: string) => c && putC({ arrow: { ...c.arrow, ...p } }, label);
  const ss = (p: Partial<TMStyle>, label: string) => S().setScene(setTM(S().doc.scene, id, { style: p }), "Text motion: " + label, "tm:" + id + label);
  const objs = sc.root.filter((r) => r !== id && !tmOf(sc.nodes[r])).map((r) => sc.nodes[r]).filter(Boolean);
  const depthAll = (d: number) => { const s0 = S().doc.scene, gg = s0.nodes[id]; if (gg.kind !== "group") return; const nodes = { ...s0.nodes, [id]: { ...gg, depth: d } }; for (const k of gg.children) nodes[k] = { ...nodes[k], depth: d }; S().setScene({ ...s0, nodes }, d === 0 ? "Pin to the screen" : "Pin to the world"); };
  const corner = (cx: -1 | 0 | 1, cy: -1 | 1) => { const s0 = S().doc.scene, gg = s0.nodes[id], L = layoutTM(spec), m = 48, w = (L.w + (st.plate?.pad ?? 0) * 2) * gg.t.sx, h = (L.h + (st.plate?.pad ?? 0)) * gg.t.sy, x = cx < 0 ? m + w / 2 : cx > 0 ? s0.frame.w - m - w / 2 : s0.frame.w / 2, y = cy < 0 ? m + h / 2 : s0.frame.h - m - h / 2;
    const nodes = { ...s0.nodes, [id]: { ...gg, depth: 0, t: { ...gg.t, x, y } } }; if (gg.kind === "group") for (const k of gg.children) nodes[k] = { ...nodes[k], depth: 0 }; S().setScene({ ...s0, nodes }, "Place in the corner"); };
  return <>
    <h6>Arrow / pointer</h6>
    {!c ? <label className="prop"><span>Point at</span><select className="co-add" value="" onChange={(e) => { const v = e.target.value; if (!v) return; putC(v === "@point" ? { target: null, px: g.t.x + 200, py: g.t.y + 220 } : { target: v, follow: true }, "add"); }}><option value="">choose…</option><option value="@point">a spot (map pin / arrow)</option>{objs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label> : <>
      <label className="prop"><span>Points at</span><select className="co-target" value={c.target ?? "@point"} onChange={(e) => putC(e.target.value === "@point" ? { target: null, follow: false } : { target: e.target.value }, "target")}><option value="@point">a spot</option>{objs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
      {!c.target ? <div className="row"><N label="Spot X" value={c.px} on={(v) => putC({ px: v }, "spot x")} /><N label="Spot Y" value={c.py} on={(v) => putC({ py: v }, "spot y")} /></div> : <>
        <label className="prop"><span>On its</span><select className="co-side" value={c.side} onChange={(e) => putC({ side: e.target.value as Callout["side"] }, "side")}>{["auto", "center", "top", "bottom", "left", "right"].map((q) => <option key={q} value={q}>{q === "auto" ? "nearest edge" : q}</option>)}</select></label>
        <label className="prop chk"><input type="checkbox" className="co-follow" checked={c.follow} onChange={(e) => putC({ follow: e.target.checked }, "follow")} /><span>Label follows it when it moves</span></label></>}
      <div className="row seg co-style">{(["hand", "curve", "straight", "bracket", "none"] as const).map((q) => <button key={q} data-v={q} className={c.arrow.style === q ? "on" : ""} onClick={() => putA({ style: q }, "style")}>{q === "hand" ? "Hand-drawn" : q === "none" ? "No line" : q[0].toUpperCase() + q.slice(1)}</button>)}</div>
      <div className="row seg co-head">{(["arrow", "triangle", "dot", "pin", "none"] as const).map((q) => <button key={q} data-v={q} className={c.arrow.head === q ? "on" : ""} onClick={() => putA({ head: q }, "head")}>{q === "none" ? "No head" : q[0].toUpperCase() + q.slice(1)}</button>)}</div>
      <C label="Colour" value={c.arrow.color} on={(v) => putA({ color: v }, "colour")} />
      <label className="prop chk"><input type="checkbox" checked={!!c.arrow.outline} onChange={(e) => putA({ outline: e.target.checked ? "#141018" : null }, "outline")} /><span>Dark edge</span></label>
      {c.arrow.outline ? <C label="Edge colour" value={c.arrow.outline} on={(v) => putA({ outline: v }, "edge colour")} /> : null}
      <N label="Line width" value={c.arrow.width} min={1} max={40} on={(v) => putA({ width: v }, "width")} />
      <N label="Bend" cls="co-bend" value={c.arrow.bend} min={-1} max={1} step={0.05} on={(v) => putA({ bend: v }, "bend")} />
      <N label="Gap at the ends" value={c.arrow.gap} min={0} max={200} on={(v) => putA({ gap: v }, "gap")} />
      <N label="Head size" value={c.arrow.headSize} min={4} max={120} on={(v) => putA({ headSize: v }, "head size")} />
      <N label="Draws after (frames)" value={c.arrow.delay} min={0} max={600} on={(v) => putA({ delay: v }, "delay")} />
      <N label="Draw-on length" cls="co-dur" value={c.arrow.dur} min={0} max={600} on={(v) => putA({ dur: v }, "draw length")} />
      <button className="mini co-remove" onClick={() => putC(null, "remove")}>Remove the arrow</button></>}
    <h6>Pinned to</h6>
    <div className="row seg co-pin"><button data-v="world" className={g.depth !== 0 ? "on" : ""} onClick={() => depthAll(1)}>The world (moves with the camera)</button><button data-v="screen" className={g.depth === 0 ? "on" : ""} onClick={() => depthAll(0)}>The screen</button></div>
    <div className="row co-corners">{([[-1, -1, "↖"], [0, -1, "↑"], [1, -1, "↗"], [-1, 1, "↙"], [0, 1, "↓"], [1, 1, "↘"]] as const).map(([x, y, l]) => <button key={l} className="mini" data-corner={`${x},${y}`} title="Put it there, fixed to the screen" onClick={() => corner(x, y)}>{l}</button>)}</div>
    <h6>Plate behind the text</h6>
    <div className="row seg tm-plate">{(["none", "pill", "box", "sharp", "underline"] as const).map((q) => <button key={q} data-v={q} className={(st.plate?.shape ?? "none") === q ? "on" : ""} onClick={() => ss({ plate: q === "none" ? null : { color: "#14101c", pad: 18, border: null, borderW: 2, opacity: 0.85, ...(st.plate ?? {}), shape: q } }, "plate")}>{q}</button>)}</div>
    {st.plate ? <><C label="Plate colour" value={st.plate.color} on={(v) => ss({ plate: { ...st.plate!, color: v } }, "plate colour")} /><N label="Padding" value={st.plate.pad} min={0} max={200} on={(v) => ss({ plate: { ...st.plate!, pad: v } }, "plate padding")} /><N label="Plate opacity" value={st.plate.opacity} min={0} max={1} step={0.05} on={(v) => ss({ plate: { ...st.plate!, opacity: v } }, "plate opacity")} />
      <label className="prop chk"><input type="checkbox" checked={!!st.plate.border} onChange={(e) => ss({ plate: { ...st.plate!, border: e.target.checked ? "#c8a060" : null } }, "plate border")} /><span>Border</span></label>
      {st.plate.border ? <><C label="Border colour" value={st.plate.border} on={(v) => ss({ plate: { ...st.plate!, border: v } }, "border colour")} /><N label="Border width" value={st.plate.borderW} min={0} max={30} on={(v) => ss({ plate: { ...st.plate!, borderW: v } }, "border width")} /></> : null}</> : null}
    <h6>On a surface (perspective)</h6>
    <N label="Far end size %" cls="tm-taper" value={Math.round((st.persp?.taper ?? 1) * 100)} min={10} max={300} on={(v) => ss({ persp: { taper: v / 100, tilt: st.persp?.tilt ?? 0 } }, "perspective")} />
    <N label="Baseline tilt°" value={st.persp?.tilt ?? 0} min={-45} max={45} on={(v) => ss({ persp: { taper: st.persp?.taper ?? 1, tilt: v } }, "tilt")} />
    <p className="dim">To stick a sign to a moving object: Point at the object, No line + No head, and Label follows it.</p>
  </>;
}
