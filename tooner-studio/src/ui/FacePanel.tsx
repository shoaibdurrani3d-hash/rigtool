// Face panel (port of FaceRigPanel + emotion panel + colour events + lip sync).
import { useState } from "react";
import { ColorPick } from "./ColorPick";
import type { FaceLayer, FaceSlot } from "../engine/types";
import { faceLib } from "../face/lib";
import { ACTIONS, ADEF, ANGLES, IDLE, RECIPES, STYLE_NAMES } from "../face/packdata";
import { EMO_PRESETS, KAO_LABEL, MARKS, MARK_STYLES } from "../face/marks";
import { COLOR_EVENTS } from "../face/colors";
import { applyCues, applyLipSync8, autoCues, parseRhubarb, textCues, LETTER_SHAPE } from "../face/lipsync";
import { LipTimingControls, useLipTiming } from "./LipTiming";
import { removeExpr, addExtra, applyEmotion, applyFaceClip, applyRecipe, blink, captureClip, linkedColor, setFeature, type AnimStyle } from "../face/ops";
import { slotState, tv } from "../face/face";
import { AnimPaint } from "./AppearanceEditor";
import { TrackNum } from "./PartCard";
import { Check, Num } from "./controls";
import { usePanelStore } from "./store";
import { download, pickFile } from "./bridge";

const TABS = ["Expressions", "Features", "Adjust", "Turn", "Idle", "Emotions", "Colours", "Lip sync", "Clips"] as const;
const pretty = (n: string) => (KAO_LABEL[n] || n).replace(/_/g, " ");
const loadPoses = (): Record<string, unknown>[] => { try { return JSON.parse(localStorage.getItem("tooner.facePoses") || "[]"); } catch { return []; } };

export default function FacePanel({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>(() => { try { return (localStorage.getItem("tooner.faceTab") as never) || "Expressions"; } catch { return "Expressions"; } });
  const [A, setA] = useState<AnimStyle>({ style: 0, dur: 5, amt: 18, cyc: 1 });
  const [link, setLink] = useState(true);
  const upd = (fn: (f: FaceLayer) => void) => s.updateLayer(F.id, (l) => fn(l as FaceLayer));
  const t = s.time, fps = s.project.fps;
  const hosts = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const L = faceLib();
  const go = (tb: (typeof TABS)[number]) => { setTab(tb); try { localStorage.setItem("tooner.faceTab", tb); } catch { /* ignore */ } };
  return (
    <>
      <h4>{F.name} <small>face</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={F.name} onChange={(e) => upd((f) => { f.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Character</span>
        <select value={F.char} onChange={(e) => upd((f) => { f.char = e.target.value; })}>
          <option value="">Features only (on your own head)</option>{Object.keys(L.chars).sort().map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="prop"><span className="lbl">Sits on</span>
        <select value={F.attach?.layer || ""} onChange={(e) => upd((f) => { f.attach = e.target.value ? { layer: e.target.value } : null; })}>
          <option value="">Free (in the scene)</option>{hosts.map((h) => <option key={h.id} value={h.id}>{h.name}'s head</option>)}
        </select>
      </div>
      <Num label="Size" value={F.scale} min={0.1} max={4} step={0.01} onChange={(v) => upd((f) => { f.scale = v; })} />
      {!F.attach && <><Num label="X" value={F.x} min={-500} max={2500} onChange={(v) => upd((f) => { f.x = v; })} /><Num label="Y" value={F.y} min={-500} max={1500} onChange={(v) => upd((f) => { f.y = v; })} /></>}
      <div className="facetabs">{TABS.map((x) => <button key={x} className={tab === x ? "on" : ""} onClick={() => go(x)}>{x}</button>)}</div>
      <AnimRow A={A} setA={setA} />

      {tab === "Expressions" && <Expressions F={F} A={A} link={link} setLink={setLink} />}
      {tab === "Features" && <Features F={F} A={A} />}
      {tab === "Adjust" && <Adjust F={F} />}
      {tab === "Turn" && <Turn F={F} A={A} />}
      {tab === "Idle" && (
        <>
          <h5>Idle loops ({(IDLE as unknown[]).length})</h5>
          <IdleAdd F={F} />
          <h5>Actions ({(ACTIONS as unknown[]).length})</h5>
          <div className="grid-btns">{(ACTIONS as { n: string }[]).map((a) => <button key={a.n} onClick={() => upd((f) => { f.actions.push({ id: "ac" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: a.n, t, speed: 1 }); })}>{a.n}</button>)}</div>
          {F.actions.length > 0 && <div className="facelist">{F.actions.map((a) => <div key={a.id}><span>{a.name} @ {Math.round(a.t * fps)}f</span><button className="mini" onClick={() => upd((f) => { f.actions = f.actions.filter((q) => q.id !== a.id); })}>×</button></div>)}</div>}
        </>
      )}
      {tab === "Emotions" && <Emotions F={F} A={A} />}
      {tab === "Colours" && <Colours F={F} />}
      {tab === "Lip sync" && <LipSync F={F} />}
      {tab === "Clips" && <Clips F={F} />}
      <div className="hint">Keys appear on the face's timeline track (▸): drag to retime, click to change the style. Emotions show as purple bars.</div>
    </>
  );
  void fps; void tv;
}

function AnimRow({ A, setA }: { A: AnimStyle; setA: (a: AnimStyle) => void }) {
  return (
    <div className="animrow">
      <select value={A.style} onChange={(e) => { const st = Number(e.target.value), d = ADEF[st] || [6, 0, 0]; setA({ style: st, dur: d[0], amt: d[1], cyc: d[2] }); }} title="Animation style for the next changes">
        {(STYLE_NAMES as string[]).map((n, i) => <option key={n} value={i}>{n}</option>)}
      </select>
      <label title="Frames">fr <input type="number" className="num tiny" value={A.dur} min={0} max={120} onChange={(e) => setA({ ...A, dur: Number(e.target.value) })} /></label>
      <label title="Amount %">amt <input type="number" className="num tiny" value={A.amt} min={0} max={100} onChange={(e) => setA({ ...A, amt: Number(e.target.value) })} /></label>
      <label title="Cycles">cyc <input type="number" className="num tiny" value={A.cyc} min={0} max={8} onChange={(e) => setA({ ...A, cyc: Number(e.target.value) })} /></label>
    </div>
  );
}

function Expressions({ F, A, link, setLink }: { F: FaceLayer; A: AnimStyle; link: boolean; setLink: (b: boolean) => void }) {
  const s = usePanelStore();
  const [delays, setDelays] = useState({ e: 0, b: 0, m: 0 });
  const [custom, setCustom] = useState(loadPoses);
  const fps = s.project.fps;
  const apply = (r: Record<string, unknown>) => s.updateLayer(F.id, (l) => applyRecipe(l as FaceLayer, r, s.time, A, { color: link ? linkedColor(String(r.n)) : null, delays: { e: delays.e / fps, b: delays.b / fps, m: delays.m / fps } }));
  function save() {
    const r: Record<string, unknown> = { n: "★ Pose " + (custom.length + 1) };
    for (const [k, sl] of [["eL", "eyeL"], ["eR", "eyeR"], ["bL", "browL"], ["bR", "browR"], ["m", "mouth"]] as [string, FaceSlot][]) r[k] = slotState(F, sl, s.time, fps).cur;
    const next = [...custom, r];
    setCustom(next); try { localStorage.setItem("tooner.facePoses", JSON.stringify(next)); } catch { /* ignore */ }
  }
  return (
    <>
      <Check label="Link colours (blush, rage, scared…)" value={link} onChange={setLink} />
      <div className="prop"><span className="lbl">Delays (fr)</span>
        eyes <input type="number" className="num tiny" value={delays.e} onChange={(e) => setDelays({ ...delays, e: Number(e.target.value) })} />
        brows <input type="number" className="num tiny" value={delays.b} onChange={(e) => setDelays({ ...delays, b: Number(e.target.value) })} />
        mouth <input type="number" className="num tiny" value={delays.m} onChange={(e) => setDelays({ ...delays, m: Number(e.target.value) })} />
      </div>
      <div className="grid-btns">{(RECIPES as Record<string, unknown>[]).map((r) => <button key={String(r.n)} onClick={() => apply(r)}>{String(r.n)}</button>)}</div>
      <h5>On this face ({(F.exprs || []).length})</h5>
      {(F.exprs || []).length > 0 ? <div className="facelist">{(F.exprs || []).slice().sort((a, b) => a.t - b.t).map((x) => (
        <div key={x.id} onClick={() => s.setTime(x.t)} title="Click to jump there">
          <span>{x.name} · f {Math.round(x.t * fps)}</span>
          <button className="mini" title="Remove this expression (its keys, marks and colours)" onClick={(e) => { e.stopPropagation(); s.updateLayer(F.id, (l) => removeExpr(l as FaceLayer, x.id)); }}>×</button>
        </div>))}</div> : <div className="hint">Applied expressions show here and as green blocks on the face's timeline row (select one and press Delete to remove it).</div>}
      <h5>My poses</h5>
      <div className="grid-btns">
        {custom.map((r, i) => <button key={i} onClick={() => apply(r)} onContextMenu={(e) => { e.preventDefault(); const next = custom.filter((_, j) => j !== i); setCustom(next); try { localStorage.setItem("tooner.facePoses", JSON.stringify(next)); } catch { /* ignore */ } }} title="Right-click to delete">{String(r.n)}</button>)}
        <button onClick={save} title="Save the face at the playhead as a pose">+ Save current</button>
      </div>
    </>
  );
}

function Features({ F, A }: { F: FaceLayer; A: AnimStyle }) {
  const s = usePanelStore();
  const L = faceLib();
  const [linkE, setLinkE] = useState(true), [linkB, setLinkB] = useState(true);
  const set = (slots: FaceSlot[], v: string) => s.updateLayer(F.id, (l) => setFeature(l as FaceLayer, slots, v, s.time, A));
  const cur = (sl: FaceSlot) => slotState(F, sl, s.time, s.project.fps).cur;
  const pick = (label: string, type: "eye" | "brow" | "mouth", slots: FaceSlot[]) => (
    <div className="prop"><span className="lbl">{label}</span>
      <select value={cur(slots[0])} onChange={(e) => set(slots, e.target.value)}>{L.types[type].names.filter((n) => type !== "mouth" || !n.startsWith("vis_")).map((n) => <option key={n} value={n}>{pretty(n)}</option>)}</select>
    </div>
  );
  return (
    <>
      <Check label="Same eyes both sides" value={linkE} onChange={setLinkE} />
      {linkE ? pick("Eyes", "eye", ["eyeL", "eyeR"]) : <>{pick("Eye L", "eye", ["eyeL"])}{pick("Eye R", "eye", ["eyeR"])}</>}
      <Check label="Same brows both sides" value={linkB} onChange={setLinkB} />
      {linkB ? pick("Brows", "brow", ["browL", "browR"]) : <>{pick("Brow L", "brow", ["browL"])}{pick("Brow R", "brow", ["browR"])}</>}
      {pick("Mouth", "mouth", ["mouth"])}
      <div className="prop"><span className="lbl">Lip-sync shape</span>
        <div className="seg">{["X", "A", "B", "C", "D", "E", "F", "G", "H"].map((v) => <button key={v} onClick={() => set(["mouth"], "vis_" + v)} title={"Viseme " + v}>{v}</button>)}</div>
      </div>
      <div className="prop"><span className="lbl">Letter</span>
        <div className="seg">{"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((c) => <button key={c} onClick={() => set(["mouth"], "vis_" + LETTER_SHAPE[c])}>{c}</button>)}</div>
      </div>
      <div className="presets"><button onClick={() => s.updateLayer(F.id, (l) => blink(l as FaceLayer, s.time, s.project.fps))}>Blink</button></div>
    </>
  );
}

function Adjust({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const T = (k: string, label: string, min: number, max: number, step = 1) => <TrackNum L={F as never} k={k} label={label} min={min} max={max} step={step} />;
  const pad = (kx: string, ky: string, d: number) => (
    <div className="pad">{[[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([x, y], i) => (
      <button key={i} onClick={() => { s.setTrackValue(F.id, kx, x || y ? tv(F, kx, s.time) + x * d : 0); s.setTrackValue(F.id, ky, x || y ? tv(F, ky, s.time) + y * d : 0); }}>{["↖", "↑", "↗", "←", "●", "→", "↙", "↓", "↘"][i]}</button>))}</div>
  );
  return (
    <>
      <h5>Eyes</h5>{T("eyeSize", "Size %", 20, 250)}{T("eyeSpace", "Spacing", -40, 60)}{T("eyeRot", "Rotation", -45, 45)}{T("eyeY", "Height", -60, 60)}
      <h5>Pupils</h5>
      <div className="padrow">{pad("pupilX", "pupilY", 0.5)}<div style={{ flex: 1 }}>{T("pupilX", "Look X", -1.5, 1.5, 0.05)}{T("pupilY", "Look Y", -1.5, 1.5, 0.05)}{T("pupilSX", "Size X %", 20, 250)}{T("pupilSY", "Size Y %", 20, 250)}</div></div>
      <h5>Brows</h5>{T("browSize", "Size %", 20, 250)}{T("browSpace", "Spacing", -40, 60)}{T("browRot", "Rotation", -45, 45)}{T("browY", "Height", -60, 60)}
      <Check label="Keep brow thickness when resizing" value={F.opts.browThick} onChange={(v) => s.updateLayer(F.id, (l) => { (l as FaceLayer).opts.browThick = v; })} />
      <h5>Mouth</h5>{T("mouthSize", "Size %", 20, 250)}{T("mouthX", "X", -60, 60)}{T("mouthY", "Height", -60, 60)}{T("mouthRot", "Rotation", -45, 45)}
      {T("mouthCurve", "Lip curve", -100, 100)}{T("mouthStretchX", "Stretch W %", 20, 250)}{T("mouthStretchY", "Stretch H %", 20, 250)}
    </>
  );
}

function Turn({ F, A }: { F: FaceLayer; A: AnimStyle }) {
  const s = usePanelStore();
  const [to, setTo] = useState(30);
  const T = (k: string, label: string, min: number, max: number, step = 1) => <TrackNum L={F as never} k={k} label={label} min={min} max={max} step={step} />;
  function animateTo() {
    const t = s.time, fps = s.project.fps, from = tv(F, "turn", t), ease = A.style === 1 ? "bouncy" : A.style === 2 ? "elastic" : A.style === 0 ? "overshoot" : A.style === 5 ? "hold" : A.style === 4 ? "linear" : "smooth";
    s.updateLayer(F.id, (l) => {
      const f = l as FaceLayer;
      f.trackAnim = { ...(f.trackAnim || {}), turn: true };
      const list = (f.tracks.turn || []).filter((k) => k.t < t - 1e-4 || k.t > t + Math.max(1, A.dur) / fps + 1e-4);
      list.push({ t, v: from, ease: ease as never }, { t: t + Math.max(1, A.dur) / fps, v: to });
      f.tracks.turn = list.sort((a, b) => a.t - b.t);
    });
  }
  return (
    <>
      {F.attach && <Check label="Turn with the character and camera (all the way round)" value={F.autoTurn ?? true} onChange={(v) => s.updateLayer(F.id, (l) => { (l as FaceLayer).autoTurn = v; })} />}
      {T("turn", F.attach && (F.autoTurn ?? true) ? "Extra turn°" : "Turn°", -180, 180)}
      <div className="prop"><span className="lbl">Animate to</span>
        <select value={to} onChange={(e) => setTo(Number(e.target.value))}>{(ANGLES as [number, string][]).map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select>
        <button className="mini" onClick={animateTo} title="Hold the current turn at the playhead, then turn there with the style above">Go</button>
      </div>
      {T("tilt", "Tilt with turn", -30, 30)}
      <Check label="Nose appears when turning" value={F.opts.nose} onChange={(v) => s.updateLayer(F.id, (l) => { (l as FaceLayer).opts.nose = v; })} />
      <Check label="Ears appear when turning" value={F.opts.ears} onChange={(v) => s.updateLayer(F.id, (l) => { (l as FaceLayer).opts.ears = v; })} />
      {T("noseSize", "Nose size %", 30, 250)}{T("noseRot", "Nose rotate", -45, 45)}
      <h5>Head</h5>{T("headRot", "Rotation", -45, 45)}{T("headX", "X", -100, 100)}{T("headY", "Y", -100, 100)}{T("headScale", "Scale %", 30, 250)}{T("squashX", "Squash X %", -60, 60)}{T("squashY", "Squash Y %", -60, 60)}
    </>
  );
}

function IdleAdd({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const [name, setName] = useState((IDLE as { n: string }[])[0].n);
  const [dur, setDur] = useState(5), [speed, setSpeed] = useState(1), [amount, setAmount] = useState(1);
  return (
    <>
      <div className="prop"><span className="lbl">Loop</span><select value={name} onChange={(e) => setName(e.target.value)}>{(IDLE as { n: string }[]).map((q) => <option key={q.n}>{q.n}</option>)}</select></div>
      <Num label="Length (s)" value={dur} min={0.5} max={60} step={0.5} onChange={setDur} />
      <Num label="Speed" value={speed} min={0.2} max={3} step={0.05} onChange={setSpeed} />
      <Num label="Amount" value={amount} min={0} max={2} step={0.05} onChange={setAmount} />
      <div className="presets"><button onClick={() => s.updateLayer(F.id, (l) => { (l as FaceLayer).idles.push({ id: "id" + Date.now().toString(36), name, t0: s.time, t1: s.time + dur, speed, amount }); })}>+ Add at playhead</button></div>
      {F.idles.length > 0 && <div className="facelist">{F.idles.map((q) => <div key={q.id}><span>{q.name} · {q.t0.toFixed(1)}–{q.t1.toFixed(1)}s</span><button className="mini" onClick={() => s.updateLayer(F.id, (l) => { const f = l as FaceLayer; f.idles = f.idles.filter((x) => x.id !== q.id); })}>×</button></div>)}</div>}
    </>
  );
}

function Emotions({ F, A }: { F: FaceLayer; A: AnimStyle }) {
  const s = usePanelStore();
  const [cat, setCat] = useState<"Anime" | "Comic" | "Kawaii" | "Western">("Anime");
  const [style, setStyle] = useState<"line" | "flat" | "sticker">("sticker");
  const [mix, setMix] = useState(false), [col, setCol] = useState(true), [hold, setHold] = useState(2.5);
  const [sel, setSel] = useState<string | null>(null);
  const t = s.time;
  const packNames = faceLib().types.extra.names.filter((n) => n !== "crease" && n !== "chin");
  const add = (name: string, kind: "pack" | "mark") => s.updateLayer(F.id, (l) => addExtra(l as FaceLayer, { name, kind, t0: t, t1: t + hold, style }));
  const active = F.extras.filter((e) => e.t0 <= t && e.t1 >= t);
  const x = F.extras.find((e) => e.id === sel);
  const setX = (fn: (e: typeof F.extras[number]) => void) => s.updateLayer(F.id, (l) => { const e = (l as FaceLayer).extras.find((q) => q.id === sel); if (e) fn(e); });
  return (
    <>
      <div className="seg wide">{(["Anime", "Comic", "Kawaii", "Western"] as const).map((c) => <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="prop"><span className="lbl">Mark style</span><div className="seg">{MARK_STYLES.map((m) => <button key={m} className={style === m ? "on" : ""} onClick={() => setStyle(m)}>{m}</button>)}</div></div>
      <Check label="Mix with what is showing" value={mix} onChange={setMix} />
      <Check label="Colour the face" value={col} onChange={setCol} />
      <Num label="Show for (s)" value={hold} min={0.3} max={20} step={0.1} onChange={setHold} />
      <div className="grid-btns">{EMO_PRESETS.filter((p) => p.cat === cat).map((p) => <button key={p.n} onClick={() => s.updateLayer(F.id, (l) => applyEmotion(l as FaceLayer, p.n, t, A, { style, mix, color: col, hold }))}>{p.n.replace(cat + " ", "")}</button>)}</div>
      <h5>Marks</h5>
      <div className="grid-btns">{Object.entries(MARKS).filter(([, m]) => m.cat === cat || cat === "Comic" && m.cat === "Comic").map(([k, m]) => <button key={k} onClick={() => add(k, "mark")}>{m.label}</button>)}</div>
      <details><summary>All marks ({Object.keys(MARKS).length}) · pack emotions ({packNames.length})</summary>
        <div className="grid-btns">{Object.entries(MARKS).map(([k, m]) => <button key={k} onClick={() => add(k, "mark")}>{m.label}</button>)}</div>
        <div className="grid-btns">{packNames.map((n) => <button key={n} onClick={() => add(n, "pack")}>{pretty(n)}</button>)}</div>
      </details>
      <h5>Showing now ({active.length})</h5>
      <div className="facelist">{active.map((e) => <div key={e.id} className={sel === e.id ? "sel" : ""} onClick={() => setSel(e.id)}><span>{(MARKS[e.name]?.label || pretty(e.name))}</span><button className="mini" onClick={(ev) => { ev.stopPropagation(); s.updateLayer(F.id, (l) => { const f = l as FaceLayer; f.extras = f.extras.filter((q) => q.id !== e.id); }); }}>×</button></div>)}</div>
      {x && (
        <div className="part-editor">
          <Num label="X" value={x.x} min={-150} max={150} onChange={(v) => setX((e) => { e.x = v; })} />
          <Num label="Y" value={x.y} min={-150} max={150} onChange={(v) => setX((e) => { e.y = v; })} />
          <Num label="Size" value={x.scale} min={0.2} max={4} step={0.05} onChange={(v) => setX((e) => { e.scale = v; })} />
          <Num label="Rotate" value={x.rot} min={-180} max={180} onChange={(v) => setX((e) => { e.rot = v; })} />
          <div className="prop"><span className="lbl">Motion</span><select value={x.motion || (MARKS[x.name]?.motion ?? "none")} onChange={(e) => setX((q) => { q.motion = e.target.value; })}>{["none", "pulse", "float", "shake", "spin", "wobble", "drip", "throb", "bounce", "flicker"].map((m) => <option key={m}>{m}</option>)}</select></div>
          {x.kind === "mark" && <div className="prop"><span className="lbl">Style</span><div className="seg">{MARK_STYLES.map((m) => <button key={m} className={(x.style || "flat") === m ? "on" : ""} onClick={() => setX((q) => { q.style = m; })}>{m}</button>)}</div></div>}
          <div className="prop"><span className="lbl">Colour</span><ColorPick value={x.color || MARKS[x.name]?.color || "#ff4d7d"} onChange={(e) => setX((q) => { q.color = e.target.value; })} /><label className="check"><input type="checkbox" checked={!!x.mirror} onChange={(e) => setX((q) => { q.mirror = e.target.checked; })} />mirror</label></div>
          <Num label="Start (s)" value={x.t0} min={0} max={Math.max(30, x.t1)} step={0.05} onChange={(v) => setX((e) => { e.t0 = Math.min(v, e.t1 - 0.05); })} />
          <Num label="End (s)" value={x.t1} min={0} max={Math.max(30, x.t1 + 5)} step={0.05} onChange={(v) => setX((e) => { e.t1 = Math.max(v, e.t0 + 0.05); })} />
        </div>
      )}
      <div className="hint">Marks pop in at the playhead and sit at a smart spot (veins at the temple, sweat at the side, bulbs and ! above the head, blush on the cheeks). Each has a built-in motion.</div>
    </>
  );
}

function Colours({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const [dur, setDur] = useState(0.8), [hold, setHold] = useState(1.5), [amount, setAmount] = useState(1);
  const t = s.time;
  const skin = faceLib().chars[F.char]?.slots.head?.parts.find((q) => q.fill)?.fill || "#f4eddd";
  const over = (key: string, label: string, def: string) => (
    <div className="prop"><span className="lbl">{label}</span><ColorPick value={F.colors[key] || def} onChange={(e) => s.updateLayer(F.id, (l) => { (l as FaceLayer).colors[key] = e.target.value; })} />
      {F.colors[key] && <button className="mini" onClick={() => s.updateLayer(F.id, (l) => { delete (l as FaceLayer).colors[key]; })}>reset</button>}</div>
  );
  return (
    <>
      <h5>Face colour (solid ↔ gradient, keyable)</h5>
      <AnimPaint paint={F.skin || { type: "solid", color: skin }} keys={F.skinKeys} onChange={(p, k) => s.updateLayer(F.id, (l) => { const f = l as FaceLayer; f.skin = p; f.skinKeys = k; })} />
      <h5>Colour events</h5>
      <Num label="Fade (s)" value={dur} min={0.1} max={4} step={0.05} onChange={setDur} />
      <Num label="Hold (s)" value={hold} min={0} max={20} step={0.1} onChange={setHold} />
      <Num label="Strength" value={amount} min={0.1} max={1.5} step={0.05} onChange={setAmount} />
      <div className="grid-btns">{Object.entries(COLOR_EVENTS).map(([k, d]) => <button key={k} onClick={() => s.updateLayer(F.id, (l) => { (l as FaceLayer).colorEvents.push({ id: "ce" + Date.now().toString(36), kind: k, t, dur, hold, amount }); })}>{d.label}</button>)}</div>
      {F.colorEvents.length > 0 && <div className="facelist">{F.colorEvents.map((e) => <div key={e.id}><span>{COLOR_EVENTS[e.kind]?.label} @ {e.t.toFixed(2)}s</span><button className="mini" onClick={() => s.updateLayer(F.id, (l) => { const f = l as FaceLayer; f.colorEvents = f.colorEvents.filter((q) => q.id !== e.id); })}>×</button></div>)}</div>}
      <h5>Feature colours</h5>
      {over("eye:white:fill", "Eye whites", "#ffffff")}{over("eye:pupil:fill", "Pupils", "#1a1a1a")}{over("brow:line:stroke", "Brows", "#1a1a1a")}
      {over("mouth:inner:fill", "Mouth inside", "#7a2230")}{over("mouth:tongue:fill", "Tongue", "#ff7a8a")}{over("mouth:line:stroke", "Lips", "#1a1a1a")}
    </>
  );
}

function LipSync({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const [minF, setMinF] = useState(2);
  const [text, setText] = useState(""), [tdur, setTdur] = useState(2);
  const audios = s.project.layers.filter((l) => l.kind === "audio");
  const [aid, setAid] = useState(audios[0]?.id || "");
  const [msg, setMsg] = useState("");
  const [text8, setText8] = useState("Hello there, how are you?"), [T, saveT] = useLipTiming(), [fit, setFit] = useState(0);
  async function rhubarb() {
    const f = await pickFile(".json,.tsv,.txt");
    if (!f) return;
    try {
      const cues = parseRhubarb(await f.text());
      const A = audios.find((a) => a.id === aid);
      const t0 = A && A.kind === "audio" ? A.start - A.offset : s.time;
      let n = 0;
      s.updateLayer(F.id, (l) => { n = applyCues(l as FaceLayer, cues, t0, s.project.fps, minF); });
      setMsg(n + " mouth keys from Rhubarb");
    } catch (e) { alert("Could not read the timing file: " + (e as Error).message); }
  }
  function auto() {
    const A = audios.find((a) => a.id === aid);
    if (!A || A.kind !== "audio") return;
    const cues = autoCues(A, s.project.fps);
    let n = 0;
    s.updateLayer(F.id, (l) => { n = applyCues(l as FaceLayer, cues, A.start, s.project.fps, minF); });
    setMsg(n + " mouth keys from the audio");
  }
  return (
    <>
      <div className="prop"><span className="lbl">Audio</span><select value={aid} onChange={(e) => setAid(e.target.value)}><option value="">(none: use the playhead)</option>{audios.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <Num label="Min frames" value={minF} min={1} max={6} onChange={setMinF} />
      <div className="presets">
        <button onClick={auto} disabled={!aid} title="Mouth shapes from the loudness of the audio (no extra tools needed)">Auto from audio</button>
        <button onClick={rhubarb} title="Rhubarb Lip Sync output (JSON or TSV), timed to the audio layer">Import Rhubarb…</button>
      </div>
      <h5>Text → 8 mouths (with timing)</h5>
      <div className="prop"><span className="lbl">Line</span><textarea className="lip8-text" value={text8} onChange={(e) => setText8(e.target.value)} rows={2} style={{ flex: 1 }} /></div>
      <LipTimingControls T={T} saveT={saveT} fit={fit} setFit={setFit} />
      <div className="presets"><button className="lip8-go" disabled={!text8.trim()} onClick={() => { let n = 0; s.updateLayer(F.id, (l) => { n = applyLipSync8(l as FaceLayer, text8, s.time, s.project.fps, { ...T, fitSeconds: fit || undefined }); }); setMsg(n + " mouth shapes from the playhead (one removable Lip sync block)"); }}>Make lip sync at playhead</button></div>
      <h5>Quick: type the line (even spacing)</h5>
      <div className="prop"><span className="lbl">Text</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Hello there" /></div>
      <Num label="Over (s)" value={tdur} min={0.2} max={20} step={0.1} onChange={setTdur} />
      <div className="presets"><button disabled={!text.trim()} onClick={() => { let n = 0; s.updateLayer(F.id, (l) => { n = applyCues(l as FaceLayer, textCues(text, tdur), s.time, s.project.fps, 1); }); setMsg(n + " mouth keys from text"); }}>Sync text at playhead</button></div>
      {msg && <div className="hint ok">{msg}</div>}
      <div className="hint">Mouth shapes A–H, X (Preston Blair / Rhubarb). Generate timings with Rhubarb Lip Sync (free) for the best result, or use Auto.</div>
    </>
  );
}

function Clips({ F }: { F: FaceLayer }) {
  const s = usePanelStore();
  const [name, setName] = useState("My face clip");
  const clips = s.project.faceClips || [];
  const wa = s.project.workArea;
  const a = wa ? wa.in : 0, b = wa ? wa.out : s.project.duration;
  return (
    <>
      <div className="prop"><span className="lbl">Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="presets">
        <button onClick={() => s.commit((p) => { p.faceClips = [...(p.faceClips || []), captureClip(F, name, a, b) as never]; })} title="Capture this face's animation in the work area (or the whole timeline)">Save clip ({(b - a).toFixed(1)}s)</button>
        <button onClick={async () => { const f = await pickFile(".json"); if (!f) return; try { const c = JSON.parse(await f.text()); s.commit((p) => { p.faceClips = [...(p.faceClips || []), c]; }); } catch { alert("Not a face clip file"); } }}>Import…</button>
      </div>
      <div className="facelist">{clips.map((c, i) => (
        <div key={i}><span>{c.name} · {c.len.toFixed(1)}s</span>
          <button className="mini" onClick={() => s.updateLayer(F.id, (l) => applyFaceClip(l as FaceLayer, c as never, s.time))} title="Apply at the playhead">▶</button>
          <button className="mini" onClick={() => download(c.name + ".faceclip.json", new Blob([JSON.stringify(c)], { type: "application/json" }))} title="Export">⤓</button>
          <button className="mini" onClick={() => s.commit((p) => { p.faceClips = (p.faceClips || []).filter((_, j) => j !== i); })}>×</button>
        </div>))}
      </div>
    </>
  );
}
