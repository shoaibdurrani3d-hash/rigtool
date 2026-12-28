// VFX mode's canvas tools (F1): ✦ Place effect (click = the chosen effect there, drag a mark = move that effect) and 🖱 Cursor paint
// (press and drag while the timeline runs: the effect comes out of the cursor and the path is kept). Marks = where the effects stand.
import { create } from "zustand";
import { newAnim } from "../core/anim";
import { updateNodes } from "../core/doc";
import { affApply, affInv, camAff, worldAff } from "../core/geom";
import { fxLayers, fxNodes, setMaster, unpackFx, type FxPack } from "../core/fxScene";
import { linkTargets, linkTo } from "../core/link";
import { addEmitter, presetOf } from "../core/particlePresets";
import { burnOf, setBurnP } from "../core/fxBurn";
import { emitOf, setEmit, type EmitVal } from "../core/particles";
import { addSfx, setSfx, sfxPreset } from "../core/shaderFx";
import type { Id, Scene } from "../core/types";
import { hitTest } from "./hit";
import { parentMap } from "./motionRecord";
import { presetsOf } from "./presetStore";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

const S = () => useApp.getState();
// pick = the card chosen in the library ("mine:<id>" = one of your own); stick = placed effects follow the object they were put on
export const useVfx = create<{ pick: string; stick: boolean; once: boolean; cat: string; layer: Id | null; redo: boolean }>(() => ({ redo: false, pick: "boom-fuel", stick: false, once: false, cat: "fire", layer: null }));
export const pickName = (id: string) => id.startsWith("mine:") ? presetsOf("vfx").find((p) => p.id === id.slice(5))?.name ?? "effect" : presetOf(id)?.label ?? sfxPreset(id)?.label ?? id;
const rootOf = (s: Scene, id: Id) => { let q = id; while (s.nodes[q]?.parent) q = s.nodes[q].parent!; return q; };

// put the effect in the scene (at = the click; none = where that effect usually goes), select it and let it play
export function putEffect(pick: string, at?: [number, number], onto?: Id | null): Id | null {
  const s = S(), sc: Scene = { ...s.doc.scene, anim: s.doc.scene.anim ?? newAnim() }, sx = sfxPreset(pick), on = !!sx?.aura || !!presetOf(pick)?.on; let r: { scene: Scene; id: Id };
  if (on) {      // an aura goes ON something
    const id = onto ?? s.selection[0]; if (!id || !sc.nodes[id]) { s.say(`${pickName(pick)}: select an object or a character first (or drag the card onto it)`); return null; }
    let top = id; for (let q = sc.nodes[id]; q?.parent; q = sc.nodes[q.parent]) if ((sc.nodes[q.parent]?.extra as { rig?: unknown } | undefined)?.rig) top = q.parent;      // a part of a character = the whole character
    r = sx ? { scene: setSfx(sc, top, pick), id: top } : addEmitter(sc, pick, undefined, undefined, top);
  } else if (pick.startsWith("mine:")) { const p = presetsOf<FxPack>("vfx").find((q) => q.id === pick.slice(5)); if (!p) return null; r = unpackFx(sc, p.data, at, p.name); }
  else if (sx) r = addSfx(sc, pick, at ?? [sc.frame.w / 2, sc.frame.h * 0.75]);
  else r = addEmitter(sc, pick, at);
  let out = r.scene; { const L = fxLayers(out, r.id), v = useVfx.getState(), timed = L?.list.filter((id) => { const p = emitOf(out.nodes[id])?.p; return p && (p.mode === "burst" || (p.mode === "hold" && p.pre === 0)); }) ?? []; if (L && timed.length) out = setMaster(out, { top: L.top, list: L.list }, { ...(s.frame > 0 && timed.length ? { start: s.frame } : {}), ...(v.once ? { every: 0 } : {}) }); }      // a hit starts at the playhead
  if (onto && !on) { const T = linkTargets(out, r.id), root = rootOf(out, onto), t = T.find((q) => q.id === onto || rootOf(out, q.id) === root); if (t) out = linkTo(out, r.id, t.id, s.frame) ?? out; }
  if (on && !sx) { const T = sc.nodes[onto ?? s.selection[0] ?? ""] ? Object.values(out.nodes).find((n) => burnOf(n) && !burnOf(sc.nodes[n.id])) : undefined; if (T && s.frame > 0) out = { ...out, nodes: { ...out.nodes, [T.id]: setBurnP(T, { from: s.frame }) } }; }
  s.setScene(out, "Add effect: " + pickName(pick)); s.select([r.id]); useVfx.setState({ pick, layer: null });
  useApp.setState({ timeline: true, playing: true }); s.say(`${pickName(pick)} added${onto && !on ? " (it follows the object)" : ""}: K = play / stop`); return r.id;
}
const origin = (s: Scene, id: Id) => { const m = worldAff(s, s.nodes[id]); return [m[4], m[5]] as const; };
export function drawFxMarks(x: CanvasRenderingContext2D, px: number, s: Scene, sel: Id[]) {
  const on = new Set(sel.flatMap((id) => fxLayers(s, id)?.list ?? []));
  x.save(); x.textAlign = "center"; x.textBaseline = "middle"; x.font = `${11 * px}px system-ui, sans-serif`;
  for (const n of fxNodes(s)) { const [a, b] = origin(s, n.id), hot = on.has(n.id); x.beginPath(); x.arc(a, b, 9 * px, 0, Math.PI * 2); x.fillStyle = hot ? "#2f6fd0" : "rgba(24,28,38,0.82)"; x.fill(); x.lineWidth = 1.5 * px; x.strokeStyle = hot ? "#fff" : "#4da3ff"; x.stroke(); x.fillStyle = "#fff"; x.fillText("✦", a, b + 0.5 * px); }
  x.restore();
}
const markAt = (s: Scene, p: Ptr): Id | null => { let best: Id | null = null, d = 13 / p.zoom; for (const n of fxNodes(s)) { const [a, b] = origin(s, n.id), q = Math.hypot(p.wx - a, p.wy - b); if (q < d) { d = q; best = n.id; } } return best; };
const label = (x: CanvasRenderingContext2D, px: number, t: string, p: Ptr) => { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; const w = x.measureText(t).width; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(p.wx + 12 * px, p.wy - 24 * px, w + 10 * px, 19 * px); x.fillStyle = "#fff"; x.fillText(t, p.wx + 17 * px, p.wy - 10 * px); x.restore(); };

export function placeFxTool(): ToolHandler {
  let hover: Ptr | null = null, drag: { id: Id; base: Scene; wx: number; wy: number; moved: boolean } | null = null;
  return {
    down(p) {
      const s = S(), hit = markAt(s.doc.scene, p);
      if (hit) { const L = fxLayers(s.doc.scene, hit)!; s.select([L.top]); useVfx.setState({ layer: hit }); drag = { id: L.top, base: s.doc.scene, wx: p.wx, wy: p.wy, moved: false }; return; }
      const v = useVfx.getState(), under = v.stick || sfxPreset(v.pick)?.aura || presetOf(v.pick)?.on ? hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom) : null; putEffect(v.pick, [p.wx, p.wy], under);
    },
    move(p) {
      hover = p; if (!drag) return; const n = drag.base.nodes[drag.id], inv = affInv(parentMap(drag.base, n)), a = affApply(inv, drag.wx, drag.wy), b = affApply(inv, p.wx, p.wy); drag.moved = true;
      S().preview(updateNodes(drag.base, [drag.id], (q) => ({ ...q, t: { ...q.t, x: q.t.x + b[0] - a[0], y: q.t.y + b[1] - a[1] } })));
    },
    up() { if (drag?.moved) S().commitFrom(drag.base, "Move effect"); drag = null; },
    overlay(x, px) { if (hover && !drag) { const s = S(), m = s.playing ? null : markAt(s.doc.scene, hover); label(x, px, m ? `Drag: move ${s.doc.scene.nodes[m].name}` : `Click: ${pickName(useVfx.getState().pick)}`, hover); } },
    busy: () => !!hover, cancel() { if (drag) S().preview(drag.base); drag = null; hover = null; },
  };
}

// 🖱 Cursor paint: pick an effect, then press and DRAW: only the drawing makes it (a click makes nothing). It comes out of the cursor while
// the timeline runs, with all its layers. "Draw it again" = the selected effect gets a new path instead.
// what an effect needs to come out of a cursor: bursts become a flow
const flows = (p: Record<string, EmitVal>): Record<string, EmitVal> => p.mode === "burst" ? { mode: "flow", rate: Math.max(2, Math.round(Number(p.count ?? 80) / Math.max(0.4, Math.min(1.5, Number(p.life ?? 2))))), every: 0, over: 0 } : p.ribbon ? { ribbon: false, rate: 80 } : {};
export function cursorEffect(sc: Scene, pick: string, at: [number, number], f0: number): { scene: Scene; top: Id; list: Id[] } | null {
  if (sfxPreset(pick) || presetOf(pick)?.on) return null; const s0: Scene = { ...sc, anim: sc.anim ?? newAnim() }; let r: { scene: Scene; id: Id };
  if (pick.startsWith("mine:")) { const p = presetsOf<FxPack>("vfx").find((q) => q.id === pick.slice(5)); if (!p) return null; r = unpackFx(s0, p.data, at, p.name); } else r = addEmitter(s0, pick, at);
  const L = fxLayers(r.scene, r.id), list = (L?.list ?? []).filter((id) => !!emitOf(r.scene.nodes[id])); if (!L || !list.length) return null; const nodes = { ...r.scene.nodes };
  for (const id of list) { const e = emitOf(nodes[id])!; nodes[id] = setEmit(nodes[id], { cur: [] }, { ...flows(e.p), zone: "cursor", pre: 0, start: f0, stop: 0 }); }
  return { scene: { ...r.scene, nodes }, top: r.id, list };
}
export function cursorFxTool(): ToolHandler {
  type Rec = { top: Id; list: Id[]; orig: Scene; f0: number; t0: number; cur: number[]; raf: number; last: Ptr; depth: number };
  let hover: Ptr | null = null, rec: Rec | null = null, wait: Ptr | null = null;
  const fNow = () => rec!.f0 + ((performance.now() - rec!.t0) / 1000) * (S().doc.scene.anim?.fps ?? 24);
  const add = (on: number) => {
    const s = S(), sc = s.doc.scene, f = rec!.cur.length ? fNow() : rec!.f0, [x, y] = affApply(affInv(camAff(sc.camera, sc.frame.w, sc.frame.h, rec!.depth)), rec!.last.wx, rec!.last.wy); if (rec!.cur.length && f <= rec!.cur[rec!.cur.length - 4]) return;
    rec!.cur = [...rec!.cur, f, Math.round(x * 10) / 10, Math.round(y * 10) / 10, on]; const fi = Math.floor(f), nodes = { ...sc.nodes }; for (const id of rec!.list) nodes[id] = setEmit(nodes[id], { cur: rec!.cur });
    s.preview({ ...sc, anim: { ...sc.anim!, frames: Math.max(sc.anim!.frames, fi) }, nodes }); if (fi !== s.frame) S().setFrame(fi);
  };
  const step = () => { if (!rec) return; add(1); rec.raf = requestAnimationFrame(step); };
  const begin = (p: Ptr, at: Ptr) => {
    const s = S(), sc = s.doc.scene, v = useVfx.getState(), L = v.redo ? fxLayers(sc, s.selection[0]) : null, old = L?.list.filter((q) => !!emitOf(sc.nodes[q])) ?? []; useApp.setState({ timeline: true, playing: false }); let next: Scene, top: Id, list: Id[];
    if (L && old.length) { const nodes = { ...sc.nodes }; for (const id of old) nodes[id] = setEmit(nodes[id], { cur: [] }, { ...flows(emitOf(nodes[id])!.p), zone: "cursor", pre: 0, start: s.frame }); next = { ...sc, anim: sc.anim ?? newAnim(), nodes }; top = L.top; list = old; }
    else { const r = cursorEffect(sc, v.pick, [at.wx, at.wy], s.frame); if (!r) { s.say(`${pickName(v.pick)} goes on an object: pick another effect to draw with`); return; } next = r.scene; top = r.top; list = r.list; }
    s.preview(next); rec = { top, list, orig: sc, f0: s.frame, t0: performance.now(), cur: [], raf: 0, last: at, depth: next.nodes[list[0]].depth }; add(1); rec.last = p; step();
  };
  const drop = () => { if (!rec) return; cancelAnimationFrame(rec.raf); const r = rec; rec = null; S().preview(r.orig); S().setFrame(r.f0); };
  return {
    down(p) { wait = p; },
    move(p) { hover = p; if (rec) rec.last = p; else if (wait && Math.hypot(p.wx - wait.wx, p.wy - wait.wy) * p.zoom > 5) { const at = wait; wait = null; begin(p, at); } },
    up(p) {
      if (wait) { wait = null; S().say(`Cursor paint: press and DRAW with ${pickName(useVfx.getState().pick)} (a click makes nothing)`); } if (!rec) return; rec.last = p; add(0); if (rec.cur.length < 12) { drop(); return; } cancelAnimationFrame(rec.raf); const r = rec; rec = null;
      S().commitFrom(r.orig, "Cursor paint"); S().select([r.top]); useVfx.setState({ layer: null }); S().setFrame(r.f0); S().say(`Drawn: frame ${r.f0} to ${Math.floor(r.cur[r.cur.length - 4])}. K = play it`);
    },
    key(e) { if (e.key === "Escape" && (rec || wait)) { wait = null; drop(); return true; } return false; },
    overlay(x, px) { if (hover) label(x, px, rec ? `REC frame ${Math.floor(fNow())}` : `Press and draw: ${useVfx.getState().redo && fxLayers(S().doc.scene, S().selection[0]) ? "a new path for the selected effect" : pickName(useVfx.getState().pick)}`, hover); },
    busy: () => !!hover, cancel() { wait = null; drop(); hover = null; },
  };
}
