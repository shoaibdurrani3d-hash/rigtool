// 3D-7 🖐 Sprite Editor (Alt+S) + ✋ Hand Pose Editor (Alt+H) + the Import 3D Motion window's Hand tab, for sprite hands / feet
// (mockup tests/browser/mockups-3d7-sprites.html; Cartoon Animator's Sprite Editor (S), Hand Pose Editor and Hand tab). The drawings of a
// hand / foot ("elements": core/spriteEls.ts), sprite keys (rig.p.<part>: click an element = a key at the playhead, Auto = back to the
// angle's drawing), the Auto-by-angle table, Hands Facing keys (rig.hf.<part>), gestures by style, Auto Hand Flip / Palm Facing / Hand Flip.
import { useRef } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { HF_NAMES, rigOf, setRig, viewSide, effView, type Rig } from "../core/rig";
import * as E from "../core/spriteEls";
import { spriteOf, spriteSetOf, spritesFromSvg, setSprites, type Sprite, type SpriteRef } from "../core/sprites";
import { geomToPaths, parseD } from "../core/paths";
import { sheetItems } from "../core/benSetup";
import { akey } from "../core/angle360";
import { setEd } from "../core/angle360Edit";
import type { Id, Scene, ShapeNode } from "../core/types";
import { GuideButton } from "./guideView";
import { register } from "./shortcuts";
import { wm } from "./editorWindows";
import { mkeChar } from "./rigKeyEditor";
import { mke } from "./mkeState";
import { useA360 } from "./angle360";
import { BH_GESTURES, drawBoneHand, type Curls, type CurlVals, type Template } from "../core/boneHand";

const S = () => useApp.getState();
type Sel = E.ElSel | null;
export const useSPR = create<{ part: Id | null; sel: Sel; pickAngle: number | null; lib: boolean; add: boolean; rename: string | null; style: string; apply: "both" | "L" | "R" }>(() => ({ part: null, sel: null, pickAngle: null, lib: false, add: false, rename: null, style: "Sign", apply: "R" }));
const commit = (next: Scene, label: string) => S().setScene(next, label);
// ---- thumbnails ----
type Th = { items: { d: string; fill: string }[]; box: [number, number, number, number] } | null;
const fillOf = (f: unknown) => (f && typeof f === "object" && (f as { type?: string }).type === "solid" ? (f as { color: string }).color : "#bbb");
function elThumb(s: Scene, ids: Id[]): Th {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const items: { d: string; fill: string }[] = [];
  for (const id of ids) { const n = s.nodes[id] as ShapeNode | undefined; if (!n || n.kind !== "shape") continue; const P = geomToPaths(n.geom); for (const q of P) for (const v of q.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    items.push({ d: n.geom.type === "path" ? n.geom.d : "", fill: fillOf(n.fill) }); }
  return isFinite(x0) ? { items, box: [x0, y0, x1, y1] } : null;
}
// a drawing of Ben's sheet not in the part yet (drawn as on the sheet)
const sheetThumb = (kind: "hands" | "feet", name: string): Th => { const items = sheetItems(kind, name); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const it of items) for (const q of parseD(it.d)) for (const v of q.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } return isFinite(x0) ? { items, box: [x0, y0, x1, y1] } : null; };
const spThumb = (sp: Sprite | null): Th => (sp ? { items: sp.items.map((it) => ({ d: it.d, fill: fillOf(it.fill) })), box: [sp.box.x0, sp.box.y0, sp.box.x1, sp.box.y1] } : null);
function Pic({ t, size = 56 }: { t: Th; size?: number }) {
  if (!t) return <svg width={size} height={size} />;
  const [x0, y0, x1, y1] = t.box, w = x1 - x0, h = y1 - y0, p = Math.max(w, h) * 0.08;
  return <svg width={size} height={size} viewBox={`${x0 - p} ${y0 - p} ${w + 2 * p} ${h + 2 * p}`}>{t.items.map((it, i) => <path key={i} d={it.d} fill={it.fill} />)}</svg>;
}
// ---- the character / part ----
const charNow = (s: Scene) => mkeChar(s);
function partNow(s: Scene, char: Id): Id | null {
  const st = useSPR.getState(), parts = E.spriteParts(s, char); if (st.part && parts.some((p) => p.node === st.part)) return st.part;
  const sel = S().selection.find((q) => parts.some((p) => p.node === q)); return sel ?? parts[0]?.node ?? null;
}
const colNow = (r: Rig, part: Id) => { const b = r.parts.find((p) => p.node === part)?.bone, a = viewSide(r.view).a, e = b ? effView(r, a).get(b)?.a ?? a : a; return Math.round(e / 45) * 45; };
const refOfSel = (s: Scene, part: Id, sel: Sel): SpriteRef | null => { if (!sel) return null; if ("idx" in sel) return spriteSetOf(s.nodes[part])?.list[sel.idx - 1] ?? null; const e = E.elementsOf(s, part).find((q) => q.tag === sel.tag); return e ? { sheet: e.name } : null; };
// hover = shown on the canvas without a key; leaving puts the scene back
let hoverBase: Scene | null = null;
const hoverOn = (char: Id, part: Id, ref: SpriteRef | null) => { const s = hoverBase ?? S().doc.scene; hoverBase = s; const { scene, idx } = ref ? E.ensureRef(s, part, ref) : { scene: s, idx: 0 }; S().preview(setRig(scene, char, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [part]: idx } }))); };
const hoverOff = () => { if (hoverBase) { const b = hoverBase; hoverBase = null; S().preview(b); } };
const settle = () => { if (hoverBase) { S().preview(hoverBase); hoverBase = null; } };
// ---- actions ----
export function keyRef(char: Id, part: Id, ref: SpriteRef | null, label?: string) { settle(); commit(E.keyElement(S().doc.scene, char, part, S().frame, ref), label ?? `Sprite key: ${E.refName(ref ?? undefined)} at ${S().frame}`); }
function editDrawing(char: Id, part: Id) {
  const r = rigOf(S().doc.scene.nodes[char]); if (!r?.a360?.[part]) { S().say("This part has no angle drawings: give it a 360 pad in the 🔄 360 Angle Creator first"); return; }
  if (S().mode !== "character") { S().say("Edit drawing works in Character › Pose (the 360 Angle Creator's pen / FFD)"); return; }
  const key = akey(colNow(r, part), 0); useA360.getState().set({ part, key }); S().select([part]); commit(setEd(S().doc.scene, char, { part, key }), "Edit drawing at " + key); S().setTool("a360");
}
// ================= 🖐 Sprite Editor =================
export function SpriteEditorPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), st = useSPR(), file = useRef<HTMLInputElement>(null);
  void frame; const char = charNow(sc), r = char ? rigOf(sc.nodes[char]) : null;
  if (!char || !r) return <div className="spr-win"><p className="ced-p">Select a character (or one of its hands / feet) to switch its drawings.</p></div>;
  const parts = E.spriteParts(sc, char), part = partNow(sc, char);
  if (!part) return <div className="spr-win"><p className="ced-p">This character has no hand / foot parts.</p></div>;
  const els = E.elementsOf(sc, part), missing = E.sheetMissing(sc, char, part), set = spriteSetOf(sc.nodes[part]), list = set?.list ?? [], now = E.refNow(sc, char, part), nowIdx = Math.round(r.sprite?.[part] ?? 0);
  const keyed = !!sc.anim?.tracks[char]?.["rig.p." + part]?.length, col = colNow(r, part), table = E.angleTable(sc, part);
  const tr = sc.anim?.tracks[char]?.["rig.p." + part] ?? [], next = tr.find((k) => k.f > S().frame);
  const sel = st.sel, selRef = refOfSel(sc, part, sel), selEl = sel && "tag" in sel ? els.find((e) => e.tag === sel.tag) : undefined;
  const clickEl = (s: Sel) => {
    useSPR.setState({ sel: s, add: false });
    if (st.pickAngle !== null && s && "tag" in s) { settle(); commit(E.setAngleEl(S().doc.scene, part, st.pickAngle, s.tag), `${st.pickAngle}° shows ${els.find((e) => e.tag === s.tag)?.name}`); useSPR.setState({ pickAngle: null }); return; }
    const ref = refOfSel(S().doc.scene, part, s); if (ref) keyRef(char, part, ref);
  };
  const isNow = (ref: SpriteRef) => !!now && (("sheet" in now && "sheet" in ref && E.refName(now) === ref.sheet) || ("lib" in now && "lib" in ref && now.i === ref.i) || ("own" in now && "own" in ref && now.own === ref.own));
  const pname = parts.find((p) => p.node === part)?.label ?? "";
  const importFile = async (f: File | undefined, replace: boolean) => {
    if (!f) return; let sp: Sprite[] = []; try { sp = spritesFromSvg(await f.text(), f.name.replace(/\.[^.]+$/, "")); } catch { /* */ } if (!sp.length) { S().say("Could not read the SVG (no shapes)"); return; }
    settle(); let s = S().doc.scene;
    if (replace && sel) { s = E.replaceEl(s, char, part, sel, sp[0]); commit(s, "Replace drawing"); return; }
    for (const q of sp) s = setSprites(s, part, (x) => ({ ...x, list: [...x.list, { own: q }] })); commit(s, `Add ${sp.length} drawing${sp.length > 1 ? "s" : ""}`);
  };
  const opt = (p: Partial<NonNullable<typeof set>>, lbl: string) => commit(setSprites(S().doc.scene, part, (q) => ({ ...q, ...p })), lbl);
  const tile = (key: string, t: Th, label: string, on: boolean, s: Sel, badge: React.ReactNode, ref: SpriteRef | null, extra = "") =>
    <button key={key} className={"spr-el" + (on ? " on" : "") + (sel && JSON.stringify(sel) === JSON.stringify(s) ? " sel" : "") + extra} data-sprel={label} title={`${label}: click = a sprite key at frame ${S().frame}${st.pickAngle !== null ? ` (now: make it the ${st.pickAngle}° drawing)` : ""}`}
      onClick={() => clickEl(s)} onPointerEnter={() => ref && hoverOn(char, part, ref)} onPointerLeave={hoverOff}><Pic t={t} />{badge}<span>{label}</span></button>;
  return <div className="spr-win" data-spr={part}>
    <div className="row spr-parts">{parts.map((p) => <button key={p.node} className={"mini" + (p.node === part ? " on" : "")} data-sprpart={p.label} onClick={() => { useSPR.setState({ part: p.node, sel: null, pickAngle: null }); S().select([p.node]); }}>{p.label}</button>)}<span className="spr-gap" /><GuideButton id="ch-sprite" /></div>
    <h5>① At this frame <span className="dim">({S().frame}{keyed && tr.some((k) => k.f === S().frame) ? " · a sprite key" : ""})</span></h5>
    <div className="ced-seg spr-mode"><button className={nowIdx ? "" : "on"} data-sprb="auto" title="A key back to the angle's own drawing (Auto by angle, Hands Facing, Auto Hand Flip)" onClick={() => keyRef(char, part, null, `Sprite key: Auto at ${S().frame}`)}>● Auto (by angle)</button><button className={nowIdx ? "on" : ""} disabled={!nowIdx}>◆ Hold: {nowIdx ? E.refName(now) : "-"}</button></div>
    <p className="dim spr-note">Click a drawing = a sprite key at the playhead (it holds until the next key). Hover = see it on the canvas.</p>
    <h5>② Elements</h5>
    <div className="spr-els">
      {els.map((e) => tile("e" + e.tag, elThumb(sc, e.ids), e.name, isNow({ sheet: e.name }), { tag: e.tag }, <>{e.angles.length ? <b className="spr-ang">{e.angles.join(" ")}°</b> : null}{tr.some((k) => k.f === S().frame) && isNow({ sheet: e.name }) ? <b className="spr-kbadge">◆</b> : null}</>, { sheet: e.name }))}
      {missing.map((n) => <button key={"m" + n} className="spr-el add" data-sprmiss={n} style={{ justifyContent: "flex-end" }} title={`${n}: on Ben's sheet, not in this ${pname} yet - click = add it`} onClick={() => { settle(); commit(E.addSheetEl(S().doc.scene, char, part, n), "Add " + n); }}><Pic t={sheetThumb(parts.find((p) => p.node === part)?.role === "foot" ? "feet" : "hands", n)} /><b className="spr-ang">＋</b><span>{n}</span></button>)}
      {list.map((ref, i) => ("sheet" in ref ? null : tile("l" + i, spThumb(spriteOf(ref)), E.refName(ref), isNow(ref), { idx: i + 1 }, null, ref)))}
      <button className="spr-el add" data-sprb="add" onClick={() => useSPR.setState({ add: !st.add })}>＋ Add ▾</button>
      <button className={"spr-el add" + (st.lib ? " on" : "")} data-sprb="lib" onClick={() => useSPR.setState({ lib: !st.lib })}>📚 Hand library<br />54 {st.lib ? "▾" : "▸"}</button>
    </div>
    {st.add ? <div className="spr-menu" data-spr="addmenu">
      {missing.map((n) => <button key={n} onClick={() => { settle(); commit(E.addSheetEl(S().doc.scene, char, part, n), "Add " + n); useSPR.setState({ add: false }); }}>From Ben's sheet: {n}</button>)}
      <button onClick={() => { useSPR.setState({ lib: true, add: false }); }}>From the Hand library (54)…</button>
      <button onClick={() => { useSPR.setState({ add: false }); file.current?.setAttribute("data-replace", ""); file.current?.click(); }}>An SVG file… (each group = one drawing)</button>
      {selRef && !("sheet" in selRef) && els.length ? <button onClick={() => { settle(); const sp = spriteOf(selRef); if (!sp) return; const o = E.addElFromSprite(S().doc.scene, part, sp); commit(o.scene, "Make " + o.name + " a drawing of the hand"); useSPR.setState({ add: false, sel: { tag: E.elementsOf(o.scene, part).find((q) => q.name === o.name)?.tag ?? "" } }); }}>Draw from it: {E.refName(selRef)} as a drawing of {pname}</button> : null}
    </div> : null}
    {st.lib ? <div className="spr-lib">{Array.from({ length: 54 }, (_, i) => <button key={i} className={"spr-gt" + (now && "lib" in now && now.i === i ? " on" : "")} data-sprlib={i + 1} title={`Hand ${i + 1}: click = a sprite key`} onClick={() => keyRef(char, part, { lib: "hands", i })} onPointerEnter={() => hoverOn(char, part, { lib: "hands", i })} onPointerLeave={hoverOff}><Pic t={spThumb(E.libSprite(i + 1))} size={40} /><i>{i + 1}</i></button>)}</div> : null}
    <input ref={file} type="file" accept=".svg,image/svg+xml" style={{ display: "none" }} onChange={(e) => { const rep = file.current?.getAttribute("data-replace") === "1"; void importFile(e.target.files?.[0], rep); e.target.value = ""; }} />
    <div className="row spr-btns">
      <button className="mini" data-sprb="replace" disabled={!sel} title="Replace the picked drawing with an SVG file (fitted into its place)" onClick={() => { file.current?.setAttribute("data-replace", "1"); file.current?.click(); }}>⇄ Replace…</button>
      <button className="mini" data-sprb="flip" disabled={!sel} title="Mirror the picked drawing (thumb on the other side)" onClick={() => { settle(); commit(E.flipEl(S().doc.scene, char, part, sel!), "Flip drawing"); }}>⇋ Flip</button>
      <button className="mini" data-sprb="dup" disabled={!selEl} title="A copy of the picked drawing (to change it)" onClick={() => { settle(); const o = E.duplicateEl(S().doc.scene, part, selEl!.tag); commit(o.scene, "Duplicate " + selEl!.name); }}>⧉ Duplicate</button>
      <button className="mini" data-sprb="rename" disabled={!selEl} onClick={() => useSPR.setState({ rename: selEl!.name })}>✎ Rename</button>
      <button className="mini danger" data-sprb="del" disabled={!sel} onClick={() => { settle(); const o = E.deleteEl(S().doc.scene, char, part, sel!); if (o.err) { S().say(o.err); return; } commit(o.scene, "Delete drawing"); useSPR.setState({ sel: null }); }}>🗑 Delete</button>
    </div>
    {st.rename !== null && selEl ? <div className="row spr-rename"><input autoFocus defaultValue={st.rename} data-spr="rename" onKeyDown={(e) => { if (e.key === "Enter") { commit(E.renameEl(S().doc.scene, part, selEl.tag, (e.target as HTMLInputElement).value), "Rename drawing"); useSPR.setState({ rename: null, sel: { tag: E.elementsOf(S().doc.scene, part).find((q) => q.name === (e.target as HTMLInputElement).value.trim())?.tag ?? selEl.tag } }); } if (e.key === "Escape") useSPR.setState({ rename: null }); }} /><span className="dim">Enter = rename</span></div> : null}
    <div className="row spr-btns">
      <button className="mini" data-sprb="edit" disabled={!selEl} title="Open the 360 Angle Creator on this part at its angle now (pen / FFD)" onClick={() => editDrawing(char, part)}>✎ Edit drawing (pen / FFD at this angle)</button>
      <button className="mini" data-sprb="preview" disabled={!selRef} title="Hold = see the picked drawing on the canvas (no key)" onPointerDown={() => selRef && hoverOn(char, part, selRef)} onPointerUp={hoverOff} onPointerLeave={hoverOff}>👁 Preview</button>
    </div>
    {els.length ? <><h5>③ Auto by angle <span className="dim">(<b className="spr-now">{col}° now</b>)</span></h5>
      <div className="spr-angles">{E.COLS.map((c) => { const e = els.find((q) => q.tag === table[c]); return <button key={c} data-sprangle={c} className={"spr-el" + (c === col ? " now" : "") + (st.pickAngle === c ? " sel" : "")} title={`${c}°: shows ${e?.name ?? "-"} - click, then click a drawing above = this angle shows it`} onClick={() => useSPR.setState({ pickAngle: st.pickAngle === c ? null : c })}><b className="spr-deg">{c}°</b><Pic t={e ? elThumb(sc, e.ids) : null} size={44} /><span>{e?.name ?? "-"}</span></button>; })}</div>
      <p className="dim spr-note">{st.pickAngle !== null ? `Now click the drawing ${st.pickAngle}° should show (the "across" point; Esc = cancel).` : "Click an angle, then a drawing = that angle shows it (the 360 Angle Creator's Sprite points, row across)."}</p></> : null}
    {list.some((q) => !("sheet" in q)) ? <><h5>④ Fit <span className="dim">(library / SVG drawings: wrist on the joint)</span></h5>
      <label className="prop slider"><span>Turn</span><input type="range" data-sprfit="rot" min={-180} max={180} step={1} value={set?.rot ?? 0} onChange={(e) => opt({ rot: +e.target.value }, "Sprite turn")} /><code>{set?.rot ?? 0}°</code></label>
      <label className="prop slider"><span>Size</span><input type="range" data-sprfit="size" min={0.3} max={2.5} step={0.01} value={set?.size ?? 1} onChange={(e) => opt({ size: +e.target.value }, "Sprite size")} /><code>{Math.round((set?.size ?? 1) * 100)}%</code></label>
      <div className="ced-row"><span>Move X / Y</span><input type="number" className="num" data-sprfit="dx" value={set?.dx ?? 0} onChange={(e) => opt({ dx: +e.target.value || 0 }, "Sprite move")} /><input type="number" className="num" data-sprfit="dy" value={set?.dy ?? 0} onChange={(e) => opt({ dy: +e.target.value || 0 }, "Sprite move")} /></div></> : null}
    <p className="dim spr-foot">Frame {S().frame}: {pname} {nowIdx ? <>holds <b>{E.refName(now)}</b> (key)</> : "shows its angle's drawing (Auto)"}{next ? ` · next key at ${next.f}: ${next.v ? E.refName(list[Number(next.v) - 1]) : "Auto"}` : ""}</p>
  </div>;
}
// ================= ✋ Hand Pose Editor =================
const FACING: [string, number][] = [["Up", 1], ["Up Flip", 4], ["Down", 2], ["Down Flip", 5]];
export function HandPosePanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), st = useSPR(); void frame;
  const char = charNow(sc), r = char ? rigOf(sc.nodes[char]) : null;
  if (!char || !r) return <div className="spr-win"><p className="ced-p">Select a character to pose its hands.</p></div>;
  const hands = E.handParts(sc, char); if (!hands.length) return <div className="spr-win"><p className="ced-p">This character has no hand parts.</p></div>;
  const lab = (h: { label: string }) => (/(^|\W)L$|left/i.test(h.label) || /_L$/.test(h.label) ? "L" : "R");
  const targets = hands.filter((h) => st.apply === "both" || lab(h) === st.apply), first = targets[0] ?? hands[0];
  const hf = Math.round(r.hf?.[first.node] ?? 0), els = E.elementsOf(sc, first.node), own = [...els.map((e) => e.name), ...E.sheetMissing(sc, char, first.node)];
  const each = (f: (s: Scene, part: Id) => Scene, label: string) => { settle(); let s = S().doc.scene; for (const h of targets) s = f(s, h.node); commit(s, label); };
  const facing = (v: number) => each((s, p) => E.keyFacing(s, char, p, S().frame, Math.round(rigOf(s.nodes[char])?.hf?.[p] ?? 0) === v ? 0 : v), `Hands Facing: ${HF_NAMES[v]} at ${S().frame}`);
  const ownEl = (name: string) => each((s, p) => { let q = s; if (!E.elementsOf(q, p).some((e) => e.name === name) && E.sheetMissing(q, char, p).includes(name)) q = E.addSheetEl(q, char, p, name); return E.elementsOf(q, p).some((e) => e.name === name) ? E.keyElement(q, char, p, S().frame, { sheet: name }) : q; }, `Hand: ${name} at ${S().frame}`);
  const gesture = (i: number) => each((s, p) => E.keyElement(s, char, p, S().frame, { lib: "hands", i: i - 1 }), `Gesture ${i} at ${S().frame}`);
  const nowRef = E.refNow(sc, char, first.node);
  if (E.isBoneHand(sc, char, first.node)) return <BonePose char={char} hands={hands} targets={targets} first={first.node} hf={hf} each={each} />;
  return <div className="spr-win hp-win" data-hpose={char}>
    <div className="row"><b>Hands Facing</b><span className="spr-gap" /><GuideButton id="ch-handpose" /></div>
    <div className="ced-seg hp-facing">{FACING.map(([n, v]) => <button key={v} data-hpf={n} className={hf === v ? "on" : ""} title={`${n}: palm ${v % 3 === 1 ? "up (the Palm drawing)" : "down (the Back drawing)"}${v >= 3 ? ", mirrored (thumb on the other side)" : ""} - a Hands Facing key; click again = off`} onClick={() => facing(v)}>{n}</button>)}</div>
    <p className="dim spr-note">A Hands Facing key on {targets.map((h) => h.label).join(" + ")} (Up = Palm drawing, Down = Back, Flip = mirrored).</p>
    <h5>Gestures <span className="dim">(click = a sprite key)</span></h5>
    <div className="ced-seg hp-styles">{Object.keys(E.GESTURES).map((k) => <button key={k} data-hps={k} className={st.style === k ? "on" : ""} onClick={() => useSPR.setState({ style: k })}>{k}</button>)}</div>
    <div className="hp-grid">{E.GESTURES[st.style].map((i) => <button key={i} className={"spr-gt" + (nowRef && "lib" in nowRef && nowRef.i === i - 1 ? " on" : "")} data-hpg={i} title={`Hand ${i}`} onClick={() => gesture(i)} onPointerEnter={() => hoverOn(char, first.node, { lib: "hands", i: i - 1 })} onPointerLeave={hoverOff}><Pic t={spThumb(E.libSprite(i))} size={46} /><i>{i}</i></button>)}</div>
    {own.length ? <><h5>{rigOf(sc.nodes[char])?.parts.length ? (sc.nodes[char]?.name ?? "The character") + "'s own hands" : "Own hands"}</h5>
      <div className="hp-grid">{own.map((n) => { const e = els.find((q) => q.name === n); return <button key={n} className={"spr-gt" + (nowRef && "sheet" in nowRef && nowRef.sheet === n ? " on" : "") + (e ? "" : " add")} data-hpown={n} title={`${n}${e ? "" : " (added from the sheet on the first click)"}`} onClick={() => ownEl(n)}><Pic t={e ? elThumb(sc, e.ids) : sheetThumb("hands", n)} size={46} /><i>{n}</i></button>; })}</div></> : null}
    <h5>Apply To</h5>
    <div className="ced-seg hp-apply">{([["both", "Both Hands"], ["L", "L Hand"], ["R", "R Hand"]] as const).map(([k, n]) => <button key={k} data-hpa={k} className={st.apply === k ? "on" : ""} onClick={() => useSPR.setState({ apply: k })}>{n}</button>)}</div>
    <div className="row spr-btns">
      <button className="mini" data-hpb="flip" title="Mirror the hand (thumb on the other side): a Hands Facing key" onClick={() => each((s, p) => { const v = Math.round(rigOf(s.nodes[char])?.hf?.[p] ?? 0); return E.keyFacing(s, char, p, S().frame, v >= 3 ? v - 3 : v + 3); }, "Flip Hand")}>⇋ Flip Hand</button>
      <button className={"mini" + (mke.disp.show ? " on" : "")} data-hpb="bone" title="Show the bones on the canvas" onClick={() => { mke.setDisp({ show: !mke.disp.show }); S().setFrame(S().frame); }}>🦴 Show Bone</button>
      <button className="mini" data-hpb="auto" title="Back to the angle's drawing: a sprite key Auto + Hands Facing off" onClick={() => each((s, p) => E.keyFacing(E.keyElement(s, char, p, S().frame, null), char, p, S().frame, 0), "Hands back to Auto")}>A Back to Auto</button>
    </div>
  </div>;
}
// ================= 3D-5 the Hand Pose Editor for bone hands =================
// a bone hand drawn small (thumbnails of the gestures)
export function BhPic({ c, tpl = "front", size = 56, col }: { c: Curls; tpl?: Template; size?: number; col?: [string, string, string] }) {
  const d = drawBoneHand(c, tpl, col);
  return <svg width={size} height={size} viewBox="-0.66 -0.62 1.24 1.24"><g transform="rotate(-90) translate(-0.42 0)">{d.items.map((it, i) => <path key={i} d={it.d} fill={it.fill?.type === "solid" ? it.fill.color : "none"} stroke={it.stroke?.color ?? "none"} strokeWidth={it.stroke?.width ?? 0} />)}</g></svg>;
}
const BFACE: [string, number, string][] = [["Palm Front", 6, "the palm toward the camera"], ["Palm Up", 1, "the hand from its edge, the palm up"], ["Palm Down", 2, "the hand from its edge, the palm down"]];
const FROWS: [keyof CurlVals, string][] = [["thumb", "Thumb"], ["index", "Index"], ["middle", "Middle"], ["ring", "Ring"], ["pinky", "Pinky"], ["spread", "Spread"]];
let fBase: Scene | null = null;
function BonePose({ char, hands, targets, first, hf, each }: { char: Id; hands: { node: Id; label: string }[]; targets: { node: Id; label: string }[]; first: Id; hf: number; each: (f: (s: Scene, part: Id) => Scene, label: string) => void }) {
  const st = useSPR(), sc = useApp((s) => s.doc.scene), c = E.curlsNow(sc, char, first), r = rigOf(sc.nodes[char]), col = r?.bh?.[first]?.col, face = hf >= 6 ? 6 : hf % 3, flip = hf === 3 || hf === 4 || hf === 5 || hf === 7;
  const facing = (v: number) => each((s, p) => { const cur = Math.round(rigOf(s.nodes[char])?.hf?.[p] ?? 0), fl = cur === 3 || cur === 4 || cur === 5 || cur === 7, f0 = cur >= 6 ? 6 : cur % 3, nf = f0 === v ? 0 : v; return E.keyFacing(s, char, p, S().frame, nf === 6 ? (fl ? 7 : 6) : nf + (fl ? 3 : 0)); }, `Hands Facing: ${BFACE.find((q) => q[1] === v)?.[0]} at ${S().frame}`);
  const gesture = (k: string) => each((s, p) => (E.isBoneHand(s, char, p) ? E.keyFingers(s, char, p, S().frame, BH_GESTURES[k], "reset") : s), `Fingers: ${k} at ${S().frame}`);
  const slide = (k: keyof CurlVals, v: number, done: boolean) => { const base = fBase ?? S().doc.scene; fBase = base; let s2 = base; for (const h of targets) if (E.isBoneHand(s2, char, h.node)) s2 = E.keyFingers(s2, char, h.node, S().frame, { [k]: v / 100 }); S().preview(s2); if (done) { fBase = null; S().commitFrom(base, `Fingers: ${k} ${v} at ${S().frame}`); } };
  const keyed = E.fingerKeys(sc, char, first).find((q) => q.f === S().frame);
  return <div className="spr-win hp-win bh-win" data-hpose={char} data-bonehand="1">
    <div className="row"><b>Hands Facing</b><span className="dim" style={{ marginLeft: 6 }}>bone hand</span><span className="spr-gap" /><GuideButton id="ch-bonehand" /></div>
    <div className="ced-seg hp-facing">{BFACE.map(([n, v, t]) => <button key={v} data-hpf={n} className={face === v ? "on" : ""} title={`${n}: ${t} - a Hands Facing key; click again = off (Auto Hand Flip picks)`} onClick={() => facing(v)}>{n}</button>)}
      <button data-hpf="Flip" className={flip ? "on" : ""} title="Mirror the hand (thumb on the other side): a Hands Facing key" onClick={() => each((s, p) => { const v = Math.round(rigOf(s.nodes[char])?.hf?.[p] ?? 0); return E.keyFacing(s, char, p, S().frame, v === 7 ? 6 : v === 6 ? 7 : v >= 3 ? v - 3 : v + 3); }, "Flip Hand")}>Flip</button></div>
    <h5>Gesture <span className="dim">(click = key the whole hand)</span></h5>
    <div className="bh-gst">{Object.keys(BH_GESTURES).map((k) => <button key={k} className={"spr-gt" + (keyed?.name === k ? " on" : "")} data-bhg={k} title={`${k}: keys all 5 fingers at frame ${S().frame}; the next gesture blends from it`} onClick={() => gesture(k)}><BhPic c={BH_GESTURES[k]} size={50} col={col} /><i>{k}</i></button>)}</div>
    <h5>Fingers <span className="dim">(curl 0 = straight · 100 = closed)</span></h5>
    {FROWS.map(([k, n]) => <label key={k} className="prop slider bh-sl"><span>{n}</span><input type="range" data-bhf={k} min={0} max={100} step={1} value={Math.round(c[k] * 100)} onChange={(e) => slide(k, +e.target.value, false)} onPointerUp={(e) => slide(k, +(e.target as HTMLInputElement).value, true)} onKeyUp={(e) => slide(k, +(e.target as HTMLInputElement).value, true)} /><code>{Math.round(c[k] * 100)}</code></label>)}
    <h5>Apply To</h5>
    <div className="ced-seg hp-apply">{([["both", "Both Hands"], ["L", "L Hand"], ["R", "R Hand"]] as const).map(([k, n]) => <button key={k} data-hpa={k} className={st.apply === k ? "on" : ""} onClick={() => useSPR.setState({ apply: k })}>{n}</button>)}</div>
    <div className="row spr-btns">
      <button className={"mini" + (mke.disp.show ? " on" : "")} data-hpb="bone" title="Show the 22 bones of each bone hand on the canvas (with the Bones tool); drag a fingertip there = curl that finger, Ctrl + drag a joint = bend only that joint" onClick={() => { mke.setDisp({ show: !mke.disp.show }); S().setFrame(S().frame); }}>🦴 Show Bone</button>
      <button className="mini" data-hpb="delkey" disabled={!keyed} title="Delete the finger key at the playhead" onClick={() => each((s, p) => E.removeFingerKeys(s, char, p, S().frame), "Delete finger key")}>🗑 Finger key</button>
      <button className="mini" data-hpb="auto" title="Hands Facing off (Auto Hand Flip picks the template)" onClick={() => each((s, p) => E.keyFacing(s, char, p, S().frame, 0), "Hands Facing off")}>A Auto facing</button>
    </div>
    <p className="dim spr-note">Frame {S().frame}: {targets.map((h) => h.label).join(" + ")}{keyed ? <> · finger key <b>{keyed.name}</b></> : " · no finger key here (blends between keys)"}. Finger keys blend; Hands Facing keys switch. On the canvas (Show Bone): drag a fingertip = curl it, Ctrl + drag a joint = only that joint.</p>
  </div>;
}
// ================= Hand tab (Import 3D Motion window) =================
export function HandTab({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), r = rigOf(sc.nodes[id]); if (!r) return null;
  const h = r.hand ?? {}, hands = E.handParts(sc, id), auto = h.auto !== false;
  if (!hands.length) return <p className="ced-p">This character has no hands.</p>;
  const set = (s: Scene, lbl: string) => commit(s, lbl);
  return <div className="m3-hand" data-m3hand="1">
    <p className="dim spr-note">{hands.some((p) => r.bh?.[p.node]) ? <>Bone hands: Auto Hand Flip picks the template (Palm Front / Up / Down) and the thumb's side from the 3D wrist.</> : <>{sc.nodes[id]?.name} has sprite hands: these work by switching the hand drawings.</>}</p>
    <label className="mke-ck m3-autohand"><input type="checkbox" data-m3ahf="1" checked={auto} onChange={(e) => set(E.setHand(S().doc.scene, id, (q) => ({ ...q, auto: e.target.checked })), e.target.checked ? "Auto Hand Flip on" : "Auto Hand Flip off")} />Auto Hand Flip <i className="dim">(default on)</i></label>
    <p className="dim spr-note">Follows the wrist in the 3D pose: palm toward the camera → <b>Palm</b>, back of the hand toward it → <b>Back</b>, edge on → the angle's drawing. No keys: a sprite key or a Hands Facing key still wins.</p>
    {hands.map((p) => { const o = h.p?.[p.node] ?? {}; return <div key={p.node} className="m3-handrow" data-m3hp={p.label}>
      <h5>{p.label}</h5>
      <div className="ced-row"><span>Palm Facing</span><span className="ced-seg"><button className={o.back ? "" : "on"} data-m3pf="front" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "back", false), "Palm Facing: Front")}>Front (palm)</button><button className={o.back ? "on" : ""} data-m3pf="back" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "back", true), "Palm Facing: Back")}>Back</button></span></div>
      <div className="ced-row"><span>Hand Flip</span><span className="ced-seg"><button className={o.flip ? "" : "on"} data-m3hf="down" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "flip", false), "Hand Flip: fingers down")}>Fingers down</button><button className={o.flip ? "on" : ""} data-m3hf="up" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "flip", true), "Hand Flip: fingers up")}>Fingers up</button></span></div>
    </div>; })}
    <p className="dim spr-note">Palm Facing Back = this hand's Palm and Back drawings trade places (art drawn the other way). Fingers up = the drawing mirrored about the wrist for the whole motion.</p>
  </div>;
}
// Alt+S / Alt+H (S = the Star tool, H = Head Turn): the windows in Character and Animate
export const openSprite = () => wm.open("spr", false), openHandPose = () => wm.open("hpose", false);
for (const m of ["character", "animate"]) {
  register({ id: "spr." + m, label: "Sprite Editor (hands / feet drawings)", scope: m, defaults: ["Alt+S"], run: openSprite });
  register({ id: "hpose." + m, label: "Hand Pose Editor (sprite hands)", scope: m, defaults: ["Alt+H"], run: openHandPose });
}
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => { if (e.key === "Escape" && useSPR.getState().pickAngle !== null) useSPR.setState({ pickAngle: null }); });
