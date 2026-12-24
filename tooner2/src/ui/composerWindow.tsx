// 🧩 Composer window (Character › Characters › 🧩 Composer), Cartoon Animator's Actor Composer: the character on the left (every view),
// the parts of every other character on the right; click a part = it replaces that part here. Works on a copy; ✔ Apply puts it back on
// the same character (its place, poses, keys and motions stay), ➕ New character makes another one.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { applyPose } from "../core/anim";
import { atRest, openPart, packPart, PART_SLOTS, partsSvg, recolorSlot, slotColors, slotParts, slotsOf, swapParts, type PartSlot } from "../core/composer";
import { emptyScene } from "../core/doc";
import { packCharacter, placeCharacter } from "../core/myChars";
import { applyRigs, charOf, fitPart, rigOf, setRig } from "../core/rig";
import type { Id, Scene } from "../core/types";
import { GuideButton } from "./guideView";
import { loadMyChars, readMyChar, useMyChars } from "./myCharStore";
import { deleteMyPart, exportMyPart, importMyPart, loadMyParts, readMyPart, saveMyPart, useMyParts } from "./myPartStore";
import { useApp } from "./store";

const useComposer = create<{ open: boolean }>(() => ({ open: false }));
export const openComposer = () => useComposer.setState({ open: true });
const close = () => useComposer.setState({ open: false });
const S = () => useApp.getState();
type Src = { key: string; name: string; scene: Scene; id: Id };
type Work = { scene: Scene; id: Id };
const url = (t: string) => "data:image/svg+xml;utf8," + encodeURIComponent(t);
const VIEWS: [number, string][] = [[0, "Front"], [45, "3/4"], [90, "Side"], [135, "3/4 back"], [180, "Back"]];

// the ready-made characters, made once
let ready: Promise<Src[]> | null = null;
function readyMade(): Promise<Src[]> {
  return (ready ??= (async () => {
    const B = await import("../modes/baseChars"), out: Src[] = [];
    for (const q of B.BASE_CHARS) { const r = B.addBaseChar(emptyScene(), await B.loadBaseChar(q.id), 0, 0); out.push({ key: "r:" + q.id, name: q.name, scene: r.scene, id: r.id }); }
    const { importCharacter } = await import("../modes/character"), { attachRest } = await import("../core/charImport"), { autoFitPerson } = await import("./charEditor"), { BASE_CHARACTER_SVG } = await import("../data/baseCharacter");
    const b = importCharacter(emptyScene(), BASE_CHARACTER_SVG, "biped"); if (b.id) out.push({ key: "r:hoodie", name: "Hoodie guy", scene: attachRest(autoFitPerson(b.scene, b.id), b.id).scene, id: b.id });
    return out;
  })().catch((e) => { ready = null; throw e; }));
}
const picked = (): Id | null => { const s = S(); for (const q of s.selection) { const c = charOf(s.doc.scene, q); if (c) return c.id; } return null; };

export function ComposerWindow() { const open = useComposer((q) => q.open); return open ? <Composer /> : null; }
function Composer() {
  const start = useRef(picked()), [w, setW] = useState<Work | null>(null), [past, setPast] = useState<Work[]>([]), [next, setNext] = useState<Work[]>([]);
  const [src, setSrc] = useState<Src[]>([]), [slot, setSlot] = useState<PartSlot>("head"), [view, setView] = useState(0), [skin, setSkin] = useState(true), [msg, setMsg] = useState(""), [sure, setSure] = useState("");
  const mine = useMyChars((q) => q.list), parts = useMyParts((q) => q.list).filter((q) => q.slot === slot), drag = useRef("");
  useEffect(() => { let on = true; void (async () => {
    const sc = S().doc.scene, list: Src[] = Object.values(sc.nodes).filter((n) => rigOf(n) && n.id !== start.current).map((n) => ({ key: "s:" + n.id, name: n.name, scene: sc, id: n.id }));
    if (start.current && on) setW({ scene: sc, id: start.current });
    try { const r = await readyMade(); if (!on) return; if (!start.current) setW({ scene: r[0].scene, id: r[0].id }); list.push(...r); } catch (e) { if (on) setMsg(String((e as Error).message ?? e)); }
    await loadMyParts(); for (const c of await loadMyChars()) { const o = await readMyChar(c.id); if (!o) continue; const p = placeCharacter(emptyScene(), o, 0, 0); if (rigOf(p.scene.nodes[p.id])) list.push({ key: "m:" + c.id, name: c.name, scene: p.scene, id: p.id }); }
    if (on) setSrc(list.filter((q) => slotsOf(q.scene, q.id).length));
  })(); return () => { on = false; }; }, []);
  void mine;
  const put = (n: Work, tag = "") => { if (!w) return; if (!tag || drag.current !== tag) { setPast([...past.slice(-49), w]); setNext([]); } drag.current = tag; setW(n); };
  const undo = () => { if (!w || !past.length) return; drag.current = ""; setNext([w, ...next]); setW(past[past.length - 1]); setPast(past.slice(0, -1)); };
  const redo = () => { if (!w || !next.length) return; drag.current = ""; setPast([...past, w]); setW(next[0]); setNext(next.slice(1)); };
  const keys = useRef({ undo, redo }); keys.current = { undo, redo };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (document.querySelector(".guide-bg")) return; e.stopPropagation(); if (e.key === "Escape") close(); else if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); if (e.shiftKey || e.key.toLowerCase() === "y") keys.current.redo(); else keys.current.undo(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, []);
  // the pictures: the character in the 5 views (all in one size), and each source's part of this slot
  const pics = useMemo(() => { if (!w) return []; const r = atRest(w.scene, w.id), shots = VIEWS.map(([v]) => applyRigs(setRig(r, w.id, (q) => ({ ...q, view: v })))), bs = shots.map((s) => partsSvg(s, w.id).box).filter((b) => !!b);
    if (!bs.length) return []; const box = { x0: Math.min(...bs.map((b) => b!.x0)), y0: Math.min(...bs.map((b) => b!.y0)), x1: Math.max(...bs.map((b) => b!.x1)), y1: Math.max(...bs.map((b) => b!.y1)) }; return shots.map((s) => partsSvg(s, w.id, null, box).svg); }, [w]);
  const thumbs = useMemo(() => src.flatMap((q) => { const own = new Set(slotParts(q.scene, q.id, slot).map((p) => p.node)); if (!own.size) return []; const r = atRest(q.scene, q.id), kids = (r.nodes[q.id] as unknown as { children: Id[] }).children.filter((c) => own.has(c)); return [{ q, svg: partsSvg(r, q.id, kids).svg }]; }), [src, slot]);
  const colors = useMemo(() => (w ? slotColors(w.scene, w.id, slot).slice(0, 12) : []), [w, slot]);
  const have = w ? slotParts(w.scene, w.id, slot) : [], size = Math.round((have[0]?.fit?.s ?? 1) * 100), name = w?.scene.nodes[w.id]?.name ?? "";
  const label = PART_SLOTS.find((q) => q.id === slot)!.label, lo = label.toLowerCase();
  const take = (sc: Scene, id: Id, from: string) => { if (!w) return; const out = swapParts(w.scene, w.id, sc, id, slot, { skin }); if (out === w.scene) { setMsg("That part has no matching bone on this character"); return; } put({ scene: out, id: w.id }); setMsg(`${label} from ${from}`); };
  const all = (q: Src) => { if (!w) return; let s = w.scene; for (const k of PART_SLOTS) s = swapParts(s, w.id, q.scene, q.id, k.id, { skin }); put({ scene: s, id: w.id }); setMsg(`Every part from ${q.name}`); };
  const fail = (e: unknown) => setMsg((e as Error).message || String(e));
  const save = () => { if (!w) return; const p = packPart(w.scene, w.id, slot, `${name} ${lo}`); if (p) void saveMyPart(p).then(() => setMsg(`★ "${p.name}" is in My parts`)).catch(fail); };
  const apply = () => { if (!w || !start.current) return; S().setScene(applyPose(w.scene, S().frame), "Composer: " + name); S().select([w.id]); S().say(`Composer: ${name} has the new parts`); close(); };
  const fresh = () => { if (!w) return; const c = packCharacter(atRest(w.scene, w.id), w.id, name); if (!c) return; const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length;
    const p = placeCharacter(s0, c, s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85); S().setScene(applyPose(p.scene, S().frame), "Composer: new character"); S().select([p.id]); S().say("New character from the Composer"); close(); };
  return <div className="cmp-win" data-composer="1">
    <header><GuideButton id="ch-composer" /><b>🧩 Composer</b><span className="dim">{name}</span>
      <button data-cmp="undo" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)">↶</button><button data-cmp="redo" disabled={!next.length} onClick={redo} title="Redo (Ctrl+Y)">↷</button>
      <span className="cmp-msg">{msg}</span>
      <button data-cmp="new" disabled={!w} onClick={fresh}>➕ New character</button>{start.current ? <button className="pri" data-cmp="apply" disabled={!past.length} onClick={apply}>✔ Apply to {name}</button> : null}
      <button data-cmp="close" onClick={close} title="Close without changing anything (Esc)">✕</button></header>
    <main><div className="cmp-big">{pics.length ? <img src={url(pics[view])} alt={VIEWS[view][1]} /> : <span className="dim">Loading…</span>}</div>
      <div className="cmp-views">{VIEWS.map(([v, nm], i) => <button key={v} data-cmp-view={v} className={i === view ? "on" : ""} onClick={() => setView(i)}>{pics[i] ? <img src={url(pics[i])} alt="" /> : null}<span>{nm}</span></button>)}</div></main>
    <aside>
      <div className="cmp-tabs">{PART_SLOTS.map((q) => <button key={q.id} data-cmp-slot={q.id} className={q.id === slot ? "on" : ""} onClick={() => { setSlot(q.id); setSure(""); }}><i>{q.icon}</i>{q.label}</button>)}</div>
      <div className="cmp-scroll">
        <h5>This character's {lo}</h5>
        {have.length ? <><div className="cmp-cols">{colors.map((c, i) => <input key={i} type="color" data-cmp-col={i} value={c} title={`${c}: click to change this colour on the ${lo}`} onChange={(e) => w && put({ scene: recolorSlot(w.scene, w.id, slot, c, e.target.value), id: w.id }, `col${slot}${i}`)} onBlur={() => { drag.current = ""; }} />)}</div>
          <label className="cmp-size"><span>Size</span><input type="range" data-cmp="size" min={50} max={200} value={size} title="Bigger or smaller round its joint (double-click = 100)" onDoubleClick={() => w && put({ scene: applyRigs(have.reduce((s, p) => fitPart(s, w.id, p.node, { x: p.fit?.x ?? 0, y: p.fit?.y ?? 0, r: p.fit?.r ?? 0, s: 1 }), w.scene)), id: w.id })} onPointerUp={() => { drag.current = ""; }} onChange={(e) => w && put({ scene: applyRigs(have.reduce((s, p) => fitPart(s, w.id, p.node, { x: p.fit?.x ?? 0, y: p.fit?.y ?? 0, r: p.fit?.r ?? 0, s: +e.target.value / 100 }), w.scene)), id: w.id }, "size" + slot)} /><code>{size}</code></label>
          <button data-cmp="save" onClick={save} title="Keep this part, with its colours and every view, to use on any character">★ Save to My parts</button></> : <p className="dim">This character has no {lo} part of its own.</p>}
        <h5>Swap with</h5>
        <label className="cmp-chk"><input type="checkbox" data-cmp="skin" checked={skin} onChange={(e) => setSkin(e.target.checked)} />Match this character's skin colour</label>
        <div className="cmp-grid">{thumbs.map(({ q, svg }) => <div key={q.key} className="cmp-item"><button data-cmp-part={q.key} title={`Use ${q.name}'s ${lo}`} onClick={() => take(q.scene, q.id, q.name)}><img src={url(svg)} alt="" /><span>{q.name}</span></button><button className="cmp-all" data-cmp-all={q.key} title={`Take every part from ${q.name}`} onClick={() => all(q)}>All</button></div>)}</div>
        <h5>My parts <button className="mini" data-cmp="import" title="Read a part file (.t2part.json)" onClick={() => void importMyPart().then((p) => p && setMsg(`"${p.name}" is in My parts`)).catch(fail)}>Import…</button></h5>
        {parts.length ? <div className="cmp-grid">{parts.map((p) => <div key={p.id} className="cmp-item"><button data-cmp-mine={p.id} title={p.name} onClick={() => void readMyPart(p.id).then((o) => { if (!o) { setMsg("That part's file is missing - delete it from the list"); return; } const r = openPart(o, emptyScene()); take(r.scene, r.id, `My parts (${p.name})`); })}><img src={url(p.thumb)} alt="" /><span>{p.name}</span></button>
          <button className="cmp-all" title="Save this part as a file" onClick={() => void exportMyPart(p.id).then((f) => f && setMsg("Exported: " + f)).catch(fail)}>⬇</button><button className="cmp-del" title="Delete from My parts" onClick={() => { if (sure !== p.id) { setSure(p.id); return; } setSure(""); void deleteMyPart(p.id).catch(fail); }}>{sure === p.id ? "Sure?" : "🗑"}</button></div>)}</div> : <p className="dim">None saved for {lo} yet.</p>}
        <p className="dim">Your own art: ＋ New character… brings in an SVG character; its parts then show here.</p>
      </div>
    </aside>
  </div>;
}
