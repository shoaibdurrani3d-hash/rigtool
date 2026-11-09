// Face rig 2.0 panel: expressions, the control sliders (build your own), parts,
// the head sphere, emotions (marks + colours), colours and lip sync.
import { useState } from "react";
import type { Ease, FaceRigLayer, FRPart } from "../engine/types";
import { applyExpression, applyVisemes, blinkAt, CONTROLS, CTRL, cv, emotionExpr, EXPR_KEYS, EXPRESSIONS, EYE_SWAPS, removeExpr, type Anim } from "../facerig/controls";
import { importFaceSvg } from "../facerig/import";
import { EMO_PRESETS, MARKS, MARK_STYLES } from "../face/marks";
import { COLOR_EVENTS } from "../face/colors";
import { autoCues, parseRhubarb, textCues } from "../face/lipsync";
import { TrackNum } from "./PartCard";
import { AnimPaint } from "./AppearanceEditor";
import { Check, EASES, Num } from "./controls";
import { usePanelStore } from "./store";
import { pickArt } from "./RigPanel";
import { pickFile } from "./bridge";

const TABS = ["Expressions", "Create", "Parts", "Head", "Emotions", "Colours", "Lip sync"] as const;
let seq = 0;
const nid = (p: string) => p + Date.now().toString(36) + (seq++).toString(36);

export default function FaceRigPanel({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>(() => { try { return (localStorage.getItem("tooner.rigTab") as never) || "Expressions"; } catch { return "Expressions"; } });
  const [A, setA] = useState<Anim>({ ease: "overshoot", frames: 6 });
  const upd = (fn: (l: FaceRigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as FaceRigLayer));
  const hosts = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const go = (x: (typeof TABS)[number]) => { setTab(x); try { localStorage.setItem("tooner.rigTab", x); } catch { /* ignore */ } };
  return (
    <>
      <h4>{L.name} <small>face rig · {L.set}</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Sits on</span>
        <select value={L.attach?.layer || ""} onChange={(e) => upd((l) => { l.attach = e.target.value ? { layer: e.target.value } : null; if (e.target.value && l.scale > 1.5) l.scale = 1; })}>
          <option value="">Free (in the scene)</option>{hosts.map((h) => <option key={h.id} value={h.id}>{h.name}'s head</option>)}
        </select>
      </div>
      <Num label="Size" value={L.scale} min={0.1} max={5} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      {!L.attach && <><Num label="X" value={L.x} min={-500} max={2500} onChange={(v) => upd((l) => { l.x = v; })} /><Num label="Y" value={L.y} min={-500} max={1500} onChange={(v) => upd((l) => { l.y = v; })} /></>}
      <div className="facetabs">{TABS.map((x) => <button key={x} className={tab === x ? "on" : ""} onClick={() => go(x)}>{x}</button>)}</div>
      <div className="animrow">
        <select value={A.ease} onChange={(e) => setA({ ...A, ease: e.target.value as Ease })} title="How the face moves into the next expression">{EASES.map((e) => <option key={e} value={e}>{e}</option>)}</select>
        <label title="Frames to get there">frames <input type="number" className="num tiny" value={A.frames} min={0} max={120} onChange={(e) => setA({ ...A, frames: Number(e.target.value) })} /></label>
      </div>
      {tab === "Expressions" && <Expressions L={L} A={A} />}
      {tab === "Create" && <Create L={L} />}
      {tab === "Parts" && <Parts L={L} />}
      {tab === "Head" && <Head L={L} />}
      {tab === "Emotions" && <Emotions L={L} A={A} />}
      {tab === "Colours" && <Colours L={L} />}
      {tab === "Lip sync" && <LipSync L={L} />}
    </>
  );
}

function Expressions({ L, A }: { L: FaceRigLayer; A: Anim }) {
  const s = usePanelStore();
  const fps = s.project.fps, mine = s.project.faceExprs || [];
  const apply = (n: string, v: Record<string, number>) => s.updateLayer(L.id, (l) => { applyExpression(l as FaceRigLayer, n, v, s.time, fps, A); });
  return (
    <>
      <div className="grid-btns">{EXPRESSIONS.map((e) => <button key={e.n} onClick={() => apply(e.n, e.v)}>{e.n}</button>)}</div>
      <h5>My expressions</h5>
      {mine.length ? <div className="grid-btns">{mine.map((e, i) => <button key={i} onClick={() => apply(e.name, e.v)} onContextMenu={(ev) => { ev.preventDefault(); if (confirm("Delete “" + e.name + "”?")) s.commit((p) => { p.faceExprs = (p.faceExprs || []).filter((_, j) => j !== i); }); }} title="Right-click to delete">★ {e.name}</button>)}</div>
        : <div className="hint">Build one in the Create tab and save it: it works on every face rig in the project.</div>}
      <div className="presets"><button onClick={() => s.updateLayer(L.id, (l) => blinkAt(l as FaceRigLayer, s.time, fps))}>Blink</button></div>
      <h5>On this face ({(L.exprs || []).length})</h5>
      {(L.exprs || []).length > 0 ? <div className="facelist">{(L.exprs || []).slice().sort((a, b) => a.t - b.t).map((x) => (
        <div key={x.id} onClick={() => s.setTime(x.t)} title="Click to jump there"><span>{x.name} · f {Math.round(x.t * fps)}</span>
          <button className="mini" title="Remove (with its keys, marks and colours)" onClick={(e) => { e.stopPropagation(); s.updateLayer(L.id, (l) => removeExpr(l as FaceRigLayer, x.id)); }}>×</button></div>))}</div>
        : <div className="hint">Expressions land at the playhead as green blocks on the face's timeline row: select one and press Delete, or drag it.</div>}
    </>
  );
}

function Create({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const [link, setLink] = useState(true);
  const [name, setName] = useState("My expression");
  const t = s.time;
  const set = (k: string, v: number) => s.setTrackValue(L.id, k, v);
  const both = (k: string, label: string) => {
    const c = CTRL[k.replace("*", "L")];
    return <Num key={k} label={label} value={cv(L, k.replace("*", "L"), t)} min={c.min} max={c.max} step={c.step || 0.01} onChange={(v) => { set(k.replace("*", "L"), v); set(k.replace("*", "R"), v); }} />;
  };
  const T = (k: string) => { const c = CTRL[k]; return <TrackNum key={k} L={L as never} k={k} label={c.label} min={c.min} max={c.max} step={c.step || 0.01} />; };
  const pad = (
    <div className="pad">{[[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([x, y], i) => (
      <button key={i} onClick={() => { set("look.x", x); set("look.y", y); }}>{["↖", "↑", "↗", "←", "●", "→", "↙", "↓", "↘"][i]}</button>))}</div>
  );
  function save() {
    const v: Record<string, number> = {};
    for (const k of [...EXPR_KEYS, "look.x", "look.y"]) { const x = cv(L, k, t); if (Math.abs(x - (CTRL[k]?.def ?? 0)) > 1e-3) v[k] = Math.round(x * 1000) / 1000; }
    s.commit((p) => { p.faceExprs = [...(p.faceExprs || []), { name: name.trim() || "My expression", v }]; });
  }
  return (
    <>
      <div className="hint">Every slider is keyable (⏱): move them at different frames to animate, or set a face and save it as an expression.</div>
      <h5>Eyes</h5>
      <div className="padrow">{pad}<div style={{ flex: 1 }}>{T("look.x")}{T("look.y")}{T("pupil.size")}</div></div>
      <div className="prop"><span className="lbl">Eye style</span>
        <select value={Math.round(cv(L, "eye.swap", t))} onChange={(e) => set("eye.swap", Number(e.target.value))}>{EYE_SWAPS.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
      </div>
      <Check label="Both sides together" value={link} onChange={setLink} />
      {link ? <>{both("eye*.blink", "Blink")}{both("eye*.squint", "Squint")}{both("eye*.wide", "Wide")}{both("eye*.lid", "Lid (sad ↔ angry)")}</>
        : <>{["L", "R"].flatMap((sd) => [T(`eye${sd}.blink`), T(`eye${sd}.squint`), T(`eye${sd}.wide`), T(`eye${sd}.lid`)])}</>}
      <h5>Brows</h5>
      {link ? <>{both("brow*.raise", "Raise")}{both("brow*.inner", "Inner (angry ↔ sad)")}{both("brow*.outer", "Outer")}</>
        : <>{["L", "R"].flatMap((sd) => [T(`brow${sd}.raise`), T(`brow${sd}.inner`), T(`brow${sd}.outer`)])}</>}
      <h5>Mouth</h5>
      {["mouth.open", "mouth.wide", "mouth.smile", "mouth.skew", "mouth.teeth", "mouth.tongue", "mouth.x", "mouth.y"].map(T)}
      <h5>Cheeks</h5>{T("cheek.blush")}
      <div className="prop"><span className="lbl">Save as</span><input value={name} onChange={(e) => setName(e.target.value)} /><button className="mini" onClick={save} title="Save the face at the playhead as an expression (works on every face rig)">Save</button></div>
      <div className="presets"><button onClick={() => { for (const k of [...EXPR_KEYS, "look.x", "look.y"]) set(k, CTRL[k].def); }} title="Every control back to its rest value (at the playhead)">Reset face</button></div>
    </>
  );
}

function Parts({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const [open, setOpen] = useState<string | null>(null);
  const upd = (id: string, fn: (p: FRPart) => void) => s.updateLayer(L.id, (l) => { const P = (l as FaceRigLayer).parts.find((q) => q.id === id); if (P) fn(P); });
  async function addFrom(replaceRole?: FRPart) {
    const f = await pickArt();
    if (!f) return;
    try {
      const imp = importFaceSvg(new TextDecoder().decode(new Uint8Array(f.data)));
      s.updateLayer(L.id, (l) => {
        const R = l as FaceRigLayer;
        const incoming = replaceRole ? imp.parts.filter((p) => p.role === replaceRole.role && (!replaceRole.side || p.side === replaceRole.side)) : imp.parts;
        for (const p of incoming) {
          const i = R.parts.findIndex((q) => q.role === p.role && q.side === p.side);
          if (i >= 0) R.parts[i] = { ...p, id: R.parts[i].id }; else R.parts.push(p);
        }
      });
      if (imp.warnings.length) alert(imp.warnings.join("\n"));
    } catch (e) { alert("Could not read this SVG: " + (e as Error).message); }
  }
  return (
    <>
      <div className="facelist parts">{L.parts.map((P) => (
        <div key={P.id} className={open === P.id ? "sel" : ""} onClick={() => setOpen(open === P.id ? null : P.id)}>
          <input type="checkbox" checked={P.visible} onClick={(e) => e.stopPropagation()} onChange={(e) => upd(P.id, (q) => { q.visible = e.target.checked; })} title="Show / hide" />
          <span>{P.name}{P.mirrored ? " (mirrored)" : ""}</span>
          <button className="mini" title="Remove this part" onClick={(e) => { e.stopPropagation(); s.updateLayer(L.id, (l) => { const R = l as FaceRigLayer; R.parts = R.parts.filter((q) => q.id !== P.id); }); }}>×</button>
        </div>))}
      </div>
      {(() => {
        const P = L.parts.find((q) => q.id === open);
        if (!P) return <div className="hint">Click a part to edit it. Every part is optional: hide or remove what you don't want.</div>;
        return (
          <div className="part-editor">
            <Num label="X" value={P.dx} min={-80} max={80} onChange={(v) => upd(P.id, (q) => { q.dx = v; })} />
            <Num label="Y" value={P.dy} min={-80} max={80} onChange={(v) => upd(P.id, (q) => { q.dy = v; })} />
            <Num label="Size" value={P.scale} min={0.2} max={3} step={0.01} onChange={(v) => upd(P.id, (q) => { q.scale = v; })} />
            <Num label="Rotate" value={P.rot} min={-180} max={180} onChange={(v) => upd(P.id, (q) => { q.rot = v; })} />
            {P.role !== "head" && <Num label="Depth" value={P.depth} min={-40} max={60} onChange={(v) => upd(P.id, (q) => { q.depth = v; })} />}
            {P.sub.map((q, i) => (
              <div key={q.name + i} className="prop subrow">
                <label className="check"><input type="checkbox" checked={q.visible !== false} onChange={(e) => upd(P.id, (pp) => { pp.sub[i].visible = e.target.checked; })} />{q.name}{Object.keys(q.keys).length ? " · keys: " + Object.keys(q.keys).join(", ") : ""}</label>
                <input type="color" title="Fill" value={q.fill || firstColor(q, "fill") || "#000000"} onChange={(e) => upd(P.id, (pp) => { pp.sub[i].fill = e.target.value; })} />
                <input type="color" title="Line" value={q.stroke || firstColor(q, "stroke") || "#000000"} onChange={(e) => upd(P.id, (pp) => { pp.sub[i].stroke = e.target.value; })} />
                <input type="number" className="num tiny" title="Line width" value={q.width ?? firstWidth(q) ?? 0} min={0} max={30} step={0.5} onChange={(e) => upd(P.id, (pp) => { pp.sub[i].width = Number(e.target.value); })} />
              </div>
            ))}
            <div className="presets"><button onClick={() => addFrom(P)} title="Swap this part for the one in an SVG (same name, e.g. eye_L)">Replace from SVG…</button></div>
          </div>
        );
      })()}
      <div className="presets"><button onClick={() => addFrom()} title="Bring in parts from an SVG (named eye_L, mouth, nose...): matching parts are replaced, new ones added">Add / replace parts from SVG…</button></div>
    </>
  );
}
const firstColor = (q: FRPart["sub"][number], kind: "fill" | "stroke") => { for (const it of q.items) for (const a of it.appearance.items) if (a.kind === kind && a.paint.type === "solid") return a.paint.color; return null; };
const firstWidth = (q: FRPart["sub"][number]) => { for (const it of q.items) for (const a of it.appearance.items) if (a.kind === "stroke") return a.width; return null; };

function Head({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: FaceRigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as FaceRigLayer));
  return (
    <>
      <Check label="Head turns on a sphere" value={L.sphere.on} onChange={(v) => upd((l) => { l.sphere = { ...l.sphere, on: v }; })} />
      {L.sphere.on && <Num label="Flat ↔ full sphere" value={L.sphere.flat} min={0} max={1} step={0.01} onChange={(v) => upd((l) => { l.sphere = { ...l.sphere, flat: v }; })} />}
      <div className="hint">{L.sphere.on ? "Features ride the surface of a hidden sphere: they curve around the head, the far eye narrows, the nose sticks out. Flat slides them like a card; full curves them all the way." : "Off: the face stays flat (no head turns in this scene)."}</div>
      {["head.turn", "head.nod", "head.tilt"].map((k) => <TrackNum key={k} L={L as never} k={k} label={CTRL[k].label + "°"} min={CTRL[k].min} max={CTRL[k].max} step={1} />)}
      {L.attach && <Check label="Turn with the character and the camera" value={!!L.autoTurn} onChange={(v) => upd((l) => { l.autoTurn = v; })} />}
    </>
  );
}

function Emotions({ L, A }: { L: FaceRigLayer; A: Anim }) {
  const s = usePanelStore();
  const [cat, setCat] = useState<"Anime" | "Comic" | "Kawaii" | "Western">("Anime");
  const [style, setStyle] = useState<"line" | "flat" | "sticker">("sticker");
  const [col, setCol] = useState(true), [hold, setHold] = useState(2.5);
  const t = s.time, fps = s.project.fps;
  const preset = (n: string) => s.updateLayer(L.id, (l) => {
    const R = l as FaceRigLayer, P = EMO_PRESETS.find((q) => q.n === n)!;
    const ex = EXPRESSIONS.find((e) => e.n === emotionExpr(n))!;
    const src = applyExpression(R, n, ex.v, t, fps, A);
    for (const m of P.marks) R.extras.push({ id: nid("ex"), name: m, kind: "mark", t0: t, t1: t + hold, x: 0, y: 0, scale: 1, rot: 0, style, src });
    if (col && P.color) R.colorEvents.push({ id: nid("ce"), kind: P.color, t, dur: 0.8, hold: Math.max(0, hold - 0.8), amount: 1, src });
  });
  const mark = (m: string) => s.updateLayer(L.id, (l) => { (l as FaceRigLayer).extras.push({ id: nid("ex"), name: m, kind: "mark", t0: t, t1: t + hold, x: 0, y: 0, scale: 1, rot: 0, style }); });
  const active = L.extras.filter((e) => e.t0 <= t && e.t1 >= t);
  return (
    <>
      <div className="seg wide">{(["Anime", "Comic", "Kawaii", "Western"] as const).map((c) => <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="prop"><span className="lbl">Mark style</span><div className="seg">{MARK_STYLES.map((m) => <button key={m} className={style === m ? "on" : ""} onClick={() => setStyle(m)}>{m}</button>)}</div></div>
      <Check label="Colour the face" value={col} onChange={setCol} />
      <Num label="Show for (s)" value={hold} min={0.3} max={20} step={0.1} onChange={setHold} />
      <div className="grid-btns">{EMO_PRESETS.filter((p) => p.cat === cat).map((p) => <button key={p.n} onClick={() => preset(p.n)}>{p.n.replace(cat + " ", "")}</button>)}</div>
      <h5>Marks</h5>
      <div className="grid-btns">{Object.entries(MARKS).map(([k, m]) => <button key={k} onClick={() => mark(k)}>{m.label}</button>)}</div>
      <h5>Showing now ({active.length})</h5>
      <div className="facelist">{active.map((e) => <div key={e.id}><span>{MARKS[e.name]?.label || e.name}</span><button className="mini" onClick={() => s.updateLayer(L.id, (l) => { const R = l as FaceRigLayer; R.extras = R.extras.filter((q) => q.id !== e.id); })}>×</button></div>)}</div>
    </>
  );
}

function Colours({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const [dur, setDur] = useState(0.8), [hold, setHold] = useState(1.5);
  const head = L.parts.find((p) => p.role === "head");
  const skin = head?.sub[0]?.fill || (head ? firstColor(head.sub[0], "fill") : null) || "#f2d0b0";
  return (
    <>
      <h5>Face colour (solid ↔ gradient, keyable)</h5>
      <AnimPaint paint={L.skin || { type: "solid", color: skin }} keys={L.skinKeys} onChange={(p, k) => s.updateLayer(L.id, (l) => { const R = l as FaceRigLayer; R.skin = p; R.skinKeys = k; })} />
      <h5>Colour events</h5>
      <Num label="Fade (s)" value={dur} min={0.1} max={4} step={0.05} onChange={setDur} />
      <Num label="Hold (s)" value={hold} min={0} max={20} step={0.1} onChange={setHold} />
      <div className="grid-btns">{Object.entries(COLOR_EVENTS).map(([k, d]) => <button key={k} onClick={() => s.updateLayer(L.id, (l) => { (l as FaceRigLayer).colorEvents.push({ id: nid("ce"), kind: k, t: s.time, dur, hold, amount: 1 }); })}>{d.label}</button>)}</div>
      {L.colorEvents.length > 0 && <div className="facelist">{L.colorEvents.map((e) => <div key={e.id}><span>{COLOR_EVENTS[e.kind]?.label} @ {e.t.toFixed(2)}s</span><button className="mini" onClick={() => s.updateLayer(L.id, (l) => { const R = l as FaceRigLayer; R.colorEvents = R.colorEvents.filter((q) => q.id !== e.id); })}>×</button></div>)}</div>}
    </>
  );
}

function LipSync({ L }: { L: FaceRigLayer }) {
  const s = usePanelStore();
  const audios = s.project.layers.filter((l) => l.kind === "audio");
  const [aid, setAid] = useState(audios[0]?.id || "");
  const [text, setText] = useState(""), [tdur, setTdur] = useState(2), [msg, setMsg] = useState("");
  const fps = s.project.fps;
  async function rhubarb() {
    const f = await pickFile(".json,.tsv,.txt");
    if (!f) return;
    try {
      const cues = parseRhubarb(await f.text());
      const Au = audios.find((a) => a.id === aid);
      const t0 = Au && Au.kind === "audio" ? Au.start - Au.offset : s.time;
      let n = 0; s.updateLayer(L.id, (l) => { n = applyVisemes(l as FaceRigLayer, cues, t0, fps); }); setMsg(n + " mouth shapes from Rhubarb");
    } catch (e) { alert("Could not read the timing file: " + (e as Error).message); }
  }
  function auto() {
    const Au = audios.find((a) => a.id === aid);
    if (!Au || Au.kind !== "audio") return;
    let n = 0; s.updateLayer(L.id, (l) => { n = applyVisemes(l as FaceRigLayer, autoCues(Au, fps), Au.start, fps); }); setMsg(n + " mouth shapes from the audio");
  }
  return (
    <>
      <div className="prop"><span className="lbl">Audio</span><select value={aid} onChange={(e) => setAid(e.target.value)}><option value="">(none: use the playhead)</option>{audios.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div className="presets"><button onClick={auto} disabled={!aid}>Auto from audio</button><button onClick={rhubarb}>Import Rhubarb…</button></div>
      <div className="prop"><span className="lbl">Text</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Hello there" /></div>
      <Num label="Over (s)" value={tdur} min={0.2} max={20} step={0.1} onChange={setTdur} />
      <div className="presets"><button disabled={!text.trim()} onClick={() => { let n = 0; s.updateLayer(L.id, (l) => { n = applyVisemes(l as FaceRigLayer, textCues(text, tdur), s.time, fps, 1); }); setMsg(n + " mouth shapes from text"); }}>Sync text at playhead</button></div>
      {msg && <div className="hint ok">{msg}</div>}
      <div className="hint">Mouth shapes A–H and X drive Open, Wide and Teeth / Tongue, so any mouth you draw can talk. The result is one “Lip sync” block you can move or delete.</div>
    </>
  );
}
void CONTROLS;
