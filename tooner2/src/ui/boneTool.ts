// Bones tools (phase C1, reworked after the owner's videos 2026-12-02).
// POSE (B): drag a bone's end = turn it (FK); drag a hand / foot's round handle = the whole arm / leg reaches for it (IK; Alt = only that
// bone); drag the square HIPS handle = move the whole body (pinned hands / feet stay where they are and the limbs bend); double-click a
// hand / foot = pin / unpin it. Locked bones do not turn. Playback pauses when a drag starts (keys never fight the drag); with Auto-key
// the changed bones get keys at the playhead when you let go.
// FIT JOINTS (J): fit the skeleton to the art - drag a joint and only that joint moves (the bones on both sides stretch to it); the art
// stays exactly where it is (its parts are re-bound to the moved bones).
// Bones are drawn see-through (the art stays visible), coloured by side (right orange, left blue, middle yellow).
import { clipBase, FIX } from "../core/motionClips";
import { keyLocks, toggleLock } from "../core/rigKeys";
import { mke } from "./mkeState";
import { create } from "zustand";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import type { Id, Scene } from "../core/types";
import { drawnRig, ikOn, isIkEnd, boneTip, toeSeen, charOf, clampRig, getRigProp, rigKeyProps, moveRoot, pinFrom, counterparts, ikChain, pinPoint, poseBones, restAt, rigOf, setRig, solveIK2, turnBone, twinRig, viewRig, viewSide, withPins, twoAngles, SLOTS, BH_LAST, type Bone, type Rig, type Slot } from "../core/rig";
import { curlsNow, keyFingers, keyJoint } from "../core/spriteEls";
import { FINGER_LEN, SEG_LEN, type Curls, type Finger } from "../core/boneHand";
import { rigAuto, setKey } from "../core/anim";
import { useApp } from "./store";
import { workChar } from "./charMode";
import type { Ptr, ToolHandler } from "./tools";

type Sel = { char: Id; bone: string } | null;
// sel = the bone the panel shows; multi = every selected bone of that character (drag a box over bones, Shift+click adds): I keys them
// autoKey = "Edits go to: Animate (keys)". Nothing picked there: a character that moves (a 3D motion or keys of its own) gets keys at the
// playhead, one that does not is built as it is (soft = switched on that way, not by hand)
type BState = { sel: Sel; multi: string[]; restEdit: boolean; autoKey: boolean; soft: boolean };
let picked: boolean | null = null;
export const useBones = create<BState & { set: (p: Partial<BState>) => void }>((set) => ({ sel: null, multi: [], restEdit: false, autoKey: false, soft: false, set: (p) => { if (p.autoKey !== undefined) { if (p.soft === undefined) { p = { ...p, soft: false }; if (S().mode !== "animate") picked = p.autoKey!; } rigAuto.on = p.autoKey!; rigAuto.soft = !!p.soft; } set(p); } }));      // Auto-key on = every character value that changes gets a key (core/anim rigAuto)
import { recState } from "./motionRec";
const S = () => useApp.getState();
// Animate mode: every change of a character is a key at the playhead (Cartoon Animator's stage). Before, the switch of Character mode ruled
// here too, unseen: a part moved in Animate changed on every frame. Leaving Animate puts your own choice back.
// In Character mode (owner 2026-12-31: "the moment in later frames I put the hand behind the body it replace it on all motion"): a character
// that moves gets keys there too, unless you picked Setup (base) by hand; a new motion forgets that pick.
const moves = (sc: Scene, c: Id | null) => !!c && (!!sc.anim?.mclips?.some((m) => m.char === c) || Object.values(sc.anim?.tracks[c] ?? {}).some((k) => k.some((q) => q.f > 0)));
const follow = () => { const s = S(), a = s.mode === "animate" || (picked ?? (s.mode === "character" && moves(s.doc.scene, workChar(s.doc.scene)))), soft = a && s.mode !== "animate" && picked === null, b = useBones.getState(); if (b.autoKey !== a || b.soft !== soft) b.set({ autoKey: a, soft }); };
useApp.subscribe((s, p) => { const A = s.doc.scene.anim, B = p.doc.scene.anim; if ((A?.mclips?.length ?? 0) > (B?.mclips?.length ?? 0)) picked = null; if (s.mode !== p.mode || (s.mode !== "animate" && (A !== B || s.selection !== p.selection))) follow(); }); if (S().mode === "animate") follow();
const FLIP: Aff = [-1, 0, 0, 1, 0, 0];
// every bone of a character on the canvas: head, tip (view units). In a mirrored view the drawn bones are the twin's (left / right
// exchanged, flipped): each line carries the REAL bone it shows
export function boneLines(sc: Scene, charId: Id): { id: string; h: [number, number]; t: [number, number]; role: string; side: string; name: string; root: boolean; lock: boolean }[] {
  const ch = sc.nodes[charId], r0 = rigOf(ch); if (!ch || !r0) return []; const r = drawnRig(r0);      // 3D-6 Flip Hip: the bones as drawn
  const vr = viewRig(r), cp = vr !== r ? counterparts(r) : null, by = new Map(r.bones.map((b) => [b.id, b]));
  const { a, mirror } = viewSide(r.view), M = poseBones(withPins(vr, a), a), W = affMul(worldAff(sc, ch), mirror ? FLIP : [1, 0, 0, 1, 0, 0]);
  return vr.bones.map((b) => { const m = M.get(b.id)!, up = b.parent ? vr.bones.find((z) => z.id === b.parent) : undefined, toe = b.role === "foot" ? toeSeen(vr, a, M, b.id, !!r.mc) : up?.role === "foot" ? toeSeen(vr, a, M, up.id, !!r.mc) : null, tip = toe ?? boneTip(m, restAt(b, a).len), hd = toe && b.role !== "foot" ? toe : [m[4], m[5]], q = by.get(cp?.get(b.id) ?? b.id)!; return { id: q.id, role: q.role, side: q.side, name: q.name, root: !q.parent, lock: !!q.lock, h: affApply(W, hd[0], hd[1]) as [number, number], t: affApply(W, tip[0], tip[1]) as [number, number] }; });
}
// edit a rig the way the current view shows it (mirrored views: on the twin, then back); ids given to f are the view rig's
export function inView(r0: Rig, id: string, f: (vr: Rig, vid: string) => Rig): Rig {
  const r = drawnRig(r0), vr = viewRig(r), back = (q: Rig) => (r0.fh ? { ...q, view: r0.view } : q);      // 3D-6 Flip Hip: edited as drawn
  if (vr === r) return back(f(r, id));
  return back(twinRig(f(vr, counterparts(r).get(id) ?? id)));
}
// the pointer in a character's own (unmirrored) space
function local(sc: Scene, charId: Id, p: Ptr): [number, number] {
  const ch = sc.nodes[charId], r = drawnRig(rigOf(ch)!), { mirror } = viewSide(r.view);
  const q = affApply(affInv(worldAff(sc, ch)), p.wx, p.wy); return mirror ? [-q[0], q[1]] : [q[0], q[1]];
}
// the characters whose bones show: the selected one (or the one a selected part belongs to); none selected = all of them
const chars = (sc: Scene) => { const sel = S().selection.map((id) => charOf(sc, id)?.id).filter((x): x is Id => !!x); return sel.length ? [...new Set(sel)] : Object.values(sc.nodes).filter((n) => rigOf(n) && n.visible).map((n) => n.id); };
const COL: Record<string, string> = { R: "#ff7a45", L: "#3d9bff", C: "#ffd23f" };
// keys for what a drag changed (Auto-key, or "Key pose")
export function keyRigChanges(before: Scene, after: Scene, charId: Id, f: number, all = false, only?: string[]): Scene {
  const a = rigOf(before.nodes[charId]), b = rigOf(after.nodes[charId]); if (!b) return after;
  let out = after.anim ? after : { ...after, anim: { fps: 24, frames: 120, tracks: {} } };
  const cb = clipBase(out, charId, f);      // 3D-4: while a motion clip plays, a keyed pose is a fix on top of it (the difference from the clip)
  // (the first key of a value that CHANGED after frame 0 also keys frame 0 as it was - the app's rule for every first key: the pose changes
  // FROM there, Cartoon Animator style, instead of reaching back over the frames before)
  const put = (p: string, v: number, v0: number | undefined) => { if (!(all || v0 === undefined || Math.abs(v - v0) > 1e-6)) return;
    if (cb && cb[p] !== undefined) { out = setKey(out, charId, FIX + p, f, Math.round((v - cb[p]) * 1e4) / 1e4); return; }
    if (f > 0 && v0 !== undefined && Math.abs(v - v0) > 1e-6 && !out.anim?.tracks[charId]?.[p]?.length) out = setKey(out, charId, p, 0, v0);
    out = setKey(out, charId, p, f, v); };
  for (const bn of b.bones) { if (only && !only.includes(bn.id)) continue; put("rig.r." + bn.id, b.pose[bn.id] ?? 0, a ? a.pose[bn.id] ?? 0 : undefined);
    const mb = b.mv?.[bn.id], ma = a?.mv?.[bn.id]; if (mb || ma || s0Has(after, charId, "rig.mx." + bn.id)) { put("rig.mx." + bn.id, mb?.[0] ?? 0, a ? ma?.[0] ?? 0 : undefined); put("rig.my." + bn.id, mb?.[1] ?? 0, a ? ma?.[1] ?? 0 : undefined); }      // 3D-6 E: the bone's own move
    if (b.ls?.[bn.id] !== undefined || a?.ls?.[bn.id] !== undefined || s0Has(after, charId, "rig.ls." + bn.id)) put("rig.ls." + bn.id, b.ls?.[bn.id] ?? 1, a ? a.ls?.[bn.id] ?? 1 : undefined); if (b.bs?.[bn.id] !== undefined || a?.bs?.[bn.id] !== undefined || s0Has(after, charId, "rig.bs." + bn.id)) put("rig.bs." + bn.id, b.bs?.[bn.id] ?? 1, a ? a.bs?.[bn.id] ?? 1 : undefined); if (twoAngles(b)) put("rig.f." + bn.id, b.fw?.[bn.id] ?? 0, a ? a.fw?.[bn.id] ?? 0 : undefined); }      // 3D-6 stretch
  const nb = after.nodes[charId], na = before.nodes[charId];      // "toward front", "own view turn" and the shapes: when they are used
  for (const p of rigKeyProps(b, nb)) {
    if (!/^rig\.(z|v|s)\./.test(p)) continue; const bid = p.slice(6); if (only && !p.startsWith("rig.s.") && !only.includes(bid)) continue; if (only && p.startsWith("rig.s.")) continue;
    const v = getRigProp(nb, p) ?? 0, v0 = a ? getRigProp(na, p) ?? 0 : undefined; if (!all || v || s0Has(after, charId, p)) put(p, v, v0);
  }
  if (only && !only.some((id) => !b.bones.find((q) => q.id === id)?.parent)) return out;      // the body offset and the view go with the hips
  if (rigKeyProps(b).includes("rig.view")) put("rig.view", b.view, a ? a.view : undefined);
  if (b.pitch || a?.pitch || s0Has(after, charId, "rig.pitch")) put("rig.pitch", b.pitch ?? 0, a ? a.pitch ?? 0 : undefined);      // V4: up / down
  put("rig.root.x", b.root?.x ?? 0, a ? a.root?.x ?? 0 : undefined); put("rig.root.y", b.root?.y ?? 0, a ? a.root?.y ?? 0 : undefined);
  return out;
}
const s0Has = (s: Scene, id: Id, p: string) => !!s.anim?.tracks[id]?.[p]?.length;
// key the whole pose (every bone + the body) or the given bones at frame f, with a message
export function keyPoseNow(charId: Id, only?: string[], label = "Key pose"): void {
  const s0 = S().doc.scene, r = rigOf(s0.nodes[charId]); if (!r) return;
  S().setScene(keyRigChanges(s0, s0, charId, S().frame, true, only?.length ? only : undefined), label, null, true);
  const n = only?.length ? only.length : r.bones.length;
  S().say(`◆ Keyed ${only?.length ? n + " selected bone" + (n > 1 ? "s" : "") : "the whole pose (" + n + " bones + body)"} at frame ${S().frame}`);
}
// FIT: move one joint of this view's rest layout, the bones on both sides stretch to it; the art stays put (parts re-bound)
export function fitJoint(sc: Scene, charId: Id, boneId: string, what: "head" | "tip", x: number, y: number): Scene {
  const ch = sc.nodes[charId], r0 = rigOf(ch)!, { a, mirror } = viewSide(r0.view), sl = SLOTS.find((q) => q === a) as Slot | undefined; if (sl === undefined) return sc;
  const restOf = (r: Rig, id: string) => restAt(r.bones.find((q) => q.id === id)!, a), tipOf = (q: { x: number; y: number; ang: number; len: number }) => [q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, q.y + Math.sin((q.ang * Math.PI) / 180) * q.len];
  const b = r0.bones.find((q) => q.id === boneId)!, cur = restOf(r0, boneId), set = new Map<string, { x: number; y: number; ang: number; len: number }>();
  const aim = (q: { x: number; y: number }, tx: number, ty: number) => ({ ...q, ang: (Math.atan2(ty - q.y, tx - q.x) * 180) / Math.PI, len: Math.max(2, Math.hypot(tx - q.x, ty - q.y)) });
  if (what === "tip") { set.set(b.id, aim(cur, x, y)); for (const c of r0.bones.filter((q) => q.parent === b.id)) { const cr = restOf(r0, c.id), [ex, ey] = tipOf(cr); const [ox, oy] = tipOf(cur); if (Math.hypot(cr.x - ox, cr.y - oy) < 1) set.set(c.id, aim({ ...cr, x, y }, ex, ey)); } }
  else {
    const [tx, ty] = tipOf(cur); set.set(b.id, aim({ ...cur, x, y }, tx, ty));
    const P = b.parent ? r0.bones.find((q) => q.id === b.parent) : undefined;
    if (P) { const pr = restOf(r0, P.id), [px, py] = tipOf(pr); if (Math.hypot(px - cur.x, py - cur.y) < 1) set.set(P.id, aim(pr, x, y)); }
  }
  // V4 (motions at every turn): a fit in the FRONT view is carried to every view of the bone - heights move the same, a move to the side
  // shows by the cosine of the view (none from the side, mirrored from the back) - so legs keep one length in every view (else the
  // character stands at a different height from the side, and the feet jump turning past the back)
  const carry = (q: Bone, nw: { x: number; y: number; ang: number; len: number }): Bone["rest"] => {
    const out: Bone["rest"] = { ...q.rest, [sl]: nw }, o = q.rest[0]; if (sl !== 0 || !o) return out;
    const [ohx, ohy] = [o.x, o.y], [otx, oty] = tipOf(o), [nhx, nhy] = [nw.x, nw.y], [ntx, nty] = tipOf(nw);
    for (const k of SLOTS) { const r = q.rest[k]; if (k === 0 || !r) continue; const c = Math.cos((k * Math.PI) / 180), [tx, ty] = tipOf(r);
      const hx = r.x + (nhx - ohx) * c, hy = r.y + (nhy - ohy), ex = tx + (ntx - otx) * c, ey = ty + (nty - oty);
      out[k] = { x: hx, y: hy, ang: (Math.atan2(ey - hy, ex - hx) * 180) / Math.PI, len: Math.max(2, Math.hypot(ex - hx, ey - hy)) }; }
    return out;
  };
  const r1: Rig = { ...r0, bones: r0.bones.map((q) => (set.has(q.id) ? { ...q, rest: carry(q, set.get(q.id)!) } : q)) };
  // re-bind every part to its moved bone where it is now: the art does not move
  const M0 = poseBones(withPins(viewRig(r0), a), a), M1 = poseBones(withPins(viewRig(r1), a), a);
  const parts = r1.parts.map((p) => { const m0 = M0.get(p.bone), m1 = M1.get(p.bone); return m0 && m1 ? { ...p, bind: affMul(affInv(m1), affMul(m0, p.bind)) } : p; });
  void mirror;
  return setRig(sc, charId, () => ({ ...r1, parts }));
}
// when a double-click pinned a hand / foot (the canvas then doesn't also open the part for editing)
export const lastPin = { t: 0 };
export function boneTool(mode: "pose" | "fit" = "pose"): () => ToolHandler {
  return () => {
    let drag: { base: Scene; char: Id; bone: string; what: "tip" | "head" | "hips"; ik: boolean; at: [number, number]; move?: [number, number]; ee?: boolean } | null = null, hover: string | null = null, last = 0;
    let box: { x0: number; y0: number; x1: number; y1: number; add: boolean } | null = null;
    let fdrag: { base: Scene; char: Id; part: Id; finger: string; K: [number, number]; L: number; joint?: 1 | 2 | 3 } | null = null;      // 3D-5 a bone hand's fingertip (Show Bone on)
    const fit = mode === "fit";
    const tipAt = (sc: Scene, p: Ptr): typeof fdrag => { if (fit || !mke.disp.show) return null; let best: typeof fdrag = null, bd = 9 / p.zoom;
      for (const [part, h] of BH_LAST) { const pn = sc.nodes[part]; if (!pn?.visible || !sc.nodes[h.char]) continue; const W = worldAff(sc, pn), k = Math.hypot(W[0], W[1]);
        h.bones.forEach((b, i) => { const nm = h.names[i]; if (!nm || nm === "hand") return;
          if (p.ctrl) { for (const j of [1, 2, 3] as const) { const e = affApply(W, b[j + 1][0], b[j + 1][1]), d = Math.hypot(e[0] - p.wx, e[1] - p.wy);      // Ctrl: the end of segment j = bend joint j only
            if (d < bd) { bd = d; best = { base: sc, char: h.char, part, finger: nm, K: affApply(W, b[j][0], b[j][1]), L: (SEG_LEN[nm]?.[j - 1] ?? 0.15) * h.len * k, joint: j }; } } return; }
          const t = affApply(W, b[b.length - 1][0], b[b.length - 1][1]), d = Math.hypot(t[0] - p.wx, t[1] - p.wy);
          if (d < bd) { bd = d; best = { base: sc, char: h.char, part, finger: nm, K: affApply(W, b[1][0], b[1][1]), L: (FINGER_LEN[nm] ?? 0.45) * h.len * k }; } }); }
      return best as typeof fdrag; };
    const hit = (sc: Scene, p: Ptr) => {
      let best: { char: Id; bone: string; what: "tip" | "head" | "hips" } | null = null, bd = 10 / p.zoom;
      for (const c of chars(sc)) for (const L of boneLines(sc, c)) {
        const dt = Math.hypot(L.t[0] - p.wx, L.t[1] - p.wy), dh = Math.hypot(L.h[0] - p.wx, L.h[1] - p.wy);
        if (dt < bd) { bd = dt; best = { char: c, bone: L.id, what: "tip" }; }
        if ((fit || L.root) && dh < bd) { bd = dh; best = { char: c, bone: L.id, what: fit ? "head" : "hips" }; }
      }
      if (!best) for (const c of chars(sc)) for (const L of boneLines(sc, c)) { const vx = L.t[0] - L.h[0], vy = L.t[1] - L.h[1], u = Math.max(0, Math.min(1, ((p.wx - L.h[0]) * vx + (p.wy - L.h[1]) * vy) / Math.max(1e-9, vx * vx + vy * vy))), d = Math.hypot(p.wx - L.h[0] - vx * u, p.wy - L.h[1] - vy * u); if (d < bd) { bd = d; best = { char: c, bone: L.id, what: "tip" }; } }
      return best;
    };
    return {
      down(p) {
        let ft = tipAt(S().doc.scene, p);
        if (ft?.joint) { const h0 = hit(S().doc.scene, p), r0 = h0 ? rigOf(S().doc.scene.nodes[h0.char]) : null; if (h0?.what === "tip" && r0 && isIkEnd(r0, r0.bones.find((q) => q.id === h0.bone)!)) ft = null; }      // Ctrl + click ON the hand's own handle = still lock / unlock (3D-6)
        if (ft) { if (S().playing) useApp.setState({ playing: false }); fdrag = ft; return; }      // 3D-5 drag a fingertip = curl that finger (its 3 joints together)
        const sc = S().doc.scene, h = hit(sc, p);
        if (!h) { if (!fit) box = { x0: p.wx, y0: p.wy, x1: p.wx, y1: p.wy, add: p.shift }; else useBones.getState().set({ sel: null, multi: [] }); return; }      // empty space: drag a box over bones
        if (!fit && p.shift) { const B = useBones.getState(), m = B.sel?.char === h.char ? B.multi : []; const multi = m.includes(h.bone) ? m.filter((q) => q !== h.bone) : [...m, h.bone]; B.set({ sel: { char: h.char, bone: h.bone }, multi }); S().select([h.char]); S().say(`${multi.length} bone${multi.length === 1 ? "" : "s"} selected - press I to key them`); return; }
        if (S().playing && !recState.on) useApp.setState({ playing: false });      // keys never fight a drag (except Motion record)
        useBones.getState().set({ sel: { char: h.char, bone: h.bone }, multi: [h.bone] }); S().select([h.char]);
        const r = rigOf(sc.nodes[h.char])!, b = r.bones.find((q) => q.id === h.bone)!, now = performance.now();
        if (!fit && p.ctrl && h.what === "tip" && isIkEnd(r, b)) {      // 3D-6 (CTA): Ctrl + click a hand / foot = lock / unlock it (with the Motion Key Editor open: a lock key)
          const was = !!r.pins?.[b.id]; S().setScene(toggleLock(sc, h.char, b.id, S().frame, mke.open()), (was ? "Unlock " : "Lock ") + b.name, null, true); last = 0; lastPin.t = performance.now(); return; }
        if (!fit && h.what === "tip" && isIkEnd(r, b) && now - last < 350) {      // double-click a hand / foot: pin / unpin
          const pins = { ...(r.pins ?? {}) }; if (pins[b.id]) delete pins[b.id]; else { const q = pinPoint(r, b.id); if (q) pins[b.id] = q; }
          S().setScene(setRig(sc, h.char, (q) => ({ ...q, pins })), pins[b.id] ? "Pin " + b.name : "Unpin " + b.name); last = 0; lastPin.t = performance.now(); return;
        }
        last = now;
        if (!fit && b.lock && h.what === "tip") { S().say(`${b.name} is locked (bone settings)`); return; }
        const lx = local(sc, h.char, p);
        drag = { base: sc, char: h.char, bone: h.bone, what: h.what, at: lx, ik: !fit && !p.alt && ikOn(r) && isIkEnd(r, b), ...(!fit && mke.eHeld && h.what !== "hips" ? { move: lx } : {}), ...(!fit && ikOn(r) && r.ik?.eeRot && r.pins?.[b.id] && isIkEnd(r, b) && h.what === "tip" ? { ee: true } : {}) };      // 3D-6: Constraints off = FK only; E held = move the bone; End Effector Rotation on a locked end = it turns about its tip
      },
      move(p) {
        if (fdrag) { if (!p.buttons) return; const f = fdrag, c = Math.max(0, Math.min(1, 1 - Math.hypot(p.wx - f.K[0], p.wy - f.K[1]) / Math.max(1e-6, f.L))) ** 0.7;
          if (f.joint) { const base = curlsNow(f.base, f.char, f.part)[f.finger as Finger]; S().preview(keyJoint(f.base, f.char, f.part, S().frame, f.finger as Finger, f.joint, c - base)); return; }      // the joint's own bend = this curl minus the finger's
          S().preview(keyFingers(f.base, f.char, f.part, S().frame, { [f.finger]: c } as Partial<Curls>)); return; }
        if (box) { if (p.buttons) { box.x1 = p.wx; box.y1 = p.wy; } return; }
        if (!drag) { const h = hit(S().doc.scene, p); hover = h ? h.bone : null; return; }
        if (!p.buttons) return;
        const [x, y] = local(drag.base, drag.char, p), d = drag;
        if (fit) { S().preview(fitJoint(d.base, d.char, d.bone, d.what === "head" ? "head" : "tip", x, y)); return; }
        const pose = (base: Scene) => setRig(base, d.char, (r0): Rig => inView(r0, d.bone, (r, bid) => {      // in the view's rig (mirrored views: the twin)
          const { a } = viewSide(r.view), b = r.bones.find((q) => q.id === bid)!;
          if (d.what === "hips") { const m0 = poseBones(r, a).get(b.id)!; return moveRoot(r, x - m0[4], y - m0[5], a); }      // r = the start of the drag
          if (d.move) { const o = r.mv?.[bid] ?? [0, 0], [x0, y0] = d.move; return { ...r, mv: { ...(r.mv ?? {}), [bid]: [o[0] + x - x0, o[1] + y - y0] } }; }      // 3D-6 E: the bone moves on its own
          if (d.ee) { const c = ikChain(r, bid); if (c) {      // 3D-6 End Effector Rotation: the locked hand / foot keeps its tip (toes / fingers) and turns about it - drag the ankle up = on tiptoe
            const M = poseBones(withPins(r, a), a), m = M.get(bid)!, L = restAt(b, a).len, tp = boneTip(m, L), dx = x - tp[0], dy = y - tp[1], dl = Math.hypot(dx, dy) || 1, ax = tp[0] + (dx / dl) * L, ay = tp[1] + (dy / dl) * L;
            let q = solveIK2({ ...r, pins: undefined }, c[0], c[1], ax, ay, a); const m2 = poseBones(q, a).get(bid)!; q = turnBone(q, bid, ((((Math.atan2(tp[1] - ay, tp[0] - ax) * 180) / Math.PI - (Math.atan2(m2[1], m2[0]) * 180) / Math.PI) % 360) + 540) % 360 - 180, a);
            return { ...q, pins: { ...r.pins, [bid]: { ...pinFrom(r, bid, ax, ay, a), r: (Math.atan2(tp[1] - ay, tp[0] - ax) * 180) / Math.PI } } }; } }
          if (d.ik) { const c = ikChain(r, bid); if (c) {
            // the handle is at the hand's / foot's TIP, the arm / leg reaches with the wrist / ankle: the wrist is aimed so that the TIP stays under
            // the pointer (the hand turns with the forearm, so a few passes: aim, see where the tip went, aim again)
            const lo = r.bones.find((q) => q.id === c[1])!, free = { ...r, pins: undefined }, ends = (q: Rig) => { const M = poseBones(q, a); return [boneTip(M.get(c[1])!, restAt(lo, a).len), boneTip(M.get(bid)!, restAt(b, a).len)]; };
            const [w0, t0] = ends(withPins(r, a)), wx = x - d.at[0] + t0[0], wy = y - d.at[1] + t0[1];      // where the tip belongs
            let gx = 0, gy = 0, tx = wx - t0[0] + w0[0], ty = wy - t0[1] + w0[1], q: Rig = free, best = Infinity, bx = tx, by = ty, k = 1;
            for (let i = 0; i < 28; i++) {      // aim the wrist, see how far off the tip is, aim again; a try that lands worse (an elbow folded tight) goes back to the best one with half the step
              const q1 = solveIK2(free, c[0], c[1], tx, ty, a), [, t] = ends(q1), ex = wx - t[0], ey = wy - t[1], e = Math.hypot(ex, ey);
              if (e < best) { best = e; q = q1; bx = tx; by = ty; gx = ex; gy = ey; } else { k *= 0.5; if (k < 0.02) break; }
              if (best < 0.05) break; tx = bx + gx * k; ty = by + gy * k;
            }
            if (best > 0.5) {      // still off (the arm folded tight, the hand short of its shoulder): turn the two bones themselves until the tip is there
              const err = (z: Rig) => { const [, t] = ends(z); return [wx - t[0], wy - t[1]] as [number, number]; }, turned = (z: Rig, u: number, f: number) => clampRig(turnBone(turnBone(z, c[0], u, a), c[1], f, a));
              for (const z0 of [q, free]) { let z = z0, e = err(z), len = Math.hypot(...e), k2 = 1;
                for (let i = 0; i < 24 && len > 0.05 && k2 > 0.02; i++) {
                  const eu = err(turned(z, 0.5, 0)), ef = err(turned(z, 0, 0.5)), A = (e[0] - eu[0]) * 2, B = (e[0] - ef[0]) * 2, C = (e[1] - eu[1]) * 2, D = (e[1] - ef[1]) * 2, lam = 0.02 * (A * A + B * B + C * C + D * D), m00 = A * A + C * C + lam, m01 = A * B + C * D, m11 = B * B + D * D + lam, g0 = A * e[0] + C * e[1], g1 = B * e[0] + D * e[1], det = m00 * m11 - m01 * m01 || 1e-9;
                  const lim = (v: number) => Math.max(-25, Math.min(25, v * k2)), z1 = turned(z, lim((m11 * g0 - m01 * g1) / det), lim((m00 * g1 - m01 * g0) / det)), e1 = err(z1), l1 = Math.hypot(...e1);
                  if (l1 < len) { z = z1; e = e1; len = l1; k2 = Math.min(1, k2 * 1.5); } else k2 *= 0.4;
                }
                if (len < best - 0.5) { best = len; q = z; const [w] = ends(z); bx = w[0]; by = w[1]; }
              } }
            tx = bx; ty = by;
            const pins = r.pins?.[bid] ? { ...r.pins, [bid]: { ...pinFrom(r, bid, tx, ty, a), ...(r.pins[bid].r !== undefined ? { r: r.pins[bid].r } : {}) } } : r.pins; return { ...q, pins }; } }
          const m = poseBones(withPins(r, a), a).get(b.id)!, want = (Math.atan2(y - m[5], x - m[4]) * 180) / Math.PI, now = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
          return clampRig(turnBone(r, b.id, (((want - now) % 360) + 540) % 360 - 180, a));      // as seen: split into side turn / forward swing
        }));
        if (recState.on) {      // V5.1 Motion record: onto the frame now (the timeline plays); the recorder keys the held bones every frame
          const r0 = rigOf(S().doc.scene.nodes[d.char]), c = d.ik && r0 ? ikChain(r0, d.bone) : null, hips = r0?.bones.find((q) => !q.parent)?.id;
          recState.held = { char: d.char, bones: d.what === "hips" && hips ? [hips] : c ? [c[0], c[1]] : [d.bone] }; recState.apply = pose; S().preview(pose(S().doc.scene)); return;
        }
        S().preview(pose(d.base));
      },
      up() {
        if (fdrag) { const f = fdrag; fdrag = null; S().commitFrom(f.base, f.joint ? `Fingers: ${f.finger} joint ${f.joint} at ${S().frame}` : `Fingers: ${f.finger} at ${S().frame}`); return; }
        if (box) {      // the bones inside the box (their middle) are selected
          const b = box; box = null; const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1), sc = S().doc.scene, B = useBones.getState();
          if (x1 - x0 < 1e-9 && y1 - y0 < 1e-9) { B.set({ sel: null, multi: [] }); return; }
          let char: Id | null = null, ids: string[] = [];
          for (const c of chars(sc)) { const inside = boneLines(sc, c).filter((L) => { const mx = (L.h[0] + L.t[0]) / 2, my = (L.h[1] + L.t[1]) / 2; return mx >= x0 && mx <= x1 && my >= y0 && my <= y1; }).map((L) => L.id); if (inside.length > ids.length) { char = c; ids = inside; } }
          if (!char) { B.set({ sel: null, multi: [] }); S().say("No bones in the box"); return; }
          const multi = b.add && B.sel?.char === char ? [...new Set([...B.multi, ...ids])] : ids;
          B.set({ sel: { char, bone: multi[0] }, multi }); S().select([char]); S().say(`${multi.length} bone${multi.length === 1 ? "" : "s"} selected - press I to key them`); return;
        }
        if (!drag) return;
        const d = drag; drag = null;
        if (recState.on) { recState.held = null; recState.apply = null; return; }      // Motion record keys and commits each pass itself
        if (!fit && useBones.getState().autoKey) { const sc = keyRigChanges(d.base, S().doc.scene, d.char, S().frame, S().mode !== "animate" && !useBones.getState().soft); if (sc !== S().doc.scene) S().preview(sc); }      // Auto-key (picked by hand in Character mode): the WHOLE pose gets keys (every bone + the body)
        else if (!fit && mke.open()) { let sc = keyRigChanges(d.base, S().doc.scene, d.char, S().frame, false); const pa = rigOf(d.base.nodes[d.char])?.pins, pb = rigOf(sc.nodes[d.char])?.pins; if (JSON.stringify(pa) !== JSON.stringify(pb) || sc.anim?.tracks[d.char]?.["rig.lock"]?.length) sc = keyLocks(sc, d.char, S().frame); if (sc !== S().doc.scene) S().preview(sc); }      // 3D-6: with the Motion Key Editor open every change is a key (CTA)
        S().commitFrom(d.base, fit ? "Fit joints" : d.what === "hips" ? "Move body" : d.ik ? "Pose (IK)" : "Pose");
      },
      overlay(x, px) {      // see-through bones (the art shows), joints, round IK handles on hands / feet, pins, the square hips handle
        const sc = S().doc.scene, sel = useBones.getState().sel, multi = useBones.getState().multi;
        for (const c of chars(sc)) {
          const r = rigOf(sc.nodes[c])!, D = mke.disp, ks = D.size / 40, op = D.opacity / 100;      // 3D-6 Bone Display (Motion Key Editor ✎)
          for (const L of boneLines(sc, c)) {
            const on = sel?.char === c && (sel.bone === L.id || multi.includes(L.id)), hv = hover === L.id, col = D.color ?? COL[L.side] ?? COL.C;
            if (!D.show && !on && !fit) continue;
            x.save(); x.globalAlpha = op; const ga = x.globalAlpha;
            const vx = L.t[0] - L.h[0], vy = L.t[1] - L.h[1], l = Math.hypot(vx, vy) || 1, w = Math.max(2.5 * px, Math.min(7 * px, l * 0.11)) * ks, nx = (-vy / l) * w, ny = (vx / l) * w;
            x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.h[0] + vx * 0.18 + nx, L.h[1] + vy * 0.18 + ny); x.lineTo(L.t[0], L.t[1]); x.lineTo(L.h[0] + vx * 0.18 - nx, L.h[1] + vy * 0.18 - ny); x.closePath();
            x.globalAlpha = ga * (on ? 0.75 : hv ? 0.55 : fit ? 0.45 : 0.28); x.fillStyle = on && mke.open() ? "#2a6cff" : col; x.fill(); x.globalAlpha = ga * (on || hv ? 1 : 0.8);
            x.lineWidth = (on ? 2.2 : 1.2) * px; x.strokeStyle = on ? "#ffffff" : col; x.stroke(); x.globalAlpha = ga;
            if (L.lock) { x.fillStyle = "#9aa3b5"; x.fillRect((L.h[0] + L.t[0]) / 2 - 3 * px, (L.h[1] + L.t[1]) / 2 - 3 * px, 6 * px, 6 * px); }
            x.beginPath(); x.arc(L.h[0], L.h[1], (fit ? 5 : 3) * px, 0, Math.PI * 2); x.fillStyle = fit ? "#ffffff" : col; x.fill(); x.strokeStyle = "rgba(10,14,24,0.85)"; x.lineWidth = 1 * px; x.stroke();
            if (!fit && L.root) { x.lineWidth = 2 * px; x.strokeStyle = "#ffffff"; x.strokeRect(L.h[0] - 7 * px, L.h[1] - 7 * px, 14 * px, 14 * px); x.strokeStyle = col; x.strokeRect(L.h[0] - 5 * px, L.h[1] - 5 * px, 10 * px, 10 * px); }
            if (!fit && isIkEnd(r, r.bones.find((q) => q.id === L.id)!)) {
              const pinned = !!r.pins?.[L.id] && ikOn(r), lc = r.ik?.eeRot ? "#e04ad8" : "#ff3b30"; x.beginPath(); x.arc(L.t[0], L.t[1], 6.5 * px * ks, 0, Math.PI * 2); x.fillStyle = pinned ? lc : "rgba(255,255,255,0.7)"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = pinned ? "#ffffff" : col; x.stroke();
              if (pinned) { const k = 4 * px * ks; x.beginPath(); x.moveTo(L.t[0] - k, L.t[1] - k); x.lineTo(L.t[0] + k, L.t[1] + k); x.moveTo(L.t[0] + k, L.t[1] - k); x.lineTo(L.t[0] - k, L.t[1] + k); x.strokeStyle = "#ffffff"; x.lineWidth = 1.6 * px; x.stroke(); }      // 3D-6 (CTA): a locked hand / foot = a red crossed circle (magenta: End Effector Rotation)
            }
            if (hv || (on && sel?.bone === L.id)) { x.font = `${12 * px}px system-ui, sans-serif`; const tw = x.measureText(L.name).width; x.fillStyle = "rgba(10,14,24,0.85)"; x.fillRect(L.t[0] + 9 * px, L.t[1] - 8 * px, tw + 8 * px, 16 * px); x.fillStyle = "#ffffff"; x.fillText(L.name, L.t[0] + 13 * px, L.t[1] + 4 * px); }
            x.restore();
          }
        }
        if (mke.disp.show) for (const [part, h] of BH_LAST) {      // 3D-5 a bone hand's 22 bones (Show Bone)
          const pn = sc.nodes[part]; if (!pn || !sc.nodes[h.char] || !pn.visible) continue; const W = worldAff(sc, pn);
          x.save(); x.lineWidth = 1.6 * px; x.strokeStyle = "#2a6cff"; x.fillStyle = "#ffcf4a";
          for (const b of h.bones) { const P = b.map(([u, v]) => affApply(W, u, v)); x.beginPath(); P.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.stroke(); for (const q of P) { x.beginPath(); x.arc(q[0], q[1], 2.2 * px, 0, Math.PI * 2); x.fill(); } }
          x.restore();
        }
        if (useBones.getState().autoKey && S().mode !== "animate") {      // the record light: Auto-key is on
          x.save(); x.setTransform(1, 0, 0, 1, 0, 0); const d = window.devicePixelRatio || 1, w = 150 * d, cx = x.canvas.width - w - 14 * d, cy = 12 * d;
          x.fillStyle = "rgba(160,20,30,0.9)"; x.fillRect(cx, cy, w, 24 * d); x.fillStyle = "#ffffff"; x.font = `bold ${12 * d}px system-ui, sans-serif`; x.fillText("● AUTO-KEY ON · frame " + S().frame, cx + 8 * d, cy + 16 * d); x.restore();
        }
        if (box) { x.save(); x.setLineDash([5 * px, 4 * px]); x.lineWidth = 1.2 * px; x.strokeStyle = "#ffffff"; x.fillStyle = "rgba(77,163,255,0.12)"; const bx = Math.min(box.x0, box.x1), by = Math.min(box.y0, box.y1), bw = Math.abs(box.x1 - box.x0), bh = Math.abs(box.y1 - box.y0); x.fillRect(bx, by, bw, bh); x.strokeRect(bx, by, bw, bh); x.restore(); }
      },
      key(e) {      // I = key the selected bones (none selected: the whole pose) at the playhead
        if (fit || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "i") return false;
        const B = useBones.getState(), c = B.sel?.char ?? chars(S().doc.scene)[0]; if (!c) return false;
        keyPoseNow(c, B.sel?.char === c ? B.multi : [], B.multi.length ? "Key bones" : "Key pose"); return true;
      },
      busy: () => true,      // the overlay always shows while the tool is on (the Viewport draws a tool overlay only when busy)
      cancel() { if (drag) { S().preview(drag.base); drag = null; } },
    };
  };
}

