// V6b Free Bones + Spring editors (Animate mode; Cartoon Animator's 2D Bone Editor / Free-Bone tools and Spring editor).
// 🦴 Bones tool: Add Bone (B: click, click, click... = a chain; press-drag = one bone; start on a bone's tip = its child), Add Pin (a red dot
// = that area stays put; click a pin again = remove), Edit (drag a joint / a whole bone; Delete removes it). Panel: Remove, Clear All, Mirror,
// Duplicate, Break, Connect, Insert, Reduce, Align, Smooth bending, bone colour / size / opacity.
// 🤸 Pose bones tool: drag a bone = turn it (FK), with IK on dragging a chain's end bone reaches with its parents, Alt + drag = move it,
// Shift + drag = stretch / squash it, double-click = back to rest. Every pose change is a key at the playhead (ordinary modifier keys).
// Spring (panel section): spring groups on bones with the 10 presets and every setting; Play shows them react.
import { GuideButton } from "./guideView";
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { newMod, type Modifier } from "../core/mods";
import { affApply, affInv, worldAff } from "../core/geom";
import { bonesOf, targetBox } from "../core/deform";
import { boneOrder, connected, fbDef, poseFb, springAt, springGroups, springOf, SPRING_PRESETS, type FBone, type SpringGroup } from "../core/freeBones";
import { newAnim, rootOf, setKey } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { Section } from "./Section";

type BMode = "add" | "pin" | "edit";
interface BoneEd { mode: BMode; sel: string | null; ik: boolean; color: string; size: number; opacity: number; set: (p: Partial<BoneEd>) => void }
export const useBoneEd = create<BoneEd>((set) => ({ mode: "add", sel: null, ik: true, color: "#ffcf4a", size: 1, opacity: 0.9, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), BE = () => useBoneEd.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const MODK = "mod:";
const uid = () => "b" + Date.now().toString(36).slice(-4) + Math.floor(Math.random() * 1296).toString(36);

// ---------------- the rig on the scene ----------------
export const fbTarget = (sc: Scene): Id | null => { const id = S().selection[0]; return id && sc.nodes[id] ? id : null; };
export const fbMod = (sc: Scene, target: Id | null): Modifier | null => (target ? bonesOf(sc, target)[0] ?? (sc.mods ?? []).find((m) => m.type === "bones" && m.targets[0] === target) ?? null : null);
function ensureMod(sc: Scene, target: Id): { scene: Scene; m: Modifier } {
  const m = fbMod(sc, target); if (m) return { scene: sc, m };
  const n = newMod("bones", [target]); return { scene: { ...sc, anim: sc.anim ?? newAnim(), mods: [...(sc.mods ?? []), n] }, m: n };
}
const setP = (sc: Scene, id: string, patch: Partial<Modifier["p"]>): Scene => ({ ...sc, mods: (sc.mods ?? []).map((m) => (m.id === id ? { ...m, p: { ...m.p, ...patch } as Modifier["p"] } : m)) });
const writeBones = (sc: Scene, id: string, bones: FBone[]) => setP(sc, id, { bones: JSON.stringify(bones.map((b) => ({ ...b, h: b.h.map((v) => Math.round(v * 100) / 100), t: b.t.map((v) => Math.round(v * 100) / 100) }))) });
const writePins = (sc: Scene, id: string, pins: [number, number][]) => setP(sc, id, { pins: JSON.stringify(pins.map((q) => q.map((v) => Math.round(v * 100) / 100))) });
// a pose value key at the playhead (eased in / out like Cartoon Animator's default)
export function keyBone(sc: Scene, modId: string, prop: string, f: number, v: number): Scene {
  let s = setP(sc, modId, { [prop]: v }); s = setKey(s, MODK + modId, "p." + prop, f, v);
  const tr = s.anim!.tracks[MODK + modId]["p." + prop].map((k) => (k.f === f ? { ...k, i: "ease" as const, o: "ease" as const } : k));
  return { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [MODK + modId]: { ...s.anim!.tracks[MODK + modId], ["p." + prop]: tr } } } };
}
// the bones posed now (keys + spring) in world units
function posedWorld(sc: Scene, m: Modifier) {
  const target = m.targets[0], W = worldAff(sc, sc.nodes[target]), def = fbDef(m.p), fps = sc.anim?.fps ?? 24, P = poseFb(def, m.p, springAt(sc, m, S().frame, fps));
  return { W, Wi: affInv(W), def, P, w: (b: FBone) => { const q = P.get(b.id)!; return { H: affApply(W, q.H[0], q.H[1]), T: affApply(W, q.T[0], q.T[1]) }; } };
}
// CTA-style bones: a kite from head to tip, a ring at the joint; pins = red dots
export function drawBones(x: CanvasRenderingContext2D, px: number, sc: Scene, m: Modifier, sel: string | null, rest = false) {
  const st = BE(), { W, def, w } = posedWorld(sc, m), sz = st.size;
  x.save(); x.globalAlpha = st.opacity;
  for (const b of def.bones) {
    const { H, T } = rest ? { H: affApply(W, b.h[0], b.h[1]), T: affApply(W, b.t[0], b.t[1]) } : w(b), dx = T[0] - H[0], dy = T[1] - H[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, r = Math.min(L * 0.16, 9 * px * sz), on = b.id === sel;
    x.beginPath(); x.moveTo(H[0], H[1]); x.lineTo(H[0] + dx * 0.18 + nx * r, H[1] + dy * 0.18 + ny * r); x.lineTo(T[0], T[1]); x.lineTo(H[0] + dx * 0.18 - nx * r, H[1] + dy * 0.18 - ny * r); x.closePath();
    x.fillStyle = on ? "rgba(255,90,110,0.55)" : st.color + "66"; x.fill(); x.lineWidth = 1.3 * px; x.strokeStyle = on ? "#ff4d64" : st.color; x.stroke();
    x.beginPath(); x.arc(H[0], H[1], 4 * px * sz, 0, Math.PI * 2); x.fillStyle = "#fff"; x.fill(); x.stroke();
    x.beginPath(); x.arc(T[0], T[1], 3 * px * sz, 0, Math.PI * 2); x.fillStyle = on ? "#ff4d64" : st.color; x.fill();
  }
  for (const [a, b] of def.pins) { const q = affApply(W, a, b); x.beginPath(); x.arc(q[0], q[1], 5 * px * sz, 0, Math.PI * 2); x.fillStyle = "#ff3344"; x.fill(); x.strokeStyle = "#fff"; x.lineWidth = 1.2 * px; x.stroke(); }
  x.restore();
}
function pickTarget(p: Ptr): Id | null { const sc = S().doc.scene, hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) return null; const t = p.ctrl ? hit : rootOf(sc, hit); S().select([t]); BE().set({ sel: null }); return t; }
const near = (a: [number, number], p: Ptr, r = 9) => Math.hypot(a[0] - p.wx, a[1] - p.wy) < r / p.zoom;
const segD = (p: Ptr, a: [number, number], b: [number, number]) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((p.wx - a[0]) * vx + (p.wy - a[1]) * vy) / L2)); return Math.hypot(p.wx - a[0] - vx * u, p.wy - a[1] - vy * u); };

// ---------------- 🦴 the bone editor tool ----------------
export function boneEditTool(): ToolHandler {
  let chain: { pt: [number, number]; par: string | null } | null = null, press: { p: Ptr; snap: { pt: [number, number]; par: string | null } } | null = null, hover: Ptr | null = null;
  let drag: null | { base: Scene; id: string; bone: string; what: "h" | "t" | "body"; p0: [number, number]; bones0: FBone[] } = null;
  // where a new bone starts: on a bone's tip (its child, connected) or a free spot (target units)
  const snapAt = (sc: Scene, m: Modifier | null, p: Ptr, Wi: number[]): { pt: [number, number]; par: string | null } => {
    if (m) { const { def, w } = posedWorld(sc, m); for (const b of def.bones) { if (near(w(b).T, p)) return { pt: [...b.t] as [number, number], par: b.id }; } for (const b of def.bones) if (near(w(b).H, p) && !b.par) return { pt: [...b.h] as [number, number], par: null }; }
    const q = affApply(Wi as never, p.wx, p.wy); return { pt: [q[0], q[1]], par: null };
  };
  const addBone = (from: { pt: [number, number]; par: string | null }, to: [number, number]): string | null => {
    const sc0 = S().doc.scene, target = fbTarget(sc0); if (!target) return null; if (Math.hypot(to[0] - from.pt[0], to[1] - from.pt[1]) < 1e-3) return null;
    const r = ensureMod(sc0, target), def = fbDef(r.m.p), b: FBone = { id: uid(), n: "Bone " + (def.bones.length + 1), par: from.par, h: from.pt, t: to };
    S().setScene(writeBones(r.scene, r.m.id, [...def.bones, b]), "Add bone"); BE().set({ sel: b.id }); return b.id;
  };
  return {
    down(p) {
      const sc = S().doc.scene; let target = fbTarget(sc);
      if (!target) { target = pickTarget(p); if (!target) S().say("Bones: click an object first (Ctrl = a part)"); return; }
      const m = fbMod(sc, target), W = worldAff(sc, sc.nodes[target]), Wi = affInv(W), mode = BE().mode;
      if (mode === "pin") {
        const r = ensureMod(sc, target), def = fbDef(r.m.p), i = def.pins.findIndex((q) => near(affApply(W, q[0], q[1]), p));
        const pins = i >= 0 ? def.pins.filter((_, k) => k !== i) : [...def.pins, affApply(Wi, p.wx, p.wy) as [number, number]];
        S().setScene(writePins(r.scene, r.m.id, pins), i >= 0 ? "Remove pin" : "Add pin"); return;
      }
      if (mode === "add") { press = { p, snap: chain ? { pt: chain.pt, par: chain.par } : snapAt(sc, m, p, Wi) }; return; }
      if (!m) return;      // edit: a joint, else a bone's body
      const { def } = posedWorld(sc, m), rest = (b: FBone, which: "h" | "t") => affApply(W, b[which][0], b[which][1]);
      for (const b of def.bones) for (const which of ["t", "h"] as const) if (near(rest(b, which), p)) { BE().set({ sel: b.id }); drag = { base: sc, id: m.id, bone: b.id, what: which, p0: affApply(Wi, p.wx, p.wy) as [number, number], bones0: def.bones }; return; }
      let best: FBone | null = null, bd = 8 / p.zoom; for (const b of def.bones) { const d = segD(p, rest(b, "h"), rest(b, "t")); if (d < bd) { bd = d; best = b; } }
      BE().set({ sel: best?.id ?? null }); if (best) drag = { base: sc, id: m.id, bone: best.id, what: "body", p0: affApply(Wi, p.wx, p.wy) as [number, number], bones0: def.bones };
      else { const t = pickTarget(p); if (t && t !== target) chain = null; }
    },
    move(p) {
      hover = p; if (!drag || !p.buttons) { repaint(); return; }
      const d = drag, sc = d.base, target = fbTarget(sc)!, Wi = affInv(worldAff(sc, sc.nodes[target])), q = affApply(Wi, p.wx, p.wy), dx = q[0] - d.p0[0], dy = q[1] - d.p0[1];
      const b0 = d.bones0.find((b) => b.id === d.bone)!, out = d.bones0.map((b) => ({ ...b, h: [...b.h] as [number, number], t: [...b.t] as [number, number] }));
      const mv = (b: FBone, which: "h" | "t") => { b[which] = [b0[which][0] + dx, b0[which][1] + dy]; };
      const me = out.find((b) => b.id === d.bone)!;
      if (d.what !== "t") mv(me, "h"); if (d.what !== "h") mv(me, "t");
      for (const c of out) { const c0 = d.bones0.find((x) => x.id === c.id)!; if (c.par === d.bone && connected(c0, b0) && d.what !== "h") { c.h = [...me.t] as [number, number]; } }      // children stay on the tip
      if (d.what !== "t") { const P = out.find((b) => b.id === me.par), P0 = d.bones0.find((b) => b.id === me.par); if (P && P0 && connected(b0, P0)) P.t = [...me.h] as [number, number]; }      // ... and the parent's tip on the head
      S().preview(writeBones(sc, d.id, out));
    },
    up(p) {
      if (drag) { S().commitFrom(drag.base, "Edit bone"); drag = null; return; }
      if (!press) return; const pr = press; press = null;
      const sc = S().doc.scene, target = fbTarget(sc); if (!target) return; const Wi = affInv(worldAff(sc, sc.nodes[target])), to = affApply(Wi, p.wx, p.wy) as [number, number];
      if (Math.hypot(p.wx - pr.p.wx, p.wy - pr.p.wy) * p.zoom > 6) { const id = addBone(pr.snap, to); chain = id ? { pt: to, par: id } : null; return; }      // press-drag: one bone, the chain goes on from its tip
      if (!chain) { chain = pr.snap; repaint(); return; }      // the first click: where the chain starts
      const id = addBone(chain, to); chain = id ? { pt: to, par: id } : chain;
    },
    key(e) {
      const k = e.key.toLowerCase();
      if (k === "escape") { if (chain) { chain = null; repaint(); return true; } if (drag) { S().preview(drag.base); drag = null; return true; } return false; }
      if (k === "delete" || k === "backspace") { if (BE().sel) { boneOps.remove(); return true; } return false; }
      if (k === "b" && !e.ctrlKey) { BE().set({ mode: "add" }); return true; }
      return false;
    },
    overlay(x, px) {
      const sc = S().doc.scene, target = fbTarget(sc), m = fbMod(sc, target);
      if (!target) { if (hover) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("Bones: click an object (Ctrl = a part)", hover.wx + 12 * px, hover.wy); x.restore(); } return; }
      const W = worldAff(sc, sc.nodes[target]), B = targetBox(sc, target), c = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([a, b]) => affApply(W, a, b));
      x.save(); x.setLineDash([4 * px, 4 * px]); x.strokeStyle = "rgba(255,207,74,0.6)"; x.lineWidth = px; x.beginPath(); c.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.stroke(); x.setLineDash([]); x.restore();
      if (m) drawBones(x, px, sc, m, BE().sel, true);
      if (BE().mode === "add" && hover) {
        const from = chain?.pt ?? press?.snap.pt; if (from) { const a = affApply(W, from[0], from[1]); x.save(); x.strokeStyle = "#ffcf4a"; x.lineWidth = 2 * px; x.setLineDash([6 * px, 4 * px]); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(hover.wx, hover.wy); x.stroke(); x.restore(); }
      }
      const q0 = c[0]; x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(`Bones · ${BE().mode === "add" ? "Add bone: click, click... (Esc ends the chain)" : BE().mode === "pin" ? "Add pin: click (a pin again = remove)" : "Edit: drag a joint or a bone; Delete removes"}`, q0[0], q0[1] - 26 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag) S().preview(drag.base); drag = null; chain = null; press = null; },
  };
}

// ---------------- 🤸 the pose tool ----------------
export function bonePoseTool(): ToolHandler {
  let drag: null | { base: Scene; m: Modifier; bone: string; kind: "turn" | "move" | "stretch" | "ik"; p0: Ptr; v0: Record<string, number> } = null, last = 0;
  const pick = (sc: Scene, m: Modifier, p: Ptr) => { const { def, w } = posedWorld(sc, m); let best: FBone | null = null, bd = 9 / p.zoom, tip = false;
    for (const b of def.bones) { const q = w(b), d = segD(p, q.H, q.T); if (d < bd) { bd = d; best = b; tip = Math.hypot(p.wx - q.T[0], p.wy - q.T[1]) < Math.hypot(p.wx - q.H[0], p.wy - q.H[1]); } } return { b: best, tip };
  };
  return {
    down(p) {
      const sc = S().doc.scene; let target = fbTarget(sc), m = fbMod(sc, target);
      if (!target || !m) { target = pickTarget(p); m = fbMod(S().doc.scene, target); if (!m && target) S().say("Pose bones: this object has no bones yet - add them with the 🦴 Bones tool"); return; }
      const { b, tip } = pick(sc, m, p); if (!b) { const t = pickTarget(p); if (t !== target) return; return; }
      BE().set({ sel: b.id });
      const now = Date.now(); if (now - last < 300) { let s = sc; for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) if (Number(m.p[k + b.id] ?? (k === "s_" ? 1 : 0)) !== v) s = keyBone(s, m.id, k + b.id, S().frame, v); S().setScene(s, "Bone back to rest"); last = 0; return; }
      last = now;
      const kind = p.alt ? "move" : p.shift ? "stretch" : tip && BE().ik && b.par ? "ik" : "turn", def = fbDef(m.p), v0: Record<string, number> = {};
      for (const q of def.bones) for (const k of ["r_", "s_", "x_", "y_"]) v0[k + q.id] = Number(m.p[k + q.id] ?? (k === "s_" ? 1 : 0));
      drag = { base: sc, m, bone: b.id, kind, p0: p, v0 };
    },
    move(p) {
      if (!drag || !p.buttons) return;
      const d = drag, sc = d.base, f = S().frame, { W, Wi, def, P } = posedWorld(sc, d.m), b = def.bones.find((q) => q.id === d.bone)!, pose = P.get(b.id)!, H = affApply(W, pose.H[0], pose.H[1]);
      let s = sc; const key = (prop: string, v: number) => { s = keyBone(s, d.m.id, prop, f, Math.round(v * 1000) / 1000); };
      if (d.kind === "turn") { const a0 = Math.atan2(d.p0.wy - H[1], d.p0.wx - H[0]), a1 = Math.atan2(p.wy - H[1], p.wx - H[0]); key("r_" + b.id, d.v0["r_" + b.id] + ((a1 - a0) * 180) / Math.PI * Math.sign(W[0] * W[3] - W[1] * W[2] || 1)); }
      else if (d.kind === "move") { const a = affApply(Wi, d.p0.wx, d.p0.wy), c = affApply(Wi, p.wx, p.wy); key("x_" + b.id, d.v0["x_" + b.id] + c[0] - a[0]); key("y_" + b.id, d.v0["y_" + b.id] + c[1] - a[1]); }
      else if (d.kind === "stretch") { const L0 = Math.hypot(d.p0.wx - H[0], d.p0.wy - H[1]) || 1, L1 = Math.hypot(p.wx - H[0], p.wy - H[1]); key("s_" + b.id, Math.max(0.1, d.v0["s_" + b.id] * (L1 / L0))); }
      else {      // IK (CCD): the bone + up to 3 parents turn so its tip reaches the pointer
        const by = new Map(def.bones.map((q) => [q.id, q])), chainIds: string[] = []; let c: FBone | undefined = b; while (c && chainIds.length < 4) { chainIds.push(c.id); c = c.par ? by.get(c.par) : undefined; }
        const goal = affApply(Wi, p.wx, p.wy), vals: Record<string, number> = { ...d.v0 };
        for (let it = 0; it < 12; it++) for (const id of chainIds) {
          const pp = { ...d.m.p, ...vals }, Q = poseFb(def, pp), me = Q.get(id)!, end = Q.get(b.id)!.T;
          const a1 = Math.atan2(end[1] - me.H[1], end[0] - me.H[0]), a2 = Math.atan2(goal[1] - me.H[1], goal[0] - me.H[0]); let da = a2 - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          vals["r_" + id] += (da * 180) / Math.PI * 0.8;
        }
        for (const id of chainIds) key("r_" + id, vals["r_" + id]);
      }
      S().preview(s);
    },
    up() { if (drag) { S().commitFrom(drag.base, "Pose bone"); drag = null; } },
    key(e) { if (e.key === "Escape" && drag) { S().preview(drag.base); drag = null; return true; } return false; },
    overlay(x, px) {
      const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; drawBones(x, px, sc, m, BE().sel);
      const c = posedWorld(sc, m), first = c.def.bones[0]; if (!first) return; const q = c.w(first).H;
      x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a"; x.fillText(`Pose · frame ${S().frame} · drag = turn${BE().ik ? " (tip = IK)" : ""} · Alt = move · Shift = stretch · double-click = rest`, q[0], q[1] - 16 * px); x.restore();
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
const descendants = (bones: FBone[], id: string): string[] => { const out: string[] = []; const walk = (p: string) => { for (const b of bones) if (b.par === p) { out.push(b.id); walk(b.id); } }; walk(id); return out; };
export const boneOps = {
  remove() { opBones("Remove bone", (bones, sel) => { if (!sel) return null; BE().set({ sel: null }); return bones.filter((b) => b.id !== sel.id).map((b) => (b.par === sel.id ? { ...b, par: sel.par } : b)); }); },
  clear() { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; BE().set({ sel: null }); S().setScene({ ...sc, mods: (sc.mods ?? []).filter((q) => q.id !== m.id) }, "Clear all bones"); },
  // Mirror: a mirrored copy of the selected bone and everything below it (about the object's middle, left <-> right)
  mirror() { opBones("Mirror bones", (bones, sel, m, sc) => { if (!sel) return null; const B = targetBox(sc, m.targets[0]), cx = (B.x0 + B.x1) / 2, ids = [sel.id, ...descendants(bones, sel.id)], map = new Map(ids.map((id) => [id, uid()]));
    return [...bones, ...bones.filter((b) => map.has(b.id)).map((b) => ({ ...b, id: map.get(b.id)!, n: b.n + " (mirror)", par: b.par && map.has(b.par) ? map.get(b.par)! : b.id === sel.id ? b.par : b.par, h: [2 * cx - b.h[0], b.h[1]] as [number, number], t: [2 * cx - b.t[0], b.t[1]] as [number, number] }))]; }); },
  duplicate() { opBones("Duplicate bones", (bones, sel, m, sc) => { if (!sel) return null; const B = targetBox(sc, m.targets[0]), off = (B.x1 - B.x0) * 0.08, ids = [sel.id, ...descendants(bones, sel.id)], map = new Map(ids.map((id) => [id, uid()]));
    return [...bones, ...bones.filter((b) => map.has(b.id)).map((b) => ({ ...b, id: map.get(b.id)!, n: b.n + " copy", par: b.par && map.has(b.par) ? map.get(b.par)! : b.id === sel.id ? b.par : b.par, h: [b.h[0] + off, b.h[1] + off] as [number, number], t: [b.t[0] + off, b.t[1] + off] as [number, number] }))]; }); },
  // Break: the bone leaves its parent (it moves on its own)
  break() { opBones("Break bone", (bones, sel) => (sel ? bones.map((b) => (b.id === sel.id ? { ...b, par: null } : b)) : null)); },
  // Connect: the bone becomes the child of the bone whose tip is nearest its head (its head moves onto that tip)
  connect() { opBones("Connect bone", (bones, sel) => { if (!sel) return null; let best: FBone | null = null, bd = Infinity; const own = new Set([sel.id, ...descendants(bones, sel.id)]);
    for (const b of bones) { if (own.has(b.id)) continue; const d = Math.hypot(b.t[0] - sel.h[0], b.t[1] - sel.h[1]); if (d < bd) { bd = d; best = b; } } if (!best) return null;
    return bones.map((b) => (b.id === sel.id ? { ...b, par: best!.id, h: [...best!.t] as [number, number] } : b)); }); },
  // Insert: the selected bone cut in two (the second half its child)
  insert() { opBones("Insert bone", (bones, sel) => { if (!sel) return null; const mid: [number, number] = [(sel.h[0] + sel.t[0]) / 2, (sel.h[1] + sel.t[1]) / 2], nb: FBone = { id: uid(), n: sel.n + " b", par: sel.id, h: mid, t: [...sel.t] as [number, number] };
    return [...bones.map((b) => (b.id === sel.id ? { ...b, t: mid } : b.par === sel.id ? { ...b, par: nb.id } : b)), nb]; }); },
  // Reduce: the selected bone and its only child become one
  reduce() { opBones("Reduce bones", (bones, sel) => { if (!sel) return null; const kids = bones.filter((b) => b.par === sel.id); if (kids.length !== 1) { S().say("Reduce: the bone needs exactly one child"); return null; } const k = kids[0];
    return bones.filter((b) => b.id !== k.id).map((b) => (b.id === sel.id ? { ...b, t: [...k.t] as [number, number] } : b.par === k.id ? { ...b, par: sel.id } : b)); }); },
  // Align: the selected bone and its chain below put on one straight line (lengths kept)
  align() { opBones("Align bones", (bones, sel) => { if (!sel) return null; const chain: FBone[] = [sel]; let c = sel; for (;;) { const k = bones.filter((b) => b.par === c.id && connected(b, c)); if (k.length !== 1) break; chain.push(k[0]); c = k[0]; }
    const end = chain[chain.length - 1].t, a = Math.atan2(end[1] - sel.h[1], end[0] - sel.h[0]), out = new Map<string, FBone>(); let at: [number, number] = [...sel.h] as [number, number];
    for (const b of chain) { const L = Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]), t: [number, number] = [at[0] + Math.cos(a) * L, at[1] + Math.sin(a) * L]; out.set(b.id, { ...b, h: at, t }); at = t; }
    return bones.map((b) => out.get(b.id) ?? b); }); },
  rename(id: string, n: string) { opBones("Rename bone", (bones) => bones.map((b) => (b.id === id ? { ...b, n } : b))); },
  // the pose at the playhead back to rest (keys of every bone)
  restPose() { const sc = S().doc.scene, m = fbMod(sc, fbTarget(sc)); if (!m) return; let s = sc; for (const b of fbDef(m.p).bones) for (const [k, v] of [["r_", 0], ["s_", 1], ["x_", 0], ["y_", 0]] as const) s = keyBone(s, m.id, k + b.id, S().frame, v); S().setScene(s, "Rest pose (bones)"); },
};

// ---------------- the panels ----------------
const Num = ({ label, v, set, min, max, step = 1, cls }: { label: string; v: number; set: (v: number) => void; min: number; max: number; step?: number; cls?: string }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v * 100) / 100}</code></label>;
export function BonePanel({ pose = false }: { pose?: boolean }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), be = useBoneEd(), target = sel[0] && sc.nodes[sel[0]] ? sel[0] : null, m = fbMod(sc, target), def = m ? fbDef(m.p) : null;
  const edit = (patch: Partial<Modifier["p"]>, label: string, key?: string) => { if (m) S().setScene(setP(S().doc.scene, m.id, patch), label, key); };
  if (!target) return <div className="bone-panel"><h4>{pose ? "🤸 Pose bones" : "🦴 Free bones"}</h4><p className="dim">Click an object on the canvas (Ctrl+click = one part: a tail, the hair...). {pose ? "" : "Then click, click, click to draw a chain of bones over it; pins hold an area still."}</p></div>;
  return <div className="bone-panel">
    <h4><GuideButton id={pose ? "fb-pose" : "fb-tools"} />{pose ? "🤸 Pose bones" : "🦴 Free bones"} <span className="dim">· {sc.nodes[target].name}</span></h4>
    {!pose ? <Section id="fb-tools" title="Bone tools" defaultOpen>
      <div className="row fb-modes">{([["add", "＋ Add Bone (B)"], ["pin", "📍 Add Pin"], ["edit", "✥ Edit"]] as [BMode, string][]).map(([k, l]) => <button key={k} className={be.mode === k ? "on" : ""} data-bmode={k} onClick={() => BE().set({ mode: k })}>{l}</button>)}</div>
      <div className="row"><button onClick={boneOps.remove} disabled={!be.sel}>Remove</button><button onClick={boneOps.clear} disabled={!m}>Clear All</button><button onClick={boneOps.mirror} disabled={!be.sel}>Mirror</button><button onClick={boneOps.duplicate} disabled={!be.sel}>Duplicate</button></div>
      <div className="row"><button onClick={boneOps.break} disabled={!be.sel}>Break</button><button onClick={boneOps.connect} disabled={!be.sel}>Connect</button><button onClick={boneOps.insert} disabled={!be.sel}>Insert</button><button onClick={boneOps.reduce} disabled={!be.sel}>Reduce</button><button onClick={boneOps.align} disabled={!be.sel}>Align</button></div>
      {m ? <Num label="Smoothness" v={Number(m.p.soft ?? 0.5)} min={0} max={1} step={0.01} cls="fb-soft" set={(v) => edit({ soft: v }, "Smooth bending", "fbsoft")} /> : null}
      <p className="dim">{def ? `${def.bones.length} bones · ${def.pins.length} pins` : "No bones yet"}</p>
    </Section> : <Section id="fb-pose" title="Pose" defaultOpen>
      <label className="prop chk" title="Dragging the tip of a bone that has parents turns the whole chain to reach (IK)"><input type="checkbox" checked={be.ik} onChange={(e) => BE().set({ ik: e.target.checked })} /><span>IK: drag a tip = the chain reaches</span></label>
      <div className="row"><button onClick={boneOps.restPose} disabled={!m}>Rest pose (key)</button></div>
      <p className="dim">Each change is a key at the playhead (the bone's rows are under the modifier in the timeline). Drag = turn · Alt = move · Shift = stretch / squash · double-click = rest.</p>
    </Section>}
    {def?.bones.length ? <Section id="fb-list" title="Bones" defaultOpen={!pose}>
      {boneOrder(def.bones).map((b) => { let d = 0, q: FBone | undefined = b; while (q?.par && d < 20) { d++; q = def.bones.find((x) => x.id === q!.par); }
        return <div key={b.id} className={"row fb-bone" + (be.sel === b.id ? " on" : "")} style={{ paddingLeft: d * 10 }} onClick={() => BE().set({ sel: b.id })}><span>🦴</span><input value={b.n} onChange={(e) => boneOps.rename(b.id, e.target.value)} />{springGroups(m!.p).some((g) => g.bones.includes(b.id)) ? <span title="spring bone">〰</span> : null}</div>; })}
    </Section> : null}
    {m && def?.bones.length ? <SpringPanel m={m} /> : null}
    <Section id="fb-display" title="Bone display">
      <label className="prop"><span>Colour</span><input type="color" value={be.color} onChange={(e) => BE().set({ color: e.target.value })} /></label>
      <Num label="Size" v={be.size} min={0.4} max={3} step={0.1} set={(v) => BE().set({ size: v })} />
      <Num label="Opacity" v={be.opacity} min={0.1} max={1} step={0.05} set={(v) => BE().set({ opacity: v })} />
    </Section>
  </div>;
}
// Spring (Cartoon Animator's Spring editor): groups of spring bones with a preset and every setting
function SpringPanel({ m }: { m: Modifier }) {
  const be = useBoneEd(), groups = springGroups(m.p), def = fbDef(m.p);
  const write = (gs: SpringGroup[], label: string, key?: string) => S().setScene(setP(S().doc.scene, m.id, { spr: JSON.stringify(gs) }), label, key);
  const setG = (id: string, patch: Partial<SpringGroup>, label: string, key?: string) => write(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)), label, key);
  const newGroup = () => { const start = be.sel ?? boneOrder(def.bones)[0]?.id; if (!start) return; const ids = [start, ...descendants(def.bones, start)].filter((id) => !groups.some((g) => g.bones.includes(id)));
    if (!ids.length) { S().say("Those bones are in a spring group already"); return; } write([...groups, { id: "g" + Date.now().toString(36), name: "Spring " + (groups.length + 1), bones: ids, preset: "default", ...springOf("default") }], "New spring group"); };
  return <Section id="fb-spring" title={`Spring (${groups.length} group${groups.length === 1 ? "" : "s"})`} defaultOpen>
    <label className="prop chk"><input className="spr-on" type="checkbox" checked={m.p.sprOn !== false} onChange={(e) => S().setScene(setP(S().doc.scene, m.id, { sprOn: e.target.checked }), "Spring on / off")} /><span>Spring on (Play to see it react)</span></label>
    <button className="spr-new" onClick={newGroup}>+ Spring group from {be.sel ? "the selected bone + its chain" : "the first chain"}</button>
    {groups.map((g) => <div key={g.id} className="spr-group">
      <div className="row"><input value={g.name} onChange={(e) => setG(g.id, { name: e.target.value }, "Rename spring group", "sprn" + g.id)} /><button className="mini" onClick={() => write(groups.filter((q) => q.id !== g.id), "Delete spring group")}>✕</button></div>
      <div className="dim">{g.bones.map((id) => def.bones.find((b) => b.id === id)?.n ?? "?").join(", ")}</div>
      <div className="spr-presets">{SPRING_PRESETS.map((pr) => <button key={pr.id} className={g.preset === pr.id ? "on" : ""} data-spr={pr.id} title={pr.note} onClick={() => setG(g.id, { preset: pr.id, ...pr.s }, "Spring preset " + pr.name)}>{pr.name}</button>)}</div>
      <Num label="Bounciness" v={g.bounce} min={0} max={100} cls="spr-bounce" set={(v) => setG(g.id, { bounce: v, preset: undefined }, "Spring bounciness", "sprb" + g.id)} />
      <Num label="Speed" v={g.speed} min={0} max={100} set={(v) => setG(g.id, { speed: v, preset: undefined }, "Spring speed", "sprs" + g.id)} />
      <Num label="Gravity" v={g.gravity} min={-100} max={100} set={(v) => setG(g.id, { gravity: v, preset: undefined }, "Spring gravity", "sprg" + g.id)} />
      <Num label="CW limit °" v={g.cw} min={0} max={180} set={(v) => setG(g.id, { cw: v, preset: undefined }, "Spring limit", "sprcw" + g.id)} />
      <Num label="CCW limit °" v={g.ccw} min={0} max={180} set={(v) => setG(g.id, { ccw: v, preset: undefined }, "Spring limit", "sprccw" + g.id)} />
      <Num label="Stretch %" v={g.stretch} min={0} max={100} set={(v) => setG(g.id, { stretch: v, preset: undefined }, "Spring stretch", "sprst" + g.id)} />
      <Num label="Squash %" v={g.squash} min={0} max={100} set={(v) => setG(g.id, { squash: v, preset: undefined }, "Spring squash", "sprsq" + g.id)} />
      <label className="prop chk" title="Translate: the bones may also move (not only turn) - loose pieces, jelly"><input type="checkbox" checked={g.translate} onChange={(e) => setG(g.id, { translate: e.target.checked }, "Spring translate")} /><span>Translate</span></label>
      {be.sel ? <div className="row"><button className="mini" disabled={g.bones.includes(be.sel)} onClick={() => setG(g.id, { bones: [...g.bones, be.sel!] }, "Add bone to spring")}>+ selected bone</button><button className="mini" disabled={!g.bones.includes(be.sel)} onClick={() => setG(g.id, { bones: g.bones.filter((x) => x !== be.sel) }, "Remove bone from spring")}>− selected bone</button></div> : null}
    </div>)}
  </Section>;
}
