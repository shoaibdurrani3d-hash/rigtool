// The VFX panel (F1, the owner's mockup 1-VFX-mode / 2-all-settings): the effects library, then everything about the selected effect -
// where it comes from, how it is drawn (particles, one melting shape, a flame ribbon, or a shader on a shape), movement, forces.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MODK, setKey } from "../core/anim";
import { deleteSelection, newDoc } from "../core/doc";
import { BNK, BURN_BY, burnEmitters, burnOf, burnVal, setBurn, setBurnP } from "../core/fxBurn";
import { FX_CATS } from "../core/fxLibrary";
import { MATCH_DEF, matchOf, ownOf, setOwn, type FxMatch, type FxOwn } from "../core/fxMatch";
import { FORCES, addForce, fxDemo, fxDemo2, fxLayers, masterOf, packFx, setMaster, startOf, zoneGeom, type FxPack } from "../core/fxScene";
import { SH_BY, SH_KINDS } from "../core/shaderKinds";
import { PHYS, modMeta, type Modifier } from "../core/mods";
import { ARTS } from "../core/particleArt";
import { VFX_PRESETS, applyVfx, presetOf } from "../core/particlePresets";
import { CRACK, ICE, SHEET, SOLID, WATER, EMK, EM_BY, emVal, emitOf, setEmit, type EmitVal, type Emitter } from "../core/particles";
import { SFX_PARAMS, SXK, setSfx, sfxOf, sfxPreset, sfxVal, type Sfx, type SfxVal } from "../core/shaderFx";
import type { Id, Scene, ShapeNode } from "../core/types";
import { artThumb, fxPic } from "./fxThumbs";
import { KeyBtn, LinkEditor } from "./Panels";
import { savePreset, usePresetList } from "./presetStore";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { Section } from "./Section";
import { useApp } from "./store";
import { clientToWorld } from "./Viewport";
import { hitTest } from "./hit";
import { GROUND_DEF, areaOf, guideOf, setArea, setGuide, type FxArea, type Guide } from "../core/fxArea";
import { useAreaTool, type DrawKind } from "./fxAreaTools";
import { pickName, putEffect, useVfx } from "./vfxTools";

const S = () => useApp.getState();
const editNode = (id: Id, f: (n: ShapeNode) => unknown, label: string, key?: string) => { const sc = S().doc.scene, n = sc.nodes[id]; if (n) S().setScene({ ...sc, nodes: { ...sc.nodes, [id]: f(n as ShapeNode) as ShapeNode } }, label, key); };
const editMod = (id: string, f: (m: Modifier) => Modifier, label: string, key?: string) => { const sc = S().doc.scene; S().setScene({ ...sc, mods: (sc.mods ?? []).map((m) => (m.id === id ? f(m) : m)) }, label, key); };

// ---- one setting: a slider + number, a colour, a choice, a tick ----
interface PDef { k: string; label: string; min?: number; max?: number; step?: number; color?: boolean; bool?: boolean; options?: [string, string][]; nokey?: boolean; tip?: string }
function Row({ q, v, kp, on, label }: { q: PDef; v: string | number | boolean; kp?: { id: string; p: string }; on: (v: string | number | boolean) => void; label?: string }) {
  const name = label ?? q.label, key = kp && !q.nokey ? <KeyBtn id={kp.id} p={kp.p} /> : null;
  if (q.options) return <><h6 title={q.tip}>{name}</h6><div className={"seg" + (q.options.length > 3 && q.options.some((o) => o[1].length > 9) ? " wrap" : "")}>{q.options.map(([o, l]) => <button key={o} data-fx={q.k} data-v={o} className={String(v) === o ? "on" : ""} onClick={() => on(o)}>{l}</button>)}</div></>;
  if (q.bool) return <label className="prop chk" title={q.tip}><input type="checkbox" data-fx={q.k} checked={!!v} onChange={(e) => on(e.target.checked)} /><span>{name}</span></label>;
  if (q.color) return <label className="prop" title={q.tip}><span>{name}</span>{key}<input type="color" data-fx={q.k} value={String(v)} onChange={(e) => on(e.target.value)} /><code className="fx-hex">{String(v)}</code></label>;
  const x = Number(v), dec = Math.max(0, Math.min(3, -Math.floor(Math.log10(q.step ?? 1)))), show = Number(x.toFixed(Math.max(dec, 2)));
  return <label className="prop slider" title={q.tip}><span>{name}</span>{key}<input type="range" data-fx={q.k} min={q.min ?? 0} max={q.max ?? 100} step={q.step ?? 1} value={x} onChange={(e) => on(+e.target.value)} />
    <input type="number" className="fx-num" data-fxn={q.k} step={q.step ?? 1} value={show} onChange={(e) => { const w = parseFloat(e.target.value); if (Number.isFinite(w)) on(q.min !== undefined && q.min >= 0 ? Math.max(q.min, w) : w); }} /></label>;
}

// ---- the library ----
// press a card and drag it onto the canvas (or an object), or just click it
function useCardDrag(pick: string) {
  const ghost = useRef<HTMLDivElement | null>(null), moved = useRef(false);
  const down = (e: React.PointerEvent) => {
    if (e.button) return; const x0 = e.clientX, y0 = e.clientY, img = e.currentTarget.querySelector("img"), src = img?.getAttribute("src") ?? ""; moved.current = false;
    const mv = (ev: PointerEvent) => { if (!moved.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; moved.current = true;
      if (!ghost.current) { const g = document.createElement("div"); g.className = "fx-ghost"; g.style.backgroundImage = `url(${src})`; document.body.append(g); ghost.current = g; } ghost.current.style.transform = `translate(${ev.clientX - 46}px,${ev.clientY - 34}px)`; };
    const done = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", done); ghost.current?.remove(); ghost.current = null; };
    const up = (ev: PointerEvent) => { const was = moved.current; done(); if (!was) return; setTimeout(() => { moved.current = false; }, 0);
      const r = document.querySelector(".t2-viewport")?.getBoundingClientRect(); if (!r || ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
      const [wx, wy] = clientToWorld(ev.clientX, ev.clientY); putEffect(pick, [wx, wy], useVfx.getState().stick || sfxPreset(pick)?.aura || presetOf(pick)?.on ? hitTest(S().doc.scene, wx, wy, 4 / S().view.zoom) : null); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", done);
  };
  return { onPointerDown: down, onClick: () => { if (moved.current) return; const wait: Record<string, string> = { vcursor: "now press and draw on the canvas", vplace: "now click on the canvas, as often as you like", varea: "now draw the area it fills", vdepth: "now drag from far away to near" }, w = wait[S().tool]; if (w && !presetOf(pick)?.on && !sfxPreset(pick)?.aura) { useVfx.setState({ pick, redo: false }); if (S().tool !== "vplace") S().select([]); S().say(`${pickName(pick)}: ${w}`); } else putEffect(pick); }, onDragStart: (e: React.DragEvent) => e.preventDefault() };
}
function Card({ id, label, note, data }: { id: string; label: string; note: string; data?: FxPack }) {
  const pick = useVfx((q) => q.pick), [src, setSrc] = useState(""), d = useCardDrag(id);
  useEffect(() => { let live = true; void fxPic(id, data).then((u) => { if (live) setSrc(u); }); return () => { live = false; }; }, [id, data]);
  return <button className={"fx-card" + (pick === id ? " on" : "")} data-vfx={id} title={`${label}: ${note}`} {...d}>{src ? <img src={src} alt="" draggable={false} /> : <i className="fx-wait" />}<span>{label}</span></button>;
}
const CARDS: Record<string, string[]> = Object.fromEntries(FX_CATS.map(([c]) => [c, VFX_PRESETS.filter((q) => !q.part && !q.old && q.cat === c).map((q) => q.id)]));
const TOTAL = Object.values(CARDS).reduce((n, l) => n + l.length, 0), info = (id: string) => presetOf(id) ?? sfxPreset(id);
const showDemo = (two = false) => { void (two ? fxDemo2() : fxDemo()).then((scene) => { S().newTab({ ...newDoc(two ? "Demo: areas, depth, burning" : "Demo: VFX"), scene }); useApp.setState({ timeline: true, selection: [] }); S().setFrame(0); useApp.setState({ playing: true }); requestAnimationFrame(() => { const el = document.querySelector(".t2-viewport") as HTMLElement | null; if (el) S().setView({ cx: scene.frame.w / 2, cy: scene.frame.h / 2, zoom: Math.min((el.clientWidth - 40) / scene.frame.w, (el.clientHeight - 40) / scene.frame.h) }); }); S().say(two ? "Demo in its own tab: rings only on the lake, fire balls from far away, a blast with two grounds, a letter burns, Max blows away. The dashed outlines are the drawn areas and grounds" : "Demo in its own tab: fog, an aura on Max, a camp fire, a fire ball that flies and explodes, a crack and lightning. Click a ✦ mark to see its settings"); }); };
function Library({ top }: { top: Id | null }) {
  const mine = usePresetList<FxPack>("vfx"), { stick, once, cat } = useVfx(), [name, setName] = useState(""), [find, setFind] = useState(""), w = find.trim().toLowerCase();
  const ids = w ? [...new Set(Object.values(CARDS).flat())].filter((id) => { const q = info(id); return q && (q.label + " " + q.note + " " + (FX_CATS.find((c) => c[0] === (q as { cat?: string }).cat)?.[1] ?? "")).toLowerCase().includes(w); }).slice(0, 36) : CARDS[cat] ?? [];
  const save = () => { const sc = S().doc.scene; if (!top || !sc.nodes[top]) { S().say("Select an effect first (click its ✦ mark), then save it"); return; } const nm = name.trim() || sc.nodes[top].name; void savePreset("vfx", nm, packFx(sc, top)).then(() => { S().say(`"${nm}" saved: it is in ★ Mine`); setName(""); useVfx.setState({ cat: "mine" }); setFind(""); }).catch((e) => S().say(String(e))); };
  return <Section id="vfx-lib" title="Effects library" defaultOpen note={`${TOTAL} effects`}>
    <input className="fx-find" type="search" placeholder="Search: smoke, blue, hit, snow…" value={find} onChange={(e) => setFind(e.target.value)} />
    {w ? null : <div className="fx-cats">{[...FX_CATS, ["mine", "★ Mine"]].map(([c, l]) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => useVfx.setState({ cat: c })}>{l}<em>{c === "mine" ? mine.length : CARDS[c].length}</em></button>)}</div>}
    {!w && cat === "mine" ? <><UserCreatedHead kind="vfx" count={mine.length} />{mine.length ? <div className="fx-grid">{mine.map((p) => <div key={p.id + p.created} className="fx-mine"><Card id={"mine:" + p.id} label={p.name} note="Your own effect" data={p.data} /><PresetActions p={p} /></div>)}</div> : <p className="dim always">Change an effect the way you like it, then save it below: it comes here.</p>}</>
      : <div className="fx-grid">{ids.map((id) => { const q = info(id); return q ? <Card key={id} id={id} label={q.label} note={q.note} /> : null; })}</div>}
    {w && !ids.length ? <p className="dim always">Nothing found for "{find}".</p> : null}
    {(cat === "body" || cat === "away") && !w ? <p className="dim always">Select a character or object first, or drag the card onto it.</p> : null}
    <label className="prop chk" title="An effect you place on an object moves along with it"><input type="checkbox" className="fx-stick" checked={stick} onChange={(e) => useVfx.setState({ stick: e.target.checked })} /><span>Placed on an object: follow it</span></label>
    <label className="prop chk" title="Hits, blasts and splashes: one time only (off = they come again and again, to look at them)"><input type="checkbox" className="fx-once" checked={once} onChange={(e) => useVfx.setState({ once: e.target.checked })} /><span>Play once, from the playhead</span></label>
    <div className="row2"><input className="fx-name" placeholder="Name for your effect" value={name} onChange={(e) => setName(e.target.value)} /><button className="fx-save" disabled={!top} title="Keep the selected effect with all its layers, settings, forces and keys" onClick={save}>💾 Save as mine</button><button className="fx-demo" onClick={() => showDemo()}>▶ Demo</button><button className="fx-demo2" title="Areas, depth, grounds, burning" onClick={() => showDemo(true)}>▶ Demo 2</button></div>
    <p className="dim always">Click an effect to add it, or drag it onto the canvas.</p>
  </Section>;
}
// ---- Match scene: every effect takes the light, the colours and the drawn style of the environment ----
function Match({ scene }: { scene: Scene }) {
  const m = matchOf(scene), set = (o: Partial<FxMatch>, label: string) => { const sc = S().doc.scene; S().setScene({ ...sc, fxMatch: { ...(sc.fxMatch ?? {}), ...o } }, "Match scene: " + label, "fxmatch:" + label); };
  const row = (k: "paint" | "light" | "cast" | "color" | "ground" | "depth" | "finish", label: string, max: number, tip: string) => <Row q={{ k: "match-" + k, label, min: 0, max, step: 0.01, nokey: true, tip }} v={m[k]} on={(v) => set({ [k]: Math.max(0, Math.min(max, Number(v))) }, label)} />;
  return <Section id="vfx-match" title="Match scene" defaultOpen note={m.on ? "on" : "off"}>
    <label className="prop chk" title="All effects in this scene take its light, colours and drawn style. Off = every effect as it was made"><input type="checkbox" data-fx="match-on" checked={m.on} onChange={(e) => set({ on: e.target.checked }, "on / off")} /><span>Effects belong to this scene</span></label>
    {m.on ? <>{row("paint", "Painted look", 1, "0 = real, 1 = simple shapes with a few clean tones, like the drawn environment")}{row("light", "Lit by scene", 1, "The sun, the moon, the hour of the day, lamps and other fires light the smoke, water, stones and ice")}{row("cast", "Lights scene", 2, "Fire, explosions, lightning and magic light the ground, trees and characters near them")}{row("color", "Scene colours", 1, "Light sides take the colour of the sun or moon, shadow sides the colour of the sky. Fire keeps its own colours")}
      {row("ground", "On the ground", 2, "Soft shadow under smoke and dust, glow under fire, burn marks, wet and stained ground")}{row("depth", "Depth", 1, "Trees, lamps and characters that stand nearer come in front, the effect goes round those in the middle, and far effects get haze. 0 = only the order in Layers counts")}{row("finish", "Soft finish", 1, "The light behind an effect bleeds softly over its edges, and nothing is pure black or white")}
      <Row q={{ k: "match-twos", label: "Moves", options: [["1", "Every frame"], ["2", "Every 2nd"], ["3", "Every 3rd"]], tip: "Drawn animation often shows one picture for two frames. The camera stays smooth" }} v={String(m.twos)} on={(v) => set({ twos: Number(v) }, "moves")} />
      <button className="mini" onClick={() => { const { on: _o, ...d } = MATCH_DEF; set(d, "back to standard"); }}>Back to standard</button></> : null}
  </Section>;
}
// ---- the whole effect: every layer together ----
function Whole({ L, scene, cur }: { L: { top: Id; list: Id[] }; scene: Scene; cur: Id | null }) {
  const ems = L.list.filter((id) => emitOf(scene.nodes[id])); if (!ems.length) return null; const m = masterOf(scene, L.top), top = scene.nodes[L.top], M = { top: L.top, list: L.list }, bursts = ems.filter((id) => emitOf(scene.nodes[id])!.p.mode === "burst"), every = bursts.length ? Number(emitOf(scene.nodes[bursts[0]])!.p.every ?? 0) : 0;
  const go = (to: Parameters<typeof setMaster>[2], label: string) => S().setScene(setMaster(S().doc.scene, M, to), `${top.name}: ${label}`, "fxm:" + L.top + label);
  const move = (id: Id, d: number) => { const sc = S().doc.scene, p = sc.nodes[id].parent, g = p ? sc.nodes[p] : undefined; if (g?.kind !== "group") return; const l = [...g.children], a = l.indexOf(id), b = a + d; if (b < 0 || b >= l.length) return; [l[a], l[b]] = [l[b], l[a]]; S().setScene({ ...sc, nodes: { ...sc.nodes, [g.id]: { ...g, children: l } } }, "Layer order"); };
  return <Section id="vfx-whole" title={"Whole effect: " + top.name} defaultOpen>
    <Row q={{ k: "m-size", label: "Size", min: 0.1, max: 4, step: 0.05, nokey: true }} v={m.size} on={(v) => go({ size: Math.max(0.05, Number(v)) }, "size")} />
    <Row q={{ k: "m-time", label: "Speed", min: 0.2, max: 4, step: 0.05, nokey: true, tip: "Everything plays faster or slower" }} v={m.time} on={(v) => go({ time: Math.max(0.1, Number(v)) }, "speed")} />
    <Row q={{ k: "m-hue", label: "Turn all colours°", min: -180, max: 180, step: 1, nokey: true }} v={m.hue} on={(v) => go({ hue: Number(v) }, "colours")} />
    <h6 title="Set a key, go to another frame, change it: what already flies stays, only the new particles come out bigger, turned or from the new place">Place, turn and scale (keys: new particles only)</h6>
    {([["t.x", "Sideways", 1], ["t.y", "Up / down", 1], ["t.rot", "Turn°", 1]] as const).map(([p, l, st]) => { const k = p.slice(2) as "x" | "y" | "rot"; return <Row key={p} q={{ k: "w-" + k, label: l, min: k === "rot" ? -360 : -960, max: k === "rot" ? 360 : k === "x" ? scene.frame.w + 960 : scene.frame.h + 960, step: st }} v={top.t[k]} kp={{ id: L.top, p }} on={(v) => editNode(L.top, (q) => ({ ...q, t: { ...q.t, [k]: Number(v) } }), `${top.name}: ${l}`, "fxw:" + L.top + k)} />; })}
    <Row q={{ k: "w-scale", label: "Scale", min: 0.02, max: 6, step: 0.01 }} v={top.t.sx} kp={{ id: L.top, p: "t.sx" }} on={(v) => { const w = Math.max(0.01, Number(v)), sc = S().doc.scene, T = sc.anim?.tracks[L.top]; let out: Scene = { ...sc, nodes: { ...sc.nodes, [L.top]: { ...sc.nodes[L.top], t: { ...sc.nodes[L.top].t, sx: w, sy: w } } as typeof top } }; if (T?.["t.sx"]?.length) out = setKey(setKey(out, L.top, "t.sx", S().frame, w), L.top, "t.sy", S().frame, w); S().setScene(out, `${top.name}: Scale`, "fxw:" + L.top + "sc"); }} />
    <Row q={{ k: "m-start", label: "Starts at frame", min: 0, max: Math.max(120, scene.anim?.frames ?? 120), step: 1, nokey: true }} v={startOf(scene, ems)} on={(v) => go({ start: Math.round(Number(v)) }, "start")} />
    {bursts.length ? <Row q={{ k: "m-every", label: "Comes again after", min: 0, max: 240, step: 1, nokey: true, tip: "Frames; 0 = it plays once" }} v={every} on={(v) => go({ every: Math.round(Number(v)) }, "repeat")} /> : null}
    {matchOf(scene).on && ems.some((id) => emVal(emitOf(scene.nodes[id])!, "real")) ? (() => { const holder = (id: Id) => scene.nodes[id].parent ?? id, own = ownOf(scene.nodes[holder(ems[0])]), sm = matchOf(scene);
      const put = (o: FxOwn, label: string) => { const sc = S().doc.scene, nodes = { ...sc.nodes }; for (const h of new Set(ems.map(holder))) nodes[h] = setOwn(nodes[h], o); S().setScene({ ...sc, nodes }, `${top.name}: ${label}`, "fxq:" + L.top + label); };
      return <><h6>In this scene</h6><label className="prop chk" title="Off = this effect keeps its own look, whatever the scene does"><input type="checkbox" data-fx="own-on" checked={!own.off} onChange={(e) => put({ off: !e.target.checked }, "match scene")} /><span>Matches the scene</span></label>
        {own.off ? null : <><Row q={{ k: "own-paint", label: "Painted look", min: 0, max: 1, step: 0.01, nokey: true, tip: "Only for this effect" }} v={own.paint ?? sm.paint} on={(v) => put({ paint: Math.max(0, Math.min(1, Number(v))) }, "painted look")} /><Row q={{ k: "own-cast", label: "Lights scene", min: 0, max: 3, step: 0.01, nokey: true, tip: "Only for this effect: 0 = it gives no light" }} v={own.cast ?? sm.cast} on={(v) => put({ cast: Math.max(0, Number(v)) }, "lights the scene")} />
          <Row q={{ k: "own-stand", label: "Stands on the ground", options: [["auto", "Auto"], ["yes", "Yes"], ["no", "No"]], tip: "Auto: fire, smoke, blasts and splashes stand where you put them; what flies, falls or follows a body does not. No = no marks, and it stays in its place in Layers" }} v={own.stand ?? "auto"} on={(v) => put({ stand: v === "auto" ? undefined : (v as "yes" | "no") }, "stands on the ground")} />
          <label className="prop chk" title="Things that stand nearer come in front of it. Off = it stays in one piece in its place in Layers"><input type="checkbox" data-fx="own-depth" checked={!own.flat} onChange={(e) => put({ flat: !e.target.checked }, "goes between things")} /><span>Goes between things by itself</span></label>
          {Object.keys(own).length ? <button className="mini" onClick={() => put({ paint: undefined, cast: undefined, stand: undefined, flat: undefined }, "as the scene")}>As the scene</button> : null}</>}</>; })() : null}
    <h6>Layers (the last one is in front)</h6>
    <div className="fx-layers">{L.list.map((id) => { const n = scene.nodes[id]; return <div key={id} className={"fx-layer" + (id === cur ? " on" : "")} data-layer={id} onClick={() => useVfx.setState({ layer: id })}><button title={n.visible ? "Hide this layer" : "Show it"} onClick={(e) => { e.stopPropagation(); editNode(id, (q) => ({ ...q, visible: !q.visible }), "Show / hide layer"); }}>{n.visible ? "◉" : "○"}</button><span>{n.name}</span>{L.list.length > 1 ? <><button title="Further back" onClick={(e) => { e.stopPropagation(); move(id, -1); }}>▲</button><button title="Further in front" onClick={(e) => { e.stopPropagation(); move(id, 1); }}>▼</button></> : null}</div>; })}</div>
  </Section>;
}

// ---- the selected emitter ----
type Kind = "real" | "drawn" | "shader" | "melt" | "ribbon";
const kindOf = (e: Emitter): Kind => (emVal(e, "ribbon") ? "ribbon" : emVal(e, "real") ? "real" : emVal(e, "sh") ? "shader" : emVal(e, "merge") ? "melt" : "drawn");
// the real maps: what each one starts with when it is picked
const MAPS: Record<string, Record<string, EmitVal>> = {
  flame: { heat: 0.56, cool: 0, add: 0.8, addEnd: 0, anc: true, feet: 0.2, asp: 1.38, rotVar: 0.035, ero: 0.35, lit: false, glow: 1, str: 0 }, boom: { heat: 1.5, cool: 0.5, add: 0.1, addEnd: 1, anc: false, feet: 0, asp: 1, rotVar: 1, ero: 0.3, lit: true, glow: 1, str: 0 },
  smoke: { heat: 0, cool: 0, add: 0, anc: false, feet: 0, asp: 1, rotVar: 1, ero: 0.42, lit: true, glow: 0, str: 0 }, wisp: { heat: 0, cool: 0, add: 0, anc: false, feet: 0, asp: 1, rotVar: 1, ero: 0.42, lit: true, glow: 0, str: 0 }, dot: { heat: 1, cool: 0.5, add: 1, anc: false, feet: 0, asp: 1, rotVar: 0, ero: 0, lit: false, glow: 1, str: 1 } };
const WET: Record<string, EmitVal> = { heat: 0, cool: 0, add: 0, addEnd: 1, feet: 0, lit: true, glow: 0.5, older: 0, c0: "#256b89", c1: "#33819f", c2: "#5aa2bd", clear: 0.86, foamy: 0.7, bend: 1, shine: 1, asp: 1, rotVar: 0, ero: 0.12, anc: false, align: false, str: 0, flat: 0 };
Object.assign(MAPS, { crown: { ...WET, anc: true }, column: { ...WET, anc: true, foamy: 1 }, splat: { ...WET, rotVar: 1 }, gush: { ...WET, asp: 0.6, align: true, ero: 0.35 }, ring: { ...WET, flat: 0.72 }, drop: { ...WET, str: 0.7 } });
const ROCK: Record<string, EmitVal> = { heat: 0, cool: 0, add: 0, addEnd: 1, anc: false, feet: 0, asp: 1, rotVar: 1, ero: 0, lit: true, glow: 0, str: 0, align: false, flat: 0.62, cVar: 0, c0: "#7d7468", c1: "#7d7468", c2: "#7d7468", cgrow: 0.1, cwide: 1, cdeep: 1, cplate: 0.6 };
Object.assign(MAPS, { bolt: { heat: 1, cool: 0, add: 1, addEnd: 0, anc: false, feet: 0, asp: 1, rotVar: 0, ero: 0, lit: false, glow: 1.1, str: 0, align: false, flat: 0, fc0: "#ffffff", fc1: "#8fc0ff", fc2: "#4a55ff", bhz: 12, bflick: 0.6, bfork: 0.5, bjag: 0.6, cgrow: 0, blen: 600 }, crack: ROCK, dry: ROCK, split: { ...ROCK, rotVar: 0.03, cwide: 1.4 }, glass: { ...ROCK, flat: 0, cwide: 0.3, cplate: 1, bend: 1, shine: 1, c0: "#ffffff", c1: "#ffffff", c2: "#ffffff" } });
const PIECE: Record<string, EmitVal> = { heat: 0, cool: 0, add: 0, addEnd: 1, anc: false, feet: 0, ero: 0, lit: true, glow: 0, str: 0, align: false, flat: 0, spin: 500, chip: 0.6, long: 1, blur: 0.4, shad: 0.55, shine: 1, cVar: 0.4 };
for (const [k, a, b] of [["rock", "#6d675f", "#8d867b"], ["brick", "#8e3f2b", "#a9553c"], ["wood", "#7a5230", "#a67945"], ["shard", "#cfeaf4", "#e8f8ff"], ["metal", "#5d646e", "#8d96a2"]]) MAPS[k] = { ...PIECE, c0: a, c1: b, c2: b };
MAPS.wave = { heat: 0, cool: 0, add: 0, addEnd: 1, anc: false, feet: 0, asp: 1, rotVar: 0, ero: 0, lit: true, glow: 0, str: 0, align: false, flat: 0, s0: 0.04, s1: 1, bend: 1.4, wwid: 0.24, wair: 0.35, cVar: 0, c0: "#e2e5e9", c1: "#e2e5e9", c2: "#e2e5e9" };
const FLAT0: Record<string, EmitVal> = { heat: 0, cool: 0, add: 0, addEnd: 1, anc: false, feet: 0, asp: 1, ero: 0, lit: true, glow: 0, str: 0, align: false, flat: 0, rotVar: 0 };
MAPS.slash = { ...FLAT0, heat: 1, add: 0.35, glow: 1, lit: false, sarc: 170, wwid: 0.38, sstr: 0.65, bend: 0.5, cgrow: 0.34, ero: 0.1, cVar: 0, sizeVar: 0, s0: 0.97, s1: 1.02, s2: 1.05, c0: "#a8d4ff", c1: "#a8d4ff", c2: "#a8d4ff", fc0: "#ffffff", fc1: "#a8d4ff", fc2: "#3f63d8", size: 330 };
for (const [k, a, b, z, o] of [["leaf", "#5d8a2c", "#94b548", 44, {}], ["maple", "#a8341a", "#e08a24", 52, {}], ["petal", "#f29ab8", "#ffe6ee", 24, { curlz: 0.7 }], ["feather", "#f3efe6", "#ffffff", 66, { curlz: 0.6 }], ["seed", "#ffffff", "#ffffff", 64, { curlz: 0.2 }], ["bfly", "#f0901c", "#f2d24a", 52, { spin: 0, flap: 5.5 }], ["flake", "#e8f4ff", "#ffffff", 28, { spin: 50 }]] as [string, string, string, number, Record<string, EmitVal>][]) MAPS[k] = { ...PIECE, blur: 0.25, shad: 0.35, spin: 130, curlz: 0.5, cVar: 0.3, c0: a, c1: b, c2: b, size: z, ...o };
for (const [k, z, o] of [["ice", 34, {}], ["spike", 130, { anc: true, dir: -90, spread: 60, speed: 0, spin: 0, blur: 0, cgrow: 0.1 }], ["iceb", 320, { clear: 0.95, spin: 0, blur: 0, bend: 1.4, sizeVar: 0 }]] as [string, number, Record<string, EmitVal>][]) MAPS[k] = { ...PIECE, clear: 0.6, bend: 1, shine: 1.2, chip: 0.5, shad: 0.3, cVar: 0.25, c0: "#6fbde0", c1: "#a6dcf2", c2: "#a6dcf2", size: z, ...o };
MAPS.frost = { ...ROCK, c0: "#e6f4ff", c1: "#e6f4ff", c2: "#e6f4ff", cgrow: 0.4, shine: 1, bend: 0.6, size: 420 };
MAPS.plant = { ...FLAT0, size: 8, blen: 300, dir: -90, spread: 30, speed: 0, cgrow: 0.35, bbow: 0.4, bfork: 0, leafs: 0.6, leafsz: 44, flwr: 0.8, thorn: 0, upw: 0.3, swayp: 0.12, cVar: 0.6, c0: "#4d7a2c", c1: "#6f9c3a", c2: "#e86a9c" };
// the sliders of one kind, in their own words
const OWNSET: Record<string, [string, (string | [string, string])[]]> = {
  slash: ["The cut", ["sarc", ["wwid", "Width of the cut"], "sstr", ["cgrow", "Cuts in (part of life)"], "bend", "toon"]], frost: ["Frost", [["cgrow", "Spreads in (part of life)"], "bend", "shine", "toon"]],
  plant: ["The plant", [["blen", "How tall"], ["cgrow", "Grows in (part of life)"], ["bbow", "Curls"], "bfork", "leafs", "leafsz", "flwr", "thorn", "upw", "swayp", "toon"]],
  bfly: ["The butterfly", ["flap", "blur", "shad", "toon"]], flake: ["The snowflake", ["blur", "shad", "shine"]], ...Object.fromEntries(["leaf", "maple", "petal", "feather", "seed"].map((k) => [k, ["Thin and light", ["curlz", "long", "blur", "shad", "shine", "toon"]]])),
  ice: ["Ice", [["chip", "Broken shape"], "long", "clear", "shine", "bend", "blur", "shad", "toon"]], spike: ["Ice crystal", ["anc", ["cgrow", "Comes out in (part of life)"], ["chip", "Pointed"], "long", "clear", "shine", "bend", "toon"]], iceb: ["Ice block", [["chip", "Broken corners"], "clear", "shine", "bend", "toon"]] } as Record<string, [string, (string | [string, string])[]]>;
// a small picture of a shader drawing
function KindPic({ id }: { id: string }) { const [src, setSrc] = useState(""); useEffect(() => { let live = true; void fxPic("kind:" + id).then((u) => { if (live) setSrc(u); }); return () => { live = false; }; }, [id]); return src ? <img src={src} alt="" /> : <i className="fx-wait" />; }
const BANDS = { c0: "Lightest colour", c1: "Light colour", c2: "Dark colour", c3: "Darkest colour", rc4: "Outline / smoke" } as Record<string, string>;
const HOT = { c0: "Hottest colour", c1: "Hot colour", c2: "Cooler colour", c3: "Oldest colour" } as Record<string, string>;
function EmitterUI({ id, top, scene }: { id: Id; top: Id; scene: Scene }) {
  const n = scene.nodes[id] as ShapeNode, e = emitOf(n)!, K = kindOf(e);
  const set = (p: Record<string, EmitVal>, label: string, key?: string) => editNode(id, (q) => setEmit(q, {}, p), `${n.name}: ${label}`, key);
  const R = (k: string, label?: string): ReactNode => { const q = EM_BY.get(k)!; return <Row key={k} q={q} label={label} v={emVal(e, k)} kp={{ id, p: EMK + k }} on={(v) => (k === "zone" ? zone(String(v)) : set({ [k]: v }, q.label, "em:" + id + k))} />; };
  const zone = (z: string) => editNode(id, (q) => ({ ...setEmit(q, {}, { zone: z }), geom: zoneGeom(z, q.geom) }), "Comes from");
  const kind = (k: Kind) => set(k === "ribbon" ? { ribbon: true } : k === "real" ? { ribbon: false, ...map("smoke"), ...(Number(emVal(e, "rate")) > 30 ? { rate: 12 } : {}) } : k === "shader" ? { ribbon: false, real: "", ...shape("puff"), ...(Number(emVal(e, "rate")) < 1 && emVal(e, "mode") === "flow" ? { rate: 10 } : {}) } : { ribbon: false, real: "", sh: "", merge: k === "melt", ...(Number(emVal(e, "rate")) < 1 && emVal(e, "mode") === "flow" ? { rate: 60 } : {}) }, "Drawn as");
  const mapNow = String(emVal(e, "real")), map = (m: string): Record<string, EmitVal> => { const sz = Number(emVal(e, "size")); const own = (k: string) => WATER.has(k) || CRACK.has(k) || SOLID.has(k) || !!OWNSET[k], col: Record<string, EmitVal> = CRACK.has(m) && CRACK.has(mapNow) && m !== "glass" && mapNow !== "glass" ? { c0: emVal(e, "c0"), c1: emVal(e, "c1"), c2: emVal(e, "c2"), heat: emVal(e, "heat"), glow: emVal(e, "glow"), flat: emVal(e, "flat") } : !own(m) && own(mapNow) ? { c0: "#6c6a6b", c1: "#807e7f", c2: "#989697" } : WATER.has(m) && WATER.has(mapNow) ? { c0: emVal(e, "c0"), c1: emVal(e, "c1"), c2: emVal(e, "c2"), clear: emVal(e, "clear") } : {}; return { real: m, ...MAPS[m], ...col, ...(m === "bolt" ? { size: 4 } : OWNSET[m] ? {} : SOLID.has(m) ? { size: SOLID.has(mapNow) && !ICE.has(mapNow) ? sz : 30 } : m === "dot" || m === "drop" ? (sz > 30 ? { size: 5 } : {}) : sz < 40 || mapNow === "slash" || ICE.has(mapNow) ? { size: 160 } : {}) }; }, ow = K === "real" ? OWNSET[mapNow] : undefined, sheet = K === "real" && SHEET.has(mapNow), plant = K === "real" && mapNow === "plant", wat = K === "real" && WATER.has(mapNow), bz = K === "real" && mapNow === "bolt", ck = K === "real" && CRACK.has(mapNow), so = K === "real" && SOLID.has(mapNow), wv = K === "real" && mapNow === "wave", pt = mapNow === "dot" || mapNow === "drop" || bz || so || sheet || plant, HOTK = K === "real" && Number(emVal(e, "heat")) > 0;
  const shape = (id2: string): Record<string, EmitVal> => ({ sh: id2, ...Object.fromEntries(SH_BY.get(id2)!.k.map((q, i) => ["k" + (i + 1), q[1]])) }), SK = SH_BY.get(String(emVal(e, "sh")));
  const hold = emVal(e, "mode") === "hold", z = String(emVal(e, "zone")), burst = emVal(e, "mode") === "burst", g = n.geom, others = scene.root.map((r) => scene.nodes[r]).filter((q) => q && q.id !== top && q.id !== id && !guideOf(q));
  const core = K === "ribbon" || (K === "melt" && Number(emVal(e, "core")) > 0), cols = String(emVal(e, "cols")).split(",").filter(Boolean), Cc = (k: string) => R(k, core ? HOT[k] : undefined);
  const geomNum = (label: string, v: number, f: (v: number) => ShapeNode["geom"]) => <Row q={{ k: "geo-" + label, label, min: 1, max: 4000, step: 1, nokey: true }} v={Math.round(v)} on={(w) => editNode(id, (q) => ({ ...q, geom: f(Number(w)) }), label, "geo:" + id + label)} />;
  const lineW = g.type === "path" ? (() => { const m = /^M (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) \2$/.exec(g.d); return m ? +m[3] - +m[1] : null; })() : null, lineY = g.type === "path" ? +(/^M -?[\d.]+ (-?[\d.]+)/.exec(g.d)?.[1] ?? 0) : 0;
  return <>
    <Section id="vfx-emit" title={"Layer: " + n.name} defaultOpen>
      <h6>Drawn as</h6><div className="seg fx-kind">{([["real", "Real"], ["drawn", "Drawn"], ["shader", "Shader"], ["melt", "One shape"], ["ribbon", "Ribbon"]] as [Kind, string][]).map(([k, l]) => <button key={k} data-kind={k} className={K === k ? "on" : ""} title={k === "real" ? "Every particle is a small 3D simulation of fire or smoke, lit from all sides" : k === "drawn" ? "Every particle is a drawing" : k === "shader" ? "Every particle is drawn live by a shader: puffs, flames, blasts, splashes, lightning, magic…" : k === "melt" ? "The particles join into one shape drawn by a shader (fire, clouds, fog)" : "One flowing shape drawn by a shader (trails, projectiles)"} onClick={() => kind(k)}>{l}</button>)}</div>
      {K !== "ribbon" ? <>
        {R("zone")}
        {z === "area" && g.type === "rect" ? <>{geomNum("Area width", g.w, (w) => ({ ...g, w }))}{geomNum("Area height", g.h, (h) => ({ ...g, h }))}</> : null}
        {z === "line" && lineW !== null ? geomNum("Line length", lineW, (w) => ({ type: "path", d: `M ${-w / 2} ${lineY} L ${w / 2} ${lineY}` })) : null}
        {z === "shape" ? <><label className="prop"><span>Which shape</span><select data-fx="src" value={e.src ?? ""} onChange={(ev) => editNode(id, (q) => setEmit(q, { src: ev.target.value || undefined }), "Comes from a shape")}><option value="">its own outline</option>{others.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>{R("edge")}</> : null}
        {z === "cursor" ? <button className="fx-rec" onClick={() => useApp.setState({ tool: "vcursor" })}>🖱 {e.cur?.length ? "Record the cursor again" : "Record with the cursor"}</button> : null}
        {R("mode")}
        {hold ? R("count", "How many") : burst ? <>{R("count")}{R("over")}{R("every")}</> : R("rate")}
      </> : null}
      {R("life", K === "ribbon" ? "Length (s)" : hold ? "Appears over (s)" : undefined)}{K !== "ribbon" ? <>{hold ? null : R("lifeVar")}{burst ? null : R("pre")}{R("start")}{R("stop")}</> : null}{R("seed")}{K !== "ribbon" && !hold ? R("reach", "Keys change") : null}
      <label className="prop"><span>Start again from</span><select data-fx="again" value="" onChange={(ev) => { if (ev.target.value) S().setScene(applyVfx(S().doc.scene, id, ev.target.value), "Effect: " + (presetOf(ev.target.value)?.label ?? "")); }}><option value="">{presetOf(e.preset)?.label ?? "a preset"}…</option>{VFX_PRESETS.filter((q) => !q.also && !q.sfx && !q.layers).map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select></label>
    </Section>
    <Section id="vfx-look" title="Look" defaultOpen>
      {K === "real" ? <><h6>Real map</h6><div className="fx-kinds">{EM_BY.get("real")!.options!.map(([k, l]) => <button key={k} data-real={k} className={"fx-art" + (k === mapNow ? " on" : "")} title={l} onClick={() => set(map(k), "Real map: " + l)}><KindPic id={"real-" + k} /></button>)}</div>{bz ? <><h6>Lightning</h6><label className="prop"><span>Strikes</span><select data-fx="to" value={e.to ?? ""} onChange={(ev) => editNode(id, (q) => setEmit(q, { to: ev.target.value || undefined }), "Lightning strikes")}><option value="">its own direction</option>{others.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>{[...(e.to ? [] : ["blen"]), "bjag", "bfork", "bbow", "bhz", "bflick", "cgrow", "toon"].map((k) => R(k, k === "cgrow" ? "Shoots out in (part of life)" : undefined))}</> : ck ? <><h6>Cracks</h6>{["cgrow", "cwide", ...(mapNow === "glass" ? ["cplate", "bend", "shine"] : ["cdeep", "cplate", "toon"])].map((k) => R(k))}</> : ow ? <><h6>{ow[0]}</h6>{ow[1].map((k) => (typeof k === "string" ? R(k) : R(k[0], k[1])))}</> : so ? <><h6>Pieces</h6>{["chip", "long", "blur", "shad", ...(mapNow === "shard" || mapNow === "metal" ? ["shine"] : []), ...(mapNow === "shard" ? ["bend"] : []), "toon"].map((k) => R(k))}</> : wv ? <><h6>Shockwave</h6>{["bend", "wwid", "wair", "toon"].map((k) => R(k))}</> : !pt ? ["pace", "older", "ero", "toon"].map((k) => R(k, wat && k === "pace" ? "Plays through" : undefined)) : null}{mapNow === "flame" || mapNow === "crown" || mapNow === "column" ? <>{R("anc")}{R("feet")}</> : null}{wat ? <><h6>Water</h6>{(mapNow === "ring" ? ["bend", "shine"] : ["clear", "foamy", "bend", "shine"]).map((k) => R(k))}</> : null}</> : null}
      {K === "drawn" ? <><h6>Drawing</h6><div className="fx-arts">{ARTS.map((a) => <button key={a.id} data-art={a.id} className={"fx-art" + (a.id === e.art && !e.pics?.length ? " on" : "")} title={a.label} onClick={() => editNode(id, (q) => setEmit(q, { art: a.id, pics: undefined }), "Drawing: " + a.label)}><img src={artThumb(a.id)} alt="" /></button>)}</div>
        <label className="prop"><span>Your own drawing</span><select data-fx="pics" value="" onChange={(ev) => { const v = ev.target.value; if (v) editNode(id, (q) => setEmit(q, { pics: [...(e.pics ?? []), v] }), "Own drawing"); }}><option value="">🖼 pick one from the scene…</option>{others.filter((q) => !e.pics?.includes(q.id)).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
        {e.pics?.length ? <div className="mod-aff">{e.pics.map((p) => <span key={p} className="chip">{scene.nodes[p]?.name ?? "(gone)"}<button title="Take it out" onClick={() => editNode(id, (q) => { const l = e.pics!.filter((w) => w !== p); return setEmit(q, { pics: l.length ? l : undefined }); }, "Own drawing out")}>×</button></span>)}</div> : null}</> : null}
      {K === "shader" && SK ? <><h6>Shader drawing</h6><div className="fx-kinds">{SH_KINDS.map((k) => <button key={k.id} data-sh={k.id} className={"fx-art" + (k.id === SK.id ? " on" : "")} title={k.label} onClick={() => set(shape(k.id), "Drawing: " + k.label)}><KindPic id={k.id} /></button>)}</div>
        <h6>{SK.label}: its shape</h6>{SK.k.map((q, i) => (q[0] ? R("k" + (i + 1), q[0]) : null))}{SK.join ? R("join") : null}</> : null}
      <h6>Size</h6>{R("size", K === "ribbon" || bz || plant ? "Thickness" : undefined)}{K !== "ribbon" ? [...(hold || bz || plant ? ["sizeVar"] : ["sizeVar", "s0", "s1", "s2", "mid"]), ...(K === "shader" || (K === "real" && !pt) ? ["asp", "rot0", "rotVar", "ox", "oy"] : [])].map((k) => R(k)) : ["rhead", "rtail"].map((k) => R(k))}
      {K === "real" && !wat && mapNow !== "glass" && !plant ? <><h6>{bz ? "Light" : ck ? "Glow from below" : mapNow === "slash" ? "Light of the cut" : so || wv || ow ? "Glows" : "Fire"}</h6>{R("heat", bz ? "Brightness" : undefined)}{Number(emVal(e, "heat")) > 0 ? ["heatVar", ...(bz ? [] : ["cool"]), "fc0", "fc1", "fc2"].map((k) => R(k, bz ? { fc0: "Core", fc1: "Skin", fc2: "Glow around it" }[k] : ck ? { fc0: "Deepest light", fc1: "Light", fc2: "At the edge" }[k] : undefined)) : null}</> : null}
      {bz ? null : <>
      <h6>{K === "real" ? (wat ? "Colour of the liquid" : ck ? "Colour of the broken edges" : so ? "Colour (each piece between the first two)" : plant ? "Colours: stem, leaves, flowers" : mapNow === "slash" ? "Colour of its body (Adds light 1 = none)" : ow ? "Colour (each one between the first two)" : wv ? "Colour of the white air" : mapNow === "dot" ? "Colour (when not hot)" : "Smoke colour") : K === "drawn" ? "Colour" : K === "shader" ? "Colours, light to dark" : "Colours, hot to cool"}</h6>
      {K === "drawn" || K === "real" ? <div className="seg">{EM_BY.get("cmode")!.options!.map(([o, l]) => <button key={o} data-fx="cmode" data-v={o} className={emVal(e, "cmode") === o ? "on" : ""} onClick={() => set({ cmode: o }, "Colour")}>{l}</button>)}</div> : null}
      {(K === "drawn" || K === "real") && emVal(e, "cmode") === "random" ? <>{plant ? <>{R("c0", "Stem")}{R("c1", "Leaves")}<h6>Flowers</h6></> : null}<div className="fx-cols">{cols.map((c, i) => <span key={i}><input type="color" value={c} onChange={(ev) => set({ cols: cols.map((q, j) => (j === i ? ev.target.value : q)).join(",") }, "Colours", "em:" + id + "cols" + i)} />{cols.length > 1 ? <button title="Take it out" onClick={() => set({ cols: cols.filter((_, j) => j !== i).join(",") }, "Colours")}>×</button> : null}</span>)}<button className="fx-addcol" onClick={() => set({ cols: [...cols, "#ffffff"].join(",") }, "Colours")}>+</button></div></>
        : K === "shader" ? <>{["c0", "c1", "c2", "c3", "rc4"].map((k) => R(k, BANDS[k]))}{["blend", "line", "soft"].map((k) => R(k))}</> : <>{plant ? [R("c0", "Stem"), R("c1", "Leaves"), R("c2", "Flowers")] : <>{Cc("c0")}{Cc("c1")}{Cc("c2")}</>}{core ? Cc("c3") : null}{K === "ribbon" ? R("rc4") : null}</>}
      {K === "real" ? <>{R("cVar")}{mapNow !== "dot" ? <><h6>{wat ? "Light on the water" : ck ? "Light on the edges" : so || ow ? "Light on it" : wv ? "Light" : "Light on the smoke"}</h6>{["sunl", "ldir", "amb", ...(wat || ck || so || wv || ow ? [] : ["firel"])].map((k) => R(k))}</> : null}</> : null}
      </>}
      {K === "drawn" ? <>{R("cVar")}{R("shade")}{R("dk")}{Number(emVal(e, "dk")) > 0 ? R("dkc") : null}</> : null}
      {K === "ribbon" ? <>{R("rcool")}{R("blend")}<h6>Flame drawing</h6>{["lick", "rwarp", "redge"].map((k) => R(k))}{R("dark", "Dark pools")}{R("strand", "Thin dark strands")}</> : null}
      {K === "melt" ? <><h6>The shape</h6>{R("melt")}{emVal(e, "melt") ? R("fuse") : null}{R("core")}{core ? ["hot", "lick", "blend", "ageFade"].map((k) => R(k)) : null}{R("cut")}{Number(emVal(e, "cut")) > 0 ? <>{R("dark")}{R("strand")}</> : null}{["soft", "wob", "line", "seam"].map((k) => R(k))}{Number(emVal(e, "line")) || Number(emVal(e, "seam")) || Number(emVal(e, "dark")) ? R("lc") : null}{R("shade")}</> : null}
      <h6>Fade and light</h6>{R("op")}
      {K === "real" ? [...(hold ? [] : ["fin", "fout"]), "rsoft", ...(HOTK || wat ? ["glow"] : []), ...(mapNow !== "flame" && mapNow !== "dot" && !wat && !bz && !ck && !so && !wv && !ow ? ["addEnd"] : []), "tw", "twf"].map((k) => R(k)) : K === "drawn" ? ["fin", "fout", "glow", "glowSize", "tw", "twf"].map((k) => R(k)) : K === "shader" && !hold ? ["fin", "fout"].map((k) => R(k)) : null}{K === "ribbon" ? R("ageFade", "Tail fades") : null}{K !== "drawn" && K !== "real" ? R("halo") : null}{R("add")}{K !== "ribbon" ? <>{R("clip", "Flat base")}{R("flat")}{R("lit")}</> : null}
    </Section>
    {K === "ribbon" || hold ? null : <Section id="vfx-depth" title="Depth" defaultOpen>{R("dz")}{emVal(e, "dz") ? <>{["ds", "de", "dtx", "dty"].map((k) => R(k))}<p className="dim always">Each particle flies from its birth place to the arrival point in its Life. Longer Life = slower.</p></> : null}{R("deep")}</Section>}
    <Section id="vfx-move" title="Movement" defaultOpen>
      {K === "ribbon" ? <>{["speed", "dir", "rslow", "rlift", "wave", "wavef", "rflow", "twos"].map((k) => R(k))}<p className="dim always">Moving the effect itself (keys, a path, an object it follows) also draws the tail out behind it.</p></>
        : hold ? ["shv", "twos", "spin", "spinVar"].map((k) => R(k)) : ["speed", "speedVar", "dir", "spread", ...(z === "shape" ? ["out"] : []), "grav", "damp", ...(K === "real" || Number(emVal(e, "turb")) ? ["turb", "turbs", "turbf"] : []), "gnd", "wave", "wavef", "wind", "wan", "wanf", ...(K === "real" ? ["orb", "spin", "spinVar", "auto"] : K === "drawn" ? ["spin", "spinVar", "tum"] : K === "shader" ? ["spin", "spinVar", "shv", "twos"] : []), "str", "align", "carry", "follow"].map((k) => R(k))}
    </Section>
    <Forces id={id} top={top} scene={scene} ribbon={K === "ribbon" || hold} ground={Number(emVal(e, "gnd")) >= 0}>{K !== "ribbon" ? <>{R("land")}{R("strip")}{emVal(e, "land") === "splash" ? R("spl") : null}</> : null}</Forces>
  </>;
}
function Forces({ id, top, scene, ribbon, ground, children }: { id: Id; top: Id; scene: Scene; ribbon: boolean; ground: boolean; children: ReactNode }) {
  const mods = (scene.mods ?? []).filter((m) => (m.targets.includes(id) && PHYS.includes(m.type)) || (m.type === "path" && (m.targets.includes(id) || m.targets.includes(top)))), hasFloor = mods.some((m) => m.type === "collide");
  const shapes = Object.values(scene.nodes).filter((q) => q.kind === "shape" && q.gi === undefined && !emitOf(q) && !sfxOf(q)?.hide && (q.geom.type === "path" || q.parent === null));
  return <Section id="vfx-force" title="Forces and follow" defaultOpen>
    <div className="fx-add">{FORCES.filter(([t]) => (t === "path" || !ribbon)).map(([t, l]) => <button key={t} data-force={t} title={modMeta(t).note} onClick={() => S().setScene(addForce(S().doc.scene, t, id, top), "Force: " + l)}>+ {modMeta(t).icon} {l}</button>)}</div>
    {ribbon ? <p className="dim always">This layer stands still or is one drawn shape: it follows paths and objects; the other forces are for flying particles.</p> : null}
    {mods.map((m) => { const meta = modMeta(m.type); return <div key={m.id} className="fx-force" data-mod={m.id}>
      <div className="fx-fh"><input type="checkbox" checked={m.on} title="On / off" onChange={(e) => editMod(m.id, (q) => ({ ...q, on: e.target.checked }), "Force on / off")} /><span>{meta.icon} {FORCES.find((q) => q[0] === m.type)?.[1] ?? meta.label}</span><button title="Take it away" onClick={() => { const sc = S().doc.scene; S().setScene({ ...sc, mods: (sc.mods ?? []).filter((q) => q.id !== m.id) }, "Remove force"); }}>🗑</button></div>
      {meta.params.filter((q) => !["walls", "bodies", "exact", "px", "spread", "ox", "oy", "oz", "orot", "osw", "osh", "from", "carry", "angular"].includes(q.k)).map((q) => q.node
        ? <label key={q.k} className="prop"><span>{q.label}</span><select data-mp={q.k} value={String(m.p[q.k] || "")} onChange={(e) => editMod(m.id, (w) => ({ ...w, p: { ...w.p, [q.k]: e.target.value } }), "Path")}><option value="">pick a line you drew (Pen)…</option>{shapes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        : <Row key={q.k} q={q as PDef} v={m.p[q.k] as string | number | boolean} kp={{ id: MODK + m.id, p: "p." + q.k }} on={(v) => editMod(m.id, (w) => ({ ...w, p: { ...w.p, [q.k]: v } }), m.name + ": " + q.label, "mp:" + m.id + q.k)} />)}
    </div>; })}
    {hasFloor || ground ? children : null}
    <h6>Follow an object or character</h6><LinkEditor id={top} />
  </Section>;
}

// ---- a shader effect on a shape / object / character ----
function ShaderUI({ id, top, scene }: { id: Id; top: Id; scene: Scene }) {
  const n = scene.nodes[id], fx = sfxOf(n)!, [i0, setI] = useState(0), i = Math.min(i0, fx.passes.length - 1), P = fx.passes[i];
  const put = (f: (s: Sfx) => Sfx, label: string, key?: string) => editNode(id, (q) => ({ ...q, extra: { ...(q.extra ?? {}), sfx: f(sfxOf(q)!) } }), `${n.name}: ${label}`, key);
  const set = (k: string, v: SfxVal, label: string) => put((s) => ({ ...s, passes: s.passes.map((q, j) => (j === i ? { ...q, p: { ...q.p, [k]: v } } : q)) }), label, "sx:" + id + i + k);
  const list = (gr: string) => SFX_PARAMS.filter((q) => q.g === gr).map((q) => <Row key={q.k} q={q} v={sfxVal(P, q.k)} kp={{ id, p: `${SXK}${i}.${q.k}` }} on={(v) => set(q.k, v, q.label)} />);
  return <>
    <Section id="vfx-shader" title={"Shader effect: " + (sfxPreset(fx.preset)?.label ?? n.name)} defaultOpen>
      <div className="row2">{fx.passes.map((q, j) => <button key={j} className={"mini" + (j === i ? " on" : "")} onClick={() => setI(j)}>{q.name}</button>)}<button title="Another layer of the same effect: change its colours or size" onClick={() => { put((s) => ({ ...s, passes: [...s.passes, { ...P, name: "Layer " + (s.passes.length + 1), p: { ...P.p } }] }), "Add layer"); setI(fx.passes.length); }}>+ Layer</button>
        <button title="Take this layer away (the last one = the whole effect)" onClick={() => { if (fx.passes.length > 1) put((s) => ({ ...s, passes: s.passes.filter((_, j) => j !== i) }), "Remove layer"); else if (fx.hide) { S().say("Press Delete to remove this effect"); } else S().setScene(setSfx(S().doc.scene, id, null), "Remove effect"); }}>🗑</button></div>
      <label className="prop chk"><input type="checkbox" checked={!!P.front} onChange={(e) => put((s) => ({ ...s, passes: s.passes.map((q, j) => (j === i ? { ...q, front: e.target.checked } : q)) }), "In front")} /><span>In front of the object</span></label>
      <h6>Shape</h6>{list("shape")}
    </Section>
    <Section id="vfx-shlook" title="Look" defaultOpen><h6>Colour</h6>{list("colour")}<h6>Pattern</h6>{list("noise")}</Section>
    <Section id="vfx-shtime" title="Appear and dissolve" defaultOpen>{list("time")}</Section>
    {fx.hide ? <Section id="vfx-force" title="Forces and follow" defaultOpen><h6>Follow an object or character</h6><LinkEditor id={top} /></Section> : null}
  </>;
}

// ---- tools that draw: how the area / ground is drawn, what the depth drag does ----
// the tool's choice also changes the selected effect, when it has a drawn place already
const onSel = (p: Partial<FxArea>) => { const s = S().doc.scene, L = fxLayers(s, S().selection[0]), ems = L?.list.filter((id) => emitOf(s.nodes[id])) ?? []; if (ems.length && areaOf(s.nodes[ems[0]])?.areas.length) S().setScene(setArea(s, ems, p), "Effect area", "fxa:" + L!.top); };
function DrawBox({ tool }: { tool: string }) { const { how, width, depthMode, frames, from, clip } = useAreaTool(), set = (p: Partial<{ how: DrawKind; width: number; depthMode: "each" | "whole"; frames: number; from: "in" | "edge"; clip: boolean }>) => useAreaTool.setState(p);
  if (tool === "vdepth") return <Section id="vfx-depth" title="Depth tool" defaultOpen><div className="seg">{([["each", "Every particle"], ["whole", "The whole effect"]] as const).map(([k, l]) => <button key={k} data-dm={k} className={depthMode === k ? "on" : ""} onClick={() => set({ depthMode: k })}>{l}</button>)}</div>
    <p className="dim always">{depthMode === "each" ? "Drag on the canvas from far away to near. Every particle flies that way: smoke from under a door, a rain of fire balls." : "Drag from far away to near. The whole effect flies there once, from the playhead on, with keys: one fire ball with its trail."}</p>
    {depthMode === "whole" ? <Row q={{ k: "dframes", label: "Flight in frames", min: 4, max: 240, step: 1, nokey: true }} v={frames} on={(v) => set({ frames: Math.max(2, Math.round(Number(v))) })} /> : null}</Section>;
  return <Section id={tool === "varea" ? "vfx-area" : "vfx-ground"} title={tool === "varea" ? "Draw an effect area" : "Draw a ground"} defaultOpen><div className="seg">{([["round", "Round it"], ["brush", "Paint"], ["box", "Box"]] as const).map(([k, l]) => <button key={k} data-how={k} className={how === k ? "on" : ""} onClick={() => set({ how: k })}>{l}</button>)}</div>
    {how === "brush" ? <Row q={{ k: "awidth", label: "Brush width", min: 4, max: 400, step: 1, nokey: true }} v={width} on={(v) => set({ width: Math.max(2, Number(v)) })} /> : null}
    {tool === "varea" ? <><div className="prop"><span>It starts</span><div className="seg fx-from">{([["in", "Inside", "It starts everywhere inside your drawing"], ["edge", "Edges", "It starts along the edges of your drawing: the middle stays free"]] as const).map(([k, l, t]) => <button key={k} data-from={k} title={t} className={from === k ? "on" : ""} onClick={() => { set({ from: k }); onSel({ born: k }); }}>{l}</button>)}</div></div>
      <label className="prop chk" title="Off = the effect flies free. On = nothing of it shows outside your drawing: a window of a burning house, a hole in a wall"><input type="checkbox" data-fx="a-cut" checked={clip} onChange={(e) => { set({ clip: e.target.checked }); onSel({ clip: e.target.checked, ...(e.target.checked ? { soft: 6 } : {}) }); }} /><span>Cut off at the edge (a window)</span></label></> : null}
    <p className="dim always">{tool === "varea" ? "The effect comes out of what you draw and flies free from there. Its flames, puffs and sparks get the size that fits the drawing. With an effect selected it moves there; draw more to add more places. Nothing selected: the effect picked in the library is made there." : "Draw the floor as you see it: its top edge is the back, its bottom edge the front. Draw another one for a balcony, a table or a street outside."}</p></Section>; }
// ---- a drawn ground / area that is selected ----
function GuideBox({ n }: { n: ShapeNode }) { const g = guideOf(n)!, G = { ...GROUND_DEF, ...g }, put = (p: Partial<Guide>, l: string) => editNode(n.id, (q) => setGuide(q, p), n.name + ": " + l, "gd:" + n.id + l);
  return <Section id={g.role === "area" ? "vfx-area" : "vfx-ground"} title={n.name} defaultOpen>{g.role === "ground" ? <>
    <Row q={{ k: "g-far", label: "Size at the back", min: 0.05, max: 1.5, step: 0.01, nokey: true, tip: "How big a piece is that lands at the back edge; at the front edge it has its full size" }} v={G.far} on={(v) => put({ far: Math.max(0.02, Number(v)) }, "size at the back")} />
    <Row q={{ k: "g-share", label: "Share of the pieces", min: 0, max: 5, step: 0.05, nokey: true, tip: "Two grounds with 1 and 1 get half each, 1 and 3 a quarter and three quarters" }} v={G.share} on={(v) => put({ share: Math.max(0, Number(v)) }, "share")} />
    <Row q={{ k: "g-aim", label: "Thrown toward it", min: 0, max: 1, step: 0.01, nokey: true, tip: "0 = only what happens to fall there, 1 = the blast throws its share exactly onto it" }} v={G.aim} on={(v) => put({ aim: Math.max(0, Math.min(1, Number(v))) }, "aim")} />
    <Row q={{ k: "g-bounce", label: "Bounce", min: 0, max: 1, step: 0.01, nokey: true }} v={G.bounce} on={(v) => put({ bounce: Number(v) }, "bounce")} />
    <Row q={{ k: "g-slide", label: "Grip", min: 0, max: 2, step: 0.01, nokey: true, tip: "0 = slides like on ice, more = stops at once" }} v={G.slide} on={(v) => put({ slide: Number(v) }, "grip")} />
    <p className="dim always">Past its side edges the pieces fall on, to the next ground below. Change its outline with Direct Select (Draw).</p></> : <p className="dim always">An effect shows inside this shape. Move it, key it, link it, or change its outline with Direct Select (Draw).</p>}</Section>; }
// ---- an object that burns away or falls apart ----
function BurnBox({ id, scene }: { id: Id; scene: Scene }) {
  const n = scene.nodes[id], b = burnOf(n)!, put = (k: string, v: string | number | boolean, l: string) => editNode(id, (q) => setBurnP(q, { [k]: v }), `${n.name}: ${l}`, "bn:" + id + k), row = (k: string) => { const q = BURN_BY.get(k)!; return <Row key={k} q={{ ...q, k: "bn-" + k }} v={burnVal(b, k)} kp={{ id, p: BNK + k }} on={(v) => put(k, v, q.label)} />; }, way = String(burnVal(b, "way")), auto = !!burnVal(b, "auto"), keyed = !!scene.anim?.tracks[id]?.[BNK + "amt"]?.length;
  const lines = Object.values(scene.nodes).filter((q) => q.kind === "shape" && q.geom.type === "path" && q.gi === undefined && !emitOf(q) && q.id !== id && q.parent === null), ems = burnEmitters(scene, id);
  return <Section id="vfx-burn" title={"Burns away: " + n.name} defaultOpen>
    <h6>When</h6>{keyed ? null : row("auto")}{auto && !keyed ? <>{row("from")}{row("len")}</> : row("amt")}{row("back")}
    <h6>Way</h6>{row("way")}{way === "point" ? <>{row("px")}{row("py")}</> : null}{way === "path" ? <><label className="prop"><span>Line</span><select data-fx="bn-line" value={String(b.p.line ?? "")} onChange={(e) => put("line", e.target.value, "Line")}><option value="">pick a line you drew (Pen)…</option>{lines.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>{row("along")}</> : null}{["rough", "nsize", "nseed"].map(row)}
    <h6>Edge</h6>{["edge", "glow", "hot", "ember", "char", "dark", "ash", "shift"].map(row)}
    <div className="row2">{ems.length ? <button onClick={() => S().select([fxLayers(scene, ems[0])?.top ?? ems[0]])}>✦ Particles</button> : null}<button onClick={() => S().select([id])}>Object</button><button title="The object is whole again, its ash and sparks go" onClick={() => { const sc = S().doc.scene; S().setScene(setBurn(deleteSelection(sc, ems), id, null), "Take the burning off"); }}>🗑 Off</button></div>
  </Section>;
}
// ---- where the whole effect shows ----
function Where({ L, scene }: { L: { top: Id; list: Id[] }; scene: Scene }) {
  const ems = L.list.filter((id) => emitOf(scene.nodes[id])); if (!ems.length) return null; const a = areaOf(scene.nodes[ems[0]]) ?? { areas: [] }, on = a.areas.filter((id) => scene.nodes[id]), put = (p: Partial<FxArea>, l: string) => S().setScene(setArea(S().doc.scene, ems, p), "Effect area: " + l, "fxa:" + L.top + l);
  const free = Object.values(scene.nodes).filter((n): n is ShapeNode => n.kind === "shape" && !on.includes(n.id) && !emitOf(n) && n.gi === undefined && (guideOf(n) ? guideOf(n)!.role === "area" : n.geom.type === "path" && n.parent === null)), falls = ems.some((id) => Number(emVal(emitOf(scene.nodes[id])!, "gnd")) >= 0 || (scene.mods ?? []).some((m) => m.type === "collide" && m.targets.includes(id)));
  return <Section id="vfx-area" title="Comes out of a drawing" defaultOpen note={on.length ? `${on.length} place${on.length > 1 ? "s" : ""}` : "no"}>
    <div className="row2"><button className="fx-area-draw" onClick={() => useApp.setState({ tool: "varea" })}>▨ Draw an area</button>{falls ? <button onClick={() => useApp.setState({ tool: "vground" })}>⏚ Draw a ground</button> : null}<button onClick={() => useApp.setState({ tool: "vdepth" })}>⤢ Depth</button></div>
    {free.length ? <label className="prop"><span>Use a shape</span><select data-fx="area-pick" value="" onChange={(e) => { if (e.target.value) put({ areas: [...on, e.target.value], ...(on.length ? {} : { born: "in" }) }, "add"); }}><option value="">one you drew…</option>{free.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label> : null}
    {on.length ? <><div className="mod-aff">{on.map((id) => <span key={id} className="chip" onClick={() => S().select([id])}>{scene.nodes[id].name}<button title="Take it out" onClick={(e) => { e.stopPropagation(); put({ areas: on.filter((q) => q !== id) }, "out"); }}>×</button></span>)}</div>
      <Row q={{ k: "a-born", label: "It starts", nokey: true, options: [["in", "Inside it"], ["edge", "From its edges"], ["", "At its own place"]] }} v={a.born ?? ""} on={(v) => put({ born: v as FxArea["born"], ...(v ? { inv: false } : { clip: true }) }, "starts")} />
      {a.born === "edge" ? <Row q={{ k: "a-way", label: "It flies", nokey: true, options: [["", "Its own way"], ["out", "Away from the edge"], ["in", "Inwards"]] }} v={a.way ?? ""} on={(v) => put({ way: v as FxArea["way"] }, "flies")} /> : null}
      {a.born ? <><Row q={{ k: "a-size", label: "Size there", min: 0.2, max: 4, step: 0.01, nokey: true, tip: "1 = the size that fits your drawing by itself: small flames on a thin line, big ones on a wide place" }} v={a.size ?? 1} on={(v) => put({ size: Math.max(0.05, Number(v)) }, "size there")} />
        <Row q={{ k: "a-dens", label: "How dense", min: 0.1, max: 4, step: 0.01, nokey: true, tip: "1 = as thick as the effect is in its own place" }} v={a.dens ?? 1} on={(v) => put({ dens: Math.max(0.02, Number(v)) }, "how dense")} />
        <Row q={{ k: "a-far", label: "Size at its top", min: 0.05, max: 1.5, step: 0.01, nokey: true, tip: "A lake or a street runs away from you: what is higher up in the drawing is further away, so smaller" }} v={a.far ?? 1} on={(v) => put({ far: Math.max(0.02, Number(v)) }, "size at the top")} /></> : null}
      {a.born ? <Row q={{ k: "a-clip", label: "Cut off at the edge (a window)", bool: true, nokey: true }} v={!!a.clip} on={(v) => put({ clip: !!v }, "cut off")} /> : null}
      <Row q={{ k: "a-inv", label: "Everywhere but there", bool: true, nokey: true }} v={!!a.inv} on={(v) => put({ inv: !!v, ...(v ? { born: "" } : { born: "in" }) }, "everywhere but there")} />
      {a.clip || a.inv || !a.born ? <Row q={{ k: "a-soft", label: "Soft edge", min: 0, max: 200, step: 1, nokey: true }} v={a.soft ?? 0} on={(v) => put({ soft: Math.max(0, Number(v)) }, "soft edge")} /> : null}</> : null}
    {falls ? <Row q={{ k: "a-gnd", label: "Lands on the drawn grounds", bool: true, nokey: true }} v={!a.noGround} on={(v) => put({ noGround: !v }, "grounds")} /> : null}
  </Section>;
}
function CursorBox({ sel }: { sel: boolean }) { const { pick, redo } = useVfx(); return <Section id="vfx-cursor" title="Cursor paint" defaultOpen>
    <p className="always">Draws with: <b>{redo && sel ? "the selected effect (new path)" : pickName(pick)}</b></p><p className="dim always">Pick a card below, then press on the canvas and draw. The effect is made by the drawing, not by the click.</p>
    <label className="prop chk" title="The path of the selected effect is drawn again, its settings stay"><input type="checkbox" className="fx-redo" checked={redo && sel} disabled={!sel} onChange={(e) => useVfx.setState({ redo: e.target.checked })} /><span>Draw the selected effect again</span></label></Section>; }
export function VfxPanel() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), layer = useVfx((q) => q.layer), L = fxLayers(scene, sel[0]);
  const cur = L ? (layer && L.list.includes(layer) ? layer : L.list.includes(sel[0]) ? sel[0] : L.list[L.list.length - 1]) : null, n = cur ? scene.nodes[cur] : undefined;
  const tool = useApp((s) => s.tool), src = L?.list.map((id) => emitOf(scene.nodes[id])?.src).find((q) => burnOf(scene.nodes[q ?? ""])), burnId = src ?? sel.find((id) => burnOf(scene.nodes[id])) ?? null;
  return <div className="fxp">
    {tool === "vcursor" ? <CursorBox sel={!!L} /> : null}{["varea", "vground", "vdepth"].includes(tool) ? <DrawBox tool={tool} /> : null}
    {sel[0] && guideOf(scene.nodes[sel[0]]) ? <GuideBox n={scene.nodes[sel[0]] as ShapeNode} /> : null}
    <Library top={L?.top ?? null} />
    <Match scene={scene} />
    {burnId ? <BurnBox key={burnId} id={burnId} scene={scene} /> : null}
    {L ? <Whole L={L} scene={scene} cur={cur} /> : null}
    {L ? <Where L={L} scene={scene} /> : null}
    {n && emitOf(n) ? <EmitterUI key={n.id} id={n.id} top={L!.top} scene={scene} /> : n && sfxOf(n) ? <ShaderUI key={n.id} id={n.id} top={L!.top} scene={scene} /> : <p className="dim always">Select an effect (click its ✦ mark on the canvas) to change its settings.</p>}
  </div>;
}
