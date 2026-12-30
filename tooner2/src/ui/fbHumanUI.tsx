// 3D-B UI (mockup docs/mockups/mockups-3db.html): the 🦴 Bone Editor's 🧍 Human body section (Human bones from layer names, ✋ Edit
// End Effector + Auto, the 3D skeleton map, 📷 Create Custom Rig GUI, 🎥 3D Motion…), the 🎥 3D Motion window for free-bone characters
// (a motion from our 3D library / your BVH and FBX files -> ONE clip on the character, LINKED: while the window is linked to it, every
// setting changes that clip live) and the 🤸 Motion Key Editor's 📷 Rig GUI (the character's picture with a dot per joint).
import { useEffect, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import type { Id } from "../core/types";
import { applyPose } from "../core/anim";
import { charMod } from "../core/boneChar";
import { fbDef } from "../core/freeBones";
import { autoEE, eeOf, HSLOT_NAME, HSLOTS, humanBones, mapOf, missingSlots, motionReady, setEE, setMapSlot } from "../core/fbHuman";
import { bakeFbClip, rebakeFbClip } from "../core/fbMotion";
import { M3_DEFAULT, type M3Opts, type M3Source } from "../core/motion3d";
import { toLib3D } from "../core/lib3d";
import { mclipsOf, mend, putMClips, removeMClip, type MClip } from "../core/motionClips";
import { settleClips } from "../core/motionClipOps";
import { charThumb } from "../core/myChars";
import { affApply, worldAff } from "../core/geom";
import { loadLib, loadMine } from "./motion3dPanel";
import { recordedOf } from "../core/recorded";
import { selectBone, targetOf, useBoneEd } from "./boneEditor";
import { wm } from "./editorWindows";
import { GuideButton } from "./guideView";
import { register } from "./shortcuts";
import type { LibAnim } from "../core/motionLib";

const S = () => useApp.getState();
const BE = () => useBoneEd.getState();
const FB_DEFAULT: M3Opts = { ...M3_DEFAULT, proj: 0, loops: 1, blend: 0, turnWith: false, zOn: false, root: true, footContact: true };
type Pick = { ref: string; name: string; src: M3Source };
export const useFb3 = create<{ pick: Pick | null; o: M3Opts; clip: string | null; q: string; tab: "lib" | "mine" }>(() => ({ pick: null, o: { ...FB_DEFAULT }, clip: null, q: "", tab: "lib" }));
const F3 = () => useFb3.getState();

// ---- the 🧍 Human body section (🦴 Bone Editor, a bone character) ----
export function HumanBody({ target }: { target: Id }) {
  const sc = useApp((s) => s.doc.scene), be = useBoneEd(), m = charMod(sc, target), def = m ? fbDef(m.p) : null, map = mapOf(sc, target, m), ee = m ? eeOf(m.p) : [], miss = missingSlots(map), [open, setOpen] = useState(true), [mapOpen, setMapOpen] = useState(false);
  const make = () => { const r = humanBones(S().doc.scene, target); if (!r.made) { S().say("🧍 No layer name says what it is (arm, leg, body, head, hand, foot…): rename the layers, or add the bones by hand"); return; }
    S().setScene(r.scene, "Human bones"); BE().set({ mode: "edit", sel: null }); S().say(`🧍 ${r.made} bones in one body from the layers ${r.layers.join(", ")}${r.unknown.length ? ` · kept as they were: ${r.unknown.join(", ")}` : ""} · ✋ hands, feet and head are end effectors`); };
  const auto = () => { if (!m || !def) return; const ids = autoEE(def.bones, map); S().setScene(setEE(S().doc.scene, m.id, ids), "Auto end effectors"); S().say(`✋ ${ids.length} end effectors: ${ids.map((id) => def.bones.find((b) => b.id === id)?.n).join(", ")}`); };
  return <div className="fbh" data-fbh-sec>
    <div className="cta-barwrap"><button className="cta-bar" onClick={() => setOpen(!open)}><span>{open ? "−" : "+"}</span>🧍 Human body</button><GuideButton id="fb-human" /></div>
    {open ? <div className="cta-grid">
      <button className="cta-wide pri" data-fbh="bones" title="Bones placed by the layer names and joined into one body: arm -> upper arm + forearm, leg -> thigh + shin, body -> hip + chest, head -> neck + head, hand / foot -> one bone. The bones of these layers are replaced" onClick={make}>🧍 Human bones from layer names</button>
      <button className={be.mode === "ee" ? "on" : ""} data-fbh="ee" title="Click bones on the canvas: an end effector (red ring) is an IK handle - dragging it pulls its limb - and can be locked. Right-click = done" onClick={() => BE().set({ mode: BE().mode === "ee" ? "edit" : "ee" })}>✋ Edit End Effector</button>
      <button data-fbh="eeauto" disabled={!def?.bones.length} title="Hands, feet and head" onClick={auto}>Auto</button>
      <p className="cta-wide dim fbh-state">{ee.length} end effector{ee.length === 1 ? "" : "s"} · {HSLOTS.length - miss.length} / {HSLOTS.length} bones mapped · {motionReady(map) ? <b className="ok">ready for 3D motion</b> : "3D motion needs the hip and both legs"}</p>
      <button className="cta-wide" data-fbh="map" onClick={() => setMapOpen(!mapOpen)}>{mapOpen ? "▾" : "▸"} 🦴 Map to the 3D skeleton</button>
      {mapOpen && def ? <div className="cta-wide fbh-map">{HSLOTS.map((sl) => <label key={sl} className="prop"><span>{HSLOT_NAME[sl]}</span>
        <select data-fbslot={sl} value={map[sl] ?? ""} onChange={(e) => S().setScene(setMapSlot(S().doc.scene, target, sl, e.target.value), "3D skeleton map")}><option value="">— none</option>{def.bones.map((b) => <option key={b.id} value={b.id}>{b.n}{b.l ? ` (${sc.nodes[b.l]?.name ?? ""})` : ""}</option>)}</select>
        <i className={map[sl] ? "ok" : "no"}>{map[sl] ? "✓" : "–"}</i></label>)}</div> : null}
      <button className="cta-wide" data-fbh="gui" disabled={!def?.bones.length} title="A picture of the character at rest with a dot on every joint: the dummy in its 🤸 Motion Key Editor" onClick={() => makeRigGui(target)}>📷 Create Custom Rig GUI</button>
      <button className="cta-wide pri" data-fbh="m3" disabled={!motionReady(map)} title={motionReady(map) ? "Our 3D motions and your BVH / FBX files on this character" : "First: 🧍 Human bones (or map the hip and both legs)"} onClick={() => openFb3d(target)}>🎥 3D Motion…</button>
    </div> : null}
  </div>;
}

// ---- 📷 Custom Rig GUI: the picture + a dot per joint (in the picture's own 0..1 space) ----
export interface RigGui { svg: string; dots: Record<string, [number, number]> }
export function makeRigGui(target: Id) {
  const s = S().doc.scene, m = charMod(s, target); if (!m) return; const def = fbDef(m.p), svg = charThumb(s, target), vb = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(svg); if (!vb) return;
  const [x0, y0, w] = [+vb[1], +vb[2], +vb[3]], W = worldAff(s, s.nodes[target], false), dots: Record<string, [number, number]> = {};
  for (const b of def.bones) { const p = affApply(W, b.t[0], b.t[1]); dots[b.id] = [Math.round(((p[0] - x0) / w) * 1000) / 1000, Math.round(((p[1] - y0) / w) * 1000) / 1000]; }
  const gui: RigGui = { svg, dots };
  S().setScene({ ...s, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, gui: JSON.stringify(gui) } } : q)) }, "Create Custom Rig GUI");
  S().say("📷 Custom Rig GUI made: it is the dummy in the 🤸 Motion Key Editor (click a dot = that bone)"); wm.open("fpose", false);
}
export const rigGuiOf = (p: Record<string, unknown> | undefined): RigGui | null => { const v = p?.gui; if (typeof v !== "string" || !v) return null; try { return JSON.parse(v) as RigGui; } catch { return null; } };
export function RigGuiView({ target }: { target: Id }) {
  const sc = useApp((s) => s.doc.scene), be = useBoneEd(), m = charMod(sc, target), gui = m ? rigGuiOf(m.p) : null; if (!m) return null; const def = fbDef(m.p), ee = eeOf(m.p);
  if (!gui) return <div className="mk-gui none"><button className="mini" data-mkgui="make" disabled={!def.bones.length} onClick={() => makeRigGui(target)}>📷 Create Custom Rig GUI</button><span className="dim"> a picture of the character as the dummy here</span></div>;
  const url = "data:image/svg+xml;utf8," + encodeURIComponent(gui.svg.replace('width="100" height="100"', 'width="220" height="220"'));
  return <div className="mk-gui" data-mkgui>
    <div className="mk-guipic"><img src={url} alt="" draggable={false} />
      {def.bones.map((b) => { const d = gui.dots[b.id]; if (!d) return null; const lk = be.locks.includes(b.id);
        return <button key={b.id} className={"mk-dot" + (ee.includes(b.id) ? " ee" : "") + (be.sel === b.id ? " on" : "") + (lk ? " lk" : "")} data-mkdot={b.id} style={{ left: `${d[0] * 100}%`, top: `${d[1] * 100}%` }} title={`${b.n}${ee.includes(b.id) ? " · end effector (Ctrl+click = lock)" : ""}`}
          onClick={(e) => { if ((e.ctrlKey || e.metaKey) && ee.includes(b.id)) { BE().set({ locks: lk ? BE().locks.filter((q) => q !== b.id) : [...BE().locks, b.id] }); return; } selectBone(S().doc.scene, target, b.id); }} />; })}
    </div>
    <div className="row"><button className="mini" data-mkgui="retake" onClick={() => makeRigGui(target)}>⟳ Retake picture</button><span className="dim">click a dot = the bone · red = end effector (Ctrl+click = 🔒)</span></div>
  </div>;
}

// ---- 🎥 3D Motion for free-bone characters ----
export function openFb3d(target: Id, clipId?: string) {
  S().select([target]); const c = clipId ? mclipsOf(S().doc.scene).find((q) => q.id === clipId) : undefined;
  if (c) useFb3.setState({ clip: c.id, o: { ...FB_DEFAULT, ...(c.o ?? {}) } }); else useFb3.setState({ clip: null });
  if (c && c.src.kind !== "collect" && c.src.kind !== "my") void sourceOf(c).then((src) => { if (src) useFb3.setState({ pick: { ref: c.src.kind === "lib" ? c.src.id : "bvh:" + (c.src as { id: string }).id, name: c.name, src } }); });
  wm.open("fb3d", false);
}
async function sourceOf(c: MClip): Promise<M3Source | null> {
  if (c.src.kind === "lib") { const L = await loadLib(), id = c.src.id, a = toLib3D(L.lib).anims.find((q) => q.id === id) ?? L.lib.anims.find((q) => q.id === id); return a ? { kind: "lib", anim: a } : null; }
  if (c.src.kind === "bvh") { await loadLib(); const id = c.src.id, b = recordedOf(id) ?? loadMine().find((q) => q.id === id); return b ? { kind: "bvh", clip: b } : null; }
  return null;
}
const refOf = (p: Pick) => (p.src.kind === "lib" ? { kind: "lib" as const, id: p.src.anim.id, d3: true } : { kind: "bvh" as const, id: p.src.clip.id, name: p.src.clip.name });
// the linked clip made / made again from the pick + settings (one undo step while dragging a slider: the same key)
function relink(target: Id, key?: string) {
  const st = F3(), p = st.pick; if (!p) return; const s0 = S().doc.scene, c = st.clip ? mclipsOf(s0).find((q) => q.id === st.clip && q.char === target) : null;
  if (c) { const next = rebakeFbClip(s0, { ...c, src: refOf(p), name: p.name }, st.o, p.src); if (next === s0) { S().say("This motion could not be put on the character"); return; } S().setScene(applyPose(next, S().frame), "3D motion: " + p.name, key ?? null, true); return; }
  const n = bakeFbClip(s0, target, p.src, refOf(p), st.o, S().frame, p.name); if (!n) { S().say("🎥 The character needs the hip and both legs mapped (🦴 Bone Editor › 🧍 Human bones)"); return; }
  const next = settleClips(putMClips(s0, [...mclipsOf(s0), n]), target); S().setScene(applyPose(next, S().frame), "3D motion: " + p.name, null, true); useFb3.setState({ clip: n.id });
  S().say(`🎥 "${p.name}" on ${s0.nodes[target]?.name}: one clip on its 🎥 Motion row (frames ${n.at} - ${mend(n) - 1}), linked - change the settings here, ✓ Done when it is right`);
}
let tmr = 0; const later = (target: Id) => { clearTimeout(tmr); tmr = window.setTimeout(() => relink(target, "fb3d:" + target), 120); };
const DRAWN: [number, string][] = [[0, "Front 0"], [45, "Front Side 45"], [-45, "Front Side -45"], [90, "Side 90"], [-90, "Side -90"], [180, "Back 180"]];
export function Fb3dPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), st = useFb3(), [lib, setLib] = useState<LibAnim[]>([]);
  useEffect(() => { void loadLib().then((L) => setLib(toLib3D(L.lib).anims)); }, []);
  const target = targetOf(sc, sel[0]), m = target ? charMod(sc, target) : null, map = target ? mapOf(sc, target, m) : {}, linked = st.clip ? mclipsOf(sc).find((q) => q.id === st.clip) : null;
  if (!target || !m) return <div className="fb3d"><p className="ced-p">Select a free-bone character (Animate › 🦴 Bone Editor › Make Bone Character).</p></div>;
  if (!motionReady(map)) return <div className="fb3d"><p className="ced-p">{sc.nodes[target]?.name}: 3D motion needs the hip and both legs mapped to the 3D skeleton.</p><button className="pri" data-fb3="human" onClick={() => { const r = humanBones(S().doc.scene, target); if (r.made) S().setScene(r.scene, "Human bones"); else S().say("No layer name says what it is: rename the layers (arm_L, leg_R, body, head…)"); }}>🧍 Human bones from layer names</button></div>;
  const setO = (p: Partial<M3Opts>) => { useFb3.setState({ o: { ...F3().o, ...p } }); if (F3().clip) later(target); };
  const pickIt = (p: Pick) => { useFb3.setState({ pick: p, o: { ...F3().o, loops: 1 } }); relink(target); };      // a new motion starts at 1 loop (the last one's Loops was kept)
  const q = st.q.trim().toLowerCase(), mine = loadMine(), shown = st.tab === "lib" ? lib.filter((a) => !q || (a.n + " " + a.cat).toLowerCase().includes(q)).slice(0, 80) : [];
  const o = st.o;
  return <div className="fb3d" data-fb3d={target}>
    <p className="dim">{sc.nodes[target]?.name} · {linked ? <b className="ok">🔗 linked to "{linked.name}" (frames {linked.at} - {mend(linked) - 1})</b> : "pick a motion: it becomes one clip at the playhead"}</p>
    <div className="ced-seg fb3-tabs"><button className={st.tab === "lib" ? "on" : ""} data-fb3tab="lib" onClick={() => useFb3.setState({ tab: "lib" })}>Our 3D library</button><button className={st.tab === "mine" ? "on" : ""} data-fb3tab="mine" onClick={() => useFb3.setState({ tab: "mine" })}>Imported (BVH / FBX) {mine.length}</button></div>
    {st.tab === "lib" ? <input className="m3-search fb3-q" placeholder="Search: walk, kneel, wave…" value={st.q} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => useFb3.setState({ q: e.target.value })} /> : null}
    <div className="fb3-list">{st.tab === "lib" ? shown.map((a) => <button key={a.id} data-fb3m={a.id} className={st.pick?.ref === a.id ? "on" : ""} onClick={() => pickIt({ ref: a.id, name: a.n, src: { kind: "lib", anim: a } })}>{a.own ? "★ " : ""}{a.n}<em>{a.cat} · {a.len} f</em></button>)
      : mine.length ? mine.map((c) => <button key={c.id} data-fb3m={"bvh:" + c.id} className={st.pick?.ref === "bvh:" + c.id ? "on" : ""} onClick={() => pickIt({ ref: "bvh:" + c.id, name: c.name, src: { kind: "bvh", clip: c } })}>{c.name}<em>{c.from === "fbx" ? "FBX" : "BVH"} · {c.n} f</em></button>) : <p className="dim">Import files in Character › Pose › Animation 3D (📂 FBX / BVH file).</p>}</div>
    <h4 className="mc-h"><GuideButton id="fb-3d" />Projection <span className="ced-h-note">he is drawn from one angle</span></h4>
    <div className="fb3-drawn">{DRAWN.map(([v, l]) => <button key={v} data-fb3drawn={v} className={Math.round(o.proj) === v ? "on" : ""} onClick={() => setO({ proj: v })}>{l}</button>)}</div>
    <div className="ced-row"><span>Projection</span><input type="range" className="fb3-proj" min={-180} max={180} value={Math.round(o.proj)} onChange={(e) => setO({ proj: +e.target.value })} /><span className="dim">{Math.round(o.proj)}°</span></div>
    <label className="ced-check"><input type="checkbox" className="fb3-flip" checked={o.flip} onChange={(e) => setO({ flip: e.target.checked })} /> Flip Body (left / right swapped)</label>
    <label className="ced-check"><input type="checkbox" className="fb3-root" checked={o.root} onChange={(e) => setO({ root: e.target.checked })} /> Root Motion (he travels; off = on the spot)</label>
    <label className="ced-check"><input type="checkbox" className="fb3-foot" checked={o.footContact} onChange={(e) => setO({ footContact: e.target.checked })} /> Foot Contact (planted feet do not slide)</label>
    <div className="ced-row"><span>Ground offset</span><input type="range" className="fb3-ground" min={-30} max={30} value={o.ground} onChange={(e) => setO({ ground: +e.target.value })} /><span className="dim">{o.ground} %</span></div>
    <div className="ced-row"><span>Body lean</span><input type="range" className="fb3-lean" min={-30} max={30} value={o.tDeg ?? 0} onChange={(e) => setO({ tDeg: +e.target.value })} /><span className="dim">{o.tDeg ?? 0}°</span></div>
    <div className="ced-row"><span>Speed %</span><input type="range" className="fb3-speed" min={25} max={300} value={Math.round(o.speed * 100)} onChange={(e) => setO({ speed: +e.target.value / 100 })} /><span className="dim">{Math.round(o.speed * 100)}</span><span>Loops</span><input type="number" className="num fb3-loops" min={1} max={20} value={o.loops} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setO({ loops: Math.max(1, Math.round(+e.target.value || 1)) })} /></div>
    <div className="row wrap">{linked ? <><button className="pri" data-fb3="done" onClick={() => { useFb3.setState({ clip: null }); S().say(`✓ "${linked.name}" stays on the 🎥 Motion row (move / loop / speed / blend it there; keys on a bone's row add on top)`); }}>✓ Done</button>
      <button className="danger" data-fb3="remove" onClick={() => { S().setScene(applyPose(settleClips(removeMClip(S().doc.scene, linked.id), target), S().frame), "Remove 3D motion"); useFb3.setState({ clip: null }); }}>✕ Remove</button></>
      : <button className="pri" data-fb3="apply" disabled={!st.pick} onClick={() => relink(target)}>Apply to Timeline</button>}</div>
    <p className="dim">{linked ? "Linked: every setting here changes the clip live. Double-click the clip on the 🎥 Motion row to link it again." : "Unlinked: picking a motion puts a NEW clip at the playhead."} All 3D-4 clip tools work on it (move, loop, speed, Blend in, Break, Flatten, Collect, ★ Save).</p>
  </div>;
}
for (const md of ["animate"]) register({ id: "fb3d." + md, label: "3D Motion for free-bone characters", scope: md, defaults: [], run: () => { const t = targetOf(S().doc.scene, S().selection[0]); if (t) openFb3d(t); else wm.open("fb3d", false); } });
