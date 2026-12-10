// 🌀 Spring Editor (Animate; owner 2026-12-09: "exactly as Cartoon Animator's Spring Editor, with Spring templates and a null object -
// drag it and see live what it does to the bones"). Its own tool: it targets the bones made in the 🦴 Bone Editor.
// Groups: + / − (each a colour), the bones of a group listed under it; Assign to Group / Remove from Group (Include Child Bones = the
// selected bone and every bone below it). Presets: Default, Rubbery, Smooth, Fast, Slow, Stiff, Weighted, Light, Stretchy, Squashy.
// Property (the selected group): Bounciness, Speed, Gravity, Limit Angle (clockwise / counterclockwise), Translate -> Stretch / Squash;
// save / load / copy / paste the setting. Body + Preview: drag the object (or its Null) and the springs react live; ● Record keys that
// drag at the playhead (play it back on the timeline). Templates: 14 ready spring rigs; "Use my art" puts your drawing in one.
// Canvas: click a bone = select it (bones in their group's colour, the selected one blue), click art = pick the object.
import { create } from "zustand";
import { useEffect } from "react";
import type { GroupNode, Id, Scene, SceneNode } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { targetBox } from "../core/deform";
import { GROUP_COLORS, LIVE_SPRING, SPRING_PRESETS, charOf, fbDef, springGroups, springOf, springStepper, type SpringGroup, type SpringSet } from "../core/freeBones";
import { SPRING_TEMPLATES, addSpringTemplate, templateSvg } from "../core/springTemplates";
import { groupNodes, updateNodes, uid } from "../core/doc";
import { rootOf, setKey } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { GuideButton } from "./guideView";
import { descendants, drawBones, fbMod, isNull, posedWorld, segD, setP, unNull, useBoneEd } from "./boneEditor";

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

export const springOps = {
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

// ---------------- Preview: drag it, the springs react live ----------------
// Preview moves only the driver: its transform before Preview is kept here and put back when Preview ends (owner 2026-12-09: never the
// whole scene back - other changes made meanwhile stay)
const moved = new Map<Id, SceneNode["t"]>(); let pvDirty = false;
const putBack = (sc: Scene): Scene => (moved.size ? updateNodes(sc, [...moved.keys()].filter((id) => sc.nodes[id]), (n) => ({ ...n, t: { ...moved.get(n.id)! } }) as SceneNode) : sc);
let loop = 0, step: ReturnType<typeof springStepper> | null = null, stepKey = "", rec: { f0: number; t0: number; samples: [number, number, number][]; driver: Id } | null = null;
function tick() {
  loop = requestAnimationFrame(tick);
  const sc = S().doc.scene, target = springTarget(sc), m = target ? fbMod(sc, target) : null; if (!m || !target) return;
  const def = fbDef(m.p), groups = springGroups(m.p).filter((g) => g.bones.length), key = m.id + m.p.bones + m.p.spr, W = worldAff(sc, sc.nodes[target], false);
  if (!groups.length) { LIVE_SPRING.delete(m.id); return; }
  if (!step || key !== stepKey) { step = springStepper(def, groups); stepKey = key; for (let i = 0; i < 60; i++) step(W, m.p, true, 60); }
  LIVE_SPRING.set(m.id, step(W, m.p, false, 60));
  if (rec && drag) { const fps = sc.anim?.fps ?? 24, f = rec.f0 + Math.round(((performance.now() - rec.t0) / 1000) * fps), n = sc.nodes[rec.driver]; if (!rec.samples.length || rec.samples[rec.samples.length - 1][0] !== f) rec.samples.push([f, n.t.x, n.t.y]); }
  S().preview({ ...sc });      // a new scene object: the canvas draws the springs again
}
export function setPreview(on: boolean) {
  const se = SE();
  if (on && !se.preview) { SE().set({ preview: true, base: S().doc.scene }); step = null; cancelAnimationFrame(loop); loop = requestAnimationFrame(tick); return; }
  if (!on && se.preview) { cancelAnimationFrame(loop); loop = 0; step = null; LIVE_SPRING.clear(); drag = null; rec = null; const b = se.base; SE().set({ preview: false, base: null, rec: false });
    S().preview(putBack(S().doc.scene)); if (pvDirty && b) S().commitFrom(b, "Spring settings"); moved.clear(); pvDirty = false; }
}
let drag: null | { driver: Id; p0: Ptr; t0: { x: number; y: number }; Pi: Aff } = null;
useApp.subscribe((s, p) => { if (s.tool !== p.tool && p.tool === "spring" && SE().preview) setPreview(false); });      // P1: the window can stay open - Preview ends when the Spring tool is left

export function springTool(): ToolHandler {
  return {
    down(p) {
      const sc = S().doc.scene, target = springTarget(sc);
      if (SE().preview) {
        if (!target) return; const d = driverOf(sc, target), n = sc.nodes[d], par = n.parent ? sc.nodes[n.parent] : null;
        if (!moved.has(d)) moved.set(d, { ...n.t });
        drag = { driver: d, p0: p, t0: { x: n.t.x, y: n.t.y }, Pi: affInv(par ? worldAff(sc, par, false) : [1, 0, 0, 1, 0, 0]) };
        if (SE().rec) rec = { f0: S().frame, t0: performance.now(), samples: [], driver: d };
        return;
      }
      const m = target ? fbMod(sc, target) : null;
      if (m) { const { def, w } = posedWorld(sc, m); let best: string | null = null, bd = 9 / p.zoom; for (const b of def.bones) { const q = w(b), dd = segD(p, q.H, q.T); if (dd < bd) { bd = dd; best = b.id; } }
        if (best) { BE().set({ sel: best }); const g = groupsOf(m).find((q) => q.bones.includes(best!)); if (g) SE().set({ gsel: g.id }); return; } }
      const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom); if (!hit) { S().select([]); return; }
      S().select([p.ctrl ? hit : rootOf(sc, hit)]); BE().set({ sel: null });
    },
    move(p) {
      if (!drag || !p.buttons) { repaint(); return; }
      const d = drag, v = affApply([drag.Pi[0], drag.Pi[1], drag.Pi[2], drag.Pi[3], 0, 0], p.wx - d.p0.wx, p.wy - d.p0.wy);
      S().preview(updateNodes(S().doc.scene, [d.driver], (n) => ({ ...n, t: { ...n.t, x: d.t0.x + v[0], y: d.t0.y + v[1] } }) as SceneNode));
    },
    up() {
      if (!drag) return; drag = null;
      if (rec && SE().base) {      // ● Record: the drag becomes position keys of the driver from the playhead (one undo step)
        const r = rec; rec = null; const base = SE().base!; let s = putBack(S().doc.scene); const last = r.samples[r.samples.length - 1]?.[0] ?? r.f0;
        for (const [f, x, y] of r.samples) { s = setKey(s, r.driver, "t.x", f, Math.round(x * 100) / 100); s = setKey(s, r.driver, "t.y", f, Math.round(y * 100) / 100); }
        if (s.anim && last > s.anim.frames) s = { ...s, anim: { ...s.anim, frames: last } };
        moved.clear(); pvDirty = false; SE().set({ base: s, rec: false }); S().preview(s); S().commitFrom(base, "Record spring drive"); S().say(`Recorded frames ${r.f0}-${last}: play the timeline to see it`);
      }
    },
    key(e) { if ((e.key === "Delete" || e.key === "Backspace") && SE().gsel && !SE().preview) { springOps.removeGroup(); return true; } return false; },
    overlay(x, px) {
      const sc = S().doc.scene, target = springTarget(sc), m = target ? fbMod(sc, target) : null; if (!target) return;
      const gs = groupsOf(m), col = (id: string) => gs.find((g) => g.bones.includes(id))?.color ?? "#9aa3b5";
      const d = driverOf(sc, target);
      if (d !== target) { const c = affApply(worldAff(sc, sc.nodes[d], false), 0, 0); x.save(); x.strokeStyle = "#ffcf4a"; x.lineWidth = 1.5 * px; x.beginPath(); x.arc(c[0], c[1], 9 * px, 0, Math.PI * 2); x.moveTo(c[0] - 15 * px, c[1]); x.lineTo(c[0] + 15 * px, c[1]); x.moveTo(c[0], c[1] - 15 * px); x.lineTo(c[0], c[1] + 15 * px); x.stroke(); x.font = `${11 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a"; x.fillText("Null", c[0] + 12 * px, c[1] - 10 * px); x.restore(); }      // the Null: a crosshair
      if (m) drawBones(x, px, sc, m, BE().sel, false, col);
      const W = worldAff(sc, sc.nodes[target], false), B = targetBox(sc, target), q0 = affApply(W, B.x0, B.y0);
      x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffcf4a";
      x.fillText(!m ? "Spring Editor: this object has no bones - make them in the 🦴 Bone Editor (or add a template)" : SE().preview ? `Preview · drag it${d !== target ? " (by its Null)" : ""} - the springs react${SE().rec ? " · ● recording" : ""}` : "Spring · click a bone, then Assign to Group", q0[0], q0[1] - 12 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag && SE().base) { drag = null; } },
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
  const g = gs.find((q) => q.id === se.gsel) ?? gs[0] ?? null, name = (id: string) => def?.bones.find((b) => b.id === id)?.n ?? id, open = (k: string) => SE().set({ open: { ...se.open, [k]: !se.open[k] } });
  const has = !!be.sel && !!def?.bones.some((b) => b.id === be.sel), set = (patch: Partial<SpringGroup>, key: string) => springOps.setGroup({ ...patch, preset: undefined }, "Spring setting", key);
  const bar = (k: string, label: string) => <button className="cta-bar" onClick={() => open(k)}><span>{se.open[k] ? "−" : "+"}</span>{label}</button>;
  return <div className="spring-panel cta-be">
    <h4><GuideButton id="spring-editor" />🌀 Spring Editor{target ? <span className="dim"> · {sc.nodes[target].name}</span> : null}</h4>
    {!target ? <p className="dim">Click an object that has bones (made in the 🦴 Bone Editor), or add a template below.</p> : !m ? <p className="dim">This object has no bones yet: make them in the 🦴 Bone Editor first.</p> : null}
    {m ? <>
      {bar("groups", "Groups")}
      {se.open.groups ? <div className="spr-groups">
        <div className="row"><button className="spr-new" title="A new spring group" onClick={springOps.addGroup}>＋</button><button className="spr-del" disabled={!g} title="Remove the selected group (its bones stop springing)" onClick={springOps.removeGroup}>−</button></div>
        {gs.map((q) => <div key={q.id} className={"spr-group" + (g?.id === q.id ? " on" : "")} onClick={() => SE().set({ gsel: q.id })}>
          <div className="row"><input type="color" className="spr-color" value={q.color ?? GROUP_COLORS[0]} onClick={(e) => e.stopPropagation()} onChange={(e) => { SE().set({ gsel: q.id }); springOps.setGroup({ color: e.target.value }, "Group colour", "sprcol"); }} />
            <input className="spr-name" value={q.name} onChange={(e) => { SE().set({ gsel: q.id }); springOps.setGroup({ name: e.target.value }, "Rename group", "sprname"); }} /><span className="dim">{q.bones.length}</span></div>
          {q.bones.map((b) => <div key={b} className={"spr-bone" + (be.sel === b ? " on" : "")} onClick={(e) => { e.stopPropagation(); BE().set({ sel: b }); SE().set({ gsel: q.id }); }}>🦴 {name(b)}</div>)}
        </div>)}
        <div className="cta-grid">
          <button className="spr-assign" disabled={!has} title="The selected bone (and its children if Include Child Bones) into the selected group" onClick={springOps.assign}>Assign to Group</button>
          <button className="spr-unassign" disabled={!has} title="The selected bone (and its children) out of its group: it stops springing" onClick={springOps.unassign}>Remove from Group</button>
        </div>
        <label className="prop chk"><input className="spr-child" type="checkbox" checked={se.incChild} onChange={(e) => SE().set({ incChild: e.target.checked })} /><span>Include Child Bones</span></label>
        {!be.sel ? <p className="dim">Click a bone on the canvas to select it.</p> : null}
      </div> : null}
      {bar("presets", "Presets")}
      {se.open.presets ? <div className="spr-presets">
        {SPRING_PRESETS.map((q) => <button key={q.id} data-spr={q.id} className={g?.preset === q.id ? "on" : ""} disabled={!g} title={q.name + ": " + q.note} onClick={() => springOps.preset(q.id)}><span className="ico">{ICON[q.id]}</span>{q.name}</button>)}
      </div> : null}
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
        <button className={"spr-preview" + (se.preview ? " on" : "")} disabled={!gs.some((q) => q.bones.length) && !se.preview} title="Drag the object (or its Null) on the canvas: the springs react live. Nothing changes unless you Record" onClick={() => setPreview(!se.preview)}>Preview</button>
        {se.preview ? <label className="prop chk" title="While on, your drag is keyed as the object's position from the playhead (play it back on the timeline)"><input className="spr-rec" type="checkbox" checked={se.rec} onChange={(e) => SE().set({ rec: e.target.checked })} /><span>● Record</span></label> : null}
      </div>
      <div className="row"><button className="spr-null" disabled={se.preview} title="An empty Null object holding this one: drag the Null (Preview) and the object goes along, its springs swinging" onClick={springOps.addNull}>＋ Null</button>
        <label className="prop chk" title="Springs on / off for this object (the timeline too)"><input type="checkbox" checked={m.p.sprOn !== false} onChange={(e) => S().setScene(setP(S().doc.scene, m.id, { sprOn: e.target.checked }), "Springs on / off")} /><span>Springs on</span></label></div>
    </> : null}
    {bar("tpl", "Templates")}
    {se.open.tpl ? <div className="spr-tpl">
      {SPRING_TEMPLATES.map((t, i) => <button key={t.id} data-tpl={t.id} disabled={se.preview} title={`${t.name}: ${t.note} (${SPRING_PRESETS.find((q) => q.id === t.preset)?.name})`} onClick={() => springOps.addTemplate(i)}><span dangerouslySetInnerHTML={{ __html: templateSvg(t) }} /><small>{t.name}</small></button>)}
      <button className="cta-wide spr-useart" disabled={se.preview || selection.length < 2} title="Select a template and your drawing (Shift+click both): the drawing goes in the template, fitted, and the template's white sprite is hidden" onClick={springOps.useArt}>Use my art in the template</button>
    </div> : null}
  </div>;
}
