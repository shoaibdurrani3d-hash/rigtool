// 🌀 Spring · ▦ FFD on a character that is already animated (owner 2026-12-31): the whole body, or the parts that are picked. One window:
// who (whole body / picked parts), a look, how strong; then ▦ a grid to bend the same thing by hand (the FFD Editor). Core: partSpring.ts.
import type { Id, Scene } from "../core/types";
import { newAnim } from "../core/anim";
import { charOf, partOf, rigOf } from "../core/rig";
import { MODK } from "../core/anim";
import { SPR_LOOKS, dropSpring, hairOf, itemFor, putFfd, putSpring, springItems, stateOf, stopSpring, type SprItem, type SprSet } from "../core/partSpring";
import { setFfdP } from "../core/ffdScene";
import { parseKeys } from "../core/ffd";
import { useApp } from "./store";
import { workChar } from "./charMode";
import { wm } from "./editorWindows";
import { register } from "./shortcuts";
import { useSpr } from "./springState";
import { useFfdEd } from "./ffdEditor";

const S = () => useApp.getState();
const uniq = (L: (SprItem | null)[]) => { const m = new Map<string, SprItem>(); for (const q of L) if (q) m.set(q.id, q); return [...m.values()]; };
/** the character and the picked things of it */
export function sprPick(sc: Scene, sel: Id[]): { char: Id; items: SprItem[]; ids: Id[] } | null {
  const c = sel.map((id) => charOf(sc, id)).find(Boolean)?.id ?? workChar(sc) ?? Object.keys(sc.nodes).find((q) => rigOf(sc.nodes[q])); if (!c) return null; const u = useSpr.getState(), hair = hairOf(sc, c), inHair = (q: Id | null) => { for (let n = q ? sc.nodes[q] : undefined; n && n.id !== c; n = n.parent ? sc.nodes[n.parent] : undefined!) if (hair.includes(n.id)) return true; return false; };
  if (u.pick) { const L = springItems(sc, c).filter((q) => u.pick!.includes(q.id)); return { char: c, items: L, ids: L.flatMap((q) => (q.kind === "grid" ? [q.target!] : q.parts)) }; }
  const ids = sel.filter((id) => id !== c && charOf(sc, id)?.id === c).map((id) => (hair.length && !hair.includes(id) && u.hit && partOf(sc, u.hit)?.id === id && inHair(u.hit) ? hair[0] : id)); return { char: c, ids, items: uniq(ids.map((id) => itemFor(sc, c, id))) };
}
const withAnim = (s: Scene): Scene => (s.anim ? s : { ...s, anim: newAnim() });
const put = (s: Scene, label: string, key?: string) => S().setScene(s, label, key ?? null, true);
export const openSpring = (whole?: boolean) => { if (whole !== undefined) useSpr.setState({ whole }); wm.open("sprffd"); };
/** ▦: a grid on the picked part(s) or the whole body, and the FFD Editor on it */
export function openGrid(whole: boolean) {
  const sc = withAnim(S().doc.scene), P = sprPick(sc, S().selection); if (!P) { S().say("There is no character here yet"); return; } if (!whole && !P.ids.length) { S().say("Pick a part first (click it), or take the whole body"); return; }
  const parts = whole ? null : P.ids, had = (sc.mods ?? []).find((m) => m.type === "ffd" && !m.p.sprHold && (whole ? m.targets[0] === P.char : P.ids.length === 1 && (m.targets[0] === P.ids[0] || (P.items[0]?.id === "hair" && m.targets[0] === P.items[0].target)))), r = had ? { scene: sc, id: had.id, target: had.targets[0] } : putFfd(sc, P.char, parts); if (!r) return;
  if (!had) put(r.scene, whole ? "FFD: whole body" : "FFD: " + (r.scene.mods!.find((m) => m.id === r.id)!.name.replace(/^FFD /, ""))); S().select([r.target]); useFfdEd.getState().set({ layer: r.id, sel: [] }); S().setTool("ffd"); S().say("Drag the points of the grid, or pick a shape: a key at the playhead. The motion goes on underneath");
}
/** 🌀 in the bar beside a part: on at once, and the window to change it */
export function quickSpring() { const s = withAnim(S().doc.scene), P = sprPick(s, S().selection), u = useSpr.getState(); if (P?.items.length && !P.items.some((q) => stateOf(s, P.char, q, S().frame))) put(putSpring(s, P.char, P.items, { preset: u.preset, b: u.b, s: u.s, k: u.k }, u.here ? S().frame : 0), "Spring on " + P.items.map((q) => q.label.toLowerCase()).join(", ")); openSpring(false); }
export function SpringPart() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), frame = useApp((s) => s.frame), u = useSpr(), P = sprPick(sc, sel);
  if (!P) return <p className="ced-p">There is no character here yet: make one in Character › Create, then give it a motion.</p>;
  const { char } = P, whole = u.whole, all = springItems(sc, char), mine = whole ? all : P.items, list = whole ? mine.filter((q) => (u.off[q.id] === undefined ? q.grp !== "legs" : !u.off[q.id])) : mine, st = new Map(mine.map((q) => [q.id, stateOf(sc, char, q, frame)])), on = mine.filter((q) => st.get(q.id)), f0 = u.here ? frame : 0;
  const one = !whole && on[0] ? st.get(on[0].id)! : null, v: SprSet = one ? { preset: one.preset, b: one.b, s: one.s, k: one.k } : { preset: u.preset, b: u.b, s: u.s, k: u.k }, names = whole ? "the whole body" : !P.items.length ? "…" : P.items.map((q) => q.label.toLowerCase()).join(", ");
  const apply = (n: Partial<SprSet>, key?: string) => { const w = { ...v, ...n }; useSpr.setState(n); if (!on.length) return; const s = withAnim(S().doc.scene), t = (whole ? on : mine).filter((q) => st.get(q.id)); put(putSpring(s, char, t, w, S().frame, whole), "Spring: " + names, key); };
  const start = () => { const s = withAnim(S().doc.scene); put(putSpring(s, char, list, v, f0, whole), `Spring on ${names}${f0 ? ` from ${f0}` : ""}`); S().say(sc.anim?.mclips?.length || Object.keys(sc.anim?.tracks ?? {}).length ? "Spring is on: press Space to see it" : "Spring is on. It shows when the character moves: give it a motion"); };
  const layers = (sc.mods ?? []).filter((m) => m.type === "ffd" && !m.p.sprHold && charOf(sc, m.targets[0])?.id === char), sld = (k: "k" | "b" | "s", n: string, tip: string, x: number, set: (y: number) => void) => <label key={k} className="prop slider pp-sl" title={tip}><span>{n}</span><input type="range" data-spr={k} min={0} max={k === "k" ? 200 : 100} value={x} onChange={(e) => set(+e.target.value)} /><input type="number" className="num" value={x} onChange={(e) => { const y = parseFloat(e.target.value); if (Number.isFinite(y)) set(Math.max(0, Math.min(k === "k" ? 200 : 100, y))); }} /></label>;
  return <div className="pp sprp" data-sprp={whole ? "whole" : "parts"}>
    <div className="row pp-head"><b>{sc.nodes[char]?.name}</b></div>
    <div className="ced-seg"><button data-sprw="1" className={whole ? "on" : ""} onClick={() => useSpr.setState({ whole: true })}>Whole body</button><button data-sprw="0" className={whole ? "" : "on"} title="Click a part on the canvas or in the list (Shift + click = more parts, Ctrl + click = one shape)" onClick={() => useSpr.setState({ whole: false })}>{P.items.length ? "Picked: " + P.items.map((q) => q.label).join(", ") : "Picked parts"}</button></div>
    {whole ? null : <div className="pp-parts" data-sprchips>{all.map((q) => { const y = P.items.some((x) => x.id === q.id); return <button key={q.id} className={"mini" + (y ? " on" : "")} data-sprchip={q.id} onClick={() => { const cur = P.items.map((x) => x.id); useSpr.setState({ pick: y ? cur.filter((x) => x !== q.id) : [...cur, q.id] }); }}>{q.label}</button>; })}</div>}
    <h5>🌀 Spring: it lags behind the motion, swings past and settles</h5>
    <div className="spr-looks">{SPR_LOOKS.map((q) => <button key={q.id} data-sprlook={q.id} className={"mini" + (v.preset === q.id ? " on" : "")} title={q.note} onClick={() => apply({ preset: q.id, b: q.b, s: q.s, k: q.k })}>{q.name}</button>)}</div>
    {sld("k", "Strength", "How far it swings", Math.round(v.k * 100), (y) => apply({ k: y / 100 }, "spr-k"))}{sld("b", "Bounce", "How many times it swings back and forth before it rests", v.b, (y) => apply({ b: y }, "spr-b"))}{sld("s", "Speed", "Low = slow and heavy, high = quick and light", v.s, (y) => apply({ s: y }, "spr-s"))}
    {whole ? <div className="spr-list">{all.map((q) => { const z = st.get(q.id), tick = z ? z.on : !(u.off[q.id] ?? q.grp === "legs"); return <label key={q.id} className={"spr-it" + (z?.on ? " on" : "")} data-spri={q.id} title={q.kind === "bone" ? "Springs on its bones: it stays joined" : "Swings from where it is fixed"}><input type="checkbox" checked={tick} onChange={(e) => { const c = e.target.checked; useSpr.setState({ off: { ...u.off, [q.id]: !c } }); if (!on.length) return; const s = S().doc.scene; put(c ? putSpring(s, char, [q], v, f0, true) : f0 ? stopSpring(s, char, [q], f0) : dropSpring(s, char, [q]), `Spring ${q.label} ${c ? "on" : "off"}`); }} /><span>{q.label}</span><i>{z ? (z.on ? "on" : "off here") : ""}</i></label>; })}</div> : null}
    <div className="row"><label className="prop chk" title="Off = the whole motion. On = from the playhead on; the frames before stay as they are"><input type="checkbox" data-sprhere checked={u.here} onChange={(e) => useSpr.setState({ here: e.target.checked })} /><span>Only from this frame ({frame}) on</span></label></div>
    <div className="row"><button className="spr-go" data-sprgo disabled={!list.length} onClick={start}>🌀 Spring on {names}{f0 ? ` from ${f0}` : ""}</button>
      {on.length ? <><button className="mini" data-sprstop disabled={!on.some((q) => st.get(q.id)!.on)} title="From this frame on it moves without the spring" onClick={() => put(stopSpring(S().doc.scene, char, on, S().frame), `Spring ends at ${S().frame}`)}>■ End at {frame}</button><button className="mini" data-sproff onClick={() => put(dropSpring(S().doc.scene, char, on), "Spring off: " + names)}>✕ Take off</button></> : null}</div>
    <h5>▦ FFD: bend it by hand, on top of the motion</h5>
    <div className="row"><button className="spr-go" data-ffdgo disabled={!whole && !P.items.length} onClick={() => openGrid(whole)}>▦ Grid on {names}</button></div>
    {layers.map((m) => { const k = parseKeys(m.p.keys); return <div key={m.id} className="spr-ffd" data-ffdrow={m.id}><input type="checkbox" checked={m.on} title="On / off" onChange={(e) => put({ ...S().doc.scene, mods: S().doc.scene.mods!.map((q) => (q.id === m.id ? { ...q, on: e.target.checked } : q)) }, "FFD on / off")} /><button className="mini" title="Open it in the FFD Editor" onClick={() => { S().select([m.targets[0]]); useFfdEd.getState().set({ layer: m.id, sel: [] }); S().setTool("ffd"); }}>{m.name}</button><span className="dim">{k.length} key{k.length === 1 ? "" : "s"}</span><input type="range" min={0} max={200} title="How much" value={Math.round(Number(m.p.intensity ?? 1) * 100)} onChange={(e) => put(setFfdP(S().doc.scene, m.id, { intensity: +e.target.value / 100 }), "FFD amount", "ffd-am" + m.id)} /><button className="mini" title="Take it off" onClick={() => { const s = S().doc.scene, T = { ...(s.anim?.tracks ?? {}) }; delete T[MODK + m.id]; put({ ...s, mods: s.mods!.filter((q) => q.id !== m.id), ...(s.anim ? { anim: { ...s.anim, tracks: T } } : {}) }, "Take off " + m.name); }}>✕</button></div>; })}
  </div>;
}
for (const m of ["character", "animate"]) register({ id: "sprffd." + m, label: "Spring and FFD on the whole body or on picked parts", scope: m, defaults: ["Alt+W"], run: () => wm.open("sprffd", false) });
