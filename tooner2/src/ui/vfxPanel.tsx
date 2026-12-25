// The VFX panel (F1, the owner's mockup 1-VFX-mode / 2-all-settings): the effects library, then everything about the selected effect -
// where it comes from, how it is drawn (particles, one melting shape, a flame ribbon, or a shader on a shape), movement, forces.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MODK } from "../core/anim";
import { newDoc } from "../core/doc";
import { FORCES, addForce, fxDemo, fxLayers, packFx, zoneGeom, type FxPack } from "../core/fxScene";
import { PHYS, modMeta, type Modifier } from "../core/mods";
import { ARTS } from "../core/particleArt";
import { VFX_PRESETS, applyVfx, presetOf } from "../core/particlePresets";
import { EMK, EM_BY, emVal, emitOf, setEmit, type EmitVal, type Emitter } from "../core/particles";
import { SFX_PARAMS, SFX_PRESETS, SXK, setSfx, sfxOf, sfxPreset, sfxVal, type Sfx, type SfxVal } from "../core/shaderFx";
import type { Id, Scene, ShapeNode } from "../core/types";
import { artThumb, fxPic } from "./fxThumbs";
import { KeyBtn, LinkEditor } from "./Panels";
import { savePreset, usePresetList } from "./presetStore";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { Section } from "./Section";
import { useApp } from "./store";
import { clientToWorld } from "./Viewport";
import { hitTest } from "./hit";
import { putEffect, useVfx } from "./vfxTools";
import { sfxPreset as isShader } from "../core/shaderFx";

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
      const [wx, wy] = clientToWorld(ev.clientX, ev.clientY); putEffect(pick, [wx, wy], useVfx.getState().stick || isShader(pick)?.aura ? hitTest(S().doc.scene, wx, wy, 4 / S().view.zoom) : null); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", done);
  };
  return { onPointerDown: down, onClick: () => { if (!moved.current) putEffect(pick); }, onDragStart: (e: React.DragEvent) => e.preventDefault() };
}
function Card({ id, label, note, data }: { id: string; label: string; note: string; data?: FxPack }) {
  const pick = useVfx((q) => q.pick), [src, setSrc] = useState(""), d = useCardDrag(id);
  useEffect(() => { let live = true; void fxPic(id, data).then((u) => { if (live) setSrc(u); }); return () => { live = false; }; }, [id, data]);
  return <button className={"fx-card" + (pick === id ? " on" : "")} data-vfx={id} title={`${label}: ${note}`} {...d}>{src ? <img src={src} alt="" draggable={false} /> : <i className="fx-wait" />}<span>{label}</span></button>;
}
const GROUPS: [string, string[]][] = [
  ["Weather and air", ["rain", "storm", "snow", "blizzard", "fog", "motes", "fireflies", "thunder"]],
  ["Fire, smoke and magic", ["fire", "glowfire", "comet", "comet2", "sx-spirit", "embers", "sparks", "smoke", "sx-smoke", "puff", "blacksmoke", "sx-flame"]],
  ["Hits, water and ground", ["hit", "shockwave", "debris", "crack", "dust", "splash", "ripple", "confetti"]],
  ["On an object or character", SFX_PRESETS.filter((q) => q.aura).map((q) => q.id)],
];
function Library({ top }: { top: Id | null }) {
  const mine = usePresetList<FxPack>("vfx"), stick = useVfx((q) => q.stick), [name, setName] = useState(""), left = VFX_PRESETS.filter((q) => !q.part && !GROUPS.some((g) => g[1].includes(q.id))).map((q) => q.id);
  const demo = () => { void fxDemo().then((scene) => { S().newTab({ ...newDoc("Demo: VFX"), scene }); useApp.setState({ timeline: true, selection: [] }); S().setFrame(0); useApp.setState({ playing: true }); requestAnimationFrame(() => { const el = document.querySelector(".t2-viewport") as HTMLElement | null; if (el) S().setView({ cx: scene.frame.w / 2, cy: scene.frame.h / 2, zoom: Math.min((el.clientWidth - 40) / scene.frame.w, (el.clientHeight - 40) / scene.frame.h) }); }); S().say("Demo in its own tab: snow, two fires and a trail that flies on two keyed values. Click a ✦ mark to see its settings"); }); };
  const save = () => { const sc = S().doc.scene; if (!top || !sc.nodes[top]) { S().say("Select an effect first (click its ✦ mark), then save it"); return; } const nm = name.trim() || sc.nodes[top].name; void savePreset("vfx", nm, packFx(sc, top)).then(() => { S().say(`"${nm}" saved: it is under User Created`); setName(""); }).catch((e) => S().say(String(e))); };
  return <Section id="vfx-lib" title="Effects library" defaultOpen>
    {[...GROUPS, ...(left.length ? [["More", left] as [string, string[]]] : [])].map(([g, ids]) => <div key={g}><h6>{g}</h6><div className="fx-grid">{ids.map((id) => { const q = presetOf(id) ?? sfxPreset(id); return q ? <Card key={id} id={id} label={q.label} note={q.note} /> : null; })}</div></div>)}
    <UserCreatedHead kind="vfx" count={mine.length} />
    {mine.length ? <div className="fx-grid">{mine.map((p) => <div key={p.id + p.created} className="fx-mine"><Card id={"mine:" + p.id} label={p.name} note="Your own effect" data={p.data} /><PresetActions p={p} /></div>)}</div> : null}
    <div className="row2"><input className="fx-name" placeholder="Name for your effect" value={name} onChange={(e) => setName(e.target.value)} /><button className="fx-save" disabled={!top} title="Keep the selected effect with all its layers, settings, forces and keys" onClick={save}>💾 Save as mine</button></div>
    <div className="row2"><button className="fx-demo" onClick={demo}>▶ Demo</button></div>
    <label className="prop chk" title="An effect you place on an object moves along with it"><input type="checkbox" className="fx-stick" checked={stick} onChange={(e) => useVfx.setState({ stick: e.target.checked })} /><span>Placed on an object: follow it</span></label>
    <p className="dim always">Click an effect to add it, or drag it onto the canvas.</p>
  </Section>;
}

// ---- the selected emitter ----
type Kind = "drawn" | "melt" | "ribbon";
const kindOf = (e: Emitter): Kind => (emVal(e, "ribbon") ? "ribbon" : emVal(e, "merge") ? "melt" : "drawn");
const HOT = { c0: "Hottest colour", c1: "Hot colour", c2: "Cooler colour", c3: "Oldest colour" } as Record<string, string>;
function EmitterUI({ id, top, scene }: { id: Id; top: Id; scene: Scene }) {
  const n = scene.nodes[id] as ShapeNode, e = emitOf(n)!, K = kindOf(e);
  const set = (p: Record<string, EmitVal>, label: string, key?: string) => editNode(id, (q) => setEmit(q, {}, p), `${n.name}: ${label}`, key);
  const R = (k: string, label?: string): ReactNode => { const q = EM_BY.get(k)!; return <Row key={k} q={q} label={label} v={emVal(e, k)} kp={{ id, p: EMK + k }} on={(v) => (k === "zone" ? zone(String(v)) : set({ [k]: v }, q.label, "em:" + id + k))} />; };
  const zone = (z: string) => editNode(id, (q) => ({ ...setEmit(q, {}, { zone: z }), geom: zoneGeom(z, q.geom) }), "Comes from");
  const kind = (k: Kind) => set(k === "ribbon" ? { ribbon: true } : { ribbon: false, merge: k === "melt", ...(Number(emVal(e, "rate")) < 1 && emVal(e, "mode") === "flow" ? { rate: 60 } : {}) }, "Drawn as");
  const z = String(emVal(e, "zone")), burst = emVal(e, "mode") === "burst", g = n.geom, others = scene.root.map((r) => scene.nodes[r]).filter((q) => q && q.id !== top && q.id !== id);
  const core = K === "ribbon" || (K === "melt" && Number(emVal(e, "core")) > 0), cols = String(emVal(e, "cols")).split(",").filter(Boolean), Cc = (k: string) => R(k, core ? HOT[k] : undefined);
  const geomNum = (label: string, v: number, f: (v: number) => ShapeNode["geom"]) => <Row q={{ k: "geo-" + label, label, min: 1, max: 4000, step: 1, nokey: true }} v={Math.round(v)} on={(w) => editNode(id, (q) => ({ ...q, geom: f(Number(w)) }), label, "geo:" + id + label)} />;
  const lineW = g.type === "path" ? (() => { const m = /^M (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) \2$/.exec(g.d); return m ? +m[3] - +m[1] : null; })() : null, lineY = g.type === "path" ? +(/^M -?[\d.]+ (-?[\d.]+)/.exec(g.d)?.[1] ?? 0) : 0;
  return <>
    <Section id="vfx-emit" title={"Emitter: " + n.name} defaultOpen>
      <h6>Drawn as</h6><div className="seg fx-kind">{([["drawn", "Particles"], ["melt", "One shape"], ["ribbon", "Flame ribbon"]] as [Kind, string][]).map(([k, l]) => <button key={k} data-kind={k} className={K === k ? "on" : ""} title={k === "drawn" ? "Every particle is its own drawing" : k === "melt" ? "The particles join into one shape drawn by a shader (fire, clouds, fog)" : "One flowing shape drawn by a shader (trails, projectiles)"} onClick={() => kind(k)}>{l}</button>)}</div>
      {K !== "ribbon" ? <>
        {R("zone")}
        {z === "area" && g.type === "rect" ? <>{geomNum("Area width", g.w, (w) => ({ ...g, w }))}{geomNum("Area height", g.h, (h) => ({ ...g, h }))}</> : null}
        {z === "line" && lineW !== null ? geomNum("Line length", lineW, (w) => ({ type: "path", d: `M ${-w / 2} ${lineY} L ${w / 2} ${lineY}` })) : null}
        {z === "shape" ? <><label className="prop"><span>Which shape</span><select data-fx="src" value={e.src ?? ""} onChange={(ev) => editNode(id, (q) => setEmit(q, { src: ev.target.value || undefined }), "Comes from a shape")}><option value="">its own outline</option>{others.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>{R("edge")}</> : null}
        {z === "cursor" ? <button className="fx-rec" onClick={() => useApp.setState({ tool: "vcursor" })}>🖱 {e.cur?.length ? "Record the cursor again" : "Record with the cursor"}</button> : null}
        {R("mode")}
        {burst ? <>{R("count")}{R("every")}</> : R("rate")}
      </> : null}
      {R("life", K === "ribbon" ? "Length (s)" : undefined)}{K !== "ribbon" ? <>{R("lifeVar")}{R("pre")}{R("start")}{R("stop")}</> : null}{R("seed")}
      <label className="prop"><span>Start again from</span><select data-fx="again" value="" onChange={(ev) => { if (ev.target.value) S().setScene(applyVfx(S().doc.scene, id, ev.target.value), "Effect: " + (presetOf(ev.target.value)?.label ?? "")); }}><option value="">{presetOf(e.preset)?.label ?? "a preset"}…</option>{VFX_PRESETS.filter((q) => !q.also && !q.sfx).map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select></label>
    </Section>
    <Section id="vfx-look" title="Look" defaultOpen>
      {K === "drawn" ? <><h6>Drawing</h6><div className="fx-arts">{ARTS.map((a) => <button key={a.id} data-art={a.id} className={"fx-art" + (a.id === e.art && !e.pics?.length ? " on" : "")} title={a.label} onClick={() => editNode(id, (q) => setEmit(q, { art: a.id, pics: undefined }), "Drawing: " + a.label)}><img src={artThumb(a.id)} alt="" /></button>)}</div>
        <label className="prop"><span>Your own drawing</span><select data-fx="pics" value="" onChange={(ev) => { const v = ev.target.value; if (v) editNode(id, (q) => setEmit(q, { pics: [...(e.pics ?? []), v] }), "Own drawing"); }}><option value="">🖼 pick one from the scene…</option>{others.filter((q) => !e.pics?.includes(q.id)).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
        {e.pics?.length ? <div className="mod-aff">{e.pics.map((p) => <span key={p} className="chip">{scene.nodes[p]?.name ?? "(gone)"}<button title="Take it out" onClick={() => editNode(id, (q) => { const l = e.pics!.filter((w) => w !== p); return setEmit(q, { pics: l.length ? l : undefined }); }, "Own drawing out")}>×</button></span>)}</div> : null}</> : null}
      <h6>Size</h6>{R("size", K === "ribbon" ? "Thickness" : undefined)}{K !== "ribbon" ? ["sizeVar", "s0", "s1", "s2", "mid"].map((k) => R(k)) : ["rhead", "rtail"].map((k) => R(k))}
      <h6>{K === "drawn" ? "Colour" : "Colours, hot to cool"}</h6>
      {K === "drawn" ? <div className="seg">{EM_BY.get("cmode")!.options!.map(([o, l]) => <button key={o} data-fx="cmode" data-v={o} className={emVal(e, "cmode") === o ? "on" : ""} onClick={() => set({ cmode: o }, "Colour")}>{l}</button>)}</div> : null}
      {K === "drawn" && emVal(e, "cmode") === "random" ? <div className="fx-cols">{cols.map((c, i) => <span key={i}><input type="color" value={c} onChange={(ev) => set({ cols: cols.map((q, j) => (j === i ? ev.target.value : q)).join(",") }, "Colours", "em:" + id + "cols" + i)} />{cols.length > 1 ? <button title="Take it out" onClick={() => set({ cols: cols.filter((_, j) => j !== i).join(",") }, "Colours")}>×</button> : null}</span>)}<button className="fx-addcol" onClick={() => set({ cols: [...cols, "#ffffff"].join(",") }, "Colours")}>+</button></div>
        : <>{Cc("c0")}{Cc("c1")}{Cc("c2")}{core ? Cc("c3") : null}{K === "ribbon" ? R("rc4") : null}</>}
      {K === "drawn" ? <>{R("cVar")}{R("shade")}{R("dk")}{Number(emVal(e, "dk")) > 0 ? R("dkc") : null}</> : null}
      {K === "ribbon" ? <>{R("rcool")}{R("blend")}<h6>Flame drawing</h6>{["lick", "rwarp", "redge"].map((k) => R(k))}{R("dark", "Dark pools")}{R("strand", "Thin dark strands")}</> : null}
      {K === "melt" ? <><h6>The shape</h6>{R("melt")}{emVal(e, "melt") ? R("fuse") : null}{R("core")}{core ? ["hot", "lick", "blend", "ageFade"].map((k) => R(k)) : null}{R("cut")}{Number(emVal(e, "cut")) > 0 ? <>{R("dark")}{R("strand")}</> : null}{["soft", "wob", "line", "seam"].map((k) => R(k))}{Number(emVal(e, "line")) || Number(emVal(e, "seam")) || Number(emVal(e, "dark")) ? R("lc") : null}{R("shade")}</> : null}
      <h6>Fade and light</h6>{R("op")}
      {K === "drawn" ? ["fin", "fout", "glow", "glowSize", "tw", "twf"].map((k) => R(k)) : null}{K === "ribbon" ? R("ageFade", "Tail fades") : null}{K !== "drawn" ? R("halo") : null}{R("add")}{K !== "ribbon" ? <>{R("clip", "Flat base")}{R("flat")}{R("lit")}</> : null}
    </Section>
    <Section id="vfx-move" title="Movement" defaultOpen>
      {K === "ribbon" ? <>{["speed", "dir", "rslow", "rlift", "wave", "wavef", "rflow", "twos"].map((k) => R(k))}<p className="dim always">Moving the effect itself (keys, a path, an object it follows) also draws the tail out behind it.</p></>
        : ["speed", "speedVar", "dir", "spread", ...(z === "shape" ? ["out"] : []), "wave", "wavef", "wind", "wan", "wanf", ...(K === "drawn" ? ["spin", "spinVar", "tum"] : []), "str", "align", "carry", "follow", "deep"].map((k) => R(k))}
    </Section>
    <Forces id={id} top={top} scene={scene} ribbon={K === "ribbon"}>{K !== "ribbon" ? <>{R("land")}{R("strip")}{emVal(e, "land") === "splash" ? R("spl") : null}</> : null}</Forces>
  </>;
}
function Forces({ id, top, scene, ribbon, children }: { id: Id; top: Id; scene: Scene; ribbon: boolean; children: ReactNode }) {
  const mods = (scene.mods ?? []).filter((m) => (m.targets.includes(id) && PHYS.includes(m.type)) || (m.type === "path" && (m.targets.includes(id) || m.targets.includes(top)))), hasFloor = mods.some((m) => m.type === "collide");
  const shapes = Object.values(scene.nodes).filter((q) => q.kind === "shape" && q.gi === undefined && !emitOf(q) && !sfxOf(q)?.hide && (q.geom.type === "path" || q.parent === null));
  return <Section id="vfx-force" title="Forces and follow" defaultOpen>
    <div className="fx-add">{FORCES.filter(([t]) => (t === "path" || !ribbon)).map(([t, l]) => <button key={t} data-force={t} title={modMeta(t).note} onClick={() => S().setScene(addForce(S().doc.scene, t, id, top), "Force: " + l)}>+ {modMeta(t).icon} {l}</button>)}</div>
    {ribbon ? <p className="dim always">A ribbon is one drawn shape: it follows paths and objects; the other forces are for particles.</p> : null}
    {mods.map((m) => { const meta = modMeta(m.type); return <div key={m.id} className="fx-force" data-mod={m.id}>
      <div className="fx-fh"><input type="checkbox" checked={m.on} title="On / off" onChange={(e) => editMod(m.id, (q) => ({ ...q, on: e.target.checked }), "Force on / off")} /><span>{meta.icon} {FORCES.find((q) => q[0] === m.type)?.[1] ?? meta.label}</span><button title="Take it away" onClick={() => { const sc = S().doc.scene; S().setScene({ ...sc, mods: (sc.mods ?? []).filter((q) => q.id !== m.id) }, "Remove force"); }}>🗑</button></div>
      {meta.params.filter((q) => !["walls", "bodies", "exact", "px", "spread", "ox", "oy", "oz", "orot", "osw", "osh", "from", "carry", "angular"].includes(q.k)).map((q) => q.node
        ? <label key={q.k} className="prop"><span>{q.label}</span><select data-mp={q.k} value={String(m.p[q.k] || "")} onChange={(e) => editMod(m.id, (w) => ({ ...w, p: { ...w.p, [q.k]: e.target.value } }), "Path")}><option value="">pick a line you drew (Pen)…</option>{shapes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        : <Row key={q.k} q={q as PDef} v={m.p[q.k] as string | number | boolean} kp={{ id: MODK + m.id, p: "p." + q.k }} on={(v) => editMod(m.id, (w) => ({ ...w, p: { ...w.p, [q.k]: v } }), m.name + ": " + q.label, "mp:" + m.id + q.k)} />)}
    </div>; })}
    {hasFloor ? children : null}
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

export function VfxPanel() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), layer = useVfx((q) => q.layer), L = fxLayers(scene, sel[0]);
  const cur = L ? (layer && L.list.includes(layer) ? layer : L.list.includes(sel[0]) ? sel[0] : L.list[L.list.length - 1]) : null, n = cur ? scene.nodes[cur] : undefined;
  return <div className="fxp">
    <Library top={L?.top ?? null} />
    {L && L.list.length > 1 ? <div className="fx-layers"><h6>{scene.nodes[L.top]?.name}: layers</h6><div className="row2">{L.list.map((id) => <button key={id} data-layer={id} className={id === cur ? "on" : ""} onClick={() => useVfx.setState({ layer: id })}>{scene.nodes[id].name}</button>)}</div></div> : null}
    {n && emitOf(n) ? <EmitterUI key={n.id} id={n.id} top={L!.top} scene={scene} /> : n && sfxOf(n) ? <ShaderUI key={n.id} id={n.id} top={L!.top} scene={scene} /> : <p className="dim always">Select an effect (click its ✦ mark on the canvas) to change its settings.</p>}
  </div>;
}
