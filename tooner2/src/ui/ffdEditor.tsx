// V6 FFD Editor (Animate mode > ▦ FFD; Cartoon Animator's FFD Editor): the lattice round the selected object on the canvas. Click a point,
// Shift / Ctrl + click or drag a box for several; drag = Move / Rotate / Scale them (W / E / T) - the points round them follow with a smooth
// FALLOFF (Soft selection radius + curve: the shape bends in one smooth curve instead of a stretched spot). Every edit is a key at the
// playhead. M = mirror edit (the left / right twin moves too), R = reset, A = average, B = show bones, 1..6 = the preset tabs, arrows nudge.
// The left panel: layers (additive, intensity, solo), lattice size / mode / softness / in-betweens, the edit buttons (mirror, flip, align,
// average, align to root, intensity - / +, reset, set key), the keys with their curves, the preset tabs + motion clips + Mine, Spring.
import { create } from "zustand";
import { useState } from "react";
import type { Id, Scene, SceneNode } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, worldAff, type Aff } from "../core/geom";
import { bonesOf, ffdBox, ffdLayersOf, ffdSetParts } from "../core/deform";
import { FFD_CURVES, FFD_MAX, FFD_MIN, layerOf, layerPts, parseKeys, resample, subdivide, type FfdCurve, type FfdKey, type FfdMode } from "../core/ffd";
import { addFfdLayer, applyClip, boxFor, boxStr, makePartSet, partSetBox, restBox, rideOn, setFfdKeys, setFfdP, writeFfdKey } from "../core/ffdScene";
import { ungroupNodes, updateNodes } from "../core/doc";
import { charOf as rigCharOf, rigOf } from "../core/rig";
import { wm } from "./editorWindows";
import { useSpr } from "./springState";
import { CLIP_CATS, CLIPS } from "../core/ffdLib";
import { exportPreset, savePreset, usePresetList } from "./presetStore";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { makePreset, parsePresets, type Preset } from "../core/presets";
import { FFD_SHAPE_TABS, shapePts } from "../core/ffdShapes";
import { LATTICE_SPRING_PRESETS as SPRING_PRESETS, LIVE_FFD, ffdSpringOf, ffdSpringStepper } from "../core/freeBones";
import { rootOf, setKey } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { Section } from "./Section";
import { KeyBtn } from "./Panels";
import { drawBones, isNull, useBoneEd } from "./boneEditor";

type Curve = "smooth" | "linear" | "sharp" | "sphere";
type Rts = "move" | "rotate" | "scale";
// P5: rec = ● Record my drag (a lattice drag is keyed frame by frame from the playhead); pv = the Spring section's Preview (drag the object,
// the jelly reacts live), pvRec = its ● Record (the drag becomes the object's position keys)
interface FfdEd { layer: string | null; sel: number[]; fall: number; curve: Curve; rts: Rts; mirror: boolean; axis: "h" | "v"; additive: boolean; tab: number; showBones: boolean; lattice: boolean; rec: boolean; pv: boolean; pvRec: boolean; set: (p: Partial<FfdEd>) => void }
export const useFfdEd = create<FfdEd>((set) => ({ layer: null, sel: [], fall: 30, curve: "smooth", rts: "move", mirror: false, axis: "h", additive: true, tab: 1, showBones: true, lattice: false, rec: false, pv: false, pvRec: false, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), E = () => useFfdEd.getState();
export const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const MODK = "mod:";

// ---------------- the target, its layer, the lattice now ----------------
export const ffdTargetOf = (sc: Scene): Id | null => { const id = S().selection[0]; return id && sc.nodes[id] ? id : null; };
export function activeLayer(sc: Scene, target: Id | null): Modifier | null {
  if (!target) return null; const L = (sc.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === target);
  const own = L.filter((m) => !m.p.sprHold); return L.find((m) => m.id === E().layer) ?? own[own.length - 1] ?? null;      // (a 🌀 spring layer is not bent by hand unless it is picked)
}
// a layer to edit: the chosen one, or a new "FFD 1" on the target
function ensureLayer(sc: Scene, target: Id): { scene: Scene; id: string } {
  const m = activeLayer(sc, target); if (m) return { scene: sc, id: m.id };
  const n = (sc.mods ?? []).filter((q) => q.type === "ffd" && q.targets[0] === target).length + 1, r = addFfdLayer(sc, target, "FFD " + n, {}); E().set({ layer: r.id }); return r;
}
interface Lat { m: Modifier | null; nx: number; ny: number; B: { x0: number; y0: number; x1: number; y1: number }; w: number; h: number; W: Aff; Wi: Aff; pts: number[]; P: (k: number, pts?: number[]) => [number, number] }
function lattice(sc: Scene, target: Id): Lat {
  const m = activeLayer(sc, target), L = layerOf(m?.p ?? { nx: 5, ny: 5 }), B = m ? ffdBox(sc, target, [m]) : restBox(sc, target), w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1;
  const W = worldAff(sc, sc.nodes[target]), pts = m ? layerPts(L, S().frame, 1, w / h) : new Array(L.nx * L.ny * 2).fill(0);
  const P = (k: number, q = pts): [number, number] => { const i = k % L.nx, j = Math.floor(k / L.nx); return affApply(W, B.x0 + (i / (L.nx - 1) + (q[k * 2] ?? 0)) * w, B.y0 + (j / (L.ny - 1) + (q[k * 2 + 1] ?? 0)) * h); };
  return { m, nx: L.nx, ny: L.ny, B, w, h, W, Wi: affInv(W), pts, P };
}
// the falloff weight of every point from the selection (1 on it; 0 beyond the radius); dist in the real shape (box %)
const shape = (c: Curve, t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : c === "linear" ? t : c === "sharp" ? t * t * t : c === "sphere" ? Math.sqrt(1 - (1 - t) * (1 - t)) : t * t * (3 - 2 * t));
export function falloff(nx: number, ny: number, w: number, h: number, sel: number[], radius: number, c: Curve): number[] {
  const out = new Array(nx * ny).fill(0), R = (radius / 100) * Math.max(w, h), on = new Set(sel); if (!sel.length) return out;
  for (let k = 0; k < nx * ny; k++) {
    if (on.has(k)) { out[k] = 1; continue; } if (R <= 0) continue;
    const i = k % nx, j = Math.floor(k / nx); let d = Infinity;
    for (const q of sel) { const a = q % nx, b = Math.floor(q / nx); d = Math.min(d, Math.hypot(((i - a) / (nx - 1)) * w, ((j - b) / (ny - 1)) * h)); }
    out[k] = shape(c, 1 - d / R);
  }
  return out;
}
// the mirror twin of a point (Mirror: Horizontal = left <-> right, Vertical = top <-> bottom), a mirrored move and the mirrored centre
const twin = (k: number, nx: number, ny = nx) => { const i = k % nx, j = Math.floor(k / nx); return E().axis === "v" ? (ny - 1 - j) * nx + i : j * nx + (nx - 1 - i); };
const mirD = (dx: number, dy: number): [number, number] => (E().axis === "v" ? [dx, -dy] : [-dx, dy]);
const mirC = (L: { w: number; h: number }, cx: number, cy: number): [number, number] => (E().axis === "v" ? [cx, L.h - cy] : [L.w - cx, cy]);
// apply an edit to the lattice moves: f(point in real box units, weight, mirrored) -> new point; with Mirror the twins get the mirrored edit
function editPts(L: { nx: number; ny: number; w: number; h: number }, base: number[], sel: number[], f: (x: number, y: number, wt: number, mir: boolean) => [number, number]): number[] {
  const { nx, ny, w, h } = L, e = E(), wt = falloff(nx, ny, w, h, sel, e.fall, e.curve), wm = e.mirror ? falloff(nx, ny, w, h, sel.map((k) => twin(k, nx, ny)), e.fall, e.curve) : null, out = [...base];
  for (let k = 0; k < nx * ny; k++) {
    const a = wt[k], b = wm ? wm[k] : 0; if (a <= 0 && b <= 0) continue;
    const i = k % nx, j = Math.floor(k / nx), x = (i / (nx - 1) + base[k * 2]) * w, y = (j / (ny - 1) + base[k * 2 + 1]) * h;
    let dx = 0, dy = 0;
    if (a > 0) { const q = f(x, y, a, false); dx += q[0] - x; dy += q[1] - y; }
    if (b > 0) { const q = f(x, y, b, true); dx += q[0] - x; dy += q[1] - y; }
    if (a > 0 && b > 0) { const s = Math.max(a, b) / (a + b); dx *= s; dy *= s; }
    out[k * 2] = base[k * 2] + dx / w; out[k * 2 + 1] = base[k * 2 + 1] + dy / h;
  }
  return out;
}
const centre = (L: { nx: number; ny: number; w: number; h: number }, pts: number[], sel: number[]): [number, number] => {
  let x = 0, y = 0; for (const k of sel) { x += (k % L.nx / (L.nx - 1) + pts[k * 2]) * L.w; y += (Math.floor(k / L.nx) / (L.ny - 1) + pts[k * 2 + 1]) * L.h; } return [x / sel.length, y / sel.length];
};
// write the layer's moves at the playhead (a key) - one undo step
function commitPts(label: string, f: (sc: Scene, target: Id, L: Lat) => number[] | null) {
  const sc0 = S().doc.scene, target = ffdTargetOf(sc0); if (!target) { S().say("FFD: select an object first"); return; }
  const r = ensureLayer(sc0, target), L = lattice(r.scene, target), pts = f(r.scene, target, L); if (!pts) return;
  S().setScene(writeFfdKey(r.scene, r.id, S().frame, pts), label);
}

// every object that has FFD layers (owner 2026-12-09: back in Animate, the boxes show again and a click picks one up)
export const ffdTargets = (sc: Scene): Id[] => [...new Set((sc.mods ?? []).filter((m) => m.type === "ffd" && sc.nodes[m.targets[0]] && sc.nodes[m.targets[0]].visible !== false).map((m) => m.targets[0]))];
function latticeAt(sc: Scene, wx: number, wy: number, skip: Id | null): Id | null {
  for (const t of ffdTargets(sc).reverse()) { if (t === skip) continue; const L = lattice(sc, t), [lx, ly] = affApply(L.Wi, wx, wy); if (lx > L.B.x0 && lx < L.B.x1 && ly > L.B.y0 && ly < L.B.y1) return t; }
  return null;
}
function drawGhost(x: CanvasRenderingContext2D, px: number, sc: Scene, t: Id) {
  const L = lattice(sc, t), Pk = (i: number, j: number) => L.P(j * L.nx + i);
  x.save(); x.lineWidth = 1 * px; x.setLineDash([3 * px, 3 * px]); x.strokeStyle = "rgba(255,210,122,0.55)";
  for (let j = 0; j < L.ny; j++) { x.beginPath(); for (let i = 0; i < L.nx; i++) { const q = Pk(i, j); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
  for (let i = 0; i < L.nx; i++) { x.beginPath(); for (let j = 0; j < L.ny; j++) { const q = Pk(i, j); if (j) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
  const q0 = L.P(0); x.setLineDash([]); x.font = `${11 * px}px system-ui, sans-serif`; x.fillStyle = "rgba(255,210,122,0.9)"; x.fillText(`▦ ${sc.nodes[t]?.name ?? ""} · ${L.m?.name ?? ""} (click to edit)`, q0[0], q0[1] - 8 * px); x.restore();
}

// a character part (a direct child of a rigged group) round this node; the part a set rides on, for any node in a set
export const partOf = (sc: Scene, id: Id): Id | null => { for (let n = sc.nodes[id]; n && n.parent; n = sc.nodes[n.parent]) if (rigOf(sc.nodes[n.parent])) return n.id; return null; };
const charOf = (sc: Scene, id: Id): Id | null => { if (rigOf(sc.nodes[id])) return id; const pt = partOf(sc, id); return pt ? sc.nodes[pt]?.parent ?? null : null; };
export function setAnchorOf(sc: Scene, id: Id): Id | null {
  for (let n: SceneNode | undefined = sc.nodes[id]; n; n = n.parent ? sc.nodes[n.parent] : undefined) for (const m of sc.mods ?? []) if (m.type === "ffd" && m.p.parts && (m.targets[0] === n.id || ffdSetParts(m).includes(n.id))) return m.targets[0];
  return null;
}
// the part sets on a character: [the part it rides on, set name, its parts]
export const partSets = (sc: Scene, ch: Id | null): [Id, string, Id[]][] => { if (!ch) return []; const seen = new Set<Id>(), out: [Id, string, Id[]][] = [];
  for (const m of sc.mods ?? []) { const a = m.targets[0]; if (m.type !== "ffd" || !m.p.parts || seen.has(a) || sc.nodes[a]?.parent !== ch) continue; seen.add(a); out.push([a, String(m.p.set ?? m.name), ffdSetParts(m)]); }
  return out; };
// an old FFD on a group made inside a character: the group goes (its parts back in the character, so bones / Attach find them) and the
// FFD layers become a part set riding on its first part (keys kept)
export function groupToSet(sc: Scene, g: Id): { scene: Scene; anchor: Id } | null {
  const G = sc.nodes[g]; if (!G || G.kind !== "group" || !G.parent || !rigOf(sc.nodes[G.parent]) || !G.children.length) return null;
  const kids = [...G.children], r = ungroupNodes(sc, [g]); let s = r.scene; const anchor = kids[0], parts = kids.slice(1), box = boxStr(partSetBox(s, anchor, parts));
  s = { ...s, mods: (s.mods ?? []).map((m) => (m.targets[0] === g ? { ...m, targets: [anchor, ...m.targets.slice(1)], ...(m.type === "ffd" ? { p: { ...m.p, parts: parts.join(","), box, set: m.p.set ?? G.name } as Modifier["p"] } : {}) } : m)) };
  return { scene: s, anchor };
}
function PartSets({ target, sel }: { target: Id; sel: Id[] }) {
  const sc = useApp((s) => s.doc.scene), [nm, setNm] = useState(""), ch = charOf(sc, target), sets = partSets(sc, ch);
  const L0 = (sc.mods ?? []).find((m) => m.type === "ffd" && m.targets[0] === target), inSet = L0?.p.parts ? ffdSetParts(L0) : null, G = sc.nodes[target];
  const parts = sel.filter((q) => sc.nodes[q]), many = parts.length >= 2 && parts.every((q) => partOf(sc, q) === q);
  const make = () => { const name = nm.trim() || parts.map((q) => sc.nodes[q].name).join(" + ").slice(0, 40); const r = makePartSet(S().doc.scene, parts[0], parts.slice(1), name);
    S().setScene(r.scene, "FFD part set: " + name); S().select([parts[0]]); E().set({ layer: r.id, sel: [] }); setNm(""); };
  const groupBtn = G?.kind === "group" && G.parent && rigOf(sc.nodes[G.parent]) && (sc.mods ?? []).some((m) => m.type === "ffd" && m.targets[0] === target);
  if (!ch && !many) return null;
  return <Section id="ffd-sets" title="Part sets" note={inSet ? "this set" : ""} defaultOpen>
    {many ? <div className="ffd-box ffd-mkset"><div className="dim">{parts.length} parts: {parts.map((q) => sc.nodes[q].name).join(", ")}</div>
      <div className="row"><input className="ffd-setname" placeholder="Name (Left arm, Leg, Face...)" value={nm} onChange={(ev) => setNm(ev.target.value)} />
        <button className="ffd-makeset" onClick={make} title="One lattice over these parts; it rides on the first one (its bone moves it). Nothing is grouped: bones and Attach keep working.">▦ Make part set</button></div></div>
      : ch ? <p className="dim ffd-sethint">Shift+click parts (head, arm, leg...) to pick several, then Make part set: one lattice over them.</p> : null}
    {inSet ? <div className="ffd-box ffd-thisset"><div className="row"><span className="dim">Bends</span><b>{[target, ...inSet].map((q) => sc.nodes[q]?.name ?? "?").join(" + ")}</b></div>
      <label className="prop"><span>Rides on</span><select className="ffd-rideon" value={target} title="The part whose bone moves the lattice" onChange={(ev) => { const v = ev.target.value; S().setScene(rideOn(S().doc.scene, target, v), "FFD set rides on " + (sc.nodes[v]?.name ?? "")); S().select([v]); }}>
        {[target, ...inSet].filter((q) => sc.nodes[q]).map((q) => <option key={q} value={q}>{sc.nodes[q].name}</option>)}</select></label>
      <button className="mini" title="Only the part it rides on keeps the FFD" onClick={() => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).map((m) => (m.type === "ffd" && m.targets[0] === target ? { ...m, p: { ...m.p, parts: "", ...boxFor(S().doc.scene, target) } as Modifier["p"] } : m)) }, "FFD: split the part set")}>Split the set</button></div> : null}
    {groupBtn ? <button className="ffd-ungroupset" title="The group goes - its parts return to the character (bones and Attach find them again); its FFD becomes a part set" onClick={() => { const r = groupToSet(S().doc.scene, target); if (!r) return; S().setScene(r.scene, "Group -> FFD part set"); S().select([r.anchor]); E().set({ layer: null, sel: [] }); }}>⇱ Ungroup into a part set (keeps the bones)</button> : null}
    {sets.length ? <div className="ffd-setlist">{sets.map(([a, n, ps]) => <button key={a} className={"mini" + (a === target ? " on" : "")} title={[a, ...ps].map((q) => sc.nodes[q]?.name).join(" + ")} onClick={() => { S().select([a]); E().set({ layer: null, sel: [] }); }}>▦ {n}</button>)}</div> : null}
  </Section>;
}

// ---------------- P5: the lattice spring's live Preview (drag the object, the jelly reacts; ● Record keys the drag) ----------------
const driverOf = (sc: Scene, target: Id): Id => { const par = sc.nodes[target]?.parent; return par && isNull(sc, par) ? par : target; };
const movedF = new Map<Id, SceneNode["t"]>();      // the dragged object's transform before Preview (put back when it ends)
const putBackF = (sc: Scene): Scene => (movedF.size ? updateNodes(sc, [...movedF.keys()].filter((id) => sc.nodes[id]), (n) => ({ ...n, t: { ...movedF.get(n.id)! } }) as SceneNode) : sc);
let fLoop = 0, fLast = "", fDrag: null | { driver: Id; p0: Ptr; t0: { x: number; y: number }; Pi: Aff } = null, fRec: null | { f0: number; t0: number; samples: [number, number, number][]; driver: Id; base: Scene } = null;
const fSteps = new Map<string, { key: string; step: ReturnType<typeof ffdSpringStepper>; k: number }>();
function fTick() {
  fLoop = requestAnimationFrame(fTick);
  const sc = S().doc.scene, target = ffdTargetOf(sc); if (!target) return;
  const list = ffdLayersOf(sc, target), B = list.length ? ffdBox(sc, target, list) : null; if (!B) return;
  const asp = (B.x1 - B.x0) / (B.y1 - B.y0 || 1) || 1, W = worldAff(sc, sc.nodes[target], false), f = S().frame; let sig = "";
  for (const m of list) { const sp = ffdSpringOf(m.p); if (!sp || !sp.k) { LIVE_FFD.delete(m.id); fSteps.delete(m.id); continue; }
    const L = layerOf(m.p), d = layerPts(L, f, Number(m.p.intensity ?? 1), asp), key = [L.nx, L.ny, B.x0, B.y0, B.x1, B.y1, m.p.sprB, m.p.sprS, m.p.sprG, m.p.sprAnchor, m.p.sprPreset].join("|");
    let st = fSteps.get(m.id); if (!st || st.key !== key) { st = { key, step: ffdSpringStepper(sp, L.nx, L.ny, B), k: sp.k }; fSteps.set(m.id, st); for (let i = 0; i < 60; i++) st.step(W, d, true, 60); }
    const out = Array.from(st.step(W, d, false, 60), (v) => v * sp.k); LIVE_FFD.set(m.id, out); sig += out.map((v) => v.toFixed(4)).join(","); }
  if (fRec && fDrag) { const fps = sc.anim?.fps ?? 24, fr = fRec.f0 + Math.round(((performance.now() - fRec.t0) / 1000) * fps), n = sc.nodes[fRec.driver]; if (n && (!fRec.samples.length || fRec.samples[fRec.samples.length - 1][0] !== fr)) fRec.samples.push([fr, n.t.x, n.t.y]); }
  if (sig === fLast) return; fLast = sig;
  S().preview({ ...sc });      // a new scene object: the canvas draws the jelly again
}
export function setFfdPreview(on: boolean) {
  if (on && !E().pv) { E().set({ pv: true, pvRec: false, sel: [] }); fSteps.clear(); fLast = ""; cancelAnimationFrame(fLoop); fLoop = requestAnimationFrame(fTick); return; }
  if (!on && E().pv) { cancelAnimationFrame(fLoop); fLoop = 0; fSteps.clear(); LIVE_FFD.clear(); fDrag = null; fRec = null; E().set({ pv: false, pvRec: false }); S().preview(putBackF(S().doc.scene)); movedF.clear(); }
}
useApp.subscribe((s, p) => { if (s.tool !== p.tool && p.tool === "ffd" && E().pv) setFfdPreview(false); });      // leaving the FFD tool ends Preview

// ---------------- the canvas tool ----------------
export function ffdTool(): ToolHandler {
  let drag: null | { kind: "pts"; base: Scene; work: Scene; id: string; target: Id; pts0: number[]; L: Lat; p0: Ptr; c: [number, number]; rec?: { f0: number; t0: number; samples: Map<number, number[]> } } | { kind: "box"; p0: Ptr; p1: Ptr } = null, hover: Ptr | null = null;
  const recAt = (r: { f0: number; t0: number }) => r.f0 + Math.round(((performance.now() - r.t0) / 1000) * (S().doc.scene.anim?.fps ?? 24));
  const pick = (L: Lat, p: Ptr) => { let best = -1, bd = 9 / p.zoom; for (let k = 0; k < L.nx * L.ny; k++) { const q = L.P(k), d = Math.hypot(q[0] - p.wx, q[1] - p.wy); if (d < bd) { bd = d; best = k; } } return best; };
  return {
    down(p) {
      const sc = S().doc.scene; let target = ffdTargetOf(sc);
      if (E().pv) {      // P5 Preview: a press anywhere drags the object (or its Null) - the jelly reacts live
        if (!target) return; const d = driverOf(sc, target), n = sc.nodes[d], par = n.parent ? sc.nodes[n.parent] : null;
        if (!movedF.has(d)) movedF.set(d, { ...n.t });
        fDrag = { driver: d, p0: p, t0: { x: n.t.x, y: n.t.y }, Pi: affInv(par ? worldAff(sc, par, false) : [1, 0, 0, 1, 0, 0]) };
        if (E().pvRec) fRec = { f0: S().frame, t0: performance.now(), samples: [], driver: d, base: putBackF(sc) };
        return;
      }
      if (target) { const L = lattice(sc, target), k = pick(L, p);
        if (k >= 0) {
          let sel = E().sel; if (p.shift || p.ctrl) sel = sel.includes(k) ? sel.filter((q) => q !== k) : [...sel, k]; else if (!sel.includes(k)) sel = [k];
          E().set({ sel }); if (!sel.includes(k)) return;
          const r = ensureLayer(sc, target), L2 = lattice(r.scene, target); if (r.scene !== sc) S().preview(r.scene);
          drag = { kind: "pts", base: sc, work: r.scene, id: r.id, target, pts0: L2.pts, L: L2, p0: p, c: centre(L2, L2.pts, sel), ...(E().rec ? { rec: { f0: S().frame, t0: performance.now(), samples: new Map<number, number[]>() } } : {}) }; return;
        }
        const [lx, ly] = affApply(L.Wi, p.wx, p.wy), pad = 0.15;      // inside the lattice: a box select
        if (lx > L.B.x0 - L.w * pad && lx < L.B.x1 + L.w * pad && ly > L.B.y0 - L.h * pad && ly < L.B.y1 + L.h * pad) { drag = { kind: "box", p0: p, p1: p }; return; }
      }
      const hit0 = hitTest(sc, p.wx, p.wy, 4 / p.zoom), part = hit0 ? partOf(sc, hit0) : null;
      if (p.shift && part) { const cur = S().selection.map((q) => partOf(sc, q) ?? q); S().select(cur.includes(part) ? cur.filter((q) => q !== part) : [...cur, part]); E().set({ sel: [], layer: null }); return; }      // Shift+click parts: a part set to make
      const anc = !p.ctrl && hit0 ? setAnchorOf(sc, hit0) : null; if (anc && anc !== target) { S().select([anc]); E().set({ sel: [], layer: null }); return; }
      const other = p.ctrl ? null : latticeAt(sc, p.wx, p.wy, target);      // inside another object's FFD box: edit that one
      if (other) { S().select([other]); E().set({ sel: [], layer: null }); return; }
      const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom);      // anything else: pick the object (Ctrl = the part itself)
      if (hit) { target = p.ctrl ? hit : rootOf(sc, hit); S().select([target]); E().set({ sel: [], layer: null }); return; }
      drag = { kind: "box", p0: p, p1: p };
    },
    move(p) {
      if (fDrag && p.buttons) { const d = fDrag, v = affApply([d.Pi[0], d.Pi[1], d.Pi[2], d.Pi[3], 0, 0], p.wx - d.p0.wx, p.wy - d.p0.wy); S().preview(updateNodes(S().doc.scene, [d.driver], (n) => ({ ...n, t: { ...n.t, x: d.t0.x + v[0], y: d.t0.y + v[1] } }) as SceneNode)); return; }
      hover = p; if (!drag || !p.buttons) { repaint(); return; }
      if (drag.kind === "box") { drag.p1 = p; repaint(); return; }
      const d = drag, L = d.L, a = affApply(L.Wi, d.p0.wx, d.p0.wy), b = affApply(L.Wi, p.wx, p.wy), [cx, cy] = d.c, sel = E().sel, mode = p.alt ? "rotate" : E().rts;
      let pts: number[];
      if (mode === "move") { const dx = b[0] - a[0], dy = b[1] - a[1]; pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => { const [mx, my] = mir ? mirD(dx, dy) : [dx, dy]; return [x + mx * wt, y + my * wt]; }); }
      else {
        const rel = (q: [number, number]): [number, number] => [q[0] - L.B.x0 - cx, q[1] - L.B.y0 - cy], A = rel(a), Bv = rel(b);
        if (mode === "rotate") { const ang = Math.atan2(Bv[1], Bv[0]) - Math.atan2(A[1], A[0]);
          pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => { const [ox, oy] = mir ? mirC(L, cx, cy) : [cx, cy], t = (mir ? -ang : ang) * wt, c = Math.cos(t), s = Math.sin(t); return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c]; }); }
        else { const f = Math.hypot(Bv[0], Bv[1]) / Math.max(1e-6, Math.hypot(A[0], A[1]));
          pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => { const [ox, oy] = mir ? mirC(L, cx, cy) : [cx, cy], k = 1 + (f - 1) * wt; return [ox + (x - ox) * k, oy + (y - oy) * k]; }); }
      }
      if (d.rec) d.rec.samples.set(recAt(d.rec), pts);      // P5 ● Record: the lattice sampled at the frame this moment falls on
      S().preview(writeFfdKey(d.work, d.id, S().frame, pts));      // the mirrored twins turn / scale about the mirrored centre (w - cx)
    },
    up(p) {
      if (fDrag) { fDrag = null;
        if (fRec) {      // ● Record: the drag becomes position keys of the object (its Null) from the playhead - one undo step
          const r = fRec; fRec = null; let s2 = putBackF(S().doc.scene); const last = r.samples[r.samples.length - 1]?.[0] ?? r.f0;
          for (const [f, x, y] of r.samples) { s2 = setKey(s2, r.driver, "t.x", f, Math.round(x * 100) / 100); s2 = setKey(s2, r.driver, "t.y", f, Math.round(y * 100) / 100); }
          if (s2.anim && last > s2.anim.frames) s2 = { ...s2, anim: { ...s2.anim, frames: last } };
          movedF.clear(); E().set({ pvRec: false }); S().preview(s2); S().commitFrom(r.base, "Record FFD spring drive"); S().say(`Recorded frames ${r.f0}-${last}: play the timeline to see the jelly follow`); }
        return; }
      const d = drag; drag = null; if (!d) return;
      if (d.kind === "pts" && d.rec && d.rec.samples.size) {      // P5 ● Record my drag: one lattice key per frame the pointer moved in (+ where it was let go), the keys that were in that stretch replaced
        const r = d.rec, fs = [...r.samples.keys()].sort((a, b) => a - b), end = Math.max(recAt(r), fs[fs.length - 1]), lastPts = r.samples.get(fs[fs.length - 1])!;
        let s2 = d.work; const m0 = (s2.mods ?? []).find((q) => q.id === d.id);
        if (m0) s2 = setFfdKeys(s2, d.id, parseKeys(m0.p.keys).filter((k) => k.f < r.f0 || k.f > end));
        for (const f of fs) s2 = writeFfdKey(s2, d.id, f, r.samples.get(f)!);
        if (end > fs[fs.length - 1]) s2 = writeFfdKey(s2, d.id, end, lastPts);
        if (s2.anim && end > s2.anim.frames) s2 = { ...s2, anim: { ...s2.anim, frames: end } };
        E().set({ rec: false }); S().preview(s2); S().commitFrom(d.base, "Record FFD drag"); S().say(`Recorded frames ${r.f0}-${end} (${fs.length} keys): play the timeline to see it`); return; }
      if (d.kind === "pts") { S().commitFrom(d.base, "FFD key"); return; }
      const sc = S().doc.scene, target = ffdTargetOf(sc); if (!target) return;
      if (Math.hypot(p.wx - d.p0.wx, p.wy - d.p0.wy) * p.zoom < 3) { if (!p.shift && !p.ctrl) E().set({ sel: [] }); return; }
      const L = lattice(sc, target), x0 = Math.min(d.p0.wx, p.wx), x1 = Math.max(d.p0.wx, p.wx), y0 = Math.min(d.p0.wy, p.wy), y1 = Math.max(d.p0.wy, p.wy), got: number[] = [];
      for (let k = 0; k < L.nx * L.ny; k++) { const q = L.P(k); if (q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) got.push(k); }
      E().set({ sel: p.shift || p.ctrl ? [...new Set([...E().sel, ...got])] : got });
    },
    key(e) {
      if (e.ctrlKey || e.metaKey) { if (e.key.toLowerCase() === "a") { const sc = S().doc.scene, t = ffdTargetOf(sc); if (t) { const L = lattice(sc, t); E().set({ sel: Array.from({ length: L.nx * L.ny }, (_, k) => k) }); } return true; } return false; }
      const k = e.key.toLowerCase();
      if (k === "escape") { if (drag?.kind === "pts") S().preview(drag.base); drag = null; E().set({ sel: [] }); return true; }
      if (k === "m") { E().set({ mirror: !E().mirror }); S().say("FFD mirror edit " + (E().mirror ? "on" : "off")); return true; }
      if (k === "r") { ffdOps.reset(!E().sel.length); return true; }
      if (k === "a") { ffdOps.average(); return true; }
      if (k === "b") { E().set({ showBones: !E().showBones }); return true; }
      if (k === "w") { E().set({ rts: "move" }); return true; } if (k === "e") { E().set({ rts: "rotate" }); return true; } if (k === "t") { E().set({ rts: "scale" }); return true; }
      if (/^[1-6]$/.test(k)) { E().set({ tab: +k - 1 }); return true; }
      if (k.startsWith("arrow") && E().sel.length) { const st = e.shiftKey ? 10 : 1, z = S().view.zoom, dx = (k === "arrowleft" ? -st : k === "arrowright" ? st : 0) / z, dy = (k === "arrowup" ? -st : k === "arrowdown" ? st : 0) / z;
        commitPts("FFD nudge", (_, __, L) => { const a = affApply(L.Wi, 0, 0), b = affApply(L.Wi, dx, dy), ox = b[0] - a[0], oy = b[1] - a[1]; return editPts(L, L.pts, E().sel, (x, y, wt, mir) => { const [mx, my] = mir ? mirD(ox, oy) : [ox, oy]; return [x + mx * wt, y + my * wt]; }); }); return true; }
      return false;
    },
    overlay(x, px) {
      const sc = S().doc.scene, target = ffdTargetOf(sc);
      for (const t of ffdTargets(sc)) if (t !== target) drawGhost(x, px, sc, t);
      if (!target) { if (hover) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("FFD: click an object (Ctrl = a part)", hover.wx + 12 * px, hover.wy); x.restore(); } return; }
      const L = lattice(sc, target), e = E(), wt = falloff(L.nx, L.ny, L.w, L.h, e.sel, e.fall, e.curve), wm = e.mirror ? falloff(L.nx, L.ny, L.w, L.h, e.sel.map((k) => twin(k, L.nx, L.ny)), e.fall, e.curve) : null;
      if (e.showBones) for (const m of bonesOf(sc, target)) drawBones(x, px, sc, m, null);
      x.save(); x.lineWidth = 1 * px; x.strokeStyle = "rgba(150,156,168,0.95)";
      const Pk = (i: number, j: number) => L.P(j * L.nx + i);
      for (let j = 0; j < L.ny; j++) { x.beginPath(); for (let i = 0; i < L.nx; i++) { const q = Pk(i, j); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      for (let i = 0; i < L.nx; i++) { x.beginPath(); for (let j = 0; j < L.ny; j++) { const q = Pk(i, j); if (j) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      const sz = (L.nx * L.ny > 400 ? 4 : 6) * px, on = new Set(e.sel);
      for (let k = 0; k < L.nx * L.ny; k++) {
        const q = L.P(k), f = Math.max(wt[k], wm ? wm[k] : 0);
        x.fillStyle = on.has(k) ? "#ff4d64" : f > 0 ? `rgba(255,${Math.round(200 - 110 * f)},${Math.round(120 - 60 * f)},1)` : "#ffffff";
        x.strokeStyle = on.has(k) ? "#8a1020" : "#4b515c"; x.fillRect(q[0] - sz / 2, q[1] - sz / 2, sz, sz); x.strokeRect(q[0] - sz / 2, q[1] - sz / 2, sz, sz);
      }
      if (e.sel.length && e.fall > 0) {      // the falloff reach round the selection
        const [cx, cy] = centre(L, L.pts, e.sel), c = affApply(L.W, L.B.x0 + cx, L.B.y0 + cy), R = (e.fall / 100) * Math.max(L.w, L.h) * Math.hypot(L.W[0], L.W[1]);
        x.setLineDash([4 * px, 4 * px]); x.strokeStyle = "rgba(255,170,80,0.8)"; x.beginPath(); x.arc(c[0], c[1], R, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
      }
      if (drag?.kind === "box") { const a = drag.p0, b = drag.p1; x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#ffffff"; x.strokeRect(a.wx, a.wy, b.wx - a.wx, b.wy - a.wy); x.setLineDash([]); }
      const q0 = L.P(0), keyed = L.m ? parseKeys(L.m.p.keys).some((k) => k.f === S().frame) : false;
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffd27a";
      x.fillText(e.pv ? `Preview · drag the object - the jelly reacts · right-click = off${e.pvRec ? " · ● recording" : ""}` : `FFD · ${L.m?.name ?? "new layer"} · ${e.rts}${e.mirror ? " · mirror" : ""}${keyed ? " · ◆ key here" : ""}${e.rec ? " · ● your next drag is recorded from frame " + S().frame : ""}`, q0[0], q0[1] - 26 * px); x.restore();
    },
    finish: () => { if (!E().pv) return false; setFfdPreview(false); S().say("Preview off"); return true; },      // right-click ends Preview
    busy: () => true,
    hovers: () => true,
    cancel() { if (drag?.kind === "pts") S().preview(drag.base); drag = null; fDrag = null; fRec = null; },
  };
}

// ---------------- the edit buttons ----------------
const selOrAll = (L: Lat) => (E().sel.length ? E().sel : Array.from({ length: L.nx * L.ny }, (_, k) => k));
export const ffdOps = {
  reset(all: boolean) { commitPts(all ? "FFD reset all" : "FFD reset selected", (_, __, L) => { if (all) return new Array(L.nx * L.ny * 2).fill(0); const out = [...L.pts]; for (const k of E().sel) out[k * 2] = out[k * 2 + 1] = 0; return out; }); },
  // Average: the lattice redistributed evenly from its 4 corners (a clean perspective / slant from the corners)
  average() { commitPts("FFD average", (_, __, L) => { const c = (i: number, j: number) => { const k = (j * L.nx + i) * 2; return [L.pts[k], L.pts[k + 1]]; }, a = c(0, 0), b = c(L.nx - 1, 0), d = c(0, L.ny - 1), e = c(L.nx - 1, L.ny - 1), out: number[] = [];
    for (let j = 0; j < L.ny; j++) for (let i = 0; i < L.nx; i++) { const u = i / (L.nx - 1), v = j / (L.ny - 1); for (const q of [0, 1]) out.push((1 - u) * (1 - v) * a[q] + u * (1 - v) * b[q] + (1 - u) * v * d[q] + u * v * e[q]); } return out; }); },
  // Align to root: the shape kept, moved back so its middle sits where it rests
  alignRoot() { commitPts("FFD align to root", (_, __, L) => { const n = L.nx * L.ny; let x = 0, y = 0; for (let k = 0; k < n; k++) { x += L.pts[k * 2]; y += L.pts[k * 2 + 1]; } return L.pts.map((v, k) => v - (k % 2 ? y : x) / n); }); },
  intensity(f: number) { commitPts(f > 1 ? "FFD intensity +" : "FFD intensity -", (_, __, L) => { const sel = new Set(selOrAll(L)); return L.pts.map((v, k) => (sel.has(k >> 1) ? v * f : v)); }); },
  flip(axis: "h" | "v") { commitPts("FFD flip", (_, __, L) => { const out = [...L.pts]; for (let j = 0; j < L.ny; j++) for (let i = 0; i < L.nx; i++) { const k = (j * L.nx + i) * 2, o = axis === "h" ? (j * L.nx + (L.nx - 1 - i)) * 2 : ((L.ny - 1 - j) * L.nx + i) * 2; out[k] = axis === "h" ? -L.pts[o] : L.pts[o]; out[k + 1] = axis === "v" ? -L.pts[o + 1] : L.pts[o + 1]; } return out; }); },
  // Mirror: the selected points' moves copied to their twins (horizontal: left <-> right, vertical: top <-> bottom)
  mirror(axis: "h" | "v") { commitPts("FFD mirror", (_, __, L) => { const out = [...L.pts]; for (const k of E().sel) { const i = k % L.nx, j = Math.floor(k / L.nx), o = (axis === "h" ? j * L.nx + (L.nx - 1 - i) : (L.ny - 1 - j) * L.nx + i) * 2; out[o] = axis === "h" ? -L.pts[k * 2] : L.pts[k * 2]; out[o + 1] = axis === "v" ? -L.pts[k * 2 + 1] : L.pts[k * 2 + 1]; } return out; }); },
  align(how: "left" | "hcentre" | "right" | "top" | "vcentre" | "bottom") { commitPts("FFD align", (_, __, L) => { const sel = E().sel; if (sel.length < 2) { S().say("Align: select 2 or more points"); return null; }
    const X = sel.map((k) => (k % L.nx) / (L.nx - 1) + L.pts[k * 2]), Y = sel.map((k) => Math.floor(k / L.nx) / (L.ny - 1) + L.pts[k * 2 + 1]), out = [...L.pts];
    const tx = how === "left" ? Math.min(...X) : how === "right" ? Math.max(...X) : X.reduce((a, b) => a + b, 0) / X.length, ty = how === "top" ? Math.min(...Y) : how === "bottom" ? Math.max(...Y) : Y.reduce((a, b) => a + b, 0) / Y.length;
    sel.forEach((k) => { if (how === "left" || how === "hcentre" || how === "right") out[k * 2] = tx - (k % L.nx) / (L.nx - 1); else out[k * 2 + 1] = ty - Math.floor(k / L.nx) / (L.ny - 1); }); return out; }); },
  numeric(mx: number, my: number, rot: number, sw: number, sh = sw) { if (!mx && !my && !rot && sw === 100 && sh === 100) return; commitPts("FFD transform", (_, __, L) => { const sel = selOrAll(L), [cx, cy] = centre(L, L.pts, sel), t = (rot * Math.PI) / 180;
    return editPts(L, L.pts, sel, (x, y, wt, mir) => { const kx = 1 + (sw / 100 - 1) * wt, ky = 1 + (sh / 100 - 1) * wt, a = (mir ? -t : t) * wt, c = Math.cos(a), s = Math.sin(a), [ox, oy] = mir ? mirC(L, cx, cy) : [cx, cy], X = (x - ox) * kx, Y = (y - oy) * ky, [dx, dy] = mir ? mirD((mx / 100) * L.w, (my / 100) * L.h) : [(mx / 100) * L.w, (my / 100) * L.h]; return [ox + X * c - Y * s + dx * wt, oy + X * s + Y * c + dy * wt]; }); }); },
  setKey() { commitPts("FFD set key", (_, __, L) => [...L.pts]); },
  shape(id: string) { const sh = FFD_SHAPE_TABS.flatMap(([, l]) => l).find((q) => q.id === id); if (!sh) return; commitPts("FFD preset: " + sh.name, (_, __, L) => { const add = shapePts(sh, L.nx, L.ny); return E().additive ? L.pts.map((v, k) => v + add[k]) : add; }); },
};

// ---------------- User Created: your saved lattice shapes / clips (K5: presets, a JSON file each - ui/presetStore.ts) ----------------
type MineData = { kind: "shape" | "clip"; nx: number; ny: number; keys: FfdKey[] };
type Mine = MineData & { id: string; name: string; p?: Preset<MineData> };
const useMine = (): Mine[] => usePresetList<MineData>("ffd").map((p) => ({ ...p.data, id: p.id, name: p.name, p }));
const saveMine = (it: Mine) => { const { id: _i, name, p: _p, ...data } = it; void savePreset("ffd", name, data).then(() => S().say(`"${name}" saved (User Created; a JSON file - ⬇ exports a copy)`)).catch((e) => S().say(String(e))); };
function applyMine(it: Mine) {
  const sc0 = S().doc.scene, target = ffdTargetOf(sc0); if (!target) { S().say("Select an object first"); return; }
  if (it.kind === "shape") { commitPts("FFD: " + it.name, (_, __, L) => { const p = it.nx === L.nx && it.ny === L.ny ? it.keys[0].pts : resample(it.keys[0].pts, it.nx, it.ny, "smooth", L.nx, L.ny); return E().additive ? L.pts.map((v, k) => v + p[k]) : p; }); return; }
  const f0 = S().frame, r = addFfdLayer(sc0, target, it.name, { nx: it.nx, ny: it.ny, keys: JSON.stringify(it.keys.map((k) => ({ ...k, f: k.f + f0 }))) }); E().set({ layer: r.id }); S().setScene(r.scene, "FFD clip: " + it.name);
}

// ---------------- the panel (laid out as Cartoon Animator's FFD Editor: load / save, Additive, the 6 preset tabs with 4 thumbnails a
// row, Modify: Move / Rotate / Scale, Mirror + axis, Align, Intensity, Flip, Average, Align to Root, Reset Selected / Reset All, Set Key;
// then ours, folded: Falloff, Keys, Layers, Lattice (the pen button), Motion clips, Mine, Spring) ----------------
// a preset thumbnail: the box (solid) and the shape it becomes (dashed), as CTA draws them
const Thumb = ({ at }: { at: (X: number, Y: number) => [number, number] }) => {
  const P = (X: number, Y: number) => { const d = at(X, Y); return [20 + (X + d[0] * 2.2) * 10, 20 + (Y + d[1] * 2.2) * 10].map((v) => Math.round(v * 10) / 10).join(" "); };      // the move drawn 2.2 x: readable at 40 px
  const edge: [number, number][] = []; for (let k = 0; k <= 8; k++) edge.push([-1 + k / 4, -1]); for (let k = 1; k <= 8; k++) edge.push([1, -1 + k / 4]); for (let k = 1; k <= 8; k++) edge.push([1 - k / 4, 1]); for (let k = 1; k < 8; k++) edge.push([-1, 1 - k / 4]);
  const d = "M" + edge.map(([X, Y]) => P(X, Y)).join(" L") + "Z", st = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const inner = [-0.5, 0, 0.5].map((c) => "M" + st.map((v) => P(c, v)).join(" L") + " M" + st.map((v) => P(v, c)).join(" L")).join(" ");      // the inner lines (the Inner tab moves them)
  return <svg width="40" height="40" viewBox="0 0 40 40"><rect x="10" y="10" width="20" height="20" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" /><path d={inner} fill="none" stroke="var(--accent, #4da3ff)" strokeOpacity="0.55" strokeWidth="0.8" /><path d={d} fill="rgba(77,163,255,0.12)" stroke="var(--accent, #4da3ff)" strokeWidth="1.3" strokeDasharray="3 2" /></svg>;
};
const Spin = ({ label, v, set, step = 1, cls }: { label: string; v: number; set: (v: number) => void; step?: number; cls?: string }) =>
  <label className="ffd-spin"><span>{label}</span><input className={cls} type="number" step={step} value={v} onChange={(e) => set(+e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>;
const Ico = ({ d }: { d: string }) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="0"><path d={d} /></svg>;
const Num = ({ label, v, set, min, max, step = 1, cls }: { label: string; v: number; set: (v: number) => void; min: number; max: number; step?: number; cls?: string }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v * 100) / 100}</code></label>;
const ALIGN: [Parameters<typeof ffdOps.align>[0], string, string][] = [["top", "Align top", "M4 4h16 M8 7v10 M15 7v6"], ["bottom", "Align bottom", "M4 20h16 M8 7v10 M15 11v6"], ["left", "Align left", "M4 4v16 M7 8h10 M7 15h6"],
  ["right", "Align right", "M20 4v16 M7 8h10 M11 15h6"], ["vcentre", "Centre vertically", "M4 12h16 M8 6v12 M15 8v8"], ["hcentre", "Centre horizontally", "M12 4v16 M6 8h12 M8 15h8"]];

// the pen button's bone display (as CTA's: Show Bone, Color, Size, Opacity)
function BoneDisplay() {
  const e = useFfdEd(), b = useBoneEd();
  return <div className="ffd-box"><div className="row"><label className="prop chk"><input type="checkbox" checked={e.showBones} onChange={(ev) => E().set({ showBones: ev.target.checked })} /><span>Show bones (B)</span></label>
    <input type="color" value={b.color} title="Bone colour" onChange={(ev) => useBoneEd.getState().set({ color: ev.target.value })} /></div>
    <Num label="Size" v={b.size} min={0.4} max={3} step={0.1} set={(v) => useBoneEd.getState().set({ size: v })} /><Num label="Opacity" v={b.opacity} min={0.1} max={1} step={0.05} set={(v) => useBoneEd.getState().set({ opacity: v })} /></div>;
}
export function FfdPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), sel = useApp((s) => s.selection), e = useFfdEd();
  const [num, setNum] = useState({ x: 0, y: 0, r: 0, w: 100, h: 100 }), [link, setLink] = useState(true), mine = useMine(), [nm, setNm] = useState(""), [q, setQ] = useState("");
  const target = sel[0] && sc.nodes[sel[0]] ? sel[0] : null;
  if (!target) return <div className="ffd-panel"><div className="ffd-title">FFD Editor</div><p className="dim">Click an object on the canvas (Ctrl+click = one part). A lattice appears round it; moving points or picking a preset makes a key at the playhead.</p></div>;
  const layers = (sc.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === target), m = activeLayer(sc, target), L = m ? layerOf(m.p) : null;
  const edit = (patch: Partial<Modifier["p"]>, label: string, key?: string) => { if (!m) return; S().setScene(setFfdP(S().doc.scene, m.id, patch), label, key); };
  const setGrid = (nx: number, ny: number) => { if (!m || !L) return; nx = Math.max(FFD_MIN, Math.min(FFD_MAX, Math.round(nx))); ny = Math.max(FFD_MIN, Math.min(FFD_MAX, Math.round(ny)));
    const keys = L.keys.map((k) => ({ ...k, pts: resample(k.pts, L.nx, L.ny, L.mode, nx, ny, L.soft).map((v) => Math.round(v * 1e4) / 1e4) })); E().set({ sel: [] });
    S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { nx, ny }), m.id, keys), "FFD lattice " + nx + " x " + ny); };
  // a new mode: every key converted to the new grid (Perspective = 2 x 2; back = the layer's columns / rows) - keys of another size would not bend the art
  const setMode = (mode: FfdMode) => { if (!m || !L) return; const nx = mode === "persp" ? 2 : Math.max(FFD_MIN, Math.round(Number(m.p.nx) || 5)), ny = mode === "persp" ? 2 : Math.max(FFD_MIN, Math.round(Number(m.p.ny) || 5));
    const keys2 = L.keys.map((k) => ({ ...k, pts: resample(k.pts, L.nx, L.ny, L.mode, nx, ny, L.soft).map((v) => Math.round(v * 1e4) / 1e4) })); E().set({ sel: [] });
    S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { mode }), m.id, keys2), "FFD mode"); };
  const keys = L?.keys ?? [], here = keys.find((k) => k.f === frame), prev = [...keys].reverse().find((k) => k.f <= frame);
  const setCurve = (f: number, c: FfdCurve) => { if (!m) return; S().setScene(setFfdKeys(S().doc.scene, m.id, keys.map((k) => (k.f === f ? { ...k, c } : k))), "FFD curve"); };
  const delKey = (f: number) => { if (!m) return; S().setScene(setFfdKeys(S().doc.scene, m.id, keys.filter((k) => k.f !== f)), "FFD delete key"); };
  const asp = (() => { const B = m ? ffdBox(sc, target, [m]) : restBox(sc, target); return (B.x1 - B.x0) / (B.y1 - B.y0 || 1); })();
  const apply = (p: Partial<typeof num>) => { const n = { ...num, ...p }; setNum({ x: 0, y: 0, r: 0, w: 100, h: 100 }); ffdOps.numeric(n.x, n.y, n.r, n.w, n.h); };
  const current = (): Mine | null => (m && L ? { id: "", name: m.name, kind: keys.length > 1 ? "clip" : "shape", nx: L.nx, ny: L.ny, keys: keys.length > 1 ? keys.map((k) => ({ ...k, f: k.f - keys[0].f })) : [{ f: 0, pts: layerPts(L, frame, 1, asp) }] } : null);
  const saveFile = () => { const it = current(); if (!it) { S().say("Select an FFD layer first"); return; } const { id: _i, name, p: _p, ...data } = it; void exportPreset(makePreset("ffd", name, data)).then((f) => f && S().say("Exported: " + f)); };
  const loadFile = async (f: File) => { const text = await f.text(), pre = parsePresets(text, "ffd"); let l: Mine[] = pre.map((p) => ({ ...(p.data as MineData), id: p.id, name: p.name }));
    if (!l.length) { try { const old = JSON.parse(text) as Mine[]; if (Array.isArray(old)) l = old.filter((q) => q && q.keys); } catch { /* not JSON */ } }      // an older .t2ffd list
    if (!l.length) { S().say("Not an FFD preset file"); return; } for (const it of l) saveMine(it); applyMine(l[0]); };
  const [tab, shapes, ico] = FFD_SHAPE_TABS[Math.min(e.tab, FFD_SHAPE_TABS.length - 1)];
  const two = e.sel.length >= 2;
  return <div className="ffd-panel cta">
    <div className="ffd-title">FFD Editor <span className="dim">· {sc.nodes[target].name}</span><button className="mini ffd-close" title="Close the FFD Editor (keys stay)" onClick={() => S().setTool("select")}>✕</button></div>
    <PartSets target={target} sel={sel} />
    <Section id="ffd-presets" title="Presets" defaultOpen>
    <div className="ffd-top">
      <label className="ffd-ibtn" title="Load FFD presets / a clip (.t2ffd)"><Ico d="M3 7h6l2 2h10v10H3z M3 7v12" /><input type="file" accept=".t2ffd,.json" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void loadFile(f); }} /></label>
      <button className="ffd-ibtn" title="Save this lattice shape / clip (.t2ffd)" onClick={saveFile}><Ico d="M5 4h12l3 3v13H5z M8 4v5h8V4 M8 20v-6h8v6" /></button>
      <span className="ffd-sp" />
      <label className="ffd-add" title="Additive: a preset is added to the shape at the playhead (several stack); off = it replaces it"><input className="ffd-additive" type="checkbox" checked={e.additive} onChange={(ev) => E().set({ additive: ev.target.checked })} />Additive</label>
      <button className={"ffd-ibtn" + (e.lattice ? " on" : "")} title="Display and lattice settings: show bones, bone colour / size / opacity; rows / columns, mode, softness, mesh detail, in-betweens" onClick={() => E().set({ lattice: !e.lattice })}><Ico d="M4 20l3-1 11-11-2-2L5 17z M14 6l2 2" /></button>
    </div>
    {e.lattice ? <BoneDisplay /> : null}
    {e.lattice && m && L ? <div className="ffd-box ffd-lattice-box">
      <div className="row"><label className="prop"><span>Columns</span><input className="ffd-nx" type="number" min={FFD_MIN} max={FFD_MAX} value={L.nx} disabled={L.mode === "persp"} onChange={(ev) => setGrid(+ev.target.value, L.ny)} /></label>
        <label className="prop"><span>Rows</span><input className="ffd-ny" type="number" min={FFD_MIN} max={FFD_MAX} value={L.ny} disabled={L.mode === "persp"} onChange={(ev) => setGrid(L.nx, +ev.target.value)} /></label></div>
      <div className="row">{[3, 5, 8, 12].map((n) => <button key={n} className="mini" onClick={() => setGrid(n, n)}>{n}×{n}</button>)}<button className="mini" disabled={L.nx * 2 - 1 > FFD_MAX || L.mode === "persp"} title="A row / column between every two (the shape is kept)" onClick={() => { const keys2 = L.keys.map((k) => ({ ...k, pts: subdivide(k.pts, L.nx, L.ny, L.mode, L.soft).pts })); S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { nx: L.nx * 2 - 1, ny: L.ny * 2 - 1 }), m.id, keys2), "FFD subdivide"); }}>Subdivide</button></div>
      <label className="prop"><span>Mode</span><select className="ffd-mode" value={L.mode} onChange={(ev) => setMode(ev.target.value as FfdMode)}><option value="smooth">Smooth</option><option value="straight">Straight cells</option><option value="persp">Perspective (2 × 2)</option></select></label>
      <Num label="Softness" v={L.soft} min={0} max={1} step={0.01} set={(v) => edit({ soft: v }, "FFD softness", "ffdsoft")} />
      <label className="prop"><span>Mesh detail</span><select value={L.detail} onChange={(ev) => edit({ detail: +ev.target.value }, "FFD mesh detail")}><option value={1}>Normal</option><option value={2}>Fine</option><option value={3}>Ultra</option></select></label>
      <label className="prop chk" title="A part that turns between two keys keeps its size"><input type="checkbox" checked={L.arc} onChange={(ev) => edit({ arc: ev.target.checked }, "FFD in-betweens")} /><span>Arc in-betweens</span></label>
    </div> : null}
    <div className="ffd-tabs2">{FFD_SHAPE_TABS.map(([t, , d], i) => <button key={t} className={e.tab === i ? "on" : ""} title={`${i + 1} · ${t}`} onClick={() => E().set({ tab: i })}><Ico d={d} /></button>)}</div>
    <div className="ffd-grid4" title={tab}>{shapes.map((sh) => <button key={sh.id} className="ffd-shape" data-shape={sh.id} title={sh.name} onClick={() => ffdOps.shape(sh.id)}><Thumb at={sh.at} /></button>)}</div>
    <div className="ffd-note dim">{tab} · {shapes.length} presets · {e.additive ? "added to" : "replaces"} the shape at frame {frame}{void ico}</div>
    </Section>
    <Section id="ffd-modify" title="Modify" defaultOpen>
      <div className="row ffd-rts">{(["move", "rotate", "scale"] as Rts[]).map((r) => <button key={r} className={e.rts === r ? "on" : ""} onClick={() => E().set({ rts: r })} title={(r === "move" ? "W" : r === "rotate" ? "E (or Alt + drag)" : "T") + " - what a drag on the canvas does"}>{r === "move" ? "✥ Move" : r === "rotate" ? "⟳ Rotate" : "⤢ Scale"}</button>)}<span className="dim">{e.sel.length ? `${e.sel.length} point${e.sel.length > 1 ? "s" : ""}` : "all points"}</span></div>
      <div className="ffd-lbl">Move :</div>
      <div className="row"><Spin label="X" v={num.x} set={(v) => apply({ x: v })} cls="ffd-mx" /><Spin label="Y" v={num.y} set={(v) => apply({ y: v })} cls="ffd-my" /></div>
      <div className="ffd-lbl">Rotate :</div>
      <div className="row"><Spin label="X" v={num.r} set={(v) => apply({ r: v })} cls="ffd-rot" /></div>
      <div className="ffd-lbl">Scale :</div>
      <div className="row"><Spin label="W" v={num.w} set={(v) => (link ? apply({ w: v, h: v }) : apply({ w: v }))} cls="ffd-sw" /><button className={"mini ffd-link" + (link ? " on" : "")} title="Keep W and H together" onClick={() => setLink(!link)}>🔗</button><Spin label="H" v={num.h} set={(v) => (link ? apply({ w: v, h: v }) : apply({ h: v }))} cls="ffd-sh" /></div>
      <div className="row"><label className="prop chk ffd-mirror-l" title="M: the twin points move mirrored with the ones you edit"><input className="ffd-mirror" type="checkbox" checked={e.mirror} onChange={(ev) => E().set({ mirror: ev.target.checked })} /><span>Mirror</span></label>
        <select className="ffd-axis" disabled={!e.mirror} value={e.axis} onChange={(ev) => E().set({ axis: ev.target.value as "h" | "v" })}><option value="h">Horizontal</option><option value="v">Vertical</option></select>
        <button className="mini" disabled={!e.sel.length} title="Copy the selected points' moves to their twins now" onClick={() => ffdOps.mirror(e.axis)}>Copy to twins</button></div>
      <div className="row ffd-align"><span className="ffd-lbl">Align :</span>{ALIGN.map(([h, t, d]) => <button key={h} className="ffd-ibtn sm" disabled={!two} title={t + " (2 or more points)"} onClick={() => ffdOps.align(h)}><Ico d={d} /></button>)}</div>
      <div className="row"><span className="ffd-lbl">Intensity :</span><button className="ffd-ibtn sm ffd-plus" title="Stronger (the moves × 1.15)" onClick={() => ffdOps.intensity(1.15)}>＋</button><button className="ffd-ibtn sm ffd-minus" title="Weaker (× 0.85)" onClick={() => ffdOps.intensity(0.85)}>−</button>
        <span className="ffd-sp" /><span className="ffd-lbl">Flip :</span><button className="ffd-ibtn sm" title="Flip horizontally" onClick={() => ffdOps.flip("h")}><Ico d="M12 3v18 M9 7L4 12l5 5z M15 7l5 5-5 5z" /></button><button className="ffd-ibtn sm" title="Flip vertically" onClick={() => ffdOps.flip("v")}><Ico d="M3 12h18 M7 9l5-5 5 5z M7 15l5 5 5-5z" /></button></div>
      <hr />
      <button className="ffd-wide" title="A: even out the lattice from its 4 corners" onClick={() => ffdOps.average()}>Average</button>
      <button className="ffd-wide" title="The shape kept, moved back to where it rests" onClick={() => ffdOps.alignRoot()}>Align to Root</button>
      <div className="row"><button className="ffd-wide half" disabled={!e.sel.length} onClick={() => ffdOps.reset(false)}>Reset Selected</button><button className="ffd-wide half ffd-reset" onClick={() => ffdOps.reset(true)}>Reset All</button></div>
      <button className="ffd-wide pri ffd-setkey" onClick={() => ffdOps.setKey()}>Set Key{here ? "" : ` (frame ${frame})`}</button>
      <label className="prop chk" title="While on, your next drag of the lattice points is keyed frame by frame from the playhead as you move (a wobble, a squash and stretch done by hand); the keys that were in that stretch are replaced. Off = a drag sets one key at the playhead. One drag = one take (Ctrl+Z undoes it)"><input className="ffd-rec" type="checkbox" disabled={e.pv} checked={e.rec} onChange={(ev) => E().set({ rec: ev.target.checked })} /><span>● Record my drag</span></label>
    </Section>
    <Section id="ffd-falloff" title="Falloff (soft selection)" note={e.fall ? e.fall + " %" : "off"} defaultOpen>
      <Num label="Radius %" v={e.fall} min={0} max={100} cls="ffd-fall" set={(v) => E().set({ fall: v })} />
      <label className="prop"><span>Curve</span><select className="ffd-curve-fall" value={e.curve} onChange={(ev) => E().set({ curve: ev.target.value as Curve })}><option value="smooth">Smooth</option><option value="linear">Linear</option><option value="sharp">Sharp</option><option value="sphere">Round</option></select></label>
      <p className="dim">The points round the ones you drag follow, less the farther they are: one smooth curve, no stretched spot.</p>
    </Section>
    <Section id="ffd-keys" title={`Keys (${keys.length})`}>
      {prev ? <label className="prop"><span>Curve {prev.f} →</span><select className="ffd-curve" value={prev.c ?? "smooth"} onChange={(ev) => setCurve(prev.f, ev.target.value as FfdCurve)}>{FFD_CURVES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label> : <p className="dim">No keys yet: move points or pick a preset.</p>}
      <div className="ffd-keys">{keys.map((k) => <div key={k.f} className={"row" + (k === here ? " on" : "")}><button className="mini" onClick={() => S().setFrame(k.f)}>◆ {k.f}</button><span className="dim">{FFD_CURVES.find((c) => c[0] === (k.c ?? "smooth"))?.[1]}</span><button className="mini" onClick={() => delKey(k.f)} title="Delete this key">✕</button></div>)}</div>
    </Section>
    <Section id="ffd-layers" title={`Layers (${layers.length})`} note={m ? m.name : ""}>
      {layers.map((qq) => <div key={qq.id} className={"row ffd-layer" + (qq.id === m?.id ? " on" : "")}>
        <input type="radio" checked={qq.id === m?.id} onChange={() => E().set({ layer: qq.id, sel: [] })} title="Edit this layer" />
        <input className="ffd-name" value={qq.name} onChange={(ev) => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).map((x) => (x.id === qq.id ? { ...x, name: ev.target.value } : x)) }, "Rename FFD layer", "ffdname" + qq.id)} />
        <label title="Shown"><input type="checkbox" checked={qq.on} onChange={(ev) => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).map((x) => (x.id === qq.id ? { ...x, on: ev.target.checked } : x)) }, "FFD layer on / off")} />👁</label>
        <label title="Solo: only this layer"><input type="checkbox" checked={qq.p.solo === true} onChange={(ev) => S().setScene(setFfdP(S().doc.scene, qq.id, { solo: ev.target.checked }), "FFD solo")} />S</label>
        <button className="mini" title="Delete this layer" onClick={() => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).filter((x) => x.id !== qq.id) }, "Delete FFD layer")}>✕</button>
      </div>)}
      <button className="ffd-new" onClick={() => { const r = addFfdLayer(S().doc.scene, target, "FFD " + (layers.length + 1), {}); E().set({ layer: r.id, sel: [] }); S().setScene(r.scene, "New FFD layer"); }}>+ New layer</button>
      {m ? <label className="prop slider" title="FFD strength: how much of this layer is applied (0 - 200 %, keyable)"><span>Strength</span><KeyBtn id={MODK + m.id} p="p.intensity" /><input className="ffd-intensity" type="range" min={0} max={2} step={0.01} value={Number(m.p.intensity ?? 1)} onChange={(ev) => edit({ intensity: +ev.target.value }, "FFD strength", "ffdint" + m.id)} /><code>{Math.round(Number(m.p.intensity ?? 1) * 100)} %</code></label> : null}
    </Section>
    <Section id="ffd-clips" title={`Motion clips (${CLIPS.length})`}>
      <input className="ffd-q" placeholder="Search: hop, melt, wobble…" value={q} onChange={(ev) => setQ(ev.target.value)} />
      {CLIP_CATS.map(([c, label, subs]) => { const inCat = CLIPS.filter((x) => x.cat === c && (!q || x.name.toLowerCase().includes(q.toLowerCase()))); if (!inCat.length) return null;
        return <details key={c} className="ffd-cat" open={!!q}><summary>{label} <span className="dim">{inCat.length}</span></summary>
          {subs.map((sb) => { const l = inCat.filter((x) => x.sub === sb); return l.length ? <div key={sb}><div className="dim ffd-sub">{sb}</div><div className="ffd-clipgrid">{l.map((x) => <button key={x.id} className="ffd-clip" data-clip={x.id} title={`${x.name} · ${x.len} frames${x.loop ? " · loops" : ""}${x.tr ? " · moves the object" : ""}: a new layer at frame ${frame}`} onClick={() => { const r = applyClip(S().doc.scene, target, x.id, frame); if (r) { E().set({ layer: r.id }); S().setScene(r.scene, "FFD clip: " + x.name); } }}>{x.name}</button>)}</div></div> : null; })}
        </details>; })}
    </Section>
    <Section id="ffd-mine" title={`User Created (${mine.length})`}>
      <UserCreatedHead kind="ffd" count={mine.length} />
      <div className="row"><input placeholder="name" value={nm} onChange={(ev) => setNm(ev.target.value)} />
        <button disabled={!m} onClick={() => { if (!m || !L) return; const it: Mine = { id: "m" + Date.now().toString(36), name: nm.trim() || "My shape", kind: "shape", nx: L.nx, ny: L.ny, keys: [{ f: 0, pts: layerPts(L, frame, 1, asp) }] }; saveMine(it); }}>Save shape</button>
        <button disabled={!m || keys.length < 2} onClick={() => { if (!m || !L) return; const f0 = keys[0].f, it: Mine = { id: "m" + Date.now().toString(36), name: nm.trim() || "My clip", kind: "clip", nx: L.nx, ny: L.ny, keys: keys.map((k) => ({ ...k, f: k.f - f0 })) }; saveMine(it); }}>Save clip</button></div>
      <div className="ffd-clipgrid">{mine.map((it) => <div key={it.id} className="ffd-mine"><button onClick={() => applyMine(it)} title={it.kind === "clip" ? `${it.keys.length} keys: a new layer at the playhead` : "Put on the key at the playhead"}>{it.kind === "clip" ? "▶ " : ""}{it.name}</button>{it.p ? <PresetActions p={it.p} /> : null}</div>)}</div>
    </Section>
    {rigCharOf(sc, target) ? <Section id="ffd-spring" title="🌀 Spring" note="hair, clothes, arms, whole body" defaultOpen><button className="mini" data-ffd-spring onClick={() => { useSpr.setState({ whole: !!rigOf(sc.nodes[target]) }); wm.open("sprffd"); }}>🌀 Spring on {rigOf(sc.nodes[target]) ? "the whole body" : "this part"}…</button></Section>
    : m ? <Section id="ffd-spring" title="Spring (jelly follow-through)" note={m.p.sprOn === true ? "on" : "off"}>
      <label className="prop chk"><input className="ffd-spr" type="checkbox" checked={m.p.sprOn === true || m.p.sprOn === 1} onChange={(ev) => edit({ sprOn: ev.target.checked }, "FFD spring")} /><span>The lattice lags and wobbles when the object moves</span></label>
      {m.p.sprOn === true ? <>
        <label className="prop"><span>Preset</span><select value={String(m.p.sprPreset ?? "jelly")} onChange={(ev) => { const pr = SPRING_PRESETS.find((x) => x.id === ev.target.value)!; edit({ sprPreset: pr.id, sprB: pr.s.bounce, sprS: pr.s.speed, sprG: pr.s.gravity }, "FFD spring preset"); }}>{SPRING_PRESETS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <Num label="Bounciness" v={Number(m.p.sprB ?? 90)} min={0} max={100} set={(v) => edit({ sprB: v }, "FFD spring", "ffdsprb")} />
        <Num label="Speed" v={Number(m.p.sprS ?? 35)} min={0} max={100} set={(v) => edit({ sprS: v }, "FFD spring", "ffdsprs")} />
        <Num label="Gravity" v={Number(m.p.sprG ?? 5)} min={-100} max={100} set={(v) => edit({ sprG: v }, "FFD spring", "ffdsprg")} />
        <Num label="Strength" v={Number(m.p.sprK ?? 1)} min={0} max={2} step={0.01} set={(v) => edit({ sprK: v }, "FFD spring", "ffdsprk")} />
        <label className="prop"><span>Still side</span><select value={String(m.p.sprAnchor ?? "bottom")} onChange={(ev) => edit({ sprAnchor: ev.target.value }, "FFD spring anchor")}>{[["bottom", "Bottom"], ["top", "Top"], ["left", "Left"], ["right", "Right"], ["centre", "Centre"], ["none", "None"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <div className="row ffd-pvrow"><button className={"ffd-pv" + (e.pv ? " on" : "")} title="Drag the object (or its Null) on the canvas: the lattice wobbles live while you change the settings. Right-click ends it; the object goes back. Nothing changes unless you Record" onClick={() => setFfdPreview(!e.pv)}>Preview</button>
          {e.pv ? <label className="prop chk" title="While on, your drag is keyed as the object's position from the playhead (play it back on the timeline)"><input className="ffd-pvrec" type="checkbox" checked={e.pvRec} onChange={(ev) => E().set({ pvRec: ev.target.checked })} /><span>● Record</span></label> : null}</div>
      </> : null}
    </Section> : null}
  </div>;
}
export type { Lat };
