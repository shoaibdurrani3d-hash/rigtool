// 🧩 Composer window (Character › Characters › 🧩 Composer), the Cartoon Animator way made short: ① a face from the Face Creator, ② the
// clothes, hands and shoes from drawn characters, ③ colours. The character turns on the left, drawn by the app's own renderer. Works on a
// copy; ✔ Apply puts it back on the same character (its place, poses, keys and motions stay), ➕ New character makes another one.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { applyPose } from "../core/anim";
import { atRest, faceOf, isStick, openPart, packPart, partsSvg, putFace, recolorSlot, skinOf, slotColors, slotParts, slotsOf, swapParts, type PartSlot } from "../core/composer";
import { emptyScene } from "../core/doc";
import { CREATURE_STARTS, engine, HUMAN_STARTS, randomHuman, type FaceParams } from "../core/faceCreator";
import { packCharacter, placeCharacter } from "../core/myChars";
import { applyRigs, charOf, fitPart, rigOf, setRig } from "../core/rig";
import type { Id, Scene } from "../core/types";
import { drawChar, releaseCharPics, type Box } from "./charPics";
import { openFaceFor, useFaceCreator } from "./faceCreator";
import { GuideButton } from "./guideView";
import { loadMyChars, readMyChar } from "./myCharStore";
import { deleteMyPart, exportMyPart, importMyPart, loadMyParts, readMyPart, saveMyPart, useMyParts } from "./myPartStore";
import { useApp } from "./store";

const useComposer = create<{ open: boolean }>(() => ({ open: false }));
export const openComposer = () => useComposer.setState({ open: true });
const close = () => useComposer.setState({ open: false });
const S = () => useApp.getState();
type Work = { scene: Scene; id: Id };
type Src = Work & { key: string; name: string };
const url = (t: string) => "data:image/svg+xml;utf8," + encodeURIComponent(t);
const VIEWS: [number, string][] = [[0, "Front"], [45, "3/4"], [90, "Side"], [135, "3/4 back"], [180, "Back"]];
type Tab = "face" | "outfit" | "top" | "hands" | "legs" | "feet";
const TABS: { id: Tab; icon: string; label: string; slots: PartSlot[]; size?: boolean }[] = [
  { id: "face", icon: "🙂", label: "Face", slots: ["head"], size: true }, { id: "outfit", icon: "🧍", label: "Outfit", slots: ["body", "arms", "legs", "feet"] },
  { id: "top", icon: "👕", label: "Top", slots: ["body", "arms"] }, { id: "legs", icon: "👖", label: "Trousers", slots: ["legs"] },
  { id: "feet", icon: "👟", label: "Shoes", slots: ["feet"], size: true }, { id: "hands", icon: "✋", label: "Hands", slots: ["hands"], size: true },
];
const QUICK = ["#e74c3c", "#e67e22", "#f1c40f", "#27ae60", "#16a085", "#3498db", "#34495e", "#8e44ad", "#e84393", "#8d6e63", "#f5f5f5", "#2b2b2b"];

// the drawn characters the clothes come from, made once
let ready: Promise<Src[]> | null = null;
const readyMade = (): Promise<Src[]> => (ready ??= (async () => { const B = await import("../modes/baseChars"), out: Src[] = []; for (const q of B.BASE_CHARS) { const r = B.addBaseChar(emptyScene(), await B.loadBaseChar(q.id), 0, 0); out.push({ key: "r:" + q.id, name: q.name, scene: r.scene, id: r.id }); } return out; })().catch((e) => { ready = null; throw e; }));
const starts = [...HUMAN_STARTS.map((q) => ({ n: q.n, p: q.p, kind: "human" as const })), ...CREATURE_STARTS.map((q) => ({ n: q.n, p: q.p, kind: "creature" as const }))];
const fullFace = (p: FaceParams, kind: "human" | "creature"): FaceParams => ({ ...engine().defaults(), ...JSON.parse(JSON.stringify(p)), kind });
let facePics: string[] | null = null;
const startPics = (): string[] => (facePics ??= starts.map((q, i) => engine().render(fullFace(q.p, q.kind), { id: "cmpf" + i, w: 110, h: 121, vb: "-165 -250 330 360" }).svg.replace(/^<svg(?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg"')));
const picked = (): Id | null => { const s = S(); for (const q of s.selection) { const c = charOf(s.doc.scene, q); if (c) return c.id; } return null; };

function CharPic({ s, id, box, w, h, bg }: { s: Scene; id: Id; box: Box; w: number; h: number; bg?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let on = true; const c = ref.current; if (c) void drawChar(s, id, box, c, () => on, bg); return () => { on = false; }; }, [s, id, box, w, h, bg]);
  return <canvas ref={ref} width={w} height={h} />;
}
export function ComposerWindow() { const open = useComposer((q) => q.open); return open ? <Composer /> : null; }
function Composer() {
  const start = useRef(picked()), [w, setW] = useState<Work | null>(null), [past, setPast] = useState<Work[]>([]), [next, setNext] = useState<Work[]>([]);
  const [src, setSrc] = useState<Src[]>([]), [tab, setTab] = useState<Tab>("face"), [view, setView] = useState(0), [msg, setMsg] = useState(""), [sure, setSure] = useState(""), [busy, setBusy] = useState(true);
  const T = TABS.find((q) => q.id === tab)!, parts = useMyParts((q) => q.list).filter((q) => (q.tab ?? TABS.find((t) => t.slots[0] === q.slot && t.id !== "outfit")?.id) === tab), drag = useRef(""), cur = useRef<Work | null>(null), big = useRef<HTMLDivElement>(null), [size0, setSize0] = useState<[number, number]>([600, 600]); cur.current = w;
  const fail = (e: unknown) => { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); };
  useEffect(() => { let on = true; void (async () => {
    const sc = S().doc.scene, list: Src[] = Object.values(sc.nodes).filter((n) => rigOf(n) && n.id !== start.current && !isStick(sc, n.id)).map((n) => ({ key: "s:" + n.id, name: n.name, scene: sc, id: n.id }));
    if (start.current) setW({ scene: sc, id: start.current });
    try { const r = await readyMade(); if (!on) return;
      if (!start.current) { const s = putFace(r[0].scene, r[0].id, fullFace(HUMAN_STARTS[0].p, "human")); setW({ id: r[0].id, scene: { ...s, nodes: { ...s.nodes, [r[0].id]: { ...s.nodes[r[0].id], name: "New character" } } } }); }
      list.unshift(...r); } catch (e) { if (on) fail(e); }
    if (on) { setSrc([...list]); setBusy(false); }
    try { await loadMyParts(); for (const c of await loadMyChars()) { const o = await readMyChar(c.id); if (!on) return; if (!o) continue; const p = placeCharacter(emptyScene(), o, 0, 0); if (rigOf(p.scene.nodes[p.id])) list.push({ key: "m:" + c.id, name: c.name, scene: p.scene, id: p.id }); } if (on) setSrc([...list]); } catch (e) { if (on) fail(e); }
  })(); return () => { on = false; releaseCharPics(); }; }, []);
  useEffect(() => { const el = big.current; if (!el) return; const o = new ResizeObserver(() => { const k = 2; setSize0([Math.max(50, Math.round((el.clientWidth - 20) * k)), Math.max(50, Math.round((el.clientHeight - 20) * k))]); }); o.observe(el); return () => o.disconnect(); }, []);
  // every change: one undo step (a slider / colour drag = one step), an error leaves the character as it was
  const change = (f: (c: Work) => Scene, say = "", tag = "") => { const c = cur.current; if (!c) return; try { const sc = f(c); if (sc === c.scene) { if (!tag) setMsg("Nothing to change: this character has no matching part"); return; }
    if (!tag || drag.current !== tag) { setPast((p) => [...p.slice(-49), c]); setNext([]); } drag.current = tag; const n = { scene: sc, id: c.id }; cur.current = n; setW(n); if (say) setMsg(say); } catch (e) { fail(e); } };
  const undo = () => { if (!w || !past.length) return; drag.current = ""; setNext([w, ...next]); setW(past[past.length - 1]); setPast(past.slice(0, -1)); setMsg(""); };
  const redo = () => { if (!w || !next.length) return; drag.current = ""; setPast([...past, w]); setW(next[0]); setNext(next.slice(1)); setMsg(""); };
  const [leave, setLeave] = useState(false), quit = () => { if (past.length && !leave) { setLeave(true); setMsg("Your changes are not on the canvas yet: press ✕ again to close without them"); return; } close(); };
  const keys = useRef({ undo, redo, quit }); keys.current = { undo, redo, quit }; useEffect(() => { setLeave(false); }, [w]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (document.querySelector(".guide-bg") || useFaceCreator.getState().open) return; e.stopPropagation(); if (e.key === "Escape") keys.current.quit(); else if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); if (e.shiftKey || e.key.toLowerCase() === "y") keys.current.redo(); else keys.current.undo(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, []);
  // the character in the 5 views, all in one size
  const shots = useMemo(() => { if (!w) return null; const r = atRest(w.scene, w.id), l = VIEWS.map(([v]) => applyRigs(setRig(r, w.id, (q) => ({ ...q, view: v })))), b = l.map((s) => partsSvg(s, w.id).box).filter((q): q is Box => !!q); if (!b.length) return null;
    return { l, box: { x0: Math.min(...b.map((q) => q.x0)), y0: Math.min(...b.map((q) => q.y0)), x1: Math.max(...b.map((q) => q.x1)), y1: Math.max(...b.map((q) => q.y1)) } }; }, [w]);
  const thumbs = useMemo(() => (tab === "face" ? [] : src.flatMap((q) => { const own = new Set(T.slots.flatMap((k) => slotParts(q.scene, q.id, k)).map((p) => p.node)); if (!own.size) return []; const r = atRest(q.scene, q.id), kids = (r.nodes[q.id] as unknown as { children: Id[] }).children.filter((c) => own.has(c)); return [{ q, svg: partsSvg(r, q.id, kids).svg }]; })), [src, tab]);
  const skin = w ? skinOf(w.scene, w.id) : null, colors = useMemo(() => (w && tab !== "face" && tab !== "hands" ? [...new Set(T.slots.flatMap((k) => slotColors(w.scene, w.id, k)))].filter((c) => c !== skin).slice(0, 8) : []), [w, tab, skin]);
  const have = w ? T.slots.flatMap((k) => slotParts(w.scene, w.id, k)) : [], size = Math.round((have[0]?.fit?.s ?? 1) * 100), name = w?.scene.nodes[w.id]?.name ?? "", face = w ? faceOf(w.scene, w.id) : null, lo = T.label.toLowerCase();
  const wear = (sc: Scene, id: Id, slots: PartSlot[], from: string) => change((c) => slots.reduce((s, k) => swapParts(s, c.id, sc, id, k), c.scene), `${T.label} from ${from}`);
  const paint = (a: string, b: string, tag = "") => change((c) => T.slots.reduce((s, k) => recolorSlot(s, c.id, k, a, b), c.scene), "", tag);
  const resize = (v: number, tag = "") => change((c) => applyRigs(T.slots.flatMap((k) => slotParts(c.scene, c.id, k)).reduce((s, p) => fitPart(s, c.id, p.node, { x: p.fit?.x ?? 0, y: p.fit?.y ?? 0, r: p.fit?.r ?? 0, s: v / 100 }), c.scene)), "", tag);
  const wearFace = (P: FaceParams, n: string) => change((c) => putFace(c.scene, c.id, P), n);
  const openFace = () => openFaceFor(face, "✔ Use this face", (P) => wearFace(P, "Your face is on"));
  const save = () => { const c = cur.current; if (!c) return; const p = packPart(c.scene, c.id, T.slots, `${name} ${lo}`); if (p) void saveMyPart({ ...p, tab }).then(() => setMsg(`★ "${p.name}" is in My ${lo}`)).catch(fail); };
  const apply = () => { if (!w || !start.current) return; S().setScene(applyPose(w.scene, S().frame), "Composer: " + name); S().select([w.id]); S().say(`Composer: ${name} is changed`); close(); };
  const fresh = () => { if (!w) return; try { const nm = start.current ? name + " 2" : name, c = packCharacter(atRest(w.scene, w.id), w.id, nm); if (!c) return; const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length, p = placeCharacter(s0, c, s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85);
    S().setScene(applyPose({ ...p.scene, nodes: { ...p.scene.nodes, [p.id]: { ...p.scene.nodes[p.id], name: nm } } }, S().frame), "Composer: new character"); S().select([p.id]); S().say("New character from the Composer"); close(); } catch (e) { fail(e); } };
  const main = colors[0], stick = !!w && isStick(w.scene, w.id), paper = stick ? "#3a4a68" : undefined;      // a stick person is white lines: dark paper
  return <div className="cmp-win" data-composer="1">
    <header><GuideButton id="ch-composer" /><b>🧩 Composer</b><span className="cmp-mode"><button data-cmp-mode="slider" title="Sliders make the body in 5 views (12 start characters)" onClick={() => { if (past.length && !leave) { setLeave(true); setMsg("Your changes are not on the canvas yet: press Slider mode again to leave them"); return; } close(); void import("./characterCreator").then((m) => m.openCharacterCreator()); }}>🎚 Slider mode</button><button className="on">🧩 Cartoon Animator mode</button></span><span className="dim">{name}</span>
      <button data-cmp="undo" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)">↶ Undo</button><button data-cmp="redo" disabled={!next.length} onClick={redo} title="Redo (Ctrl+Y)">↷</button>
      <span className="cmp-msg">{msg}</span>
      {start.current ? <><button data-cmp="new" disabled={!w} onClick={fresh} title="Adds a second character with this look; the first one stays as it was">➕ Add as new</button><button className="pri" data-cmp="apply" disabled={!past.length} onClick={apply}>✔ Apply to {name}</button></> : <button className="pri" data-cmp="new" disabled={!w} onClick={fresh}>✔ Add to canvas</button>}
      <button data-cmp="close" onClick={quit} title="Close without changing the canvas (Esc)">✕</button></header>
    <main style={paper ? { background: paper } : undefined}><div className="cmp-big" ref={big}>{shots && w ? <CharPic s={shots.l[view]} id={w.id} box={shots.box} w={size0[0]} h={size0[1]} bg={paper} /> : <span>{busy ? "Loading…" : "This character has nothing to show"}</span>}</div>
      <div className="cmp-views">{VIEWS.map(([v, nm], i) => <button key={v} data-cmp-view={v} className={i === view ? "on" : ""} onClick={() => setView(i)}>{shots && w ? <CharPic s={shots.l[i]} id={w.id} box={shots.box} w={130} h={180} bg={paper} /> : null}<span>{nm}</span></button>)}</div></main>
    <aside>
      <div className="cmp-tabs">{TABS.map((q) => <button key={q.id} data-cmp-tab={q.id} className={q.id === tab ? "on" : ""} disabled={stick && q.id !== "face"} title={stick && q.id !== "face" ? "A stick person has no body to dress. For clothes: close, click the empty canvas, open the Composer again" : ""} onClick={() => { setTab(q.id); setSure(""); drag.current = ""; }}><i>{q.icon}</i>{q.label}</button>)}</div>
      <div className="cmp-scroll">
        {tab === "face" ? <>
          <button className="cmp-face pri" data-cmp="face" disabled={!w} onClick={openFace}>🙂 {face ? "Edit this face in the Face Creator" : "Make a face in the Face Creator"}</button>
          <div className="cmp-row"><button data-cmp="random" disabled={!w} onClick={() => wearFace(randomHuman(), "Random face")}>🎲 Random face</button>{face ? <button data-cmp="save" onClick={save}>★ Save face</button> : null}</div>
          {stick ? <p className="dim">A stick person takes a face only. For clothes, close this, click an empty spot on the canvas and open the Composer again: it starts a full character.</p> : null}
          <h5>Or start from one of these</h5>
          <div className="cmp-grid">{starts.map((q, i) => <div key={q.n} className="cmp-item"><button data-cmp-face={i} disabled={!w} onClick={() => wearFace(fullFace(q.p, q.kind), q.n)}><img src={url(startPics()[i])} alt="" /><span>{q.n}</span></button></div>)}</div>
        </> : <>
          <h5>{tab === "outfit" ? "Pick a whole outfit" : `Pick ${lo}`}</h5>
          <div className="cmp-grid">{thumbs.map(({ q, svg }) => <div key={q.key} className="cmp-item"><button data-cmp-part={q.key} disabled={!w} onClick={() => wear(q.scene, q.id, T.slots, q.name)}><img src={url(svg)} alt="" /><span>{q.name}</span></button></div>)}</div>
          {main ? <><h5>Colour</h5><div className="cmp-quick">{QUICK.map((c) => <button key={c} data-cmp-quick={c} style={{ background: c }} title={"Main colour: " + c} onClick={() => paint(main, c)} />)}</div>
            <div className="cmp-cols"><span className="dim">Each colour:</span>{colors.map((c, i) => <input key={i} type="color" data-cmp-col={i} value={c} title="Click to change this colour" onChange={(e) => paint(c, e.target.value, `col${tab}${i}`)} onBlur={() => { drag.current = ""; }} />)}</div></> : null}
          {have.length ? <div className="cmp-row"><button data-cmp="save" onClick={save} title="Keep it, with its colours and every view, to use on any character">★ Save {lo}</button></div> : null}
        </>}
        {T.size && have.length ? <label className="cmp-size"><span>Size</span><input type="range" data-cmp="size" min={50} max={200} value={size} title="Double-click = 100" onDoubleClick={() => resize(100)} onPointerUp={() => { drag.current = ""; }} onChange={(e) => resize(+e.target.value, "size" + tab)} /><code>{size}</code></label> : null}
        <h5>My {tab === "face" ? "faces" : lo}<button className="mini" data-cmp="import" title="Read a saved part file (.t2part.json)" onClick={() => void importMyPart().then((p) => p && setMsg(`"${p.name}" is in My parts`)).catch(fail)}>Import…</button></h5>
        {parts.length ? <div className="cmp-grid">{parts.map((p) => <div key={p.id} className="cmp-item"><button data-cmp-mine={p.id} title={p.name} disabled={!w} onClick={() => void readMyPart(p.id).then((o) => { if (!o) { setMsg("That file is missing - delete it from the list"); return; } const r = openPart(o, emptyScene()); wear(r.scene, r.id, slotsOf(r.scene, r.id), p.name); }).catch(fail)}><img src={url(p.thumb)} alt="" /><span>{p.name}</span></button>
          <button className="cmp-all" title="Save as a file" onClick={() => void exportMyPart(p.id).then((f) => f && setMsg("Exported: " + f)).catch(fail)}>⬇</button><button className="cmp-del" title="Delete" onClick={() => { if (sure !== p.id) { setSure(p.id); return; } setSure(""); void deleteMyPart(p.id).catch(fail); }}>{sure === p.id ? "Sure?" : "🗑"}</button></div>)}</div> : <p className="dim">Nothing saved yet: ★ keeps the one you have now.</p>}
      </div>
    </aside>
  </div>;
}
