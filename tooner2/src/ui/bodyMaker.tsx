// 🧍 Body Creator window (Character › Create). The style comes first; only that style's sliders are on screen. The picture in the middle is the
// real rigged body: pose and turn it to test it before it goes onto the canvas. No head here: the head has its own creator and joins at the neck.
import { useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { emptyScene } from "../core/doc";
import { applyRigs, rigOf, setRig, type Rig } from "../core/rig";
import { skinMode } from "../core/skin";
import { shapesOf } from "../core/myChars";
import { addBody, applyBody, bodyOf, makeBody } from "../core/bodyMaker/scene";
import { drawBody, HANDS } from "../core/bodyMaker/draw";
import { newSpec, randomSpec, slider0, slidersOf, STYLES, styleOf, type BodyCols, type BodySpec, type Bottom, type Shoe, type Slider, type StyleId, type Top } from "../core/bodyMaker/styles";
import type { Id, Scene } from "../core/types";
import { GuideButton } from "./guideView";
import { useApp } from "./store";
import { viewOnChars } from "./actions";

const S = () => useApp.getState();
const useBM = create<{ open: boolean; id: Id | null; spot: () => [number, number]; then?: (id: Id) => void }>(() => ({ open: false, id: null, spot: () => [0, 0] }));
/** opens the Body Creator; id = a body to change (else a new one at `spot`); then = what "Put it here and add a head" does with it */
export const openBodyMaker = (spot: () => [number, number], id: Id | null = null, then?: (id: Id) => void) => useBM.setState({ open: true, id, spot, then });
const close = () => useBM.setState({ open: false, id: null });
export function BodyMakerWindow() { const open = useBM((q) => q.open); return open ? <Win /> : null; }

type Pose = { n: string; r: Partial<Rig> };
export const TEST_POSES: Pose[] = [
  { n: "Stand", r: {} }, { n: "Walk", r: { fw: { uaR: -28, faR: 12, uaL: 30, faL: 40, thR: 28, shR: -6, thL: -20, shL: -34 } } }, { n: "Run", r: { fw: { chest: 10, uaR: -48, faR: 80, uaL: 42, faL: 88, thR: 62, shR: -62, thL: -24, shL: -72 } } },
  { n: "Sit", r: { fw: { uaR: 24, faR: 34, uaL: 24, faL: 34, thR: 84, shR: -84, thL: 84, shL: -84 } } }, { n: "Wave", r: { pose: { uaR: 88, faR: 62, uaL: 14, faL: -38 }, sprite: {} } }, { n: "Arms up", r: { pose: { uaR: 150, uaL: -150 } } },
];
/** the body as it really is on the canvas, as an SVG (bends as outlines) */
function picture(spec: BodySpec, view: number, pose: Partial<Rig>): { paths: ReturnType<typeof shapesOf>["paths"]; J: { id: string; x: number; y: number; role: string }[] } {
  const was = skinMode.mesh; skinMode.mesh = false;
  try { const a = addBody(emptyScene(), spec, 0, 0), s: Scene = applyRigs(setRig(a.scene, a.id, (r) => ({ ...r, ...pose, view }))); return { paths: shapesOf(s, a.id).paths, J: [] }; } finally { skinMode.mesh = was; }
}
const Pic = ({ paths, box, cls }: { paths: ReturnType<typeof shapesOf>["paths"]; box: string; cls?: string }) => <svg className={cls} viewBox={box} xmlns="http://www.w3.org/2000/svg">{paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} strokeLinejoin="round" strokeLinecap="round" opacity={p.op < 1 ? p.op : undefined} />)}</svg>;
const THUMB = new Map<StyleId, ReturnType<typeof shapesOf>["paths"]>();
const thumb = (id: StyleId) => { let t = THUMB.get(id); if (!t) THUMB.set(id, (t = picture(newSpec(id), 0, {}).paths)); return t; };

/** the joints you can drag: each moves one slider */
const GRIPS: { j: string; k: string[]; axis: 0 | 1; tip: string }[] = [
  { j: "shoulder_R", k: ["sh"], axis: 0, tip: "Drag sideways: shoulders" }, { j: "wrist_R", k: ["arm"], axis: 1, tip: "Drag up / down: arm length" }, { j: "hip_R", k: ["hip"], axis: 0, tip: "Drag sideways: hips" },
  { j: "ankle_R", k: ["leg"], axis: 1, tip: "Drag up / down: leg length" }, { j: "neck", k: ["torso"], axis: 1, tip: "Drag up / down: torso length" }, { j: "head", k: ["neck"], axis: 1, tip: "Drag up / down: neck length" },
];
const LINKS: [string, string, string][] = [["hips", "chest", "C"], ["chest", "neck", "C"], ["neck", "head", "C"], ["neck", "shoulder_R", "R"], ["shoulder_R", "elbow_R", "R"], ["elbow_R", "wrist_R", "R"], ["wrist_R", "hand_R", "R"], ["neck", "shoulder_L", "L"], ["shoulder_L", "elbow_L", "L"], ["elbow_L", "wrist_L", "L"], ["wrist_L", "hand_L", "L"], ["hips", "hip_R", "R"], ["hip_R", "knee_R", "R"], ["knee_R", "ankle_R", "R"], ["hips", "hip_L", "L"], ["hip_L", "knee_L", "L"], ["knee_L", "ankle_L", "L"]];
const LC: Record<string, string> = { C: "#ffd23f", R: "#ff7a45", L: "#3d9bff" };

function Win() {
  const id = useBM((q) => q.id), had = id ? bodyOf(S().doc.scene, id) : null;
  const [spec, setSpec0] = useState<BodySpec>(() => structuredClone(had ?? newSpec("comic"))), [view, setView] = useState(0), [pose, setPose] = useState(0), [showB, setShowB] = useState(true), [grp, setGrp] = useState<string>("Body"), [sheet, setSheet] = useState<"hand" | "foot">("hand"), [sure, setSure] = useState(false), hist = useRef<{ a: BodySpec[]; b: BodySpec[] }>({ a: [], b: [] }), [msg, setMsg] = useState(had ? `You are changing the body of "${S().doc.scene.nodes[id!]?.name}"` : "Choose a style, then shape the body"), box = useRef<SVGSVGElement>(null), touched = useRef(false);
  // one undo step per slider drag
  const last = useRef(""), setSpec = (f: (q: BodySpec) => BodySpec, key = "") => { if (!key || key !== last.current) { hist.current.a.push(spec); hist.current.b = []; if (hist.current.a.length > 80) hist.current.a.shift(); } last.current = key; touched.current = true; setSpec0(f); };
  const undo = () => { const q = hist.current.a.pop(); if (q) { hist.current.b.push(spec); last.current = ""; setSpec0(q); } }, redo = () => { const q = hist.current.b.pop(); if (q) { hist.current.a.push(spec); last.current = ""; setSpec0(q); } };
  const st = styleOf(spec.style), sliders = slidersOf(spec.style), groups = [...new Set(sliders.map((q) => q.grp))], g = groups.includes(grp as never) ? grp : groups[0];
  const pic = useMemo(() => picture(spec, view, TEST_POSES[pose].r), [spec, view, pose]), B = useMemo(() => drawBody(spec), [spec]), rest = view === 0 && pose === 0;
  // colours and clothes are your own choice: another style keeps them only if you changed them
  const pickStyle = (k: StyleId) => { if (k === spec.style) return; const n = newSpec(k), a = newSpec(spec.style), keep = STYLES.find((q) => q.id === k)!.clothes && st.clothes; setSpec((q) => ({ ...n, name: q.name, join: q.join, hand: q.hand, ...(keep ? { col: Object.fromEntries(Object.entries(n.col).map(([c, v]) => [c, q.col[c as keyof BodyCols] !== a.col[c as keyof BodyCols] ? q.col[c as keyof BodyCols] : v])) as unknown as BodyCols, ...(q.top !== a.top ? { top: q.top } : {}), ...(q.bottom !== a.bottom ? { bottom: q.bottom } : {}), ...(q.shoe !== a.shoe ? { shoe: q.shoe } : {}) } : {}) })); setMsg(`${styleOf(k).name}: ${styleOf(k).note}`); };
  const val = (q: Slider) => spec.sl[q.k] ?? slider0(q), put = (q: Slider, v: number) => setSpec((z) => ({ ...z, sl: { ...z.sl, [q.k]: Math.round(Math.max(0, Math.min(100, v))) } }), "sl:" + q.k), colr = (k: keyof BodyCols, v: string) => setSpec((z) => ({ ...z, col: { ...z.col, [k]: v } }), "col:" + k);
  const finish = (then?: (id: Id) => void, fresh = false) => { try { const sc = S().doc.scene, same = !fresh && id && rigOf(sc.nodes[id]);
    if (same) { S().setScene(applyBody(sc, id!, spec), "Change the body"); S().select([id!]); S().say("The body is changed: its place, pose, keys and head stayed"); close(); then?.(id!); }
    else { const [x, y] = useBM.getState().spot(), r = addBody(sc, { ...spec, name: spec.name || st.name + " body" }, x, y); S().setScene(r.scene, "Add a body"); S().select([r.id]); viewOnChars(); S().say("The body is on the canvas: pose it in step 5 Rig, move it with a 3D motion in step 6, add a head in step 2 Face"); close(); then?.(r.id); } } catch (e) { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); } };
  const quit = () => { if (touched.current && !sure) { setSure(true); setMsg("These changes are not on the canvas yet: press ✕ again to close without them"); return; } close(); };
  // drag a joint: the slider that moves it is turned until the joint is under the pointer
  const grip = (e: React.PointerEvent, G: (typeof GRIPS)[0], q: Slider) => { e.preventDefault(); e.stopPropagation(); const svg = box.current!, el = e.currentTarget as Element; el.setPointerCapture(e.pointerId); const at = (ev: { clientX: number; clientY: number }) => { const m = svg.getScreenCTM()!.inverse(); return G.axis ? ev.clientY * m.d + m.f : ev.clientX * m.a + m.e; }, base = spec, J0 = drawBody(base).J, hipY = J0.hips[0][1], off = at(e) - J0[G.j][0][G.axis];
    // (leg length moves the whole body up: the pointer is read from the ground up, so the hips follow it)
    const leg = q.k === "leg", want0 = J0[G.j][0][G.axis], move = (ev: PointerEvent) => { const w = at(ev) - off, goal = leg ? hipY - (w - want0) * 1 : w; let best = val(q), bd = Infinity; for (let v = 0; v <= 100; v += 2) { const J = drawBody({ ...base, sl: { ...base.sl, [q.k]: v } }).J, d = Math.abs((leg ? J.hips[0][1] : J[G.j][0][G.axis]) - goal); if (d < bd) { bd = d; best = v; } } put(q, best); }, up = () => { el.removeEventListener("pointermove", move as never); el.removeEventListener("pointerup", up); last.current = ""; };
    el.addEventListener("pointermove", move as never); el.addEventListener("pointerup", up); };
  const sheetPics = useMemo(() => { const M = makeBody(spec, "x"), part = M.nodes.find((n) => n.id === (sheet === "hand" ? "x_hand_R" : "x_foot_L")), list = ((part?.extra as { spr?: { list: { own: { name: string; items: { d: string; fill: { color: string } | null; stroke: { color: string; width: number } | null }[]; box: { x0: number; y0: number; x1: number; y1: number } } }[] } } | undefined)?.spr?.list ?? []); return list.map((q) => q.own); }, [spec, sheet]);
  const opt = <T extends string>(k: "top" | "bottom" | "shoe", list: [T, string][]) => <div className="bm-seg">{list.map(([v, n]) => <button key={v} data-bm={`${k}-${v}`} className={spec[k] === (v as never) ? "on" : ""} onClick={() => setSpec((q) => ({ ...q, [k]: v }))}>{n}</button>)}</div>;
  const w = Math.max(120, B.m.sh + B.m.arm * 0.6 + 50), top = Math.min(-230, B.chin - 34), vb = `${-w} ${top} ${2 * w} ${-top + 22}`;
  return <div className="cmp-win bm-win" data-bodymaker="1" onKeyDown={(e) => { const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase(); if (z === "z" || z === "y") { e.preventDefault(); e.stopPropagation(); if (z === "y" || e.shiftKey) redo(); else undo(); } }}>
    <header><GuideButton id="ch-bodymaker" /><b>🧍 Body Creator</b><button className="mini" data-bm="undo" title="Undo (Ctrl+Z)" onClick={undo}>↶</button><button className="mini" data-bm="redo" title="Redo (Ctrl+Y)" onClick={redo}>↷</button><span className="cmp-msg" data-bm-msg>{msg}</span>
      {had ? <><button className="pri" data-bm="apply" onClick={() => finish()} title="Changes the same character: place, pose, keys, motions and head stay">✔ Change this body</button><button data-bm="new" onClick={() => finish(undefined, true)} title="A second character; the first stays as it is">➕ Add as new</button></>
        : <><button className="pri" data-bm="apply" onClick={() => finish()} title="Onto the canvas with its bones, hand and foot sheets">✔ Put on the canvas</button><button data-bm="head" onClick={() => finish(useBM.getState().then)} title="Puts the body on the canvas and opens the Face Creator: the head joins at the neck bone">✔ + 🙂 Add a head…</button></>}
      <button data-bm="close" onClick={quit} title="Close">✕</button></header>
    <aside className="bm-left">
      <h4>Style <span className="dim">its own shapes and sliders</span></h4>
      <div className="bm-styles">{STYLES.map((q) => <button key={q.id} data-bmstyle={q.id} className={spec.style === q.id ? "on" : ""} title={q.note} onClick={() => pickStyle(q.id)}><Pic paths={thumb(q.id)} box="-75 -262 150 268" /><span>{q.name}</span></button>)}</div>
      <div className="bm-tabs">{groups.map((q) => <button key={q} data-bmgrp={q} className={g === q ? "on" : ""} onClick={() => setGrp(q)}>{q}</button>)}</div>
      <div className="bm-sliders">{sliders.filter((q) => q.grp === g).map((q) => <label key={q.k} className="bm-sl" title={q.tip + " (double-click = back)"} onDoubleClick={() => setSpec((z) => { const sl = { ...z.sl }; delete sl[q.k]; return { ...z, sl }; })}><span>{q.l}</span><input type="range" data-bmsl={q.k} min={0} max={100} value={val(q)} onChange={(e) => put(q, +e.target.value)} onPointerUp={() => { last.current = ""; }} /><code>{val(q)}</code></label>)}</div>
      <div className="bm-row"><button data-bm="random" title="Another body that still belongs to this style" onClick={() => setSpec((q) => ({ ...randomSpec(q.style), name: q.name, join: q.join, hand: q.hand }))}>🎲 Random</button><button data-bm="reset" title="The style as designed" onClick={() => setSpec((q) => ({ ...newSpec(q.style), name: q.name }))}>↺ Reset style</button></div>
    </aside>
    <main className="bm-main">
      <div className="bm-stage">
        <svg ref={box} viewBox={vb} xmlns="http://www.w3.org/2000/svg" data-bmstage="1"><line x1={-w} x2={w} y1={0} y2={0} stroke="#b9b1a0" strokeWidth={0.8} />{pic.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} strokeLinejoin="round" strokeLinecap="round" />)}
          {showB && rest ? <g className="bm-bones">{LINKS.map(([a, b, c]) => { const p = B.J[a][0], q = B.J[b][0], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, k = Math.min(l * 0.22, 6), h = Math.min(3, l * 0.16); return <path key={a + b} d={`M${p[0]} ${p[1]}L${p[0] + ux * k - uy * h} ${p[1] + uy * k + ux * h}L${q[0]} ${q[1]}L${p[0] + ux * k + uy * h} ${p[1] + uy * k - ux * h}Z`} fill={LC[c]} fillOpacity={0.75} stroke="#fff" strokeWidth={0.5} />; })}
            {Object.entries(B.J).filter(([n]) => !/^(top|toe_|hand_)/.test(n)).map(([n, p]) => { const G = GRIPS.find((q) => q.j === n), q = G && sliders.find((z) => G.k.includes(z.k)); return <circle key={n} data-bmjoint={n} cx={p[0][0]} cy={p[0][1]} r={q ? 3.8 : 2.2} className={q ? "grip" : ""} fill={q ? "#fff" : "#20222b"} stroke={/_R$/.test(n) ? LC.R : /_L$/.test(n) ? LC.L : LC.C} strokeWidth={1.4} onPointerDown={G && q ? (e) => grip(e, G, q) : undefined}>{G && q ? <title>{G.tip}</title> : null}</circle>; })}</g> : null}
        </svg>
        <span className="bm-tag">{rest ? "Front drawing · the head joins at the neck" : "Test: the same front drawing, moved by the bones"}</span>
      </div>
      <div className="bm-test"><span>Test pose</span><div className="bm-seg">{TEST_POSES.map((q, i) => <button key={q.n} data-bmpose={i} className={pose === i ? "on" : ""} onClick={() => setPose(i)}>{q.n}</button>)}</div>
        <span>Turn</span><div className="bm-seg">{[[0, "Front"], [45, "45°"], [90, "Side"], [135, "135°"], [180, "Back"]].map(([v, n]) => <button key={v} data-bmview={v} className={view === v ? "on" : ""} onClick={() => setView(v as number)}>{n}</button>)}</div><input type="range" data-bm="turn" min={0} max={359} value={view} onChange={(e) => setView(+e.target.value)} title="Any angle: nothing is morphed, the bones and the direction of feet and hands do it" />
        <label className="bm-ck"><input type="checkbox" data-bm="bones" checked={showB} onChange={(e) => setShowB(e.target.checked)} /> 🦴 Bones</label></div>
    </main>
    <aside className="bm-right">
      {st.clothes ? <><h4>Clothes</h4><div className="bm-l">Top</div>{opt<Top>("top", [["tee", "T-shirt"], ["long", "Long sleeve"], ["shirt", "Shirt"], ["tank", "Tank top"]])}<div className="bm-l">Bottom</div>{opt<Bottom>("bottom", [["trousers", "Trousers"], ["shorts", "Shorts"], ["skirt", "Skirt"]])}<div className="bm-l">Shoes</div>{opt<Shoe>("shoe", [["sneaker", "Sneakers"], ["boot", "Boots"], ["flat", "Plain"]])}<label className="bm-ck"><input type="checkbox" data-bm="tuck" checked={!!spec.tuck} onChange={(e) => setSpec((q) => ({ ...q, tuck: e.target.checked }))} /> Tucked in, with a belt</label></> : null}
      <h4>Colours</h4><div className="bm-cols">{(st.clothes ? (["skin", "top", "bottom", "shoe", "trim", "ink"] as const) : (["ink", "trim"] as const)).map((k) => <label key={k} title={k === "ink" ? "The outline" : k === "trim" ? (st.clothes ? "Belt buckle" : "Joint dots") : undefined}><input type="color" data-bmcol={k} value={spec.col[k]} onChange={(e) => (st.clothes || k === "trim" ? colr(k, e.target.value) : setSpec((q) => ({ ...q, col: { skin: e.target.value, top: e.target.value, bottom: e.target.value, shoe: e.target.value, ink: e.target.value, trim: q.col.trim } }), "col:all"))} /><span>{{ skin: "Skin", top: "Top", bottom: "Bottom", shoe: "Shoes", trim: st.clothes ? "Buckle" : "Dots", ink: st.clothes ? "Line" : "Body" }[k]}</span></label>)}</div>
      <h4>Sheets <span className="dim">all of them are in the Sprite Editor</span></h4><div className="bm-seg"><button data-bmsheet="hand" className={sheet === "hand" ? "on" : ""} onClick={() => setSheet("hand")}>✋ {HANDS.length} hands</button><button data-bmsheet="foot" className={sheet === "foot" ? "on" : ""} onClick={() => setSheet("foot")}>👟 6 feet</button></div>
      <div className="bm-sheet">{sheetPics.map((q, i) => { const b = q.box, z = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.12, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return <button key={q.name} data-bmcell={i} className={sheet === "hand" && spec.hand === i ? "on" : ""} disabled={sheet === "foot"} title={sheet === "hand" ? "The hand while nothing else is keyed" : "Feet choose their drawing by the angle; key another one in the Sprite Editor"} onClick={() => setSpec((s0) => ({ ...s0, hand: i }))}><svg viewBox={`${cx - z / 2} ${cy - z / 2} ${z} ${z}`}>{q.items.map((it, k) => <path key={k} d={it.d} fill={it.fill?.color ?? "none"} stroke={it.stroke?.color ?? "none"} strokeWidth={it.stroke?.width} strokeLinejoin="round" strokeLinecap="round" />)}</svg><span>{q.name}</span></button>; })}</div>
      {st.clothes ? <><h4>Joining the parts</h4><div className="bm-seg"><button data-bm="join-off" className={!spec.join ? "on" : ""} onClick={() => setSpec((q) => ({ ...q, join: false }))}>Off</button><button data-bm="join-on" className={spec.join ? "on" : ""} title="Where the sleeves meet the body, the line between them goes away. Nothing melts, the shapes stay as they are." onClick={() => setSpec((q) => ({ ...q, join: true }))}>Shared outline</button></div><p className="dim">Arms, legs and the waist are always one skin over their bones. Off is the default; you can switch it later on the canvas too.</p></> : null}
    </aside>
  </div>;
}
