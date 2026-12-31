// 🧩 Part (owner 2026-12-29: "every part of the character can be changed at any moment: its position, scale, rotation, flip it, change its
// order ... just by replacing that part, edit it"): one window for what Cartoon Animator does in its 2D Motion Key Editor (move / turn /
// scale a bone, what hangs on it follows), Sprite Editor (click a drawing = a switch key, Release) and Layer Editor (Send to Front ...,
// Release). Click a part on the canvas; a small bar beside it has the same buttons. In Animate, and in Character mode for a character that
// moves, every change is a key at the playhead: the frames before it stay as they are.
import { useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { setRig, rigOf, type Rig } from "../core/rig";
import { captureDrawing, copyDrawing, followPicked, partVals, truePart, restPart, setPartVal, useDrawing as showDrawing } from "../core/partOps";
import { fitDrawing, partLibrary, pictureDrawing, roleIn, type LibGroup } from "../core/partLib";
import { heldBy, keyLay, layerMove, placeValue, type LayOp } from "../core/layerKeys";
import { isSpriteSlot, setSprites, spriteOf, spriteSetOf, spritesFromSvg, type Sprite, type SpriteItem } from "../core/sprites";
import { refName, setBoneHand } from "../core/spriteEls";
import { applyPose, easeKeys, removeKeys } from "../core/anim";
import { useApp } from "./store";
import { GuideButton } from "./guideView";
import { register } from "./shortcuts";
import { wm } from "./editorWindows";
import { workChar } from "./charMode";
import { worldToClient } from "./Viewport";
import { useOrbit } from "./orbit3d";
import { useBones } from "./boneTool";
import { fixReach, mclipsOf, mend } from "../core/motionClips";
import { openGrid, quickSpring } from "./springPart";
import { backToClip } from "./motionClipUI";
import { partBox, pickedPart, setWhole, usePartUI } from "./partHandles";

const S = () => useApp.getState();
const usePP = create<{ group: string; tab: "replace" | "edit" | "order" }>(() => ({ group: "", tab: "replace" }));
const put = (s: Scene, label: string, key?: string) => S().setScene(s, label, key ?? null);
const withRig = (s: Scene, char: Id, r: Rig | null) => (r ? setRig(s, char, () => r) : s);
/** a change is a key at the playhead: always in Animate; in Character mode as "Edits go to" says (on by itself for a character that moves) */
const keyed = () => useBones.getState().autoKey;
/** the frame an order change goes to: the playhead; with Setup (base) the key that rules here, else the start */
const layAt = (char: Id) => { const f = S().frame; if (keyed()) return f; const L = (S().doc.scene.anim?.tracks[char]?.["rig.lay"] ?? []).filter((k) => k.f <= f); return L.length ? L[L.length - 1].f : 0; };
const at = () => (keyed() ? ` at ${S().frame}` : ""), nameOf = (s: Scene, id: Id) => s.nodes[id]?.name ?? "part";
/** the bone's own name reads better than arm_R */
export const partLabel = (s: Scene, char: Id, part: Id): string => { const m = /^(arm|hand|leg|foot|shoe)_([RL])$/.exec(nameOf(s, part)); if (m) return `${m[2] === "R" ? "Right" : "Left"} ${m[1] === "shoe" ? "foot" : m[1]}`; const N: Record<string, string> = { torso: "Body", hips: "Hips", neck: "Neck", outer: "Jacket", outer_low: "Coat, lower part", head: "Head" }; void char; return N[nameOf(s, part)] ?? nameOf(s, part); };

// ---- what the buttons do (the bar and the window) ----
export const partActs = {
  flip(char: Id, part: Id) { const s = S().doc.scene, on = (rigOf(s.nodes[char])?.flip?.[part] ?? 0) >= 0.5; put(setRig(s, char, (r) => ({ ...r, flip: { ...(r.flip ?? {}), [part]: on ? 0 : 1 } })), `Flip ${partLabel(s, char, part)}${at()}`); },
  order(char: Id, part: Id, op: LayOp) { const s = S().doc.scene, o = layerMove(s, char, part, op, layAt(char), usePartUI.getState().whole); if (o.err) { S().say(o.err); return; } put(o.scene, `Order: ${partLabel(s, char, truePart(s, char, part))} ${op}${at()}`); },
  behind(char: Id, part: Id, other: Id, front: boolean) { const s = S().doc.scene, kids = (s.nodes[char] as { children: Id[] }).children.filter((k) => k !== part), i = kids.indexOf(other); put(keyLay(s, char, layAt(char), placeValue(s, char, part, front ? i + 1 : i, false)), `Order: ${partLabel(s, char, part)} ${front ? "in front of" : "behind"} ${partLabel(s, char, other)}${at()}`); },
  use(char: Id, part: Id, sp: Sprite | null) { settle(); let s = S().doc.scene; if (rigOf(s.nodes[char])?.bh?.[part]) s = setBoneHand(s, char, part, false); if (!sp) { put(setRig(s, char, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [part]: 0 } })), `Release: own drawing${at()}`); return; } put(setRig(showDrawing(s, char, part, sp), char, (r) => ({ ...r })), `Replace ${partLabel(s, char, part)}: ${sp.name}${at()}`); },
  pick(char: Id, part: Id, i: number) { settle(); const s = S().doc.scene; put(setRig(s, char, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [part]: i } })), `Drawing ${i}${at()}`); },
  /** the drawing's points: from this frame on (a copy) or the drawing itself */
  edit(char: Id, part: Id, copy: boolean) {
    settle(); let s = S().doc.scene; if (copy) { const c = copyDrawing(s, char, part); if (!c) { S().say("This part shows nothing to edit here"); return; } put(setRig(c, char, (r) => ({ ...r })), `Edit ${partLabel(s, char, part)} from frame ${S().frame}`); s = S().doc.scene; }
    const g = s.nodes[part]; const kids = g?.kind === "group" ? g.children.map((c) => s.nodes[c]).filter((n) => n?.kind === "shape" && n.visible) : [], sl = kids.filter((n) => isSpriteSlot(n)), size = (q: (typeof kids)[number]) => { const x = partBox(s, q.id); return x ? (x[2] - x[0]) * (x[3] - x[1]) : 0; }, n = (sl.length ? sl : kids).filter((q) => q.kind === "shape" && q.fill).reverse().sort((x, y) => (Math.abs(size(y) - size(x)) > 0.12 * size(y) ? size(y) - size(x) : 0))[0] ?? kids[0]; if (!n) return; S().select([n.id]); S().setTool("direct"); S().say(copy ? `A copy of the drawing from frame ${S().frame} on: drag its points. Ctrl + click = another shape of it, Esc = done` : "The drawing itself (every frame that shows it): drag its points. Ctrl + click = another shape, Esc = done");
  },
  rest(char: Id, part: Id) {
    const s0 = S().doc.scene, f = S().frame, anim = keyed(), bone = rigOf(s0.nodes[char])?.parts.find((p) => p.node === part)?.bone, turns = ["rig.r.", "rig.f."].map((q) => q + bone), tr = s0.anim?.tracks[char] ?? {}, moving = anim && turns.some((q) => tr[q]?.some((k) => k.f !== f));      // the bone turns in a motion: it goes back into that motion, not to 0
    const s = moving ? applyPose(removeKeys(s0, turns.map((q) => ({ id: char, p: q, f }))), f) : s0; let o = withRig(s, char, restPart(s, char, part, moving)); const l = layerMove(o, char, part, "release", layAt(char), usePartUI.getState().whole); if (!l.err && heldBy(rigOf(s.nodes[char])!, part)) o = l.scene; put(o, `Release ${partLabel(s, char, part)}${at()}`); },
  async file(char: Id, part: Id, f: File) { try {
    if (!/svg/i.test(f.type) && !/\.svg$/i.test(f.name)) { const { textureFromFile, withTexture } = await import("./textures"), t0 = await textureFromFile(f), t = t0.kind === "image" ? (await (await import("./layerMask")).trimTexture(t0)).tex : t0; let s = withTexture(S().doc.scene, t); if (rigOf(s.nodes[char])?.bh?.[part]) s = setBoneHand(s, char, part, false); const sp = pictureDrawing(s, char, part, t); if (!sp) throw new Error("this part has no drawing to replace"); put(setRig(showDrawing(s, char, part, sp), char, (r) => ({ ...r })), `Replace ${partLabel(s, char, part)}: ${f.name}${at()}`); return; }
    const L = spritesFromSvg(await f.text(), f.name.replace(/\.[^.]+$/, "")); if (!L.length) throw new Error("no shapes in it"); let s = S().doc.scene; const fit = L.map((q) => fitDrawing(s, char, part, q)); if (rigOf(s.nodes[char])?.bh?.[part]) s = setBoneHand(s, char, part, false); s = showDrawing(s, char, part, fit[0]); for (const q of fit.slice(1)) s = setSprites(s, part, (x) => ({ ...x, list: [...x.list, { own: q }] })); put(setRig(s, char, (r) => ({ ...r })), `Replace ${partLabel(s, char, part)}: ${f.name}${at()}`); if (L.length > 1) S().say(`${L.length} drawings added to this part`); } catch (e) { S().say("Could not use the file: " + (e as Error).message); } },
};
// hover = seen on the canvas, nothing changed
let hover: Scene | null = null;
const show = (char: Id, part: Id, sp: Sprite) => { const s = hover ?? S().doc.scene; hover = s; let o = s; if (rigOf(o.nodes[char])?.bh?.[part]) o = setBoneHand(o, char, part, false); S().preview(setRig(showDrawing(o, char, part, sp), char, (r) => ({ ...r }))); };
const settle = () => { if (hover) { const h = hover; hover = null; useApp.setState((q) => ({ doc: { ...q.doc, scene: h }, selection: followPicked(q.doc.scene, h, q.selection) })); } };

const col = (f: SpriteItem["fill"]) => (!f ? "none" : f.type === "solid" ? f.color : f.type === "pattern" ? f.bg ?? f.color : f.type === "linear" || f.type === "radial" ? f.stops[0]?.color ?? "#bbb" : f.type === "freeform" ? f.points[0]?.color ?? "#bbb" : "#bbb");
export function SpritePic({ sp }: { sp: Sprite | null }) {
  if (!sp) return <svg viewBox="0 0 10 10" />; const b = sp.box, p = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.05, id = "sp" + Math.round(b.x0 * 31 + b.y1 * 17 + sp.items.length) + sp.name.replace(/\W/g, "");
  const tx = sp.items.some((q) => q.fill?.type === "texture") ? S().doc.scene.textures ?? {} : {};
  return <svg viewBox={`${b.x0 - p} ${b.y0 - p} ${b.x1 - b.x0 + 2 * p} ${b.y1 - b.y0 + 2 * p}`}>{sp.items.map((it, i) => { const f = it.fill, T = f?.type === "texture" ? tx[f.tex] : undefined; if (T?.kind === "image" && f?.type === "texture") return <image key={i} href={T.data} x={f.ox} y={f.oy} width={f.scale} height={(f.scale * T.h) / T.w} transform={`rotate(${f.angle} ${f.ox} ${f.oy})`} />; const m = it.mask !== undefined ? sp.items[it.mask] : null; return <g key={i}>{m ? <clipPath id={id + i}><path d={m.d} /></clipPath> : null}<path d={it.d} fill={col(it.fill)} stroke={it.stroke?.color ?? "none"} strokeWidth={it.stroke?.width ?? 0} strokeLinejoin="round" strokeLinecap="round" clipPath={m ? `url(#${id + i})` : undefined} /></g>; })}</svg>;
}
function Tile({ sp, n, on, char, part, onUse, onDel }: { sp: Sprite | null; n: string; on: boolean; char: Id; part: Id; onUse: () => void; onDel?: () => void }) {
  return <button className={"pp-tile" + (on ? " on" : "")} data-pptile={n} title={n + ": click = " + (keyed() ? "shown from this frame on (a key)" : "shown")} onClick={onUse} onPointerEnter={() => sp && show(char, part, sp)} onPointerLeave={settle}><SpritePic sp={sp} /><span>{n}</span>{onDel ? <i title="Take it out of the list" onClick={(e) => { e.stopPropagation(); onDel(); }}>✕</i> : null}</button>;
}

const SL: [k: "x" | "y" | "r" | "k" | "w" | "h", n: string, lo: number, hi: number, st: number, d: number, pc?: boolean][] = [["x", "Move X", -200, 200, 1, 0], ["y", "Move Y", -200, 200, 1, 0], ["r", "Turn", -180, 180, 1, 0], ["k", "Size", 0.2, 3, 0.01, 1, true], ["w", "Width", 0.2, 3, 0.01, 1, true], ["h", "Length", 0.2, 3, 0.01, 1, true]];
/** every frame this part has a key at, and which tracks */
function keysOf(s: Scene, char: Id, part: Id): Map<number, string[]> {
  const r = rigOf(s.nodes[char]), b = r?.parts.find((p) => p.node === part)?.bone, tr = s.anim?.tracks[char] ?? {}, out = new Map<number, string[]>(); const mine = (k: string) => k.startsWith(`rig.t.${part}.`) || k === "rig.x." + part || k === "rig.p." + part || (!!b && ["rig.mx.", "rig.my.", "rig.r.", "rig.f.", "rig.ls.", "rig.bs.", "mfix.rig.r.", "mfix.rig.f."].some((q) => k === q + b));
  for (const [k, L] of Object.entries(tr)) if (mine(k)) for (const q of L) out.set(q.f, [...(out.get(q.f) ?? []), k]); for (const q of tr["rig.lay"] ?? []) if (String(q.v).split(/[;|+]/).includes(part)) out.set(q.f, [...(out.get(q.f) ?? []), "rig.lay"]); return new Map([...out.entries()].sort((a, c) => a[0] - c[0]));
}
/** every part, the front one on top: click = pick it, drag it onto another = in front of that one */
function OrderList({ char, on }: { char: Id; on: Id }) {
  const sc = useApp((s) => s.doc.scene), r = rigOf(sc.nodes[char])!, [drag, setDrag] = useState<Id | null>(null), kids = [...(sc.nodes[char] as { children: Id[] }).children].reverse().filter((k) => r.parts.some((p) => p.node === k));
  return <div className="lay-list" data-ppo="list" onPointerLeave={() => setDrag(null)}>{kids.map((k) => { const h = heldBy(r, k); return <div key={k} className={"lay-row" + (k === on ? " on" : "") + (drag && drag !== k ? " drop" : "")} data-layrow={sc.nodes[k]?.name} title="Click = pick it · drag it onto another part = in front of that one"
    onPointerDown={(e) => { if (e.button === 0) { S().select([truePart(sc, char, k)]); setDrag(k); } }} onPointerUp={() => { const d = drag; setDrag(null); if (d && d !== k) partActs.behind(char, d, k, true); }}><span className="lay-grip">⠿</span>{partLabel(sc, char, k)}<span className={"lay-st" + (h ? " k" : "")}>{h ? "held" : "auto"}</span></div>; })}
    <button className="mini" data-ppo="releaseall" onClick={() => put(keyLay(S().doc.scene, char, layAt(char), ""), "Order: release all" + at())}>↺ Release all parts</button></div>;
}
export function PartPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), frame = useApp((s) => s.frame), anim = useBones((q) => q.autoKey), pp = usePP(), whole = usePartUI((q) => q.whole), file = useRef<HTMLInputElement>(null), base = hover ?? sc, P = pickedPart(sc, sel), char = P?.char ?? workChar(sc), r = char ? rigOf(base.nodes[char]) : null;
  const libKey = P && r ? JSON.stringify([P.part, (sc.nodes[P.char].extra as { body?: unknown }).body, Object.keys(sc.nodes).filter((q) => rigOf(sc.nodes[q])).length]) : "", lib = useMemo<LibGroup[]>(() => (P ? partLibrary(sc, P.char, P.part) : []), [libKey]);      // eslint-disable-line react-hooks/exhaustive-deps
  const [near, setNear] = useState("");
  const parts = char && r ? r.parts.filter((p) => base.nodes[p.node]).map((p) => p.node) : [];
  const chips = char ? <div className="pp-parts">{parts.map((p) => <button key={p} className={"mini" + (P?.part === p ? " on" : "")} data-pppart={sc.nodes[p]?.name} onClick={() => S().select([truePart(sc, char, p)])}>{partLabel(sc, char, p)}</button>)}</div> : null;
  if (!P || !r || !char) return <div className="pp" data-pp="none"><div className="row"><p className="ced-p">{char ? "Pick a part: here, or click it on the canvas." : "There is no character here yet: make one in Character › Create."}</p><GuideButton id="ch-part" /></div>{chips}</div>;
  const { part, shown: on } = P, v = partVals(base, char, part, whole)!, list = spriteSetOf(base.nodes[part])?.list ?? [], g = lib.find((q) => q.id === pp.group) ?? lib[0], keys = keysOf(sc, char, part), here = keys.get(frame), held = heldBy(r, part);
  const set = (k: (typeof SL)[number][0], x: number) => { const s = S().doc.scene; put(withRig(s, char, setPartVal(s, char, part, whole, k, x)), `${SL.find((q) => q[0] === k)![1]}: ${partLabel(s, char, part)}`, `pp-${part}-${k}-${S().frame}`); };
  const others = parts.filter((p) => p !== part), sels = here?.map((p) => ({ id: char, p, f: frame })) ?? [];
  return <div className="pp" data-pp={sc.nodes[part].name}>
    <div className="row pp-head"><b>{partLabel(sc, char, part)}</b><span className="dim">{anim ? `keys at frame ${frame}` : "every frame (Setup)"}</span><span className="spr-gap" /><GuideButton id="ch-part" /></div>
    {chips}
    <div className="pp-acts"><button data-ppa="flip" className={v.flip ? "on" : ""} onClick={() => partActs.flip(char, part)}>⇋ Flip</button><button data-ppa="edit" onClick={() => partActs.edit(char, anim ? part : on, anim)}>✎ Edit</button><button data-ppa="front" onClick={() => partActs.order(char, on, "front")}>▲ Front</button><button data-ppa="back" onClick={() => partActs.order(char, on, "back")}>▼ Back</button><button data-ppa="rest" title="Back to how it stands by itself: move, turn, size, flip, drawing and order" onClick={() => partActs.rest(char, part)}>↺ Release</button></div>
    <div className="pp-acts two"><button data-ppa="spring" title="This part lags behind the motion, swings and settles; it stays joined" onClick={quickSpring}>🌀 Spring</button><button data-ppa="ffd" title="Bend this part with a grid, on top of the motion" onClick={() => openGrid(false)}>▦ FFD</button></div>
    <div className="ced-seg pp-whole"><button className={whole ? "on" : ""} data-ppw="1" title="What hangs on it follows: the hand with the arm (a bone, as in Cartoon Animator)" onClick={() => setWhole(true)}>With what hangs on it</button><button className={whole ? "" : "on"} data-ppw="0" title="Only this part (or hold E while you drag)" onClick={() => setWhole(false)}>Only this part</button></div>
    {SL.filter((q) => !(q[0] === "h" && whole && ["hand", "foot", "head"].includes(roleIn(r, part)))).map(([k, n, lo, hi, st, d, pc]) => { const x = k === "k" && !whole ? Math.sqrt(v.w * v.h) : v[k]; return <label key={k} className="prop slider pp-sl"><span onDoubleClick={() => set(k, d)} title="Double-click = back">{n}</span><input type="range" data-pps={k} min={lo} max={hi} step={st} value={Math.max(lo, Math.min(hi, x))} onChange={(e) => set(k, +e.target.value)} /><input type="number" className="num" data-ppn={k} step={pc ? 1 : 1} value={Math.round(x * (pc ? 100 : 10)) / (pc ? 1 : 10)} onChange={(e) => { const y = parseFloat(e.target.value); if (Number.isFinite(y)) set(k, pc ? Math.max(0.05, y / 100) : y); }} /></label>; })}
    {anim ? <div className="pp-keys"><span className="dim">Keys</span>{[...keys.keys()].map((f) => <span key={f} className={"pp-key" + (f === frame ? " now" : "")} data-ppkey={f}><button onClick={() => S().setFrame(f)}>◆ {f}</button><button title="Delete the keys of this part at this frame" onClick={() => S().setScene(removeKeys(S().doc.scene, keys.get(f)!.map((p) => ({ id: char, p, f }))), `Delete keys at ${f}`, null, true)}>✕</button></span>)}{!keys.size ? <i className="dim">none yet: change something</i> : null}
      {here ? <span className="ced-seg pp-ease">{([["auto", "Smooth"], ["linear", "Even"], ["hold", "Hold"]] as const).map(([h, n]) => <button key={h} data-ppease={h} title={h === "auto" ? "One smooth curve through all the keys" : h === "linear" ? "The same speed from key to key" : "Stays until the next key"} onClick={() => S().setScene(easeKeys(S().doc.scene, sels, h), `Keys at ${frame}: ${n}`, null, true)}>{n}</button>)}</span> : null}</div> : null}
    <div className="ced-seg pp-tabs">{([["replace", "⇄ Replace"], ["edit", "✎ Edit"], ["order", "⧉ Order"]] as const).map(([k, n]) => <button key={k} className={pp.tab === k ? "on" : ""} data-pptab={k} onClick={() => usePP.setState({ tab: k })}>{n}</button>)}</div>
    {pp.tab === "replace" ? <>
      <><h5>Drawings of this part</h5><div className="pp-grid"><button className={"pp-tile own" + (v.idx ? "" : " on")} data-pptile="own" title="Release: its own drawing for every angle" onClick={() => partActs.use(char, part, null)} onPointerEnter={settle}><span>Own drawing</span></button>{list.map((q, i) => ("sheet" in q || "lib" in q || q.own.from ? null : <Tile key={i} char={char} part={part} sp={spriteOf(q)} n={refName(q)} on={v.idx === i + 1} onUse={() => partActs.pick(char, part, i + 1)} onDel={() => { settle(); const s = S().doc.scene; let o = setSprites(s, part, (z) => ({ ...z, list: z.list.filter((_, j) => j !== i) })); o = setRig(o, char, (z) => ({ ...z, sprite: { ...(z.sprite ?? {}), [part]: v.idx === i + 1 ? 0 : v.idx > i + 1 ? v.idx - 1 : v.idx } })); const tr = o.anim?.tracks[char]?.["rig.p." + part]; if (tr && o.anim) o = { ...o, anim: { ...o.anim, tracks: { ...o.anim.tracks, [char]: { ...o.anim.tracks[char], ["rig.p." + part]: tr.map((k) => ({ ...k, v: Number(k.v) === i + 1 ? 0 : Number(k.v) > i + 1 ? Number(k.v) - 1 : k.v })) } } } }; S().setScene(o, "Take a drawing out", null, true); }} />))}</div></>
      {lib.length ? <><h5>Library</h5><div className="pp-groups">{lib.map((q) => <button key={q.id} className={"mini" + (q === g ? " on" : "")} data-ppg={q.id} onClick={() => usePP.setState({ group: q.id })}>{q.n}</button>)}</div>
        <div className="pp-grid">{g.items.map((q) => { const sp = q.make(); if (!sp) return null; const i = list.findIndex((z) => "own" in z && !!sp.from && z.own.from === sp.from); return <Tile key={q.id} char={char} part={part} sp={sp} n={q.n} on={i >= 0 && v.idx === i + 1} onUse={() => partActs.use(char, part, sp)} />; })}</div></> : <p className="dim">No library for this part: use a file, or put another character on the canvas and take its part.</p>}
      <button className="mini pp-file" data-ppa="file" onClick={() => file.current?.click()}>⤓ From a file (SVG or picture)…</button><input ref={file} type="file" accept=".svg,image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void partActs.file(char, part, f); e.target.value = ""; }} />
    </> : pp.tab === "edit" ? <div className="pp-edit">
      <button data-ppe="copy" onClick={() => partActs.edit(char, part, true)}><b>From this frame on</b><span>A copy of the drawing is made and shown from frame {frame}; earlier frames keep the old one.</span></button>
      <button data-ppe="all" onClick={() => partActs.edit(char, on, false)}><b>The drawing itself</b><span>Every frame that shows this drawing changes.</span></button>
      <button data-ppe="save" onClick={() => { const s = S().doc.scene, sp = captureDrawing(s, part, "My " + partLabel(s, char, part).toLowerCase()); if (sp) S().setScene(setSprites(s, part, (q) => ({ ...q, list: [...q.list, { own: { ...sp, from: undefined } }] })), "Keep this drawing", null, true); }}><b>Keep this drawing</b><span>Adds what shows now to the drawings of this part.</span></button>
      <p className="dim">All drawing tools work on it: Points, Pen, Freehand, FFD, Fill. A new shape drawn while the part is picked belongs to the drawing.</p></div>
    : <div className="pp-order"><div className="pp-acts"><button data-ppo="front" onClick={() => partActs.order(char, on, "front")}>▲ Send to Front</button><button data-ppo="back" onClick={() => partActs.order(char, on, "back")}>▼ Send to Back</button><button data-ppo="top" onClick={() => partActs.order(char, on, "top")}>⤒ Move to Top</button><button data-ppo="bottom" onClick={() => partActs.order(char, on, "bottom")}>⤓ Move to Bottom</button><button data-ppo="release" onClick={() => partActs.order(char, on, "release")}>↺ Release</button></div>
      <div className="row"><select data-ppo="other" value={near} onChange={(e) => setNear(e.target.value)}><option value="">Exactly: pick a part…</option>{others.map((p) => <option key={p} value={truePart(sc, char, p)}>{partLabel(sc, char, p)}</option>)}</select><button className="mini" disabled={!near} onClick={() => partActs.behind(char, on, near, true)}>In front of it</button><button className="mini" disabled={!near} onClick={() => partActs.behind(char, on, near, false)}>Behind it</button></div>
      <p className="dim">{held ? "This part is held by a layer key. Release = the app's own order again." : "The app orders it by itself now (from the pose and the angle)."}</p><OrderList char={char} on={on} /></div>}
  </div>;
}
// ---- the small bar beside the picked part ----
let shown = false;
const useReach = create<{ reach: "on" | "here" }>(() => ({ reach: "on" })), setReach = (v: "on" | "here") => { fixReach.mode = v; useReach.setState({ reach: v }); };
export function PartBar() {
  const frame = useApp((s) => s.frame), reach = useReach((q) => q.reach);
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), view = useApp((s) => s.view), tool = useApp((s) => s.tool), playing = useApp((s) => s.playing), mode = useApp((s) => s.mode), kd = useBones((q) => q.autoKey), ready = useApp((s) => s.modeReady), busy = usePartUI((q) => q.busy), o3 = useOrbit((q) => q.on); void view;
  const P = pickedPart(sc, sel); if (!P || busy || playing || o3 || !ready || tool !== "select" || !(mode === "animate" || mode === "character")) return null;
  if (mode === "animate" && !shown) { shown = true; setTimeout(() => wm.open("part"), 0); }      // the first part you click in Animate: its window opens too
  const b = partBox(sc, P.shown), el = document.querySelector(".t2-viewport")?.getBoundingClientRect(); if (!b || !el) return null; const [x, y] = worldToClient((b[0] + b[2]) / 2, b[1]), [, y2] = worldToClient(0, b[3]), W = 312, { char, part, shown: on } = P, clip = kd && mclipsOf(sc, char).some((c) => frame >= c.at && frame < mend(c)), H = clip ? 66 : 36, all = partBox(sc, char), low = !!all && (b[1] + b[3]) / 2 > (all[1] + all[3]) / 2, over = y - el.top - H - 16, under = y2 - el.top + 22;
  const [ax] = all ? worldToClient(all[0], 0) : [x], [bx] = all ? worldToClient(all[2], 0) : [x], L0 = ax - el.left - W - 44, R0 = bx - el.left + 44, right = x > (ax + bx) / 2, roomL = L0 > 6, roomR = R0 + W < el.width - 6, side = right ? (roomR ? R0 : roomL ? L0 : null) : roomL ? L0 : roomR ? R0 : null;      // beside the character, on the part's side: nothing of it is covered
  const left = side ?? Math.max(6, Math.min(el.width - W - 6, x - el.left - W / 2)), top = side !== null ? Math.max(6, Math.min(el.height - H - 6, (y + y2) / 2 - el.top - H / 2)) : low ? (under + H < el.height - 4 ? under : Math.max(4, over)) : over > 4 ? over : Math.min(el.height - H - 4, under);
  const B = (id: string, ic: string, t: string, f: () => void, on = false) => <button key={id} data-pbar={id} className={on ? "on" : ""} title={t} onClick={f}>{ic}</button>;
  return <div className={"pbar" + (clip ? " two" : "")} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
    {B("replace", "⇄", "Replace this part (library, file)", () => { usePP.setState({ tab: "replace" }); wm.open("part"); })}{B("edit", "✎", kd ? "Edit its drawing from this frame on" : "Edit its drawing", () => partActs.edit(char, kd ? part : on, kd))}{B("flip", "⇋", "Flip", () => partActs.flip(char, part), (rigOf(sc.nodes[char])?.flip?.[part] ?? 0) >= 0.5)}{B("front", "▲", "One step to the front", () => partActs.order(char, on, "front"))}{B("back", "▼", "One step to the back", () => partActs.order(char, on, "back"))}{B("rest", "↺", "Release: back to how it stands by itself", () => partActs.rest(char, part))}{B("spring", "🌀", "Spring: this part lags, swings and settles (click = on, with its settings)", quickSpring)}{B("ffd", "▦", "FFD: bend this part with a grid, on top of the motion", () => openGrid(false))}{B("more", "🧩", "All about this part", () => wm.open("part"))}
    {clip ? <div className="pbar-fix"><span title="What you change here rides on the 3D motion, as keys on its ✎ Motion layer row">Fix from {frame}</span><button data-pbar="fixon" className={reach === "on" ? "on" : ""} title="It holds from this frame on, until you end it" onClick={() => setReach("on")}>on</button><button data-pbar="fixhere" className={reach === "here" ? "on" : ""} title="Only about this frame: the motion goes on as it was after it" onClick={() => setReach("here")}>only here</button><button data-pbar="fixend" title="From this frame the motion plays as it was recorded again" onClick={() => backToClip(char, frame)}>■ end</button></div> : null}
  </div>;
}
for (const m of ["character", "animate"]) {
  register({ id: "part." + m, label: "Part (replace, edit, flip, order, move, turn, scale)", scope: m, defaults: ["Alt+P"], run: () => wm.open("part", false) });
  register({ id: "part.replace." + m, label: "Part: replace its drawing", scope: m, defaults: ["Alt+S"], run: () => { usePP.setState({ tab: "replace" }); wm.open("part", false); } });
  register({ id: "part.order." + m, label: "Part: its order (front, back)", scope: m, defaults: ["Alt+L"], run: () => { usePP.setState({ tab: "order" }); wm.open("part", false); } });
}
