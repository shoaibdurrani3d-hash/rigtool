// 3D-6 🤸 2D Motion Key Editor for rigged characters (mockup tests/browser/mockups-3d6-motionkey.html; Cartoon Animator's 2D Motion Key
// Editor): Image View (the character's own front picture, a dot per joint: click = pick; 🔒 beside the hands / feet = lock) or Hierarchy
// View (the bone tree; ▾ List / Hierarchy / Expand / Collapse), Constraints + End Effector Rotation (1) / Keep End Effector Angle (2) /
// Stretch Bone (3) / Keep Bend Direction (4), Reverse Joint Angle (5), Flip Hip, Set Key Options (Full Body / Selected Part) + Set Key /
// Reset / Reset All, the picked bone's values, ✎ Bone Display. With the window open every change on the canvas is a key at the playhead
// (inside a 🎥 clip: a fix on top of it), Ctrl + click a hand / foot = lock, hold E = move one bone on its own (mkeState / boneTool).
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { applyRigs, boneTip, drawnRig, effView, ikOn, isIkEnd, keepBendOn, limbOf, poseBones, restAt, reverseJoint, rigOf, setRig, twoAngles, viewSide, type Rig } from "../core/rig";
import { shapesOf } from "../core/myChars";
import { worldAff, affApply } from "../core/geom";
import { flipHip, keyLocks, locksAt, partBones, resetBones, setIk, toggleLock } from "../core/rigKeys";
import { inView, keyRigChanges, useBones } from "./boneTool";
import { mke } from "./mkeState";
import { GuideButton } from "./guideView";
import type { Id, Scene } from "../core/types";
import { register } from "./shortcuts";
import { wm } from "./editorWindows";

const S = () => useApp.getState();
export const useMKE = create<{ tab: "image" | "tree"; list: boolean; closed: string[]; opt: "full" | "part"; menu: boolean; disp: boolean; tick: number }>(() => ({ tab: "image", list: false, closed: [], opt: "full", menu: false, disp: false, tick: 0 }));
// the rigged character the editor works on: the picked bone's, else a selected one
export function mkeChar(s: Scene): Id | null {
  const b = useBones.getState().sel; if (b && rigOf(s.nodes[b.char])) return b.char;
  for (const id of S().selection) { let n = s.nodes[id]; while (n && !rigOf(n) && n.parent) n = s.nodes[n.parent]; if (n && rigOf(n)) return n.id; }
  return null;
}
// one undo step; the editor keys what it changed itself
const commit = (next: Scene, label: string) => S().setScene(next, label, null, true);
const keyChange = (before: Scene, after: Scene, char: Id, f = S().frame) => keyRigChanges(before, after, char, f, false);
// the character's front picture at rest + its joints in the same space (cached per character and skeleton)
const PIC = new Map<string, { vb: [number, number, number, number]; paths: { d: string; fill: string }[]; J: Record<string, { o: [number, number]; t: [number, number] }> }>();
function frontPic(s: Scene, id: Id) {
  const r = rigOf(s.nodes[id])!, key = id + "|" + r.bones.map((b) => b.id + b.parent).join() + "|" + r.parts.length; let p = PIC.get(key); if (p) return p;
  const rest: Rig = { ...r, view: 0, pose: {}, fw: {}, root: undefined, pins: undefined, mv: undefined, ls: undefined, fh: 0, z: {}, pitch: 0 };
  const sc = applyRigs(setRig(s, id, () => rest)), sh = shapesOf(sc, id), b = sh.box!, W = worldAff(sc, sc.nodes[id], false), M = poseBones(rest, 0), EV = effView(rest, 0), J: Record<string, { o: [number, number]; t: [number, number] }> = {};
  for (const bn of rest.bones) { const m = M.get(bn.id); if (!m) continue; const t = boneTip(m, restAt(bn, EV.get(bn.id)!.a).len); J[bn.id] = { o: affApply(W, m[4], m[5]) as [number, number], t: affApply(W, t[0], t[1]) as [number, number] }; }
  p = { vb: [b.x0 - 24, b.y0 - 12, b.x1 - b.x0 + 48, b.y1 - b.y0 + 40], paths: sh.paths.map((q) => ({ d: q.d, fill: q.fill })), J }; PIC.set(key, p); if (PIC.size > 12) PIC.delete(PIC.keys().next().value!); return p;
}
// ---- the operations (one undo each) ----
const pick = (char: Id, bone: string) => { useBones.getState().set({ sel: { char, bone }, multi: [bone] }); S().select([char]); };
export function lockEnd(char: Id, end: string) { const s = S().doc.scene, r = rigOf(s.nodes[char])!, was = !!r.pins?.[end]; commit(toggleLock(s, char, end, S().frame, true), (was ? "Unlock " : "Lock ") + (r.bones.find((b) => b.id === end)?.name ?? end)); }
export function setOpt(char: Id, k: "on" | "eeRot" | "keepAngle" | "stretch" | "keepBend", v: boolean) { commit(setIk(S().doc.scene, char, { [k]: v }), "Constraints: " + k + (v ? " on" : " off")); }
export function reverseSel(char: Id) {
  const s = S().doc.scene, b = useBones.getState().sel, r = rigOf(s.nodes[char]); if (!r || !b || b.char !== char || !limbOf(r, b.bone)) { S().say("Pick an arm or leg bone first (upper arm, forearm, hand, thigh, shin or foot)"); return; }
  const after = setRig(s, char, (q) => inView(q, b.bone, (vr, vid) => reverseJoint(vr, vid, viewSide(vr.view).a))); commit(keyChange(s, after, char), "Reverse Joint Angle"); S().say("The joint bends the other way; Keep Bend Direction keeps it that way");
}
export function flipHipNow(char: Id) { const s = S().doc.scene; commit(flipHip(s, char, S().frame), "Flip Hip"); S().say(`⇋ Flip Hip key at frame ${S().frame}: the body is mirrored from here on`); }
export function setKeyNow(char: Id) {
  const s = S().doc.scene, r = rigOf(s.nodes[char])!, f = S().frame, b = useBones.getState().sel, part = useMKE.getState().opt === "part" && b?.char === char ? partBones(r, b.bone) : null;
  let out = keyRigChanges(s, s, char, f, true, part ?? undefined); if (!part || part.some((id) => r.pins?.[id])) out = keyLocks(out, char, f);
  commit(out, part ? "Set Key (selected part)" : "Set Key (full body)"); S().say(`◆ ${part ? "The picked part" : "The whole body"} keyed at frame ${f}${locksAt(out, char, f).length ? " with its locks" : ""}`);
}
export function resetNow(char: Id, all: boolean) {
  const s = S().doc.scene, b = useBones.getState().sel; if (!all && (!b || b.char !== char)) { S().say("Pick a bone to reset (Reset All = every bone)"); return; }
  const after = resetBones(s, char, all ? null : [b!.bone]); commit(keyChange(s, after, char), all ? "Reset All" : "Reset");
}
function setVal(char: Id, bone: string, k: "pose" | "fw" | "mx" | "my" | "ls", v: number) {
  const s = S().doc.scene, after = setRig(s, char, (r) => k === "pose" ? { ...r, pose: { ...r.pose, [bone]: v } } : k === "fw" ? { ...r, fw: { ...(r.fw ?? {}), [bone]: v } } : k === "ls" ? { ...r, ls: { ...(r.ls ?? {}), [bone]: Math.max(0.2, v) } } : { ...r, mv: { ...(r.mv ?? {}), [bone]: k === "mx" ? [v, r.mv?.[bone]?.[1] ?? 0] : [r.mv?.[bone]?.[0] ?? 0, v] } });
  S().setScene(keyChange(s, after, char), "Motion Key Editor: " + k, "mke:" + bone + k, true);
}
// ---- keys: 1 - 5 while the window is open, E held = move a bone ----
function useKeys(char: Id | null) {
  useEffect(() => {
    const field = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); };
    const kd = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey && !e.altKey && !field(e)) { mke.eHeld = true; return; }
      if (!char || e.ctrlKey || e.metaKey || e.altKey || field(e) || !/^Digit[1-5]$/.test(e.code)) return;
      const r = rigOf(S().doc.scene.nodes[char]); if (!r) return; e.preventDefault(); e.stopImmediatePropagation();
      const n = +e.code.slice(5); if (n === 5) { reverseSel(char); return; }
      const k = (["eeRot", "keepAngle", "stretch", "keepBend"] as const)[n - 1], cur = k === "keepBend" ? keepBendOn(r) : !!r.ik?.[k]; setOpt(char, k, !cur);
    };
    const ku = (e: KeyboardEvent) => { if (e.key.toLowerCase() === "e") mke.eHeld = false; }, bl = () => { mke.eHeld = false; };
    window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true); window.addEventListener("blur", bl);
    return () => { window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true); window.removeEventListener("blur", bl); mke.eHeld = false; };
  }, [char]);
}
// ---- the window ----
export function RigKeyPanel() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame); useApp((s) => s.selection); const sel = useBones((b) => b.sel), st = useMKE();
  const char = mkeChar(scene); useKeys(char);
  const r = char ? rigOf(scene.nodes[char]) : null;
  const pic = useMemo(() => (char && r ? frontPic(scene, char) : null), [char, r?.bones, r?.parts]);      // eslint-disable-line react-hooks/exhaustive-deps
  const [, force] = useState(0);
  if (!char || !r || !pic) return <div className="mke-win"><p className="ced-p">Select a character (Character › Pose, or pick one of its bones on the canvas).</p></div>;
  const ends = r.bones.filter((b) => isIkEnd(r, b)).map((b) => b.id), picked = sel?.char === char ? sel.bone : null, pb = picked ? r.bones.find((b) => b.id === picked) : undefined, on = ikOn(r), two = twoAngles(r);
  const name = (id: string) => r.bones.find((b) => b.id === id)?.name ?? id, k = pic.vb[2] > 0 ? 256 / pic.vb[2] : 1;
  const dot = (id: string, p: [number, number], cls = "") => <circle key={id + cls} className={"mke-j " + cls} data-mkej={id} cx={p[0]} cy={p[1]} r={7 / k} onClick={() => pick(char, id)}><title>{name(id)}</title></circle>;
  const ck = (label: string, key: "eeRot" | "keepAngle" | "stretch" | "keepBend", hk: number) => { const v = key === "keepBend" ? keepBendOn(r) : !!r.ik?.[key];
    return <label className={"mke-ck" + (on ? "" : " dis")} data-mkeopt={key}><input type="checkbox" checked={v} disabled={!on} onChange={(e) => setOpt(char, key, e.target.checked)} />{label}<i>{hk}</i></label>; };
  const lockBtn = (e: string) => <button key={e} className={"mini mke-lk" + (r.pins?.[e] ? " on" : "")} data-mkelock={e} title={`${name(e)}: ${r.pins?.[e] ? "locked - click = unlock" : "click = lock it where it is"} (or Ctrl + click it on the canvas)`} disabled={!on} onClick={() => lockEnd(char, e)}>{r.pins?.[e] ? "🔒" : "🔓"} {name(e)}</button>;
  // the tree (Hierarchy) / list
  const kids = (p: string | null) => r.bones.filter((b) => (b.parent ?? null) === p);
  const row = (b: typeof r.bones[number], d: number): JSX.Element[] => { const open = !st.closed.includes(b.id), ch = kids(b.id);
    return [<div key={b.id} className={"mke-tr" + (picked === b.id ? " on" : "")} data-mketree={b.id} style={{ paddingLeft: 6 + (st.list ? 0 : d * 12) }} onClick={() => pick(char, b.id)}>
      {!st.list && ch.length ? <i className="mke-tw" onClick={(e) => { e.stopPropagation(); useMKE.setState({ closed: open ? [...st.closed, b.id] : st.closed.filter((q) => q !== b.id) }); }}>{open ? "▾" : "▸"}</i> : <i className="mke-tw" />}
      <span>{b.name}</span>{isIkEnd(r, b) ? <b className={"mke-tl" + (r.pins?.[b.id] ? " on" : "")} title="End Effector on / off (lock)" onClick={(e) => { e.stopPropagation(); lockEnd(char, b.id); }}>{r.pins?.[b.id] ? "🔒" : "🔓"}</b> : null}</div>,
      ...(st.list || open ? ch.flatMap((c) => row(c, d + 1)) : [])]; };
  const tree = st.list ? r.bones.map((b) => row(b, 0)[0]) : kids(null).flatMap((b) => row(b, 0));
  const D = mke.disp, sd = (p: Partial<typeof D>) => { mke.setDisp(p); force((x) => x + 1); (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(); };
  const L = locksAt(scene, char, frame), allLocked = ends.length > 0 && ends.every((e) => L.includes(e));
  return <div className="mke-win" data-mke={char}>
    <p className="dim mke-hint">Drag a bone to key the pose. Ctrl + click a hand / foot = lock it. Hold <b>E</b> = move one bone on its own.</p>
    <div className="row mke-top"><span className="ced-seg mke-tabs"><button className={st.tab === "image" ? "on" : ""} data-mketab="image" onClick={() => useMKE.setState({ tab: "image" })}>Image View</button><button className={st.tab === "tree" ? "on" : ""} data-mketab="tree" onClick={() => useMKE.setState({ tab: "tree" })}>Hierarchy View</button></span>
      <span className="mke-menuw"><button className="mini" data-mkeb="menu" title="Menu" onClick={() => useMKE.setState({ menu: !st.menu })}>▾</button>{st.menu ? <span className="mke-menu" onMouseLeave={() => useMKE.setState({ menu: false })}>
        <button data-mkem="list" onClick={() => useMKE.setState({ list: true, tab: "tree", menu: false })}>{st.list ? "✓ " : ""}List View</button><button data-mkem="tree" onClick={() => useMKE.setState({ list: false, tab: "tree", menu: false })}>{!st.list ? "✓ " : ""}Hierarchy</button>
        <button data-mkem="expand" onClick={() => useMKE.setState({ closed: [], tab: "tree", menu: false })}>Expand</button><button data-mkem="collapse" onClick={() => useMKE.setState({ closed: r.bones.filter((b) => b.parent).map((b) => b.id), tab: "tree", list: false, menu: false })}>Collapse</button></span> : null}</span>
      <button className="mini" data-mkeb="lay" title="⧉ Layer Editor (Alt+L): layer keys - a hand behind the back, which crossed arm is on top" onClick={() => wm.open("lay", false)}>⧉</button><button className="mini" data-mkeb="hpose" title="✋ Hand Pose Editor (Alt+H): Hands Facing, gestures, Flip Hand" onClick={() => wm.open("hpose", false)}>✋</button><button className={"mini" + (st.disp ? " on" : "")} data-mkeb="disp" title="Bone Display" onClick={() => useMKE.setState({ disp: !st.disp })}>✎</button><GuideButton id="ch-mke" /></div>
    {st.disp ? <div className="mke-disp" data-mke="disp"><label className="mke-ck"><input type="checkbox" checked={D.show} onChange={(e) => sd({ show: e.target.checked })} />Show Bone</label>
      <div className="ced-row"><span>Color</span><input type="color" value={D.color ?? "#ffd23f"} onChange={(e) => sd({ color: e.target.value })} /><button className="mini" onClick={() => sd({ color: null })}>By side</button></div>
      <div className="ced-row"><span>Size</span><input type="range" min={10} max={100} value={D.size} onChange={(e) => sd({ size: +e.target.value })} /><span className="dim">{D.size}</span></div>
      <div className="ced-row"><span>Opacity</span><input type="range" min={10} max={100} value={D.opacity} onChange={(e) => sd({ opacity: +e.target.value })} /><span className="dim">{D.opacity}</span></div></div> : null}
    <div className="mke-body">
      {st.tab === "image" ? <svg className="mke-img" data-mke="img" viewBox={pic.vb.join(" ")} width={256} height={Math.round(pic.vb[3] * k)}>
        <g opacity={0.5}>{pic.paths.map((q, i) => <path key={i} d={q.d} fill={q.fill} />)}</g>
        {Object.entries(pic.J).map(([id, j]) => dot(id, j.o, picked === id ? "sel" : ""))}
        {ends.map((e) => { const j = pic.J[e]; if (!j) return null; const lk = !!r.pins?.[e] && on, sx = j.t[0] < (pic.vb[0] + pic.vb[2] / 2) ? -1 : 1;
          return <g key={"e" + e}>{dot(e + ":t", j.t, lk ? (r.ik?.eeRot ? "mag" : "lk") : "")}<text className="mke-pl" data-mkepl={e} x={j.t[0] + sx * 22 / k} y={j.t[1] + (/ft|foot/i.test(e) ? 26 / k : 4 / k)} fontSize={16 / k} textAnchor="middle" onClick={() => lockEnd(char, e)}>{lk ? "🔒" : "🔓"}<title>{name(e)}_Lock</title></text></g>; })}
      </svg> : <div className="mke-tree" data-mke="tree">{tree}</div>}
      <div className="mke-opts">
        <label className="mke-ck big" data-mkeopt="on"><input type="checkbox" checked={on} onChange={(e) => setOpt(char, "on", e.target.checked)} /><b>Constraints</b></label>
        {ck("End Effector Rotation", "eeRot", 1)}{ck("Keep End Effector Angle", "keepAngle", 2)}{ck("Stretch Bone", "stretch", 3)}{ck("Keep Bend Direction", "keepBend", 4)}
        <button className="mke-btn" data-mkeb="reverse" disabled={!pb || !limbOf(r, pb.id)} title="Change the bending bone to the other direction (5)" onClick={() => reverseSel(char)}>Reverse Joint Angle <i>5</i></button>
        <button className={"mke-btn" + (r.fh ? " on" : "")} data-mkeb="flip" title="Mirror the body from the playhead (a Flip Hip key)" onClick={() => flipHipNow(char)}>⇋ Flip Hip{r.fh ? " (on)" : ""}</button>
        <h5>Set Key Options</h5>
        <span className="ced-seg mke-opt"><button className={st.opt === "full" ? "on" : ""} data-mkeset="full" onClick={() => useMKE.setState({ opt: "full" })}>Full Body</button><button className={st.opt === "part" ? "on" : ""} data-mkeset="part" onClick={() => useMKE.setState({ opt: "part" })}>Selected Part</button></span>
        <div className="row"><button className="pri mke-btn" data-mkeb="setkey" onClick={() => setKeyNow(char)}>◆ Set Key</button><button className="mke-btn" data-mkeb="reset" onClick={() => resetNow(char, false)}>↺ Reset</button></div>
        <button className="mke-btn" data-mkeb="resetall" onClick={() => resetNow(char, true)}>↺ Reset All</button>
        {pb ? <><h5>{pb.name}</h5>
          <div className="ced-row"><span>Side turn</span><input type="number" className="num" data-mkev="pose" step={1} value={Math.round((r.pose[pb.id] ?? 0) * 10) / 10} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setVal(char, pb.id, "pose", v); }} /></div>
          {two && pb.parent ? <div className="ced-row"><span>Fwd / back</span><input type="number" className="num" data-mkev="fw" step={1} value={Math.round((r.fw?.[pb.id] ?? 0) * 10) / 10} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setVal(char, pb.id, "fw", v); }} /></div> : null}
          <div className="ced-row"><span>Move</span><input type="number" className="num" data-mkev="mx" value={Math.round((r.mv?.[pb.id]?.[0] ?? 0) * 10) / 10} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setVal(char, pb.id, "mx", v); }} /><input type="number" className="num" data-mkev="my" value={Math.round((r.mv?.[pb.id]?.[1] ?? 0) * 10) / 10} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setVal(char, pb.id, "my", v); }} /></div>
          <div className="ced-row"><span>Stretch %</span><input type="number" className="num" data-mkev="ls" step={5} value={Math.round((r.ls?.[pb.id] ?? 1) * 100)} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setVal(char, pb.id, "ls", v / 100); }} /></div></> : <p className="dim">Pick a bone (a dot, the tree or the canvas) to see its values.</p>}
      </div></div>
    {on ? <div className="mke-locks">{ends.map(lockBtn)}</div> : <p className="dim">Constraints off: plain FK - each bone turns on its own, the locks do nothing.</p>}
    <p className="dim mke-foot">Frame {frame}: {allLocked ? "every hand / foot locked (a red key)" : L.length ? "locked: " + L.map(name).join(", ") + " (a grey key)" : "nothing locked"} · {drawnRig(r).view !== r.view ? "⇋ flipped here" : "not flipped"}</p>
  </div>;
}
// Shift+K (K plays / pauses in Tooner): the window in Character and Animate
export const openMKE = () => wm.open("mke", false);
for (const m of ["character", "animate"]) register({ id: "mke." + m, label: "2D Motion Key Editor (rigged characters)", scope: m, defaults: ["Shift+K"], run: openMKE });
