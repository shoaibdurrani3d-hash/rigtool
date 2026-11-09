// Face Kit panel: poses / expressions, layers (each part and layer editable, keyable,
// path keyframes on the canvas), eyes (lids, look), brows (straight <-> curve), mouth
// (marks, nose), lip sync from text with timing, auto blink, replace your art.
import { useState } from "react";
import type { Ease, FaceKitLayer, FKLayerDef, FKPart } from "../engine/types";
import { applyExpression, blinkKeys, expressionNames, removeExpr, replaceArt, setPose, type Anim } from "../facekit/ops";
import { ROLE_LABEL, importKit } from "../facekit/import";
import { applyLipSync, mouthMap, SHAPES, SHAPE_LABEL, DEFAULT_TIMING, type LipTiming, type Shape } from "../facekit/lipsync";
import { TrackNum } from "./PartCard";
import { Check, EASES, Num } from "./controls";
import { usePanelStore } from "./store";
import { pickArt } from "./RigPanel";
import { download } from "./bridge";

const TABS = ["Poses", "Layers", "Eyes", "Brows", "Mouth", "Lip sync", "Blink", "Art"] as const;
type Tab = (typeof TABS)[number];
const store = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

export default function FaceKitPanel({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const [tab, setTab] = useState<Tab>(() => store("tooner.kitTab", "Poses") as Tab);
  const [A, setA] = useState<Anim>({ ease: "smooth", frames: 6 });
  const upd = (fn: (l: FaceKitLayer) => void) => s.updateLayer(L.id, (l) => fn(l as FaceKitLayer));
  const hosts = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const go = (x: Tab) => { setTab(x); try { localStorage.setItem("tooner.kitTab", x); } catch { /* ignore */ } };
  return (
    <>
      <h4>{L.name} <small>face kit · {L.set}</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Sits on</span>
        <select value={L.attach?.layer || ""} onChange={(e) => upd((l) => { l.attach = e.target.value ? { layer: e.target.value } : null; if (e.target.value && l.scale > 1.2) l.scale = 1; })}>
          <option value="">Free (in the scene)</option>{hosts.map((h) => <option key={h.id} value={h.id}>{h.name}'s head</option>)}
        </select>
      </div>
      <Num label="Size" value={L.scale} min={0.1} max={4} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      {!L.attach && <><Num label="X" value={L.x} min={-500} max={2500} onChange={(v) => upd((l) => { l.x = v; })} /><Num label="Y" value={L.y} min={-500} max={1500} onChange={(v) => upd((l) => { l.y = v; })} /></>}
      <div className="facetabs">{TABS.map((x) => <button key={x} className={tab === x ? "on" : ""} onClick={() => go(x)}>{x}</button>)}</div>
      <div className="animrow">
        <select value={A.ease} onChange={(e) => setA({ ...A, ease: e.target.value as Ease })} title="How poses blend in">{EASES.map((e) => <option key={e} value={e}>{e}</option>)}</select>
        <label title="Frames to blend into the new pose">frames <input type="number" className="num tiny" value={A.frames} min={0} max={120} onChange={(e) => setA({ ...A, frames: Number(e.target.value) })} /></label>
      </div>
      {tab === "Poses" && <Poses L={L} A={A} />}
      {tab === "Layers" && <Layers L={L} />}
      {tab === "Eyes" && <Eyes L={L} />}
      {tab === "Brows" && <Brows L={L} />}
      {tab === "Mouth" && <Mouth L={L} />}
      {tab === "Lip sync" && <LipSync L={L} />}
      {tab === "Blink" && <Blink L={L} />}
      {tab === "Art" && <Art L={L} />}
    </>
  );
}

function Poses({ L, A }: { L: FaceKitLayer; A: Anim }) {
  const s = usePanelStore();
  const [both, setBoth] = useState(true);
  const fps = s.project.fps;
  const parts = (kind: FKPart["kind"]) => L.parts.filter((p) => p.kind === kind);
  const row = (label: string, list: FKPart[]) => {
    if (!list.length) return null;
    const sets = both ? [list] : list.map((p) => [p]);
    return sets.map((grp) => (
      <div key={label + grp.map((p) => p.id).join()}>
        <h5>{grp.length > 1 ? label : grp[0].name}</h5>
        <div className="grid-btns">{grp[0].poses.map((pose) => <button key={pose} onClick={() => s.updateLayer(L.id, (l) => setPose(l as FaceKitLayer, grp.map((p) => p.id), pose, s.time, A))}>{pose}</button>)}</div>
      </div>
    ));
  };
  return (
    <>
      <h5>Whole face</h5>
      <div className="grid-btns">{expressionNames(L).map((n) => <button key={n} onClick={() => s.updateLayer(L.id, (l) => { applyExpression(l as FaceKitLayer, n, s.time, A); })} title="Eyes + brows + a matching mouth, as one block on the timeline">{n}</button>)}</div>
      <Check label="Left and right together" value={both} onChange={setBoth} />
      {row("Eyes", parts("eye"))}{row("Brows", parts("brow"))}{row("Mouth", parts("mouth"))}{row("Nose", parts("nose"))}
      <h5>On this face ({(L.exprs || []).length})</h5>
      <div className="facelist">{(L.exprs || []).slice().sort((a, b) => a.t - b.t).map((x) => (
        <div key={x.id} onClick={() => s.setTime(x.t)}><span>{x.name} · f {Math.round(x.t * fps)}</span>
          <button className="mini" title="Remove (with its keys)" onClick={(e) => { e.stopPropagation(); s.updateLayer(L.id, (l) => removeExpr(l as FaceKitLayer, x.id)); }}>×</button></div>))}</div>
      <div className="hint">Pose keys show on the face's timeline rows (one per part). Expressions are green blocks: select + Delete, or drag.</div>
    </>
  );
}

// <input type=color> only takes #rrggbb: expand #rgb, names and rgb()
function hex(c: string | null | undefined, d = "#000000"): string {
  if (!c) return d;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return "#" + c.slice(1).split("").map((x) => x + x).join("");
  try { const x = document.createElement("canvas").getContext("2d")!; x.fillStyle = "#000"; x.fillStyle = c; const v = String(x.fillStyle); if (/^#[0-9a-f]{6}$/i.test(v)) return v; const m = v.match(/\d+/g); if (m) return "#" + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join(""); } catch { /* ignore */ }
  return d;
}
const pts = (l: FKLayerDef, p: FKPart) => { const b = l.poses[p.rest] || Object.values(l.poses)[0]; return b ? b.segs.length + (b.closed ? 0 : 1) : 0; };
function Layers({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const [sel, setSel] = useState<string>(() => L.parts[0] ? L.parts[0].id + "|" + L.parts[0].layers[0]?.role : "");
  const [pid, role] = sel.split("|");
  const part = L.parts.find((p) => p.id === pid), layer = part?.layers.find((l) => l.role === role);
  const upd = (fn: (l: FKLayerDef, p: FKPart) => void) => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((q) => q.id === pid); const Ly = P?.layers.find((q) => q.role === role); if (P && Ly) fn(Ly, P); });
  const editing = s.kitEdit && s.kitEdit.layer === L.id && s.kitEdit.part === pid && s.kitEdit.role === role;
  const k = "fk." + pid + "." + (layer?.id || role) + ".";
  return (
    <>
      <div className="facelist parts">{L.parts.map((P) => (
        <div key={P.id} style={{ display: "block" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" checked={P.visible} onChange={(e) => s.updateLayer(L.id, (x) => { const q = (x as FaceKitLayer).parts.find((pp) => pp.id === P.id); if (q) q.visible = e.target.checked; })} />
            <b>{P.name}</b><small style={{ color: "var(--dim)" }}>{P.poses.length} poses</small>
          </div>
          {P.layers.map((Ly) => (
            <div key={Ly.role} className={"kitlayer" + (P.id === pid && Ly.role === role ? " sel" : "")} onClick={() => setSel(P.id + "|" + Ly.role)}>
              <input type="checkbox" checked={Ly.visible} onClick={(e) => e.stopPropagation()} onChange={(e) => s.updateLayer(L.id, (x) => { const q = (x as FaceKitLayer).parts.find((pp) => pp.id === P.id)?.layers.find((ll) => ll.role === Ly.role); if (q) q.visible = e.target.checked; })} />
              <span>{ROLE_LABEL[Ly.role] || Ly.name}</span><span className="chip">{pts(Ly, P)} pts</span>{Ly.clip && <span className="chip clipto">⤓ {ROLE_LABEL[Ly.clip] || Ly.clip}</span>}{Ly.pathKeys?.length ? <span className="chip">◆ {Ly.pathKeys.length}</span> : null}
            </div>))}
        </div>))}
      </div>
      {part && layer && (
        <div className="part-editor">
          <h5>{part.name} · {ROLE_LABEL[layer.role] || layer.name}</h5>
          <div className="prop"><span className="lbl">Points</span>
            <button className={"mini" + (editing ? " on" : "")} onClick={() => s.setKitEdit(editing ? null : { layer: L.id, part: pid, role })} title="Drag this layer's points and handles on the canvas: each change is a path keyframe at the playhead (like After Effects)">{editing ? "✓ Editing points" : "Edit points"}</button>
            {layer.pathKeys?.length ? <button className="mini" onClick={() => upd((l) => { l.pathKeys = []; })} title="Remove this layer's path keyframes">Clear path keys</button> : null}
          </div>
          <div className="prop"><span className="lbl">Fill</span><input type="color" value={hex(layer.style.fill)} onChange={(e) => upd((l) => { l.style = { ...l.style, fill: e.target.value }; })} /><label className="check"><input type="checkbox" checked={!layer.style.fill} onChange={(e) => upd((l) => { l.style = { ...l.style, fill: e.target.checked ? null : "#ffffff" }; })} />none</label></div>
          <div className="prop"><span className="lbl">Stroke</span><input type="color" value={hex(layer.style.stroke)} onChange={(e) => upd((l) => { l.style = { ...l.style, stroke: e.target.value }; })} /><label className="check"><input type="checkbox" checked={!layer.style.stroke} onChange={(e) => upd((l) => { l.style = { ...l.style, stroke: e.target.checked ? null : "#2d1f0f" }; })} />none</label></div>
          <Num label="Stroke width" value={layer.style.width} min={0} max={20} step={0.1} onChange={(v) => upd((l) => { l.style = { ...l.style, width: v }; })} />
          <div className="prop"><span className="lbl">Caps</span><div className="seg">{(["round", "butt", "square"] as const).map((c) => <button key={c} className={layer.style.cap === c ? "on" : ""} onClick={() => upd((l) => { l.style = { ...l.style, cap: c, join: c === "round" ? "round" : l.style.join }; })}>{c}</button>)}</div></div>
          <Num label="Path quality" value={layer.quality || 1} min={1} max={5} step={1} onChange={(v) => upd((l) => { if (l.pathKeys?.length && !confirm("Changing the quality clears this layer's path keyframes. Continue?")) return; l.pathKeys = []; l.quality = Math.round(v); })} />
          <div className="hint">Quality 1 morphs with your own points; higher spreads extra points evenly for smoother blends between very different poses. Your drawing keeps its points.</div>
          <h5>Layer (keyable)</h5>
          <TrackNum L={L as never} k={k + "op"} label="Opacity" min={0} max={1} step={0.01} />
          <TrackNum L={L as never} k={k + "x"} label="Position X" min={-60} max={60} step={0.5} />
          <TrackNum L={L as never} k={k + "y"} label="Position Y" min={-60} max={60} step={0.5} />
          <TrackNum L={L as never} k={k + "rot"} label="Rotation" min={-90} max={90} step={0.5} />
          <TrackNum L={L as never} k={k + "scale"} label="Scale" min={0.2} max={3} step={0.01} />
          <h5>{part.name} (whole part, keyable)</h5>
          <TrackNum L={L as never} k={"fk." + pid + ".x"} label="Position X" min={-80} max={80} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".y"} label="Position Y" min={-80} max={80} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".rot"} label="Rotation" min={-90} max={90} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".scale"} label="Scale" min={0.2} max={3} step={0.01} />
        </div>
      )}
    </>
  );
}

function Eyes({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const [link, setLink] = useState(true);
  const eyes = L.parts.filter((p) => p.kind === "eye");
  const pad = (
    <div className="pad">{[[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([x, y], i) => (
      <button key={i} onClick={() => { s.setTrackValue(L.id, "fk.look.x", x); s.setTrackValue(L.id, "fk.look.y", y); }}>{["↖", "↑", "↗", "←", "●", "→", "↙", "↓", "↘"][i]}</button>))}</div>
  );
  const both = (suffix: string, label: string, min: number, max: number, step = 0.01) =>
    <Num label={label} value={(L.tracks["fk." + eyes[0]?.id + "." + suffix]?.length ? L.tracks["fk." + eyes[0].id + "." + suffix].find((q) => Math.abs(q.t - s.time) < 1e-4)?.v ?? L.tracks["fk." + eyes[0].id + "." + suffix][0].v : 0)} min={min} max={max} step={step}
      onChange={(v) => { for (const e of eyes) s.setTrackValue(L.id, "fk." + e.id + "." + suffix, eyes.length > 1 && e.side === "R" && suffix.endsWith("rot") ? -v : v); }} />;
  return (
    <>
      <h5>Look</h5>
      <div className="padrow">{pad}<div style={{ flex: 1 }}><TrackNum L={L as never} k="fk.look.x" label="Look X" min={-1} max={1} step={0.01} /><TrackNum L={L as never} k="fk.look.y" label="Look Y" min={-1} max={1} step={0.01} /></div></div>
      <Check label="Both eyes together (rotations mirrored)" value={link} onChange={setLink} />
      {link ? <>
        <h5>Upper lids</h5>{both("close", "Close", 0, 1)}{both("lid.rot", "Rotate°", -45, 45, 0.5)}
        <h5>Lower lids</h5>{both("lower", "Raise", 0, 1)}{both("lower.rot", "Rotate°", -45, 45, 0.5)}
      </> : eyes.map((e) => (
        <div key={e.id}><h5>{e.name}</h5>
          <TrackNum L={L as never} k={"fk." + e.id + ".close"} label="Upper lid close" min={0} max={1} step={0.01} />
          <TrackNum L={L as never} k={"fk." + e.id + ".lid.rot"} label="Upper lid rotate°" min={-45} max={45} step={0.5} />
          <TrackNum L={L as never} k={"fk." + e.id + ".lower"} label="Lower lid raise" min={0} max={1} step={0.01} />
          <TrackNum L={L as never} k={"fk." + e.id + ".lower.rot"} label="Lower lid rotate°" min={-45} max={45} step={0.5} />
        </div>))}
      <div className="hint">Lids live inside the eyeball and turn on their own hinge, so rotating or closing them never opens a gap. Every value is keyable (⏱) and gets its own timeline row.</div>
    </>
  );
}

function Brows({ L }: { L: FaceKitLayer }) {
  const brows = L.parts.filter((p) => p.kind === "brow");
  return (
    <>
      {brows.map((b) => (
        <div key={b.id}><h5>{b.name}</h5>
          <TrackNum L={L as never} k={"fk." + b.id + ".smooth"} label="Straight ↔ curve" min={0} max={1.5} step={0.01} />
          <TrackNum L={L as never} k={"fk." + b.id + ".curve"} label="Curve down ↔ up" min={-1} max={1} step={0.01} />
          <TrackNum L={L as never} k={"fk." + b.id + ".peak"} label="Peak inner ↔ outer" min={-1} max={1} step={0.01} />
          <TrackNum L={L as never} k={"fk." + b.id + ".rot"} label="Rotation" min={-45} max={45} step={0.5} />
          <TrackNum L={L as never} k={"fk." + b.id + ".y"} label="Raise / lower" min={-40} max={40} step={0.5} />
        </div>))}
      <div className="hint">0 = a straight line between the brow's ends, 1 = your drawn curve, more = stronger. Both strokes (back and front) follow together.</div>
    </>
  );
}

function Mouth({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const mouth = L.parts.find((p) => p.kind === "mouth"), nose = L.parts.find((p) => p.kind === "nose");
  if (!mouth) return <div className="hint">This face has no mouth part.</div>;
  const M = mouth.marks;
  const setM = (fn: (m: NonNullable<FKPart["marks"]>) => void) => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === mouth.id); if (P?.marks) fn(P.marks); });
  const mark = (key: "L" | "R" | "B", label: string) => M && (
    <div key={key}>
      <h5>{label}</h5>
      <Check label="Show" value={M[key].on} onChange={(v) => setM((m) => { m[key].on = v; })} />
      {M[key].on && <>
        <Num label="Line ↔ curve" value={M[key].curve} min={-1} max={1} step={0.01} onChange={(v) => setM((m) => { m[key].curve = v; })} />
        <Num label="Length" value={M[key].len} min={1} max={40} step={0.5} onChange={(v) => setM((m) => { m[key].len = v; })} />
        <div className="prop"><span className="lbl">Direction</span><select value={M[key].dir} onChange={(e) => setM((m) => { m[key].dir = e.target.value as "follow"; })}><option value="follow">Follow the lip</option><option value="fixed">Fixed angle</option><option value="flip">Flipped</option></select></div>
        <Num label="Angle°" value={M[key].angle} min={-180} max={180} step={1} onChange={(v) => setM((m) => { m[key].angle = v; })} />
        <TrackNum L={L as never} k={"fk." + mouth.id + ".mark" + key + ".rot"} label="Rotate° (keyable)" min={-90} max={90} step={0.5} />
        <TrackNum L={L as never} k={"fk." + mouth.id + ".mark" + key + ".scale"} label="Scale (keyable)" min={0.2} max={3} step={0.01} />
        {key === "B" && <><TrackNum L={L as never} k={"fk." + mouth.id + ".markB.x"} label="Position X" min={-30} max={30} step={0.5} /><TrackNum L={L as never} k={"fk." + mouth.id + ".markB.y"} label="Position Y" min={-30} max={30} step={0.5} /></>}
      </>}
    </div>
  );
  return (
    <>
      <div className="hint">Small marks pinned to the lip corners (left, right) and under the middle of the lower lip. They follow the mouth through every pose.</div>
      {mark("L", "Left corner mark")}{mark("R", "Right corner mark")}{mark("B", "Bottom mark")}
      {M && <Num label="Mark line weight ×" value={M.width} min={0.2} max={3} step={0.05} onChange={(v) => setM((m) => { m.width = v; })} />}
      <h5>Nose</h5>
      {nose ? <Check label="Show the nose" value={nose.visible} onChange={(v) => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === nose.id); if (P) P.visible = v; })} /> : <div className="hint">No nose in this kit.</div>}
      {nose && <div className="hint">The nose is a stroke: edit its points in Layers → Nose → Edit points, or replace it in your SVG.</div>}
    </>
  );
}

function LipSync({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const mouth = L.parts.find((p) => p.kind === "mouth");
  const [text, setText] = useState("Hello there, how are you?");
  const [T, setT] = useState<LipTiming>(() => { try { return { ...DEFAULT_TIMING, ...JSON.parse(localStorage.getItem("tooner.lipTiming") || "{}") }; } catch { return DEFAULT_TIMING; } });
  const [fit, setFit] = useState(0);
  const [msg, setMsg] = useState("");
  const fps = s.project.fps;
  if (!mouth) return <div className="hint">This face has no mouth part.</div>;
  const map = mouthMap(L, mouth);
  const saveT = (n: LipTiming) => { setT(n); try { localStorage.setItem("tooner.lipTiming", JSON.stringify(n)); } catch { /* ignore */ } };
  const audios = s.project.layers.filter((l) => l.kind === "audio");
  return (
    <>
      <div className="prop"><span className="lbl">Text</span><textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ flex: 1 }} /></div>
      <h5>Timing</h5>
      <Num label="Speed ×" value={T.speed} min={0.25} max={3} step={0.05} onChange={(v) => saveT({ ...T, speed: v })} />
      <Num label="Blend (frames)" value={T.blend} min={0} max={8} step={1} onChange={(v) => saveT({ ...T, blend: v })} />
      <Num label="Word gap (fr)" value={T.wordGap} min={0} max={12} step={1} onChange={(v) => saveT({ ...T, wordGap: v })} />
      <Num label="Comma pause (fr)" value={T.comma} min={0} max={30} step={1} onChange={(v) => saveT({ ...T, comma: v })} />
      <Num label="Full stop (fr)" value={T.stop} min={0} max={48} step={1} onChange={(v) => saveT({ ...T, stop: v })} />
      <div className="prop"><span className="lbl">Fit to (s)</span><input type="number" className="num" value={fit} min={0} step={0.1} onChange={(e) => setFit(Number(e.target.value))} title="0 = natural length" />
        {audios.length > 0 && <select value="" onChange={(e) => { const a = audios.find((q) => q.id === e.target.value); if (a && a.kind === "audio") setFit(Math.round(a.dur * 100) / 100); }}><option value="">match audio…</option>{audios.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
      </div>
      <h5>Mouth shapes (frames on screen · which pose)</h5>
      <table className="liptable"><tbody>{SHAPES.map((sh) => (
        <tr key={sh}><td title={SHAPE_LABEL[sh]}>{SHAPE_LABEL[sh].length > 14 ? sh : SHAPE_LABEL[sh]}</td>
          <td><input type="number" className="num tiny" value={T.hold[sh]} min={1} max={30} onChange={(e) => saveT({ ...T, hold: { ...T.hold, [sh]: Number(e.target.value) } })} /></td>
          <td><select value={map[sh]} onChange={(e) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.mouthMap = { ...(K.mouthMap || {}), [sh]: e.target.value }; })}>{mouth.poses.map((p) => <option key={p}>{p}</option>)}</select></td></tr>))}
      </tbody></table>
      <div className="presets"><button disabled={!text.trim()} onClick={() => { let n = 0; s.updateLayer(L.id, (x) => { n = applyLipSync(x as FaceKitLayer, text, s.time, fps, { ...T, fitSeconds: fit || undefined }).cues.length; }); setMsg(n + " mouth shapes from the playhead"); }}>Make lip sync at playhead</button></div>
      {msg && <div className="hint ok">{msg}</div>}
      <div className="hint">Import an SVG mouth sheet with 8 shapes (AEI, O, U, E, L, FV, MBP, CDK + rest) in the Art tab, or use the premade set. The result is one “Lip sync” block you can move or delete.</div>
      {void (null as unknown as Shape)}
    </>
  );
}

function Blink({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const B = L.blink;
  const set = (patch: Partial<FaceKitLayer["blink"]>) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.blink = { ...K.blink, ...patch }; });
  return (
    <>
      <Check label="Auto blink" value={B.auto} onChange={(v) => set({ auto: v })} />
      <Num label="Every (s)" value={B.every} min={0.5} max={12} step={0.1} onChange={(v) => set({ every: v })} />
      <Num label="Random ± (s)" value={B.random} min={0} max={6} step={0.1} onChange={(v) => set({ random: v })} />
      <Num label="Blink length (fr)" value={B.frames} min={2} max={20} step={1} onChange={(v) => set({ frames: v })} />
      <Num label="Double blinks" value={B.double} min={0} max={1} step={0.05} onChange={(v) => set({ double: v })} />
      <div className="presets"><button onClick={() => set({ seed: Math.floor(Math.random() * 1000) })} title="Shuffle when the blinks happen">New timing</button><button onClick={() => s.updateLayer(L.id, (x) => blinkKeys(x as FaceKitLayer, s.time, s.project.fps, B.frames))} title="A keyed blink at the playhead (as a block)">Blink at playhead</button></div>
      <div className="hint">Auto blink closes the upper lids on its own while playing (no keyframes). Your own lid animation still works on top.</div>
    </>
  );
}

function Art({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const [notes, setNotes] = useState<string[]>([]);
  async function replace() {
    const f = await pickArt();
    if (!f) return;
    try {
      const imp = importKit(new TextDecoder().decode(new Uint8Array(f.data)));
      let n: string[] = [];
      s.updateLayer(L.id, (x) => { n = replaceArt(x as FaceKitLayer, imp.parts, imp.radius); });
      setNotes([...imp.warnings, ...n, "Art replaced: " + imp.parts.map((p) => p.name + " (" + p.poses.length + ")").join(", ")]);
    } catch (e) { alert("Could not read this SVG: " + (e as Error).message); }
  }
  return (
    <>
      <div className="presets"><button onClick={replace} title="Load your SVG (same layer names): the animation stays">Replace art from SVG…</button>
        <button onClick={async () => { const { KIT_TEMPLATE } = await import("../facekit/kitTemplate"); download("tooner-face-kit.svg", new Blob([KIT_TEMPLATE], { type: "image/svg+xml" })); }}>Download template</button></div>
      {notes.map((n, i) => <div key={i} className="hint">{n}</div>)}
      <div className="hint">Draw over the template in Illustrator: keep the names (eye left angry › eye ball, eye brow stroke, eye brow, eye cornea, pupil, eye lid inner shadow; mouth AEI › lips, teeth top, teeth bottom, tongue). Add poses by adding groups (“eye left surprised”, “mouth O”). Any point count works.</div>
    </>
  );
}
