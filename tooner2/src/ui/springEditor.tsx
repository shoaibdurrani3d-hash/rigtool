// 🌀 Spring Editor (Animate; owner 2026-12-09: "exactly as Cartoon Animator's Spring Editor, with Spring templates and a null object -
// drag it and see live what it does to the bones"). Its own tool: it targets the bones made in the 🦴 Bone Editor.
// Groups: + / − (each a colour), the bones of a group listed under it; Assign to Group / Remove from Group (Include Child Bones = the
// selected bone and every bone below it). Presets: Default, Rubbery, Smooth, Fast, Slow, Stiff, Weighted, Light, Stretchy, Squashy.
// Property (the selected group): Bounciness, Speed, Gravity, Limit Angle (clockwise / counterclockwise), Translate -> Stretch / Squash;
// save / load / copy / paste the setting. Body + Preview: drag the object (or its Null) and the springs react live; ● Record keys that
// drag at the playhead (play it back on the timeline). Templates: 14 ready spring rigs; "Use my art" puts your drawing in one.
// Canvas: click a bone = select it (bones in their group's colour, the selected one blue), click art = pick the object.
// P3 step 4 (approved mockup p3_mock "Springs by drag & drop"): drag a preset onto a bone = that bone's chain gets its own group with the
// preset; drag a bone (canvas or Layer Manager row) onto a group = assign it, onto "a new group" / a preset = a new group; 🌀 on the bone's
// toolbar = the same in one click. The templates moved to the 📚 Spring Library window (with 14 samples), dragged onto the canvas.
// P4 (CTA plan): spring on / off keys (◆ Off / On from here, the 🌀 Spring on / off timeline row: hold keys of p.sprOn - off eases the
// bones back onto their keyed pose, on starts a fresh spring); Preview: drag a bone (the root bone shakes its chain) or the art.
import { openSpring } from "./springPart";
import { charOf as rigCharOf } from "../core/rig";
import { create } from "zustand";
import { useEffect } from "react";
import type { GroupNode, Id, Scene, SceneNode } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { targetBox } from "../core/deform";
import { GROUP_COLORS, LIVE_SPRING, SPRING_PRESETS, bakeSprings, isBaked, sprKeyed, sprOnV, unbakeSprings, charOf, fbDef, isBoneChar, springGroups, springOf, springStepper, type FBone, type SpringGroup, type SpringSet } from "../core/freeBones";
import { SPRING_TEMPLATES, addSpringTemplate } from "../core/springTemplates";
import { groupNodes, updateNodes, uid } from "../core/doc";
import { MODK, removeKeys, rootOf, setKey, writeVal } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { GuideButton } from "./guideView";
import { descendants, drawBones, fbMod, fbTarget, isNull, posedWorld, registerBoneAction, segD, selectBone, setP, unNull, useBoneEd } from "./boneEditor";
import { dragStart, onDragDrop, type DropAt } from "./dragDrop";
import { wm } from "./editorWindows";

interface SpringEd { preview: boolean; rec: boolean; base: Scene | null; gsel: string | null; incChild: boolean; clip: SpringSet | null; open: Record<string, boolean>; mine: { name: string; s: SpringSet }[]; set: (p: Partial<SpringEd>) => void }
const MINE_KEY = "tooner2.springSettings";
const loadMine = (): { name: string; s: SpringSet }[] => { try { return JSON.parse(localStorage.getItem(MINE_KEY) || "[]"); } catch { return []; } };
export const useSpringEd = create<SpringEd>((set) => ({ preview: false, rec: false, base: null, gsel: null, incChild: true, clip: null, open: { groups: true, presets: true, prop: true, tpl: true }, mine: loadMine(), set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), SE = () => useSpringEd.getState(), BE = () => useBoneEd.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();

// ---------------- what the editor works on ----------------
// the selection (a Null = what it holds); a group without bones of its own = the first thing inside it that has some
export function springTarget(sc: Scene): Id | null {
  const id0 = S().selection[0]; if (!id0 || !sc.nodes[id0]) return null; const id = unNull(sc, id0);
  if (fbMod(sc, id)) return id;
  const ch = charOf(sc, id); if (ch && fbMod(sc, ch)) return ch;      // P2: a layer of a bone character = the character's bones
  const walk = (q: Id): Id | null => { const n = sc.nodes[q]; if (!n || n.kind !== "group") return null; for (const c of n.children) { if (fbMod(sc, c)) return c; const r = walk(c); if (r) return r; } return null; };
  return walk(id) ?? id;
}
// the driver: the Null holding the target if there is one, else the target itself (what Preview drags)
export const driverOf = (sc: Scene, target: Id): Id => { const par = sc.nodes[target]?.parent; return par && isNull(sc, par) ? par : target; };
const groupsOf = (m: Modifier | null) => (m ? springGroups(m.p) : []);
// change the groups: in Preview the change goes on the scene kept to come back to as well (no undo step while you try things)
function writeGroups(m: Modifier, groups: SpringGroup[], label: string, key?: string) {
  const v = JSON.stringify(groups), se = SE();
  if (se.preview) { pvDirty = true; S().preview(setP(S().doc.scene, m.id, { spr: v })); return; }      // in Preview: shown now, one undo step when Preview ends
  S().setScene(setP(S().doc.scene, m.id, { spr: v }), label, key);
}
const curMod = () => { const sc = S().doc.scene, t = springTarget(sc); return t ? fbMod(sc, t) : null; };

// P4 spring on / off keys (CTA): hold keys of p.sprOn on the bones modifier; the first one also keys frame 0 with the state before it
const SPK = "p.sprOn";
export function sprKeys(sc: Scene, m: Modifier | null): { f: number; on: boolean }[] { return m ? (sc.anim?.tracks[MODK + m.id]?.[SPK] ?? []).map((k) => ({ f: k.f, on: sprOnV(k.v) })) : []; }
export const springOps = {
  // ◆ Off / On from here: a key at the playhead (and, the first time, frame 0 keeps what it was)
  keyOn(on: boolean) { const m = curMod(); if (!m) return; let sc = S().doc.scene; const f = S().frame, id = MODK + m.id;
    if (!sprKeyed(sc, m) && f > 0) sc = setKey(sc, id, SPK, 0, sprOnV(m.p.sprOn) ? 1 : 0);
    sc = writeVal(setKey(sc, id, SPK, f, on ? 1 : 0), id, SPK, on ? 1 : 0); S().setScene(sc, on ? "Spring on key" : "Spring off key"); S().say(`Springs ${on ? "on" : "off"} from frame ${f}`); },
  // the Springs on box: keyed = a key at the playhead; else on / off for the whole animation
  setOn(on: boolean) { const m = curMod(); if (!m) return; if (sprKeyed(S().doc.scene, m)) { springOps.keyOn(on); return; } S().setScene(setP(S().doc.scene, m.id, { sprOn: on }), "Springs on / off"); },
  // 🔥 Bake (owner 2026-12-11): the springs' motion into bone keys (one per frame), springs off; ↩ Unbake gives the live springs back
  bake() { const m = curMod(); if (!m) return; if (SE().preview) setPreview(false); const s2 = bakeSprings(S().doc.scene, m.id); if (s2 === S().doc.scene) { S().say("Nothing to bake: no spring group moves"); return; }
    S().setScene(s2, "Bake springs"); S().say(`Baked: the springs are bone keys now (frames 0-${S().doc.scene.anim?.frames ?? 0}) - edit any frame on the timeline; ↩ Unbake brings the live springs back`); },
  unbake() { const m = curMod(); if (!m) return; S().setScene(unbakeSprings(S().doc.scene, m.id), "Unbake springs"); S().say("Unbaked: the live springs are back (the baked keys are gone)"); },
  delKey(f: number) { const m = curMod(); if (!m) return; S().setScene(removeKeys(S().doc.scene, [{ id: MODK + m.id, p: SPK, f }]), "Delete spring key"); },
  addGroup() { const m = curMod(); if (!m) { S().say("No bones on this object - add them in the 🦴 Bone Editor first"); return; } const gs = groupsOf(m), used = new Set(gs.map((g) => g.color));
    const g: SpringGroup = { id: "g" + uid("").slice(-6), name: gs.length ? "Group " + (gs.length + 1) : "Default", bones: [], preset: "default", color: GROUP_COLORS.find((c) => !used.has(c)) ?? GROUP_COLORS[gs.length % GROUP_COLORS.length], ...springOf("default") };
    writeGroups(m, [...gs, g], "Add spring group"); SE().set({ gsel: g.id }); },
  removeGroup() { const m = curMod(), id = SE().gsel; if (!m || !id) return; writeGroups(m, groupsOf(m).filter((g) => g.id !== id), "Remove spring group"); SE().set({ gsel: null }); },
  // Assign to Group: the selected bone (+ its children) into the selected group (out of any other); no group yet = a red "Default" one
  assign() { const m = curMod(), sel = BE().sel; if (!m || !sel) { S().say("Select a bone first (click it on the canvas or in the list)"); return; }
    let gs = groupsOf(m), gid = SE().gsel && gs.some((g) => g.id === SE().gsel) ? SE().gsel! : gs[0]?.id;
    if (!gid) { const g: SpringGroup = { id: "g" + uid("").slice(-6), name: "Default", bones: [], preset: "default", color: GROUP_COLORS[0], ...springOf("default") }; gs = [g]; gid = g.id; }
    const ids = new Set([sel, ...(SE().incChild ? descendants(fbDef(m.p).bones, sel) : [])]);
    writeGroups(m, gs.map((g) => ({ ...g, bones: g.id === gid ? [...g.bones.filter((b) => !ids.has(b)), ...ids] : g.bones.filter((b) => !ids.has(b)) })), "Assign to spring group"); SE().set({ gsel: gid }); },
  unassign() { const m = curMod(), sel = BE().sel; if (!m || !sel) return; const ids = new Set([sel, ...(SE().incChild ? descendants(fbDef(m.p).bones, sel) : [])]);
    writeGroups(m, groupsOf(m).map((g) => ({ ...g, bones: g.bones.filter((b) => !ids.has(b)) })), "Remove from spring group"); },
  setGroup(patch: Partial<SpringGroup>, label = "Spring setting", key?: string) { const m = curMod(), id = SE().gsel ?? groupsOf(m)[0]?.id; if (!m || !id) return; writeGroups(m, groupsOf(m).map((g) => (g.id === id ? { ...g, ...patch } : g)), label, key); },
  preset(pid: string) { springOps.setGroup({ ...springOf(pid), preset: pid }, "Spring preset"); },
  // a Null: an empty group holding the object, at its middle - drag it and the object goes along (its springs react)
  addNull() { const sc = S().doc.scene, id0 = S().selection[0]; if (!id0 || !sc.nodes[id0]) { S().say("Select an object first"); return; } if (isNull(sc, id0) || isNull(sc, sc.nodes[id0].parent)) { S().say("It already has a Null"); return; }
    const id = id0, B = targetBox(sc, id), W = worldAff(sc, sc.nodes[id], false), c = affApply(W, (B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2);
    const r = groupNodes(sc, [id], sc.nodes[id].name + " · Null"); if (!r.id) return;
    const g = r.scene.nodes[r.id] as GroupNode, Pi = affInv(g.parent ? worldAff(r.scene, r.scene.nodes[g.parent], false) : [1, 0, 0, 1, 0, 0]), q = affApply(Pi, c[0], c[1]);
    let s = updateNodes(r.scene, [r.id], (n) => ({ ...n, t: { ...n.t, x: q[0], y: q[1] }, extra: { ...(n.extra ?? {}), null: true } }) as SceneNode);
    s = updateNodes(s, [id], (n) => ({ ...n, t: { ...n.t, x: n.t.x - q[0], y: n.t.y - q[1] } }) as SceneNode);
    S().setScene(s, "Add Null"); S().select([r.id]); },
  addTemplate(i: number) { const sc = S().doc.scene, t = SPRING_TEMPLATES[i], n = Object.values(sc.nodes).filter((q) => q.extra && (q.extra as { springTemplate?: string }).springTemplate).length;
    const r = addSpringTemplate(sc, t, sc.frame.w / 2 + ((n % 4) - 1.5) * 380, sc.frame.h / 2 + (Math.floor(n / 4) % 2) * 300 - 80, 1.5);
    S().setScene(r.scene, "Spring template " + t.name); S().select([r.id]); BE().set({ sel: null }); SE().set({ gsel: springGroups(fbMod(r.scene, r.id)!.p)[0]?.id ?? null }); },
  // Use my art: the other selected drawing goes into the template (fitted to it), the template's own sprite is hidden
  useArt() { const sc = S().doc.scene, sel = S().selection, tpl = sel.map((id) => unNull(sc, id)).find((id) => (sc.nodes[id]?.extra as { springTemplate?: string } | undefined)?.springTemplate), art = sel.find((id) => unNull(sc, id) !== tpl);
    if (!tpl || !art) { S().say("Select the template and your drawing (Shift+click both)"); return; }
    const T = sc.nodes[tpl] as GroupNode, sprite = T.children.find((c) => (sc.nodes[c]?.extra as { springSprite?: boolean } | undefined)?.springSprite);
    const Bt = targetBox(sc, tpl), Ba = targetBox(sc, art), Wa = worldAff(sc, sc.nodes[art], false), Wt = worldAff(sc, T, false), k = Math.min((Bt.x1 - Bt.x0) / (Ba.x1 - Ba.x0 || 1), (Bt.y1 - Bt.y0) / (Ba.y1 - Ba.y0 || 1));
    // the art's matrix in the template's space, scaled to fit and centred on the template
    const A = affMul(affInv(Wt), Wa), sA = Math.hypot(A[0], A[1]) || 1, kk = k / sA, ac = affApply(A, (Ba.x0 + Ba.x1) / 2, (Ba.y0 + Ba.y1) / 2);
    const M = affMul([kk, 0, 0, kk, (Bt.x0 + Bt.x1) / 2 - kk * ac[0], (Bt.y0 + Bt.y1) / 2 - kk * ac[1]], A), msx = Math.hypot(M[0], M[1]) || 1;
    const t = { x: M[4], y: M[5], rot: (Math.atan2(M[1], M[0]) * 180) / Math.PI, sx: msx, sy: (M[0] * M[3] - M[1] * M[2]) / msx };
    const nodes = { ...sc.nodes }, n = sc.nodes[art], op = n.parent;
    if (op && nodes[op]?.kind === "group") nodes[op] = { ...(nodes[op] as GroupNode), children: (nodes[op] as GroupNode).children.filter((c) => c !== art) };
    nodes[art] = { ...n, parent: tpl, t } as SceneNode;
    nodes[tpl] = { ...T, children: [...T.children, art] };
    if (sprite) nodes[sprite] = { ...nodes[sprite], visible: false };
    S().setScene({ ...sc, nodes, root: sc.root.filter((id) => id !== art) }, "Use my art in the template"); S().select([tpl]); },
};

// ---------------- P3 step 4: springs by drag & drop ----------------
const presetName = (pid: string) => SPRING_PRESETS.find((q) => q.id === pid)?.name ?? pid;
const PRESET_NAMES = new Set(["Default", ...SPRING_PRESETS.map((q) => q.name)]);
// the bone under a point, on any object with bones (not only the selected one)
export function boneAt(sc: Scene, wx: number, wy: number, zoom: number): { target: Id; bone: FBone; bones: FBone[] } | null {
  let best: { target: Id; bone: FBone; bones: FBone[] } | null = null, bd = 12 / zoom;
  for (const m of sc.mods ?? []) { const t = m.targets[0], n = sc.nodes[t]; if (m.type !== "bones" || !n || n.visible === false) continue;
    const { def, w } = posedWorld(sc, m); for (const b of def.bones) { const q = w(b), dd = segD({ wx, wy } as Ptr, q.H, q.T); if (dd < bd) { bd = dd; best = { target: t, bone: b, bones: def.bones }; } } }
  return best;
}
const chainIds = (bones: FBone[], id: string) => [id, ...(SE().incChild ? descendants(bones, id) : [])];      // Include Child Bones (CTA) = the bone and every bone below it
// bones into a group (gid null = a new group; preset = the group takes it). The same chain again = its group takes the new preset;
// groups the move left empty go (no clutter from trying presets)
function regroup(target: Id, ids: string[], gid: string | null, preset?: string, label = "Spring group"): string | null {
  const sc = S().doc.scene, m = fbMod(sc, target); if (!m) return null; const want = new Set(ids);
  let gs = groupsOf(m); const had = new Set(gs.filter((g) => g.bones.length).map((g) => g.id));
  if (gid && !gs.some((g) => g.id === gid)) { S().say("That group belongs to another object"); return null; }
  if (!gid && preset) gid = gs.find((g) => g.bones.length === want.size && g.bones.every((b) => want.has(b)))?.id ?? null;
  const uniq = (base: string, skip?: string) => { const names = new Set(gs.filter((g) => g.id !== skip).map((g) => g.name)); let n = base, k = 2; while (names.has(n)) n = `${base} ${k++}`; return n; };
  if (!gid) { const used = new Set(gs.map((g) => g.color)), pid = preset ?? "default";
    const g: SpringGroup = { id: "g" + uid("").slice(-6), name: uniq(preset ? presetName(pid) : gs.length ? "Group " + (gs.length + 1) : "Default"), bones: [], preset: pid, color: GROUP_COLORS.find((c) => !used.has(c)) ?? GROUP_COLORS[gs.length % GROUP_COLORS.length], ...springOf(pid) };
    gs = [...gs, g]; gid = g.id; }
  const to = gid;
  gs = gs.map((g) => g.id === to ? { ...g, bones: [...g.bones.filter((b) => !want.has(b)), ...ids], ...(preset ? { ...springOf(preset), preset, name: PRESET_NAMES.has(g.name.replace(/ \d+$/, "")) ? uniq(presetName(preset), g.id) : g.name } : {}) } : { ...g, bones: g.bones.filter((b) => !want.has(b)) });
  gs = gs.filter((g) => g.id === to || g.bones.length || !had.has(g.id));
  writeGroups(m, gs, label); SE().set({ gsel: to }); return to;
}
// show what was changed: the object in the Spring Editor, the bone selected
function showBone(target: Id, bone: string) { const sc = S().doc.scene; if (isBoneChar(sc.nodes[target])) selectBone(sc, target, bone); else { if (springTarget(sc) !== target) S().select([target]); BE().set({ sel: bone }); } }
let lastPreset = "default";
export function springChain(target: Id, bone: string, pid: string) {
  const m = fbMod(S().doc.scene, target); if (!m) return; const bones = fbDef(m.p).bones, b = bones.find((q) => q.id === bone); if (!b) return; lastPreset = pid;
  const ids = chainIds(bones, bone); if (regroup(target, ids, null, pid, `Spring: ${presetName(pid)} on ${b.n}`)) { showBone(target, bone); S().say(`${b.n}${ids.length > 1 ? ` and the ${ids.length - 1} bone${ids.length > 2 ? "s" : ""} below it` : ""}: ${presetName(pid)} spring`); }
}
// a preset clicked: the selected group takes it (CTA); no group yet but a bone selected = that bone's chain gets it
function presetClick(pid: string) {
  const sc = S().doc.scene, t = springTarget(sc), m = t ? fbMod(sc, t) : null, gs = groupsOf(m), sel = BE().sel;
  if (gs.length) { springOps.preset(pid); lastPreset = pid; return; }
  if (t && m && sel && fbDef(m.p).bones.some((b) => b.id === sel)) { springChain(t, sel, pid); return; }
  S().say("Drag the preset onto a bone on the canvas");
}
const zoneOf = (a: DropAt) => { const el = a.el?.closest("[data-drop]") as HTMLElement | null; return el ? { kind: el.dataset.drop ?? "", id: el.dataset.gid ?? el.dataset.spr ?? "" } : null; };
const gname = (gid: string) => groupsOf(curMod()).find((g) => g.id === gid)?.name ?? "the group";
const bonesOf = (target: Id) => { const m = fbMod(S().doc.scene, target); return m ? fbDef(m.p).bones : []; };
onDragDrop({
  hover(d, a) {
    if (d.kind !== "preset" && d.kind !== "bone") return null; const z = zoneOf(a);
    if (d.kind === "preset") {
      if (z?.kind === "group") return `→ "${gname(z.id)}" becomes ${presetName(d.id)}`;
      if (z?.kind === "newgroup") return `→ a new ${presetName(d.id)} group`;
      if (!a.canvas) return null; const h = boneAt(S().doc.scene, a.wx, a.wy, a.zoom); if (!h) return "drop it on a bone";
      const n = chainIds(h.bones, h.bone.id).length - 1; return `→ ${h.bone.n}${n ? ` + ${n} below` : ""}: its own ${presetName(d.id)} group`;
    }
    if (z?.kind === "group") return `→ into "${gname(z.id)}"`;
    if (z?.kind === "newgroup") return "→ a new group";
    if (z?.kind === "preset") return `→ a new ${presetName(z.id)} group`;
    return null;
  },
  drop(d, a) {
    if (d.kind !== "preset" && d.kind !== "bone") return false; const z = zoneOf(a);
    if (SE().preview) setPreview(false);
    if (d.kind === "preset") {
      if (z?.kind === "group") { SE().set({ gsel: z.id }); springOps.preset(d.id); lastPreset = d.id; return true; }
      if (z?.kind === "newgroup") { const t = springTarget(S().doc.scene); if (t) regroup(t, [], null, d.id, "New spring group"); return true; }
      if (!a.canvas) return false; const h = boneAt(S().doc.scene, a.wx, a.wy, a.zoom); if (!h) { S().say("Drop the preset on a bone"); return true; }
      springChain(h.target, h.bone.id, d.id); return true;
    }
    const bones = bonesOf(d.target); if (!bones.some((b) => b.id === d.bone)) return false; const ids = chainIds(bones, d.bone);
    if (z?.kind === "group") { if (regroup(d.target, ids, z.id, undefined, "Assign to spring group")) showBone(d.target, d.bone); return true; }
    if (z?.kind === "newgroup") { if (regroup(d.target, ids, null, undefined, "New spring group")) showBone(d.target, d.bone); return true; }
    if (z?.kind === "preset") { springChain(d.target, d.bone, z.id); return true; }
    return false;
  },
});
// 🌀 on the selected bone's toolbar / menu: its chain springs (its own group), the Spring Editor opens beside
registerBoneAction({ id: "spring", icon: "🌀", label: "Spring: this bone and the ones below it in their own group (or drag a preset onto the bone)", bar: true,
  run: () => { const sc = S().doc.scene, t = fbTarget(sc), sel = BE().sel; if (!t || !sel) return; springChain(t, sel, lastPreset); wm.open("spring", false); } });

// ---------------- Preview: drag it, the springs react live ----------------
// Preview moves only the driver: its transform before Preview is kept here and put back when Preview ends (owner 2026-12-09: never the
// whole scene back - other changes made meanwhile stay)
// P4 (CTA): a bone dragged in Preview (the root bone: its chain swings) moves by its x_ / y_ - those are kept here too and put back
const moved = new Map<Id, SceneNode["t"]>(), movedP = new Map<string, Record<string, Modifier["p"][string] | undefined>>(); let pvDirty = false;
const putBack = (sc: Scene): Scene => {
  let out = moved.size ? updateNodes(sc, [...moved.keys()].filter((id) => sc.nodes[id]), (n) => ({ ...n, t: { ...moved.get(n.id)! } }) as SceneNode) : sc;
  if (movedP.size) out = { ...out, mods: (out.mods ?? []).map((m) => { const o = movedP.get(m.id); if (!o) return m; const p = { ...m.p }; for (const [k, v] of Object.entries(o)) { if (v === undefined) delete p[k]; else p[k] = v; } return { ...m, p }; }) };
  return out;
};
const nv = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
let loop = 0, step: ReturnType<typeof springStepper> | null = null, stepKey = "", rec: { f0: number; t0: number; samples: [number, number, number][]; driver: Id; bone?: string; mid?: string } | null = null;
function tick() {
  loop = requestAnimationFrame(tick);
  const sc = S().doc.scene, target = springTarget(sc), m = target ? fbMod(sc, target) : null; if (!m || !target) return;
  const def = fbDef(m.p), groups = springGroups(m.p).filter((g) => g.bones.length), key = m.id + m.p.bones + m.p.spr, W = worldAff(sc, sc.nodes[target], false);
  if (!groups.length) { LIVE_SPRING.delete(m.id); return; }
  if (!step || key !== stepKey) { step = springStepper(def, groups); stepKey = key; for (let i = 0; i < 60; i++) step(W, m.p, true, 60); }
  LIVE_SPRING.set(m.id, step(W, m.p, false, 60));
  if (rec && (drag || bdrag)) { const fps = sc.anim?.fps ?? 24, f = rec.f0 + Math.round(((performance.now() - rec.t0) / 1000) * fps), n = sc.nodes[rec.driver], q = rec.bone ? (sc.mods ?? []).find((x) => x.id === rec!.mid)?.p : undefined;
    if (!rec.samples.length || rec.samples[rec.samples.length - 1][0] !== f) rec.samples.push(rec.bone ? [f, nv(q?.["x_" + rec.bone]), nv(q?.["y_" + rec.bone])] : [f, n.t.x, n.t.y]); }
  S().preview({ ...sc });      // a new scene object: the canvas draws the springs again
}
export function setPreview(on: boolean) {
  const se = SE();
  if (on && !se.preview) { SE().set({ preview: true, base: S().doc.scene }); step = null; cancelAnimationFrame(loop); loop = requestAnimationFrame(tick); return; }
  if (!on && se.preview) { cancelAnimationFrame(loop); loop = 0; step = null; LIVE_SPRING.clear(); drag = null; bdrag = null; rec = null; const b = se.base; SE().set({ preview: false, base: null, rec: false });
    S().preview(putBack(S().doc.scene)); if (pvDirty && b) S().commitFrom(b, "Spring settings"); moved.clear(); movedP.clear(); pvDirty = false; }
}
let drag: null | { driver: Id; p0: Ptr; t0: { x: number; y: number }; Pi: Aff } = null;
let bdrag: null | { bone: string; mid: string; p0: Ptr; x0: number; y0: number; Li: Aff } = null;      // P4: a bone dragged in Preview
useApp.subscribe((s, p) => { if (s.tool !== p.tool && p.tool === "spring" && SE().preview) setPreview(false); });      // P1: the window can stay open - Preview ends when the Spring tool is left

export function springTool(): ToolHandler {
  return {
    down(p) {
      const sc = S().doc.scene, target = springTarget(sc);
      if (SE().preview) {
        if (!target) return;
        // P4 (CTA): press on a bone = drag that bone (the root bone shakes its whole chain; the bones in spring groups swing behind it)
        const pm = fbMod(sc, target), dn = driverOf(sc, target), dc = dn !== target ? affApply(worldAff(sc, sc.nodes[dn], false), 0, 0) : null, onNull = !!dc && Math.hypot(p.wx - dc[0], p.wy - dc[1]) < 16 / p.zoom;      // the Null's crosshair wins
        if (pm && !onNull) { const { def, w } = posedWorld(sc, pm); let best: string | null = null, bd = 9 / p.zoom; for (const b of def.bones) { const q = w(b), dd = segD(p, q.H, q.T); if (dd < bd) { bd = dd; best = b.id; } }
          if (best) { const kx = "x_" + best, ky = "y_" + best, o = movedP.get(pm.id) ?? {}; if (!(kx in o)) { o[kx] = pm.p[kx]; o[ky] = pm.p[ky]; movedP.set(pm.id, o); }
            const Wi = affInv(worldAff(sc, sc.nodes[target], false)); bdrag = { bone: best, mid: pm.id, p0: p, x0: nv(pm.p[kx]), y0: nv(pm.p[ky]), Li: [Wi[0], Wi[1], Wi[2], Wi[3], 0, 0] }; BE().set({ sel: best });
            if (SE().rec) rec = { f0: S().frame, t0: performance.now(), samples: [], driver: target, bone: best, mid: pm.id };
            return; } }
        const d = driverOf(sc, target), n = sc.nodes[d], par = n.parent ? sc.nodes[n.parent] : null;
        if (!moved.has(d)) moved.set(d, { ...n.t });
        drag = { driver: d, p0: p, t0: { x: n.t.x, y: n.t.y }, Pi: affInv(par ? worldAff(sc, par, false) : [1, 0, 0, 1, 0, 0]) };
        if (SE().rec) rec = { f0: S().frame, t0: performance.now(), samples: [], driver: d };
        return;
      }
      const m = target ? fbMod(sc, target) : null;
      if (m) { const { def, w } = posedWorld(sc, m); let best: string | null = null, bd = 9 / p.zoom; for (const b of def.bones) { const q = w(b), dd = segD(p, q.H, q.T); if (dd < bd) { bd = dd; best = b.id; } }
        if (best) { BE().set({ sel: best }); const g = groupsOf(m).find((q) => q.bones.includes(best!)); if (g) SE().set({ gsel: g.id }); dragStart(null, { kind: "bone", target: target!, bone: best }, def.bones.find((b) => b.id === best)?.n ?? "Bone", "🦴"); return; } }
      const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) { S().select([]); return; }
      S().select([p.ctrl ? hit : rootOf(sc, hit)]); BE().set({ sel: null });
    },
    move(p) {
      if (bdrag && p.buttons) { const b = bdrag, v = affApply(b.Li, p.wx - b.p0.wx, p.wy - b.p0.wy); S().preview(setP(S().doc.scene, b.mid, { ["x_" + b.bone]: Math.round((b.x0 + v[0]) * 100) / 100, ["y_" + b.bone]: Math.round((b.y0 + v[1]) * 100) / 100 })); return; }
      if (!drag || !p.buttons) { repaint(); return; }
      const d = drag, v = affApply([drag.Pi[0], drag.Pi[1], drag.Pi[2], drag.Pi[3], 0, 0], p.wx - d.p0.wx, p.wy - d.p0.wy);
      S().preview(updateNodes(S().doc.scene, [d.driver], (n) => ({ ...n, t: { ...n.t, x: d.t0.x + v[0], y: d.t0.y + v[1] } }) as SceneNode));
    },
    up() {
      if (bdrag) { const b = bdrag; bdrag = null;
        if (rec && rec.bone && SE().base) {      // ● Record with a bone: its moves become that bone's move keys from the playhead (one undo step)
          const r = rec; rec = null; const base = SE().base!; let s = putBack(S().doc.scene); const last = r.samples[r.samples.length - 1]?.[0] ?? r.f0, id = MODK + b.mid;
          for (const [f, x, y] of r.samples) { s = setKey(s, id, "p.x_" + b.bone, f, x); s = setKey(s, id, "p.y_" + b.bone, f, y); }
          if (s.anim && last > s.anim.frames) s = { ...s, anim: { ...s.anim, frames: last } };
          moved.clear(); movedP.clear(); pvDirty = false; SE().set({ base: s, rec: false }); S().preview(s); S().commitFrom(base, "Record bone drive"); S().say(`Recorded the bone's moves, frames ${r.f0}-${last}: play the timeline to see it`); }
        return; }
      if (!drag) return; drag = null;
      if (rec && SE().base) {      // ● Record: the drag becomes position keys of the driver from the playhead (one undo step)
        const r = rec; rec = null; const base = SE().base!; let s = putBack(S().doc.scene); const last = r.samples[r.samples.length - 1]?.[0] ?? r.f0;
        for (const [f, x, y] of r.samples) { s = setKey(s, r.driver, "t.x", f, Math.round(x * 100) / 100); s = setKey(s, r.driver, "t.y", f, Math.round(y * 100) / 100); }
        if (s.anim && last > s.anim.frames) s = { ...s, anim: { ...s.anim, frames: last } };
        moved.clear(); pvDirty = false; SE().set({ base: s, rec: false }); S().preview(s); S().commitFrom(base, "Record spring drive"); S().say(`Recorded frames ${r.f0}-${last}: play the timeline to see it`);
      }
    },
    key(e) { if ((e.key === "Delete" || e.key === "Backspace") && SE().gsel && !SE().preview) { springOps.removeGroup(); return true; } return false; },
    finish: () => { if (!SE().preview) return false; drag = null; bdrag = null; setPreview(false); S().say("Preview off"); return true; },      // owner 2026-12-10: right-click ends Preview
    overlay(x, px) {
      const sc = S().doc.scene, target = springTarget(sc), m = target ? fbMod(sc, target) : null; if (!target) return;
      const gs = groupsOf(m), col = (id: string) => gs.find((g) => g.bones.includes(id))?.color ?? "#9aa3b5";
      const d = driverOf(sc, target);
      if (d !== target) { const c = affApply(worldAff(sc, sc.nodes[d], false), 0, 0); x.save(); x.strokeStyle = "#ffcf4a"; x.lineWidth = 1.5 * px; x.beginPath(); x.arc(c[0], c[1], 9 * px, 0, Math.PI * 2); x.moveTo(c[0] - 15 * px, c[1]); x.lineTo(c[0] + 15 * px, c[1]); x.moveTo(c[0], c[1] - 15 * px); x.lineTo(c[0], c[1] + 15 * px); x.stroke(); x.font = `${11 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a"; x.fillText("Null", c[0] + 12 * px, c[1] - 10 * px); x.restore(); }      // the Null: a crosshair
      if (m) drawBones(x, px, sc, m, BE().sel, false, col);
      const W = worldAff(sc, sc.nodes[target], false), B = targetBox(sc, target), q0 = affApply(W, B.x0, B.y0);
      x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(!m ? "Spring Editor: this object has no bones - make them in the 🦴 Bone Editor (or drag a template from the 📚 Spring Library)" : SE().preview ? `Preview · drag a bone (the root bone shakes its chain) or the art (the whole object${d !== target ? ", by its Null" : ""}) - the springs react · right-click = off${SE().rec ? " · ● recording" : ""}` : "Spring · drag a preset onto a bone · drag a bone onto a group", q0[0], q0[1] - 28 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag && SE().base) { drag = null; } bdrag = null; },
  };
}

// ---------------- the panel (Cartoon Animator's layout) ----------------
const ICON: Record<string, string> = { default: "〰️", rubbery: "🪀", smooth: "🌊", fast: "⚡", slow: "🐢", stiff: "📏", weighted: "🏋️", light: "🪶", stretchy: "↕️", squashy: "🫓" };
const Slider = ({ label, v, min, max, set, cls, dis }: { label: string; v: number; min: number; max: number; set: (v: number) => void; cls: string; dis?: boolean }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={1} value={v} disabled={dis} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v)}</code></label>;
export function SpringPanel() {
  const sc = useApp((s) => s.doc.scene), selection = useApp((s) => s.selection), se = useSpringEd(), be = useBoneEd();
  useEffect(() => () => setPreview(false), []);      // leaving the tool ends Preview (the dragged object back where it was)
  const target = selection.length ? springTarget(sc) : null, m = target ? fbMod(sc, target) : null, def = m ? fbDef(m.p) : null, gs = groupsOf(m);
  useEffect(() => { if (se.preview && !m) setPreview(false); }, [m, se.preview]);      // the object deleted / deselected while previewing: Preview ends (its button would be gone)
  const frame = useApp((s) => s.frame), keys = sprKeys(sc, m), baked = !!m && isBaked(m.p);
  const g = gs.find((q) => q.id === se.gsel) ?? gs[0] ?? null, name = (id: string) => def?.bones.find((b) => b.id === id)?.n ?? id, open = (k: string) => SE().set({ open: { ...se.open, [k]: !se.open[k] } });
  const has = !!be.sel && !!def?.bones.some((b) => b.id === be.sel), set = (patch: Partial<SpringGroup>, key: string) => springOps.setGroup({ ...patch, preset: undefined }, "Spring setting", key);
  const bar = (k: string, label: string) => <button className="cta-bar" onClick={() => open(k)}><span>{se.open[k] ? "−" : "+"}</span>{label}</button>;
  return <div className="spring-panel cta-be">
    <h4><GuideButton id="spring-editor" />🌀 Spring Editor{target ? <span className="dim"> · {sc.nodes[target].name}</span> : null}</h4>
    {!target ? <p className="dim">Click an object that has bones (made in the 🦴 Bone Editor), or drag a template / sample in from the 📚 Spring Library.</p> : !m ? rigCharOf(sc, target) ? <><p className="dim">This is a part of a character: it has its bones already.</p><button className="mini" onClick={() => openSpring(false)}>🌀 Spring on this part or the whole body…</button></> : <p className="dim">This object has no bones yet: make them in the 🦴 Bone Editor first.</p> : null}
    {m ? <>
      {bar("groups", "Groups")}
      {se.open.groups ? <div className="spr-groups">
        <div className="row"><button className="spr-new" title="A new spring group" onClick={springOps.addGroup}>＋</button><button className="spr-del" disabled={!g} title="Remove the selected group (its bones stop springing)" onClick={springOps.removeGroup}>−</button></div>
        {gs.map((q) => <div key={q.id} className={"spr-group" + (g?.id === q.id ? " on" : "")} data-drop="group" data-gid={q.id} onClick={() => SE().set({ gsel: q.id })}>
          <div className="row"><input type="color" className="spr-color" value={q.color ?? GROUP_COLORS[0]} onClick={(e) => e.stopPropagation()} onChange={(e) => { SE().set({ gsel: q.id }); springOps.setGroup({ color: e.target.value }, "Group colour", "sprcol"); }} />
            <input className="spr-name" value={q.name} onChange={(e) => { SE().set({ gsel: q.id }); springOps.setGroup({ name: e.target.value }, "Rename group", "sprname"); }} /><span className="dim">{q.bones.length}</span></div>
          {q.bones.length ? <div className="spr-bones">{q.bones.map((b) => <div key={b} className={"spr-bone" + (be.sel === b ? " on" : "")} onPointerDown={(e) => target && dragStart(e, { kind: "bone", target, bone: b }, name(b), "🦴")} onClick={(e) => { e.stopPropagation(); BE().set({ sel: b }); SE().set({ gsel: q.id }); }}>🦴 {name(b)}</div>)}</div> : null}
        </div>)}
        <div className="spr-dropzone" data-drop="newgroup" title="Drop a bone here (from the canvas, a group or the Layer Manager) = a new group; drop a preset = a new group with it">＋ drag bones or a preset here = a new group</div>
        <div className="cta-grid">
          <button className="spr-assign" disabled={!has} title="The selected bone (and its children if Include Child Bones) into the selected group" onClick={springOps.assign}>Assign to Group</button>
          <button className="spr-unassign" disabled={!has} title="The selected bone (and its children) out of its group: it stops springing" onClick={springOps.unassign}>Remove from Group</button>
        </div>
        <label className="prop chk"><input className="spr-child" type="checkbox" checked={se.incChild} onChange={(e) => SE().set({ incChild: e.target.checked })} /><span>Include Child Bones</span></label>
        {!be.sel ? <p className="dim">Click a bone on the canvas to select it.</p> : null}
      </div> : null}
    </> : null}
    {bar("presets", "Presets")}
    {se.open.presets ? <div className="spr-presets">
      {SPRING_PRESETS.map((q) => <button key={q.id} data-spr={q.id} data-drop="preset" className={g?.preset === q.id ? "on" : ""} title={`${q.name}: ${q.note}. Click = the selected group; drag onto a bone on the canvas = that bone and the ones below it get their own ${q.name} group`} onPointerDown={(e) => dragStart(e, { kind: "preset", id: q.id }, q.name, ICON[q.id])} onClick={() => presetClick(q.id)}><span className="ico">{ICON[q.id]}</span>{q.name}</button>)}
    </div> : null}
    {m ? <>
      {bar("prop", "Property")}
      {se.open.prop && g ? <div className="spr-prop">
        <div className="row spr-io"><span className="dim">{g.preset ? SPRING_PRESETS.find((q) => q.id === g.preset)?.name + " Settings" : "Custom Settings"}</span>
          <button title="Save this setting (it appears under Load)" onClick={() => { const mine = [...se.mine, { name: `${g.name} ${se.mine.length + 1}`, s: { bounce: g.bounce, speed: g.speed, gravity: g.gravity, cw: g.cw, ccw: g.ccw, translate: g.translate, stretch: g.stretch, squash: g.squash } }]; try { localStorage.setItem(MINE_KEY, JSON.stringify(mine)); } catch { /* no storage */ } SE().set({ mine }); S().say("Spring setting saved"); }}>💾</button>
          <select className="spr-load" title="Load a saved setting" value="" onChange={(e) => { const q = se.mine[+e.target.value]; if (q) springOps.setGroup({ ...q.s, preset: undefined }, "Load spring setting"); }}><option value="">📂</option>{se.mine.map((q, i) => <option key={i} value={i}>{q.name}</option>)}</select>
          <button className="spr-copy" title="Copy this setting" onClick={() => SE().set({ clip: { bounce: g.bounce, speed: g.speed, gravity: g.gravity, cw: g.cw, ccw: g.ccw, translate: g.translate, stretch: g.stretch, squash: g.squash } })}>⧉</button>
          <button className="spr-paste" disabled={!se.clip} title="Paste the copied setting" onClick={() => se.clip && springOps.setGroup({ ...se.clip, preset: undefined }, "Paste spring setting")}>📋</button></div>
        <Slider label="Bounciness" cls="spr-bounce" v={g.bounce} min={0} max={100} set={(v) => set({ bounce: v }, "sprb")} />
        <Slider label="Speed" cls="spr-speed" v={g.speed} min={0} max={100} set={(v) => set({ speed: v }, "sprs")} />
        <Slider label="Gravity" cls="spr-gravity" v={g.gravity} min={-100} max={100} set={(v) => set({ gravity: v }, "sprg")} />
        <p className="dim spr-sub">Limit Angle</p>
        <Slider label="Clockwise" cls="spr-cw" v={g.cw} min={0} max={180} set={(v) => set({ cw: v }, "sprcw")} />
        <Slider label="Counterclockwise" cls="spr-ccw" v={g.ccw} min={0} max={180} set={(v) => set({ ccw: v }, "sprccw")} />
        <label className="prop chk"><input className="spr-translate" type="checkbox" checked={g.translate} onChange={(e) => set({ translate: e.target.checked }, "sprt")} /><span>Translate</span></label>
        <Slider label="Stretch" cls="spr-stretch" v={g.stretch} min={0} max={100} dis={!g.translate} set={(v) => set({ stretch: v }, "sprst")} />
        <Slider label="Squash" cls="spr-squash" v={g.squash} min={0} max={100} dis={!g.translate} set={(v) => set({ squash: v }, "sprsq")} />
      </div> : se.open.prop ? <p className="dim">Add a group (＋) or Assign a bone to see its settings.</p> : null}
      <div className="row spr-bottom">
        <select title="Body springs (Face: for face rigs - not in Tooner yet)" defaultValue="body"><option value="body">Body</option><option value="face" disabled>Face</option></select>
        <button className={"spr-preview" + (se.preview ? " on" : "")} disabled={(!gs.some((q) => q.bones.length) || baked) && !se.preview} title="Drag a bone on the canvas (the root bone shakes its whole chain) or the art (moves the whole object, or its Null): the springs react live. Right-click ends it. Nothing changes unless you Record" onClick={() => setPreview(!se.preview)}>Preview</button>
        {se.preview ? <label className="prop chk" title="While on, your drag is keyed from the playhead: a bone = that bone's move keys, the art = the object's position (play it back on the timeline)"><input className="spr-rec" type="checkbox" checked={se.rec} onChange={(e) => SE().set({ rec: e.target.checked })} /><span>● Record</span></label> : null}
      </div>
      <div className="row spr-bake">{baked
        ? <><span className="dim spr-baked" title="The springs' motion is ordinary bone keys now (one per frame): edit any frame on the timeline. Unbake = the live springs back (your own keys from before come back too)">🔥 Baked into keys · springs off</span><button className="spr-unbake" onClick={springOps.unbake}>↩ Unbake</button></>
        : <button className="spr-bakebtn" disabled={!gs.some((q) => q.bones.length)} title="Bake: the springs' motion becomes bone keys, one per frame, and the springs switch off - the motion is fixed (edit any frame by hand, copy it to another bone, the file keeps it exactly). ↩ Unbake gives the live springs back, even after saving" onClick={springOps.bake}>🔥 Bake to keys</button>}</div>
      <div className="row spr-onoff">
        <label className="prop chk" title={keys.length ? "Springs on at the playhead - changing it puts an on / off key here" : "Springs on / off for this object (the whole animation; the keys below turn them on and off in time)"}><input className="spr-on" type="checkbox" disabled={baked} checked={sprOnV(m.p.sprOn)} onChange={(e) => springOps.setOn(e.target.checked)} /><span>Springs on</span></label>
        <button className="spr-key" data-sk="off" disabled={baked} title="Spring off key at the playhead: from here the bones let go of their springs and ease back onto their keyed pose (a still pose, a held prop, a landing)" onClick={() => springOps.keyOn(false)}>◆ Off from here</button>
        <button className="spr-key" data-sk="on" disabled={baked} title="Spring on key at the playhead: from here the springs work again, starting from where the bones are (no jump)" onClick={() => springOps.keyOn(true)}>◆ On from here</button>
      </div>
      {keys.length ? <div className="spr-keys" title="The spring on / off keys (the timeline row 🌀 Spring on / off shows them too): click = go there">{keys.map((k) => <span key={k.f} className={"spr-k" + (k.on ? " on" : " off") + (k.f === frame ? " now" : "")} data-f={k.f}><button onClick={() => S().setFrame(k.f)}>{k.on ? "on" : "off"} · {k.f}</button><button className="x" title="Delete this key" onClick={() => springOps.delKey(k.f)}>×</button></span>)}</div> : null}
      <div className="row"><button className="spr-null" disabled={se.preview} title="An empty Null object holding this one: drag the Null (Preview) and the object goes along, its springs swinging" onClick={springOps.addNull}>＋ Null</button></div>
    </> : null}
    <button className="cta-wide spr-libbtn" title="The 14 spring templates and 14 samples: drag one onto the canvas (or onto your drawing)" onClick={() => wm.open("slib")}>📚 Spring Library: templates + samples to drag in</button>
  </div>;
}
