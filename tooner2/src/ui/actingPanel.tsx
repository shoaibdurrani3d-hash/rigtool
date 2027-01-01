// 🎭 Acting (Character and Animate mode): a row of poses with timing on the character's Motion layer (core/acting.ts). Pick how it gets
// into the next pose (smooth, snap, wind-up, overshoot, bounce, heavy), click a pose: it is added after the last one. Play.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { ACT_FRAMES, ACT_STYLES, actCurve, BEAT_DEF, beatClip, beatsOf, nextBeatAt, removeBeat, setBeat, type ActStyle, type BeatOpt } from "../core/acting";
import { toLib3D } from "../core/lib3d";
import { capturePose, type MyPose, type SRPose } from "../core/motionLib";
import { mclipsOf, mend, putMClips, type MClip } from "../core/motionClips";
import { rigOf } from "../core/rig";
import type { Id } from "../core/types";
import { workChar } from "./charMode";
import { wm } from "./editorWindows";
import { GuideButton } from "./guideView";
import { commitClips, useMC } from "./motionClipUI";
import { loadLib } from "./motion3dPanel";
import { usePresetList } from "./presetStore";
import { register } from "./shortcuts";
import { useApp } from "./store";

const S = () => useApp.getState();
type Pose = (SRPose | MyPose) & { id: string; n: string; cat: string };
export const useActing = create<{ style: ActStyle; move: number | null; hold: number; follow: boolean; drift: boolean; where: "end" | "here" }>(() => ({ style: "smooth", move: null, hold: BEAT_DEF.hold, follow: true, drift: true, where: "end" }));
const pic = (k: ActStyle) => { let d = ""; for (let i = 0; i <= 30; i++) { const u = i / 30, v = actCurve(k, u); d += (i ? " L " : "M ") + (2 + u * 40).toFixed(1) + " " + (20 - v * 14).toFixed(1); } return <svg width={44} height={26}><line x1={2} y1={6} x2={42} y2={6} stroke="#3a4150" /><line x1={2} y1={20} x2={42} y2={20} stroke="#3a4150" /><path d={d} fill="none" stroke="#ffd27a" strokeWidth={1.5} /></svg>; };
/** a pose goes on the row of a character: after its last clip, or at the playhead */
export function addBeat(char: Id, pose: Pose | MyPose, o: BeatOpt, where: "end" | "here"): MClip | null {
  const s = S().doc.scene, at = where === "here" ? S().frame : nextBeatAt(s, char), c = beatClip(s, char, pose as SRPose, o, at); if (!c) { S().say("This pose does not fit this character"); return null; }
  commitClips(putMClips(s, [...mclipsOf(s), c]), char, "Acting: " + ((pose as { n?: string }).n ?? "pose")); useMC.setState({ sel: c.id }); if (!S().timeline) useApp.setState({ timeline: true }); S().setFrame(mend(c) - 1); return c;
}
export function ActingPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), u = useActing(), char = workChar(sc), [data, setData] = useState<Awaited<ReturnType<typeof loadLib>> | null>(null), [q, setQ] = useState(""), [cat, setCat] = useState(""), [more, setMore] = useState(1), mine = usePresetList<MyPose>("pose");
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  if (!char || !rigOf(sc.nodes[char])) return <div className="pp act"><p className="ced-p">Pick a character first.</p></div>;
  const beats = beatsOf(sc, char), opt = (): BeatOpt => ({ style: u.style, move: u.move ?? ACT_FRAMES[u.style], hold: u.hold, follow: u.follow, drift: u.drift });
  const all: Pose[] = data ? [...mine.map((p) => ({ ...p.data, id: p.id, n: p.name, cat: "Mine" }) as Pose), ...(toLib3D(data.lib).poses as unknown as Pose[])] : [], cats = [...new Set(all.map((x) => x.cat))], ql = q.trim().toLowerCase(), shown = all.filter((x) => (!cat || x.cat === cat) && (!ql || (x.n + " " + x.cat).toLowerCase().includes(ql))), N = 36 * more;
  const now = () => { const r = rigOf(S().doc.scene.nodes[char]); if (!r) return; const p = { id: "now" + Date.now().toString(36), n: "As it is now", cat: "Mine", native: capturePose(r) } as unknown as MyPose; addBeat(char, p, opt(), u.where); };
  const ed = (c: MClip, p: Partial<BeatOpt>, l: string) => commitClips(setBeat(S().doc.scene, c.id, p), char, "Acting: " + l);
  return <div className="pp act" data-acting>
    <div className="row pp-head"><b>{sc.nodes[char].name}</b><span className="dim">{beats.length ? `${beats.length} beat${beats.length > 1 ? "s" : ""}, to frame ${mend(beats[beats.length - 1])}` : "no beats yet"}</span><span className="spr-gap" /><GuideButton id="an-acting" /></div>
    <h5>How it gets into the next pose</h5>
    <div className="act-styles">{ACT_STYLES.map(([k, l, t]) => <button key={k} data-act={k} className={u.style === k ? "on" : ""} title={t} onClick={() => useActing.setState({ style: k, move: null })}>{pic(k)}<em>{l}</em></button>)}</div>
    <div className="ced-row"><span>Takes</span><input type="number" className="act-move" min={1} max={200} value={u.move ?? ACT_FRAMES[u.style]} onChange={(e) => useActing.setState({ move: Math.max(1, Math.round(+e.target.value || 1)) })} /><span className="dim">frames, then holds</span><input type="number" className="act-hold" min={1} max={2000} value={u.hold} onChange={(e) => useActing.setState({ hold: Math.max(1, Math.round(+e.target.value || 1)) })} /><span className="dim">frames</span></div>
    <div className="row wrap"><label className="chk" title="Body and head start, then the upper arms, the forearms, the hands last: nothing moves as one stiff block"><input type="checkbox" className="act-follow" checked={u.follow} onChange={(e) => useActing.setState({ follow: e.target.checked })} /><span>Limbs follow</span></label>
      <label className="chk" title="While it holds, chest, head and arms keep moving a tiny bit: a held pose never freezes"><input type="checkbox" className="act-drift" checked={u.drift} onChange={(e) => useActing.setState({ drift: e.target.checked })} /><span>Moving hold</span></label>
      <span className="ced-seg act-where"><button className={u.where === "end" ? "on" : ""} title="The next pose goes after the last one of the row" onClick={() => useActing.setState({ where: "end" })}>After the last</button><button className={u.where === "here" ? "on" : ""} title="The next pose starts at the playhead" onClick={() => useActing.setState({ where: "here" })}>At the playhead</button></span></div>
    <h5>The row</h5>
    {beats.length ? <div className="act-row">{beats.map((c, i) => { const move = c.blendIn ?? 1, on = frame >= c.at && frame < mend(c);
      return <div key={c.id} className={"act-beat" + (on ? " on" : "")} data-beat={c.id}>
        <div className="row"><i>{i + 1}</i><b title={`frames ${c.at} - ${mend(c) - 1}`} onClick={() => { S().setFrame(mend(c) - 1); useMC.setState({ sel: c.id }); }}>{c.name}</b><span className="spr-gap" /><button className="mini act-del" title="Take this beat out: the ones after it close up" onClick={() => commitClips(removeBeat(S().doc.scene, c.id), char, "Acting: take a beat out")}>✕</button></div>
        <div className="row"><select data-bf="style" value={c.act} onChange={(e) => ed(c, { style: e.target.value as ActStyle }, "style")}>{ACT_STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><span className="dim">takes</span><input type="number" data-bf="move" min={1} value={move} onChange={(e) => ed(c, { move: Math.max(1, Math.round(+e.target.value || 1)) }, "takes")} /><span className="dim">holds</span><input type="number" data-bf="hold" min={1} value={Math.max(1, c.len - move)} onChange={(e) => ed(c, { hold: Math.max(1, Math.round(+e.target.value || 1)) }, "holds")} />
          <label className="chk" title="Limbs follow"><input type="checkbox" checked={!!c.follow} onChange={(e) => ed(c, { follow: e.target.checked }, "limbs follow")} /><span>follow</span></label><label className="chk" title="Moving hold"><input type="checkbox" checked={!!c.drift} onChange={(e) => ed(c, { drift: e.target.checked }, "moving hold")} /><span>drift</span></label></div>
      </div>; })}</div> : <p className="ced-p">Empty. Click a pose below: it is beat 1. Click another: the character goes from the first into the second, the way you picked above.</p>}
    <h5>Poses <span className="dim">click = the next beat</span></h5>
    <div className="row"><input className="act-search" placeholder="Search: wave, sit, point, think…" value={q} onChange={(e) => { setQ(e.target.value); setMore(1); }} onKeyDown={(e) => e.stopPropagation()} /><button className="mini act-now" title="The pose the character has right now becomes the next beat (pose it with the Pose tool first)" onClick={now}>＋ As it is now</button></div>
    <div className="m3-chips act-cats"><button className={!cat ? "on" : ""} onClick={() => setCat("")}>All</button>{cats.slice(0, 14).map((c) => <button key={c} className={cat === c ? "on" : ""} onClick={() => { setCat(c); setMore(1); }}>{c}</button>)}{cats.length > 14 ? <select value={cats.indexOf(cat) >= 14 ? cat : ""} onChange={(e) => { setCat(e.target.value); setMore(1); }}><option value="">More…</option>{cats.slice(14).map((c) => <option key={c} value={c}>{c}</option>)}</select> : null}</div>
    <div className="lib-grid act-grid">{!data ? <p className="dim">Loading the poses…</p> : shown.slice(0, N).map((x) => { const th = data.thumbs["p:" + x.id]; return <button key={x.id} data-actpose={x.id} className="lib-item" title={`${x.n} · ${x.cat}`} onClick={() => addBeat(char, x, opt(), u.where)}>{th ? <img src={"data:image/png;base64," + th} alt="" draggable={false} /> : <i className="lib-noimg">★</i>}<span>{x.n}</span></button>; })}</div>
    {shown.length > N ? <button className="mini" onClick={() => setMore(more + 1)}>Show more ({shown.length - N} left)</button> : null}
  </div>;
}
for (const m of ["character", "animate"]) register({ id: "acting." + m, label: "Acting: a row of poses with timing", scope: m, defaults: ["Alt+A"], run: () => wm.open("acting", false) });
