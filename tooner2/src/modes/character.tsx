// Character mode (phase C1: rig core - TOONER2_CHARACTER_PLAN.md). Add the ready-made stick person or rig your own art with a template
// (person, animal, bird, insect, fish / snake); turn the character with the View slider (every view is a drawing: parts swap / morph per
// view, the joints move per view, the draw order changes per view, the left side is the mirror); pose with the Bones tool (FK, IK on hands
// / feet); give any part its drawing for a view ("start from neighbour" keeps the points, so turning morphs).
import { PartPanel } from "../ui/partPanel";
import { View3D, openView3D } from "../ui/view3d";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../ui/store";
import { fitFrame, viewOnChars } from "../ui/actions";
import { Section } from "../ui/Section";
import { GuideButton } from "../ui/guideView";
import { boneTool, keyPoseNow, useBones } from "../ui/boneTool";
import { stageTool } from "../ui/stageTool";
import { autoFitPerson, CharacterEditor, openCharEditor, openNewCharacter, setCharMakers, setEditorGuard, useCharEditor } from "../ui/charEditor";
import { setCharMode, useCharMode, wireCharMode, type CharMode } from "../ui/charMode";
import { partsOf } from "../core/charViews";
import { autoBend, detachAll, svgPartGroups } from "../core/charImport";
import { applyWorldTemplate } from "../world/templates";
import { groundAt } from "../core/stage";
import { textureFromFile, withTexture, rememberTexture } from "../ui/textures";
import { TransformPanel } from "../ui/TransformPanel";
import { LiquifyPanel } from "../ui/liquifyTool";
import { viewFfdTool } from "../ui/viewFfd";
import { SpriteCard, spriteRole } from "../ui/spritePanel";
import { spriteSetOf } from "../core/sprites";
import { BrushPanel } from "../ui/brushTool";
import { openStudio } from "../ui/viewStudio";
import { nearTurn, TurnGrid, turnSlots } from "../ui/turnGrid";
import { Anim3DCards, BoneMapCard, Import3DPanel, useM3 } from "../ui/motion3dPanel";
import { rightSlot } from "../ui/rightSlot";
import { registerEditors, RightDock, wm } from "../ui/editorWindows";
import { LayerManagerPanel } from "../ui/layerManager";
import { MotionClipPanel, commitClips, useMC } from "../ui/motionClipUI";
import { libAnimClip, libPoseClip } from "../core/libClips";
import { mclipsOf, mend, putMClips } from "../core/motionClips";
import { bakeMClip, settleClips } from "../core/motionClipOps";
import { LayerEditorPanel } from "../ui/layerEditor";
import { SpriteEditorPanel, HandPosePanel, openSprite, openHandPose } from "../ui/spriteEditor";
import * as SE from "../core/spriteEls";
import { RigKeyPanel, openMKE } from "../ui/rigKeyEditor";
import { FaceSetupPanel, faceSetupTool } from "../ui/faceSetup";
import { autoMask, faceLayer, headLayers, maskState } from "../core/headLayers";
import { FaceCreatorWindow, openFaceCreator } from "../ui/faceCreator";
import { DexterTurn, DexterWindow, openDexter, pickedDexter } from "../ui/dexterWindow";
import { styleOf } from "../core/bodyMaker/styles";
import { BodyMakerWindow, openBodyMaker } from "../ui/bodyMaker";
import { bodyOf } from "../core/bodyMaker/scene";
import { openTurn, TurnWindow } from "../ui/turnWindow";
import { stepNow, useStep } from "../ui/stepBar";
import { keyTurnAnim, TURN_ANIMS, type TurnAnim } from "../core/turnAnims";
import { fcHeadOf, faceParamsFor, targetOf } from "../core/faceCreator/toScene";
import { setKeys } from "../core/views";
import { groupNodes, subtree } from "../core/doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../core/geom";
import { mirrorPose, SLOTS, TEMPLATES, VIEW_NAMES, autoBindPart, sideOfName, charOf, drawOf, effView, normView, partOf, pinPoint, poseBones, rigOf, setRig, twoAngles, viewRig, viewSide, viewsOf, withPins, type Bone, type Rig, type ShapeDraw, type Slot, type Views } from "../core/rig";
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { removeKeys, setKey } from "../core/anim";
import { addProp, attachObject, detachProp, moveProp, PROP_KINDS, propsOfChar, setGrip } from "../core/props";
import { deleteNodes } from "../core/doc";
import { captureAnim, applyLibPose, canUseLibrary, libMissing, capturePose, keyTurn, DEFAULT_BEH, GROUPS, type Behaviour, type Group, type InStyle, type LibAnim, type LibPose, type MotionLib, type MyPose } from "../core/motionLib";
import type { ModeModule } from "./registry";
import { deformTools, drawTools } from "./drawTools";
import { create } from "zustand";
import { savePreset, usePresetList } from "../ui/presetStore";
import { PresetActions, UserCreatedHead } from "../ui/presetUI";
import { USER_CAT, type Preset } from "../core/presets";
import { applyPose } from "../core/anim";
import { toLib3D } from "../core/lib3d";
import { addStickPerson } from "../core/stickPerson";
import { ComposerWindow, openComposer } from "../ui/composerWindow";
import DEX_READY from "../data/dexReady.json";
import { addDexChar, dexOf } from "../core/dexter/toRig";
import { packCharacter, placeCharacter, type SavedChar } from "../core/myChars";
import { deleteMyChar, exportMyChar, importMyChar, loadMyChars, readMyChar, renameMyChar, saveMyChar, useMyChars } from "../ui/myCharStore";

const S = () => useApp.getState();

// rig the selected art: one group (the character), the template's skeleton fitted to the art's height, every part bound automatically
export function rigSelection(s: Scene, ids: Id[], template: string, fit = true): { scene: Scene; id: Id | null } {      // fit = the joints onto the named parts (off for the SVG import: step 2 does it)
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
  const centres = new Map<Id, [number, number]>();
  for (const pid of (ch as { children: Id[] }).children) {
    const n = g.scene.nodes[pid]; let cx = n.t.x, cy = n.t.y;
    const sh = subtree(g.scene, pid, []).map((q) => g.scene.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape");
    if (sh.length) { let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (const q of sh) { const b = geomBox(q.geom), W = affMul(Pi, worldAff(g.scene, q, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const p = affApply(W, x, y); a0 = Math.min(a0, p[0]); b0 = Math.min(b0, p[1]); a1 = Math.max(a1, p[0]); b1 = Math.max(b1, p[1]); } } cx = (a0 + a1) / 2; cy = (b0 + b1) / 2; }
    centres.set(pid, [cx, cy]);
  }
  // L / R in the names: the character's own sides or the picture's (owner's charactorMain.svg: arm_L on the picture's left = the character's
  // RIGHT arm) - read from the art against the template's R / L bones, so poses and motions are not mirrored (charImport.namesByPicture)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : NaN), kids = (ch as { children: Id[] }).children;
  const bx = (sd: "L" | "R") => avg(rig.bones.filter((b) => b.side === sd).map((b) => M.get(b.id)![4])), px = (sd: "L" | "R") => avg(kids.filter((c) => sideOfName(g.scene.nodes[c]?.name ?? "") === sd).map((c) => centres.get(c)![0]));
  const db = bx("R") - bx("L"), dp = px("R") - px("L"), swap = Number.isFinite(db) && Number.isFinite(dp) && Math.abs(dp) > 1e-6 && Math.sign(db) !== Math.sign(dp);
  for (const pid of kids) {
    const n = g.scene.nodes[pid], [cx, cy] = centres.get(pid)!;
    const bone = autoBindPart(rig, n.name, cx, cy, swap); if (!bone) continue;
    const r = (n.t.rot * Math.PI) / 180, pm: Aff = [Math.cos(r) * n.t.sx, Math.sin(r) * n.t.sx, -Math.sin(r) * n.t.sy, Math.cos(r) * n.t.sy, n.t.x, n.t.y];
    rig.parts.push({ node: pid, bone, bind: affMul(affInv(M.get(bone)!), pm) });
  }
  const sc = { ...g.scene, nodes: { ...g.scene.nodes, [g.id]: { ...ch, name: T.id === "custom" ? "Rigged drawing" : T.label.split(" ")[0], extra: { ...(ch.extra as object), rig } as never } } };
  // the joints onto the named parts (arms, legs, body, head), as the Character Editor's Auto-fit: the bones run along the drawings, so an
  // arm drawn straight down hangs straight down from every side (owner 2026-12-06 "fix the back view arms": the template's arm leans out
  // 10 degrees, so from behind the drawing was 20 degrees off - held out wide). Unnamed art keeps the template (fit it in step 2).
  const fitted = fit && T.id === "biped" ? autoFitPerson(setRig(sc, g.id, (q) => q), g.id) : setRig(sc, g.id, (q) => q);
  return { scene: autoBend(fitted, g.id).scene, id: g.id };      // V4: whole arms / legs (by their names) bend at the elbow / knee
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

// view turns as animation presets: keyed from the playhead with a style (no sudden pop: the view turns over the frames)
const TURNS: [string, number, boolean][] = [["→ Turn right 90°", 90, false], ["← Turn left 90°", -90, false], ["↻ Turn around 180°", 180, false], ["⟳ Full turn 360°", 360, false], ["⟳⟳ Spin twice 720°", 720, false], ["👀 Look back and return", 150, true]];
function TurnPresets({ id }: { id: Id }) {
  const [len, setLen] = useState(12), [style, setStyle] = useState<InStyle>("smooth");
  const go = (label: string, d: number, back: boolean) => { const s0 = S().doc.scene, r = rigOf(s0.nodes[id]); if (!r) return; const f = S().frame, to = r.view + d;
    S().setScene(keyTurn(s0, id, to, f, len, style, 0.5, back), "Turn preset"); S().say(`${label}: frames ${f} - ${f + len} (${style}) - press Space to play`); };
  const [dir, setDir] = useState<1 | -1>(1), anim = (a: TurnAnim) => { const f = S().frame; S().setScene(keyTurnAnim(S().doc.scene, id, a, f, a.len, dir), "Turn animation: " + a.label); S().say(`${a.label}: frames ${f} - ${f + a.len} - press Space to play`); };
  return <div className="turn-presets"><div className="ced-p">Turn animations: the whole body turns softly, the head a little ahead (from the playhead)</div>
    <div className="row wrap">{TURN_ANIMS.map((a) => <button key={a.id} className="mini turn-anim" data-turn-anim={a.id} title={`${a.hint} (${a.len} frames)`} onClick={() => anim(a)}>{a.label}</button>)}<button className="mini" title="Which way it turns" onClick={() => setDir(dir > 0 ? -1 : 1)}>{dir > 0 ? "→ to the right" : "← to the left"}</button></div>
    <span className="ced-p">Or only the view, with your own length and style:</span>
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

// the body turn: the dot widget (turn x up / level / down), the typed angle, keys, the turntable preview
const setTurn = (id: Id, v: number, p: number, label: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, view: nearTurn(r.view, v), pitch: p || undefined })), "View " + label, "rig-view:" + id);
function ViewBar({ id, rig }: { id: Id; rig: Rig }) {
  // the view is NOT limited to 0..359: keys from 358 to 400 turn the short way across the front (a fall / spin keeps its direction)
  const set = (v: number, label = "View") => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, view: v })), label, "rig-view:" + id);
  const [spinning, setSpinning] = useState(false), onCanvas = turnSlots.useShown();
  const spin = () => {      // turntable preview: once round in 3 s, then back (nothing recorded)
    const base = S().doc.scene, t0 = performance.now(), v0 = rig.view; let last = base; setSpinning(true);
    const step = () => {
      if (S().doc.scene !== last) { setSpinning(false); return; }      // something else changed the scene meanwhile: stop, keep that change
      const u = (performance.now() - t0) / 3000; if (u >= 1) { S().preview(base); setSpinning(false); return; }
      S().preview(setRig(base, id, (r) => ({ ...r, view: normView(v0 + u * 360) }))); last = S().doc.scene; requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const { a, mirror } = viewSide(rig.view), p = rig.pitch ?? 0;
  return <>
    <TurnGrid view={rig.view} pitch={p} owned={setKeys(rig.vt)} className="char-turn-grid" w={228} dotClass="char-view-btn" onSet={(v, q, l) => setTurn(id, v, q, l)} />
    <div className="prop view-row" data-k="charView"><span>Turn</span><NumIn className="char-view-num" v={rig.view} on={(x) => set(x)} title="Type any angle (unlimited: 400 = 40 after a full turn)" />°<KeyBtn id={id} p="rig.view" label="View" /></div>
    <div className="prop view-row" data-k="charPitch"><span>Up / down</span><NumIn className="char-pitch-num" step={0.05} v={p} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pitch: Math.max(-1, Math.min(1, x)) || undefined })), "View up / down", "rig-pitch:" + id)} title="-1 = seen from below, 0 = level, 1 = from above (uses the up / down views set in the Character Editor ⑥)" /><KeyBtn id={id} p="rig.pitch" label="Up / down" /></div>
    <p className="dim">{mirror ? "Left side = the mirror of " : ""}{SLOTS.includes(a as Slot) ? VIEW_NAMES[a] : `between ${VIEW_NAMES[SLOTS.filter((q) => q < a).pop()!]} and ${VIEW_NAMES[SLOTS.find((q) => q > a)!]}`}{p ? ` · ${p > 0 ? "from above" : "from below"} ${Math.round(Math.abs(p) * 100)}%` : ""}</p>
    <div className="ced-btns"><button className={"mini char-spin" + (spinning ? " on" : "")} disabled={spinning} onClick={spin}>{spinning ? "⟳ Turning…" : "⟳ Turntable preview"}</button>
      <label className="ced-check" title="The same widget next to the selected character on the canvas"><input type="checkbox" className="char-turn-canvas" checked={onCanvas} onChange={(e) => turnSlots.show(e.target.checked)} /> On the canvas</label></div>
  </>;
}
// Phase 0.7 (owner 2026-12-20 "work as Cartoon Animator or better"): how the drawings change as the character turns. Switch (CTA 360
// Creator): one drawing per drawn angle, moved / sized in between, switched half way (an 8 deg blend). Smooth: blended all the way (for
// drawings with matched points). For the picked part / piece (Ctrl+click = one shape): its own style, Hide at this angle, Copy this angle
// to the next one (the same points - then reshape it there: it morphs smoothly, like CTA's deform / Live2D's warp keys).
// Object mode, a character selected: its turn widget on the canvas, next to it (drag = turn / up-down; Auto-key keys it at the playhead)
function CanvasTurn({ box }: { box: HTMLDivElement | null }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), view = useApp((s) => s.view), mode = useApp((s) => s.mode), playing = useApp((s) => s.playing), cm = useCharMode((q) => q.mode), on = turnSlots.useShown(), hold = useRef<{ left: number; top: number } | null>(null), [, redraw] = useState(0);      // hold: the widget stays put while you drag (the character turns under it)
  const ch = mode === "character" && cm === "object" && !playing && on && box ? charOf(sc, sel[0]) : null, rig = rigOf(ch ?? undefined);
  if (!ch || !rig || !box) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(sc, ch.id, [])) { const n = sc.nodes[q]; if (!n || n.kind !== "shape" || !n.visible) continue; const b = geomBox(n.geom), W = worldAff(sc, n, false); for (const [u, w] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [x, y] = affApply(W, u, w); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
  if (!(x1 > x0)) return null;
  const W = box.clientWidth, H = box.clientHeight, sx = (x: number) => W / 2 + (x - view.cx) * view.zoom, sy = (y: number) => H / 2 + (y - view.cy) * view.zoom, ww = 262, hh = 196;
  let left = sx(x1) + 18; if (left + ww > W - 8) left = sx(x0) - ww - 18; left = Math.max(8, Math.min(W - ww - 8, left)); const top = Math.max(8, Math.min(H - hh - 8, sy(y0))), pos = hold.current ?? { left, top };
  const grab = () => { hold.current = pos; const up = () => { window.removeEventListener("pointerup", up); hold.current = null; redraw((x) => x + 1); }; window.addEventListener("pointerup", up); };
  return <div className="turn-float" style={pos} onPointerDownCapture={grab} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
    <div className="turn-float-hd"><b>Body turn</b><span className="dim">{Math.round(normView(rig.view))}°{rig.pitch ? (rig.pitch > 0 ? " · up " : " · down ") + Math.round(Math.abs(rig.pitch) * 100) + "%" : ""}</span><KeyBtn id={ch.id} p="rig.view" also={rig.pitch ? ["rig.pitch"] : undefined} label="Turn" /><button className="mini turn-float-x" title="Hide (Object › Turn › On the canvas shows it again)" onClick={() => turnSlots.show(false)}>×</button></div>
    <TurnGrid view={rig.view} pitch={rig.pitch ?? 0} owned={setKeys(rig.vt)} w={240} className="turn-float-grid" onSet={(v, q, l) => setTurn(ch.id, v, q, l)} />
  </div>;
}

// Object > Character: take the skeleton off (the art stays as a plain group where it is now, the bone keys go)
function removeRig(id: Id) {
  const s0 = S().doc.scene, n = s0.nodes[id]; const { rig: _r, ...extra } = (n.extra ?? {}) as { rig?: unknown };
  const tracks = s0.anim ? Object.fromEntries(Object.entries(s0.anim.tracks).map(([k, t]) => [k, k === id ? Object.fromEntries(Object.entries(t).filter(([p]) => !p.startsWith("rig."))) : t])) : undefined;
  S().setScene({ ...s0, nodes: { ...s0.nodes, [id]: { ...n, name: n.name + " (art)", extra: extra as never } }, ...(s0.anim ? { anim: { ...s0.anim, tracks: tracks! } } : {}) }, "Remove rig");
  useBones.getState().set({ sel: null, multi: [] }); S().say("Skeleton removed - the art is a plain group now (its bone keys removed)");
}
// Pose mode > Pose: key / rest / mirror / auto-key, the body position
function PoseCard({ id, rig }: { id: Id; rig: Rig }) {
  const autoKey = useBones((s) => s.autoKey), multi = useBones((s) => (s.sel?.char === id ? s.multi : []));
  const setAuto = (on: boolean) => { useBones.getState().set({ autoKey: on }); if (on) keyPoseNow(id, undefined, "Auto-key on: key pose"); else S().say("Auto-key OFF - poses are not keyed when you let go"); };
  const keyed = (label: string) => { if (useBones.getState().autoKey) keyPoseNow(id, undefined, label + " (keyed)"); };
  const pins = rig.pins ? Object.keys(rig.pins).length : 0;
  return <>
    <div className="char-grid2">
      <button className="pri char-key-pose" onClick={() => keyPoseNow(id, undefined, "Key pose")} title="Keys every bone and the body position at the playhead">◆ Key pose</button>
      <button className="char-reset-pose" title="Every bone back to its rest angle, the body back in place" onClick={() => { S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: {}, fw: undefined, root: undefined })), "Rest pose"); keyed("Rest pose"); S().say("Rest pose at frame " + S().frame + (useBones.getState().autoKey ? " (keyed)" : "")); }}>↺ Rest pose</button>
      <button className="char-mirror" title="The pose seen in a mirror (left <-> right)" onClick={() => { S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, ...mirrorPose(r) })), "Mirror pose"); keyed("Mirror pose"); }}>⇋ Mirror</button>
      <button className="char-key-sel" disabled={!multi.length} onClick={() => keyPoseNow(id, multi, "Key bones")} title="Keys the selected bones at the playhead (Pose tool: drag a box over bones, Shift+click adds)">◆ Key {multi.length ? multi.length + " selected" : "selected"}</button>
      <button className="char-unpin-all" disabled={!pins} onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pins: undefined })), "Unpin all")}>📍 Unpin all{pins ? ` (${pins})` : ""}</button>
    </div>
    <label className={"ced-check char-autokey-row" + (autoKey ? " rec" : "")} title="On: the whole pose (every bone + the body) gets keys at the playhead now and each time you let go of a drag"><input type="checkbox" className="char-autokey" checked={autoKey} onChange={(e) => setAuto(e.target.checked)} /><span>{autoKey ? "● Auto-key ON (every bone)" : "Auto-key poses"}</span></label>
    {([["x", "Body side"], ["y", "Body height"]] as [string, string][]).map(([k, lab]) => { const v = (rig.root as Record<string, number> | undefined)?.[k] ?? 0;
      return <label key={k} className="prop slider" data-k={"body-" + k} title="The whole body moved (the square hips handle does the same); pinned hands / feet stay"><span>{lab}</span><input type="range" className={"char-body-" + k} min={-200} max={200} step={1} value={v} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [k]: +e.target.value } })), "Move body", "rig-root:" + id + k)} /><NumIn v={v} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [k]: x } })), "Move body")} /><KeyBtn id={id} p={"rig.root." + k} label={lab} /></label>; })}
  </>;
}
// Pose mode > the selected bone: its turn values (keyable); its setup is in the Character Editor > IK / FK
function BoneCard({ id, rig }: { id: Id; rig: Rig }) {
  const sel = useBones((s) => s.sel), b = sel?.char === id ? rig.bones.find((q) => q.id === sel.bone) : undefined;
  if (!b) return <Card id="bone" title="Selected bone" demo={["swing", "look"]}><p className="ced-p">Click a bone with the Pose tool (B) to turn it here; drag a box over bones to select several.</p></Card>;
  const end = b.role === "hand" || b.role === "foot", pinned = !!rig.pins?.[b.id];
  const togglePin = () => { const pins = { ...(rig.pins ?? {}) }; if (pins[b.id]) delete pins[b.id]; else { const q = pinPoint(rig, b.id); if (q) pins[b.id] = q; } S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pins })), pinned ? "Unpin" : "Pin"); };
  return <Card id="bone" title={<span className="char-bone-name">{b.name}</span>} demo={["swing", "look"]}>
    {twoAngles(rig) ? <label className="prop slider" data-k="boneFw" title="Swing forward (+) / back (-): shows from the side, shortens the limb from the front"><span>Forward / back</span><input type="range" className="char-bone-fw" min={-180} max={180} step={1} value={Math.round(rig.fw?.[b.id] ?? 0)} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, fw: { ...(r.fw ?? {}), [b.id]: +e.target.value } })), "Pose", "rig-fw:" + id + b.id)} /><NumIn v={rig.fw?.[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, fw: { ...(r.fw ?? {}), [b.id]: x } })), "Pose")} /><KeyBtn id={id} p={"rig.f." + b.id} label={b.name + " forward / back"} /></label> : null}
    <label className="prop slider" data-k="boneRot" title={twoAngles(rig) ? (!b.parent ? "The hips carry the whole body: tilts it on screen, the same in every view" : "Turn to the side as seen from the front (from the back it shows mirrored)") : undefined}><span>{!twoAngles(rig) ? "Turn" : !b.parent ? "Tilt (whole body)" : "Side to side"}</span><input type="range" className="char-bone-rot" min={-180} max={180} step={1} value={Math.round(rig.pose[b.id] ?? 0)} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: { ...r.pose, [b.id]: +e.target.value } })), "Pose", "rig-pose:" + id + b.id)} /><NumIn v={rig.pose[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, pose: { ...r.pose, [b.id]: x } })), "Pose")} /><KeyBtn id={id} p={"rig.r." + b.id} label={b.name + (twoAngles(rig) ? " side to side" : " turn")} /></label>
    <label className="prop slider" data-k="boneZ" title="How far it swings toward the character's front (1) or back (-1): decides in front of / behind the body for the camera, and foreshortens it"><span>Toward front</span><input type="range" className="char-bone-z" min={-1} max={1} step={0.05} value={rig.z?.[b.id] ?? 0} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, z: { ...(r.z ?? {}), [b.id]: +e.target.value } })), "Swing", "rig-z:" + id + b.id)} /><code>{(rig.z?.[b.id] ?? 0).toFixed(2)}</code><KeyBtn id={id} p={"rig.z." + b.id} label={b.name + " toward front"} /></label>
    <label className="prop slider" data-k="boneVo" title="Its own turn on top of the character's view: the head looks over the shoulder"><span>Own view turn</span><input type="range" className="char-bone-vo" min={-180} max={180} step={1} value={rig.vo?.[b.id] ?? 0} onChange={(e) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, vo: { ...(r.vo ?? {}), [b.id]: +e.target.value } })), "Look", "rig-vo:" + id + b.id)} /><NumIn v={rig.vo?.[b.id] ?? 0} on={(x) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, vo: { ...(r.vo ?? {}), [b.id]: x } })), "Look")} /><KeyBtn id={id} p={"rig.v." + b.id} label={b.name + " own view turn"} /></label>
    {end ? <div className="ced-btns"><button className={"char-pin" + (pinned ? " on" : "")} onClick={togglePin}>{pinned ? "📌 Unpin" : "📌 Pin here"}</button></div> : null}
    {dexOf(S().doc.scene, id) ? null : <p className="ced-p">Bone setup (name, role, side, limits, lock, IK): <button className="char-bone-setup" onClick={() => { openCharEditor(id, "", "bones"); useCharEditor.setState({ bone: b.id, bones: [b.id] }); }}>🦴 Character Editor › IK / FK</button></p>}
  </Card>;
}

const spriteKey = (id: Id, p: string, label: string) => <KeyBtn id={id} p={p} label={label} />;
// 🦴 Pose: the hand / foot sprites (owner 2026-12-07: "put the hands slider in Pose mode, that's where we make animations"): a chip per
// hand / foot part (the one on the selected bone first), its slider + ◆ key, thumbnails, hand library, import, add the drawing
function HandsFeetCard({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sel = useBones((s) => s.sel), [pick, setPick] = useState<Id | null>(null);
  const parts = rig.parts.map((p) => p.node).filter((q) => sc.nodes[q] && (spriteRole(rig, q) || spriteSetOf(sc.nodes[q])?.list.length)).sort((a, b) => (spriteRole(rig, a) === "hand" ? 0 : 1) - (spriteRole(rig, b) === "hand" ? 0 : 1));      // hands first
  if (!parts.length) return null;
  const onBone = sel?.char === id ? rig.parts.find((p) => p.bone === sel.bone && parts.includes(p.node))?.node : undefined, cur = pick && parts.includes(pick) ? pick : onBone ?? parts[0];
  return <Card id="sprites" title="Hands & feet" note="sprites · keyable" demo={["keying"]}>
    <button className="pri mke-open" data-spropen="1" title="Open the Sprite Editor (Alt+S): every drawing of the hands / feet, sprite keys, Auto by angle; ✋ Hand Pose Editor = Alt+H" onClick={openSprite}>🖐 Sprite Editor <span className="dim">Alt+S</span></button>
    <BoneHandsRow id={id} rig={rig} />
    <div className="char-chips spr-parts">{parts.map((q) => <button key={q} data-part={sc.nodes[q]?.name} className={"char-part-chip" + (q === cur ? " on" : "")} onClick={() => setPick(q)}>{sc.nodes[q]?.name}{spriteSetOf(sc.nodes[q])?.list.length ? ` · ${Math.round(rig.sprite?.[q] ?? 0)}` : ""}</button>)}</div>
    <SpriteCard id={id} rig={rig} partId={cur} keyBtn={spriteKey} />
  </Card>;
}
// 3D-5 bone hands: per hand Sprite hand / Bone hand; "Make bone hands" = both hands, sized and coloured from the character's own hands
function BoneHandsRow({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), hands = SE.handParts(sc, id); if (!hands.length) return null;
  const any = hands.some((h) => rig.bh?.[h.node]), name = sc.nodes[id]?.name ?? "the character";
  const setOn = (part: Id, on: boolean, label: string) => S().setScene(SE.setBoneHand(S().doc.scene, id, part, on), label);
  return <div className="bh-hands" data-bhhands="1">
    <div className="ced-row bh-hrow"><b>Hands</b><GuideButton id="ch-bonehand" /></div>
    {hands.map((h) => <div key={h.node} className="ced-row bh-hrow" data-bhpart={h.label}><span>{h.label}</span><span className="ced-seg"><button className={rig.bh?.[h.node] ? "" : "on"} data-bhmode="sprite" title="Sprite hand: the hand's own drawings (Sprite Editor), switched by keys" onClick={() => setOn(h.node, false, "Sprite hand")}>Sprite hand</button><button className={rig.bh?.[h.node] ? "on" : ""} data-bhmode="bone" title="Bone hand: 22 bones, fingers bend joint by joint (Hand Pose Editor, Alt+H)" onClick={() => setOn(h.node, true, "Bone hand")}>Bone hand</button></span></div>)}
    {!any ? <button className="mini" data-bhmake="1" title="Both hands become bone hands: sized to the wrist, skin / crease / cuff colours taken from the hand's own drawing. Switching back keeps every sprite and key." onClick={() => { let s2 = S().doc.scene; for (const h of hands) s2 = SE.setBoneHand(s2, id, h.node, true); S().setScene(s2, "Make bone hands"); }}>✋ Make bone hands from {name}'s hand</button>
      : <div className="ced-row bh-hrow"><span>Size</span><input type="range" data-bhsize="1" min={0.5} max={1.6} step={0.01} value={rig.bh?.[hands.find((h) => rig.bh?.[h.node])!.node]?.size ?? 1} onChange={(e) => { let s2 = S().doc.scene; for (const h of hands) s2 = SE.setBoneHandOpts(s2, id, h.node, { size: +e.target.value }); S().setScene(s2, "Bone hand size", "bh-size:" + id); }} /><code>{Math.round((rig.bh?.[hands.find((h) => rig.bh?.[h.node])!.node]?.size ?? 1) * 100)}%</code></div>}
    {any ? <button className="mini" data-bhpose="1" style={{ width: "100%" }} onClick={openHandPose}>✋ Hand Pose Editor (fingers, gestures) · Alt+H</button> : null}
  </div>;
}
// a part's shape and its drawings: which table is shown (base / a shape set / own left drawings) and how to write it
function partDraw(sc: Scene, id: Id, rig: Rig, partId: Id, shId: Id | undefined, bump: () => void) {
  const shapes = subtree(sc, partId, []).map((q) => sc.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape"), pr = rig.parts.find((q) => q.node === partId);
  const sh = shapes.find((q) => q.id === shId) ?? shapes[0], pe = pr ? effView(rig, viewSide(rig.view).a).get(pr.bone) : undefined, a = pe?.a ?? viewSide(rig.view).a, slot = SLOTS.find((q) => q === a) as Slot | undefined;
  const dr = sh ? drawOf(sh) : undefined, sv = rig.shape?.[partId] ?? 0, si = Math.round(sv), whole = Math.abs(sv - si) < 1e-6, left = viewSide(rig.view).mirror !== !!pe?.mirror && !!dr?.noMirror;
  const v: Views | null = !sh ? null : !dr ? viewsOf(sh) : whole && si > 0 ? dr.sets?.[si - 1] ?? null : left ? { ...(dr.views ?? {}), ...(dr.viewsL ?? {}) } : dr.views ?? null;
  const writeDraw = (nd: Partial<ShapeDraw>, label: string) => { if (!sh) return; const s0 = S().doc.scene, n = s0.nodes[sh.id] as ShapeNode; S().setScene(setRig({ ...s0, nodes: { ...s0.nodes, [sh.id]: { ...n, extra: { ...(n.extra as object), ...nd } as never } } }, id, (r) => r), label); bump(); };
  const writeViews = (nv: Views | undefined, label: string) => {      // into the table being shown: base / a shape set / own left drawings
    if (dr && whole && si > 0) { writeDraw({ sets: dr.sets!.map((q, i) => (i === si - 1 ? nv ?? {} : q)) }, label); return; }
    if (dr && left) { const L: Views = {}; for (const q of SLOTS) if (nv && q in nv && nv[q] !== dr.views?.[q]) L[q] = nv[q]; writeDraw({ viewsL: L }, label); return; }
    writeDraw({ views: nv }, label);
  };
  return { shapes, pr, sh, slot, dr, sv, si, whole, v, writeDraw, writeViews };
}
// ✎ Edit mode: the selected part - its bone and its shapes (fist / point...); its drawing per view is in the Character Editor's step 6
function PartBox({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), selId = useApp((s) => s.selection[0]), part = partOf(sc, selId), [, setB] = useState(0);
  if (!part) return <p className="dim char-part-hint">The whole character is selected. Click a part (here above or on the canvas) for its bone and its shapes.</p>;
  const { pr, sh, dr, sv, si, whole, writeDraw } = partDraw(sc, id, rig, part.id, selId, () => setB((x) => x + 1));
  const setShape = (x: number, label = "Shape") => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, shape: { ...(r.shape ?? {}), [part.id]: x } })), label, "rig-s:" + id + part.id);
  const addSet = () => {      // a new shape set: a copy of the current drawings (same points: the slider morphs between them)
    if (!sh) return; const base = dr?.views ?? { 0: sh.geom }, sets = [...(dr?.sets ?? []), { ...base }], names = [...(dr?.setNames ?? []), "Shape " + (sets.length + 1)];
    writeDraw({ views: base, sets, setNames: names }, "Add shape"); setShape(sets.length, "Add shape");
    S().say(`Shape ${sets.length + 1} of "${sh.name}": edit its points (Edit points, D); the Shape slider morphs between the shapes`);
  };
  const rebind = (bone: string) => {
    const s0 = S().doc.scene, r = rigOf(s0.nodes[id])!, M = poseBones(withPins(viewRig(r), viewSide(r.view).a), viewSide(r.view).a), n = s0.nodes[part.id], rr = (n.t.rot * Math.PI) / 180;
    let pm: Aff = [Math.cos(rr) * n.t.sx, Math.sin(rr) * n.t.sx, -Math.sin(rr) * n.t.sy, Math.cos(rr) * n.t.sy, n.t.x, n.t.y]; if (viewSide(r.view).mirror) pm = affMul([-1, 0, 0, 1, 0, 0], pm);
    S().setScene(setRig(s0, id, (q) => ({ ...q, parts: [...q.parts.filter((x) => x.node !== part.id), { node: part.id, bone, bind: affMul(affInv(M.get(bone)!), pm) }] })), "Bind part");
  };
  return <>
    <div className="prop"><span>Part</span><b className="char-part-name">{part.name}</b></div>
    <label className="prop"><span>Bone</span><select className="char-part-bone" value={pr?.bone ?? ""} onChange={(e) => rebind(e.target.value)}><option value="" disabled>(not bound)</option>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    {sh ? <>
      <div className="prop"><span>Shape</span><b>{sh.name}</b></div>
      <div className="prop"><span>Shapes</span><div className="row wrap char-sets">{["Base", ...(dr?.setNames ?? [])].map((nm, i) => <button key={i} data-set={i} className={"mini char-set" + (whole && si === i ? " on" : "")} onClick={() => setShape(i)}>{nm}</button>)}<button className="mini char-add-set" onClick={addSet} title="A new shape for this part (hand fist, point, mouth open...), starting as a copy">＋ Shape</button></div></div>
      {dr?.sets?.length ? <label className="prop slider" data-k="partShape"><span>Shape</span><input type="range" className="char-shape" min={0} max={dr.sets.length} step={0.01} value={sv} onChange={(e) => setShape(+e.target.value)} /><code>{sv.toFixed(2)}</code><KeyBtn id={id} p={"rig.s." + part.id} label={part.name + " shape"} /></label> : null}
    </> : null}
    {dexOf(sc, id) ? null : <div className="ced-btns"><button className="char-views-open" title="Its drawing and position in each turn view (front, 3/4, side, back; up / down)" onClick={() => { openCharEditor(id, "", "views"); useCharEditor.setState({ sel: part.id, sels: [part.id] }); }}>🧭 Its views… (Character Editor)</button></div>}
  </>;
}
// Character Editor ⑥ 360 views: the part's drawing per view (draw / hide / clear in this view, own left drawings, morph or swap)
function PartViews({ id, rig, part, onView }: { id: Id; rig: Rig; part: Id; onView: (v: number) => void }) {
  const sc = useApp((s) => s.doc.scene), [shId, setShId] = useState<Id | undefined>(undefined), [, setB] = useState(0);
  const { shapes, sh, slot, dr, v, writeDraw, writeViews } = partDraw(sc, id, rig, part, shId, () => setB((x) => x + 1));
  if (!sh) return <p className="ced-p">This part has no shapes.</p>;
  const fromNeighbour = () => {      // copy the nearest drawn view (same points: turning morphs), then edit it with Edit points / Pen
    if (slot === undefined) return;
    const have = SLOTS.filter((q) => v && q in v && v[q]); const src = have.sort((x, y) => Math.abs(x - slot) - Math.abs(y - slot))[0];
    writeViews({ ...(v ?? {}), [slot]: src !== undefined ? v![src] : sh.geom }, "Draw view " + VIEW_NAMES[slot]);
    S().say(`${VIEW_NAMES[slot]} view of "${sh.name}": edit its points on the canvas (Edit mode, D) - turning between views morphs the outline`);
  };
  return <>
    {shapes.length > 1 ? <label className="ced-row"><span>Shape</span><select className="char-pv-shape" value={sh.id} onChange={(e) => setShId(e.target.value)}>{shapes.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label> : null}
    <div className="row char-slots">{SLOTS.map((q) => { const st = !v || !(q in v) ? "empty" : v[q] === null ? "hidden" : "drawn"; return <button key={q} data-slot={q} data-state={st} className={"mini char-slot " + st + (slot === q ? " on" : "")} title={`${VIEW_NAMES[q]}: ${st} (click = look from there)`} onClick={() => onView(q)}>{VIEW_NAMES[q]}{st === "drawn" ? " ✓" : st === "hidden" ? " ∅" : ""}</button>; })}</div>
    {slot === undefined ? <p className="ced-p">Pick a drawn view (Front, 3/4, Side, 3/4 back, Back) to give this part its own drawing there.</p> : <div className="ced-btns">
      <button className="char-draw-view" onClick={fromNeighbour} title="Copy the nearest drawn view into this one, then edit its points">✎ Own drawing here</button>
      <button className="char-hide-view" onClick={() => writeViews({ ...(v ?? { 0: sh.geom }), [slot]: null }, "Hide in view")} title="No drawing in this view (every view on this side of the turn)">∅ No drawing here</button>
      {v && slot in v ? <button className="char-clear-view" onClick={() => { const nv = { ...v }; delete nv[slot]; writeViews(Object.keys(nv).length ? nv : undefined, "Clear view"); }}>Clear</button> : null}
    </div>}
    <p className="ced-p">Empty views use the nearest drawn one; the left side uses the right side mirrored.</p>
    {dr ? <label className="ced-check" title="Details that must not be mirrored (a badge, a hair parting, a sword on one hip): the left-side views get their own drawings (draw them while viewing from the left)"><input type="checkbox" className="char-nomirror" checked={!!dr.noMirror} onChange={(e) => writeDraw({ noMirror: e.target.checked }, "Own left drawings")} /> Own drawings for the left side</label> : null}
    <label className="ced-row" title="When two views' drawings have different points: morph them (matched automatically) or swap half way"><span>Turning</span><select className="char-morph" value={rig.morph ?? "auto"} onChange={(e) => { S().setScene(setRig(S().doc.scene, id, (q) => ({ ...q, morph: e.target.value as "auto" | "swap" })), "View morph"); S().say(e.target.value === "swap" ? "Turning: drawings with different points swap half way" : "Turning: every drawing morphs into the next view"); }}><option value="auto">Morph (auto-match points)</option><option value="swap">Swap half way</option></select></label>
  </>;
}

// props: objects in a hand (or on any bone) that follow it everywhere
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
// the pose + animation library (Tooner Studio's 665 poses / 164 animations, loaded the first time the section opens)
let libCache: { lib: MotionLib; thumbs: Record<string, string> } | null = null;
async function loadLib() { if (!libCache) { const [l, t] = await Promise.all([import("../data/stickrigLib.json"), import("../data/stickrigThumbs.json")]); libCache = { lib: (l.default ?? l) as unknown as MotionLib, thumbs: (t.default ?? t) as unknown as Record<string, string> }; } return libCache; }
// your own poses (saved from a character), kept on this computer
// K5: your poses / animations are presets (ui/presetStore.ts: a JSON file each), category "User Created"
const useMyPoses = (): (MyPose & { p: Preset<MyPose> })[] => usePresetList<MyPose>("pose").map((p) => ({ ...p.data, id: p.id, n: p.name, cat: USER_CAT, p }));
const GROUP_LABEL: Record<Group, string> = { body: "Body", head: "Head", arms: "Arms", hands: "Hands", legs: "Legs", feet: "Feet" };
const STYLES: [InStyle, string][] = [["smooth", "Smooth"], ["snappy", "Snappy (overshoot)"], ["elastic", "Elastic (wobble)"], ["bounce", "Bounce"], ["stepped", "Stepped (pop)"], ["linear", "Linear"]];
// Angle: the view the character takes when a pose / animation goes on (0 front … 180 back … 270 the other side). The library is the
// depth-converted one (core/lib3d.ts): exactly as drawn from its own view, and still right when the character is turned
type Angle = "keep" | "drawn" | number;
const ANGLES: [Angle, string, string][] = [["keep", "Keep", "As the character is now"], ["drawn", "Drawn", "As drawn: front poses from the front, side poses from the side"], [0, "0", "Front"], [45, "45", "3/4 front"], [90, "90", "Side"], [135, "135", "3/4 back"], [180, "180", "Back"], [225, "225", "3/4 back, other side"], [270, "270", "Other side"], [315, "315", "3/4 front, other side"]];
const drawnView = (p: unknown): number | null => (p && typeof p === "object" && "v" in p ? ((p as { v?: string }).v === "f" ? 0 : 90) : null);
function atAngle(s: Scene, id: Id, a: Angle, drawn: number | null, key: boolean, f: number): Scene {
  const v = a === "keep" ? null : a === "drawn" ? drawn : a; if (v == null) return s;
  const out = setRig(s, id, (r) => ({ ...r, view: v }));
  return key ? setKey(out, id, "rig.view", f, v) : out;
}
function LibraryBox({ id, rig }: { id: Id; rig: Rig }) {
  const [data, setData] = useState(libCache), [tab, setTab] = useState<"poses" | "anims">("poses"), [q, setQ] = useState(""), [cat, setCat] = useState(""), [more, setMore] = useState(1), [last, setLast] = useState("");
  const [blend, setBlend] = useState(100), [keyIt, setKeyIt] = useState(true), [angle, setAngle] = useState<Angle>("keep"), [loops, setLoops] = useState(2), [speed, setSpeed] = useState(1), [travel, setTravel] = useState(true);
  const [exag, setExag] = useState(1), [mirror, setMirror] = useState(false), [groups, setGroups] = useState<Group[]>(Object.keys(GROUPS) as Group[]), mine = useMyPoses(), myAnims = usePresetList<LibAnim>("anim"), [saveName, setSaveName] = useState("My pose"), [saveTags, setSaveTags] = useState("");
  const [useBeh, setUseBeh] = useState(true), [beh, setBeh] = useState<Behaviour>({ ...DEFAULT_BEH, parts: {} }), [animBeh, setAnimBeh] = useState(false);
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  const missing = libMissing(rig).map((b) => ({ hips: "Hips", chest: "Chest", neck: "Neck", head: "Head", uaR: "Upper arm R", faR: "Forearm R", haR: "Hand R", uaL: "Upper arm L", faL: "Forearm L", haL: "Hand L", thR: "Thigh R", shR: "Shin R", ftR: "Foot R", thL: "Thigh L", shL: "Shin L", ftL: "Foot L" } as Record<string, string>)[b] ?? b);
  // a visible notice (not a help line: help lines hide when Help is off)
  if (!canUseLibrary(rig)) return <><div className="notice lib-notice">The pose library moves a <b>biped</b> (hips, an arm, a leg at least). Not all of them were found on this character's skeleton{rig.template && rig.template !== "biped" ? ` (template: ${rig.template})` : ""}: pick its bones below (3D-L bone mapping), or open 🦴 Character Editor and pick Template: Person (biped).</div><BoneMapCard id={id} /></>;
  const note = missing.length ? <div className="notice lib-notice">This skeleton has no {missing.join(", ")} - their turn goes to the next bone down (Import 3D Motion › Bones shows the mapping).</div> : null;
  if (!data) return <p className="dim lib-loading">Loading 665 poses and 164 animations…</p>;
  const myItems = mine as unknown as LibPose[], L = toLib3D(data.lib), myA = myAnims.map((p) => ({ ...p.data, id: p.id, n: p.name, cat: USER_CAT }) as LibAnim);
  const list: (LibPose | LibAnim)[] = tab === "poses" ? [...myItems, ...L.poses] : [...myA, ...L.anims], cats = [...new Set(list.map((x) => x.cat))];
  const ql = q.trim().toLowerCase(), shown = list.filter((x) => (!cat || x.cat === cat) && (!ql || (x.n + " " + x.cat + " " + x.id + " " + ((x as unknown as MyPose).tags ?? "")).toLowerCase().includes(ql))), N = 60 * more;
  const popt = { exaggerate: exag, mirror, groups };
  const parts = groups.length === 6 ? "" : " (" + groups.map((g) => GROUP_LABEL[g]).join(", ") + ")";
  const usePose = (p: LibPose | MyPose) => { const fr = S().frame;
    if (keyIt) {      // Phase 0.6: a keyed pose = a hold clip on the 🎥 Motion layer (Blend % = its weight, body parts = its mask)
      const s0 = atAngle(S().doc.scene, id, angle, drawnView(p), true, fr), c = libPoseClip(s0, id, p as LibPose, { u: blend / 100, ...popt, hold: 24 }, fr); if (!c) return;
      commitClips(putMClips(s0, [...mclipsOf(s0), c]), id, "Pose: " + p.n); useMC.setState({ sel: c.id }); window.dispatchEvent(new Event("t2-showclip")); setLast(p.id); if (S().tool !== "bones") S().setTool("bones"); if (!S().timeline) useApp.setState({ timeline: true });
      S().say(`Pose "${p.n}"${parts} is a hold clip on the 🎥 Motion row (frames ${c.at} - ${mend(c) - 1}${blend < 100 ? ", weight " + blend + "%" : ""}) - drag its right edge to hold longer`); return; }
    S().setScene(applyLibPose(atAngle(S().doc.scene, id, angle, drawnView(p), keyIt, fr), id, p as LibPose, { u: blend / 100, key: keyIt, frame: fr, beh: useBeh ? beh : undefined, ...popt }), "Pose: " + p.n, null, true); setLast(p.id); if (S().tool !== "bones") S().setTool("bones");
    S().say(`Pose "${p.n}"${parts}${blend < 100 ? ", " + blend + "% blend" : ""}${exag !== 1 ? ", exaggerate " + exag.toFixed(2) : ""}${mirror ? ", mirrored" : ""}${keyIt ? " keyed at frame " + fr + (useBeh ? " (" + beh.style + " in-between)" : "") : ""}`); };
  const useAnim = (a: LibAnim) => {      // Phase 0.6: an animation = ONE clip on the character's 🎥 Motion layer (not keys on every bone row)
    const fr = S().frame, s0 = atAngle(S().doc.scene, id, angle, drawnView(a.keys[0]?.[1]), true, fr), c = libAnimClip(s0, id, a, { loops, speed, travel, beh: animBeh ? beh : undefined, ...popt }, fr); if (!c) return;
    commitClips(putMClips(s0, [...mclipsOf(s0), c]), id, "Animation: " + a.n); useMC.setState({ sel: c.id }); window.dispatchEvent(new Event("t2-showclip")); setLast(a.id); if (S().tool !== "bones") S().setTool("bones"); if (!S().timeline) useApp.setState({ timeline: true });
    S().say(`Animation "${a.n}"${parts} is a clip on the 🎥 Motion row: frames ${c.at} - ${mend(c) - 1}${a.loop ? ` (${loops} loop${loops > 1 ? "s" : ""})` : ""}${mirror ? ", mirrored" : ""} - drag it, fade it, mask it to body parts (Motion clip window); Space = play`); };
  const savePose = () => { const r = rigOf(S().doc.scene.nodes[id]); if (!r) return; const nm = saveName.trim() || "My pose", item: MyPose = { id: "", n: nm, cat: USER_CAT, tags: saveTags.trim(), native: capturePose(r) }; void savePreset("pose", nm, item).then(() => S().say(`"${nm}" saved (${USER_CAT}; a JSON file - ⬇ exports a copy)`)).catch((e) => S().say(String(e))); };
  const saveAnim = () => { const nm = saveName.trim() || "My animation", a = captureAnim(S().doc.scene, id, nm, applyPose); if (!a) { S().say("Key the character at two frames or more first (its bones on the timeline)"); return; } void savePreset("anim", nm, a).then(() => S().say(`Animation "${nm}" saved (${a.keys.length} keys, ${a.len} frames) - in Animations › ${USER_CAT}`)).catch((e) => S().say(String(e))); };
  const restPose = () => { const s0 = S().doc.scene, fr = S().frame; let s1 = setRig(s0, id, (r) => ({ ...r, pose: {}, fw: undefined, root: undefined })); if (keyIt) s1 = applyLibPose(s1, id, { id: "rest", n: "Rest", cat: "Mine", native: capturePose(rigOf(s1.nodes[id])!) } as MyPose as never, { key: true, frame: fr, beh: useBeh ? beh : undefined, groups }); S().setScene(s1, "Rest pose", null, true); S().say("Rest pose" + (keyIt ? " keyed at frame " + fr : "")); };
  const setB = (p: Partial<Behaviour>) => setBeh({ ...beh, ...p });
  return <>
    {note}
    <div className="seg lib-tabs"><button className={tab === "poses" ? "on" : ""} data-tab="poses" onClick={() => { setTab("poses"); setCat(""); setMore(1); }}>Poses ({data.lib.poses.length + mine.length})</button><button className={tab === "anims" ? "on" : ""} data-tab="anims" onClick={() => { setTab("anims"); setCat(""); setMore(1); }}>Animations ({data.lib.anims.length + myA.length})</button></div>
    <div className="row"><input className="lib-search" placeholder="Search: walk, sit, punch, happy…" value={q} onChange={(e) => { setQ(e.target.value); setMore(1); }} style={{ flex: 1 }} /></div>
    <label className="prop"><span>Category</span><select className="lib-cat" value={cat} onChange={(e) => { setCat(e.target.value); setMore(1); }}><option value="">All ({list.length})</option>{cats.map((c) => <option key={c} value={c}>{c} ({list.filter((x) => x.cat === c).length})</option>)}</select></label>
    {tab === "poses" ? <label className="prop slider" title="0% = as it is, 100% = the pose"><span>Blend</span><input type="range" className="lib-blend" min={0} max={100} value={blend} onChange={(e) => setBlend(+e.target.value)} /><code>{blend}%</code></label> : null}
    <label className="prop slider" title="Every bone further from its rest (1 = as drawn, 0 = rest, 2 = twice)"><span>Exaggerate</span><input type="range" className="lib-exag" min={0} max={2} step={0.05} value={exag} onChange={(e) => setExag(+e.target.value)} /><code>{exag.toFixed(2)}</code></label>
    <label className="prop chk"><input type="checkbox" className="lib-mirror" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /><span>Mirror (left and right exchanged)</span></label>
    <div className="lib-groups" title="Only these body parts take the pose / animation (the others keep theirs)">{(Object.keys(GROUPS) as Group[]).map((g) => <button key={g} data-g={g} className={"mini" + (groups.includes(g) ? " on" : "")} onClick={() => { const n = groups.includes(g) ? groups.filter((x) => x !== g) : [...groups, g]; setGroups(n.length ? n : groups); }}>{GROUP_LABEL[g]}</button>)}</div>
    <div className="lib-angle" title="The angle the character is seen from. Keep = as it is now; As drawn = the view the pose / animation was drawn in (front or side); a number = that view (0 front, 90 side, 180 back, 270 other side). With Key it on (animations always) the turn is keyed too."><span>Angle</span><div className="lib-angle-btns">{ANGLES.map(([v, l, t]) => <button key={v} data-angle={v} title={t} className={angle === v ? "on" : ""} onClick={() => setAngle(v)}>{l}</button>)}</div></div>
    {tab === "poses" ? <>
      <label className="prop chk"><input type="checkbox" className="lib-key" checked={keyIt} onChange={(e) => setKeyIt(e.target.checked)} /><span title="On: the pose is a hold clip on the 🎥 Motion layer at the playhead (it can be moved, faded, masked). Off: the pose goes into the base (Setup), no clip">As a clip on the Motion layer</span></label>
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
    <div className="lib-grid">{shown.slice(0, N).map((x) => { const isMine = (x as unknown as MyPose).native !== undefined, th = data.thumbs[(tab === "poses" ? "p:" : "a:") + x.id]; return <button key={x.id} data-lib={x.id} className={"lib-item" + (last === x.id ? " on" : "") + (isMine ? " mine" : "")} title={`${x.n} · ${x.cat}${isMine ? "" : "v" in x && x.v === "f" ? " · front" : tab === "poses" ? " · side" : (x as LibAnim).loop ? " · loop" : ""}`} onClick={() => (tab === "poses" ? usePose(x as LibPose) : useAnim(x as LibAnim))}>{th ? <img src={"data:image/png;base64," + th} alt="" /> : <b className="lib-mine-ico">★</b>}<span>{x.n}</span>{isMine && (x as unknown as { p?: Preset }).p ? <PresetActions p={(x as unknown as { p: Preset }).p} /> : null}</button>; })}</div>
    {shown.length > N ? <button className="mini lib-more" onClick={() => setMore(more + 1)}>Show more ({shown.length - N} left)</button> : null}
    {tab === "poses" ? <div className="lib-save"><b>Save to my library</b>
      <label className="prop"><span>Name</span><input className="lib-save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} /></label>
      <label className="prop"><span>Tags</span><input className="lib-save-tags" placeholder="happy, sit…" value={saveTags} onChange={(e) => setSaveTags(e.target.value)} /></label>
      <div className="ced-btns"><button className="mini lib-save-btn" onClick={savePose}>💾 Save current pose</button><button className="mini lib-save-anim" title="Its bone keys on the timeline -> an animation of your own (Animations › User Created)" onClick={saveAnim}>💾 Save the animation</button></div>
      <UserCreatedHead kind="pose" count={mine.length} /><UserCreatedHead kind="anim" count={myAnims.length} /></div> : null}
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
        <p className="dim">Stage tool (Alt+G): drag it on the ground, Shift + drag to turn it. Its view comes from the camera and where it faces. <button className="mini char-v3d" title="🧊 3D View (Alt+V): the stage from above - drag the blue arrow for depth" onClick={openView3D}>🧊 3D View</button></p>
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
  const r = rigSelection(g.scene, g.ids, template, false); if (!r.id) return { scene: s, id: null, bent: [], warnings: g.warnings };
  return { scene: detachAll(r.scene, r.id), id: r.id, bent: [], warnings: g.warnings };      // nothing attached: the owner drags each part onto its bone in the Character Editor
}
// a template's skeleton fitted to a character's art (Character Editor > Template): new bones, every part detached
export function fitTemplate(s: Scene, charId: Id, template: string): Scene {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r) return s;
  const Pi = affInv(worldAff(s, ch, false)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(s, charId, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape") continue; const b = geomBox(n.geom), W = affMul(Pi, worldAff(s, n, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [lx, ly] = affApply(W, x, y); x0 = Math.min(x0, lx); y0 = Math.min(y0, ly); x1 = Math.max(x1, lx); y1 = Math.max(y1, ly); } }
  if (!(x1 > x0)) return s;
  const T = TEMPLATES.find((q) => q.id === template) ?? TEMPLATES[0], wide = T.id === "quadruped" || T.id === "chain", H = wide ? x1 - x0 : y1 - y0, ox = (x0 + x1) / 2, oy = y1;
  const bones: Bone[] = T.bones(H).map((b) => ({ ...b, rest: Object.fromEntries(Object.entries(b.rest).map(([k, q]) => [k, { ...q!, x: q!.x + ox, y: q!.y + oy }])) as Bone["rest"] }));
  return setRig(detachAll(s, charId), charId, (q) => ({ ...q, bones, parts: [], template: T.id, pose: {}, fw: {}, z: {}, order: undefined, pins: undefined, root: undefined }));
}
setCharMakers({ fit: fitTemplate, importSvg: importCharacter, rigSel: rigSelection, partViews: PartViews, studio: (cid) => { setCharMode("edit"); requestAnimationFrame(() => openStudio(cid)); } });
turnSlots.canvas = CanvasTurn;
// 3D-1: the V5.1 3D widget on the canvas and the 3D Motion sidebar are retired - the 🎥 Import 3D Motion window replaces them
function RightM3({ fallback }: { fallback: React.ReactNode }) { return <RightDock base={fallback} />; }      // F1: the Layer Manager docks on the right
rightSlot.C = RightM3;
// F1: the 🗂 Layer Manager window in Character mode (the head's layers + masks; the same window as in Animate)
registerEditors("character", [
  { id: "lmgr", title: "Layer Manager", icon: "🗂", guide: "ch-headlayers", Body: () => <LayerManagerPanel />, tool: false, at: "right", rail: true, w: 390, h: 620 },
  // 3D-1: Cartoon Animator's Import 3D Motion window (opens linked when a 3D motion is dropped on a character: Pose › Animation 3D)
  { id: "m3d", title: "Import 3D Motion", icon: "🎥", guide: "m3-import", Body: () => <Import3DPanel />, tool: false, at: "right", off: [-12, 40], rail: true, w: 336, h: 760 },
  { id: "mke", title: "2D Motion Key Editor", icon: "🤸", guide: "ch-mke", Body: () => <RigKeyPanel />, tool: false, at: "right", off: [-150, 60], rail: true, w: 470, h: 760 },      // 3D-6: Cartoon Animator's 2D Motion Key Editor for rigged characters (Shift+K)
  { id: "part", title: "Part", icon: "🧩", guide: "ch-part", Body: () => <PartPanel />, tool: false, at: "right", off: [-40, 40], rail: true, w: 400, h: 800 },      // any part of a character at any frame: replace, edit, flip, order, move, turn, scale
  { id: "spr", title: "Sprite Editor", icon: "🖐", guide: "ch-sprite", Body: () => <SpriteEditorPanel />, tool: false, at: "right", off: [-120, 80], rail: true, w: 470, h: 780 },      // 3D-7: CTA's Sprite Editor (hands / feet drawings, sprite keys, Auto by angle) - Alt+S
  { id: "hpose", title: "Hand Pose Editor", icon: "✋", guide: "ch-handpose", Body: () => <HandPosePanel />, tool: false, at: "right", off: [-90, 100], rail: true, w: 420, h: 640 },      // 3D-7: CTA's Hand Pose Editor for sprite hands - Alt+H
  { id: "lay", title: "Layer Editor", icon: "⧉", guide: "ch-layer", Body: () => <LayerEditorPanel />, tool: false, at: "right", off: [-60, 120], rail: true, w: 380, h: 640 },      // 3D-8: CTA's Layer Editor (layer keys) - Alt+L
  { id: "mclip", title: "Motion clip", icon: "🎞", guide: "an-mclips", Body: () => <MotionClipPanel />, tool: false, at: "right", off: [-110, 90], rail: true, w: 320, h: 640 },
  { id: "v3d", title: "3D View", icon: "🧊", guide: "an-3dview", Body: () => <View3D />, tool: false, at: "right", off: [-450, 60], rail: true, w: 340, h: 470 },      // 3D-9: the 3D stage from above (depth)      // 3D-4: the picked motion clip
  { id: "fas", title: "Facial Animation Setup", icon: "🙂", guide: "ch-facesetup", Body: () => <FaceSetupPanel />, at: "left", off: [26, 26], w: 360, h: 700 },      // F3: its canvas tool is the 🙂 tool
]);
// F1 card (Face mode): what the head's layers are + open the Layer Manager / Auto mask in one click
function HeadLayersCard({ id }: { id: Id | null }) {
  const sc = useApp((s) => s.doc.scene); if (!id) return <p className="ced-p">Select a character.</p>;
  const rows = headLayers(sc, id), face = faceLayer(sc, id, rows), masked = rows.filter((q) => maskState(sc, id, q.id, face) === "on").length;
  return <><p className="ced-p hl-card-p">{rows.length ? <>{rows.length} head layers · mask shape: <b>{face ? sc.nodes[face]?.name : "none (name a layer Face)"}</b> · {masked} masked</> : "No head layers: attach parts to the Head bone, or import an SVG whose head group holds groups named Face, Eye L, Brow R, Nose, Mouth..."}</p>
    <div className="row wrap"><button className="mini hl-open" title="The Layer Manager window: the head's layers with 👁 🔒 ● ✂ (mask by the Face) and drag = order" onClick={() => { useApp.getState().select([id]); wm.open("lmgr"); }}>🗂 Layer Manager</button>
      <button className="mini h3-open" title="How the head turns: points, layers, masks, preview, record" onClick={() => openTurn(id, "head")}>🔄 360 Turn</button>
      <button className="mini fas-open" title="🙂 Facial Animation Setup: every feature's expressions (blink, smile, raise...) made by bending / moving / switching your own layers" onClick={() => { useApp.getState().select([id]); useApp.getState().setTool("fas"); }}>🙂 Facial Animation Setup</button>
      <button className="mini hl-auto" disabled={!face} title="The eyes and brows are clipped by the Face in every view (they vanish at the face's edge when the head turns)" onClick={() => { const r = autoMask(useApp.getState().doc.scene, id); if (r.ids.length) useApp.getState().setScene(r.scene, "Auto mask"); useApp.getState().say(r.ids.length ? "Masked by the Face: " + r.ids.map((q) => sc.nodes[q]?.name).join(", ") : "No eye or brow layers found (name them Eye L, Brow R...)"); }}>✂ Auto mask (eyes, brows)</button></div></>;
}
// ② Face › animate it: the four face tools of Animate mode, one click from here (they were only in the card for heads made of your own layers)
function FaceAnimCard({ id }: { id: Id | null }) {
  if (!id) return <p className="ced-p">Pick a character first.</p>;
  const go = (f: () => void) => { useApp.getState().select([id]); useApp.setState({ mode: "animate" }); let n = 0; const run = () => { const st = useApp.getState(); if (st.mode === "animate" && st.modeReady) f(); else if (n++ < 100) setTimeout(run, 50); }; setTimeout(run, 30); };
  return <><p className="ced-p">These open in Animate mode, on this character. Each writes keys at the playhead.</p>
    <div className="char-faceanim">
      <button className="char-btn fk-open" data-fa="fke" title="😀 Face Key Editor (Ctrl+K): expressions by Morph, Template (Happy, Sad, Angry, Blink...), Transform or Deform; head turn and tilt" onClick={() => go(() => useApp.getState().setTool("fke"))}>😀 Face Key Editor<small>expressions · templates</small></button>
      <button className="char-btn ht-open" data-fa="hturn" title="🎯 Head turn (H): drag on the canvas to turn and tilt the head" onClick={() => go(() => useApp.getState().setTool("hturn"))}>🎯 Head turn<small>drag on the canvas</small></button>
      <button className="char-btn lips-open" data-fa="lips" title="👄 Voice & Lips: lip-sync from a voice clip or from typed words; mouth shapes as keys on the Lips row" onClick={() => go(() => wm.open("lips"))}>👄 Voice & Lips<small>lip-sync</small></button>
      <button className="char-btn fp-open" data-fa="fpup" title="🎎 Face Puppet: the mouse drives the face live; record it as a Facial Clip" onClick={() => go(() => useApp.getState().setTool("fpup"))}>🎎 Face Puppet<small>record with the mouse</small></button>
    </div></>;
}
const sc0 = () => S().doc.scene;
// a character from the builder is changed in its builder (its drawings at every angle come from there): the Character Editor is for your own art
setEditorGuard((id) => { if (!dexOf(sc0(), id)) return false; openDexter(charSpot, id); S().say("This character comes from the builder: it is changed there (its 360 in step 4, 🔄 360 Turn)"); return true; });
wireCharMode();      // V2: Object / Edit / Pose (ui/charMode.ts)
// 🦴 Character Editor… - always at the top of Build & rig: the selected character, the only one, or pick one (also: double-click a
// character with the Select tool)
function OpenEditor({ ch }: { ch: Id | null }) {
  const sc = useApp((s) => s.doc.scene), chars = Object.values(sc.nodes).filter((n) => rigOf(n) && n.kind === "group" && !dexOf(sc, n.id));
  if (!chars.length) return null;
  const one = ch ?? (chars.length === 1 ? chars[0].id : null);
  if (one) return <button className="char-open-editor" title="Attach parts to bones (drag and drop), test pose, bones, 360 views - or double-click the character (Select tool)" onClick={() => openCharEditor(one)}>🦴 Character Editor…</button>;
  return <div className="char-open-row"><span>🦴 Character Editor:</span><select className="char-open-pick" value="" onChange={(e) => { if (e.target.value) { S().select([e.target.value]); openCharEditor(e.target.value); } }}><option value="">choose a character…</option>{chars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>;
}
// open an example in a new tab and play it (the timeline open, from frame 0)
export async function openExample(id: string) {
  const { CHAR_EXAMPLES: L, exampleDoc } = await import("./charExamples"), ex = L.find((q) => q.id === id); if (!ex) return;
  const r = exampleDoc(ex); S().newTab(r.doc); S().select([r.select]); S().setTool("bones"); useApp.setState({ timeline: true }); S().setFrame(0);
  useApp.setState({ playing: true });
  requestAnimationFrame(fitFrame);
}
const CHAR_EXAMPLES = [
  { id: "views", title: "1 · Turnaround: every view is a drawing" },
  { id: "swing", title: "2 · Arms / legs in front of or behind the body" },
  { id: "look", title: "3 · Head over the shoulder (own view turn)" },
  { id: "blink", title: "4 · Shape sets: the face blinks (Shape slider)" },
  { id: "pose", title: "5 · Posing: turn bones (FK) and reach (IK)" },
  { id: "stage", title: "6 · In the 3D world: walk toward the camera, then away" },
  { id: "rig", title: "7 · Rig your own art (person + animal)" },
  { id: "keying", title: "8 · Keying every option (◆ buttons, Auto-key, box + I)" },
  { id: "library", title: "9 · Pose and animation library (665 poses, 164 animations)" },
  { id: "props", title: "10 · Props in hands (coffee, broom, sword…)" },
  { id: "speed", title: "11 · Speed test: bending with bones (mesh)" },
  { id: "focus", title: "12 · Focus solo: a big scene, one layer soloed" },
  { id: "import", title: "13 · Import an SVG character, attach, bend" },
  { id: "pilot2", title: "14 · Motion Pilot samples: bubbles fade in on a click one after another (Flock), a flame of 4 pictures, a jellyfish (Scale + Wave) whose take was converted to a path" },
  { id: "pilot3", title: "15 · Motion Pilot: a cartoon car drives under the mouse and back - Move X, Flip, Y-axis Vibration (engine), its two tires turn (Rotating tires by mouse movement)" },
];

// "▶ Demo" at the top of a section (owner 2026-12-07: clutter - the demos are in ▶ Examples; kept for the examples' own use)
export function Demo({ ids }: { ids: string[] }) {
  return <span className="char-demo">{ids.map((x, k) => { const ex = CHAR_EXAMPLES.find((q) => q.id === x)!; return <button key={x} className="char-demo-btn" data-ex={x} title={"Opens a demo in a new tab: " + ex.title} onClick={(e) => { e.preventDefault(); void openExample(x); }}>{k ? "▶ " + (k + 1) : "▶ Demo"}</button>; })}</span>;
}
// Edit mode > Look: the fill and line of the selected shapes (a part = every shape in it), a picture into a shape
function LookCard() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), file = useRef<HTMLInputElement>(null);
  const shapes = [...new Set(sel.flatMap((q) => subtree(sc, q, [])))].map((q) => sc.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape" && q.geom.type !== "text");
  if (!shapes.length) return null;
  const first = shapes[0], fill = first.fill?.type === "solid" ? first.fill.color : "#ffffff", line = first.stroke, key = shapes.map((q) => q.id).join(",");
  const all = (f: (n: ShapeNode) => ShapeNode, label: string, k: string | null = null) => { const s0 = S().doc.scene, nodes = { ...s0.nodes }; for (const q of shapes) if (nodes[q.id]?.kind === "shape") nodes[q.id] = f(nodes[q.id] as ShapeNode); S().setScene({ ...s0, nodes }, label, k); };
  const picture = async (f?: File) => {
    if (!f) return;
    try {
      const t = await textureFromFile(f); rememberTexture(t); const s1 = withTexture(S().doc.scene, t), nodes = { ...s1.nodes };
      for (const q of shapes) { const n = nodes[q.id] as ShapeNode, b = geomBox(n.geom), w = Math.max(b.x1 - b.x0, (b.y1 - b.y0) * (t.w / Math.max(1, t.h))); nodes[q.id] = { ...n, fill: { type: "texture", tex: t.id, scale: w, angle: 0, ox: b.x0, oy: b.y0, bg: null, tint: "#ffffff", tintAmount: 0 } }; }
      S().setScene({ ...s1, nodes }, "Picture into shape"); S().say(`"${t.name}" fills ${shapes.length} shape${shapes.length > 1 ? "s" : ""} (clipped to the outline)`);
    } catch (e) { S().say("Could not read the picture: " + (e as Error).message); }
  };
  return <Card id="look" title="Look" note={shapes.length > 1 ? `${shapes.length} shapes` : first.name}>
    <label className="prop"><span>Fill</span><input type="color" className="char-fill" value={/^#[0-9a-f]{6}$/i.test(fill) ? fill : "#ffffff"} onChange={(e) => all((n) => ({ ...n, fill: { type: "solid", color: e.target.value } }), "Fill colour", "fill:" + key)} /><code>{first.fill?.type === "solid" ? fill.toUpperCase() : first.fill ? first.fill.type : "none"}</code></label>
    <label className="prop"><span>Line</span><input type="color" className="char-line" value={line && /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : "#1c1c24"} onChange={(e) => all((n) => ({ ...n, stroke: { width: n.stroke?.width ?? 2, ...n.stroke, color: e.target.value } }), "Line colour", "line:" + key)} /><NumIn className="char-line-w" v={line?.width ?? 0} on={(x) => all((n) => (x > 0 ? { ...n, stroke: { color: n.stroke?.color ?? "#1c1c24", ...n.stroke, width: x } } : { ...n, stroke: null }), "Line width")} />px</label>
    <div className="ced-btns"><button className="draw-picture" title="The picture fills the selected shapes, clipped to their outlines (a texture fill)" onClick={() => file.current?.click()}>🖼 Picture into the shape…</button></div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void picture(f); }} />
  </Card>;
}
// a card of the Character panel: a bold heading (+ ▶ demos on the right) and its settings
// UI5: the cards fold - one open at a time (click its title); none picked = the first card of the step is open
const useOpenCard = create<{ id: string | null }>(() => ({ id: (() => { try { return localStorage.getItem("t2.openCard"); } catch { return null; } })() }));
function Card({ id, title, note, demo, fixed, children }: { id: string; title: React.ReactNode; note?: string; demo?: string[]; fixed?: boolean; children?: React.ReactNode }) {
  const open1 = useOpenCard((q) => q.id === id), open = fixed || open1;      // fixed = always open (the picked character's own card)
  const flip = (e: React.MouseEvent) => { if (fixed || (e.target as HTMLElement).closest(".guide-btn, button, input, select, label")) return; const nx = open ? "-" : id; useOpenCard.setState({ id: nx }); try { localStorage.setItem("t2.openCard", nx); } catch { /* fine */ } };
  return <section className={"char-card fold" + (open ? " open" : "")} data-card={id}><h4 onClick={flip} title="Click: open / fold this group"><GuideButton id={"ch-" + id} /><span className="t">{title}</span>{note ? <span className="ced-h-note">{note}</span> : null}{void demo}{fixed ? null : <span className="cc-arrow">▸</span>}</h4><div className="cc-body">{children}</div></section>;
}
function ExamplesMenu({ all }: { all: boolean }) {
  return <details className="char-examples-menu" open={all || undefined}><summary>▶ Examples <span className="k">{CHAR_EXAMPLES.length} ▾</span></summary>
    <p className="ced-p">Each opens in a new tab and plays (Space = play / pause); a note on the canvas says what to watch.</p>
    <div className="col char-examples">{CHAR_EXAMPLES.map((ex) => <button key={ex.id} data-ex={ex.id} className="char-example" onClick={() => openExample(ex.id)}>{ex.title}</button>)}</div></details>;
}
// ① Create: make or open a character (one card), the picked character itself (size, opacity, save), what it holds
function ObjectCards({ id, rig, all }: { id: Id | null; rig: Rig | undefined; all: boolean }) {
  const name = useApp((s) => (id ? s.doc.scene.nodes[id]?.name : null));
  useEffect(() => { if (!["char", "props"].includes(useOpenCard.getState().id ?? "")) useOpenCard.setState({ id: "char" }); }, []);
  return <>
    {id ? <Card id="this" fixed title={name ?? "This character"} note="the picked character">
      {bodyOf(S().doc.scene, id) ? <div className="ced-btns"><button className="char-again" data-body-edit="1" title="Opens the Body Creator with this body; ✔ changes the same character: place, pose, keys and head stay" onClick={() => openBodyMaker(charSpot, id)}>🧍 Change the body</button>{styleOf(bodyOf(S().doc.scene, id)!.style).clothes ? <button className="char-again" data-body-clothes="1" title="Opens the clothes library on this body: whole outfits or single pieces; ✔ changes the same character" onClick={() => openBodyMaker(charSpot, id, undefined, "pcloth")}>👗 Clothes</button> : null}<button className="char-again" data-body-head="1" title="The Face Creator: the head joins at the neck bone (or replaces the head it has)" onClick={() => openFaceCreator(id)}>🙂 {fcHeadOf(S().doc.scene, id) ? "Change the head" : "Add a head"}</button></div> : pickedDexter() === id ? <button className="char-again" data-dex-edit="1" title="Opens the builder with this character; ✔ changes the same character: place, poses, keys and your 360 changes stay" onClick={() => openDexter(charSpot, id)}>✎ Change this character</button> : <div className="char-own"><OpenEditor ch={id} /></div>}
      <SizeRow id={id} /><OpacityRow id={id} />
      <button className="mini char-save-mine" title="Keeps this character on this computer: it is then in My characters, in every project" onClick={() => void saveMine(id)}>★ Save to My characters</button>
      <div className="ced-btns"><button className="danger char-remove-rig" onClick={() => removeRig(id)} title="Takes the skeleton off: the art stays as a plain group where it is now">Remove skeleton (keep the art)</button></div>
    </Card> : null}
    <Card id="char" title="Characters" note="make · open" demo={["rig"]}>
      <div className="char-start"><div className="char-two"><button className="char-new" data-body-open="1" title="Choose a style, shape one front drawing: it has bones, 28 hands, 6 feet and turns by itself. No head yet" onClick={() => openBodyMaker(charSpot, null, (q) => openFaceCreator(q))}>🧍 New body</button><button className="char-new" data-face-open="1" title="The head alone: put it on the picked body, or make it an object of its own" onClick={() => openFaceCreator(id)}>🙂 New head</button></div><button className="char-cta" data-dexter-open="1" title="Face, hair, body and clothes with sliders, pen and FFD; ✔ puts the character here with bones, expressions, lip-sync, 28 hands and its 360 turn" onClick={() => openDexter(charSpot)}>🎭 Shapes builder<small>head, body and clothes in one place</small></button>
        <button className="char-cta" data-cmp-open="1" title="Cartoon Animator mode: a face from the Face Creator, then drawn clothes, shoes and hands swapped onto the skeleton, recoloured and saved. With a character picked you change that one." onClick={openComposer}>🧩 Cartoon Animator mode<small>drawn parts: swap, recolour, save</small></button>
        <div className="char-own"><button className="mini char-own-art" title="Your own drawing: an SVG or art from the canvas gets a skeleton, step by step" onClick={openNewCharacter}>Rig your own art (SVG)…</button></div></div>
      <CharLibrary />
      {id ? null : <p className="ced-p">Click a ready-made character, or make your own: 🧍 New body, then 🙂 New head.</p>}
    </Card>
    {id && rig ? <Card id="props" title="Props in hands" demo={["props"]}><PropsBox id={id} rig={rig} /></Card> : null}
    <ExamplesMenu all={all} />
  </>;
}
// ④ 360 Turn: the two makers (head, body), the turn on the canvas, turn animations
function TurnCards({ id, rig }: { id: Id | null; rig: Rig | undefined }) {
  useEffect(() => { if (!["turn", "turns"].includes(useOpenCard.getState().id ?? "")) useOpenCard.setState({ id: "turn" }); }, []);
  if (!id || !rig) return <Card id="turn" title="360 Turn"><p className="ced-p">Pick a character on the canvas (or make one in step 1): its head and its body turn here.</p></Card>;
  return <>
    <Card id="turn" title="360 Turn" note="head · body" demo={["views"]}>
      <div className="char-turn360-row"><button className="char-turn360" data-turn360="1" title="How the HEAD turns: points at Quick / 9 / 25 / 360°, move, bend, hide or reorder any part of the face at any angle, preview with the mouse, record" onClick={() => openTurn(id, "head")}>🔄 Head 360…</button>{bodyOf(S().doc.scene, id) ? null : <button className="char-turn360" data-body360="1" title="How the BODY turns: at each of the 8 angles move, turn, size, hide or reorder any part, preview with the mouse, record" onClick={() => openTurn(id, "body")}>Body parts…</button>}</div>
      <ViewBar id={id} rig={rig} /><DexterTurn id={id} />
    </Card>
    <Card id="turns" title="Turn animations" note="presets" demo={["views"]}><TurnPresets id={id} /></Card>
  </>;
}
// K1: under ＋ New character…: the ready-made characters and My characters (saved from the editor's Finish step); click = onto the stage
const charSpot = (): [number, number] => { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85]; };
async function saveMine(id: Id) {
  const n = S().doc.scene.nodes[id], old = (n?.extra as { myChar?: string } | undefined)?.myChar, c = n ? packCharacter(S().doc.scene, id, n.name, old && old !== "base" ? old : undefined) : null; if (!c) return;
  try { await saveMyChar(c); const s1 = S().doc.scene, m = s1.nodes[id]; if (m) S().setScene({ ...s1, nodes: { ...s1.nodes, [id]: { ...m, extra: { ...m.extra, myChar: c.id } } } }, "Save to My characters"); S().say(`★ "${c.name}" is in My characters`); } catch (e) { S().say((e as Error).message); }
}
export function addSaved(c: SavedChar, label = c.name): Id {
  const [x, y] = charSpot(), r = placeCharacter(S().doc.scene, c, x, y), n = r.scene.nodes[r.id];
  S().setScene({ ...r.scene, nodes: { ...r.scene.nodes, [r.id]: { ...n, name: c.name, extra: { ...n.extra, myChar: c.id } } } }, "Add " + label); S().select([r.id]); viewOnChars(); return r.id;
}
// 3D-B 🧍 3D Motion dummies: a plain grey stick person at one of the 5 angles; "All 5" = a row of the 5 (each with the selected character's
// 3D motion clip at its angle, if it has one)
export const DUMMY_ANGLES: [number, string][] = [[0, "Front 0"], [-45, "Front Side -45"], [-90, "Side -90"], [-135, "Back Side -135"], [180, "Back 180"]];
function greyDummy(s: Scene, id: Id, view: number, name: string): Scene {
  const nodes = { ...s.nodes }, lum = (c: string) => { const m = /^#?([0-9a-f]{6})/i.exec(c); if (!m) return 0.6; const v = parseInt(m[1], 16); return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255; };
  const grey = (c: string) => { const h = Math.round(110 + lum(c) * 110).toString(16).padStart(2, "0"); return "#" + h + h + h; };
  for (const q of subtree(s, id, [])) { const n = nodes[q]; if (n?.kind === "shape") nodes[q] = { ...n, fill: n.fill ? { type: "solid", color: n.fill.type === "solid" ? grey(n.fill.color) : "#b8b8b8" } : null, stroke: n.stroke ? { ...n.stroke, color: grey(n.stroke.color) } : null }; }
  nodes[id] = { ...nodes[id], name, extra: { ...nodes[id].extra, dummy: view } as never };
  return setRig({ ...s, nodes }, id, (r) => ({ ...r, view }));
}
export function addDummies(angles: [number, string][]): Id[] {
  const s0 = S().doc.scene;
  const sel = S().selection.map((q) => s0.nodes[q]).find((n) => n && mclipsOf(s0, n.id).length), clip = sel ? mclipsOf(s0, sel.id).find((q) => (q.src.kind === "lib" || q.src.kind === "bvh") && q.o) : undefined;      // a rigged or a free-bone character's 3D clip (a free-bone one is made again on each dummy from its 3D motion)
  let s = s0; const made: Id[] = [], [x0, y] = charSpot(), w = 260;
  angles.forEach(([v, nm], i) => { const p = addStickPerson(s, x0 + (i - (angles.length - 1) / 2) * w * (angles.length > 1 ? 1 : 0), y); s = greyDummy(p.scene, p.id, v, "Dummy · " + nm); made.push(p.id); });
  S().setScene(applyPose(s, S().frame), angles.length > 1 ? "Add 5 dummies" : "Add dummy " + angles[0][1]); S().select(made);
  if (clip && angles.length > 1) void import("../ui/motion3dPanel").then(async ({ clipSource }) => { const src = await clipSource(clip); if (!src) return; let s2 = S().doc.scene;
    for (const [i, id] of made.entries()) { const n = bakeMClip(s2, id, src, clip.src, { ...clip.o!, proj: angles[i][0], pk: undefined }, clip.at, `${clip.name} ${angles[i][1]}`); if (n) s2 = settleClips(putMClips(s2, [...mclipsOf(s2), { ...n, loop: clip.loop, speed: clip.speed }]), id); }
    S().setScene(applyPose(s2, S().frame), `"${clip.name}" on the 5 dummies`); S().say(`🧍 5 dummies, each doing "${clip.name}" at its angle`); });
  return made;
}
// the ready-made people of the 🎭 Dexter builder: made by the builder itself (ui/dexReady.ts), so they are normal builder characters
export async function addReady(i: number): Promise<Id> {
  S().say(`Making ${DEX_READY[i].n}…`); const { makeReady } = await import("../ui/dexReady"), D = await makeReady(i), [x, y] = charSpot(), r = addDexChar(S().doc.scene, D, x, y);
  S().setScene(r.scene, "Add " + DEX_READY[i].n); S().select([r.id]); viewOnChars(); S().say(`${DEX_READY[i].n} is on the canvas: pose, turn, or ✎ Change this character`); return r.id;
}
const svgUrl = (t: string) => "data:image/svg+xml;utf8," + encodeURIComponent(t);
const STICK_PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><circle cx="30" cy="12" r="8" fill="none" stroke="#222" stroke-width="3"/><path d="M30 20 V46 M30 26 L16 42 M30 26 L44 42 M30 46 L20 74 M30 46 L40 74" stroke="#222" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
const DUMMY_PIC = STICK_PIC.replace(/#222/g, "#9a9aa2").replace('fill="none" stroke="#9a9aa2"', 'fill="#d6d6da" stroke="#9a9aa2"');
function CharLibrary() {
  const [wait, setWait] = useState("");
  const [dum, setDum] = useState(false), list = useMyChars((x) => x.list), loaded = useMyChars((x) => x.loaded), [menu, setMenu] = useState<string | null>(null), [ren, setRen] = useState<{ id: string; name: string } | null>(null), [sure, setSure] = useState("");
  useEffect(() => { if (!loaded) void loadMyChars(); }, [loaded]);
  const err = (e: unknown) => S().say((e as Error).message || String(e));
  const use = async (id: string, edit = false) => { const c = await readMyChar(id); if (!c) { S().say("That character's file is missing - Delete it from the list"); return; } const nid = addSaved(c); setMenu(null); if (edit) openCharEditor(nid, "", "attach"); else S().say(`"${c.name}" added (rigged, every view)`); };
  return <div className="char-lib">
    <div className="char-lib-hd">Ready-made</div>
    <div className="char-lib-grid">
      {DEX_READY.map((q, i) => <button key={q.n} className="char-lib-item" data-ready={q.n.toLowerCase()} disabled={!!wait} title={`${q.n}: a ready character of the Dexter cartoon style, with bones, 360 turn, expressions, lip-sync and 28 hands. ✎ Change this character opens it in the builder.`} onClick={() => { setWait(q.n); void addReady(i).catch(err).finally(() => setWait("")); }}><img src={q.pic} alt="" /><span>{wait === q.n ? "Making…" : q.n}</span></button>)}
      <button className="char-lib-item" data-ready="stick" title="The stick person: every view drawn" onClick={() => { const [x, y] = charSpot(), r = addStickPerson(S().doc.scene, x, y); S().setScene(r.scene, "Add stick person"); S().select([r.id]); viewOnChars(); S().say("Stick person added"); }}><img src={svgUrl(STICK_PIC)} alt="" /><span>Stick person</span></button>
      <button className={"char-lib-item" + (dum ? " on" : "")} data-ready="dummy" title="🧍 3D Motion dummies (Cartoon Animator): plain grey dummies at the 5 angles, 1:1 bone scale - make or check a 3D motion on them, ★ save it, drop it on any character" onClick={() => setDum(!dum)}><img src={svgUrl(DUMMY_PIC)} alt="" /><span>3D Motion dummies</span></button>
      <button className="char-lib-item add" data-ready="svg" title="A complete SVG character (groups named Head, Body, arm_L…): into the Character Editor - skeleton, attach, bend, views" onClick={openNewCharacter}><b>＋</b><span>SVG…</span></button>
    </div>
    {dum ? <div className="char-dummies" data-dummies>{DUMMY_ANGLES.map(([v, nm]) => <button key={v} className="mini" data-dummy={v} onClick={() => { const ids = addDummies([[v, nm]]); if (ids.length) S().say(`🧍 Dummy at ${nm} added`); }}>🧍 {nm}</button>)}
      <button className="mini pri" data-dummy="all" title="A row of the 5 dummies; with a character selected that has a 3D motion clip, each dummy does it at its own angle" onClick={() => { if (addDummies(DUMMY_ANGLES).length) S().say("🧍 5 dummies added (select a character with a 3D motion clip first to give them its motion)"); }}>🧍🧍🧍🧍🧍 All 5</button></div> : null}
    <div className="char-lib-hd">My characters <button className="mini char-lib-import" title="Read a saved character (.t2char.json) back into My characters" onClick={() => { void importMyChar().then((c) => c && S().say(`"${c.name}" is in My characters`)).catch(err); }}>Import…</button></div>
    {list.length ? <div className="char-lib-grid">{list.map((c) => <div key={c.id} className="char-lib-item mine" data-mine={c.id} title={c.name + " - click = add it to the stage"} onClick={() => void use(c.id)}>
      <img src={svgUrl(c.thumb)} alt="" width={100} height={100} />{ren?.id === c.id ? <input className="char-lib-name" autoFocus value={ren.name} onClick={(e) => e.stopPropagation()} onChange={(e) => setRen({ id: c.id, name: e.target.value })} onBlur={() => { void renameMyChar(c.id, ren.name).catch(err); setRen(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRen(null); }} /> : <span>{c.name}</span>}
      <i className="char-lib-more" title="Edit · Rename · Export JSON · Delete" onClick={(e) => { e.stopPropagation(); setMenu(menu === c.id ? null : c.id); setSure(""); }}>⋯</i>
      {menu === c.id ? <div className="char-lib-menu" onClick={(e) => e.stopPropagation()}>
        <button data-act="edit" onClick={() => void use(c.id, true)}>✎ Edit in the editor</button>
        <button data-act="rename" onClick={() => { setRen({ id: c.id, name: c.name }); setMenu(null); }}>Rename</button>
        <button data-act="export" onClick={() => { setMenu(null); void exportMyChar(c.id).then((p) => p && S().say("Exported: " + p)).catch(err); }}>⬇ Export JSON</button>
        <button data-act="delete" className="danger" onClick={() => { if (sure !== c.id) { setSure(c.id); return; } setMenu(null); void deleteMyChar(c.id).then(() => S().say(`"${c.name}" deleted from My characters`)); }}>{sure === c.id ? "Sure? Delete" : "🗑 Delete"}</button>
      </div> : null}
    </div>)}</div> : <p className="ced-p char-lib-empty">None yet: pick a character on the canvas and press ★ Save to My characters.</p>}
  </div>;
}
function OpacityRow({ id }: { id: Id }) {
  const op = useApp((s) => s.doc.scene.nodes[id]?.opacity ?? 1);
  return <label className="prop slider" data-k="charOpacity"><span>Opacity</span><input type="range" className="char-opacity" min={0} max={100} step={1} value={Math.round(op * 100)} onChange={(e) => { const s0 = S().doc.scene, n = s0.nodes[id]; S().setScene({ ...s0, nodes: { ...s0.nodes, [id]: { ...n, opacity: +e.target.value / 100 } } }, "Character opacity", "char-op:" + id); }} /><code>{Math.round(op * 100)}</code></label>;
}
// ✎ Edit: one part at a time (the others fade), its look, its drawing in this view
function EditCards({ id }: { id: Id | null }) {
  const sc = useApp((s) => s.doc.scene), cm = useCharMode(), cid = cm.char && rigOf(sc.nodes[cm.char]) ? cm.char : id, r = cid ? rigOf(sc.nodes[cid]) : undefined;
  const part = cm.part && cid && sc.nodes[cm.part]?.parent === cid ? cm.part : null;
  return <>
    {cid && r ? <Card id="parts" title="Parts" note={sc.nodes[cid]?.name}>
      <div className="char-chips">{partsOf(sc, cid).map((q) => <button key={q} data-part={sc.nodes[q]?.name} className={"char-part-chip" + (part === q ? " on" : "")} onClick={() => { S().select([q]); useCharMode.setState({ char: cid, part: q }); }}>{sc.nodes[q]?.name}</button>)}</div>
      <p className="ced-p">{part ? `Drawing now goes into ${sc.nodes[part]?.name} and moves with it (in this view). The other parts are faded.` : "Click a part on the canvas or here: the others fade, and what you draw goes into it."}</p>
    </Card> : <Card id="draw" title="Draw new art"><p className="ced-p">Draw with the tools on the left (pens, brush, shapes). Then select the pieces and press ＋ New character… › Use art from the canvas.</p><div className="ced-btns"><button className="char-new2" onClick={openNewCharacter}>＋ New character…</button></div></Card>}
    {cid && dexOf(sc, cid) ? <button className="char-again" data-dex-edit="body" title="Body type, clothes, hands and shoes in the builder; ✔ changes the same character" onClick={() => openDexter(charSpot, cid)}>✎ Change body and clothes</button> : null}
    <LookCard />
    {cid && r ? <Card id="inview" title={part ? sc.nodes[part]?.name ?? "This part" : "This part"} note="bone · shapes" demo={["blink", "studio"]}>
      <PartBox id={cid} rig={r} />
    </Card> : null}
  </>;
}
// 🦴 Pose: pose / key, the selected bone, turn presets, the library, the 3D stage
// 3D-1: Pose has two tabs - Animation 2D (the pose / animation library, turns...) and Animation 3D (3D motions -> Import 3D Motion)
const usePoseTab = create<{ t: "2d" | "3d" }>(() => ({ t: (() => { try { return localStorage.getItem("t2.poseTab") === "3d" ? "3d" : "2d"; } catch { return "2d"; } })() }));
if (typeof window !== "undefined") window.addEventListener("t2-posetab", () => { try { const t = localStorage.getItem("t2.poseTab") === "3d" ? "3d" : "2d"; usePoseTab.setState({ t }); useStep.setState({ step: t === "3d" ? "motion" : "rig" }); } catch { /* */ } useCharMode.setState({ mode: "pose" }); });
function PoseCards({ id, rig }: { id: Id | null; rig: Rig | undefined }) {
  const tab = usePoseTab((q) => q.t), step = useStep((q) => q.step), t = step === "motion" ? "3d" : step === "rig" ? "2d" : tab;      // step 5 Rig = poses and keys in 2D, step 6 = 3D motions
  if (!id || !rig) return <Card id="pose" title="Pose"><p className="ced-p">Pick a character to pose it (or make one in step 1 Create).</p></Card>;
  if (t === "3d") return <><Anim3DCards id={id} /><Section id="ch-stage" title="🎬 3D stage and timing"><StageBox id={id} rig={rig} /></Section></>;
  return <>
    <button className="pri mke-open" data-mkeopen="1" title="Open the 2D Motion Key Editor (Shift + K): bone picture, lock hands / feet (keyed), IK options, Reverse Joint, Flip Hip, Set Key / Reset" onClick={openMKE}>🤸 Motion Key Editor <span className="dim">Shift+K</span></button>
    <Card id="pose" title="Pose" demo={["pose", "keying"]}><PoseCard id={id} rig={rig} /></Card>
    <BoneCard id={id} rig={rig} />
    <HandsFeetCard id={id} rig={rig} />
    <Card id="lib" title="Library" note="poses · animations" demo={["library"]}><LibraryBox id={id} rig={rig} /></Card>
  </>;
}
function Panel() {
  const sc = useApp((s) => s.doc.scene), sel0 = useApp((s) => s.selection), m3ids = useM3((q) => (q.open ? q.ids : null)), sel = sel0.length ? sel0 : m3ids ?? [], ch = charOf(sc, sel[0]), rig = rigOf(ch ?? undefined) ?? undefined, tool = useApp((s) => s.tool);
  const mode0 = useCharMode((q) => q.mode), id = ch && rig ? ch.id : null;
  const [all] = useState(() => { try { return localStorage.getItem("t2.charTab") === "all"; } catch { return false; } });      // tests only (t2.charTab = "all"): every mode's cards at once
  const mode: CharMode = mode0, step = stepNow(useStep((q) => q.step), mode0);
  return <div className={"char-panel cmode-" + mode}><CharacterEditor /><ComposerWindow /><DexterWindow /><BodyMakerWindow /><TurnWindow /><FaceCreatorWindow />
    <div className="char-body">
      <ToolOptions tool={tool} />
      {(mode === "object" && step !== "views") || all ? <ObjectCards id={id} rig={rig} all={all} /> : null}
      {(mode === "object" && step === "views") || all ? <TurnCards id={id} rig={rig} /> : null}
      {mode === "edit" || all ? <EditCards id={id} /> : null}
      {mode === "pose" || all ? <PoseCards id={id} rig={rig} /> : null}
      {mode === "face" || all ? <>
        <Card id="facecreator" title={id && dexOf(sc, id) ? "🙂 Face" : "🙂 Face Creator"} note={id && dexOf(sc, id) ? "🎭 Dexter cartoon" : "sliders · FFD"}><FaceCreatorCard id={id} /></Card>
        {id && dexOf(sc, id) ? null : <Card id="headlayers" title="Head from your own layers" note="masks"><HeadLayersCard id={id} /></Card>}
        <Card id="faceanim" title="Animate the face" note="expressions · lips · puppet"><FaceAnimCard id={id} /></Card>
      </> : null}
    </div>
  </div>;
}
// 🙂 Face Creator (owner 2026-12-21): make a human (or creature) face with sliders like MetaHuman, bend any part with FFD, then put it on
// the character as named head layers that turn in 360
function FaceCreatorCard({ id }: { id: Id | null }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), pick = sel[0] ?? id, tg = targetOf(sc, pick), made = !!faceParamsFor(sc, pick);
  const dex = id && dexOf(sc, id) ? id : null; if (dex) return <div className="fc-card"><p className="ced-p">The face, hair and mouth of this character are made in its own builder.</p>
    <div className="fc-card-btns"><button className="char-btn" data-dex-edit="face" onClick={() => openDexter(charSpot, dex)}>✎ Change the face</button></div></div>;
  const what = tg.kind === "none" ? "Nothing picked: the face becomes an object of its own (or ➕ New character in the window)." : tg.kind === "replace" ? `${tg.name}: ✔ Put on replaces its stick head with named head layers (Face, Eye L / R, Brow L / R, Nose, Mouth, Hair front / back...).` : tg.kind === "rig" ? `${tg.name}: the face goes on its head bone (Whole head hides the old head drawing; Face only puts the features on it).` : `${tg.name}: the face goes on this object and moves with it (Face only = eyes, brows, nose, mouth; Whole head = a full head).`;
  return <div className="fc-card">
    <p className="ced-p">{made ? "This face was made in the Face Creator: open it to change any slider; ✔ Put on replaces it. " : ""}{what}</p>
    <div className="fc-card-btns">
      <button className="char-btn" data-fc-open="1" onClick={() => openFaceCreator(pick ?? null)}>{made ? "🙂 Edit face" : "🙂 Open Face Creator"}</button>
    </div>
  </div>;
}
// the active tool's own options, wherever that tool is used (Liquify modes / size / strength, brush settings, transform)
function ToolOptions({ tool }: { tool: string }) {
  if (tool === "liquify") return <Section id="ch-toolopt-liq" title="💧 Liquify options" defaultOpen><LiquifyPanel /></Section>;
  if (tool === "paintbrush" || tool === "eraser") return <Section id="ch-toolopt-brush" title="🖌 Brush options" defaultOpen><BrushPanel /></Section>;
  if (tool === "xform") return <Section id="ch-toolopt-xform" title="⤢ Transform options" defaultOpen><TransformPanel /></Section>;
  return null;
}
const mode: ModeModule = {
  id: "character",
  tools: [
    { id: "select", label: "Select", key: "V", group: "Select", sub: ["object", "face"], hint: "Click = a part (hand, head...), Alt+click = the whole character, Ctrl+click = one shape, Tab / Shift+Tab = level up / down; double-click = change the character" },
    { id: "bones", label: "Pose", key: "B", group: "Pose", sub: ["pose"], hint: "Drag a bone's end to turn it, a hand / foot handle to reach (IK; Alt = only that bone), the square hips handle to move the body; double-click a hand / foot = pin it", handler: boneTool("pose") },
    { id: "fas", label: "Face Setup", group: "Pose", sub: ["face"], hint: "Facial Animation Setup: pick an expression, then drag its 12-point box handles (Deform) or the layer (Transform)", handler: faceSetupTool },
    { id: "stage", label: "Stage", key: "Alt+G", group: "World", sub: ["object", "pose"], hint: "Characters in the 3D world: drag on the ground, Shift + drag to turn", handler: stageTool },
    ...drawTools(["edit", "face"], { direct: "Edit a part's drawing for the current view (its points)", pen: "Draw / add points (in Character views: the shapes go into the chosen part, only in that view)" }, { gradient: "Shift+G" }),      // K4: the same Draw · Paint · Deform as every mode
    ...deformTools({ xform: ["object", "edit", "face"], liquify: ["edit", "face"] }),
    { id: "viewffd", icon: "▦", label: "Reshape (FFD)", group: "Deform", sub: ["edit"], studio: true, hint: "Character views: a lattice over the chosen part in this view - drag points (soft falloff), inside = move it, Alt turn, Ctrl scale, FFD shape presets", handler: viewFfdTool },
  ],
  Panel,
};
export default mode;
export type { SceneNode };
