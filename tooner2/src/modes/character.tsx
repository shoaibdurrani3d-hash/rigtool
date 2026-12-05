// Character mode (phase C1: rig core - TOONER2_CHARACTER_PLAN.md). Add the ready-made stick person or rig your own art with a template
// (person, animal, bird, insect, fish / snake); turn the character with the View slider (every view is a drawing: parts swap / morph per
// view, the joints move per view, the draw order changes per view, the left side is the mirror); pose with the Bones tool (FK, IK on hands
// / feet); give any part its drawing for a view ("start from neighbour" keeps the points, so turning morphs).
import { useEffect, useRef, useState } from "react";
import { useApp } from "../ui/store";
import { fitFrame } from "../ui/actions";
import { Section } from "../ui/Section";
import { addBoneTool, boneTool, keyPoseNow, useBones } from "../ui/boneTool";
import { stageTool } from "../ui/stageTool";
import { attachTool } from "../ui/attachTool";
import { autoBend, limbPair, moveInOrder, partOrder, partsReport, setPartOrder, svgPartGroups } from "../core/charImport";
import { applyWorldTemplate } from "../world/templates";
import { groundAt } from "../core/stage";
import { directTool } from "../ui/directTool";
import { createTool, curvePenTool, freehandTool, gradientTool, penTool } from "../ui/tools";
import { anchorTool } from "../ui/directTool";
import { textureFromFile, withTexture, rememberTexture } from "../ui/textures";
import { makeShape } from "../core/doc";
import { transformTool } from "../ui/transformTool";
import { TransformPanel } from "../ui/TransformPanel";
import { LiquifyPanel, liquifyTool } from "../ui/liquifyTool";
import { BrushPanel, paintBrushTool } from "../ui/brushTool";
import { openStudio, useStudio } from "../ui/viewStudio";
import { addStickPerson } from "../core/stickPerson";
import { groupNodes, subtree } from "../core/doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../core/geom";
import { nearestSlot, setPartSkin, bindToNearest, removeBone, ROLES, SLOTS, TEMPLATES, VIEW_NAMES, autoBindPart, charOf, drawOf, effView, normView, partOf, pinPoint, poseBones, rigOf, setRig, twoAngles, viewRig, viewSide, viewsOf, withPins, type Bone, type Rig, type Role, type ShapeDraw, type Side, type Slot, type Views } from "../core/rig";
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { removeKeys, setKey } from "../core/anim";
import { addProp, attachObject, detachProp, moveProp, PROP_KINDS, propsOfChar, setGrip } from "../core/props";
import { deleteNodes } from "../core/doc";
import { applyLibAnim, applyLibPose, canUseLibrary, capturePose, keyTurn, DEFAULT_BEH, GROUPS, type Behaviour, type Group, type InStyle, type LibAnim, type LibPose, type MotionLib, type MyPose } from "../core/motionLib";
import type { ModeModule } from "./registry";
import { AGES, BUILD_SLOTS, DEFAULT_FACE, EXPRESSIONS, FACE_KEYS, FACE_STYLES, PARTS, PART_LABEL, addDrawnState, addFace, addFaceTo, addHeadShapes, autoBlink, envelope, faceIn, faceOf, faceOfChar, faceSet, faceSets, keyVisemes, lipSync, loadFaceSets, partOfPiece, removeDrawnState, resetEdits, setFace, setThumb, stateSVG, visemesFromAudio, type DrawnStroke, type FaceParams, type PartKey, type SlotId } from "../core/face";
import { create } from "zustand";
import { audioEvents, audioOf, mixEvents, sfxPCM } from "../core/audio";
import { decodeAsset, decoded } from "../render/audioDecode";

const S = () => useApp.getState();
const box = (x0: number, y0: number, x1: number, y1: number, sq: boolean) => { let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); if (sq) w = h = Math.max(w, h); return { cx: x0 + (Math.sign(x1 - x0) || 1) * w / 2, cy: y0 + (Math.sign(y1 - y0) || 1) * h / 2, w, h }; };
const VIEWS8: [number, string][] = [[0, "Front"], [45, "¾ R"], [90, "Side R"], [135, "¾ back R"], [180, "Back"], [225, "¾ back L"], [270, "Side L"], [315, "¾ L"]];

// rig the selected art: one group (the character), the template's skeleton fitted to the art's height, every part bound automatically
export function rigSelection(s: Scene, ids: Id[], template: string): { scene: Scene; id: Id | null } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) for (const q of subtree(s, id, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(W, x, y); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } }
  if (!(x1 > x0)) return { scene: s, id: null };
  if (ids.some((id) => charOf(s, id))) return { scene: s, id: null };      // already (part of) a character: never a rig inside a rig
  const g0 = groupNodes(s, ids, "Character"); if (!g0.id) return g0;
  const g = { id: g0.id, scene: g0.scene };
  {      // the character's origin at its feet (bottom middle): Size scales it from the ground, Rotation turns it round the feet
    const G = g.scene.nodes[g.id], [fx, fy] = affApply(affInv(worldAff(g.scene, G, false)), (x0 + x1) / 2, y1);
    if (G.kind === "group" && G.t.rot === 0 && G.t.sx === 1 && G.t.sy === 1 && template !== "quadruped" && template !== "chain") {
      const nodes = { ...g.scene.nodes, [g.id]: { ...G, t: { ...G.t, x: G.t.x + fx, y: G.t.y + fy } } };
      for (const c of G.children) { const n = nodes[c]; nodes[c] = { ...n, t: { ...n.t, x: n.t.x - fx, y: n.t.y - fy } }; }
      g.scene = { ...g.scene, nodes };
    }
  }
  const T = TEMPLATES.find((q) => q.id === template) ?? TEMPLATES[0], H = template === "quadruped" || template === "chain" ? x1 - x0 : y1 - y0;
  const ox = template === "quadruped" || template === "chain" ? (x0 + x1) / 2 : (x0 + x1) / 2, oy = y1;
  const ch = g.scene.nodes[g.id], Pi = affInv(worldAff(g.scene, ch, false)), [lx, ly] = affApply(Pi, ox, oy);
  const bones: Bone[] = T.bones(H).map((b) => ({ ...b, rest: Object.fromEntries(Object.entries(b.rest).map(([k, r]) => [k, { ...r!, x: r!.x + lx, y: r!.y + ly }])) as Bone["rest"] }));
  const rig: Rig = { bones, parts: [], view: 0, pose: {}, template: T.id }, M = poseBones(rig, 0);
  for (const pid of (ch as { children: Id[] }).children) {
    const n = g.scene.nodes[pid]; let cx = n.t.x, cy = n.t.y;
    const sh = subtree(g.scene, pid, []).map((q) => g.scene.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape");
    if (sh.length) { let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (const q of sh) { const b = geomBox(q.geom), W = affMul(Pi, worldAff(g.scene, q, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const p = affApply(W, x, y); a0 = Math.min(a0, p[0]); b0 = Math.min(b0, p[1]); a1 = Math.max(a1, p[0]); b1 = Math.max(b1, p[1]); } } cx = (a0 + a1) / 2; cy = (b0 + b1) / 2; }
    const bone = autoBindPart(rig, n.name, cx, cy); if (!bone) continue;
    const r = (n.t.rot * Math.PI) / 180, pm: Aff = [Math.cos(r) * n.t.sx, Math.sin(r) * n.t.sx, -Math.sin(r) * n.t.sy, Math.cos(r) * n.t.sy, n.t.x, n.t.y];
    rig.parts.push({ node: pid, bone, bind: affMul(affInv(M.get(bone)!), pm) });
  }
  const sc = { ...g.scene, nodes: { ...g.scene.nodes, [g.id]: { ...ch, name: T.id === "custom" ? "Rigged drawing" : T.label.split(" ")[0], extra: { ...(ch.extra as object), rig } as never } } };
  return { scene: setRig(sc, g.id, (q) => q), id: g.id };
}

// the key button next to every character setting: ◆ = a key at the playhead (click removes it), ◇ = animated / not animated (click keys it)
export function KeyBtn({ id, p, label, also = [] }: { id: Id; p: string; label: string; also?: string[] }) {      // also = more properties keyed with it (Size: scale X + Y)
  const keys = useApp((s) => s.doc.scene.anim?.tracks[id]?.[p]), f = useApp((s) => s.frame), at = !!keys?.some((k) => k.f === f), anim = !!keys?.length;
  const click = () => {
    const s0 = S().doc.scene, fr = S().frame, ps = [p, ...also];
    if (at) { S().setScene(removeKeys(s0, ps.map((q) => ({ id, p: q, f: fr }))), "Remove key", null, true); S().say(`${label}: key at frame ${fr} removed`); return; }
    S().setScene(ps.reduce((sc, q) => setKey(sc, id, q, fr), s0), "Key " + label, null, true); S().say(`◆ ${label}: keyed at frame ${fr}`);
  };
  return <button className={"keybtn" + (at ? " on" : anim ? " anim" : "")} data-p={p} title={at ? `${label}: key at this frame (click = remove it)` : anim ? `${label}: animated - click = key at this frame` : `${label}: click = key at this frame (Auto-key keys it when you change it)`} onClick={click}>{at ? "◆" : "◇"}</button>;
}

// the wide view slider: its range follows the value, but stays FIXED while you drag (else the range moves under the mouse and the thumb jumps)
function ViewSlider({ v, set }: { v: number; set: (x: number) => void }) {
  const range = (x: number): [number, number] => [Math.min(-360, Math.floor(x / 360) * 360 - 360), Math.max(720, Math.ceil(x / 360) * 360 + 360)];
  const [held, setHeld] = useState<[number, number] | null>(null), [lo, hi] = held ?? range(v);
  const release = () => setHeld(null);
  return <input type="range" className="char-view view-wide" min={lo} max={hi} step={1} value={Math.round(Math.max(lo, Math.min(hi, v)))}
    onPointerDown={() => setHeld(range(v))} onPointerUp={release} onPointerCancel={release} onBlur={release} onKeyUp={release}
    onChange={(e) => set(+e.target.value)} />;
}
// view turns as animation presets: keyed from the playhead with a style (no sudden pop: the view turns over the frames)
const TURNS: [string, number, boolean][] = [["→ Turn right 90°", 90, false], ["← Turn left 90°", -90, false], ["↻ Turn around 180°", 180, false], ["⟳ Full turn 360°", 360, false], ["⟳⟳ Spin twice 720°", 720, false], ["👀 Look back and return", 150, true]];
function TurnPresets({ id }: { id: Id }) {
  const [len, setLen] = useState(12), [style, setStyle] = useState<InStyle>("smooth");
  const go = (label: string, d: number, back: boolean) => { const s0 = S().doc.scene, r = rigOf(s0.nodes[id]); if (!r) return; const f = S().frame, to = r.view + d;
    S().setScene(keyTurn(s0, id, to, f, len, style, 0.5, back), "Turn preset"); S().say(`${label}: frames ${f} - ${f + len} (${style}) - press Space to play`); };
  return <div className="turn-presets"><span className="dim">Turn presets (keyed from the playhead):</span>
    <div className="row wrap">{TURNS.map(([l, d, b]) => <button key={l} className="mini turn-preset" data-d={d} onClick={() => go(l, d, b)}>{l}</button>)}</div>
    <div className="row"><label className="prop slider"><span>Frames</span><input type="range" className="turn-len" min={2} max={72} value={len} onChange={(e) => setLen(+e.target.value)} /><code>{len}</code></label></div>
    <label className="prop"><span>Style</span><select className="turn-style" value={style} onChange={(e) => setStyle(e.target.value as InStyle)}>{STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></div>;
}
// a typed number next to a slider (Enter / leaving the box sets it)
export function NumIn({ v, on, className, title, step = 1 }: { v: number; on: (x: number) => void; className?: string; title?: string; step?: number }) {
  const [txt, setTxt] = useState<string | null>(null), show = txt ?? (step < 1 ? v.toFixed(2) : String(Math.round(v * 10) / 10));
  const done = () => { if (txt !== null) { const x = parseFloat(txt); if (Number.isFinite(x)) on(x); setTxt(null); } };
  return <input type="text" inputMode="decimal" className={"numin " + (className ?? "")} title={title} value={show} onChange={(e) => setTxt(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") { done(); (e.target as HTMLInputElement).blur(); } if (e.key === "Escape") setTxt(null); e.stopPropagation(); }} />;
}
// the character's size (its group scale, from the feet); on the 3D stage its Height (world) sets the size instead
function SizeRow({ id }: { id: Id }) {
  const t = useApp((s) => s.doc.scene.nodes[id]?.t), onStage = useApp((s) => !!rigOf(s.doc.scene.nodes[id])?.stage?.on); if (!t) return null;
  const pct = Math.round(Math.abs(t.sy) * 100);
  const set = (v: number) => { const s0 = S().doc.scene, n = s0.nodes[id], k = v / 100; S().setScene({ ...s0, nodes: { ...s0.nodes, [id]: { ...n, t: { ...n.t, sx: Math.sign(n.t.sx || 1) * k, sy: Math.sign(n.t.sy || 1) * k } } } }, "Character size", "char-size:" + id); };
  return <label className="prop slider" data-k="charSize" title={onStage ? "On the 3D stage the size comes from Height (world) and the distance" : "The whole character bigger / smaller, from its feet (keyable)"}><span>Size</span><input type="range" className="char-size" min={10} max={400} step={1} value={pct} disabled={onStage} onChange={(e) => set(+e.target.value)} /><code>{pct}%</code><KeyBtn id={id} p="t.sy" also={["t.sx"]} label="Size" /></label>;
}

function ViewBar({ id, rig }: { id: Id; rig: Rig }) {
  // the view is NOT limited to 0..359: keys from 358 to 400 turn the short way across the front (a fall / spin keeps its direction)
  const set = (v: number, label = "View") => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, view: v })), label, "rig-view:" + id);
  const near = (v: number) => { const c = rig.view, k = Math.round((c - v) / 360 - 1e-9 * Math.sign(c - v)); return v + 360 * k; };      // a tie (180 away) keeps the plain angle      // a view button: the same view nearest to the present angle
  const [spinning, setSpinning] = useState(false), studioOn = useStudio((q) => q.on && q.char === id);
  const spin = () => {      // turntable preview: once round in 3 s, then back (nothing recorded)
    const base = S().doc.scene, t0 = performance.now(), v0 = rig.view; let last = base; setSpinning(true);
    const step = () => {
      if (S().doc.scene !== last) { setSpinning(false); return; }      // something else changed the scene meanwhile: stop, keep that change
      const u = (performance.now() - t0) / 3000; if (u >= 1) { S().preview(base); setSpinning(false); return; }
      S().preview(setRig(base, id, (r) => ({ ...r, view: normView(v0 + u * 360) }))); last = S().doc.scene; requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const { a, mirror } = viewSide(rig.view);
  return <>
    <div className="prop view-row" data-k="charView"><span>View</span><NumIn className="char-view-num" v={rig.view} on={(x) => set(x)} title="Type any angle (unlimited: 400 = 40 after a full turn)" />°<KeyBtn id={id} p="rig.view" label="View" /></div>
    <ViewSlider v={rig.view} set={set} />
    <SizeRow id={id} />
    <div className="row wrap">{VIEWS8.map(([v, l]) => <button key={v} data-v={v} className={"mini char-view-btn" + (Math.round(normView(rig.view)) === v ? " on" : "")} onClick={() => set(near(v), "View " + l)}>{l}</button>)}</div>
    <p className="dim">{mirror ? "Left side = the mirror of " : ""}{SLOTS.includes(a as Slot) ? VIEW_NAMES[a] : `between ${VIEW_NAMES[SLOTS.filter((q) => q < a).pop()!]} and ${VIEW_NAMES[SLOTS.find((q) => q > a)!]}`}</p>
    <label className="prop" title="When two views' drawings have different points: morph them (matched automatically) or swap half way"><span>Between drawings</span><select className="char-morph" value={rig.morph ?? "auto"} onChange={(e) => { S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, morph: e.target.value as "auto" | "swap" })), "View morph"); S().say(e.target.value === "swap" ? "Turning: drawings with different points swap half way" : "Turning: every drawing morphs into the next view"); }}><option value="auto">Morph (auto-match points)</option><option value="swap">Swap half way</option></select></label>
    <TurnPresets id={id} />
    <button className={"char-studio" + (studioOn ? " on" : "")} onClick={() => (studioOn ? undefined : openStudio(id))} title="Draw this character's views: the strip of views on top, the other parts faint, the neighbouring views as outlines; pen / brush / liquify per part; start a view from its neighbour so it morphs">✏ {studioOn ? "Drawing views… (bar on top)" : "Add / draw character views"}</button>
    <button className={"mini char-spin" + (spinning ? " on" : "")} disabled={spinning} onClick={spin}>{spinning ? "⟳ Turning…" : "⟳ Turntable preview"}</button>
  </>;
}

function BonesBox({ id, rig }: { id: Id; rig: Rig }) {
  const tlOn = useApp((s) => s.timeline), sel = useBones((s) => s.sel), autoKey = useBones((s) => s.autoKey), b = sel?.char === id ? rig.bones.find((q) => q.id === sel.bone) : undefined;
  const editBone = (p: Partial<Bone>, label: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((q) => (q.id === b!.id ? { ...q, ...p } : q)) })), label);
  const end = b && (b.role === "hand" || b.role === "foot"), pinned = !!(b && rig.pins?.[b.id]);
  const togglePin = () => { if (!b) return; const pins = { ...(rig.pins ?? {}) }; if (pins[b.id]) delete pins[b.id]; else { const q = pinPoint(rig, b.id); if (q) pins[b.id] = q; } S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pins })), pinned ? "Unpin" : "Pin"); };
  const tool = useApp((s) => s.tool), multi = useBones((s) => (s.sel?.char === id ? s.multi : []));
  const keyPose = () => keyPoseNow(id, undefined, "Key pose");
  const setAuto = (on: boolean) => { useBones.getState().set({ autoKey: on }); if (on) keyPoseNow(id, undefined, "Auto-key on: key pose"); else S().say("Auto-key OFF - poses are not keyed when you let go"); };
  const removeRig = () => {      // the art stays as a plain group where it is now, the skeleton and its keys go
    const s0 = S().doc.scene, n = s0.nodes[id]; const { rig: _r, ...extra } = (n.extra ?? {}) as { rig?: unknown };
    const tracks = s0.anim ? Object.fromEntries(Object.entries(s0.anim.tracks).map(([k, t]) => [k, k === id ? Object.fromEntries(Object.entries(t).filter(([p]) => !p.startsWith("rig."))) : t])) : undefined;
    S().setScene({ ...s0, nodes: { ...s0.nodes, [id]: { ...n, name: n.name + " (art)", extra: extra as never } }, ...(s0.anim ? { anim: { ...s0.anim, tracks: tracks! } } : {}) }, "Remove rig");
    useBones.getState().set({ sel: null, multi: [] }); S().say("Rig removed - the art is a plain group now (its bone keys removed)");
  };
  return <>
    <p className="dim">Pose tool (B): drag a bone's END to turn it; drag a white round HAND / FOOT handle and the arm / leg reaches (IK, Alt = only that bone); drag the square HIPS handle to move the body; double-click a hand / foot to pin it (it stays put while the body moves). Fit joints tool (J): fit the skeleton to the art.</p>
    <div className="row wrap">
      <button className={"mini char-tool-pose" + (tool === "bones" ? " on" : "")} onClick={() => { S().setTool("bones"); S().say("Pose tool (B): drag bones; drag a box over bones to select several, I keys them"); }}>🦴 Pose (B)</button>
      <button className={"mini char-tool-fit" + (tool === "fitjoints" ? " on" : "")} onClick={() => { S().setTool("fitjoints"); S().say("Fit joints tool (J): drag a joint, the art stays put"); }}>⌖ Fit joints (J)</button>
      <button className={"mini char-timeline" + (tlOn ? " on" : "")} title="The timeline with this character's rows: view, body, the selected bone, every keyed bone (Shift+T)" onClick={() => useApp.setState({ timeline: !useApp.getState().timeline })}>⏱ Timeline</button>
      <button className={"mini char-tool-addbones" + (tool === "addbones" ? " on" : "")} title="Draw your own bones (for any drawing: animals, objects, tails...)" onClick={() => { S().setTool("addbones"); S().say("Add bones (K): drag from a joint, or from empty space; keep dragging to chain bones"); }}>✚ Add bones (K)</button>
      <button className="mini char-bind-near" title="Tie every part of the drawing to the bone nearest to it (the art stays where it is)" onClick={() => { S().setScene(bindToNearest(S().doc.scene, id), "Bind to nearest bones"); S().say("Every part is now bound to its nearest bone - pose them with the Pose tool (B)"); }}>⛓ Bind parts to nearest bones</button>
      <button className="mini char-key-pose" onClick={keyPose} title="Keys every bone and the body position at the playhead">◆ Key pose</button>
      <button className="mini char-key-sel" disabled={!multi.length} onClick={() => keyPoseNow(id, multi, "Key bones")} title="Keys the selected bones at the playhead (Pose tool: drag a box over bones, Shift+click adds)">◆ Key {multi.length ? multi.length + " selected" : "selected"} (I)</button>
    </div>
    <label className={"prop chk char-autokey-row" + (autoKey ? " rec" : "")} title="On: the whole pose (every bone + the body) gets keys at the playhead now and each time you let go of a drag"><input type="checkbox" className="char-autokey" checked={autoKey} onChange={(e) => setAuto(e.target.checked)} /><span>{autoKey ? "● Auto-key ON (every bone)" : "Auto-key poses (off)"}</span></label>
    {([["x", "Body: to the side"], ["y", "Body: up / down"]] as [string, string][]).map(([k, lab]) => { const v = (rig.root as Record<string, number> | undefined)?.[k] ?? 0;
      return <label key={k} className="prop slider" data-k={"body-" + k} title="The whole body moved (the square hips handle does the same); pinned hands / feet stay"><span>{lab}</span><input type="range" className={"char-body-" + k} min={-200} max={200} step={1} value={v} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [k]: +e.target.value } })), "Move body", "rig-root:" + id + k)} /><NumIn v={v} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [k]: x } })), "Move body")} /><KeyBtn id={id} p={"rig.root." + k} label={lab} /></label>; })}
    {b ? <>
      <div className="prop"><span>Bone</span><b className="char-bone-name">{b.name}</b>{b.parent ? <button className="mini char-del-bone" title="Remove this bone (its parts and child bones go to its parent)" onClick={() => { S().setScene(removeBone(S().doc.scene, id, b.id), "Remove bone"); useBones.getState().set({ sel: null, multi: [] }); S().say(b.name + " removed"); }}>✕</button> : null}</div>
      <label className="prop"><span>Role</span><select className="char-role" value={b.role} onChange={(e) => editBone({ role: e.target.value as Role }, "Bone role")}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
      <label className="prop"><span>Side</span><select className="char-side" value={b.side} onChange={(e) => editBone({ side: e.target.value as Side }, "Bone side")}><option value="L">Left</option><option value="R">Right</option><option value="C">Centre</option></select></label>
      {twoAngles(rig) ? <label className="prop slider" data-k="boneFw" title="Swing forward (+) / back (-): shows from the side, shortens the limb from the front"><span>Forward / back</span><input type="range" className="char-bone-fw" min={-180} max={180} step={1} value={Math.round(rig.fw?.[b.id] ?? 0)} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, fw: { ...(r.fw ?? {}), [b.id]: +e.target.value } })), "Pose", "rig-fw:" + id + b.id)} /><NumIn v={rig.fw?.[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, fw: { ...(r.fw ?? {}), [b.id]: x } })), "Pose")} /><KeyBtn id={id} p={"rig.f." + b.id} label={b.name + " forward / back"} /></label> : null}
      <label className="prop slider" data-k="boneRot" title={twoAngles(rig) ? (!b.parent ? "The hips carry the whole body: tilts it on screen, the same in every view" : "Turn to the side as seen from the front (from the back it shows mirrored)") : undefined}><span>{!twoAngles(rig) ? "Turn" : !b.parent ? "Tilt (whole body)" : "Side to side"}</span><input type="range" className="char-bone-rot" min={-180} max={180} step={1} value={Math.round(rig.pose[b.id] ?? 0)} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: { ...r.pose, [b.id]: +e.target.value } })), "Pose", "rig-pose:" + id + b.id)} /><NumIn v={rig.pose[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: { ...r.pose, [b.id]: x } })), "Pose")} /><KeyBtn id={id} p={"rig.r." + b.id} label={b.name + (twoAngles(rig) ? " side to side" : " turn")} /></label>
      <label className="prop chk"><input type="checkbox" className="char-bone-lock" checked={!!b.lock} onChange={(e) => editBone({ lock: e.target.checked }, e.target.checked ? "Lock bone" : "Unlock bone")} /><span>Lock (does not turn)</span></label>
      <div className="prop"><span>Limits</span><div className="row">
        <input type="number" className="char-bone-min" style={{ width: 56 }} placeholder="min" value={b.min ?? ""} onChange={(e) => editBone({ min: e.target.value === "" ? undefined : +e.target.value }, "Bone limit")} />
        <input type="number" className="char-bone-max" style={{ width: 56 }} placeholder="max" value={b.max ?? ""} onChange={(e) => editBone({ max: e.target.value === "" ? undefined : +e.target.value }, "Bone limit")} />
        <span className="dim">° (empty = free)</span></div></div>
      {end ? <button className={"mini char-pin" + (pinned ? " on" : "")} onClick={togglePin}>{pinned ? "📌 Unpin" : "📌 Pin here"}</button> : null}
      <label className="prop slider" data-k="boneZ" title="How far it swings toward the character's front (1) or back (-1): decides in front of / behind the body for the camera, and foreshortens it"><span>Toward front</span><input type="range" className="char-bone-z" min={-1} max={1} step={0.05} value={rig.z?.[b.id] ?? 0} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, z: { ...(r.z ?? {}), [b.id]: +e.target.value } })), "Swing", "rig-z:" + id + b.id)} /><code>{(rig.z?.[b.id] ?? 0).toFixed(2)}</code><KeyBtn id={id} p={"rig.z." + b.id} label={b.name + " toward front"} /></label>
      <label className="prop slider" data-k="boneVo" title="Its own turn on top of the character's view: the head looks over the shoulder"><span>Own view turn</span><input type="range" className="char-bone-vo" min={-180} max={180} step={1} value={rig.vo?.[b.id] ?? 0} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, vo: { ...(r.vo ?? {}), [b.id]: +e.target.value } })), "Look", "rig-vo:" + id + b.id)} /><NumIn v={rig.vo?.[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, vo: { ...(r.vo ?? {}), [b.id]: x } })), "Look")} /><KeyBtn id={id} p={"rig.v." + b.id} label={b.name + " own view turn"} /></label>
    </> : <p className="dim">Click a bone to select it.</p>}
    <div className="row wrap">
      <button className="mini char-reset-pose" onClick={() => { S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: {}, fw: undefined, root: undefined })), "Reset pose"); S().say("Pose reset at frame " + S().frame + (useBones.getState().autoKey ? " (keyed)" : "")); }}>Reset pose</button>
      <button className="mini char-remove-rig" onClick={removeRig} title="Takes the skeleton off: the art stays as a plain group where it is now">✕ Remove rig (keep the art)</button>
      {rig.pins && Object.keys(rig.pins).length ? <button className="mini char-unpin-all" onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pins: undefined })), "Unpin all")}>Unpin all ({Object.keys(rig.pins).length})</button> : null}
    </div>
  </>;
}

// the selected part: its bone, and the drawing of each of its shapes per view
function PartBox({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), selId = useApp((s) => s.selection[0]), part = partOf(sc, selId), [, bump] = useState(0);
  if (!part) return <p className="dim char-part-hint">The whole character is selected. To give one body part its drawing per view, select that part: Ctrl+click it on the canvas, or click its name in the Scene list on the right.</p>;
  const pr = rig.parts.find((q) => q.node === part.id), shapes = subtree(sc, part.id, []).map((q) => sc.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape");
  const sh = shapes.find((q) => q.id === selId) ?? shapes[0], pe = pr ? effView(rig, viewSide(rig.view).a).get(pr.bone) : undefined, a = pe?.a ?? viewSide(rig.view).a, slot = SLOTS.find((q) => q === a) as Slot | undefined;
  const dr = drawOf(sh), sv = rig.shape?.[part.id] ?? 0, si = Math.round(sv), whole = Math.abs(sv - si) < 1e-6, left = viewSide(rig.view).mirror !== !!pe?.mirror && !!dr?.noMirror;
  const v: Views | null = !dr ? viewsOf(sh) : whole && si > 0 ? dr.sets?.[si - 1] ?? null : left ? { ...(dr.views ?? {}), ...(dr.viewsL ?? {}) } : dr.views ?? null;
  const writeDraw = (nd: Partial<ShapeDraw>, label: string) => { const s0 = S().doc.scene, n = s0.nodes[sh.id] as ShapeNode; S().setScene(setRig({ ...s0, nodes: { ...s0.nodes, [sh.id]: { ...n, extra: { ...(n.extra as object), ...nd } as never } } }, id, (r) => r), label); bump((x) => x + 1); };
  const writeViews = (nv: Views | undefined, label: string) => {      // into the table being shown: base / a shape set / own left drawings
    if (dr && whole && si > 0) { writeDraw({ sets: dr.sets!.map((q, i) => (i === si - 1 ? nv ?? {} : q)) }, label); return; }
    if (dr && left) { const L: Views = {}; for (const q of SLOTS) if (nv && q in nv && nv[q] !== dr.views?.[q]) L[q] = nv[q]; writeDraw({ viewsL: L }, label); return; }
    writeDraw({ views: nv }, label);
  };
  const setShape = (x: number, label = "Shape") => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, shape: { ...(r.shape ?? {}), [part.id]: x } })), label, "rig-s:" + id + part.id);
  const addSet = () => {      // a new shape set: a copy of the current drawings (same points: the slider morphs between them)
    const base = dr?.views ?? { 0: sh.geom }, sets = [...(dr?.sets ?? []), { ...base }], names = [...(dr?.setNames ?? []), "Shape " + (sets.length + 1)];
    writeDraw({ views: base, sets, setNames: names }, "Add shape"); setShape(sets.length, "Add shape");
    S().say(`Shape ${sets.length + 1} of "${sh.name}": edit its points (Edit points, D); the Shape slider morphs between the shapes`);
  };
  const rebind = (bone: string) => {
    const s0 = S().doc.scene, r = rigOf(s0.nodes[id])!, M = poseBones(withPins(viewRig(r), viewSide(r.view).a), viewSide(r.view).a), n = s0.nodes[part.id], rr = (n.t.rot * Math.PI) / 180;
    let pm: Aff = [Math.cos(rr) * n.t.sx, Math.sin(rr) * n.t.sx, -Math.sin(rr) * n.t.sy, Math.cos(rr) * n.t.sy, n.t.x, n.t.y]; if (viewSide(r.view).mirror) pm = affMul([-1, 0, 0, 1, 0, 0], pm);
    S().setScene(setRig(s0, id, (q) => ({ ...q, parts: [...q.parts.filter((x) => x.node !== part.id), { node: part.id, bone, bind: affMul(affInv(M.get(bone)!), pm) }] })), "Bind part");
  };
  const fromNeighbour = () => {      // copy the nearest drawn view (same points: turning morphs), then edit it with Edit points / Pen
    if (slot === undefined || !sh) return;
    const have = SLOTS.filter((q) => v && q in v && v[q]); const src = have.sort((x, y) => Math.abs(x - slot) - Math.abs(y - slot))[0];
    writeViews({ ...(v ?? {}), [slot]: src !== undefined ? v![src] : sh.geom }, "Draw view " + VIEW_NAMES[slot]);
    S().say(`${VIEW_NAMES[slot]} view of "${sh.name}": edit its points (Edit points, D) - turning between views morphs the outline`);
  };
  return <>
    <div className="prop"><span>Part</span><b className="char-part-name">{part.name}</b></div>
    <label className="prop"><span>Bone</span><select className="char-part-bone" value={pr?.bone ?? ""} onChange={(e) => rebind(e.target.value)}><option value="" disabled>(not bound)</option>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    {pr ? <BendBox id={id} rig={rig} part={part.id} /> : null}
    {sh ? <>
      <div className="prop"><span>Shape</span><b>{sh.name}</b></div>
      <div className="row char-slots">{SLOTS.map((q) => { const st = !v || !(q in v) ? "empty" : v[q] === null ? "hidden" : "drawn"; return <button key={q} data-slot={q} data-state={st} className={"mini char-slot " + st + (slot === q ? " on" : "")} title={`${VIEW_NAMES[q]}: ${st}`} onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, view: q })), "View " + VIEW_NAMES[q], "rig-view:" + id)}>{VIEW_NAMES[q]}{st === "drawn" ? " ✓" : st === "hidden" ? " ∅" : ""}</button>; })}</div>
      {slot === undefined ? <p className="dim">Go to a drawn view (Front, 3/4, Side, 3/4 back, Back) to draw this part for it.</p> : <div className="row wrap">
        <button className="mini char-draw-view" onClick={fromNeighbour} title="Copy the nearest drawn view into this one, then edit its points">✎ Draw {VIEW_NAMES[slot]} (start from neighbour)</button>
        <button className="mini char-hide-view" onClick={() => writeViews({ ...(v ?? { 0: sh.geom }), [slot]: null }, "Hide in view")}>∅ Hide in this view</button>
        {v && slot in v ? <button className="mini char-clear-view" onClick={() => { const nv = { ...v }; delete nv[slot]; writeViews(Object.keys(nv).length ? nv : undefined, "Clear view"); }}>Clear</button> : null}
      </div>}
      <p className="dim">Empty views use the nearest drawn one; the left side uses the right side mirrored.</p>
      <div className="prop"><span>Shapes</span><div className="row wrap char-sets">{["Base", ...(dr?.setNames ?? [])].map((nm, i) => <button key={i} data-set={i} className={"mini char-set" + (whole && si === i ? " on" : "")} onClick={() => setShape(i)}>{nm}</button>)}<button className="mini char-add-set" onClick={addSet} title="A new shape for this part (hand fist, point, mouth open...), starting as a copy">＋ Shape</button></div></div>
      {dr?.sets?.length ? <label className="prop slider" data-k="partShape"><span>Shape</span><input type="range" className="char-shape" min={0} max={dr.sets.length} step={0.01} value={sv} onChange={(e) => setShape(+e.target.value)} /><code>{sv.toFixed(2)}</code><KeyBtn id={id} p={"rig.s." + part.id} label={part.name + " shape"} /></label> : null}
      {dr ? <label className="prop chk" title="Details that must not be mirrored (a badge, a hair parting, a sword on one hip): the left-side views get their own drawings (draw them while viewing from the left)"><input type="checkbox" className="char-nomirror" checked={!!dr.noMirror} onChange={(e) => writeDraw({ noMirror: e.target.checked }, "Own left drawings")} /><span>Own drawings for the left side</span></label> : null}
    </> : null}
  </>;
}

// props: objects in a hand (or on any bone) that follow it everywhere
// Bend with joints (B1): the part follows 2+ bones and bends round the joint in one piece (GPU mesh); off = rigid (hands, heads)
function BendBox({ id, rig, part }: { id: Id; rig: Rig; part: Id }) {
  const pr = rig.parts.find((q) => q.node === part)!, on = !!pr.skin, bones = on ? [...new Set([pr.bone, ...pr.skin!.bones])] : [], soft = pr.skin?.soft ?? 0.5, [, bump] = useState(0);
  const set = (v: boolean, sft = soft, bl?: string[]) => { S().setScene(setPartSkin(S().doc.scene, id, part, v, sft, bl ?? (on ? pr.skin!.bones : limbPair(rig, pr.bone) ?? undefined)), v ? "Bend with joints" : "Rigid part", v && on ? "bend:" + part : null); bump((x) => x + 1); };
  const name = (b: string) => rig.bones.find((q) => q.id === b)?.name ?? b;
  return <>
    <label className="prop check"><input type="checkbox" className="char-bend" checked={on} onChange={(e) => set(e.target.checked)} /><span>Bend with joints</span></label>
    {on ? <>
      <label className="prop slider"><span>Smoothness</span><input type="range" className="char-bend-soft" min={0} max={1} step={0.05} value={soft} onChange={(e) => set(true, Number(e.target.value))} /><b>{soft.toFixed(2)}</b></label>
      <div className="row wrap char-bend-bones"><span className="dim">Bones:</span>{bones.map((b) => <button key={b} className="mini char-bend-bone" data-bone={b} disabled={b === pr.bone} title={b === pr.bone ? "Its own bone (always)" : "Remove"} onClick={() => set(true, soft, bones.filter((q) => q !== b))}>{name(b)}{b === pr.bone ? "" : " ×"}</button>)}
        <select className="mini char-bend-add" value="" onChange={(e) => e.target.value && set(true, soft, [...bones, e.target.value])}><option value="">+ add bone</option>{rig.bones.filter((b) => !bones.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
    </> : null}
  </>;
}
function PropsBox({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), [bone, setBone] = useState(rig.bones.some((b) => b.id === "haR") ? "haR" : rig.bones[rig.bones.length - 1]?.id ?? ""), [obj, setObj] = useState(""), [open, setOpen] = useState<string | null>(null);
  const props = propsOfChar(sc, id), others = sc.root.filter((q) => q !== id && sc.nodes[q] && !rigOf(sc.nodes[q]) && sc.nodes[q].visible && !(sc.nodes[q].extra as { isGuide?: boolean } | undefined)?.isGuide);
  const boneName = (b: string) => rig.bones.find((q) => q.id === b)?.name ?? b;
  const add = (k: string) => { const r = addProp(S().doc.scene, id, k, bone); if (!r.id) { S().say("No such bone / character"); return; } S().setScene(r.scene, "Prop: " + k); setOpen(r.id); S().say(`${PROP_KINDS.find((q) => q.id === k)?.label} in ${boneName(bone)} - it follows the hand in every pose, view and animation`); };
  const attach = () => { if (!obj) { S().say("Pick an object to attach first"); return; } S().setScene(attachObject(S().doc.scene, id, obj, bone), "Attach prop"); S().say(`"${sc.nodes[obj]?.name}" attached to ${boneName(bone)} where it is`); setOpen(obj); setObj(""); };
  return <>
    <label className="prop"><span>Hold in</span><select className="prop-bone" value={bone} onChange={(e) => setBone(e.target.value)}>{["haR", "haL"].filter((b) => rig.bones.some((q) => q.id === b)).map((b) => <option key={b} value={b}>{b === "haR" ? "Right hand" : "Left hand"}</option>)}{rig.bones.filter((b) => b.id !== "haR" && b.id !== "haL").map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <div className="prop-grid">{PROP_KINDS.map((k) => <button key={k.id} data-prop={k.id} className="mini prop-kind" title={`Put a ${k.label.toLowerCase()} in the ${boneName(bone)}`} onClick={() => add(k.id)}><b>{k.icon}</b> {k.label}</button>)}</div>
    <div className="row"><select className="prop-obj" value={obj} onChange={(e) => setObj(e.target.value)} style={{ flex: 1 }}><option value="">Your object…</option>{others.map((q) => <option key={q} value={q}>{sc.nodes[q].name}</option>)}</select><button className="mini prop-attach" onClick={attach} title="Attach the object to the chosen bone where it is now (move it to the hand first)">Attach</button></div>
    {props.length ? props.map((p) => { const g = p.info.grip ?? { x: 0, y: 0, rot: 0, s: 1 }, vis = (sc.nodes[p.id]?.opacity ?? 1) > 0.001, grip = (k: keyof typeof g, v: number) => S().setScene(setGrip(S().doc.scene, id, p.id, { ...g, [k]: v }), "Grip", "grip:" + p.id + k);
      return <div key={p.id} className={"prop-row" + (open === p.id ? " open" : "")} data-pid={p.id}>
        <div className="row"><button className="mini" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? "▾" : "▸"}</button><b className="prop-name">{p.name}</b><select className="prop-move" value={p.bone} onChange={(e) => { S().setScene(moveProp(S().doc.scene, id, p.id, e.target.value), "Move prop"); S().say(`${p.name} now in ${boneName(e.target.value)}`); }}>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        {open === p.id ? <>
          <label className="prop chk"><input type="checkbox" className="prop-visible" checked={vis} onChange={(e) => { const s0 = S().doc.scene, n = s0.nodes[p.id]; S().setScene({ ...s0, nodes: { ...s0.nodes, [p.id]: { ...n, opacity: e.target.checked ? 1 : 0 } } }, e.target.checked ? "Show prop" : "Hide prop"); }} /><span>Visible (key it to show / hide it in time)</span><KeyBtn id={p.id} p="opacity" label={p.name + " visible"} /></label>
          {([["x", "Grip: along", -80, 80, 1], ["y", "Grip: across", -80, 80, 1], ["rot", "Grip: turn", -180, 180, 1], ["s", "Size", 0.2, 3, 0.05]] as [keyof typeof g, string, number, number, number][]).map(([k, lab, mn, mx, st]) => <label key={k} className="prop slider"><span>{lab}</span><input type="range" className={"prop-grip-" + k} min={mn} max={mx} step={st} value={g[k]} onChange={(e) => grip(k, +e.target.value)} /><code>{k === "s" ? g[k].toFixed(2) : Math.round(g[k])}</code></label>)}
          <div className="row"><button className="mini prop-detach" onClick={() => { S().setScene(detachProp(S().doc.scene, id, p.id), "Detach prop"); S().say(p.name + " detached - a plain object again, where it was"); }}>Detach</button><button className="mini prop-delete" onClick={() => { S().setScene(deleteNodes(detachProp(S().doc.scene, id, p.id), [p.id]), "Delete prop"); S().say(p.name + " deleted"); }}>Delete</button></div>
        </> : null}
      </div>; }) : <p className="dim">No props yet: pick a hand and click a prop (or attach one of your objects).</p>}
  </>;
}

// the face rig (C6): a face made from sliders - pick a style, shape each feature, expressions, age + details; every slider has its key
// the voice track mixed to samples (for lip-sync)
async function voiceSamples(): Promise<{ L: Float32Array; sr: number; fps: number } | null> {
  const s0 = S().doc.scene, A = audioOf(s0), voice = new Set(A.clips.filter((c) => c.track === "voice").map((c) => c.id)); if (!voice.size) return null;
  const ev = audioEvents(s0).filter((e) => e.clip && voice.has(e.clip));
  for (const e of ev) if (e.key.startsWith("file:")) { const a = e.key.slice(5), d = A.assets?.[a]; if (d) await decodeAsset(a, d.data); }
  const fps = s0.anim?.fps ?? 24, frames = s0.anim?.frames ?? 120, sr = 16000, [L] = mixEvents(ev, (k) => (k.startsWith("file:") ? decoded(k.slice(5)) : sfxPCM(k)), 0, frames / fps, sr);
  return { L, sr, fps };
}
// face rig v2 (owner brief): a step-by-step flow - 1 face type (reshape with Liquify, cut / add head shapes), 2 detail (flat .. detailed),
// 3 age + gender, 4 features (each from the made sliders or an SVG set: a picture picker + a slider morphing between the drawings, plus
// position / size / turn / opacity / line-or-shape, pen editing), 5 expressions + lip-sync (mouth shapes from the voice), 6 colours, 7 build your own
const FACE_TYPES: [string, string, Partial<FaceParams>][] = [["round", "Round", { head: "round", special: "none" }], ["oval", "Oval", { head: "oval", special: "none" }], ["square", "Square", { head: "square", special: "none" }], ["long", "Long", { head: "long", special: "none" }], ["heart", "Heart", { head: "heart", special: "none" }], ["chibi", "Chibi", { head: "chibi", special: "none", headH: 0.92 }], ["animal", "Animal", { head: "round", special: "muzzle", ears: "cat", nose: "none" }], ["beak", "Bird", { head: "round", special: "beak", ears: "none", nose: "none" }]];
const PART_STYLES: Record<PartKey, [keyof FaceParams, string[]]> = { hair: ["hair", ["short", "spiky", "sidepart", "bob", "long", "bun", "bald", "none"]], eyes: ["eyes", ["cartoon", "oval", "anime", "dot", "happy"]], brows: ["brows", ["line", "thick", "angled", "none"]], mouth: ["mouth", ["smile", "lips", "line", "cartoon"]], nose: ["nose", ["button", "dot", "line", "big", "none"]], ears: ["ears", ["round", "pointy", "cat", "none"]] };
const PART_SLIDERS: Record<PartKey, (keyof FaceParams)[]> = { hair: ["hairLen"], eyes: ["eyeSize", "eyeSpacing", "eyeY", "eyeTilt", "lids", "lookX", "lookY", "blink"], brows: ["browThick", "browY", "browTilt"], mouth: ["mouthWidth", "mouthY", "lipThick", "smile", "open"], nose: ["noseSize", "noseY"], ears: ["earSize"] };
const FACE_COLORS: [keyof FaceParams, string][] = [["skin", "Skin"], ["hairColor", "Hair"], ["eyeColor", "Eyes"], ["lip", "Lips"], ["line", "Lines"]];
const FACE_MORE: [string, (keyof FaceParams)[]][] = [["Expression", ["blink", "open", "smile", "angry", "sad", "surprise", "lookX", "lookY"]], ["Age details", ["wrinkles", "bags", "beard", "moustache", "glassesOn", "freckles", "blush"]], ["Head", ["headW", "headH", "jaw", "turn", "lineWidth"]]];
function FaceSlider({ fid, k, P, set }: { fid: Id; k: keyof FaceParams; P: FaceParams; set: (patch: Partial<FaceParams>, lab: string, key?: string) => void }) {
  const d = FACE_KEYS.find((q) => q[0] === k); if (!d) return null;
  const st = d[3] - d[2] > 10 ? 1 : 0.01, v = Number(P[k]) || 0;
  return <label className="prop slider face-slider"><span>{d[1]}</span><input type="range" className={"face-" + String(k)} min={d[2]} max={d[3]} step={st} value={v} onChange={(e) => set({ [k]: +e.target.value } as Partial<FaceParams>, d[1], "face:" + fid + String(k))} /><NumIn v={v} step={st} on={(x) => set({ [k]: x } as Partial<FaceParams>, d[1])} /><KeyBtn id={fid} p={"face." + String(k)} label={d[1]} /></label>;
}
function FeaturePanel({ fid, part, P, set }: { fid: Id; part: PartKey; P: FaceParams; set: (patch: Partial<FaceParams>, lab: string, key?: string) => void }) {
  const sets = faceSets(part), cur = P[`${part}Set`], fs = cur ? faceSet(cur) : undefined, n = fs?.items.length ?? 0, v = Number(P[`${part}V`]) || 0, [style, opts] = PART_STYLES[part];
  const pick = (i: number) => { const f = S().frame, auto = useBones.getState().autoKey; let s1 = setFace(S().doc.scene, fid, { [`${part}V`]: i } as Partial<FaceParams>); if (auto || S().doc.scene.anim?.tracks[fid]?.[`face.${part}V`]) { s1 = setKey(s1, fid, `face.${part}V`, f, i); } S().setScene(s1, `${PART_LABEL[part]}: ${fs?.items[i]?.label ?? fs?.items[i]?.name ?? i}`, null, true); };
  const pieces = () => { const g = S().doc.scene.nodes[fid] as { children: Id[] }; return g.children.filter((c) => { const nm = S().doc.scene.nodes[c]?.name ?? ""; return partOfPiece(nm) === part; }); };
  const line = !!P[`${part}Line`];
  return <div className="face-feature" data-part={part}>
    <label className="prop"><span>Drawings</span><select className={"face-set-" + part} value={cur} onChange={(e) => set({ [`${part}Set`]: e.target.value, [`${part}V`]: 0 } as Partial<FaceParams>, PART_LABEL[part] + ": " + (e.target.value ? faceSet(e.target.value)?.label : "made from sliders"))}>
      <option value="">Made from sliders</option>{sets.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select></label>
    {fs ? <>
      <div className="face-set-grid">{fs.items.map((it, i) => <button key={i} data-i={i} className={"face-set-item" + (Math.round(v) === i ? " on" : "")} title={(it.label ?? it.name) + " - click: use it (keyed when the part is animated or Auto-key is on)"} onClick={() => pick(i)}><img alt={it.name} src={setThumb(fs, i)} /><small>{it.label ?? it.name}</small></button>)}</div>
      <label className="prop slider face-slider"><span>Drawing (morph)</span><input type="range" className={"face-drawing-" + part} min={0} max={Math.max(0, n - 1)} step={0.01} value={v} onChange={(e) => set({ [`${part}V`]: +e.target.value } as Partial<FaceParams>, PART_LABEL[part] + ": drawing", "face:" + fid + part + "V")} /><NumIn v={v} step={0.01} on={(x) => set({ [`${part}V`]: x } as Partial<FaceParams>, PART_LABEL[part] + ": drawing")} /><KeyBtn id={fid} p={`face.${part}V`} label={PART_LABEL[part] + ": drawing"} /></label>
    </> : <>
      <label className="prop"><span>Style</span><select className={"face-pick-" + String(style)} value={P[style] as string} onChange={(e) => set({ [style]: e.target.value } as Partial<FaceParams>, PART_LABEL[part] + ": " + e.target.value)}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
      {PART_SLIDERS[part].map((k) => <FaceSlider key={String(k)} fid={fid} k={k} P={P} set={set} />)}
    </>}
    {(["Dx", "Dy", "Sc", "Rot", "Op"] as const).map((x) => <FaceSlider key={x} fid={fid} k={`${part}${x}` as keyof FaceParams} P={P} set={set} />)}
    <div className="row wrap">
      <button className={"mini face-line" + (line ? " on" : "")} data-part={part} title="Line: the part is drawn as outlines only; Shape: filled shapes" onClick={() => set({ [`${part}Line`]: line ? 0 : 1 } as Partial<FaceParams>, PART_LABEL[part] + (line ? ": shapes" : ": lines"))}>{line ? "▭ Lines (click: shapes)" : "◼ Shapes (click: lines)"}</button>
      <button className="mini face-pen" title="Select this part's shapes and edit their points with the pen (or move / scale / turn them, change fill / stroke / opacity in Properties): your edit stays part of the face" onClick={() => { const ids = pieces(); if (!ids.length) { S().say("This part has no shapes in this view"); return; } S().select(ids); S().setTool("direct"); S().say(`${PART_LABEL[part]}: ${ids.length} shape(s) selected - drag points (Pen adds points), or use Transform / Properties; Esc = done`); }}>✒ Edit with pen</button>
      {P.edits && Object.keys(P.edits).some((k) => partOfPiece(k.replace(/_\d+$/, "").replace(/_/g, " ")) === part) ? <button className="mini face-reset" onClick={() => S().setScene(resetEdits(S().doc.scene, fid, part), "Reset hand edits")}>↺ Undo my edits on this part</button> : null}
    </div>
  </div>;
}
export function FaceBox({ charId }: { charId: Id | null }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), [part, setPart] = useState<PartKey>("eyes"), [more, setMore] = useState(""), [ready, setReady] = useState(faceSets().length > 0);
  useEffect(() => { if (!ready) void loadFaceSets().then(() => setReady(true)); }, [ready]);
  const fid = charId ? faceOfChar(sc, charId) : faceIn(sc, sel[0]), P0 = fid ? faceOf(sc.nodes[fid]) : null;
  const host = !charId && !fid && sel.length === 1 && sc.nodes[sel[0]] && !(sc.nodes[sel[0]].extra as { isGuide?: boolean } | undefined)?.isGuide ? sc.nodes[sel[0]] : null;
  const add = (style: string, patch?: Partial<FaceParams>) => {
    const s0 = S().doc.scene, old = charId ? faceOfChar(s0, charId) : null;
    if (old) { const st = FACE_STYLES.find((q) => q.id === style); S().setScene(setFace(s0, old, { ...(st?.p ?? {}), ...(patch ?? {}) }), "Face style: " + (st?.label ?? style)); return; }
    let r: { scene: Scene; id: Id } | null;
    if (host) { r = addFaceTo(s0, host.id, style); if (!r) { S().say("A face can't go there (a part of a character: give the character its face instead)"); return; } }
    else r = addFace(s0, charId, style);
    if (patch) r = { ...r, scene: setFace(r.scene, r.id, patch) };
    S().setScene(r.scene, host ? "Face on " + host.name : "Add face"); if (!charId) S().select([r.id]);
    S().say(host ? `Face put on "${host.name}": it moves, turns and sways with it` : charId ? "Face added on the head bone: now go step by step (detail, age and gender, features...)" : "Face added: go step by step below");
  };
  if (!fid || !P0) return <>
    <p className="dim face-hint">{charId ? "Step 1 - pick the face type (it replaces the plain head; every step after it changes this face)." : host ? `Put a face on "${host.name}" (a tree, a cup, a rock… it follows the object's motion and sway): pick a style.` : "Select any object to put a face on it, or pick a face type for a free face (with a Turn slider)."}</p>
    <div className="face-styles">{FACE_STYLES.map((st) => <button key={st.id} data-face={st.id} className="mini face-style" title={"Start from the " + st.label + " face"} onClick={() => add(st.id)}>{st.label}</button>)}</div></>;
  const P = { ...DEFAULT_FACE, ...P0 };
  const set = (patch: Partial<FaceParams>, lab: string, key?: string) => S().setScene(setFace(S().doc.scene, fid, patch), lab, key ?? null);
  const keyAll = (patch: Partial<FaceParams>, lab: string) => { const f = S().frame; let s1 = setFace(S().doc.scene, fid, patch); for (const k in patch) { const v = (patch as Record<string, unknown>)[k]; if (typeof v === "number") s1 = setKey(s1, fid, "face." + k, f, v); } S().setScene(s1, lab, null, true); S().say(`◆ ${lab}: keyed at frame ${f}`); };
  const K = (s1: Scene, i: Id, p: string, f: number, v: number) => setKey(s1, i, p, f, v);
  const anim = () => { const s0 = S().doc.scene; return { ...s0, anim: s0.anim ?? { fps: 24, frames: 120, tracks: {} } }; };
  const blinks = () => { const s0 = anim(); S().setScene(autoBlink(s0, fid, S().frame, s0.anim!.frames, K), "Auto blinks", null, true); S().say("Blinks keyed every ~3 s from the playhead to the end (Blink row in the timeline)"); };
  const lipsShapes = async () => { const v = await voiceSamples(); if (!v) { S().say("Add a voice clip first (Audio > Voice track): its sounds pick the mouth shapes"); return; } await loadFaceSets(); const names = visemesFromAudio(v.L, v.sr, v.fps); S().setScene(keyVisemes(anim(), fid, names, 0, K), "Lip-sync (mouth shapes)", null, true); S().say(`Lip-sync: ${names.length} frames sorted into the 12 mouth shapes (hold keys on "Mouth / lips: drawing") - fix any frame with the mouth-shape buttons`); };
  const lipsOpen = async () => { const v = await voiceSamples(); if (!v) { S().say("Add a voice clip first (Audio > Voice track): the mouth then opens with its loudness"); return; } const env = envelope(v.L, v.sr, v.fps); S().setScene(lipSync(anim(), fid, env, 0, K), "Lip-sync", null, true); S().say(`Lip-sync: the mouth opens with the voice (${env.length} frames of "Mouth open" keys)`); };
  const lipSet = P.mouthSet ? faceSet(P.mouthSet) : undefined, vis = lipSet?.visemes ? Object.entries(lipSet.visemes) : null;
  const typeOf = FACE_TYPES.find(([, , q]) => q.head === P.head && (q.special ?? "none") === P.special)?.[0];
  return <div className="face-box" data-face-id={fid}>
    <details className="face-step" open><summary>1 · Face type</summary>
      <div className="face-styles">{FACE_TYPES.map(([id, lab, q]) => <button key={id} data-type={id} className={"mini face-type" + (typeOf === id ? " on" : "")} onClick={() => set(q, "Face type: " + lab)}>{lab}</button>)}</div>
      {(["headW", "headH", "jaw"] as const).map((k) => <FaceSlider key={k} fid={fid} k={k} P={P} set={set} />)}
      <div className="row wrap">
        <button className="mini face-liquify" title="Brush over the head to reshape it (push, twirl, pucker, bloat) - or double-click the head on the canvas" onClick={() => { S().select([fid + "~Head"]); S().setTool("liquify"); S().say("Reshape the head: brush over it (Liquify; [ ] = brush size). Double-click the head does this too"); }}>💧 Reshape head (Liquify)</button>
        <button className="mini face-headpts" onClick={() => { S().select([fid + "~Head"]); S().setTool("direct"); }}>◇ Head points</button>
        <button className="mini face-cutadd" title="Draw circles / rectangles / freehand shapes on the face, then Erase them from the head (sharp edges) or Add them to it" onClick={() => { openBuild(fid); useBuild.setState({ slot: "head" as SlotId }); }}>✂ Erase / add head shapes</button>
        {P.headShapes?.length ? <button className="mini face-headclear" onClick={() => set({ headShapes: [] }, "Clear head shapes")}>Clear head shapes ({P.headShapes.length})</button> : null}
      </div>
    </details>
    <details className="face-step" open><summary>2 · Detail (flat → detailed)</summary>
      <div className="row wrap">{([["Flat", 0], ["Simple", 0.35], ["Normal", 0.5], ["Detailed", 0.8], ["Full detail", 1]] as [string, number][]).map(([l, d]) => <button key={l} data-detail={d} className={"mini face-detail" + (Math.abs(P.detail - d) < 0.02 ? " on" : "")} onClick={() => set({ detail: d }, "Detail: " + l)}>{l}</button>)}</div>
      <FaceSlider fid={fid} k="detail" P={P} set={set} />
    </details>
    <details className="face-step" open><summary>3 · Age and gender</summary>
      <div className="row wrap face-genders">{(["female", "male", "neutral"] as const).map((gd) => <button key={gd} data-gender={gd} className={"mini face-gender" + (P.gender === gd ? " on" : "")} onClick={() => set({ gender: gd }, "Gender: " + gd)}>{gd === "female" ? "♀ Female" : gd === "male" ? "♂ Male" : "Neutral"}</button>)}</div>
      <div className="row wrap face-ages">{AGES.map((a) => <button key={a.id} data-age={a.id} className={"mini face-age" + (Math.abs(P.age - (a.p.age ?? 0)) < 0.02 ? " on" : "")} title={`${a.label}: the same face, only sliders change (Shift = key it)`} onClick={(e) => (e.shiftKey ? keyAll(a.p, a.label) : set(a.p, a.label))}>{a.label}</button>)}</div>
      <FaceSlider fid={fid} k="age" P={P} set={set} />
    </details>
    <details className="face-step" open><summary>4 · Features (SVG sets or sliders)</summary>
      <div className="face-tabs">{PARTS.map((q) => <button key={q} data-part={q} className={"mini face-tab" + (part === q ? " on" : "")} onClick={() => setPart(q)}>{PART_LABEL[q]}{P[`${q}Set`] ? " ★" : ""}</button>)}</div>
      {ready ? <FeaturePanel fid={fid} part={part} P={P} set={set} /> : <p className="dim">Loading the SVG sets…</p>}
    </details>
    <details className="face-step" open><summary>5 · Expressions and lip-sync</summary>
      <div className="row wrap face-exprs">{EXPRESSIONS.map((x) => <button key={x.id} data-expr={x.id} className="mini face-expr" title={`${x.label}: click = set + key it at the playhead`} onClick={() => keyAll(x.p, x.label.replace(/^\S+ /, ""))}>{x.label}</button>)}</div>
      <div className="row wrap"><button className="mini face-blinks" onClick={blinks}>👁 Auto blinks</button><button className="mini face-lipshapes" onClick={() => void lipsShapes()} title="Sorts the voice into the 12 lip-sync mouth shapes (your LipSync sheet) and keys them">🗣 Lip-sync: mouth shapes</button><button className="mini face-lips" onClick={() => void lipsOpen()} title="The mouth opens and closes with the voice's loudness">🗣 Lip-sync: open / close</button></div>
      {vis ? <><div className="face-visemes">{vis.map(([nm, i]) => <button key={nm} data-v={nm} className={"mini face-viseme" + (Math.round(P.mouthV) === i ? " on" : "")} title={`Mouth shape ${lipSet!.items[i]?.label ?? nm}: click = key it at the playhead (hold)`} onClick={() => { const s1 = keyVisemes(S().doc.scene, fid, [nm], S().frame, K, lipSet!.id); S().setScene(setFace(s1, fid, { mouthV: i }), "Mouth shape " + nm, null, true); }}><img alt={nm} src={setThumb(lipSet!, i, 34)} /><small>{lipSet!.items[i]?.label ?? nm}</small></button>)}</div>
        <FaceSlider fid={fid} k="mouthV" P={P} set={set} /></>
        : <p className="dim">Mouth shapes: pick "Lip-sync mouths (12)" in 4 · Features › Mouth (or press Lip-sync: mouth shapes).</p>}
    </details>
    <details className="face-step"><summary>6 · Colours</summary>
      <div className="row wrap">{FACE_COLORS.map(([k, lab]) => <label key={String(k)} className="face-color" title={lab}><input type="color" value={P[k] as string} onChange={(e) => set({ [k]: e.target.value } as Partial<FaceParams>, lab + " colour", "facec:" + fid + String(k))} />{lab}</label>)}</div>
    </details>
    <details className="face-step"><summary>7 · Draw your own parts / start from a ready face</summary>
      <div className="row wrap"><button className="mini face-build" onClick={() => openBuild(fid)} title="Draw your own eyes / mouth / nose / brows / ears with the pen or brush; drawing a slot again adds a state of its slider">✏ Build: draw your own parts</button></div>
      <div className="face-styles">{FACE_STYLES.map((st) => <button key={st.id} data-face={st.id} className="mini face-style" onClick={() => add(st.id)}>{st.label}</button>)}</div>
    </details>
    <div className="face-more">{FACE_MORE.map(([g, ks]) => <div key={g} className="face-group"><button className="mini face-group-btn" data-g={g} onClick={() => setMore(more === g ? "" : g)}>{more === g ? "▾" : "▸"} More: {g}</button>{more === g ? ks.map((k) => <FaceSlider key={String(k)} fid={fid} k={k} P={P} set={set} />) : null}</div>)}</div>
    <p className="dim">Every slider has its ◆ key (Auto-key keys any you change). Double-click the head = Liquify; double-click any other face shape = edit its points. Your edits stay part of the face.</p>
  </div>;
}
// the Build canvas (C7): draw a slot on the canvas (pen / brush / shapes) at the face, "Add as state" puts the drawing in the face; drawing the
// same slot again adds the next state of its slider (morphing in between). The section stays while you draw (the selection changes)
const useBuild = create<{ face: Id | null; slot: SlotId; snap: Set<Id> }>(() => ({ face: null, slot: "mouth", snap: new Set() }));
const SETS_KEY = "t2.faceSets";
const loadSets = (): { name: string; drawn: FaceParams["drawn"] }[] => { try { return JSON.parse(localStorage.getItem(SETS_KEY) || "[]"); } catch { return []; } };
function openBuild(fid: Id) {
  const s0 = S().doc.scene, F = s0.nodes[fid]; useBuild.setState({ face: fid, snap: new Set(Object.keys(s0.nodes)) });
  const W = worldAff(s0, F, false), [x, y] = affApply(W, 0, 0), R = (faceOf(F)?.size ?? 30) * Math.hypot(W[0], W[1]); S().setView({ cx: x, cy: y, zoom: Math.min(8, 260 / Math.max(5, R)) });
  S().select([]); S().setTool("pen"); S().say("Build: pick a slot, draw it on the canvas at the face (Pen, Brush, shapes), then Add as state");
}
const BUILD_TOOLS: [string, string][] = [["pen", "✒ Pen"], ["curve", "〰 Curve"], ["freehand", "✎ Freehand"], ["paintbrush", "🖌 Brush"], ["ellipse", "◯ Ellipse"], ["rect", "▭ Rect"], ["direct", "◇ Edit points"]];
function BuildBox() {
  const { face: fid, slot } = useBuild(), sc = useApp((s) => s.doc.scene), tool = useApp((s) => s.tool), [sets, setSets] = useState(loadSets), [setName, setSetName] = useState("My parts");
  const F = fid ? sc.nodes[fid] : undefined, P0 = faceOf(F); if (!fid || !P0) return <p className="dim">The face is gone. <button className="mini" onClick={() => useBuild.setState({ face: null })}>Close</button></p>;
  const P = { ...DEFAULT_FACE, ...P0 }, snap = useBuild.getState().snap, under = (id: Id) => { let n = sc.nodes[id]; while (n) { if (faceOf(n)) return true; n = n.parent ? sc.nodes[n.parent] : (undefined as never); } return false; };
  const fresh = Object.keys(sc.nodes).filter((id) => !snap.has(id) && sc.nodes[id].kind === "shape" && !under(id) && !(sc.nodes[id].parent && !snap.has(sc.nodes[id].parent!) && sc.nodes[sc.nodes[id].parent!]?.kind === "shape"));
  const headMode = (slot as string) === "head", S0 = BUILD_SLOTS.find((q) => q.id === slot) ?? BUILD_SLOTS[2], states = headMode ? [] : P.drawn?.[slot] ?? [];
  const headShape = (mode: "cut" | "add") => { if (!fresh.length) { S().say("Draw a circle / rectangle / freehand shape on the head first"); return; } const s1 = addHeadShapes(S().doc.scene, fid, fresh, mode); S().setScene(s1, mode === "cut" ? "Erase from head" : "Add to head"); useBuild.setState({ snap: new Set(Object.keys(s1.nodes)) }); S().select([]); S().say(mode === "cut" ? `${fresh.length} shape(s) erased from the head (sharp edge, outlined)` : `${fresh.length} shape(s) added to the head (one outline)`); };
  const add = () => { if (!fresh.length) { S().say("Draw the " + S0.label.toLowerCase() + " on the canvas first (at the face)"); return; } const s1 = addDrawnState(S().doc.scene, fid, slot, fresh); S().setScene(s1, "Build: " + S0.label + " state " + (states.length + 1)); useBuild.setState({ snap: new Set(Object.keys(s1.nodes)) }); S().select([]); S().say(`${S0.label}: state ${states.length + 1} added` + (states.length ? ` - the ${FACE_KEYS.find((q) => q[0] === S0.drive)?.[1] ?? S0.drive} slider now morphs ${states.length + 1} drawings` : " - draw it again (changed) for the next state")); };
  const saveSet = () => { const l = [...sets.filter((q) => q.name !== setName), { name: setName, drawn: P.drawn }]; try { localStorage.setItem(SETS_KEY, JSON.stringify(l)); } catch { /* */ } setSets(l); S().say(`"${setName}" saved to your part sets (use it on any face)`); };
  const dv = Number(P[S0.drive]) || 0, dl = FACE_KEYS.find((q) => q[0] === S0.drive)?.[1] ?? String(S0.drive);
  return <div className="build-box" data-face-id={fid}>
    <div className="face-slots">{BUILD_SLOTS.map((q) => <button key={q.id} data-slot={q.id} className={"mini face-slot" + (q.id === slot ? " on" : "")} onClick={() => useBuild.setState({ slot: q.id })}>{q.label}{P.drawn?.[q.id]?.length ? ` (${P.drawn[q.id]!.length})` : ""}</button>)}<button data-slot="head" className={"mini face-slot" + (headMode ? " on" : "")} onClick={() => useBuild.setState({ slot: "head" as SlotId })}>Head shape{P.headShapes?.length ? ` (${P.headShapes.length})` : ""}</button></div>
    <div className="draw-tools">{BUILD_TOOLS.map(([t, l]) => <button key={t} data-tool={t} className={"mini draw-tool" + (tool === t ? " on" : "")} onClick={() => S().setTool(t)}>{l}</button>)}</div>
    {headMode ? <><div className="row wrap"><button className="mini build-cut" onClick={() => headShape("cut")} title="The shapes you drew are cut out of the head (a sharp edge, with an outline)">✂ Erase from head ({fresh.length} drawn)</button><button className="mini build-addhead" onClick={() => headShape("add")} title="The shapes you drew join the head (one outline round both)">＋ Add to head ({fresh.length} drawn)</button></div>
      {P.headShapes?.length ? <button className="mini build-headclear" onClick={() => S().setScene(setFace(S().doc.scene, fid, { headShapes: [] }), "Clear head shapes")}>Clear head shapes ({P.headShapes.length})</button> : <p className="dim">Draw circles (Ellipse), rectangles or freehand shapes over the head, then Erase or Add.</p>}</> : <>
    <div className="row wrap"><button className="mini build-add" onClick={add} title="The shapes you drew since the last state become the next state of this slot">＋ Add as state {states.length + 1} of {S0.label.toLowerCase()} ({fresh.length} drawn)</button></div>
    {states.length ? <div className="build-states">{states.map((st: DrawnStroke[], i) => <span key={i} className="build-state" data-i={i}><img alt={"state " + (i + 1)} src={"data:image/svg+xml;utf8," + encodeURIComponent(stateSVG(st))} /><small>{states.length > 1 ? Math.round((i / (states.length - 1)) * 100) : 0}</small><button className="mini" title="Remove this state" onClick={() => S().setScene(removeDrawnState(S().doc.scene, fid, slot, i), "Remove state")}>✕</button></span>)}</div> : <p className="dim">No drawing for this slot yet: the made {S0.label.toLowerCase()} shows.</p>}
    {states.length > 1 ? <label className="prop slider face-slider"><span>{dl}</span><input type="range" className="build-drive" min={0} max={1} step={0.01} value={dv} onChange={(e) => S().setScene(setFace(S().doc.scene, fid, { [S0.drive]: +e.target.value } as Partial<FaceParams>), dl, "face:" + fid + S0.drive)} /><code>{Math.round(dv * 100)}</code><KeyBtn id={fid} p={"face." + String(S0.drive)} label={dl} /></label> : null}
    {states.length ? <button className="mini build-clear" onClick={() => S().setScene(removeDrawnState(S().doc.scene, fid, slot, "all"), "Clear slot")}>Use the made {S0.label.toLowerCase()} again</button> : null}</>}
    <div className="row"><input className="build-set-name" value={setName} onChange={(e) => setSetName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} style={{ flex: 1 }} /><button className="mini build-save" onClick={saveSet} disabled={!P.drawn}>Save as part set</button></div>
    {sets.length ? <div className="row wrap">{sets.map((q) => <button key={q.name} className="mini build-use" title="Put this set's drawings on the face" onClick={() => S().setScene(setFace(S().doc.scene, fid, { drawn: q.drawn }), "Use part set")}>{q.name}</button>)}</div> : null}
    <div className="row"><button className="mini build-done" onClick={() => { useBuild.setState({ face: null }); S().setTool("select"); S().select([fid]); }}>✓ Done</button></div>
    <p className="dim">Eyes follow Blink (draw open, then closed); the mouth follows Mouth open (draw closed, half, open: lip-sync drives it); the others have their own "Drawn … (states)" slider.</p>
  </div>;
}

// the pose + animation library (Tooner Studio's 665 poses / 164 animations, loaded the first time the section opens)
let libCache: { lib: MotionLib; thumbs: Record<string, string> } | null = null;
async function loadLib() { if (!libCache) { const [l, t] = await Promise.all([import("../data/stickrigLib.json"), import("../data/stickrigThumbs.json")]); libCache = { lib: (l.default ?? l) as unknown as MotionLib, thumbs: (t.default ?? t) as unknown as Record<string, string> }; } return libCache; }
// your own poses (saved from a character), kept on this computer
const MY_KEY = "t2.myPoses";
const loadMine = (): MyPose[] => { try { return JSON.parse(localStorage.getItem(MY_KEY) || "[]") as MyPose[]; } catch { return []; } };
const saveMine = (l: MyPose[]) => { try { localStorage.setItem(MY_KEY, JSON.stringify(l)); } catch { /* */ } };
const GROUP_LABEL: Record<Group, string> = { body: "Body", head: "Head", arms: "Arms", hands: "Hands", legs: "Legs", feet: "Feet" };
const STYLES: [InStyle, string][] = [["smooth", "Smooth"], ["snappy", "Snappy (overshoot)"], ["elastic", "Elastic (wobble)"], ["bounce", "Bounce"], ["stepped", "Stepped (pop)"], ["linear", "Linear"]];
function LibraryBox({ id, rig }: { id: Id; rig: Rig }) {
  const [data, setData] = useState(libCache), [tab, setTab] = useState<"poses" | "anims">("poses"), [q, setQ] = useState(""), [cat, setCat] = useState(""), [more, setMore] = useState(1), [last, setLast] = useState("");
  const [blend, setBlend] = useState(100), [keyIt, setKeyIt] = useState(true), [turn, setTurn] = useState(false), [loops, setLoops] = useState(2), [speed, setSpeed] = useState(1), [travel, setTravel] = useState(true);
  const [exag, setExag] = useState(1), [mirror, setMirror] = useState(false), [groups, setGroups] = useState<Group[]>(Object.keys(GROUPS) as Group[]), [mine, setMine] = useState(loadMine), [saveName, setSaveName] = useState("My pose"), [saveTags, setSaveTags] = useState("");
  const [useBeh, setUseBeh] = useState(true), [beh, setBeh] = useState<Behaviour>({ ...DEFAULT_BEH, parts: {} }), [animBeh, setAnimBeh] = useState(false);
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  if (!canUseLibrary(rig)) return <p className="dim">The library drives person characters (the stick person, or art rigged as "Person (biped)").</p>;
  if (!data) return <p className="dim lib-loading">Loading 665 poses and 164 animations…</p>;
  const myItems = mine as unknown as LibPose[];
  const list: (LibPose | LibAnim)[] = tab === "poses" ? [...myItems, ...data.lib.poses] : data.lib.anims, cats = [...new Set(list.map((x) => x.cat))];
  const ql = q.trim().toLowerCase(), shown = list.filter((x) => (!cat || x.cat === cat) && (!ql || (x.n + " " + x.cat + " " + x.id + " " + ((x as unknown as MyPose).tags ?? "")).toLowerCase().includes(ql))), N = 60 * more;
  const popt = { exaggerate: exag, mirror, groups };
  const parts = groups.length === 6 ? "" : " (" + groups.map((g) => GROUP_LABEL[g]).join(", ") + ")";
  const usePose = (p: LibPose | MyPose) => { const fr = S().frame; S().setScene(applyLibPose(S().doc.scene, id, p as LibPose, { u: blend / 100, key: keyIt, frame: fr, turn, beh: useBeh ? beh : undefined, ...popt }), "Pose: " + p.n, null, true); setLast(p.id); if (S().tool !== "bones") S().setTool("bones");
    S().say(`Pose "${p.n}"${parts}${blend < 100 ? ", " + blend + "% blend" : ""}${exag !== 1 ? ", exaggerate " + exag.toFixed(2) : ""}${mirror ? ", mirrored" : ""}${keyIt ? " keyed at frame " + fr + (useBeh ? " (" + beh.style + " in-between)" : "") : ""}`); };
  const useAnim = (a: LibAnim) => { const fr = S().frame, r = applyLibAnim(S().doc.scene, id, a, { start: fr, loops, speed, travel, beh: animBeh ? beh : undefined, ...popt }); S().setScene(r.scene, "Animation: " + a.n, null, true); setLast(a.id); if (S().tool !== "bones") S().setTool("bones"); if (!S().timeline) useApp.setState({ timeline: true }); S().say(`Animation "${a.n}"${parts}: frames ${fr} - ${r.end}${a.loop ? ` (${loops} loop${loops > 1 ? "s" : ""})` : ""}${mirror ? ", mirrored" : ""} - press Space to play`); };
  const savePose = () => { const r = rigOf(S().doc.scene.nodes[id]); if (!r) return; const nm = saveName.trim() || "My pose", item: MyPose = { id: "my_" + Date.now().toString(36), n: nm, cat: "Mine", tags: saveTags.trim(), native: capturePose(r) }, l = [item, ...mine]; setMine(l); saveMine(l); S().say(`"${nm}" saved in your poses (category Mine)`); };
  const delMine = (pid: string) => { const l = mine.filter((m) => m.id !== pid); setMine(l); saveMine(l); S().say("Removed from your poses"); };
  const restPose = () => { const s0 = S().doc.scene, fr = S().frame; let s1 = setRig(s0, id, (r) => ({ ...r, pose: {}, fw: undefined, root: undefined })); if (keyIt) s1 = applyLibPose(s1, id, { id: "rest", n: "Rest", cat: "Mine", native: capturePose(rigOf(s1.nodes[id])!) } as MyPose as never, { key: true, frame: fr, beh: useBeh ? beh : undefined, groups }); S().setScene(s1, "Rest pose", null, true); S().say("Rest pose" + (keyIt ? " keyed at frame " + fr : "")); };
  const setB = (p: Partial<Behaviour>) => setBeh({ ...beh, ...p });
  return <>
    <div className="seg lib-tabs"><button className={tab === "poses" ? "on" : ""} data-tab="poses" onClick={() => { setTab("poses"); setCat(""); setMore(1); }}>Poses ({data.lib.poses.length + mine.length})</button><button className={tab === "anims" ? "on" : ""} data-tab="anims" onClick={() => { setTab("anims"); setCat(""); setMore(1); }}>Animations ({data.lib.anims.length})</button></div>
    <div className="row"><input className="lib-search" placeholder="Search: walk, sit, punch, happy…" value={q} onChange={(e) => { setQ(e.target.value); setMore(1); }} style={{ flex: 1 }} /></div>
    <label className="prop"><span>Category</span><select className="lib-cat" value={cat} onChange={(e) => { setCat(e.target.value); setMore(1); }}><option value="">All ({list.length})</option>{cats.map((c) => <option key={c} value={c}>{c} ({list.filter((x) => x.cat === c).length})</option>)}</select></label>
    {tab === "poses" ? <label className="prop slider" title="0% = as it is, 100% = the pose"><span>Blend</span><input type="range" className="lib-blend" min={0} max={100} value={blend} onChange={(e) => setBlend(+e.target.value)} /><code>{blend}%</code></label> : null}
    <label className="prop slider" title="Every bone further from its rest (1 = as drawn, 0 = rest, 2 = twice)"><span>Exaggerate</span><input type="range" className="lib-exag" min={0} max={2} step={0.05} value={exag} onChange={(e) => setExag(+e.target.value)} /><code>{exag.toFixed(2)}</code></label>
    <label className="prop chk"><input type="checkbox" className="lib-mirror" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /><span>Mirror (left and right exchanged)</span></label>
    <div className="lib-groups" title="Only these body parts take the pose / animation (the others keep theirs)">{(Object.keys(GROUPS) as Group[]).map((g) => <button key={g} data-g={g} className={"mini" + (groups.includes(g) ? " on" : "")} onClick={() => { const n = groups.includes(g) ? groups.filter((x) => x !== g) : [...groups, g]; setGroups(n.length ? n : groups); }}>{GROUP_LABEL[g]}</button>)}</div>
    {tab === "poses" ? <>
      <label className="prop chk"><input type="checkbox" className="lib-key" checked={keyIt} onChange={(e) => setKeyIt(e.target.checked)} /><span>Key it at the playhead</span></label>
      <label className="prop chk" title="Front poses show best from the front, side poses from the side"><input type="checkbox" className="lib-turn" checked={turn} onChange={(e) => setTurn(e.target.checked)} /><span>Turn to the pose's view</span></label>
      <div className="row"><button className="mini lib-rest" onClick={restPose}>↺ Rest pose</button></div>
    </> : <>
      <label className="prop slider"><span>Loops</span><input type="range" className="lib-loops" min={1} max={12} value={loops} onChange={(e) => setLoops(+e.target.value)} /><code>{loops}</code></label>
      <label className="prop slider"><span>Speed</span><input type="range" className="lib-speed" min={0.25} max={3} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} /><code>{speed.toFixed(2)}×</code></label>
      <label className="prop chk" title="Walks / runs move the character forward by their stride (side views)"><input type="checkbox" className="lib-travel" checked={travel} onChange={(e) => setTravel(e.target.checked)} /><span>Move forward (walks, runs)</span></label>
      <label className="prop chk" title="Off: the animation's own timing (linear between its keys). On: every key gets the In-between settings below"><input type="checkbox" className="lib-animbeh" checked={animBeh} onChange={(e) => setAnimBeh(e.target.checked)} /><span>Use the in-between settings</span></label>
    </>}
    <details className="lib-how"><summary>How to change a pose or an animation afterwards</summary><ol>
      <li>The poses / animations are made of the character's own bones: every key is on the timeline (⏱ Timeline, one row per bone).</li>
      <li>Go to a frame (between two keys too), take the Pose tool (B) and drag a bone: with Auto-key on it is keyed, or press I / ◆ Key pose.</li>
      <li>Change a few parts only: drag a box over bones + I, or apply a pose with only Arms / Legs… lit.</li>
      <li>Move / delete keys on the timeline (click a row name = all its keys, a frame on the ruler = all keys there), Exaggerate / Mirror re-apply.</li>
    </ol></details>
    <p className="dim">{shown.length} {tab === "poses" ? "poses" : "animations"} · click one: {tab === "poses" ? "the character takes the pose" : "its keys go in at the playhead"}</p>
    <div className="lib-grid">{shown.slice(0, N).map((x) => { const isMine = (x as unknown as MyPose).native !== undefined, th = data.thumbs[(tab === "poses" ? "p:" : "a:") + x.id]; return <button key={x.id} data-lib={x.id} className={"lib-item" + (last === x.id ? " on" : "") + (isMine ? " mine" : "")} title={`${x.n} · ${x.cat}${isMine ? "" : "v" in x && x.v === "f" ? " · front" : tab === "poses" ? " · side" : (x as LibAnim).loop ? " · loop" : ""}`} onClick={() => (tab === "poses" ? usePose(x as LibPose) : useAnim(x as LibAnim))}>{th ? <img src={"data:image/png;base64," + th} alt="" /> : <b className="lib-mine-ico">★</b>}<span>{x.n}</span>{isMine ? <i className="lib-del" title="Remove from your poses" onClick={(e) => { e.stopPropagation(); delMine(x.id); }}>✕</i> : null}</button>; })}</div>
    {shown.length > N ? <button className="mini lib-more" onClick={() => setMore(more + 1)}>Show more ({shown.length - N} left)</button> : null}
    {tab === "poses" ? <div className="lib-save"><b>Save to my library</b>
      <label className="prop"><span>Name</span><input className="lib-save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} /></label>
      <label className="prop"><span>Tags</span><input className="lib-save-tags" placeholder="happy, sit…" value={saveTags} onChange={(e) => setSaveTags(e.target.value)} /></label>
      <button className="mini lib-save-btn" onClick={savePose}>💾 Save current pose</button></div> : null}
    <div className="lib-beh"><label className="prop chk" title="How the character gets from its last key to a keyed pose"><input type="checkbox" className="lib-usebeh" checked={useBeh} onChange={(e) => setUseBeh(e.target.checked)} /><b>In-between</b></label>
      {useBeh || animBeh ? <>
        <label className="prop"><span>Style</span><select className="lib-style" value={beh.style} onChange={(e) => setB({ style: e.target.value as InStyle })}>{STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="prop slider" title="How strong the overshoot / wobble / bounce is"><span>Strength</span><input type="range" className="lib-strength" min={0} max={1} step={0.05} value={beh.amount} onChange={(e) => setB({ amount: +e.target.value })} /><code>{beh.amount.toFixed(2)}</code></label>
        <label className="prop slider" title="Breaks: the old pose holds this share of the gap before it moves"><span>Hold (breaks)</span><input type="range" className="lib-hold" min={0} max={0.9} step={0.05} value={beh.hold} onChange={(e) => setB({ hold: +e.target.value })} /><code>{beh.hold.toFixed(2)}</code></label>
        <label className="prop slider" title="A small wind-up the other way before the move"><span>Anticipation</span><input type="range" className="lib-antic" min={0} max={1} step={0.05} value={beh.anticipate} onChange={(e) => setB({ anticipate: +e.target.value })} /><code>{beh.anticipate.toFixed(2)}</code></label>
        <label className="prop slider" title="Frames: parts further from the body arrive later (arms, then forearms, then hands)"><span>Overlap</span><input type="range" className="lib-overlap" min={0} max={4} step={0.25} value={beh.overlap} onChange={(e) => setB({ overlap: +e.target.value })} /><code>{beh.overlap.toFixed(2)}</code></label>
        <div className="lib-perpart"><span className="dim">Per part:</span>{(Object.keys(GROUPS) as Group[]).map((g) => <label key={g} className="prop"><span>{GROUP_LABEL[g]}</span><select className={"lib-part-" + g} value={beh.parts?.[g] ?? ""} onChange={(e) => setB({ parts: { ...(beh.parts ?? {}), [g]: (e.target.value || undefined) as InStyle | undefined } })}><option value="">Same</option>{STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>)}</div>
      </> : null}
    </div>
  </>;
}

// the 3D stage: stand in the 3D world, place / turn, the view from the camera, stepping (ones / twos / threes)
function StageBox({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), st = rig.stage, A = sc.anim;
  const setSt = (p: Partial<NonNullable<Rig["stage"]>>, label: string, key?: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, stage: { on: true, x: 0, z: 0, h: 180, face: true, ...(r.stage ?? {}), ...p } })), label, key);
  const turnOn = () => {      // stand where the character is now on the screen (the ground point under its feet), facing the camera
    const s0 = S().doc.scene, n = s0.nodes[id], g = s0.world ? groundAt(s0.world.cam, s0.frame.w, s0.frame.h, n.t.x, n.t.y) : null;
    setSt({ on: true, x: g?.[0] ?? s0.world?.cam.x ?? 0, z: g?.[1] ?? (s0.world ? s0.world.cam.z + 1200 : 0), h: (s0.world?.cam.yaw ?? 0) + 180 }, "Stand in the 3D world");
  };
  const Range = ({ k, label, v, min, max, step = 1, on, p }: { k: string; label: string; v: number; min: number; max: number; step?: number; on: (x: number) => void; p?: string }) =>
    <label className="prop slider" data-k={k}><span>{label}</span><input type="range" className={"char-" + k} min={min} max={max} step={step} value={v} onChange={(e) => on(+e.target.value)} /><code>{Math.round(v)}</code>{p ? <KeyBtn id={id} p={p} label={label} /> : null}</label>;
  return <>
    {!sc.world?.on ? <><p className="dim">No 3D world in this scene.</p><button className="mini char-make-world" onClick={() => S().setScene(applyWorldTemplate(S().doc.scene, "w-street"), "3D street")}>Make a 3D street</button></> : <>
      <label className="prop chk"><input type="checkbox" className="char-stage-on" checked={!!st?.on} onChange={(e) => (e.target.checked ? turnOn() : setSt({ on: false }, "Leave the 3D world"))} /><span>Stand in the 3D world</span></label>
      {st?.on ? <>
        <p className="dim">Stage tool (G): drag it on the ground, Shift + drag to turn it. Its view comes from the camera and where it faces.</p>
        <Range k="stage-x" label="Ground X" v={st.x} min={-4000} max={4000} on={(v) => setSt({ x: v }, "Stage X", "stx:" + id)}  p="rig.stage.x" />
        <Range k="stage-z" label="Ground Z (away)" v={st.z} min={-4000} max={8000} on={(v) => setSt({ z: v }, "Stage Z", "stz:" + id)}  p="rig.stage.z" />
        <Range k="stage-h" label="Facing (deg)" v={((st.h % 360) + 360) % 360} min={0} max={359} on={(v) => setSt({ h: v }, "Facing", "sth:" + id)}  p="rig.stage.h" />
        <Range k="stage-height" label="Height (world)" v={st.height ?? 170} min={20} max={600} on={(v) => setSt({ height: v }, "Stage height", "stht:" + id)}  p="rig.stage.height" />
        <label className="prop chk"><input type="checkbox" className="char-stage-face" checked={st.face !== false} onChange={(e) => setSt({ face: e.target.checked }, "View from the camera")} /><span>View from the camera (else the View slider)</span></label>
        <label className="prop chk"><input type="checkbox" className="char-stage-snap" checked={!!st.snap} onChange={(e) => setSt({ snap: e.target.checked }, "Snap views")} /><span>Snap to the drawn views (no in-betweens)</span></label>
        <label className="prop chk" title="With keys on Ground X / Z: it faces the way it moves (and keeps facing that way when it stops)"><input type="checkbox" className="char-stage-auto" checked={!!st.auto} onChange={(e) => setSt({ auto: e.target.checked }, "Turn to where it walks")} /><span>Turn to where it walks</span></label>
      </> : null}
    </>}
    <div className="prop"><span>Animate on</span><div className="seg char-step">{[1, 2, 3].map((k) => <button key={k} data-v={k} className={(rig.step ?? 1) === k ? "on" : ""} onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, step: k })), "Animate on " + k)}>{["ones", "twos", "threes"][k - 1]}</button>)}</div></div>
    {A ? <div className="prop"><span>Camera on</span><div className="seg cam-step">{[1, 2, 3].map((k) => <button key={k} data-v={k} className={(A.camStep ?? 1) === k ? "on" : ""} onClick={() => { const s0 = S().doc.scene; S().setScene({ ...s0, anim: { ...s0.anim!, camStep: k } }, "Camera on " + k); S().setFrame(S().frame); }}>{["ones", "twos", "threes"][k - 1]}</button>)}</div></div> : null}
  </>;
}

// B1: an SVG character (named groups = parts) -> placed in the frame, rigged with the template, whole limbs bending with their joints
export function importCharacter(s: Scene, text: string, template: string): { scene: Scene; id: Id | null; bent: Id[]; warnings: string[] } {
  const g = svgPartGroups(s, text, s.frame.w / 2, s.frame.h * 0.92, s.frame.h * 0.7); if (!g.ids.length) return { scene: s, id: null, bent: [], warnings: g.warnings };
  const r = rigSelection(g.scene, g.ids, template); if (!r.id) return { scene: s, id: null, bent: [], warnings: g.warnings };
  const b = autoBend(r.scene, r.id); return { scene: b.scene, id: r.id, bent: b.bent, warnings: g.warnings };
}
// the binding check: every part -> its bone(s); ⚠ = bound to the nearest bone only (its name did not say) - fix it with Attach (A)
function PartsList({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), rows = partsReport(sc, id), tool = useApp((s) => s.tool);
  return <>
    <div className="row"><button className={"mini char-attach-tool" + (tool === "attach" ? " on" : "")} title="Attach tool (A): drag a part onto a bone, or click the part then the bone" onClick={() => S().setTool("attach")}>🔗 Attach tool (A)</button></div>
    <div className="char-parts">{rows.map((r) => <div key={r.id} className={"char-part-row" + (sel.includes(r.id) ? " on" : "") + (r.byName ? "" : " guess")} data-part={r.id} title={r.byName ? "Bound by its name" : "Bound to the nearest bone (its name did not say) - check it; fix with the Attach tool (A)"} onClick={() => S().select([r.id])}>
      <b>{r.name}</b><span>→ {r.bends.length > 1 ? r.bends.join(" + ") + " (bends)" : r.boneName}</span><i>{r.byName ? "✓" : "⚠"}</i></div>)}</div>
  </>;
}
// draw order of the parts for the current view, back (top of the list) to front; drag rows, Ctrl+click several and drag them together
function LayerOrder({ id, rig }: { id: Id; rig: Rig }) {      // pointer drag (HTML5 drag-and-drop is unreliable in the desktop webview)
  const sc = useApp((s) => s.doc.scene), order = partOrder(sc, id), [pick, setPick] = useState<Id[]>([]), [over, setOver] = useState<Id | "end" | null>(null);
  const write = (ids: Id[], all = false) => { S().setScene(setPartOrder(S().doc.scene, id, ids, all), all ? "Layer order: all views" : "Layer order"); };
  const down = (e: React.PointerEvent, q: Id) => {
    if (e.button !== 0) return; const y0 = e.clientY, multi = e.ctrlKey || e.metaKey, mv = pick.includes(q) && !multi ? pick : [q]; let moved = false, tgt: Id | "end" | null = null;
    const at = (ev: PointerEvent): Id | "end" | null => { const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-order]") as HTMLElement | null; return el ? (el.dataset.order as Id | "end") : null; };
    const move = (ev: PointerEvent) => { if (Math.abs(ev.clientY - y0) > 4) moved = true; if (moved) { tgt = at(ev); setOver(tgt); } };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setOver(null);
      if (!moved) { if (multi) setPick(pick.includes(q) ? pick.filter((x) => x !== q) : [...pick, q]); else { setPick([q]); S().select([q]); } return; }
      if (!tgt || mv.includes(tgt as Id)) return; const next = moveInOrder(partOrder(S().doc.scene, id), mv, tgt === "end" ? null : tgt); if (next.join() !== order.join()) write(next);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return <>
    <div className="row"><span className="dim">View: {VIEW_NAMES[nearestSlot(viewSide(rig.view).a)]} (back at the top)</span><button className="mini char-order-all" title="Use this order in every view" onClick={() => write(order, true)}>Copy to all views</button></div>
    <div className="char-order">{order.map((q) => <div key={q} data-order={q} className={"char-order-row" + (pick.includes(q) ? " on" : "") + (over === q ? " over" : "")} data-part={q} onPointerDown={(e) => down(e, q)}>≡ {sc.nodes[q]?.name}</div>)}
      <div data-order="end" className={"char-order-end" + (over === "end" ? " over" : "")}>(drop here = in front of everything)</div></div>
    <p className="dim">Drag a row to put it behind the row you drop it on; Ctrl+click several rows and drag them together. Limbs that swing in front of / behind the body still change places by themselves when they turn.</p>
  </>;
}
// open an example in a new tab and play it (the timeline open, from frame 0)
export async function openExample(id: string) {
  const { CHAR_EXAMPLES: L, exampleDoc } = await import("./charExamples"), ex = L.find((q) => q.id === id); if (!ex) return;
  const r = exampleDoc(ex); S().newTab(r.doc); S().select([r.select]); S().setTool("bones"); useApp.setState({ timeline: true }); S().setFrame(0);
  if (id === "studio") { requestAnimationFrame(() => { fitFrame(); openStudio(r.select); }); return; }      // the views studio open on it
  useApp.setState({ playing: true });
  requestAnimationFrame(fitFrame);
}
const CHAR_EXAMPLES = [
  { id: "views", title: "1 · Turnaround: every view is a drawing" }, { id: "swing", title: "2 · Arms / legs in front of or behind the body" }, { id: "look", title: "3 · Head over the shoulder (own view turn)" },
  { id: "blink", title: "4 · Shape sets: the face blinks (Shape slider)" }, { id: "pose", title: "5 · Posing: turn bones (FK) and reach (IK)" }, { id: "stage", title: "6 · In the 3D world: walk toward the camera, then away" },
  { id: "rig", title: "7 · Rig your own art (person + animal)" }, { id: "keying", title: "8 · Keying every option (◆ buttons, Auto-key, box + I)" },
  { id: "studio", title: "9 · Draw character views (views studio)" }, { id: "library", title: "10 · Pose and animation library (665 poses, 164 animations)" }, { id: "props", title: "11 · Props in hands (coffee, broom, sword…)" }, { id: "face", title: "12 · Face rig: baby, young man, elder by sliders" }, { id: "faceany", title: "13 · Face on anything + Build (a talking tree)" }, { id: "facev2", title: "14 · Face builder: SVG sets, gender, detail, lip-sync shapes" },
  { id: "speed", title: "15 · Speed test: bending with bones (mesh)" },
  { id: "focus", title: "16 · Focus solo: a big scene, one layer soloed" },
  { id: "import", title: "17 · Import an SVG character, attach, bend" },
];

// "▶ Demo" at the top of a section: opens the example that shows every option of that section in use
function Demo({ ids }: { ids: string[] }) {
  return <div className="row wrap char-demo">{ids.map((x) => { const ex = CHAR_EXAMPLES.find((q) => q.id === x)!; return <button key={x} className="mini char-demo-btn" data-ex={x} title={"Opens a demo in a new tab: " + ex.title} onClick={() => openExample(x)}>▶ Demo: {ex.title.replace(/^\d+ · /, "")}</button>; })}</div>;
}
// draw anything right here (an animal, a prop...), fill a shape with a picture, then rig it with your own bones
const DRAW_TOOLS: [string, string][] = [["pen", "✒ Pen"], ["curve", "〰 Curve pen"], ["freehand", "✎ Freehand"], ["paintbrush", "🖌 Brush"], ["rect", "▭ Rect"], ["ellipse", "◯ Ellipse"], ["polygon", "⬡ Polygon"], ["star", "☆ Star"], ["direct", "◇ Edit points"], ["addpt", "+ Point"], ["delpt", "− Point"], ["xform", "⤢ Transform"], ["liquify", "💧 Liquify"], ["gradient", "▦ Gradient"]];
function DrawBox() {
  const tool = useApp((s) => s.tool), file = useRef<HTMLInputElement>(null);
  const picture = async (f?: File) => {
    if (!f) return; const s0 = S().doc.scene, ids = S().selection.flatMap((id) => subtree(s0, id, [])).filter((id) => s0.nodes[id]?.kind === "shape");
    if (!ids.length) { S().say("Select the shape(s) to fill first (the picture is clipped to the shape's outline)"); return; }
    try {
      const t = await textureFromFile(f); rememberTexture(t); let s1 = withTexture(S().doc.scene, t);
      const nodes = { ...s1.nodes }; for (const id of ids) { const n = nodes[id] as ShapeNode, b = geomBox(n.geom), w = Math.max(b.x1 - b.x0, (b.y1 - b.y0) * (t.w / Math.max(1, t.h))); nodes[id] = { ...n, fill: { type: "texture", tex: t.id, scale: w, angle: 0, ox: b.x0, oy: b.y0, bg: null, tint: "#ffffff", tintAmount: 0 } }; }
      s1 = { ...s1, nodes }; S().setScene(s1, "Picture into shape"); S().say(`"${t.name}" fills ${ids.length} shape${ids.length > 1 ? "s" : ""} (clipped to the outline) - Properties > Fill: size / angle / offset`);
    } catch (e) { S().say("Could not read the picture: " + (e as Error).message); }
  };
  return <>
    <div className="draw-tools">{DRAW_TOOLS.map(([t, l]) => <button key={t} data-tool={t} className={"mini draw-tool" + (tool === t ? " on" : "")} onClick={() => { S().setTool(t); S().say(l.replace(/^\S+ /, "") + ": " + (mode.tools.find((q) => q.id === t)?.hint ?? "")); }}>{l}</button>)}</div>
    <div className="row wrap"><button className="mini draw-picture" title="Select a shape, then pick a picture: it fills the shape, clipped to its outline (a texture fill)" onClick={() => file.current?.click()}>🖼 Picture into the selected shape…</button>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void picture(f); }} /></div>
    <p className="dim">Draw something, select its pieces, then New character &gt; Rig as "Your own bones (draw them)" and Add bones (K); or animate it with the modifiers (Animate mode).</p>
  </>;
}
function Panel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ch = charOf(sc, sel[0]), rig = rigOf(ch ?? undefined), [tpl, setTpl] = useState("biped");
  const addStick = () => {      // side by side: the next one stands to the right of the last
    const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length, x = s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 220;
    const r = addStickPerson(s0, x, s0.frame.h * 0.85); S().setScene(r.scene, "Add stick person"); S().select([r.id]); S().setTool("bones");
  };
  const svgFile = useRef<HTMLInputElement>(null);
  const importSvg = async (f?: File) => {
    if (!f) return;
    try {
      const r = importCharacter(S().doc.scene, await f.text(), tpl); if (!r.id) { S().say("No parts found in that SVG" + (r.warnings.length ? ": " + r.warnings[0] : "")); return; }
      S().setScene(r.scene, "Import character SVG"); S().select([r.id]); S().setTool("bones");
      const rows = partsReport(r.scene, r.id), guess = rows.filter((q) => !q.byName).length;
      S().say(`"${f.name}": ${rows.length} parts rigged${r.bent.length ? `, ${r.bent.length} bend with their joints` : ""}${guess ? ` - ${guess} bound to the nearest bone (⚠ in Parts and bones): fix with Attach (A)` : ""}`);
    } catch (e) { S().say("Could not read the SVG: " + (e as Error).message); }
  };
  const rigSel = () => {
    if (S().selection.some((id) => charOf(S().doc.scene, id))) { S().say("That is already a character (it has its bones). Select loose art that is not rigged yet."); return; }
    const r = rigSelection(S().doc.scene, S().selection, tpl); if (!r.id) { S().say("Select the art to rig first (its parts: head, body, arms, legs...)"); return; } S().setScene(r.scene, "Rig as " + tpl); S().select([r.id]); S().setTool("bones"); };
  const building = useBuild((b) => b.face), tool = useApp((s) => s.tool), [tab0, setTab0] = useState<CharTab>(() => { try { return (localStorage.getItem("t2.charTab") as CharTab) || "build"; } catch { return "build"; } });
  const all = (tab0 as string) === "all";      // tests only (localStorage t2.charTab = "all"): every tab's sections at once
  const tab: CharTab = building ? "face" : all ? "build" : tab0, setTab = (t: CharTab) => { setTab0(t); try { localStorage.setItem("t2.charTab", t); } catch { /* */ } if (building && t !== "face") useBuild.setState({ face: null }); };
  const noChar = <p className="dim">Select a character (or add one in 🧍 Build & rig).</p>;
  return <div className="char-panel">
    <div className="char-tabs">{CHAR_TABS.map(([id, icon, label]) => <button key={id} data-tab={id} className={"char-tab" + (tab === id ? " on" : "")} title={label} onClick={() => setTab(id)}><span className="ic">{icon}</span><small>{label}</small></button>)}</div>
    <div className="char-body">
      <h4>{CHAR_TABS.find((q) => q[0] === tab)![2]}{ch ? " - " + ch.name : ""}</h4>
      <ToolOptions tool={tool} />
      {tab === "build" ? <>
        <Section id="ch-draw" title="✏ Draw (vector tools, pictures)" defaultOpen={!ch}><DrawBox /></Section>
        <Section id="ch-new" title="✚ New character" defaultOpen={!ch}>
          <Demo ids={["rig"]} />
          <button className="char-add-stick" onClick={addStick}>☺ Add stick person (every view drawn)</button>
          <label className="prop"><span>Rig selected art as</span><select className="char-template" value={tpl} onChange={(e) => setTpl(e.target.value)}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <button className="char-rig-sel" onClick={rigSel}>🦴 Rig the selected art</button>
          <button className="char-import-svg" title="An SVG whose groups are named head, torso, arm_l, hand_r, leg_l, foot_r, tail... - rigged with the template above in one step" onClick={() => svgFile.current?.click()}>📥 Import character SVG…</button>
          <input ref={svgFile} type="file" accept=".svg,image/svg+xml" hidden className="char-svg-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void importSvg(f); }} />
          <p className="dim">Name parts like head, arm_l, hand_r, thigh_l, tail, wing to bind them right away; anything else binds to the nearest bone.</p>
        </Section>
        {ch && rig ? <>
          <Section id="ch-view" title="🔄 View" defaultOpen><Demo ids={["views", "studio"]} /><ViewBar id={ch.id} rig={rig} /></Section>
          <Section id="ch-parts" title="🔗 Parts and bones" defaultOpen><Demo ids={["import"]} /><PartsList id={ch.id} /></Section>
          <Section id="ch-order" title="↕ Layer order" defaultOpen={all}><LayerOrder id={ch.id} rig={rig} /></Section>
          <Section id="ch-part" title="🧩 Part and its views" defaultOpen><Demo ids={["blink", "studio"]} /><PartBox id={ch.id} rig={rig} /></Section>
          <Section id="ch-props" title="✋ Props (objects in hands)" defaultOpen><Demo ids={["props"]} /><PropsBox id={ch.id} rig={rig} /></Section>
        </> : null}
        <Section id="ch-examples" title="▶ Examples - how every feature works" defaultOpen={all}>
          <p className="dim">Each opens in a new tab and plays (Space = play / pause). A note on the canvas says what to watch and which control does it.</p>
          <div className="col char-examples">{CHAR_EXAMPLES.map((ex) => <button key={ex.id} data-ex={ex.id} className="mini char-example" onClick={() => openExample(ex.id)}>{ex.title}</button>)}</div>
        </Section>
      </> : null}
      {tab === "anim" || all ? (ch && rig ? <>
        <Section id="ch-bones" title="🦴 Bones and pose" defaultOpen><Demo ids={["pose", "keying", "swing", "look"]} /><BonesBox id={ch.id} rig={rig} /></Section>
        <Section id="ch-lib" title="📚 Poses and animations (library)" defaultOpen><Demo ids={["library"]} /><LibraryBox id={ch.id} rig={rig} /></Section>
        <Section id="ch-stage" title="🎬 3D stage and timing"><Demo ids={["stage"]} /><StageBox id={ch.id} rig={rig} /></Section>
      </> : noChar) : null}
      {tab === "face" || all ? <>
        {building ? <Section id="ch-build" title="✏ Build the face (draw your own parts)" defaultOpen><Demo ids={["faceany"]} /><BuildBox /></Section> : null}
        <Section id="ch-face" title="🙂 Face (step by step)" defaultOpen><Demo ids={["facev2", "faceany", "face"]} /><FaceBox charId={ch && rig ? ch.id : null} /></Section>
      </> : null}
    </div>
  </div>;
}
// the character panel's tabs (icons on the side): each shows only its own options
type CharTab = "build" | "anim" | "face";
const CHAR_TABS: [CharTab, string, string][] = [["build", "🧍", "Build & rig"], ["anim", "🏃", "Poses & animation"], ["face", "🙂", "Face rig"]];
// the active tool's own options, wherever that tool is used (Liquify modes / size / strength, brush settings, transform)
function ToolOptions({ tool }: { tool: string }) {
  if (tool === "liquify") return <Section id="ch-toolopt-liq" title="💧 Liquify options" defaultOpen><LiquifyPanel /></Section>;
  if (tool === "paintbrush") return <Section id="ch-toolopt-brush" title="🖌 Brush options" defaultOpen><BrushPanel /></Section>;
  if (tool === "xform") return <Section id="ch-toolopt-xform" title="⤢ Transform options" defaultOpen><TransformPanel /></Section>;
  return null;
}
const mode: ModeModule = {
  id: "character",
  tools: [
    { id: "select", label: "Select", key: "V", hint: "Select and move characters / parts" },
    { id: "bones", label: "Pose", key: "B", hint: "Drag a bone's end to turn it, a hand / foot handle to reach (IK; Alt = only that bone), the square hips handle to move the body; double-click a hand / foot = pin it", handler: boneTool("pose") },
    { id: "attach", label: "Attach", key: "A", hint: "Drag a part (or any object) onto a bone - it lights up - and let go: the part follows that bone, the art stays where it is. Or click the part, then the bone. Loose objects are pulled into the character", handler: attachTool },
    { id: "fitjoints", label: "Fit joints", key: "J", hint: "Fit the skeleton to the art: drag a joint (the art stays where it is) - for each drawn view", handler: boneTool("fit") },
    { id: "stage", label: "Stage", key: "G", hint: "Characters in the 3D world: drag on the ground, Shift + drag to turn", handler: stageTool },
    { id: "direct", label: "Edit points", key: "D", hint: "Edit a part's drawing for the current view (its points)", handler: directTool },
    { id: "pen", label: "Pen", key: "P", hint: "Draw / add points (in Character views: the shapes go into the chosen part, only in that view)", handler: penTool },
    { id: "addbones", label: "Add bones", key: "K", hint: "Your own bones: drag from a joint (or empty space) to draw a bone; keep dragging to chain them; then Bind parts to nearest bones", handler: addBoneTool },
    { id: "rect", label: "Rectangle", key: "R", hint: "Drag to draw (Shift = square)", handler: createTool((x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "rect", w: b.w, h: b.h }, b.cx, b.cy, S().fillColor); }) },
    { id: "ellipse", label: "Ellipse", key: "E", hint: "Drag to draw (Shift = circle)", handler: createTool((x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "ellipse", rx: b.w / 2, ry: b.h / 2 }, b.cx, b.cy, S().fillColor); }) },
    { id: "polygon", label: "Polygon", key: "Y", hint: "Drag from the centre", handler: createTool((x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 6, radius: r }, x0, y0, S().fillColor); }, true) },
    { id: "star", label: "Star", key: "S", hint: "Drag from the centre", handler: createTool((x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 5, radius: r, star: 0.45 }, x0, y0, S().fillColor, "Star"); }, true) },
    { id: "curve", label: "Curve pen", key: "Shift+P", hint: "Click points, the curve stays smooth (Alt = corner)", handler: curvePenTool },
    { id: "addpt", label: "Add anchor point", key: "Shift+=", hint: "Click the outline of the selected shape to add a point", handler: anchorTool("add") },
    { id: "delpt", label: "Delete anchor point", key: "Shift+-", hint: "Click an anchor of the selected shape to remove it", handler: anchorTool("delete") },
    { id: "gradient", label: "Gradient", key: "Shift+G", hint: "Drag on the selected shape to set its gradient", handler: gradientTool },
    { id: "freehand", label: "Freehand", key: "N", hint: "Draw freely, smoothed into clean curves", handler: freehandTool },
    { id: "paintbrush", label: "Brush", key: "Shift+B", hint: "Paint vector brush strokes (settings in the Character views bar)", handler: paintBrushTool },
    { id: "liquify", label: "Liquify", key: "Shift+Q", hint: "Brush over the selected part: push, twirl, pucker, bloat, smooth ([ ] = size)", handler: liquifyTool },
    { id: "xform", label: "Free transform", key: "Q", hint: "Scale / rotate / skew / warp the selected part", handler: transformTool },
  ],
  Panel,
};
export default mode;
export type { SceneNode };
