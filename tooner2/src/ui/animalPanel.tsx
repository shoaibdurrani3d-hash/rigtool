// 🐾 Animals (Character and Animate mode): the ready animals (core/animals.ts) and what they do (core/animalMoves.ts). Click an animal: it
// stands on the canvas. Click a move: it goes on the animal's Motion row after the last one (or at the playhead); the clip can be moved,
// looped, sped up and cut like any motion clip. ⇄ turns the animal round, from the playhead on when it already has moves.
import { useMemo } from "react";
import { create } from "zustand";
import { addAnimal, animalOf, ANIMALS } from "../core/animals";
import { addAnimalMove, movesFor, nextMoveAt, turnAnimal } from "../core/animalMoves";
import { addBird, birdOf, BIRDS } from "../core/birds";
import { addCritter, critterOf, CRITTERS } from "../core/critters";
import { svgOf } from "../core/bodyMaker/host";
import { emptyScene } from "../core/doc";
import { mclipsOf, mend, putMClips } from "../core/motionClips";
import { applyRigs, rigOf } from "../core/rig";
import type { Id } from "../core/types";
import { viewOnChars } from "./actions";
import { workChar } from "./charMode";
import { wm } from "./editorWindows";
import { GuideButton } from "./guideView";
import { commitClips, useMC } from "./motionClipUI";
import { register } from "./shortcuts";
import { useApp } from "./store";

const S = () => useApp.getState();
export const useAnimals = create<{ where: "end" | "here"; loops: number | null; speed: number }>(() => ({ where: "end", loops: null, speed: 1 }));
const pics = new Map<string, string>();
/** an animal's picture (for its tile) */
export function animalPic(id: string): string {
  let u = pics.get(id); if (u) return u; const sp = ANIMALS.find((q) => q.id === id), bd = BIRDS.find((q) => q.id === id), cr = CRITTERS.find((q) => q.id === id);
  if (cr) { const w = cr.len * (cr.k === "insect" ? 2.1 : 1.35), h = cr.k === "insect" ? cr.h! + (cr.wing ? cr.wing[1] * 1.15 : cr.len * 0.5) + 8 : cr.depth * 4; u = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-w / 2} ${-h} ${w} ${h + 6}">${svgOf(() => { const r = addCritter(emptyScene(), id, 0, 0)!; return [applyRigs(r.scene), r.id]; })}</svg>`); pics.set(id, u); return u; }
  const w = sp ? sp.len + sp.neck[0] + sp.head[1] + sp.tail[1] + 90 : bd!.len * 2 + bd!.tail[0] + 40, h = sp ? sp.h + sp.neck[0] + 70 : bd!.len + bd!.leg[0] + bd!.head * 2 + 30, x0 = sp ? -w / 2 - sp.tail[1] * 0.25 : -w / 2 - bd!.tail[0] * 0.3;
  const svg = svgOf(() => { const r = (sp ? addAnimal(emptyScene(), id, 0, 0) : addBird(emptyScene(), id, 0, 0))!; return [applyRigs(r.scene), r.id]; });
  u = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${-h} ${w} ${h + 8}">${svg}</svg>`); pics.set(id, u); return u;
}
const spot = (): [number, number] => { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 280, s0.frame.h * 0.86]; };
/** a ready animal onto the canvas (picked, and shown) */
export function putAnimal(id: string): Id | null {
  const s = S().doc.scene, [x, y] = spot(), k = Math.max(0.5, s.frame.h / 1080) * 1.5, r = addAnimal(s, id, x, y, k) ?? addBird(s, id, x, y, k) ?? addCritter(s, id, x, y, k); if (!r) return null;
  S().setScene(r.scene, "Add " + r.scene.nodes[r.id].name); S().select([r.id]); viewOnChars(); S().say(`${r.scene.nodes[r.id].name} is on the canvas. 🐾 Animals: click a move (${movesFor(r.scene, r.id).slice(0, 3).map((m) => m.n).join(", ")}…)`); return r.id;
}
/** a move onto the picked animal's Motion row */
export function playMove(char: Id, move: string): boolean {
  const u = useAnimals.getState(), s = S().doc.scene, r = addAnimalMove(s, char, move, u.where === "here" ? S().frame : nextMoveAt(s, char), { ...(u.loops ? { loops: u.loops } : {}), speed: u.speed }); if (!r) { S().say("Pick an animal first (🐾 Animals has them)"); return false; }
  commitClips(r.scene, char, r.clip.name); useMC.setState({ sel: r.clip.id }); if (!S().timeline) useApp.setState({ timeline: true }); S().setFrame(r.clip.at); return true;
}
export function AnimalPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), u = useAnimals(), char = workChar(sc), sp = animalOf(sc, char) ?? birdOf(sc, char) ?? critterOf(sc, char), moves = movesFor(sc, char), groups = useMemo(() => ([["Animals", ANIMALS], ["Birds", BIRDS], ["Insects", CRITTERS.filter((c) => c.k === "insect")], ["Fish and snake", CRITTERS.filter((c) => c.k !== "insect")]] as [string, { id: string; n: string; icon: string }[]][]).map(([t, l]) => [t, l.map((a) => ({ a, pic: animalPic(a.id) }))] as const), []);
  const clips = char && sp ? mclipsOf(sc, char).slice().sort((a, b) => a.at - b.at) : [];
  return <div className="pp ani" data-animals>
    <div className="row pp-head"><b>🐾 Animals</b><span className="dim" style={{ marginLeft: 8 }}>{sp ? sc.nodes[char!].name : "click one: it stands on the canvas"}</span><span className="spr-gap" /><GuideButton id="ch-animals" /></div>
    {sp && char ? <>
      <h5>What it does <span className="dim">click = onto its Motion row</span></h5>
      <div className="ani-moves">{moves.map((m) => <button key={m.id} data-amove={m.id} title={m.note} onClick={() => playMove(char, m.id)}><i>{m.icon}</i><em>{m.n}</em></button>)}</div>
      <div className="row wrap"><span className="ced-seg ani-where"><button className={u.where === "end" ? "on" : ""} title="The next move goes after the last one" onClick={() => useAnimals.setState({ where: "end" })}>After the last</button><button className={u.where === "here" ? "on" : ""} title="The next move starts at the playhead" onClick={() => useAnimals.setState({ where: "here" })}>At the playhead</button></span>
        <span className="dim">loops</span><input type="number" className="ani-loops" min={1} max={200} placeholder="auto" value={u.loops ?? ""} onChange={(e) => useAnimals.setState({ loops: e.target.value ? Math.max(1, Math.round(+e.target.value)) : null })} onKeyDown={(e) => e.stopPropagation()} />
        <span className="dim">speed</span><input type="number" className="ani-speed" min={0.2} max={4} step={0.1} value={u.speed} onChange={(e) => useAnimals.setState({ speed: Math.max(0.2, Math.min(4, +e.target.value || 1)) })} onKeyDown={(e) => e.stopPropagation()} /></div>
      <div className="row"><button className="ani-turn" title="The animal looks the other way. With moves on it: from the playhead on, so it can walk there and back" onClick={() => { S().setScene(turnAnimal(S().doc.scene, char, clips.length ? S().frame : undefined), "Turn the animal round", null, true); }}>⇄ Turn round{clips.length ? " (from the playhead)" : ""}</button></div>
      <h5>Its moves</h5>
      {clips.length ? <div className="act-row">{clips.map((c, i) => <div key={c.id} className={"act-beat" + (frame >= c.at && frame < mend(c) ? " on" : "")} data-aclip={c.id}><div className="row"><i style={{ marginRight: 6 }}>{i + 1}</i><b title={`frames ${c.at} - ${mend(c) - 1}`} onClick={() => { S().setFrame(c.at); useMC.setState({ sel: c.id }); }}>{c.name}</b><span className="dim" style={{ marginLeft: 8 }}>{c.at} – {mend(c) - 1}</span><span className="spr-gap" /><button className="mini ani-del" title="Take this move off" onClick={() => commitClips(putMClips(S().doc.scene, mclipsOf(S().doc.scene).filter((q) => q.id !== c.id)), char, "Animal: take a move off")}>✕</button></div></div>)}</div>
        : <p className="ced-p">{moves.some((m) => m.id === "takeoff") ? "None yet. Click Take off, then Fly, then Land: it goes up, flies the way it looks and comes down. Play." : `None yet. Click ${moves[1]?.n ?? "a move"}, then another one: they play one after the other. Play.`}</p>}
    </> : <p className="ced-p">Pick an animal on the canvas (or add one below) to see what it can do.</p>}
    {groups.map(([t, l]) => <div key={t}><h5>{t}</h5><div className="lib-grid ani-grid">{l.map(({ a, pic }) => <button key={a.id} className="lib-item" data-animal={a.id} title={`${a.n}: on its own bones; every editor works on it`} onClick={() => putAnimal(a.id)}><img src={pic} alt="" draggable={false} /><span>{a.icon} {a.n}</span></button>)}</div></div>)}
  </div>;
}
for (const m of ["character", "animate"]) register({ id: "animals." + m, label: "Animals: ready animals and their moves", scope: m, defaults: ["Alt+N"], run: () => wm.open("animals", false) });
