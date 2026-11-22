// Face Kit panel: poses / expressions, layers (each part and layer editable, keyable,
// path keyframes on the canvas), eyes (lids, look), brows (straight <-> curve), mouth
// (marks, nose), lip sync from text with timing, auto blink, replace your art.
import { skeletonHeadBone } from "../engine/render";
import { useEffect, useState } from "react";
import { ColorPick } from "./ColorPick";
import type { Ease, FaceKitLayer, FKLayerDef, FKPart } from "../engine/types";
import { mirrorMark } from "../facekit/ops";
import { addExpressionSet, EXPRESSION_LABEL, EXPRESSION_NAMES } from "../facekit/expressions";
import exprSheet from "../facekit/exprIcons.jpg";
import { applyExpression, bakeExpr, blinkKeys, expressionNames, importParts, mirrorPart, removeExpr, saveFacePose, setPose, updatePose, type Anim } from "../facekit/ops";
import { poseAt, poseNow } from "../facekit/kit";
import { trackAt } from "../engine/tracks";
import { trackCtl } from "./PartCard";
import { ROLE_LABEL, importKit } from "../facekit/import";
import { applyLipSync, mouthMap, SHAPES, SHAPE_LABEL, DEFAULT_TIMING, type LipTiming, type Shape } from "../facekit/lipsync";
import { TrackNum } from "./PartCard";
import { Check, EASES, Num } from "./controls";
import { usePanelStore } from "./store";
import { PanelGuard } from "./PanelGuard";
import { DEFAULT_WOBBLE, WOBBLE_STYLES, type FaceWobble, type WobbleStyle } from "../engine/wobble";
import { pickArt } from "./RigPanel";
import { download } from "./bridge";

const TABS = ["Poses", "Layers", "Face", "Eyes", "Brows", "Mouth", "Lip sync", "Blink", "Art"] as const;
type Tab = (typeof TABS)[number];
const store = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

export default function FaceKitPanel({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const tab = (TABS as readonly string[]).includes(s.kitTab) ? (s.kitTab as Tab) : "Poses";
  const [A, setA0] = useState<Anim>(() => { try { return { ease: "smooth", frames: 6, hold: 24, back: true, ...JSON.parse(localStorage.getItem("tooner.kitAnim") || "{}") }; } catch { return { ease: "smooth", frames: 6, hold: 24, back: true }; } });
  const setA = (a: Anim) => { setA0(a); try { localStorage.setItem("tooner.kitAnim", JSON.stringify(a)); } catch { /* ignore */ } };
  const upd = (fn: (l: FaceKitLayer) => void) => s.updateLayer(L.id, (l) => fn(l as FaceKitLayer));
  const hosts = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const go = (x: Tab) => s.setKitTab(x);
  return (
    <>
      <h4>{L.name} <small>face kit · {L.set}</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Sits on</span>
        <select value={L.attach?.layer || ""} onChange={(e) => upd((l) => { l.attach = e.target.value ? { layer: e.target.value } : null; if (e.target.value && l.scale > 1.2) l.scale = 1; })}>
          <option value="">Free (in the scene)</option>{hosts.map((h) => <option key={h.id} value={h.id}>{h.name}'s head</option>)}
        </select>
      </div>
      {(() => {
        const A = L.attach, host = A ? hosts.find((h) => h.id === A.layer) : null, tgt = host || hosts.find((h) => h.id === s.selection) || hosts.find((h) => h.kind === "rig") || hosts[0];
        const bone = (h: typeof tgt) => (h && h.kind === "rig" ? (skeletonHeadBone(h)?.name.trim() || "Head") : "head");
        return (
          <div className="prop"><span className="lbl">Head</span>
            {host
              ? <><span title="The kit follows this bone: it is sized to the head art and turns with the head">Attach to head: {host.name} · {bone(host)}</span> <button onClick={() => upd((l) => { l.attach = null; })}>Detach</button></>
              : tgt ? <button onClick={() => upd((l) => { l.attach = { layer: tgt.id }; if (l.scale > 1.2) l.scale = 1; })} title="Put the kit on the head of this character (sized to its head)">Attach to head: {tgt.name} · {bone(tgt)}</button> : <span className="hint">Add a character or rig to attach it to a head.</span>}
          </div>
        );
      })()}
      <Num label="Size" value={L.scale} min={0.1} max={4} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      {!L.attach && <><Num label="X" value={L.x} min={-500} max={2500} onChange={(v) => upd((l) => { l.x = v; })} /><Num label="Y" value={L.y} min={-500} max={1500} onChange={(v) => upd((l) => { l.y = v; })} /></>}
      <div className="facetabs">{TABS.map((x) => <button key={x} className={tab === x ? "on" : ""} onClick={() => go(x)}>{x}</button>)}</div>
      <div className="animrow">
        <select value={A.ease} onChange={(e) => setA({ ...A, ease: e.target.value as Ease })} title="How poses blend in">{EASES.map((e) => <option key={e} value={e}>{e}</option>)}</select>
        <label title="Frames to blend into the new pose">blend <input type="number" className="num tiny" value={A.frames} min={0} max={120} onChange={(e) => setA({ ...A, frames: Number(e.target.value) })} /></label>
        <label title="Frames the pose holds before its end key (0 = no end key, it just stays)">hold <input type="number" className="num tiny" value={A.hold ?? 0} min={0} max={600} onChange={(e) => setA({ ...A, hold: Number(e.target.value) })} /></label>
        <label title="After the hold: blend back to the pose before (like a pose clip), or stay"><input type="checkbox" checked={A.back !== false} onChange={(e) => setA({ ...A, back: e.target.checked })} />return</label>
      </div>
      <PanelGuard resetKey={L.id + ":" + tab}>
      {tab === "Poses" && <Poses L={L} A={A} />}
      {tab === "Layers" && <Layers L={L} />}
      {tab === "Face" && <FaceTab L={L} />}
      {tab === "Eyes" && <Eyes L={L} />}
      {tab === "Brows" && <Brows L={L} />}
      {tab === "Mouth" && <Mouth L={L} />}
      {tab === "Lip sync" && <LipSync L={L} />}
      {tab === "Blink" && <Blink L={L} />}
      {tab === "Art" && <Art L={L} />}
      </PanelGuard>
    </>
  );
}

// one slider driving several tracks (left + right): signs flip mirrored values
function LinkNum({ L, keys, signs, label, min, max, step = 0.01 }: { L: FaceKitLayer; keys: string[]; signs?: number[]; label: string; min: number; max: number; step?: number }) {
  const s = usePanelStore();
  if (!keys.length) return null;
  const sg = (i: number) => signs?.[i] ?? 1;
  const ctl = keys.map((k) => trackCtl(L as never, k));
  const on = ctl.every((c) => c.on);
  return <Num label={label} value={trackAt(L as never, keys[0], s.time) * sg(0)} min={min} max={max} step={step}
    onChange={(v) => keys.forEach((k, i) => s.setTrackValue(L.id, k, v * sg(i)))}
    anim={{ on, atKey: on && ctl.every((c) => c.atKey), toggle: () => keys.forEach((k, i) => { if (ctl[i].on === on) s.toggleTrackAnim(L.id, k); }), toggleKey: () => { const at = on && ctl.every((c) => c.atKey); keys.forEach((k, i) => { if (!ctl[i].on || !!ctl[i].atKey === at) s.toggleTrackKeyAt(L.id, k); }); } }} />;
}

// the face as a whole: feature size / spacing / height (apart from the face size),
// head turn and nod on a sphere
function FaceTab({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const sph = L.sphere || { on: true, flat: 0.35, auto: true };
  const setS = (p: Partial<NonNullable<FaceKitLayer["sphere"]>>) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.sphere = { ...(K.sphere || { on: true, flat: 0.35, auto: true }), ...p }; });
  const has = (k: FKPart["kind"]) => L.parts.some((p) => p.kind === k);
  const feat = (k: "eye" | "brow" | "mouth" | "nose", name: string, spread: boolean) => has(k) && (
    <div key={k}><h5>{name}</h5>
      <TrackNum L={L as never} k={"fk.feat." + k + ".scale"} label="Size" min={0.3} max={2.5} step={0.01} />
      {spread && <TrackNum L={L as never} k={"fk.feat." + k + ".spread"} label="Spacing" min={-40} max={40} step={0.5} />}
      <TrackNum L={L as never} k={"fk.feat." + k + ".y"} label="Height" min={-60} max={60} step={0.5} />
    </div>
  );
  return (
    <>
      <h5>Head turn</h5>
      <Check label="Sphere head (features slide round when it turns)" value={sph.on} onChange={(v) => setS({ on: v })} />
      {sph.on && <Num label="Flat ↔ round" value={1 - sph.flat} min={0} max={1} step={0.01} onChange={(v) => setS({ flat: 1 - v })} />}
      {L.attach && <Check label="Turn with the character" value={sph.auto} onChange={(v) => setS({ auto: v })} />}
      <TrackNum L={L as never} k="fk.head.turn" label={L.attach && sph.auto ? "Extra turn°" : "Turn°"} min={-180} max={180} step={0.5} />
      <h5>Face layer (3D form)</h5>
      <div className="prop"><span className="lbl">Form</span>
        <select className="plate-shape" value={L.plate?.shape || "round"} onChange={(e) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.plate = { extrude: 0.25, corner: 1, ...(K.plate || {}), shape: e.target.value as "round" | "flat" }; })}>
          <option value="round">Round (sphere: features slide round)</option>
          <option value="flat">Flat plate (turns edge-on, with thickness)</option>
        </select>
      </div>
      {L.plate?.shape === "flat" && <Num label="Extrude (thickness)" value={L.plate.extrude} min={0} max={1.5} step={0.01} onChange={(v) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.plate = { ...K.plate!, extrude: v }; })} />}
      <Num label="Corner smoothness" value={L.plate?.corner ?? 1} min={0} max={1} step={0.01} onChange={(v) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.plate = { shape: "round", extrude: 0.25, ...(K.plate || {}), corner: v }; })} />
      <TrackNum L={L as never} k="fk.face.rot" label="Face rotation°" min={-180} max={180} step={0.5} />
      <TrackNum L={L as never} k="fk.face.sx" label="Squash / stretch X" min={0.3} max={2} step={0.01} />
      <TrackNum L={L as never} k="fk.face.sy" label="Squash / stretch Y" min={0.3} max={2} step={0.01} />
      <TrackNum L={L as never} k="fk.head.nod" label="Nod°" min={-45} max={45} step={0.5} />
      <h5>Face warp</h5>
      <TrackNum L={L as never} k="fk.face.bulge" label="Bulge (- pinch)" min={-1} max={1} step={0.01} />
      <TrackNum L={L as never} k="fk.face.taper" label="Taper (top wide / narrow)" min={-1} max={1} step={0.01} />
      <TrackNum L={L as never} k="fk.face.bend" label="Bend sideways" min={-1} max={1} step={0.01} />
      <h5>Wobble on expression change</h5>
      {(() => {
        const W = L.wobble || { ...DEFAULT_WOBBLE, on: false };
        const setW = (patch: Partial<FaceWobble>) => s.updateLayer(L.id, (x) => { const K = x as FaceKitLayer; K.wobble = { ...(K.wobble || { ...DEFAULT_WOBBLE, on: false }), ...patch }; });
        return <>
          <Check label="Stretch and settle when the expression changes" value={W.on} onChange={(v) => setW({ on: v })} />
          {W.on && <>
            <div className="prop"><span className="lbl">Style</span><select value={W.style} onChange={(e) => setW({ style: e.target.value as WobbleStyle })}>{WOBBLE_STYLES.map((q) => <option key={q} value={q}>{q === "anticipate" ? "anticipate (squash first)" : q}</option>)}</select></div>
            <div className="prop"><span className="lbl">Direction</span><select value={W.dir} onChange={(e) => setW({ dir: e.target.value as FaceWobble["dir"] })}><option value="up-down">up and down</option><option value="sideways">sideways</option><option value="pop">pop (grow and shrink)</option></select></div>
            <Num label="Intensity" value={W.amount} min={0} max={0.6} step={0.005} onChange={(v) => setW({ amount: v })} />
            <Num label="Length (s)" value={W.dur} min={0.1} max={2} step={0.05} onChange={(v) => setW({ dur: v })} />
            <Check label="Stretch the character's head too" value={W.head} onChange={(v) => setW({ head: v })} />
          </>}
        </>;
      })()}
      <div className="hint">On a character the face follows its facing on its own; Turn / Nod add to it. Round = a full ball (features squash at the edge and hide behind), flat = they slide sideways only.</div>
      <h5>Features (apart from the face size)</h5>
      {feat("eye", "Eyes", true)}{feat("brow", "Brows", true)}{feat("mouth", "Mouth", false)}{feat("nose", "Nose", false)}
    </>
  );
}

// the slider that sits on a picked expression icon
function XOver({ L, name, rest, onAdd }: { L: FaceKitLayer; name: string; rest: boolean; onAdd: () => void }) {
  const s = usePanelStore();
  const [m, setM] = useState(1);
  const k = "fk.x." + name, v = L.tracks[k]?.length ? trackAt(L as never, k, s.time) : 0, c = trackCtl(L as never, k);
  return (
    <div className="xover" onClick={(e) => e.stopPropagation()}>
      {!rest && <>
        <input type="range" min={0} max={m} step={0.01} value={Math.min(m, v)} onChange={(e) => s.setTrackValue(L.id, k, Number(e.target.value))} />
        <div className="xrow">
          <input type="number" className="num" step={0.05} value={Math.round(v * 100) / 100} onChange={(e) => { const n = Number(e.target.value); if (!isNaN(n)) s.setTrackValue(L.id, k, n); }} />
          <button className="mini" onClick={() => setM(m === 1 ? 2 : m === 2 ? 5 : 1)} title="Slider range">×{m}</button>
        </div>
      </>}
      <div className="xrow">
        {!rest && <button className={"watch" + (c.on ? " on" : "")} onClick={c.toggle} title="Stopwatch: animate this expression">⏱</button>}
        {!rest && <button className={"key" + (c.atKey ? " on" : "")} onClick={c.toggleKey} title="Keyframe at the playhead">◆</button>}
        <button className="mini add" onClick={onAdd} title="Add at the playhead as a block (blend / hold / return above)">＋ add</button>
      </div>
    </div>
  );
}

function Poses({ L, A }: { L: FaceKitLayer; A: Anim }) {
  const s = usePanelStore();
  const [both, setBoth] = useState(true);
  const fps = s.project.fps;
  const parts = (kind: FKPart["kind"]) => L.parts.filter((p) => p.kind === kind);
  const [pick, setPick] = useState("");
  const have = expressionNames(L), restName = L.parts.find((p) => p.kind === "eye")?.rest;
  const names = [...have.filter((n) => !EXPRESSION_NAMES.includes(n)), ...EXPRESSION_NAMES.filter((n) => have.includes(n))];   // yours first, then the set in sheet order
  const missing = EXPRESSION_NAMES.filter((n) => !have.includes(n)).length;
  const row = (label: string, list: FKPart[]) => {
    if (!list.length) return null;
    const sets = both ? [list] : list.map((p) => [p]);
    return sets.map((grp) => (
      <div key={label + grp.map((p) => p.id).join()}>
        <h5>{grp.length > 1 ? label : grp[0].name}</h5>
        <div className="grid-btns">{grp[0].poses.map((pose) => <button key={pose} onClick={() => s.updateLayer(L.id, (l) => { const K = l as FaceKitLayer, id = "xp" + Date.now().toString(36); setPose(K, grp.map((p) => p.id), pose, s.time, A, id, s.project.fps); K.exprs = [...(K.exprs || []), { id, name: (grp.length > 1 ? label : grp[0].name) + ": " + pose, t: s.time }]; })}>{pose}</button>)}</div>
      </div>
    ));
  };
  return (
    <>
      <h5>Expressions</h5>
      {missing > 0 && <div className="presets"><button onClick={() => s.updateLayer(L.id, (l) => { addExpressionSet(l as FaceKitLayer); })} title="Builds the expression set from this face's own shapes (poses you drew are kept)">Add the {missing} missing expressions</button></div>}
      <div className="xgrid">{names.map((n) => {
        const i = EXPRESSION_NAMES.indexOf(n), v = L.tracks["fk.x." + n]?.length ? trackAt(L as never, "fk.x." + n, s.time) : 0;
        return <div key={n} role="button" className={"xicon" + (pick === n ? " sel" : "") + (v ? " used" : "")} data-name={n} title={(EXPRESSION_LABEL[n] || n) + " · click for its slider"} onClick={() => setPick(pick === n ? "" : n)}
          style={i >= 0 ? { backgroundImage: `url(${exprSheet})`, backgroundPosition: `-${(i % 5) * 100}px -${Math.floor(i / 5) * 100}px` } : undefined}>{i < 0 && <span>{n}</span>}<em>{EXPRESSION_LABEL[n] || n}</em>
          {pick === n && <XOver L={L} name={n} rest={n === restName} onAdd={() => s.updateLayer(L.id, (l) => { applyExpression(l as FaceKitLayer, n, s.time, A, s.project.fps); })} />}
        </div>;
      })}</div>
      <div className="hint">Click an expression: its slider sits on the icon (drag it, or type a value; ×1 / ×2 / ×5 = range; ⏱ animates; ◆ keys; ＋ adds it at the playhead as a block with the blend / hold above).</div>
      <Check label="Left and right together" value={both} onChange={setBoth} />
      {row("Eyes", parts("eye"))}{row("Brows", parts("brow"))}{row("Mouth", parts("mouth"))}{row("Nose", parts("nose"))}
      <h5>On this face ({(L.exprs || []).length})</h5>
      <div className="facelist">{(L.exprs || []).slice().sort((a, b) => a.t - b.t).map((x) => (
        <div key={x.id} onClick={() => s.setTime(x.t)}><span>{x.name} · f {Math.round(x.t * fps)}</span>
          <button className="mini" title="Bake: the block's keys become ordinary keys you can edit one by one" onClick={(e) => { e.stopPropagation(); s.updateLayer(L.id, (l) => bakeExpr(l as FaceKitLayer, x.id)); }}>bake</button>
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
  const editingPart = !!s.kitScope && s.kitScope.layer === L.id && s.kitScope.part === pid;
  const k = "fk." + pid + "." + (layer?.id || role) + ".";
  // a part picked on the canvas opens here
  const cs = s.kitSel && s.kitSel.layer === L.id ? s.kitSel.part : null;
  const cr = s.kitSel && s.kitSel.layer === L.id ? s.kitSel.role : undefined;
  useEffect(() => { if (cs && (cs !== pid || (cr && cr !== role))) { const P = L.parts.find((q) => q.id === cs); if (P) setSel(P.id + "|" + (cr || P.layers[0]?.role || "")); } }, [cs, cr]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [poseName, setPoseName] = useState("");
  const [saveFor, setSaveFor] = useState<"part" | "both" | "face">("both");
  const [saved, setSaved] = useState("");
  const nowPose = part ? poseNow(poseAt(L, part, s.time, s.project.fps)) : "";
  const other = part && part.side ? L.parts.find((q) => q.kind === part.kind && q.side === (part.side === "L" ? "R" : "L")) : undefined;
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
      {part && (
        <div className="part-editor">
          <h5>{part.name} (whole part)</h5>
          <div className="presets">
            <button className={editingPart ? "on" : ""} onClick={() => { s.setKitEdit(null); if (editingPart) { s.setKitScope(null); s.setKitSel({ layer: L.id, part: pid }); } else { s.setKitScope({ layer: L.id, part: pid }); s.setKitSel({ layer: L.id, part: pid }); } }} title="Go inside this part on the canvas: hover / click its layers, double-click one to edit its points (or double-click the part)">{editingPart ? "✓ Inside " + part.name : "Edit " + part.name.toLowerCase()}</button>
            {other && <button onClick={() => { if (confirm(`Copy ${part.name} (shapes, poses, path keys, keyed values) to ${other.name}, mirrored?`)) s.updateLayer(L.id, (x) => { mirrorPart(x as FaceKitLayer, pid); }); }} title={"Copy every change of " + part.name + " to " + other.name + ", mirrored"}>Mirror → {other.name}</button>}
          </div>
          <div className="prop"><span className="lbl">Now showing</span><b style={{ flex: 1 }}>{nowPose}</b>
            <button className="mini" onClick={() => { if (confirm(`Make your edits part of the pose "${nowPose}" everywhere it is used?`)) s.updateLayer(L.id, (x) => { updatePose(x as FaceKitLayer, pid, nowPose, s.time, s.project.fps); }); }} title="Bake the edited shape into this pose (every key using it updates)">Update pose</button></div>
          <div className="prop"><span className="lbl">New pose</span><input value={poseName} placeholder="e.g. squint" onChange={(e) => setPoseName(e.target.value)} style={{ flex: 1 }} />
            <select value={saveFor} onChange={(e) => setSaveFor(e.target.value as "part")} title="Where the new pose is saved"><option value="part">this part</option><option value="both">both sides</option><option value="face">whole face</option></select>
            <button className="mini" disabled={!poseName.trim()} onClick={() => { const ids = saveFor === "face" ? L.parts.filter((q) => q.kind !== "head").map((q) => q.id) : saveFor === "both" ? L.parts.filter((q) => q.kind === part.kind).map((q) => q.id) : [pid]; let n = 0; s.updateLayer(L.id, (x) => { n = saveFacePose(x as FaceKitLayer, ids, poseName, s.time, s.project.fps); }); setPoseName(""); if (n) setSaved(`"${poseName.trim()}" saved on ${n} part(s): it is in the pose buttons${saveFor === "face" ? " and Whole face" : ""}.`); }} title="Save the face you see now as a pose (next to angry, sad…); it blends with all the others">Save</button></div>
          {saved && <div className="hint ok">{saved}</div>}
          <div className="hint">Your path edits belong to the pose they were made on ({nowPose}): other expressions still work and blend. Save as pose to reuse an edited shape anywhere.</div>
        </div>
      )}
      {part && layer && (
        <div className="part-editor">
          <h5>{part.name} · {ROLE_LABEL[layer.role] || layer.name}</h5>
          <div className="prop"><span className="lbl">Points</span>
            <button className={"mini" + (editing ? " on" : "")} onClick={() => s.setKitEdit(editing ? null : { layer: L.id, part: pid, role })} title="Drag this layer's points and handles on the canvas: each change is a path keyframe at the playhead (like After Effects)">{editing ? "✓ Editing points" : "Edit points"}</button>
            {layer.pathKeys?.length ? <button className="mini" onClick={() => upd((l) => { l.pathKeys = []; })} title="Remove this layer's path keyframes">Clear path keys</button> : null}
          </div>
          <div className="prop"><span className="lbl">Fill</span><ColorPick value={hex(layer.style.fill)} onChange={(e) => upd((l) => { l.style = { ...l.style, fill: e.target.value }; })} /><label className="check"><input type="checkbox" checked={!layer.style.fill} onChange={(e) => upd((l) => { l.style = { ...l.style, fill: e.target.checked ? null : "#ffffff" }; })} />none</label></div>
          <div className="prop"><span className="lbl">Stroke</span><ColorPick value={hex(layer.style.stroke)} onChange={(e) => upd((l) => { l.style = { ...l.style, stroke: e.target.value }; })} /><label className="check"><input type="checkbox" checked={!layer.style.stroke} onChange={(e) => upd((l) => { l.style = { ...l.style, stroke: e.target.checked ? null : "#2d1f0f" }; })} />none</label></div>
          <Num label="Stroke width" value={layer.style.width} min={0} max={20} step={0.1} onChange={(v) => upd((l) => { l.style = { ...l.style, width: v }; })} />
          <div className="prop"><span className="lbl">Weight profile</span><ProfileSel value={layer.style.profile} onChange={(v) => upd((l) => { l.style = { ...l.style, profile: v }; })} /></div>
          <Num label="Smooth" value={layer.smooth || 0} min={0} max={1} step={0.01} onChange={(v) => upd((l) => { l.smooth = v; })} />
          <Num label="Rough" value={layer.rough || 0} min={0} max={6} step={0.05} onChange={(v) => upd((l) => { l.rough = v; })} />
          <div className="prop"><span className="lbl">Caps</span><div className="seg">{(["round", "butt", "square"] as const).map((c) => <button key={c} className={layer.style.cap === c ? "on" : ""} onClick={() => upd((l) => { l.style = { ...l.style, cap: c, join: c === "round" ? "round" : l.style.join }; })}>{c}</button>)}</div></div>
          <Num label={"Points (" + (Math.max(...Object.values(layer.poses).map((b) => b.segs.length)) + (layer.extra || 0) + (Object.values(layer.poses)[0]?.closed ? 0 : 1)) + ")"} value={layer.extra || 0} min={0} max={20} step={1} onChange={(v) => upd((l) => { const n = Math.max(0, Math.round(v)); if (n === (l.extra || 0)) return; if (l.pathKeys?.length && !confirm("Changing the points clears this layer's path keyframes. Continue?")) return; l.pathKeys = []; l.extra = n; l.quality = 1; })} />
          <div className="hint">Adds one point at a time on the longest stretch (3 → 4 → 5…). The shape stays exactly the same; more points give finer editing and smoother blends.</div>
          <h5>Layer (keyable)</h5>
          <TrackNum L={L as never} k={k + "op"} label="Opacity" min={0} max={1} step={0.01} />
          <TrackNum L={L as never} k={k + "x"} label="Position X" min={-60} max={60} step={0.5} />
          <TrackNum L={L as never} k={k + "y"} label="Position Y" min={-60} max={60} step={0.5} />
          <TrackNum L={L as never} k={k + "rot"} label="Rotation" min={-90} max={90} step={0.5} />
          <TrackNum L={L as never} k={k + "scale"} label="Scale" min={0.2} max={3} step={0.01} />
          <TrackNum L={L as never} k={k + "sx"} label="Scale X" min={0.1} max={3} step={0.01} />
          <TrackNum L={L as never} k={k + "sy"} label="Scale Y" min={0.1} max={3} step={0.01} />
          <h5>{part.name} (whole part, keyable)</h5>
          <TrackNum L={L as never} k={"fk." + pid + ".op"} label="Opacity" min={0} max={1} step={0.01} />
          <TrackNum L={L as never} k={"fk." + pid + ".x"} label="Position X" min={-80} max={80} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".y"} label="Position Y" min={-80} max={80} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".rot"} label="Rotation" min={-90} max={90} step={0.5} />
          <TrackNum L={L as never} k={"fk." + pid + ".scale"} label="Scale" min={0.2} max={3} step={0.01} />
          <TrackNum L={L as never} k={"fk." + pid + ".sx"} label="Scale X" min={0.1} max={3} step={0.01} />
          <TrackNum L={L as never} k={"fk." + pid + ".sy"} label="Scale Y" min={0.1} max={3} step={0.01} />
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
      <h5>Detail lines (above / below the eye)</h5>
      {([["lineTop", "Line above"], ["lineBottom", "Line below"]] as const).map(([r, name]) => { const K = (suf: string) => eyes.map((e) => "fk." + e.id + "." + r + suf), flip = eyes.map((e, i) => (i > 0 && e.side !== eyes[0].side ? -1 : 1)); return (
        <div key={r}>
          <LinkNum L={L} keys={K("")} label={name + " (show)"} min={0} max={1} />
          <LinkNum L={L} keys={K(".smooth")} label="Straight ↔ curve" min={0} max={1.5} />
          <LinkNum L={L} keys={K(".curve")} label="Curve down ↔ up" min={-1} max={1} />
          <LinkNum L={L} keys={K(".peak")} label="Peak inner ↔ outer" min={-1} max={1} />
          <LinkNum L={L} keys={K(".x")} signs={flip} label="Position X" min={-30} max={30} step={0.5} />
          <LinkNum L={L} keys={K(".y")} label="Position Y" min={-30} max={30} step={0.5} />
          <LinkNum L={L} keys={K(".rot")} signs={flip} label="Rotation" min={-45} max={45} step={0.5} />
          <div className="prop"><span className="lbl">Weight profile</span><ProfileSel value={eyes[0]?.layers.find((l) => l.role === r)?.style.profile} onChange={(v) => s.updateLayer(L.id, (x) => { for (const p of (x as FaceKitLayer).parts) if (p.kind === "eye") { const ly = p.layers.find((l) => l.role === r); if (ly) ly.style = { ...ly.style, profile: v }; } })} /></div>
        </div>); })}
      <div className="hint">Small strokes that add detail (tired, sick, nervous…). Expressions show them on their own; these values show them any time (keyable). Edit their shape, colour and width in Layers.</div>
      <h5>Blink</h5>
      <div className="prop"><span className="lbl">What blinks</span>
        <select value={eyes[0]?.blink || "auto"} onChange={(e) => s.updateLayer(L.id, (x) => { for (const p of (x as FaceKitLayer).parts) if (p.kind === "eye") p.blink = e.target.value as FKPart["blink"]; })}>
          <option value="auto">Auto (lids if the eye has them, else the whole eye)</option><option value="lids">Upper lids close</option><option value="eye">Whole eye squashes to a line</option><option value="cornea">Only the cornea / pupil</option><option value="none">Nothing</option>
        </select></div>
      <div className="hint">Lids live inside the eyeball and turn on their own hinge, so rotating or closing them never opens a gap. Every value is keyable (⏱) and gets its own timeline row. Simple dot eyes without lids blink by squashing.</div>
    </>
  );
}

function Brows({ L }: { L: FaceKitLayer }) {
  const brows = L.parts.filter((p) => p.kind === "brow");
  const [link, setLink] = useState(() => store("tooner.browLink", "1") === "1");
  const setL = (v: boolean) => { setLink(v); try { localStorage.setItem("tooner.browLink", v ? "1" : "0"); } catch { /* ignore */ } };
  const keys = (suf: string) => brows.map((b) => "fk." + b.id + "." + suf);
  const flip = brows.map((b, i) => (i > 0 && brows.length > 1 && b.side !== brows[0].side ? -1 : 1));
  return (
    <>
      <Check label="Both brows together (rotation mirrored)" value={link} onChange={setL} />
      {link ? <div>
        <LinkNum L={L} keys={keys("smooth")} label="Straight ↔ curve" min={0} max={1.5} />
        <LinkNum L={L} keys={keys("curve")} label="Curve down ↔ up" min={-1} max={1} />
        <LinkNum L={L} keys={keys("peak")} label="Peak inner ↔ outer" min={-1} max={1} />
        <LinkNum L={L} keys={keys("rot")} signs={flip} label="Rotation" min={-45} max={45} step={0.5} />
        <LinkNum L={L} keys={keys("y")} label="Raise / lower" min={-40} max={40} step={0.5} />
      </div> : brows.map((b) => (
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
      <h5>Lips</h5>
      <div className="prop"><span className="lbl">Type</span><div className="seg">
        <button className={mouth.lips?.style !== "line" ? "on" : ""} onClick={() => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === mouth.id); if (P) P.lips = { width: P.lips?.width ?? 4, color: P.lips?.color ?? null, style: "art" }; })} title="Your SVG lips (fill, teeth, tongue): replace them from the Art tab">Your lips art</button>
        <button className={mouth.lips?.style === "line" ? "on" : ""} onClick={() => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === mouth.id); if (P) P.lips = { width: P.lips?.width ?? 4, color: P.lips?.color ?? null, style: "line" }; })} title="One single line while the mouth is closed; it opens into the mouth shape for open poses (talking, shouting)">Simple line</button></div></div>
      {mouth.lips?.style === "line" && <>
        <Num label="Line width" value={mouth.lips.width} min={0.5} max={16} step={0.1} onChange={(v) => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === mouth.id); if (P?.lips) P.lips.width = v; })} />
        <div className="prop"><span className="lbl">Line colour</span><ColorPick value={mouth.lips.color || "#2d1f0f"} onChange={(e) => s.updateLayer(L.id, (x) => { const P = (x as FaceKitLayer).parts.find((p) => p.id === mouth.id); if (P?.lips) P.lips.color = e.target.value; })} /></div>
      </>}
      <h5>Corner marks</h5>
      <div className="presets"><button onClick={() => s.updateLayer(L.id, (x) => mirrorMark(x as FaceKitLayer, mouth.id, "L"))} title="Copy the left mark (settings and keyed rotate / scale) to the right, mirrored">Mirror left mark → right</button><button onClick={() => s.updateLayer(L.id, (x) => mirrorMark(x as FaceKitLayer, mouth.id, "R"))}>right → left</button></div>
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

const PROFILES = [["uniform", "Uniform"], ["taper", "Taper both ends"], ["start", "Thick → thin"], ["end", "Thin → thick"], ["pinch", "Thin middle"], ["brush", "Brush (angle)"]] as const;
function ProfileSel({ value, onChange }: { value?: string; onChange: (v: FKLayerDef["style"]["profile"]) => void }) {
  return <select value={value || "uniform"} onChange={(e) => onChange(e.target.value as FKLayerDef["style"]["profile"])} title="How the line weight changes along the stroke">{PROFILES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>;
}
const PART_FILES = [["eyes", "Eyes"], ["brows", "Brows"], ["mouth", "Mouth + 8 lip sync shapes"], ["nose", "Nose"]] as const;
function Art({ L }: { L: FaceKitLayer }) {
  const s = usePanelStore();
  const [notes, setNotes] = useState<string[]>([]);
  const [fit, setFit] = useState(true), [borrow, setBorrow] = useState(true), [follow, setFollow] = useState(true);
  async function load(kind: "all" | "part") {
    const f = await pickArt();
    if (!f) return;
    try {
      const imp = importKit(new TextDecoder().decode(new Uint8Array(f.data)));
      const kinds = [...new Set(imp.parts.filter((p) => p.kind !== "head").map((p) => p.kind))];
      const use = kind === "all" ? imp.parts : imp.parts.filter((p) => p.kind !== "head");
      let n: string[] = [];
      s.updateLayer(L.id, (x) => { n = importParts(x as FaceKitLayer, use, imp.radius, { fit: kind === "part" ? fit : fit && kinds.length < 3, borrow, browsFollow: follow, head: kind === "all" }); addExpressionSet(x as FaceKitLayer); });
      setNotes([...imp.warnings, ...n, (kind === "all" ? "Art replaced: " : "Updated: ") + use.filter((p) => p.kind !== "head" || kind === "all").map((p) => p.name + " (" + p.poses.length + " poses)").join(", ")]);
    } catch (e) { alert("Could not read this SVG: " + (e as Error).message); }
  }
  return (
    <>
      <h5>One part at a time</h5>
      <div className="presets"><button onClick={() => load("part")} title="An SVG with only eyes, only brows, only the mouth or only the nose: just those parts change">Import part SVG…</button></div>
      <Check label="Fit to this face (keep each part's place and size)" value={fit} onChange={setFit} />
      <Check label="Borrow missing poses from the old art" value={borrow} onChange={setBorrow} />
      <Check label="Brows keep their place above the eyes" value={follow} onChange={setFollow} />
      <div className="prop"><span className="lbl">Templates</span><div className="seg">{PART_FILES.map(([k, label]) => <button key={k} title={"Download the " + label.toLowerCase() + " template (the head is only a size guide)"} onClick={async () => { const { KIT_PART_TEMPLATES } = await import("../facekit/kitTemplate"); download("tooner-face-" + k + ".svg", new Blob([KIT_PART_TEMPLATES[k]], { type: "image/svg+xml" })); }}>{k}</button>)}</div></div>
      <h5>The whole face</h5>
      <div className="presets"><button onClick={() => load("all")} title="Load your SVG (same layer names): the animation stays">Replace all art from SVG…</button>
        <button onClick={async () => { const { KIT_TEMPLATE } = await import("../facekit/kitTemplate"); download("tooner-face-kit.svg", new Blob([KIT_TEMPLATE], { type: "image/svg+xml" })); }}>Download full template</button></div>
      {notes.map((n, i) => <div key={i} className="hint">{n}</div>)}
      <div className="hint">Draw over a template in Illustrator and keep the names (eye left angry › eye ball, eye brow stroke, eye brow, eye cornea, pupil, eye lid inner shadow; brow left angry › eye brow stroke, eye brow; mouth AEI › lips, teeth top, teeth bottom, tongue). Add poses by adding groups (“eye left surprised”, “mouth O”). Any point count works. Switching to a simpler style (dot eyes, line mouth)? Missing poses borrow the old motion, and dot eyes blink by squashing.</div>
    </>
  );
}
