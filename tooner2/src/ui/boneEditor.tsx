// The Bone Editor (Animate › 🦴 Free Bone; owner 2026-12-09: "exactly as Cartoon Animator's Bone Editor") + 🤸 Pose bones. The Spring
// Editor is its own tool (ui/springEditor.tsx) and targets the bones made here.
// Bone Tools: Add Bone (click = a bone point, click again = a child bone; a selected bone + Add Bone = a new branch from it; right-click /
// Esc stops; press-drag = one bone), Add Pin (no bone selected = the pin holds still; a bone selected = the pin moves with that bone; a
// pin again = remove), Connect, Insert…, Reduce, Mirror… (Horizontal / Vertical), Duplicate, Delete (the bone + its children), Reset
// (every bone and pin). With neither Add Bone nor Add Pin on: click = select, drag a joint / a bone = edit. Preview: try the rig - FK
// (drag a bone = turn it) or IK (drag a tip = the chain reaches) - nothing is keyed, leaving Preview puts it back. Subdivision: Show
// Wireframe (the mesh the art bends on), Density.
// 🤸 Pose bones tool: drag = turn (FK), the tip of a chain = IK, Alt = move, Shift = stretch / squash, double-click = rest; keys at the playhead.
import { GuideButton } from "./guideView";
import { create } from "zustand";
import { useEffect, useState } from "react";
import type { Id, Scene } from "../core/types";
import { newMod, type Modifier } from "../core/mods";
import { affApply, affInv, worldAff } from "../core/geom";
import { bonesOf, targetBox } from "../core/deform";
import { LIVE_SPRING, autoActOn, sbOf, sprOnV, springGroups, springStepper, boneOrder, charOf, connected, fbDef, type BonePose, isBoneChar, layerOf, poseFb, pruneBoneKeys, springAt, wfOf, wfPatch, type FBone, type FPin, type WfSet } from "../core/freeBones";
import { autoActive, drawLayerWire } from "./layerMesh";
import { layerBox, layersOf, makeBoneChar, nextBoneName } from "../core/boneChar";
import { eeChain, eeOf, toggleEE } from "../core/fbHuman";
import { HumanBody } from "./fbHumanUI";
import { isLocked } from "../core/doc";
import { layerPicture } from "../core/layerMask";
import { wm } from "./editorWindows";
import { newAnim, rootOf, setKey } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { Section } from "./Section";

type BMode = "add" | "pin" | "edit" | "xform" | "connect" | "ee";      // 3D-B ee = ✋ Edit End Effector (click bones)      // P2: xform = Transform Bone, connect = click the bone the selected chain hangs from
interface BoneEd { mode: BMode; sel: string | null; ik: boolean; color: string; size: number; opacity: number; preview: boolean; pvIk: boolean; rec: boolean; mkTab: "pose" | "layer"; dragKind: "turn" | "move" | "stretch"; ikChain: number; ikStretch: boolean; ikKeep: boolean; locks: string[]; pvSnap: { modId: string; vals: Record<string, unknown> } | null; wire: boolean; wfAll: boolean; mirrorDir: "h" | "v"; showMirror: boolean; showInsert: boolean; insertN: number; set: (p: Partial<BoneEd>) => void }
export const useBoneEd = create<BoneEd>((set) => ({ mode: "add", sel: null, ik: true, color: "#ffcf4a", size: 1, opacity: 0.9, preview: false, pvIk: true, rec: false, mkTab: "pose", dragKind: "turn", ikChain: 4, ikStretch: false, ikKeep: false, locks: [], pvSnap: null, wire: false, wfAll: true, mirrorDir: "h", showMirror: false, showInsert: false, insertN: 1, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), BE = () => useBoneEd.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const MODK = "mod:";
const uid = () => "b" + Date.now().toString(36).slice(-4) + Math.floor(Math.random() * 1296).toString(36);

// ---------------- the rig on the scene ----------------
// what the Bone Editor works on: the selection (a Null = its object); a layer of a bone character = the character (P2)
export const targetOf = (sc: Scene, id: Id | null | undefined): Id | null => { if (!id || !sc.nodes[id]) return null; const u = unNull(sc, id), ch = charOf(sc, u); return ch && ch !== u && !fbMod(sc, u) ? ch : u; };
export const fbTarget = (sc: Scene): Id | null => targetOf(sc, S().selection[0]);
// the layer of a bone character being worked on (the selected layer / a part inside it); null = none picked / not a character
export const curLayer = (sc: Scene, target: Id | null): Id | null => { if (!target || !isBoneChar(sc.nodes[target])) return null; const id = S().selection[0]; return id && sc.nodes[id] ? layerOf(sc, target, unNull(sc, id)) : null; };
// a bone that can be clicked: not locked, its layer not hidden / locked (Layer Manager)
export const boneOk = (sc: Scene, b: FBone) => !b.k && (!b.l || !sc.nodes[b.l] || (sc.nodes[b.l].visible !== false && !isLocked(sc, b.l)));
// select a bone; in a bone character its layer becomes the selected layer too
export function selectBone(sc: Scene, target: Id | null, id: string | null) {
  BE().set({ sel: id }); if (!id || !target || !isBoneChar(sc.nodes[target])) return;
  const m = fbMod(sc, target), b = m ? fbDef(m.p).bones.find((q) => q.id === id) : undefined; if (b?.l && sc.nodes[b.l] && S().selection[0] !== b.l) S().select([b.l]);
}
// the bones below a bone that belong to the same layer (Transform Bone moves those with it)
const subLayer = (bones: FBone[], id: string): string[] => { const me = bones.find((b) => b.id === id), out = [id]; const walk = (p: string) => { for (const b of bones) if (b.par === p && (b.l ?? "") === (me?.l ?? "")) { out.push(b.id); walk(b.id); } }; walk(id); return out; };
export const fbMod = (sc: Scene, target: Id | null): Modifier | null => (target ? bonesOf(sc, target)[0] ?? (sc.mods ?? []).find((m) => m.type === "bones" && m.targets[0] === target) ?? null : null);
function ensureMod(sc: Scene, target: Id): { scene: Scene; m: Modifier } {
  const m = fbMod(sc, target); if (m) return { scene: sc, m };
  const n = newMod("bones", [target]); return { scene: { ...sc, anim: sc.anim ?? newAnim(), mods: [...(sc.mods ?? []), n] }, m: n };
}
export const setP = (sc: Scene, id: string, patch: Partial<Modifier["p"]>): Scene => ({ ...sc, mods: (sc.mods ?? []).map((m) => (m.id === id ? { ...m, p: { ...m.p, ...patch } as Modifier["p"] } : m)) });
// P3 Auto Active Bone (on unless turned off in the Layer Manager ▾ menu): a bone off its layer's art is made inactive as it is drawn / moved
const writeBones = (sc: Scene, id: string, bones: FBone[]) => { const m = (sc.mods ?? []).find((q) => q.id === id); if (m && autoActOn(m.p)) bones = autoActive(sc, m.targets[0], bones);
  return pruneBoneKeys(setP(sc, id, { bones: JSON.stringify(bones.map((b) => ({ ...b, h: b.h.map((v) => Math.round(v * 100) / 100), t: b.t.map((v) => Math.round(v * 100) / 100) }))) }), id, bones); };
const writePins = (sc: Scene, id: string, pins: FPin[]) => setP(sc, id, { pins: JSON.stringify(pins.map((q) => q.map((v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)))) });
// a pose value key at the playhead (eased in / out like Cartoon Animator's default)
export function keyBone(sc: Scene, modId: string, prop: string, f: number, v: number): Scene {
  let s = setP(sc, modId, { [prop]: v }); s = setKey(s, MODK + modId, "p." + prop, f, v);
  const tr = s.anim!.tracks[MODK + modId]["p." + prop].map((k) => (k.f === f ? { ...k, i: "ease" as const, o: "ease" as const } : k));
  return { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [MODK + modId]: { ...s.anim!.tracks[MODK + modId], ["p." + prop]: tr } } } };
}
// the bones posed now (keys + spring) in world units
export function posedWorld(sc: Scene, m: Modifier) {
  const target = m.targets[0], W = worldAff(sc, sc.nodes[target]), def = fbDef(m.p), fps = sc.anim?.fps ?? 24, P = poseFb(def, m.p, springAt(sc, m, S().frame, fps));
  return { W, Wi: affInv(W), def, P, w: (b: FBone) => { const q = P.get(b.id)!; return { H: affApply(W, q.H[0], q.H[1]), T: affApply(W, q.T[0], q.T[1]) }; } };
}
// Subdivision › Show Wireframe: the mesh the art bends on - owner 2026-12-10: it hugs each layer's picture / drawing (ui/layerMesh.ts)
function drawWire(x: CanvasRenderingContext2D, px: number, sc: Scene, m: Modifier) { drawLayerWire(x, px, sc, m, S().frame, curLayer(sc, m.targets[0]), !BE().wfAll); }
// CTA-style bones: a kite from head to tip, a ring at the joint; pins = red dots
export function drawBones(x: CanvasRenderingContext2D, px: number, sc: Scene, m: Modifier, sel: string | null, rest = false, colorOf?: (id: string) => string | undefined) {
  const st = BE(), { W, def, w } = posedWorld(sc, m), sz = st.size;
  x.save(); x.globalAlpha = st.opacity;
  const wp = (b: FBone) => (rest ? { H: affApply(W, b.h[0], b.h[1]), T: affApply(W, b.t[0], b.t[1]) } : w(b)), hid = (b: FBone) => !!b.l && sc.nodes[b.l]?.visible === false;
  for (const b of def.bones) {      // P2: a bone hanging from a bone it does not touch (Connect across layers): a dashed line from that bone's tip
    const P = b.par ? def.bones.find((q) => q.id === b.par) : undefined; if (!P || connected(b, P) || hid(b) || hid(P)) continue;
    const a = wp(P).T, c = wp(b).H; x.save(); x.setLineDash([5 * px, 4 * px]); x.strokeStyle = st.color; x.lineWidth = 1.5 * px; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(c[0], c[1]); x.stroke(); x.restore();
  }
  for (const b of def.bones) {
    if (hid(b)) continue;      // P2: the bones of a hidden layer are hidden too
    const { H, T } = wp(b), dx = T[0] - H[0], dy = T[1] - H[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, r = Math.min(L * 0.16, 9 * px * sz), on = b.id === sel;
    x.globalAlpha = st.opacity * (boneOk(sc, b) ? 1 : 0.4);      // locked: faded
    x.beginPath(); x.moveTo(H[0], H[1]); x.lineTo(H[0] + dx * 0.18 + nx * r, H[1] + dy * 0.18 + ny * r); x.lineTo(T[0], T[1]); x.lineTo(H[0] + dx * 0.18 - nx * r, H[1] + dy * 0.18 - ny * r); x.closePath();
    if (b.ia) x.globalAlpha *= 0.8; const bc = b.ia ? "#8e8e93" : colorOf?.(b.id) ?? st.color;      // P3: an inactive bone is gray with a dashed outline (CTA: grayed out)
    x.fillStyle = on ? "rgba(47,111,208,0.6)" : bc + "66"; x.fill(); x.lineWidth = 1.3 * px; x.strokeStyle = on ? "#2f6fd0" : b.ia ? "#c7c7cc" : bc; if (b.ia) x.setLineDash([4 * px, 3 * px]); x.stroke(); x.setLineDash([]);      // Spring Editor: bones in their group colour, the selected one blue (as CTA)
    x.beginPath(); x.arc(H[0], H[1], 4 * px * sz, 0, Math.PI * 2); x.fillStyle = "#fff"; x.fill(); x.stroke();
    x.beginPath(); x.arc(T[0], T[1], 3 * px * sz, 0, Math.PI * 2); x.fillStyle = on ? "#2f6fd0" : bc; x.fill();
  }
  x.globalAlpha = st.opacity;
  { const ee = eeOf(m.p); if (ee.length) for (const b of def.bones) { if (!ee.includes(b.id) || hid(b)) continue; const { T } = wp(b); x.beginPath(); x.arc(T[0], T[1], 9 * px * sz, 0, Math.PI * 2); x.lineWidth = 2.5 * px; x.strokeStyle = "#ff3b30"; x.stroke(); } }      // 3D-B ✋ end effectors: a red ring at the tip
  const P0 = posedWorld(sc, m).P; for (const [a, b, bid] of def.pins) { const D = !rest && bid ? P0.get(bid)?.D : undefined, r = D ? affApply(D, a, b) : [a, b], q = affApply(W, r[0], r[1]), bone = bid ? def.bones.find((o) => o.id === bid) : undefined;
    if (bone) { const bw = rest ? { H: affApply(W, bone.h[0], bone.h[1]), T: affApply(W, bone.t[0], bone.t[1]) } : w(bone), mx = (bw.H[0] + bw.T[0]) / 2, my = (bw.H[1] + bw.T[1]) / 2; x.save(); x.setLineDash([3 * px, 3 * px]); x.strokeStyle = "rgba(255,159,10,0.8)"; x.lineWidth = px; x.beginPath(); x.moveTo(q[0], q[1]); x.lineTo(mx, my); x.stroke(); x.restore(); }      // a pin that follows a bone: orange, a dashed line to its bone
    x.beginPath(); x.arc(q[0], q[1], 5 * px * sz, 0, Math.PI * 2); x.fillStyle = bone ? "#ff9f0a" : "#ff3344"; x.fill(); x.strokeStyle = "#fff"; x.lineWidth = 1.2 * px; x.stroke(); }
  x.restore();
}
export const isNull = (sc: Scene, id: Id | null | undefined) => !!id && !!(sc.nodes[id]?.extra as { null?: boolean } | undefined)?.null;
export const unNull = (sc: Scene, id: Id): Id => { const n = sc.nodes[id]; return isNull(sc, id) && n?.kind === "group" && n.children[0] ? n.children[0] : id; };      // a Null drives an object: bones go on the object
function pickTarget(p: Ptr): Id | null {
  const sc = S().doc.scene, hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) return null; const ch = charOf(sc, hit);
  if (ch && !p.ctrl) { S().select([layerOf(sc, ch, hit) ?? ch]); BE().set({ sel: null }); return ch; }      // P2: a bone character: the layer clicked
  const t = p.ctrl ? hit : unNull(sc, rootOf(sc, hit)); S().select([t]); BE().set({ sel: null }); return t;
}
// the layer under the pointer (a bone character)
const layerAt = (sc: Scene, target: Id, p: Ptr): Id | null => { const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); return hit ? layerOf(sc, target, hit) : null; };
const near = (a: [number, number], p: Ptr, r = 9) => Math.hypot(a[0] - p.wx, a[1] - p.wy) < r / p.zoom;
export const segD = (p: Ptr, a: [number, number], b: [number, number]) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((p.wx - a[0]) * vx + (p.wy - a[1]) * vy) / L2)); return Math.hypot(p.wx - a[0] - vx * u, p.wy - a[1] - vy * u); };

const def0 = (m: Modifier) => fbDef(m.p);
// P3: a bone's menu (right-click on a bone) - where the pointer is
export const useBoneMenu = create<{ at: [number, number] | null }>(() => ({ at: null }));
// P3 step 3: Add Image plugs in here (files dropped on a bone; "pick an object" = the next canvas click)
export const boneHooks: { drop?: (files: File[], bone: string) => boolean; picking?: () => string | null; pick?: (p: Ptr) => boolean; cancelPick?: () => void } = {};
// ---------------- 🦴 the bone editor tool ----------------
export function boneEditTool(): ToolHandler {
  const pv = bonePoseTool(false);
  let chain: { pt: [number, number]; par: string | null } | null = null, chainOf: Id | null = null, chainL: Id | null = null, press: { p: Ptr; snap: { pt: [number, number]; par: string | null }; fromSel?: boolean } | null = null, hover: Ptr | null = null;
  let drag: null | { base: Scene; id: string; bone: string; what: "h" | "t" | "body" | "xmove" | "xturn"; p0: [number, number]; bones0: FBone[] } = null;      // xmove / xturn = Transform Bone
  // where a new bone starts: on a bone's tip (its child, connected) or a free spot (target units)
  const snapAt = (sc: Scene, m: Modifier | null, p: Ptr, Wi: number[]): { pt: [number, number]; par: string | null } => {
    if (m) { const { def, w } = posedWorld(sc, m), L = curLayer(sc, m.targets[0]), ok = (b: FBone) => boneOk(sc, b) && (!L || b.l === L);      // P2: only the current layer's bones
      for (const b of def.bones) { if (ok(b) && near(w(b).T, p)) return { pt: [...b.t] as [number, number], par: b.id }; } for (const b of def.bones) if (ok(b) && near(w(b).H, p) && !b.par) return { pt: [...b.h] as [number, number], par: null }; }
    const q = affApply(Wi as never, p.wx, p.wy); return { pt: [q[0], q[1]], par: null };
  };
  const addBone = (from: { pt: [number, number]; par: string | null }, to: [number, number]): string | null => {
    const sc0 = S().doc.scene, target = fbTarget(sc0); if (!target) return null; if (Math.hypot(to[0] - from.pt[0], to[1] - from.pt[1]) < 1e-3) return null;
    const r = ensureMod(sc0, target), def = fbDef(r.m.p), L = curLayer(sc0, target) ?? (from.par ? def.bones.find((q) => q.id === from.par)?.l : undefined);
    const b: FBone = { id: uid(), n: nextBoneName(def.bones), par: from.par, h: from.pt, t: to, ...(L ? { l: L } : {}) };      // P2: Bone_N, owned by the current layer
    S().setScene(writeBones(r.scene, r.m.id, [...def.bones, b]), "Add bone"); BE().set({ sel: b.id }); return b.id;
  };
  let holdPv: BMode | null = null;      // Space + drag preview: the mode to go back to
  const endChain = () => { chain = null; if (BE().mode === "add") BE().set({ sel: null }); repaint(); };      // the next click starts a new chain
  const live = () => { const sc = S().doc.scene, t = fbTarget(sc); if (chain && (chainOf !== t || chainL !== curLayer(sc, t) || BE().mode !== "add" || BE().preview)) chain = null; return t; };      // a chain belongs to one object (one layer) and to Add Bone
  return {
    down(p) {
      live();
      if (boneHooks.picking?.() && boneHooks.pick?.(p)) return;      // Add Image › pick an object on the canvas
      if (BE().preview) { pv.down(p); return; }      // Preview: try the rig (FK / IK), nothing keyed
      const sc = S().doc.scene; let target = fbTarget(sc);
      if (!target) { target = pickTarget(p); if (!target) S().say("Bones: click an object first (Ctrl = a part)"); return; }
      const m = fbMod(sc, target), W = worldAff(sc, sc.nodes[target]), Wi = affInv(W), mode: BMode = BE().mode === "edit" && p.alt ? "xform" : BE().mode;      // P3: Alt + drag = Transform Bone for this drag
      if (mode === "pin") {
        const r = ensureMod(sc, target), def = fbDef(r.m.p), i = def.pins.findIndex((q) => near(affApply(W, q[0], q[1]), p));
        let L = curLayer(sc, target); if (i < 0 && isBoneChar(sc.nodes[target]) && !L && !BE().sel) { L = layerAt(sc, target, p); if (!L) { S().say("Add Pin: pick a layer first (click its art, or its row in the 🗂 Layer Manager)"); return; } S().select([L]); }
        const q = affApply(Wi, p.wx, p.wy), sel = BE().sel, pins = i >= 0 ? def.pins.filter((_, k) => k !== i) : [...def.pins, (sel && def.bones.some((b) => b.id === sel) ? [q[0], q[1], sel] : L ? [q[0], q[1], "", L] : [q[0], q[1]]) as FPin];      // CTA: a bone selected = the pin moves with it; P2: a free pin belongs to its layer
        S().setScene(writePins(r.scene, r.m.id, pins), i >= 0 ? "Remove pin" : "Add pin"); return;
      }
      if (mode === "add" && isBoneChar(sc.nodes[target]) && !curLayer(sc, target) && !BE().sel) { const L = layerAt(sc, target, p); if (!L) { S().say("Add Bone: pick a layer first (click its art, or its row in the 🗂 Layer Manager)"); return; } S().select([L]); }      // P2: bones go on a layer
      if (mode === "add") { const sel = BE().sel, sb = sel && m ? fbDef(m.p).bones.find((b) => b.id === sel) : undefined;
        const fromSel = !chain && !!sb && !near(affApply(W, sb.t[0], sb.t[1]), p, 14);
        press = { p, snap: chain ? { pt: chain.pt, par: chain.par } : fromSel ? { pt: [...sb!.t] as [number, number], par: sb!.id } : snapAt(sc, m, p, Wi), fromSel }; return; }      // a selected bone: the new bone branches from its tip
      if (!m) return;      // edit: a joint, else a bone's body
      const { def } = posedWorld(sc, m), rest = (b: FBone, which: "h" | "t") => affApply(W, b[which][0], b[which][1]), ok = def.bones.filter((b) => boneOk(sc, b));
      if (mode === "ee") {      // 3D-B ✋ Edit End Effector (CTA): click a bone = it is / is not an end effector (red ring); CTA's rules refuse some
        let best: FBone | null = null, bd = 10 / p.zoom; for (const b of ok) { const d = Math.min(segD(p, rest(b, "h"), rest(b, "t")), Math.hypot(rest(b, "t")[0] - p.wx, rest(b, "t")[1] - p.wy)); if (d < bd) { bd = d; best = b; } }
        if (!best) { S().say("✋ Edit End Effector: click a bone (hands, feet, head) - right-click = done"); return; }
        const r = toggleEE(sc, target, best.id); if (r.scene !== sc) S().setScene(r.scene, "End effector"); S().say(r.msg); return;
      }
      if (mode === "connect") {      // P3 Connect (Cartoon Animator): the bone clicked (a bone of another layer: the arm's first bone) hangs from the selected one (the chest); then keep clicking = bones down that limb, right-click = done
        const par = def.bones.find((b) => b.id === BE().sel); if (!par) { BE().set({ mode: "edit" }); return; }
        const anc = new Set<string>(); for (let q: FBone | undefined = par, d = 0; q && d < 300; q = q.par ? def.bones.find((b) => b.id === q!.par) : undefined, d++) anc.add(q.id);      // not one of its own parents (a loop)
        let to: FBone | null = null, bd = 9 / p.zoom; for (const b of ok) { if (anc.has(b.id)) continue; const d = Math.min(Math.hypot(rest(b, "h")[0] - p.wx, rest(b, "h")[1] - p.wy), Math.hypot(rest(b, "t")[0] - p.wx, rest(b, "t")[1] - p.wy), segD(p, rest(b, "h"), rest(b, "t"))); if (d < bd) { bd = d; to = b; } }
        if (!to) { S().say("Connect: click the bone point that should hang from " + par.n + " (a bone of another layer) - right-click = done"); return; }
        const tb = to; S().setScene(writeBones(sc, m.id, def.bones.map((b) => (b.id === tb.id ? { ...b, par: par.id } : b))), "Connect bone");
        selectBone(S().doc.scene, target, tb.id); BE().set({ mode: "add", sel: tb.id }); chain = { pt: [...tb.t] as [number, number], par: tb.id }; chainOf = target; chainL = curLayer(S().doc.scene, target);
        S().say(`${tb.n} now hangs from ${par.n} - click on to add bones down this limb, right-click = done`); return;
      }
      if (mode === "xform") {      // P2 Transform Bone: drag a bone = move it (with the bones below it in its layer), its tip = turn / size it; the art does not move
        let best: FBone | null = null, what: "xmove" | "xturn" = "xmove", bd = 9 / p.zoom; const dist = (q: [number, number]) => Math.hypot(q[0] - p.wx, q[1] - p.wy);
        for (const b of ok) { const dT = dist(rest(b, "t")), dH = dist(rest(b, "h")), dB = segD(p, rest(b, "h"), rest(b, "t")), d = Math.min(dT, dH, dB); if (d < bd) { bd = d; best = b; what = dT <= dH && dT < 9 / p.zoom ? "xturn" : "xmove"; } }      // the nearest bone; on its tip = turn / size, else move
        if (!best) { pickTarget(p); return; }
        selectBone(sc, target, best.id); drag = { base: S().doc.scene, id: m.id, bone: best.id, what, p0: affApply(Wi, p.wx, p.wy) as [number, number], bones0: def.bones }; return;
      }
      for (const b of ok) for (const which of ["t", "h"] as const) if (near(rest(b, which), p)) { selectBone(sc, target, b.id); drag = { base: S().doc.scene, id: m.id, bone: b.id, what: which, p0: affApply(Wi, p.wx, p.wy) as [number, number], bones0: def.bones }; return; }
      let best: FBone | null = null, bd = 8 / p.zoom; for (const b of ok) { const d = segD(p, rest(b, "h"), rest(b, "t")); if (d < bd) { bd = d; best = b; } }
      if (best) { selectBone(sc, target, best.id); drag = { base: S().doc.scene, id: m.id, bone: best.id, what: "body", p0: affApply(Wi, p.wx, p.wy) as [number, number], bones0: def.bones }; }
      else { BE().set({ sel: null }); const t = pickTarget(p); if (t && t !== target) chain = null; }
    },
    move(p) {
      if (BE().preview) { pv.move(p, []); return; }
      hover = p; if (!drag || !p.buttons) { repaint(); return; }
      const d = drag, sc = d.base, target = fbTarget(sc)!, Wi = affInv(worldAff(sc, sc.nodes[target])), q = affApply(Wi, p.wx, p.wy), dx = q[0] - d.p0[0], dy = q[1] - d.p0[1];
      const b0 = d.bones0.find((b) => b.id === d.bone)!, out = d.bones0.map((b) => ({ ...b, h: [...b.h] as [number, number], t: [...b.t] as [number, number] }));
      if (d.what === "xmove" || d.what === "xturn") {      // Transform Bone: the bone + the bones below it in its layer, as one piece
        const ids = new Set(subLayer(d.bones0, d.bone)), H = b0.h, a0 = Math.atan2(d.p0[1] - H[1], d.p0[0] - H[0]), a1 = Math.atan2(q[1] - H[1], q[0] - H[0]), k = d.what === "xturn" ? Math.max(0.05, Math.hypot(q[0] - H[0], q[1] - H[1]) / (Math.hypot(d.p0[0] - H[0], d.p0[1] - H[1]) || 1)) : 1;
        const c = Math.cos(a1 - a0) * k, sn = Math.sin(a1 - a0) * k, f = (v: [number, number]): [number, number] => d.what === "xmove" ? [v[0] + dx, v[1] + dy] : [H[0] + c * (v[0] - H[0]) - sn * (v[1] - H[1]), H[1] + sn * (v[0] - H[0]) + c * (v[1] - H[1])];
        for (const b of out) if (ids.has(b.id)) { const o = d.bones0.find((x) => x.id === b.id)!; b.h = f(o.h); b.t = f(o.t); }
        S().preview(writeBones(sc, d.id, out)); return;
      }
      const mv = (b: FBone, which: "h" | "t") => { b[which] = [b0[which][0] + dx, b0[which][1] + dy]; };
      const me = out.find((b) => b.id === d.bone)!;
      if (d.what !== "t") mv(me, "h"); if (d.what !== "h") mv(me, "t");
      for (const c of out) { const c0 = d.bones0.find((x) => x.id === c.id)!; if (c.par === d.bone && connected(c0, b0) && d.what !== "h") { c.h = [...me.t] as [number, number]; } }      // children stay on the tip
      if (d.what !== "t") { const P = out.find((b) => b.id === me.par), P0 = d.bones0.find((b) => b.id === me.par); if (P && P0 && connected(b0, P0)) P.t = [...me.h] as [number, number]; }      // ... and the parent's tip on the head
      S().preview(writeBones(sc, d.id, out));
    },
    up(p) {
      if (BE().preview) { pv.up(p); if (holdPv) { const md = holdPv; holdPv = null; exitBonePreview(); BE().set({ mode: md }); } return; }      // Space + drag: back as it was
      if (drag) { S().commitFrom(drag.base, drag.what === "xmove" || drag.what === "xturn" ? "Transform bone" : "Edit bone"); drag = null; return; }
      if (!press) return; const pr = press; press = null;
      const sc = S().doc.scene, target = fbTarget(sc); if (!target) return; const Wi = affInv(worldAff(sc, sc.nodes[target])), to = affApply(Wi, p.wx, p.wy) as [number, number];
      if (Math.hypot(p.wx - pr.p.wx, p.wy - pr.p.wy) * p.zoom > 6) { const id = addBone(pr.snap, to); chain = id ? { pt: to, par: id } : null; chainOf = target; chainL = curLayer(S().doc.scene, target); return; }      // press-drag: one bone, the chain goes on from its tip
      if (!chain && pr.fromSel) { const id = addBone(pr.snap, to); chain = id ? { pt: to, par: id } : null; chainOf = target; chainL = curLayer(S().doc.scene, target); return; }      // a bone selected: the click = a bone from its tip to here (CTA)
      if (!chain) { chain = pr.snap; chainOf = target; chainL = curLayer(sc, target); repaint(); return; }      // the first click: where the chain starts
      const id = addBone(chain, to); chain = id ? { pt: to, par: id } : chain;
    },
    key(e) {
      const k = e.key.toLowerCase();
      // Esc ends the chain and drops the selection: the next click starts a new chain (not a branch of the last bone)
      if (k === "enter" && chain) { endChain(); return true; }      // P1: Enter (or right-click) finishes the chain
      if ((k === "enter" || k === "escape") && (BE().mode === "connect" || BE().mode === "ee")) { BE().set({ mode: "edit" }); return true; }      // P2: Connect done / cancelled
      if (k === "escape") { if (chain) { chain = null; if (BE().mode === "add") BE().set({ sel: null }); repaint(); return true; } if (drag) { S().preview(drag.base); drag = null; return true; } return false; }
      if (k === "delete" || k === "backspace") { if (BE().sel) { boneOps.remove(); return true; } return false; }
      if (k === "b" && !e.ctrlKey) { BE().set({ mode: "add" }); return true; }
      if (BE().sel && !e.ctrlKey && !e.altKey && !BE().preview && k.length === 1 && k !== "3") { const a = allActions().find((q) => q.key?.toLowerCase() === k && (!q.ok || q.ok())); if (a) { a.run(); return true; } }      // P3: the bone actions' letters (C Connect, I Insert, M Mirror, L Duplicate Layer + Mask)
      if (k === "3" && !e.ctrlKey && !BE().preview) { BE().set({ mode: BE().mode === "xform" ? "edit" : "xform" }); return true; }      // CTA: Transform Bone (3)
      return false;
    },
    overlay(x, px) {
      live(); const sc = S().doc.scene, target = fbTarget(sc), m = fbMod(sc, target);
      if (!target) { if (hover) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("Bones: click an object (Ctrl = a part)", hover.wx + 12 * px, hover.wy); x.restore(); } return; }
      const W = worldAff(sc, sc.nodes[target]), B = targetBox(sc, target), c = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([a, b]) => affApply(W, a, b));
      x.save(); x.setLineDash([4 * px, 4 * px]); x.strokeStyle = "rgba(255,207,74,0.6)"; x.lineWidth = px; x.beginPath(); c.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.stroke(); x.setLineDash([]); x.restore();
      const L = curLayer(sc, target); if (L) { const LB = layerBox(sc, target, L), lc = [[LB.x0, LB.y0], [LB.x1, LB.y0], [LB.x1, LB.y1], [LB.x0, LB.y1]].map(([a, b]) => affApply(W, a, b)); x.save(); x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "rgba(77,163,255,0.9)"; x.lineWidth = 1.5 * px; x.beginPath(); lc.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.stroke(); x.restore(); }      // P2: the selected layer
      if (m && BE().wire) drawWire(x, px, sc, m);
      if (m) drawBones(x, px, sc, m, BE().sel, !BE().preview);
      if (BE().mode === "add" && hover && !chain && m) {      // P3 (CTA): the joint under the pointer lights green = a click starts a branch from it
        const sn = snapAt(sc, m, hover, affInv(W) as never); if (sn.par || def0(m).bones.some((b) => !b.par && b.h[0] === sn.pt[0] && b.h[1] === sn.pt[1])) { const q = affApply(W, sn.pt[0], sn.pt[1]); x.save(); x.strokeStyle = "#3ddc84"; x.lineWidth = 3 * px; x.beginPath(); x.arc(q[0], q[1], 9 * px, 0, Math.PI * 2); x.stroke(); x.fillStyle = "#3ddc84"; x.beginPath(); x.arc(q[0], q[1], 4 * px, 0, Math.PI * 2); x.fill(); x.restore(); }
      }
      if (BE().mode === "add" && hover) {
        const from = chain?.pt ?? press?.snap.pt; if (from) { const a = affApply(W, from[0], from[1]); x.save(); x.strokeStyle = "#ffcf4a"; x.lineWidth = 2 * px; x.setLineDash([6 * px, 4 * px]); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(hover.wx, hover.wy); x.stroke(); x.restore(); }
      }
      const q0 = c[0]; x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(BE().preview ? `Preview (${BE().pvIk ? "IK" : "FK"}) · drag a bone - ${BE().rec ? "● your drag is keyed from frame " + S().frame : "nothing is keyed"}` : `Bones · ${BE().mode === "add" ? "Add Bone: click the joints · right-click ends a chain (Add Bone stays on) · right-click again = off" : BE().mode === "pin" ? (BE().sel ? "Add pin: click = a pin that follows the selected bone (a pin again = remove)" : "Add pin: click = a pin that holds still (a pin again = remove)") : BE().mode === "xform" ? "Transform Bone: drag a bone = move it, its tip = turn / size it (the art stays)" : BE().mode === "connect" ? "Connect: click the bone this chain hangs from" : BE().mode === "ee" ? "✋ Edit End Effector: click a bone = end effector on / off (red ring) · right-click = done" : "Edit: drag a joint or a bone; Delete removes"}`, q0[0], q0[1] - 26 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag) S().preview(drag.base); drag = null; chain = null; press = null; },
    finish: () => { live(); if (boneHooks.picking?.()) { boneHooks.cancelPick?.(); return true; }
      if (BE().preview) { holdPv = null; exitBonePreview(); S().say("Preview off"); repaint(); return true; }      // owner 2026-12-10: right-click ends Preview
      if (chain) { endChain(); return true; }      // P3: the chain ends, Add Bone stays on (CTA)
      const md = BE().mode; if (md === "add" || md === "pin" || md === "xform" || md === "connect" || md === "ee") { BE().set({ mode: "edit" }); repaint(); return true; }      // right-click again = the tool is done (no Esc)
      return false; },
    // P3: Space + drag a bone = try it live (Preview while you hold it; let go = back as it was); Space + drag elsewhere still pans
    spaceDown(p) {
      const sc = S().doc.scene, target = fbTarget(sc), m = fbMod(sc, target); if (!m || chain) return false;
      const { def, w } = posedWorld(sc, m); if (!def.bones.some((b) => boneOk(sc, b) && segD(p, w(b).H, w(b).T) < 9 / p.zoom)) return false;
      if (!BE().preview) { holdPv = BE().mode; enterBonePreview(m); } pv.down(p); return true;
    },
    // P3 step 3: a PNG / SVG dropped on a bone = Add Image to that bone
    dropFiles(files, p) {
      const sc = S().doc.scene, target = fbTarget(sc), m = fbMod(sc, target); if (!m || !boneHooks.drop) return false;
      const W = worldAff(sc, sc.nodes[m.targets[0]]), def = fbDef(m.p), rest = (b: FBone, k: "h" | "t") => affApply(W, b[k][0], b[k][1]);
      let best: FBone | null = null, bd = 16 / p.zoom; for (const b of def.bones) { if (!boneOk(sc, b)) continue; const d = segD(p, rest(b, "h"), rest(b, "t")); if (d < bd) { bd = d; best = b; } }
      return best ? boneHooks.drop(files, best.id) : false;
    },
    // P3: right-click a bone (nothing being drawn) = its menu at the pointer
    context(p, cx, cy) {
      const sc = S().doc.scene, target = fbTarget(sc), m = fbMod(sc, target); if (!m || BE().preview) return false;
      const W = worldAff(sc, sc.nodes[m.targets[0]]), def = fbDef(m.p), rest = (b: FBone, k: "h" | "t") => affApply(W, b[k][0], b[k][1]);
      let best: FBone | null = null, bd = 9 / p.zoom; for (const b of def.bones) { if (!boneOk(sc, b)) continue; const d = segD(p, rest(b, "h"), rest(b, "t")); if (d < bd) { bd = d; best = b; } }
      if (!best) return false; selectBone(sc, target, best.id); useBoneMenu.setState({ at: [cx, cy] }); return true;
    },
    hint: () => { live(); if (boneHooks.picking?.()) return "Add Image: click the object (a drawing, a picture) that should go on the bone - right-click = cancel"; if (BE().preview) return "Preview: drag a bone (FK turns it, IK pulls the chain by its tip) - nothing is keyed";
      if (BE().mode === "connect") return "Connect: click the bone point this chain should hang from (a bone of another layer) · Enter / right-click = done · Esc = cancel";
      if (BE().mode === "xform") return "Transform Bone: drag a bone = move it (with the bones below it in its layer) · drag its tip = turn / size it · the art does not move";
      if (BE().mode !== "add") return null;
      return chain ? "Add Bone: click = the next joint · Enter or right-click = end this chain (Add Bone stays on)" : fbTarget(S().doc.scene) ? "Add Bone: click = where a chain starts · a green joint = a branch from it · right-click = Add Bone off · Space + drag a bone = try it" : null; },
  };
}

// ---------------- 🤸 the pose tool ----------------
export function bonePoseTool(keyed = true): ToolHandler {
  let drag: null | { base: Scene; m: Modifier; bone: string; kind: "turn" | "move" | "stretch" | "ik" | "reach"; p0: Ptr; v0: Record<string, number> } = null, last = 0;
  // P5 ● Record (Bone Editor Preview): the drag is sampled frame by frame from the playhead (real time) and becomes that bone's keys
  let rec: null | { f0: number; t0: number; samples: Map<string, number> } = null;
  const recAt = () => (rec ? rec.f0 + Math.round(((performance.now() - rec.t0) / 1000) * (S().doc.scene.anim?.fps ?? 24)) : 0);
  const pick = (sc: Scene, m: Modifier, p: Ptr) => { const { def, w } = posedWorld(sc, m); let best: FBone | null = null, bd = 9 / p.zoom, tip = false;
    for (const b of def.bones) { if (!boneOk(sc, b)) continue; const q = w(b), d = segD(p, q.H, q.T); if (d < bd) { bd = d; best = b; tip = Math.hypot(p.wx - q.T[0], p.wy - q.T[1]) < Math.hypot(p.wx - q.H[0], p.wy - q.H[1]); } } return { b: best, tip };
  };
  return {
    down(p) {
      const sc = S().doc.scene; let target = fbTarget(sc), m = fbMod(sc, target);
      if (!target || !m) { target = pickTarget(p); m = fbMod(S().doc.scene, target); if (!m && target) S().say("Pose bones: this object has no bones yet - add them with the 🦴 Bones tool"); return; }
      const { b, tip } = pick(sc, m, p); if (!b) { const t = pickTarget(p); if (t !== target) return; return; }
      selectBone(sc, target, b.id);
      const now = Date.now(); if (keyed && now - last < 300) { let s = sc; for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) if (Number(m.p[k + b.id] ?? (k === "s_" ? 1 : 0)) !== v) s = keyBone(s, m.id, k + b.id, S().frame, v); S().setScene(s, "Bone back to rest"); last = 0; return; }
      last = now;
      const ik = keyed ? BE().ik : BE().pvIk, dk = keyed ? BE().dragKind : "turn";      // P6: the Motion Key Editor's Turn / Move / Stretch (Alt / Shift still switch for one drag)
      const def = fbDef(m.p), v0: Record<string, number> = {};
      // CTA Single Bone Control (owner 2026-12-20, the pigeon): grabbing the joint at a bending root bone's tip (where the head bone starts)
      // puts that tip exactly on the pointer - the bone turns AND gets shorter / longer, the body bends along the arc, the bones hanging from
      // it are carried (same size) and tilt with the end of the arc (freeBones onArc)
      let bone = b, reach = false;
      if (def.rb && dk === "turn" && !p.alt && !p.shift) {
        const byId = new Map(def.bones.map((q) => [q.id, q])), { w } = posedWorld(sc, m), near = (x: [number, number]) => Math.hypot(p.wx - x[0], p.wy - x[1]) < 12 / p.zoom;
        if (!b.par && tip && near(w(b).T)) reach = true;
        else if (b.par) { const P = byId.get(b.par); if (P && !P.par && connected(b, P) && near(w(P).T)) { bone = P; reach = true; selectBone(sc, target, P.id); } }
      }
      const kind = reach ? "reach" : p.alt || (dk === "move" && !p.shift) ? "move" : p.shift || dk === "stretch" ? "stretch" : tip && ik && b.par ? "ik" : "turn";
      for (const q of def.bones) for (const k of ["r_", "s_", "x_", "y_"]) v0[k + q.id] = Number(m.p[k + q.id] ?? (k === "s_" ? 1 : 0));
      drag = { base: sc, m, bone: bone.id, kind, p0: p, v0 };
      rec = !keyed && BE().rec ? { f0: S().frame, t0: performance.now(), samples: new Map() } : null;
    },
    move(p) {
      if (!drag || !p.buttons) return;
      const d = drag, sc = d.base, f = S().frame, { W, Wi, def, P } = posedWorld(sc, d.m), b = def.bones.find((q) => q.id === d.bone)!, pose = P.get(b.id)!, H = affApply(W, pose.H[0], pose.H[1]);
      let s = sc; const rf = recAt(), vals: Record<string, number> = { ...d.v0 }, by = new Map(def.bones.map((q) => [q.id, q]));
      const key = (prop: string, v: number) => { const r = Math.round(v * 1000) / 1000; vals[prop] = r; s = keyed ? keyBone(s, d.m.id, prop, f, r) : setP(s, d.m.id, { [prop]: r }); if (rec) rec.samples.set(rf + "|" + prop, r); };      // Preview: the value only, no key (● Record: sampled)
      const wrapA = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, deg = 180 / Math.PI;
      const poseNow = () => poseFb(def, { ...d.m.p, ...vals }), Q0 = poseFb(def, { ...d.m.p, ...d.v0 }), E0 = BE();
      // P6 IK Constraints (Motion Key Editor): CCD of the bones in `ids` (nearest the end first) so `endOf(pose)` reaches `goal`; Keep bend
      // direction = a joint never bends over to its other side; Stretch to reach = the chain's bones lengthen when the goal is too far
      const solve = (ids: string[], endOf: (Q: Map<string, BonePose>) => [number, number], goal: [number, number], touched: Set<string>) => {
        const keep = keyed && E0.ikKeep, sign0 = new Map<string, number>();
        if (keep) for (const id of ids) { const par = by.get(id)?.par; if (par && ids.includes(par)) { const rel = wrapA(Q0.get(id)!.a - Q0.get(par)!.a); sign0.set(id, Math.abs(rel) < 0.02 ? 0 : Math.sign(rel)); } }
        const run = (n: number) => { for (let it = 0; it < n; it++) for (const id of ids) {
          const Q = poseNow(), me = Q.get(id)!, end = endOf(Q), da = wrapA(Math.atan2(goal[1] - me.H[1], goal[0] - me.H[0]) - Math.atan2(end[1] - me.H[1], end[0] - me.H[0]));
          vals["r_" + id] += da * deg * 0.8;
          const s0 = sign0.get(id), par = by.get(id)?.par; if (s0 && par) { const Q2 = poseNow(), rel = wrapA(Q2.get(id)!.a - Q2.get(par)!.a); if (Math.sign(rel) !== s0 && Math.abs(rel) > 1e-4) vals["r_" + id] -= rel * deg; }
        } };
        run(12);
        if (keyed && E0.ikStretch && ids.length) {      // too far: every bone of the chain a little longer (back to its own length when it reaches again)
          for (const id of ids) vals["s_" + id] = d.v0["s_" + id];
          const Q = poseNow(), top = Q.get(ids[ids.length - 1])!.H, end = endOf(Q), miss = Math.hypot(goal[0] - end[0], goal[1] - end[1]), len = ids.reduce((a, id) => { const q = Q.get(id)!; return a + Math.hypot(q.T[0] - q.H[0], q.T[1] - q.H[1]); }, 0);
          if (miss > 0.5 && len > 1e-6) { const k = Math.min(4, Math.hypot(goal[0] - top[0], goal[1] - top[1]) / len); if (k > 1) { for (const id of ids) vals["s_" + id] = d.v0["s_" + id] * k; run(6); } }
          for (const id of ids) { touched.add("s_" + id); }
        }
        for (const id of ids) touched.add("r_" + id);
      };
      const touched = new Set<string>();
      if (d.kind === "turn") {      // the turn adds up the pointer's small steps round the joint (atan2 jumps by 360 past "pointing left": the key went -258 instead of +102 and the in-betweens spun the long way)
        const dd = d as typeof d & { aLast?: number; acc?: number }, a1 = Math.atan2(p.wy - H[1], p.wx - H[0]); if (dd.aLast === undefined) { dd.aLast = Math.atan2(d.p0.wy - H[1], d.p0.wx - H[0]); dd.acc = 0; }
        let st = a1 - dd.aLast; st -= Math.round(st / (2 * Math.PI)) * 2 * Math.PI; dd.acc = (dd.acc ?? 0) + st; dd.aLast = a1;
        key("r_" + b.id, d.v0["r_" + b.id] + (dd.acc * 180) / Math.PI * Math.sign(W[0] * W[3] - W[1] * W[2] || 1)); }
      else if (d.kind === "reach") {      // the tip on the pointer: turn + length of this root bone
        const g = affApply(Wi, p.wx, p.wy), H0 = Q0.get(b.id)!.H, a0 = Math.atan2(b.t[1] - b.h[1], b.t[0] - b.h[0]), L0 = Math.max(1e-6, Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]));
        const r0 = d.v0["r_" + b.id], r1 = r0 + wrapA(Math.atan2(g[1] - H0[1], g[0] - H0[0]) - Q0.get(b.id)!.a) * deg;
        vals["r_" + b.id] = r1; vals["s_" + b.id] = Math.max(0.1, Math.hypot(g[0] - H0[0], g[1] - H0[1]) / L0); touched.add("r_" + b.id); touched.add("s_" + b.id); void a0;
      }
      else if (d.kind === "move") { const a = affApply(Wi, d.p0.wx, d.p0.wy), c = affApply(Wi, p.wx, p.wy); key("x_" + b.id, d.v0["x_" + b.id] + c[0] - a[0]); key("y_" + b.id, d.v0["y_" + b.id] + c[1] - a[1]); }
      else if (d.kind === "stretch") { const L0 = Math.hypot(d.p0.wx - H[0], d.p0.wy - H[1]) || 1, L1 = Math.hypot(p.wx - H[0], p.wy - H[1]); key("s_" + b.id, Math.max(0.1, d.v0["s_" + b.id] * (L1 / L0))); }
      else {      // IK (CCD): the bone + its parents (Chain: 2 / 3 / 4 / all) turn so its tip reaches the pointer
        const eeIds = eeOf(d.m.p), chainIds: string[] = [], maxN = eeIds.includes(b.id) ? eeChain([...by.values()], b.id) : keyed ? E0.ikChain : 4; let c: FBone | undefined = b; while (c && chainIds.length < maxN) { chainIds.push(c.id); c = c.par ? by.get(c.par) : undefined; }
        solve(chainIds, (Q) => Q.get(b.id)!.T, affApply(Wi, p.wx, p.wy) as [number, number], touched);      // 3D-B: an end effector pulls its limb up to the branch
      }
      // P6 Lock Selected Bone: a locked bone stays where it was when the drag began (its joint and its direction) - the bones between it
      // and what you move follow by IK (a planted foot while the hip moves)
      if (keyed) for (const lid of E0.locks) {
        const lb = by.get(lid); if (!lb || lid === b.id || touched.has("r_" + lid)) continue;
        const goal = Q0.get(lid)!.H, nowH = poseNow().get(lid)!.H; if (Math.hypot(goal[0] - nowH[0], goal[1] - nowH[1]) < 0.01) continue;
        const free: string[] = []; let c = lb.par ? by.get(lb.par) : undefined;
        while (c && free.length < E0.ikChain && c.id !== b.id && !touched.has("r_" + c.id) && !E0.locks.includes(c.id)) { free.push(c.id); c = c.par ? by.get(c.par) : undefined; }
        if (!free.length) continue;
        solve(free, (Q) => Q.get(lid)!.H, goal, touched);
        vals["r_" + lid] += wrapA(Q0.get(lid)!.a - poseNow().get(lid)!.a) * deg; touched.add("r_" + lid);
      }
      for (const k of touched) if (Math.abs(vals[k] - d.v0[k]) > 1e-9 || k.startsWith("r_")) key(k, vals[k]);
      S().preview(s);
    },
    up() {
      if (!drag) return; const d = drag; drag = null;
      if (keyed) { S().commitFrom(d.base, "Pose bone"); return; }
      const r = rec, snap = BE().pvSnap; rec = null; if (!r || !r.samples.size || !snap) return;
      // ● Record: the samples become keys (linear, one per frame the pointer moved in + where it was let go); the rig shows the keyed pose
      let sc = S().doc.scene; const m = (sc.mods ?? []).find((q) => q.id === d.m.id); if (!m) return;
      const end = recAt(), first = new Map<string, number>(), lastV = new Map<string, number>(); let lastF = r.f0;
      const list = [...r.samples.entries()].map(([k, v]) => { const i = k.indexOf("|"); return [+k.slice(0, i), k.slice(i + 1), v] as [number, string, number]; }).sort((a, b) => a[0] - b[0]);
      for (const [f, prop, v] of list) { sc = setKey(sc, MODK + m.id, "p." + prop, f, v); if (!first.has(prop)) first.set(prop, v); lastV.set(prop, v); lastF = Math.max(lastF, f); }
      if (end > lastF) { for (const [prop, v] of lastV) sc = setKey(sc, MODK + m.id, "p." + prop, end, v); lastF = end; }
      if (sc.anim && lastF > sc.anim.frames) sc = { ...sc, anim: { ...sc.anim, frames: lastF } };
      sc = setP(sc, m.id, Object.fromEntries(first));
      BE().set({ rec: false, pvSnap: { ...snap, vals: { ...snap.vals, ...Object.fromEntries(first) } } });
      S().preview(sc); S().commitFrom(d.base, "Record bone drag"); S().say(`Recorded frames ${r.f0}-${lastF} (${[...first.keys()].length} bone setting${first.size > 1 ? "s" : ""}): play the timeline to see it`);
    },
    key(e) { if (e.key === "Escape" && drag) { S().preview(drag.base); drag = null; rec = null; return true; } return false; },
    overlay(x, px) {
      const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; const e = BE(), locks = keyed ? e.locks : [];
      drawBones(x, px, sc, m, e.sel, false, locks.length ? (id) => (locks.includes(id) ? "#ff5a4f" : undefined) : undefined);
      const c = posedWorld(sc, m), first = c.def.bones[0]; if (!first) return; const q = c.w(first).H, by = new Map(c.def.bones.map((b) => [b.id, b]));
      x.save(); x.lineWidth = 2.2 * px; x.strokeStyle = "#ff5a4f";
      for (const id of locks) { const b = by.get(id); if (b) { const h = c.w(b).H; x.beginPath(); x.arc(h[0], h[1], 9 * px, 0, Math.PI * 2); x.stroke(); } }      // P6: a locked bone = red, a ring on its joint
      if (keyed && e.ik && e.dragKind === "turn" && e.sel && by.get(e.sel)?.par) {      // CTA: the IK chain's start bone is shown hollow and red
        let top = by.get(e.sel)!, n = 1; while (top.par && by.get(top.par) && n < e.ikChain) { top = by.get(top.par)!; n++; }
        const h = c.w(top).H; x.setLineDash([3 * px, 3 * px]); x.beginPath(); x.arc(h[0], h[1], 6.5 * px, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(keyed ? `Motion Key Editor · frame ${S().frame} · drag = ${e.dragKind === "turn" ? "turn" + (e.ik ? " (tip = IK)" : "") : e.dragKind}${locks.length ? " · 🔒 " + locks.length + " locked" : ""} · Alt = move · Shift = stretch · double-click = rest` : `Pose · frame ${S().frame} · drag = turn${e.ik ? " (tip = IK)" : ""} · Alt = move · Shift = stretch · double-click = rest`, q[0], q[1] - 16 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag) S().preview(drag.base); drag = null; },
  };
}

// ---------------- the bone operations (panel) ----------------
function opBones(label: string, f: (bones: FBone[], sel: FBone | null, m: Modifier, sc: Scene) => FBone[] | null) {
  const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) { S().say("No bones on this object yet"); return; }
  const def = fbDef(m.p), sel = def.bones.find((b) => b.id === BE().sel) ?? null, out = f(def.bones.map((b) => ({ ...b })), sel, m, sc); if (!out) return;
  S().setScene(writeBones(sc, m.id, out), label);
}
export const descendants = (bones: FBone[], id: string): string[] => { const out: string[] = []; const walk = (p: string) => { for (const b of bones) if (b.par === p) { out.push(b.id); walk(b.id); } }; walk(id); return out; };
export const boneOps = {
  remove() { opBones("Delete bone", (bones, sel) => { if (!sel) return null; BE().set({ sel: null }); const gone = new Set([sel.id, ...descendants(bones, sel.id)]); return bones.filter((b) => !gone.has(b.id)); }); },      // CTA Delete: the bone and all its children
  clear() { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; BE().set({ sel: null }); S().setScene(writePins(writeBones(sc, m.id, []), m.id, []), "Reset bones"); },      // CTA Reset: every bone and pin (the modifier stays: its spring groups / density)
  // Mirror: a mirrored copy of the selected bone and everything below it (about the object's middle, left <-> right)
  mirror(dir: "h" | "v" = "h") { opBones("Mirror bones", (bones, sel, m, sc) => { if (!sel) return null; const B = targetBox(sc, m.targets[0]), cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, ids = [sel.id, ...descendants(bones, sel.id)], map = new Map(ids.map((id) => [id, uid()]));
    return [...bones, ...bones.filter((b) => map.has(b.id)).map((b, k) => ({ ...b, id: map.get(b.id)!, n: nextBoneName(bones, k), par: b.par && map.has(b.par) ? map.get(b.par)! : b.id === sel.id ? b.par : b.par, h: (dir === "v" ? [b.h[0], 2 * cy - b.h[1]] : [2 * cx - b.h[0], b.h[1]]) as [number, number], t: (dir === "v" ? [b.t[0], 2 * cy - b.t[1]] : [2 * cx - b.t[0], b.t[1]]) as [number, number] }))]; }); },
  duplicate() { opBones("Duplicate bones", (bones, sel, m, sc) => { if (!sel) return null; const B = targetBox(sc, m.targets[0]), off = (B.x1 - B.x0) * 0.08, ids = [sel.id, ...descendants(bones, sel.id)], map = new Map(ids.map((id) => [id, uid()]));
    return [...bones, ...bones.filter((b) => map.has(b.id)).map((b, k) => ({ ...b, id: map.get(b.id)!, n: nextBoneName(bones, k), par: b.par && map.has(b.par) ? map.get(b.par)! : b.id === sel.id ? b.par : b.par, h: [b.h[0] + off, b.h[1] + off] as [number, number], t: [b.t[0] + off, b.t[1] + off] as [number, number] }))]; }); },
  // Break: the bone leaves its parent (it moves on its own)
  break() { opBones("Break bone", (bones, sel) => (sel ? bones.map((b) => (b.id === sel.id ? { ...b, par: null } : b)) : null)); },
  // Connect (P2): Connect button = the canvas waits for a click on the bone the selected chain should hang from (mode "connect")
  // Insert: the selected bone cut in two (the second half its child)
  insert(n = 1) { opBones("Insert bones", (bones, sel) => { if (!sel) return null; n = Math.max(1, Math.min(8, Math.round(n)));      // CTA Insert…: the selected bone cut into n + 1 (the new ones its chain)
    const P = (k: number): [number, number] => [sel.h[0] + ((sel.t[0] - sel.h[0]) * k) / (n + 1), sel.h[1] + ((sel.t[1] - sel.h[1]) * k) / (n + 1)], add: FBone[] = []; let par = sel.id;
    for (let k = 1; k <= n; k++) { const nb: FBone = { ...(sel.l ? { l: sel.l } : {}), id: uid(), n: nextBoneName([...bones, ...add]), par, h: P(k), t: k === n ? [...sel.t] as [number, number] : P(k + 1) }; add.push(nb); par = nb.id; }
    return [...bones.map((b) => (b.id === sel.id ? { ...b, t: P(1) } : b.par === sel.id ? { ...b, par } : b)), ...add]; }); },
  // Reduce: the selected bone and its only child become one
  reduce() { opBones("Reduce bones", (bones, sel) => { if (!sel) return null; const kids = bones.filter((b) => b.par === sel.id); if (kids.length !== 1) { S().say("Reduce: the bone needs exactly one child"); return null; } const k = kids[0];
    return bones.filter((b) => b.id !== k.id).map((b) => (b.id === sel.id ? { ...b, t: [...k.t] as [number, number] } : b.par === k.id ? { ...b, par: sel.id } : b)); }); },
  // Align: the selected bone and its chain below put on one straight line (lengths kept)
  align() { opBones("Align bones", (bones, sel) => { if (!sel) return null; const chain: FBone[] = [sel]; let c = sel; for (;;) { const k = bones.filter((b) => b.par === c.id && connected(b, c)); if (k.length !== 1) break; chain.push(k[0]); c = k[0]; }
    const end = chain[chain.length - 1].t, a = Math.atan2(end[1] - sel.h[1], end[0] - sel.h[0]), out = new Map<string, FBone>(); let at: [number, number] = [...sel.h] as [number, number];
    for (const b of chain) { const L = Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]), t: [number, number] = [at[0] + Math.cos(a) * L, at[1] + Math.sin(a) * L]; out.set(b.id, { ...b, h: at, t }); at = t; }
    return bones.map((b) => out.get(b.id) ?? b); }); },
  rename(id: string, n: string) { opBones("Rename bone", (bones) => bones.map((b) => (b.id === id ? { ...b, n } : b))); },
  // P3 ◉ (Layer Manager): bones turned on / off by hand - this turns Auto Active Bone off first (CTA: toggling by hand needs it off; one click here)
  active(ids: string[], on: boolean) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m || !ids.length) return; const was = autoActOn(m.p);
    const bones = fbDef(m.p).bones.map((b) => { if (!ids.includes(b.id)) return b; const n = { ...b }; if (on) delete n.ia; else n.ia = true; return n; });
    S().setScene(writeBones(setP(sc, m.id, { autoAct: false }), m.id, bones), on ? "Activate bone" : "Deactivate bone");
    if (was) S().say("Auto Active Bone is off now: bones turn on / off by hand (▾ menu › Auto Active Bone turns it back on)"); },
  // P3 Auto Active Bone (Layer Manager ▾ menu): on = every bone off its layer's art is made inactive now and as bones are drawn / moved
  autoAct(on: boolean) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; const sc2 = setP(sc, m.id, { autoAct: on });
    S().setScene(on ? writeBones(sc2, m.id, fbDef(m.p).bones) : sc2, on ? "Auto Active Bone on" : "Auto Active Bone off"); },
  // P3 ◇ Stretch Bind (Layer Manager): the layer also holds on to the bone above it - moved away, its picture stretches back to that bone
  stretch(layer: string, on: boolean) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; const sb = sbOf(m.p).filter((v) => v !== layer && sc.nodes[v]);
    S().setScene(setP(sc, m.id, { sb: JSON.stringify(on ? [...sb, layer] : sb) }), on ? "Stretch Bind on" : "Stretch Bind off"); },
  lock(id: string, k: boolean) { opBones(k ? "Lock bone" : "Unlock bone", (bones) => bones.map((b) => (b.id === id ? { ...b, k: k || undefined } : b))); },      // Layer Manager 🔒
  // the pose at the playhead back to rest (keys of every bone)
  // ---- P6 Motion Key Editor ----
  // a bone's value typed in the editor = a key at the playhead
  setVal(id: string, k: "r_" | "s_" | "x_" | "y_", v: number) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m || !Number.isFinite(v)) return; S().setScene(keyBone(sc, m.id, k + id, S().frame, Math.round(v * 1000) / 1000), "Bone value", "mk:" + id + k); },
  // Reset (the selected bone) / Reset All: back to the rest pose as keys at the playhead (only the settings that are off rest or have keys)
  resetBones(ids: string[] | null) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; const tr = sc.anim?.tracks[MODK + m.id] ?? {}; let s = sc, n = 0;
    for (const b of fbDef(m.p).bones) { if (ids && !ids.includes(b.id)) continue; for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) if (Number(m.p[k + b.id] ?? v) !== v || tr["p." + k + b.id]?.length) { s = keyBone(s, m.id, k + b.id, S().frame, v); n++; } }
    if (n) S().setScene(s, ids ? "Reset bone" : "Reset all bones"); else S().say(ids ? "This bone is at rest already" : "Every bone is at rest already"); },
  // ◆ Key bone / Key all: the pose as it is now, keyed at the playhead (turn always; length / move when they are off rest or keyed)
  keyNow(ids: string[] | null) { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; const tr = sc.anim?.tracks[MODK + m.id] ?? {}; let s = sc;
    for (const b of fbDef(m.p).bones) { if (ids && !ids.includes(b.id)) continue; for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) { const cur = Number(m.p[k + b.id] ?? v); if (k === "r_" || cur !== v || tr["p." + k + b.id]?.length) s = keyBone(s, m.id, k + b.id, S().frame, cur); } }
    S().setScene(s, ids ? "Key bone" : "Key all bones"); S().say(`${ids ? "Bone" : "Every bone"} keyed at frame ${S().frame}`); },
  // 🔒 Lock Selected Bone: it stays where it is while other bones are moved (the bones between follow by IK)
  toggleLock(id: string) { const l = BE().locks; BE().set({ locks: l.includes(id) ? l.filter((q) => q !== id) : [...l, id] }); },
  restPose() { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; let s = sc; for (const b of fbDef(m.p).bones) for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) s = keyBone(s, m.id, k + b.id, S().frame, v); S().setScene(s, "Rest pose (bones)"); },
};

// ---------------- Preview (owner 2026-12-09: it got stuck after deleting the object, and turning it off put back the WHOLE scene) ----------------
// Preview remembers only this rig's pose values (r_ / s_ / x_ / y_ of its bones) and puts only those back; nothing else in the scene is touched
const POSE_KEY = /^(r|s|x|y)_/;
// P5 live drag: while Preview is on, the rig's springs are stepped live (as in the Spring Editor) - drag a bone and the spring bones
// below it swing; the canvas is redrawn only while something still moves
let pvLoop = 0, pvStep: ReturnType<typeof springStepper> | null = null, pvStepKey = "", pvLast = "";
function pvTick() {
  pvLoop = requestAnimationFrame(pvTick);
  const snap = BE().pvSnap, sc = S().doc.scene, m = snap ? (sc.mods ?? []).find((q) => q.id === snap.modId) : undefined; if (!m || !sc.nodes[m.targets[0]]) return;
  const groups = springGroups(m.p).filter((g) => g.bones.length); if (!groups.length || !sprOnV(m.p.sprOn)) { LIVE_SPRING.delete(m.id); return; }
  const key = m.id + m.p.bones + m.p.spr, W = worldAff(sc, sc.nodes[m.targets[0]], false);
  if (!pvStep || key !== pvStepKey) { pvStep = springStepper(fbDef(m.p), groups); pvStepKey = key; for (let i = 0; i < 60; i++) pvStep(W, m.p, true, 60); }
  const off = pvStep(W, m.p, false, 60); LIVE_SPRING.set(m.id, off);
  const sig = [...off.values()].map((v) => v.map((q) => q.toFixed(3)).join(",")).join(";"); if (sig === pvLast) return; pvLast = sig;
  S().preview({ ...sc });      // a new scene object: the canvas draws the springs again
}
export function enterBonePreview(m: Modifier) {
  const vals: Record<string, unknown> = {}; for (const k in m.p) if (POSE_KEY.test(k)) vals[k] = m.p[k];
  BE().set({ preview: true, rec: false, pvSnap: { modId: m.id, vals }, mode: "edit" });
  cancelAnimationFrame(pvLoop); pvStep = null; pvLast = ""; pvLoop = requestAnimationFrame(pvTick);
}
export function exitBonePreview() {
  const snap = BE().pvSnap; if (!BE().preview && !snap) return;
  cancelAnimationFrame(pvLoop); pvLoop = 0; pvStep = null; if (snap) LIVE_SPRING.delete(snap.modId);
  const sc = S().doc.scene, m = snap ? (sc.mods ?? []).find((q) => q.id === snap.modId) : undefined;
  if (m && snap) { const p: Record<string, unknown> = {}; for (const k in m.p) if (!POSE_KEY.test(k)) p[k] = m.p[k]; Object.assign(p, snap.vals);
    S().preview({ ...sc, mods: (sc.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: p as Modifier["p"] } : q)) }); }
  BE().set({ preview: false, rec: false, pvSnap: null });
}

// P1: an editor window can stay open while another tool is used - Preview ends when the Bone Editor tool is left
useApp.subscribe((s, p) => { if (s.tool !== p.tool && p.tool === "fbones" && BE().preview) exitBonePreview(); });

// ---------------- P3: the tools where you are looking ----------------
// a small toolbar over the selected bone + the same (and more) on right-click; other steps add theirs (Duplicate Layer + Mask, Add Image,
// Spring) with registerBoneAction
export interface BoneAction { id: string; icon: string; label: string; key?: string; bar?: boolean; ok?: () => boolean; run: () => void }
const BONE_ACTIONS: BoneAction[] = [
  { id: "connect", icon: "🔗", label: "Connect: click the bone that hangs from this one", key: "C", bar: true, run: () => BE().set({ mode: "connect" }) },
  { id: "xform", icon: "✥", label: "Transform Bone (3)", key: "3", run: () => BE().set({ mode: "xform" }) },
  { id: "insert", icon: "＋", label: "Insert a bone (cut it in two)", key: "I", bar: true, run: () => boneOps.insert(1) },
  { id: "reduce", icon: "－", label: "Reduce (merge with its only child)", run: () => boneOps.reduce() },
  { id: "mirror", icon: "⇋", label: "Mirror (with its children)", key: "M", bar: true, run: () => boneOps.mirror("h") },
  { id: "duplicate", icon: "❐", label: "Duplicate bones (with its children)", run: () => boneOps.duplicate() },
];
const BONE_TAIL: BoneAction[] = [
  { id: "lock", icon: "🔒", label: "Lock / unlock this bone", run: () => { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)), b = m ? fbDef(m.p).bones.find((q) => q.id === BE().sel) : null; if (b) boneOps.lock(b.id, !b.k); } },
  { id: "remove", icon: "✕", label: "Remove (with its children)", key: "Del", bar: true, run: () => boneOps.remove() },
];
export function registerBoneAction(a: BoneAction) { if (!BONE_ACTIONS.some((q) => q.id === a.id)) BONE_ACTIONS.push(a); }
const allActions = () => [...BONE_ACTIONS, ...BONE_TAIL];
const toClient = (wx: number, wy: number): [number, number] | null => { const r = document.querySelector(".t2-viewport")?.getBoundingClientRect(), v = S().view; return r ? [r.left + r.width / 2 + (wx - v.cx) * v.zoom, r.top + r.height / 2 + (wy - v.cy) * v.zoom] : null; };
export function BoneCanvasUI() {
  const tool = useApp((s) => s.tool), sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection); useApp((s) => s.view); const be = useBoneEd(), menu = useBoneMenu((s) => s.at);
  useEffect(() => { if (!menu) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".bone-menu")) useBoneMenu.setState({ at: null }); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") useBoneMenu.setState({ at: null }); };
    window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k, true); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k, true); }; }, [menu]);
  if (tool !== "fbones" || be.preview) return null;
  const target = targetOf(sc, sel[0]), m = fbMod(sc, target), b = m ? fbDef(m.p).bones.find((q) => q.id === be.sel) : undefined; if (!m || !b || !target) return null;
  const W = worldAff(sc, sc.nodes[target]), a = affApply(W, (b.h[0] + b.t[0]) / 2, (b.h[1] + b.t[1]) / 2), c = toClient(a[0], a[1]);
  const run = (q: BoneAction) => { useBoneMenu.setState({ at: null }); q.run(); };
  const acts = allActions().filter((q) => !q.ok || q.ok());
  return <>
    {c && (be.mode === "edit" || be.mode === "xform") && !menu ? <div className="bone-bar" data-bonebar style={{ left: c[0], top: c[1] - 44 }} onPointerDown={(e) => e.stopPropagation()}>{acts.filter((q) => q.bar).map((q) => <button key={q.id} data-ba={q.id} title={q.label + (q.key ? ` (${q.key})` : "")} onClick={() => run(q)}>{q.icon}</button>)}</div> : null}
    {menu ? <div className="bone-menu" data-bonemenu style={{ left: menu[0], top: menu[1] }}><div className="bm-head">{b.n}{b.l && sc.nodes[b.l] ? <span className="dim"> · {sc.nodes[b.l].name}</span> : null}</div>
      {acts.map((q) => <button key={q.id} data-bm={q.id} onClick={() => run(q)}><span className="bm-ic">{q.icon}</span>{q.label}{q.key ? <span className="bm-k">{q.key}</span> : null}</button>)}</div> : null}
  </>;
}

// ---------------- the panels ----------------
const Num = ({ label, v, set, min, max, step = 1, cls }: { label: string; v: number; set: (v: number) => void; min: number; max: number; step?: number; cls?: string }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v * 100) / 100}</code></label>;
export function BonePanel({ pose = false }: { pose?: boolean }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), be = useBoneEd(), target = targetOf(sc, sel[0]), m = fbMod(sc, target), def = m ? fbDef(m.p) : null;
  const edit = (patch: Partial<Modifier["p"]>, label: string, key?: string) => { if (m) S().setScene(setP(S().doc.scene, m.id, patch), label, key); };
  const has = !!be.sel && !!def?.bones.some((b) => b.id === be.sel), [open, setOpen] = useState({ tools: true, sub: true });
  const preview = (on: boolean) => { if (on && m) enterBonePreview(m); else exitBonePreview(); };
  useEffect(() => { if (BE().preview && BE().pvSnap?.modId !== m?.id) exitBonePreview(); }, [m?.id]);      // another object / the object deleted: Preview ends
  useEffect(() => () => exitBonePreview(), [pose]);
  useEffect(() => { if (!pose && target && !def?.bones.length && BE().mode !== "add") BE().set({ mode: "add", sel: null }); }, [target, pose]);      // an object without bones: Add Bone is on (as Cartoon Animator)      // leaving the tool (or Bone Editor <-> Pose bones): Preview ends, the pose put back
  if (!target) return <div className="bone-panel"><h4><GuideButton id={pose ? "fb-pose" : "fb-tools"} />{pose ? "🤸 Pose bones" : "🦴 Bone Editor"}</h4><p className="dim">Click an object on the canvas (Ctrl+click = one part: a tail, the hair...). {pose ? "" : "Then Add Bone: click, click, click on it."}</p></div>;
  const tn = sc.nodes[target], isChar = isBoneChar(tn), L = curLayer(sc, target), nLayers = layersOf(sc, target).length, selB = has ? def!.bones.find((b) => b.id === be.sel)! : null;
  const ex = tn.extra as { springTemplate?: unknown; cmask?: unknown; null?: unknown } | undefined, needMake = tn.kind === "group" && !isChar && !ex?.springTemplate && !ex?.cmask && !ex?.null;      // a plain group: not a bone character yet (a picture needs nothing: Add Bone is on, CTA)
  const make = () => { S().setScene(makeBoneChar(S().doc.scene, target), "Make Bone Character"); BE().set({ mode: "edit", sel: null }); wm.open("lmgr", false); };
  const mode = (md: BMode) => BE().set({ mode: be.mode === md ? "edit" : md });
  return <div className="bone-panel">
    <h4><GuideButton id={pose ? "fb-pose" : "fb-tools"} />{pose ? "🤸 Pose bones" : "🦴 Bone Editor"} <span className="dim">· {tn.name}</span></h4>
    {!pose ? <div className="be-info" data-be-info>{isChar ? "Character" : "Object"} <b>{tn.name}</b> · {nLayers} layer{nLayers === 1 ? "" : "s"} · {def?.bones.length ?? 0} bones
      {isChar || selB ? <div className="dim">{isChar ? <>Layer: <b className="be-cur">{L ? sc.nodes[L]?.name : "none (click a part)"}</b></> : null}{selB ? <>{isChar ? " · " : ""}bone: <b className="be-cur">{selB.n}</b></> : null}</div> : null}</div> : null}
    {!pose ? <div className="cta-be">
      <button className="cta-bar" onClick={() => setOpen({ ...open, tools: !open.tools })}><span>{open.tools ? "−" : "+"}</span>Bone Tools</button>
      {open.tools ? <div className="cta-grid">
        <button className={"cta-wide be-add" + (be.mode === "add" && !be.preview ? " on" : "")} data-bmode="add" disabled={be.preview} title="Click on the art = a bone point; click again = a child bone. A selected bone + Add Bone = a new branch from its tip. Esc stops" onClick={() => BE().set({ mode: be.mode === "add" ? "edit" : "add" })}>Add Bone</button>
        <button className={be.mode === "pin" && !be.preview ? "on" : ""} data-bmode="pin" disabled={be.preview} title="Click on the art = a pin that holds that area still. (To make pins that move with a bone, pick the bone in the Layer Manager while Add Pin is on.) A pin again = remove" onClick={() => BE().set(be.mode === "pin" ? { mode: "edit" } : { mode: "pin", sel: null })}>Add Pin</button>
        <button className={be.mode === "xform" && !be.preview ? "on" : ""} data-bmode="xform" disabled={!def?.bones.length || be.preview} title="Transform Bone: drag a bone = move it (with the bones below it in its layer), drag its tip = turn / size it - the art does not move (put a pivot where the joint is: the head's bone at the neck)" onClick={() => mode("xform")}>Transform Bone (3)</button>
        <button className={be.mode === "connect" && !be.preview ? "on" : ""} data-bmode="connect" disabled={!has || be.preview} title="Connect (CTA): with a bone selected (the chest), click another layer's bone (the arm's first bone) - it hangs from the selected one; keep clicking to add bones down that limb; right-click = done" onClick={() => mode("connect")}>Connect</button>
        <button disabled={!has || be.preview} title="Cut the selected bone into more bones (smoother bending)" onClick={() => BE().set({ showInsert: !be.showInsert, showMirror: false })}>Insert…</button>
        <button disabled={!has || be.preview} title="The selected bone and its only child become one" onClick={boneOps.reduce}>Reduce</button>
        <button disabled={!has || be.preview} title="A mirrored copy of the selected bone and everything below it" onClick={() => BE().set({ showMirror: !be.showMirror, showInsert: false })}>Mirror…</button>
        <button disabled={!has || be.preview} title="A copy of the selected bone and its children (more chains with the same structure)" onClick={boneOps.duplicate}>Duplicate</button>
        <button disabled={!has || be.preview} data-be="remove" title="Removes the selected bone and all its children (Delete key)" onClick={boneOps.remove}>Remove</button>
        <button disabled={!def?.bones.length && !def?.pins.length || be.preview} title="Removes every bone and pin" onClick={boneOps.clear}>Reset</button>
        {be.mode === "pin" && !be.preview ? <div className="cta-wide cta-opt be-pinstate">{has ? <><span>New pins follow <b>{def!.bones.find((b) => b.id === be.sel)!.n}</b></span><button className="be-pinfix" onClick={() => BE().set({ sel: null })}>Hold still</button></> : <span>New pins hold still</span>}</div> : null}
        {be.showMirror && has ? <div className="cta-wide cta-opt"><span className="dim">Mirror option</span><div className="seg"><button className={be.mirrorDir === "h" ? "on" : ""} onClick={() => BE().set({ mirrorDir: "h" })}>Horizontal</button><button className={be.mirrorDir === "v" ? "on" : ""} onClick={() => BE().set({ mirrorDir: "v" })}>Vertical</button></div><button className="be-ok" onClick={() => { boneOps.mirror(be.mirrorDir); BE().set({ showMirror: false }); }}>OK</button></div> : null}
        {be.showInsert && has ? <div className="cta-wide cta-opt"><span className="dim">Insert bones</span><input type="number" min={1} max={8} value={be.insertN} onChange={(e) => BE().set({ insertN: +e.target.value || 1 })} /><button className="be-ok" onClick={() => { boneOps.insert(be.insertN); BE().set({ showInsert: false }); }}>OK</button></div> : null}
        <button className="cta-wide be-mask" disabled={be.preview || !layerPicture(sc, isChar ? L : target)} title="Mask Editor on the selected picture layer: Brush hides, Eraser brings back; with a bone selected, ⧉ Duplicate Layer (L) first makes its own layer" onClick={() => S().setTool("cmask")}>Mask Editor…</button>
        <button className={"cta-wide be-preview" + (be.preview ? " on" : "")} disabled={!def?.bones.length && !be.preview} title="Try the rig: drag the bones (FK turns a bone, IK pulls the chain by its tip) - the spring bones swing live. Nothing is keyed unless ● Record is on; turning Preview off puts it back. Quicker: hold Space and drag a bone - let go = back as it was" onClick={() => preview(!be.preview)}>Preview</button>
        <label className="cta-wide prop chk be-rootbend" title="On (Cartoon Animator's Single Bone Control): the first bone of a chain BENDS the art along its length - its base stays where it is (feet on the ground), the turn grows toward its tip. Off: the first bone turns the whole picture as one piece"><input type="checkbox" disabled={!m} checked={m?.p.rb !== false} onChange={(e) => edit({ rb: e.target.checked }, "Root bone bends")} /><span>Root bone bends (base stays)</span></label>
        {be.preview ? <div className="cta-wide seg be-pvmode"><button className={!be.pvIk ? "on" : ""} onClick={() => BE().set({ pvIk: false })}>FK</button><button className={be.pvIk ? "on" : ""} onClick={() => BE().set({ pvIk: true })}>IK</button></div> : null}
        {be.preview ? <label className="cta-wide prop chk be-recwrap" title="While on, your next drag of a bone is keyed from the playhead, frame by frame as you move (turn, IK reach, Alt = move, Shift = stretch) - play the timeline to see it. One drag = one take (Ctrl+Z undoes it)"><input className="be-rec" type="checkbox" checked={be.rec} onChange={(e) => BE().set({ rec: e.target.checked })} /><span>● Record my drag</span></label> : null}
      </div> : null}
      {isChar ? <HumanBody target={target} /> : null}
      <div className="cta-barwrap"><button className="cta-bar" onClick={() => setOpen({ ...open, sub: !open.sub })}><span>{open.sub ? "−" : "+"}</span>Subdivision</button><GuideButton id="fb-subdiv" /></div>
      {open.sub ? <div className="cta-sub">
        <label className="prop chk"><input className="be-wire" type="checkbox" checked={be.wire} onChange={(e) => BE().set({ wire: e.target.checked })} /><span>Show Wireframe</span></label>
        {(() => { const L = isChar ? curLayer(sc, target) : null, own = isChar && !be.wfAll && !!L, ws = wfOf(m?.p ?? {}, own ? L : null), dis = !m;
          // CTA: these need Show Wireframe on - touching one turns it on (no hunting for the checkbox)
          const wf = (patch: Partial<WfSet>, key: string) => { if (!m) return; if (!BE().wire) BE().set({ wire: true }); edit(wfPatch(m.p, own ? L : null, patch, !own), "Subdivision", key); };
          return <>
            <label className="prop" title="Mask: the mesh covers only the picture / drawing (its edge follows the outline). Full Image: the whole box of the layer (parts that went missing after masking show again)"><span>Area</span><select className="be-area" disabled={dis} value={ws.a} onChange={(e) => wf({ a: e.target.value as WfSet["a"] }, "fbarea")}><option value="mask">Mask</option><option value="full">Full Image</option></select></label>
            <label className="prop slider" title="How finely the art is cut up to bend: more = smoother bends (no cracks), slower"><span>Density</span><input className="be-density" type="range" min={1} max={10} step={1} disabled={dis} value={ws.d} onChange={(e) => wf({ d: +e.target.value }, "fbdens")} /><code>{ws.d}{ws.d <= 3 ? " Low" : ws.d >= 8 ? " High" : ""}</code></label>
            <label className="prop slider" title="Pushes the mesh's edge out past the picture's edge: raise it when an edge looks cut off or jagged"><span>Expand</span><input className="be-expand" type="range" min={0} max={10} step={1} disabled={dis || ws.a === "full"} value={ws.e} onChange={(e) => wf({ e: +e.target.value }, "fbexp")} /><code>{ws.e}</code></label>
            <label className="prop slider" title="How closely the mesh's edge follows the outline (more points on the edge): higher = the outline keeps its shape when it bends"><span>Alignment</span><input className="be-align" type="range" min={0} max={10} step={1} disabled={dis || ws.a === "full"} value={ws.g} onChange={(e) => wf({ g: +e.target.value }, "fbalign")} /><code>{ws.g}</code></label>
            {isChar ? <label className="prop chk" title="On: these settings change every layer. Off: only the selected layer (its own mesh)"><input className="be-wfall" type="checkbox" checked={be.wfAll} onChange={(e) => BE().set({ wfAll: e.target.checked })} /><span>Affect All Layers{!be.wfAll ? (L ? ` (off: ${sc.nodes[L]?.name})` : " (off: pick a layer)") : ""}</span></label> : null}
          </>; })()}
      </div> : null}
      <p className="dim be-lmnote">{def ? `${def.bones.length} bones · ${def.pins.length} pins. ` : ""}The bones list is in the <button className="linkish be-lm" onClick={() => wm.open("lmgr", false)}>🗂 Layer Manager</button> (each layer with its bones).</p>
      {needMake ? <div className="be-make" data-be-make>
        <b>Not a bone character yet</b>
        <button className="be-makebtn" onClick={make} title={tn.kind === "group" ? "Each part of this group becomes a layer with one bone in its middle (Bone_1, Bone_2...); each layer bends only by its own bones" : "One bone in the middle of this picture / shape"}>Make Bone Character</button>
        <p className="dim">{tn.kind === "group" ? `This group's ${(tn as { children: string[] }).children.length} parts become layers, each with one bone in its middle. Then Connect the bones across layers (an arm to the chest).` : "A picture or one shape = one layer with one bone in its middle (or just Add Bone)."}</p>
      </div> : null}
    </div> : <Section id="fb-pose" title="Pose" defaultOpen>
      <label className="prop chk" title="Dragging the tip of a bone that has parents turns the whole chain to reach (IK)"><input type="checkbox" checked={be.ik} onChange={(e) => BE().set({ ik: e.target.checked })} /><span>IK: drag a tip = the chain reaches</span></label>
      <div className="row"><button onClick={boneOps.restPose} disabled={!m}>Rest pose (key)</button></div>
      <p className="dim">Each change is a key at the playhead (the bone's rows are under the modifier in the timeline). Drag = turn · Alt = move · Shift = stretch / squash · double-click = rest. Springs: the 🌀 Spring Editor.</p>
    </Section>}
    {pose && def?.bones.length ? <Section id="fb-list" title="Bones" defaultOpen={!pose}>
      {boneOrder(def.bones).map((b) => { let d = 0, q: FBone | undefined = b; while (q?.par && d < 20) { d++; q = def.bones.find((x) => x.id === q!.par); }
        return <div key={b.id} className={"row fb-bone" + (be.sel === b.id ? " on" : "")} style={{ paddingLeft: d * 10 }} onClick={() => selectBone(S().doc.scene, target, b.id)}><span>🦴</span><input value={b.n} onChange={(e) => boneOps.rename(b.id, e.target.value)} /></div>; })}
    </Section> : null}
    <Section id="fb-display" title="Bone display">
      <label className="prop"><span>Colour</span><input type="color" value={be.color} onChange={(e) => BE().set({ color: e.target.value })} /></label>
      <Num label="Size" v={be.size} min={0.4} max={3} step={0.1} set={(v) => BE().set({ size: v })} />
      <Num label="Opacity" v={be.opacity} min={0.1} max={1} step={0.05} set={(v) => BE().set({ opacity: v })} />
    </Section>
  </div>;
}
