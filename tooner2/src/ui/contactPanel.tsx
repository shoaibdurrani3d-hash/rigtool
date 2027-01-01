// 🤝 Contact (Character and Animate mode): a hand or a foot of the picked character holds on to another character or to an object, from a
// frame to a frame (core/holds.ts). Ready choices for two people (shake hands, hand on the shoulder, hug...), or click the spot yourself.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { addHold, bonesSeen, EASE, holdPoint, holdsOf, holdWeight, pickHoldTarget, removeHold, setHold, type Hold } from "../core/holds";
import { ikChain, rigOf, type Bone } from "../core/rig";
import type { Id, Scene } from "../core/types";
import { workChar } from "./charMode";
import { wm } from "./editorWindows";
import { GuideButton } from "./guideView";
import { register } from "./shortcuts";
import { useApp } from "./store";
import { clientToWorld } from "./viewPos";

const S = () => useApp.getState();
export const useContact = create<{ other: Id | null; len: number; ease: number; pick: { char: Id; end: string } | null }>(() => ({ other: null, len: 36, ease: EASE, pick: null }));
const chars = (s: Scene, not: Id) => Object.keys(s.nodes).filter((id) => id !== not && !!rigOf(s.nodes[id]) && s.nodes[id].visible !== false);
const ends = (s: Scene, id: Id): Bone[] => { const r = rigOf(s.nodes[id]); return r ? r.bones.filter((b) => (b.role === "hand" || b.role === "foot") && !!ikChain(r, b.id)) : []; };
const mid = (q: { h: [number, number]; t: [number, number] }): [number, number] => [(q.h[0] + q.t[0]) / 2, (q.h[1] + q.t[1]) / 2], dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boneBy = (s: Scene, id: Id, role: string, side?: string) => rigOf(s.nodes[id])?.bones.find((b) => b.role === role && (side === undefined || b.side === side));
/** the hand of a character that is nearest to a point as it stands now (the one on the other person's side) */
export function nearHand(s: Scene, id: Id, to: [number, number], not?: string): Bone | null {
  const B = bonesSeen(s, id); if (!B) return null; let best: Bone | null = null, bd = Infinity;
  for (const b of ends(s, id)) { if (b.role !== "hand" || b.id === not) continue; const q = B.pts.get(b.id); if (!q) continue; const d = dist(mid(q), to); if (d < bd) { bd = d; best = b; } } return best;
}
const centre = (s: Scene, id: Id): [number, number] => { const B = bonesSeen(s, id), c = B && [...B.pts.values()]; if (!c?.length) return [0, 0]; const ch = rigOf(s.nodes[id])!.bones.find((b) => b.role === "spine" || b.id === "chest"), q = (ch && B!.pts.get(ch.id)) ?? c[0]; return mid(q); };
const nameOf = (s: Scene, id: Id, bone?: string) => { const n = s.nodes[id]; if (!n) return "(gone)"; const b = bone ? rigOf(n)?.bones.find((q) => q.id === bone) : undefined; return b ? `${n.name}: ${b.name}` : n.name; };
export type Ready = "shake" | "shoulder" | "waist" | "hug" | "hands2";
export const READY: [Ready, string, string, string][] = [["shake", "🤝", "Shake hands", "The two near hands meet half way. Also for a high five or for holding hands: the motion brings the arms up, the hold keeps the hands together"], ["hands2", "👐", "Both hands", "Both pairs of hands meet: a dance, a pull, a greeting with two hands"], ["shoulder", "✋", "Hand on the shoulder", "The near hand lies on the other one's near shoulder"], ["waist", "🫱", "Hand on the waist", "The near hand lies on the other one's hip"], ["hug", "🫂", "Hug", "Both arms of both people go round the other one's back. Put the two close together first"]];
/** the holds of a ready choice between two characters as they stand at this frame (nothing written) */
export function readyHolds(s: Scene, a: Id, b: Id, what: Ready, f0: number, len: number, ease: number): Omit<Hold, "id">[] {
  const ca = centre(s, a), cb = centre(s, b), ha = nearHand(s, a, cb), hb = nearHand(s, b, ca), base = { f0, f1: f0 + Math.max(1, len), ease }, out: Omit<Hold, "id">[] = []; if (!ha || !hb) return out;
  const ha2 = nearHand(s, a, cb, ha.id), hb2 = nearHand(s, b, ca, hb.id), side = (x: Bone) => x.side, spine = (id: Id) => boneBy(s, id, "spine") ?? rigOf(s.nodes[id])!.bones.find((q) => q.id === "chest"), hips = (id: Id) => rigOf(s.nodes[id])!.bones.find((q) => !q.parent);
  if (what === "shake") out.push({ ...base, char: a, end: ha.id, to: b, bone: hb.id, meet: 1, name: "Shake hands" });
  if (what === "hands2") { out.push({ ...base, char: a, end: ha.id, to: b, bone: hb.id, meet: 1, name: "Hands" }); if (ha2 && hb2) out.push({ ...base, char: a, end: ha2.id, to: b, bone: hb2.id, meet: 1, name: "Hands" }); }
  if (what === "shoulder") { const u = boneBy(s, b, "upperArm", side(hb)); if (u) out.push({ ...base, char: a, end: ha.id, to: b, bone: u.id, at: 0.05, name: "Hand on the shoulder" }); }
  if (what === "waist") { const h = hips(b); if (h) out.push({ ...base, char: a, end: ha.id, to: b, bone: h.id, at: 0.6, name: "Hand on the waist" }); }
  if (what === "hug") for (const [me, you, h1, h2] of [[a, b, ha, ha2], [b, a, hb, hb2]] as const) { const sp = spine(you); if (!sp) continue; out.push({ ...base, char: me, end: h1.id, to: you, bone: sp.id, at: 0.75, name: "Hug" }); if (h2) out.push({ ...base, char: me, end: h2.id, to: you, bone: sp.id, at: 0.35, name: "Hug" }); }
  return out;
}
const put = (s: Scene, label: string, key?: string) => S().setScene(s, label, key ?? null);
// how far the hand is from where it should be, now (0 = on it): the arm may be too short
function miss(s: Scene, h: Hold): number | null { const q = bonesSeen(s, h.char)?.pts.get(h.end), T = holdPoint(s, h); if (!q || !T) return null; if (h.meet && h.bone) { const o = bonesSeen(s, h.to)?.pts.get(h.bone); return o ? dist(mid(q), mid(o)) : null; } return dist(mid(q), T); }

export function ContactPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), u = useContact(), char = workChar(sc), [say, setSay] = useState("");
  // click the spot on the canvas: the next press there picks what the hand holds on to (Esc = no)
  useEffect(() => { if (!u.pick) return; const P = u.pick, down = (e: PointerEvent) => { const vp = document.querySelector(".t2-viewport"); if (!vp || !vp.contains(e.target as Node)) return; e.preventDefault(); e.stopPropagation();
      const s = S().doc.scene, [wx, wy] = clientToWorld(e.clientX, e.clientY), z = S().view.zoom, t = pickHoldTarget(s, wx, wy, P.char, 14 / z), st = useContact.getState(), base = { char: P.char, end: P.end, f0: S().frame, f1: S().frame + st.len, ease: st.ease };
      let h: Omit<Hold, "id"> | null = t ? { ...base, ...t, name: "Holds on" } : null;
      if (!h) { const hit = (window as unknown as { __t2?: { pickAtClient: (x: number, y: number) => Id[] } }).__t2?.pickAtClient(e.clientX, e.clientY)?.[0]; let top = hit; while (top && s.nodes[top]?.parent) top = s.nodes[top].parent!; if (top && top !== P.char && s.nodes[top]) { const W = clientToWorld(e.clientX, e.clientY), n = s.nodes[top]; h = { ...base, to: top, dx: Math.round(W[0] - n.t.x), dy: Math.round(W[1] - n.t.y), name: "Holds on" }; } }
      useContact.setState({ pick: null }); if (!h) { setSay("Nothing there to hold on to: click a part of another character, or an object"); return; }
      const r = addHold(s, h); put(r.scene, "Contact: holds on"); setSay(`${nameOf(s, P.char, P.end)} holds on to ${nameOf(s, h.to, h.bone)}, frames ${h.f0} - ${h.f1}`); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") useContact.setState({ pick: null }); };
    window.addEventListener("pointerdown", down, true); window.addEventListener("keydown", key, true); document.body.classList.add("t2-picking"); return () => { window.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true); document.body.classList.remove("t2-picking"); }; }, [u.pick]);
  if (!char) return <div className="pp ctc"><p className="ced-p">Pick a character first.</p></div>;
  const others = chars(sc, char), other = u.other && others.includes(u.other) ? u.other : others[0] ?? null, mine = holdsOf(sc).filter((h) => h.char === char || h.to === char), E = ends(sc, char);
  const ready = (w: Ready) => { if (!other) return; const l = readyHolds(sc, char, other, w, frame, u.len, u.ease); if (!l.length) { setSay("These two have no hands with an arm to bend"); return; } let s = sc; for (const h of l) s = addHold(s, h).scene; put(s, "Contact: " + READY.find((q) => q[0] === w)![2]); const far = holdsOf(S().doc.scene).slice(-l.length).map((h) => miss(S().doc.scene, h) ?? 0); setSay(Math.max(...far) > 8 ? "Their arms do not reach: move the two closer together (or turn them toward each other), the hands then meet" : `${READY.find((q) => q[0] === w)![2]}: frames ${frame} - ${frame + u.len}. Play it`); };
  return <div className="pp ctc" data-contact>
    <div className="row pp-head"><b>{sc.nodes[char].name}</b><span className="dim">from frame {frame}</span><span className="spr-gap" /><GuideButton id="an-contact" /></div>
    <div className="ced-row"><span>With</span>{others.length ? <select className="ctc-other" value={other ?? ""} onChange={(e) => useContact.setState({ other: e.target.value })}>{others.map((id) => <option key={id} value={id}>{sc.nodes[id].name}</option>)}</select> : <span className="dim">no other character here yet: only objects (click the spot)</span>}</div>
    <div className="ced-row"><span>For</span><input type="number" className="ctc-len" min={1} max={9999} value={u.len} onChange={(e) => useContact.setState({ len: Math.max(1, Math.round(+e.target.value || 1)) })} /><span className="dim">frames</span></div>
    <div className="ced-row" title="How many frames the hand takes to get there, and to let go again"><span>Ease</span><input type="number" className="ctc-ease" min={0} max={60} value={u.ease} onChange={(e) => useContact.setState({ ease: Math.max(0, Math.round(+e.target.value || 0)) })} /><span className="dim">frames to get there and to let go</span></div>
    {other ? <div className="ctc-ready">{READY.map(([k, ic, l, t]) => <button key={k} data-ctc={k} title={t} onClick={() => ready(k)}><i>{ic}</i>{l}</button>)}</div> : null}
    <h5>Or click the spot</h5>
    <div className="row wrap">{E.map((b) => <button key={b.id} className={"mini" + (u.pick?.end === b.id ? " on" : "")} data-ctcpick={b.id} title={`Then click on the canvas: a part of another character (its hand, shoulder, knee…) or an object. ${b.name} holds on to it from frame ${frame}`} onClick={() => useContact.setState({ pick: u.pick?.end === b.id ? null : { char, end: b.id } })}>📍 {b.name}</button>)}</div>
    {u.pick ? <p className="note ctc-note">Now click on the canvas what {sc.nodes[char].name} holds on to. Esc = no.</p> : say ? <p className="dim ctc-note">{say}</p> : null}
    <h5>Holds {mine.length ? <span className="dim">{mine.length}</span> : null}</h5>
    {mine.length ? mine.map((h) => { const w = holdWeight(h, frame), far = w >= 1 ? miss(sc, h) : null, ed = (p: Partial<Hold>, l: string) => put(setHold(S().doc.scene, h.id, p), "Contact: " + l, "ctc:" + h.id + l);
      return <div key={h.id} className={"ctc-hold" + (w > 0 ? " on" : "")} data-hold={h.id}>
        <div className="row"><b title={h.name}>{nameOf(sc, h.char, h.end)}</b><span className="dim">{h.meet ? "meets" : "on"}</span><b>{nameOf(sc, h.to, h.bone)}</b><span className="spr-gap" /><button className="mini" title="Go to its first frame" onClick={() => S().setFrame(h.f0)}>⇤</button><button className="mini ctc-del" title="Take this hold away" onClick={() => put(removeHold(S().doc.scene, h.id), "Contact: let go")}>✕</button></div>
        <div className="row"><span className="dim">from</span><input type="number" data-hf="f0" value={h.f0} onChange={(e) => ed({ f0: Math.max(0, Math.min(h.f1, Math.round(+e.target.value || 0))) }, "from")} /><button className="mini" title="Starts at the playhead" onClick={() => ed({ f0: Math.min(frame, h.f1) }, "from")}>◆</button><span className="dim">to</span><input type="number" data-hf="f1" value={h.f1} onChange={(e) => ed({ f1: Math.max(h.f0, Math.round(+e.target.value || 0)) }, "to")} /><button className="mini" title="Lets go at the playhead" onClick={() => ed({ f1: Math.max(frame, h.f0) }, "to")}>◆</button><span className="dim" title="Frames to get there and to let go">ease</span><input type="number" data-hf="ease" min={0} max={60} value={h.ease ?? EASE} onChange={(e) => ed({ ease: Math.max(0, Math.round(+e.target.value || 0)) }, "ease")} /></div>
        {h.bone && rigOf(sc.nodes[h.to]) ? <div className="row"><label className="chk" title="Off: only this hand goes to the other one. On: the other one's part comes to meet it half way (its arm reaches too)"><input type="checkbox" checked={!!h.meet} disabled={!ikChain(rigOf(sc.nodes[h.to])!, h.bone)} onChange={(e) => ed({ meet: e.target.checked ? 1 : undefined }, "meet")} /><span>Meet half way</span></label>{!h.meet ? <label className="ctc-at" title="Where along that part: its start .. its tip"><span className="dim">where</span><input type="range" min={0} max={1} step={0.05} value={h.at ?? 0.5} onChange={(e) => ed({ at: +e.target.value }, "where")} /></label> : null}</div> : null}
        {far !== null && far > 8 ? <p className="note ctc-far">The arm does not reach ({Math.round(far)} too short here): move the two closer.</p> : null}
      </div>; }) : <p className="ced-p">None yet. A hold keeps a hand where you put it while both bodies move: play a motion on each of the two, then add the hold for the frames where they touch.</p>}
  </div>;
}
for (const m of ["character", "animate"]) register({ id: "contact." + m, label: "Contact: a hand holds on to another character or an object", scope: m, defaults: ["Alt+H"], run: () => wm.open("contact", false) });
