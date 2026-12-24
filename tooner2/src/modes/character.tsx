// Character mode (phase C1: rig core - TOONER2_CHARACTER_PLAN.md). Add the ready-made stick person or rig your own art with a template
// (person, animal, bird, insect, fish / snake); turn the character with the View slider (every view is a drawing: parts swap / morph per
// view, the joints move per view, the draw order changes per view, the left side is the mirror); pose with the Bones tool (FK, IK on hands
// / feet); give any part its drawing for a view ("start from neighbour" keeps the points, so turning morphs).
import { View3D, openView3D } from "../ui/view3d";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../ui/store";
import { fitFrame } from "../ui/actions";
import { Section } from "../ui/Section";
import { GuideButton } from "../ui/guideView";
import { boneTool, keyPoseNow, useBones } from "../ui/boneTool";
import { stageTool } from "../ui/stageTool";
import { autoFitPerson, CharacterEditor, openCharEditor, openNewCharacter, setCharMakers, useCharEditor } from "../ui/charEditor";
import { CHAR_MODES, setCharMode, useCharMode, wireCharMode, type CharMode } from "../ui/charMode";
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
import { addToeBones } from "../core/toes";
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
import { Head360Panel, head360Tool } from "../ui/head360";
import { Angle360Panel, angle360Tool } from "../ui/angle360";
import { FaceSetupPanel, faceSetupTool } from "../ui/faceSetup";
import { autoMask, faceLayer, headLayers, maskState } from "../core/headLayers";
import { FaceCreatorWindow, openFaceCreator } from "../ui/faceCreator";
import { CharacterCreatorWindow, openCharacterCreator } from "../ui/characterCreator";
import { ComposerWindow, openComposer } from "../ui/composerWindow";
import { DexterTurn, DexterWindow, openDexter, pickedDexter } from "../ui/dexterWindow";
import { keyTurnAnim, TURN_ANIMS, type TurnAnim } from "../core/turnAnims";
import { BodyStudioWindow, openBodyStudio } from "../ui/bodyStudio";
import { setOutlineMerge } from "../core/outlineMerge";
import { faceParamsFor, targetOf } from "../core/faceCreator/toScene";
import { setKeys } from "../core/views";
import { groupNodes, subtree } from "../core/doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../core/geom";
import { mirrorPose, SLOTS, SW_HALF, TEMPLATES, VIEW_NAMES, autoBindPart, sideOfName, charOf, drawOf, effView, normView, shownDrawing, turnMode, partOf, pinPoint, poseBones, rigOf, setRig, twoAngles, viewRig, viewSide, viewsOf, withPins, type Bone, type Rig, type ShapeDraw, type Slot, type Views } from "../core/rig";
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { removeKeys, setKey } from "../core/anim";
import { addProp, attachObject, detachProp, moveProp, PROP_KINDS, propsOfChar, setGrip } from "../core/props";
import { deleteNodes } from "../core/doc";
import { captureAnim, applyLibPose, canUseLibrary, libMissing, capturePose, keyTurn, DEFAULT_BEH, GROUPS, type Behaviour, type Group, type InStyle, type LibAnim, type LibPose, type MotionLib, type MyPose } from "../core/motionLib";
import type { ModeModule } from "./registry";
import { deformTools, drawTools } from "./drawTools";
import { AGES, BUILD_SLOTS, DEFAULT_FACE, EXPRESSIONS, FACE_KEYS, FACE_STYLES, PARTS, PART_LABEL, addDrawnState, addFace, addFaceTo, addHeadShapes, autoBlink, envelope, faceIn, faceOf, faceOfChar, faceSet, faceSets, keyVisemes, lipSync, loadFaceSets, partOfPiece, removeDrawnState, resetEdits, setFace, setThumb, stateSVG, visemesFromAudio, type DrawnStroke, type FaceParams, type PartKey, type SlotId } from "../core/face";
import { create } from "zustand";
import { savePreset, usePresetList } from "../ui/presetStore";
import { PresetActions, UserCreatedHead } from "../ui/presetUI";
import { USER_CAT, type Preset } from "../core/presets";
import { applyPose } from "../core/anim";
import { audioEvents, audioOf, mixEvents, sfxPCM } from "../core/audio";
import { decodeAsset, decoded } from "../render/audioDecode";
import { toLib3D } from "../core/lib3d";
import { addStickPerson } from "../core/stickPerson";
import { attachRest } from "../core/charImport";
import { BASE_CHARACTER_SVG } from "../data/baseCharacter";
import { charThumb, packCharacter, placeCharacter, type SavedChar } from "../core/myChars";
import { deleteMyChar, exportMyChar, importMyChar, loadMyChars, readMyChar, renameMyChar, useMyChars } from "../ui/myCharStore";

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
function TurnStyle({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), mode = turnMode(rig), { a, mirror } = viewSide(rig.view);
  const setMode = (m: "switch" | "morph") => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, turn: m })), m === "switch" ? "Turn style: Switch (CTA)" : "Turn style: Smooth morph");
  const under = new Set(subtree(sc, id, []));
  const target = sel.find((q) => q !== id && under.has(q) && sc.nodes[q]);
  const viewShapes = (root: Id) => subtree(sc, root, []).filter((q) => { const n = sc.nodes[q]; return n?.kind === "shape" && !!drawOf(n)?.views && Object.keys(drawOf(n)!.views!).length > 1; });
  const pieces = target ? viewShapes(target) : [];
  const tn = target ? sc.nodes[target] : undefined, pStyle = (tn?.extra as { turn?: string } | undefined)?.turn === "smooth" ? "smooth" : "switch";
  const slot = SLOTS.find((q) => Math.abs(q - a) < 0.01) as Slot | undefined, next = slot !== undefined && slot < 180 ? (slot + 45) as Slot : undefined;
  const hiddenHere = slot !== undefined && pieces.length > 0 && pieces.every((q) => !shownDrawing(drawOf(sc.nodes[q])!.views![slot]));
  const editViews = (label: string, f: (v: Views, ex: Record<string, unknown>) => Views | null, extra?: (ex: Record<string, unknown>) => Record<string, unknown>) => {
    const s0 = S().doc.scene, nodes = { ...s0.nodes }; let n = 0;
    for (const q of pieces) { const nd = s0.nodes[q], ex = { ...((nd.extra as Record<string, unknown>) ?? {}) }, v = f({ ...((ex.views as Views) ?? {}) }, ex); if (!v) continue; nodes[q] = { ...nd, extra: { ...ex, views: v } as never }; n++; }
    if (target && extra) { const nd = nodes[target]; nodes[target] = { ...nd, extra: extra({ ...((nd.extra as Record<string, unknown>) ?? {}) }) as never }; }
    if (n || extra) S().setScene({ ...s0, nodes }, label);
  };
  const setPiece = (st: "switch" | "smooth") => { if (!target) return; const s0 = S().doc.scene, nd = s0.nodes[target], ex = { ...((nd.extra as Record<string, unknown>) ?? {}) }; if (st === "smooth") ex.turn = "smooth"; else delete ex.turn; S().setScene({ ...s0, nodes: { ...s0.nodes, [target]: { ...nd, extra: (Object.keys(ex).length ? ex : undefined) as never } } }, `"${nd.name}": ${st === "smooth" ? "smooth morph" : "switch"} when turning`); };
  const hide = () => { if (slot === undefined) return; editViews(hiddenHere ? `Show "${tn?.name}" at ${slot}°` : `Hide "${tn?.name}" at ${slot}°`, (v, ex) => {
    const st = { ...((ex.hidV as Record<string, unknown>) ?? {}) };
    if (hiddenHere) { if (!(String(slot) in st)) return null; v[slot] = st[slot] as never; delete st[slot]; } else { if (!shownDrawing(v[slot])) return null; st[slot] = v[slot]; v[slot] = null; }
    ex.hidV = Object.keys(st).length ? st : undefined; return v; }); };
  const copyNext = () => { if (slot === undefined || next === undefined) return; editViews(`Copy "${tn?.name}" ${slot}° to ${next}° (same points: reshape it at ${next}°)`, (v) => { if (!v[slot]) return null; v[next] = v[slot]; return v; }, (ex) => ({ ...ex, turn: "smooth" }));
    S().say(`Copied: turn to ${next}° and reshape it with Edit points - the points match, so it morphs smoothly between ${slot}° and ${next}°`); };
  // the switch strip: 0..180 (turned left = the same, mirrored); the drawn angles, the switch blends, where the picked piece is hidden, the angle now
  const W = 228, X = (deg: number) => 6 + (deg / 180) * (W - 12);
  const hid = (s: Slot) => pieces.length > 0 && pieces.every((q) => !shownDrawing(drawOf(sc.nodes[q])!.views![s]));
  return <div className="turn-style" data-turnstyle={mode}>
    <div className="prop"><span>Turn style</span><div className="seg">
      <button className={"mini" + (mode === "switch" ? " on" : "")} data-turnmode="switch" title="Cartoon Animator's way: one drawing per drawn angle, moved / sized in between, switched half way with a quick 8° blend - no melting outlines" onClick={() => setMode("switch")}>Switch</button>
      <button className={"mini" + (mode === "morph" ? " on" : "")} data-turnmode="morph" title="The drawings are blended all the way between the drawn angles - for drawings made with matched points" onClick={() => setMode("morph")}>Smooth</button></div></div>
    <svg className="turn-strip" width={W} height={34} viewBox={`0 0 ${W} 34`}>
      <line x1={X(0)} x2={X(180)} y1={14} y2={14} stroke="#556" strokeWidth={4} strokeLinecap="round" />
      {SLOTS.map((q) => <g key={q}><line x1={X(q)} x2={X(q)} y1={6} y2={22} stroke={hid(q) ? "#a55" : "#cfd8ea"} strokeWidth={2} /><text x={X(q)} y={32} fontSize={8} textAnchor="middle" fill="#9aa6bd">{q}°</text></g>)}
      {mode === "switch" ? [22.5, 67.5, 112.5, 157.5].map((m) => <rect key={m} className="turn-switch" x={X(m - SW_HALF * 45)} y={10} width={X(m + SW_HALF * 45) - X(m - SW_HALF * 45)} height={8} rx={2} fill="#f5b942" opacity={0.85}><title>switch at {m}° (blend {Math.round(m - SW_HALF * 45)}-{Math.round(m + SW_HALF * 45)}°)</title></rect>) : null}
      <circle cx={X(a)} cy={14} r={5} fill="#5aa9ff" stroke="#fff" strokeWidth={1.5}><title>now: {Math.round(normView(rig.view))}°{mirror ? " (turned left: the right side mirrored)" : ""}</title></circle>
    </svg>
    <p className="dim">{mode === "switch" ? "Yellow = where a drawing switches to the next (a quick blend); in between each drawing is only moved / sized." : "Blended all the way between the drawn angles."}{mirror ? " Turned left: the right side's drawings mirrored; the front / back stay the right way round." : ""}</p>
    {target ? <div className="turn-piece" data-turnpiece={target}>
      <div className="prop"><span title={pieces.length + " drawn pieces"}>{tn?.name}</span><div className="seg">
        <button className={"mini" + (pStyle === "switch" ? " on" : "")} data-piece-turn="switch" disabled={!pieces.length} onClick={() => setPiece("switch")} title="Like the character (Switch)">Switch</button>
        <button className={"mini" + (pStyle === "smooth" ? " on" : "")} data-piece-turn="smooth" disabled={!pieces.length} onClick={() => setPiece("smooth")} title="Only this part / piece blends all the way (its drawings have matched points)">Smooth</button></div></div>
      <div className="ced-btns">
        <button className="mini" data-turn-hide disabled={slot === undefined || !pieces.length} title={slot === undefined ? "Turn to a drawn angle first (0, 45, 90, 135, 180)" : "Not shown at this drawn angle (a far ear behind the head); it hides / shows at the switch"} onClick={hide}>{hiddenHere ? `Show at ${slot}°` : `Hide at ${slot ?? "—"}°`}</button>
        <button className="mini" data-turn-copy disabled={next === undefined || !pieces.length} title={next === undefined ? "Turn to 0, 45, 90 or 135 first" : `Copies this drawing to ${next}° with the same points - reshape it there: it morphs smoothly`} onClick={copyNext}>Copy {slot ?? "—"}° → {next ?? "—"}°</button>
      </div>
      {!pieces.length ? <p className="dim">This part has one drawing (it turns by the bones / auto turn).</p> : null}
    </div> : <p className="dim">Click a part (Ctrl+click: one shape) for its own turn settings.</p>}
  </div>;
}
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
    <p className="ced-p">Bone setup (name, role, side, limits, lock, IK): <button className="char-bone-setup" onClick={() => { openCharEditor(id, "", "bones"); useCharEditor.setState({ bone: b.id, bones: [b.id] }); }}>🦴 Character Editor › IK / FK</button></p>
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
    <button className="pri mke-open" data-spropen="1" title="Open the Sprite Editor (Alt+S): every drawing of the hands / feet, sprite keys, Auto by angle, Ben's sheet hands; ✋ Hand Pose Editor = Alt+H" onClick={openSprite}>🖐 Sprite Editor <span className="dim">Alt+S</span></button>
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
  if (!part) return <p className="dim char-part-hint">The whole character is selected. Click a part (here above or on the canvas) for its bone and its shapes; its drawing per view is in ＋ Character Editor › ⑥ 360 views.</p>;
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
    <div className="ced-btns"><button className="char-views-open" title="Its drawing and position in each turn view (front, 3/4, side, back; up / down)" onClick={() => { openCharEditor(id, "", "views"); useCharEditor.setState({ sel: part.id, sels: [part.id] }); }}>🧭 Its views… (Character Editor ⑥)</button></div>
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
    <div className="face-turn" title="The head's own turn (Face rig), on top of the body's turn: click a dot or drag between them"><div className="row"><b>Head turn</b><span className="dim">{Math.round(P.turn)}°</span><KeyBtn id={fid} p="face.turn" label="Head turn" /></div>
      <TurnGrid rows={1} view={P.turn} w={250} className="face-turn-grid" onSet={(v, _p, l) => set({ turn: Math.max(-180, Math.min(180, Math.round(nearTurn(P.turn, v)))) }, "Head turn " + l, "face-turn:" + fid)} /></div>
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
  { id: "spr", title: "Sprite Editor", icon: "🖐", guide: "ch-sprite", Body: () => <SpriteEditorPanel />, tool: false, at: "right", off: [-120, 80], rail: true, w: 470, h: 780 },      // 3D-7: CTA's Sprite Editor (hands / feet drawings, sprite keys, Auto by angle) - Alt+S
  { id: "hpose", title: "Hand Pose Editor", icon: "✋", guide: "ch-handpose", Body: () => <HandPosePanel />, tool: false, at: "right", off: [-90, 100], rail: true, w: 420, h: 640 },      // 3D-7: CTA's Hand Pose Editor for sprite hands - Alt+H
  { id: "lay", title: "Layer Editor", icon: "⧉", guide: "ch-layer", Body: () => <LayerEditorPanel />, tool: false, at: "right", off: [-60, 120], rail: true, w: 380, h: 640 },      // 3D-8: CTA's Layer Editor (layer keys) - Alt+L
  { id: "mclip", title: "Motion clip", icon: "🎞", guide: "an-mclips", Body: () => <MotionClipPanel />, tool: false, at: "right", off: [-110, 90], rail: true, w: 320, h: 640 },
  { id: "v3d", title: "3D View", icon: "🧊", guide: "an-3dview", Body: () => <View3D />, tool: false, at: "right", off: [-450, 60], rail: true, w: 340, h: 470 },      // 3D-9: the 3D stage from above (depth)      // 3D-4: the picked motion clip
  { id: "h360", title: "360 Head Creator", icon: "🔄", guide: "ch-head360", Body: () => <Head360Panel />, at: "left", w: 340, h: 680 },      // F2: its canvas tool is the 🔄 tool
  { id: "a360", title: "360 Angle Creator", icon: "🔄", guide: "ch-angle360", Body: () => <Angle360Panel />, at: "left", off: [18, 18], w: 560, h: 780 },      // 3D-A: every part's angle pad; its canvas tool is the a360 tool
  { id: "fas", title: "Facial Animation Setup", icon: "🙂", guide: "ch-facesetup", Body: () => <FaceSetupPanel />, at: "left", off: [26, 26], w: 360, h: 700 },      // F3: its canvas tool is the 🙂 tool
]);
// F1 card (Face mode): what the head's layers are + open the Layer Manager / Auto mask in one click
function HeadLayersCard({ id }: { id: Id | null }) {
  const sc = useApp((s) => s.doc.scene); if (!id) return <p className="ced-p">Select a character.</p>;
  const rows = headLayers(sc, id), face = faceLayer(sc, id, rows), masked = rows.filter((q) => maskState(sc, id, q.id, face) === "on").length;
  return <><p className="ced-p hl-card-p">{rows.length ? <>{rows.length} head layers · mask shape: <b>{face ? sc.nodes[face]?.name : "none (name a layer Face)"}</b> · {masked} masked</> : "No head layers: attach parts to the Head bone, or import an SVG whose head group holds groups named Face, Eye L, Brow R, Nose, Mouth..."}</p>
    <div className="row wrap"><button className="mini hl-open" title="The Layer Manager window: the head's layers with 👁 🔒 ● ✂ (mask by the Face) and drag = order" onClick={() => { useApp.getState().select([id]); wm.open("lmgr"); }}>🗂 Layer Manager</button>
      <button className="mini h3-open" title="🔄 360 Head Creator: the head turns left / right / up / down - features slide, squash and go under the face at angle points" onClick={() => { useApp.getState().select([id]); useApp.getState().setTool("h360"); }}>🔄 360 Head Creator</button>
      <button className="mini fas-open" title="🙂 Facial Animation Setup: every feature's expressions (blink, smile, raise...) made by bending / moving / switching your own layers" onClick={() => { useApp.getState().select([id]); useApp.getState().setTool("fas"); }}>🙂 Facial Animation Setup</button>
      <button className="mini fk-open" title="😀 Face Key Editor (Animate, Ctrl+K): key expressions, templates, head turn / tilt at the playhead" onClick={() => { useApp.getState().select([id]); useApp.setState({ mode: "animate" }); requestAnimationFrame(() => useApp.getState().setTool("fke")); }}>😀 Face Key Editor</button>
      <button className="mini ht-open" title="🎯 Head turn gizmo (Animate, H): drag on the canvas to turn / tilt the head - keys at the playhead" onClick={() => { useApp.getState().select([id]); useApp.setState({ mode: "animate" }); requestAnimationFrame(() => useApp.getState().setTool("hturn")); }}>🎯 Head turn</button>
      <button className="mini lips-open" title="👄 Voice & Lips (Animate): lip-sync from a voice clip or typed words, mouth-shape keys on the Lips row" onClick={() => { useApp.getState().select([id]); useApp.setState({ mode: "animate" }); let n = 0; const go = () => { const st = useApp.getState(); if (st.mode === "animate" && st.modeReady) wm.open("lips"); else if (n++ < 100) setTimeout(go, 50); }; setTimeout(go, 30); }}>👄 Voice & Lips</button>
      <button className="mini fp-open" title="🎎 Face Puppet (Animate): the mouse drives the face live; record it as keys" onClick={() => { useApp.getState().select([id]); useApp.setState({ mode: "animate" }); requestAnimationFrame(() => useApp.getState().setTool("fpup")); }}>🎎 Face Puppet</button>
      <button className="mini hl-auto" disabled={!face} title="The eyes and brows are clipped by the Face in every view (they vanish at the face's edge when the head turns)" onClick={() => { const r = autoMask(useApp.getState().doc.scene, id); if (r.ids.length) useApp.getState().setScene(r.scene, "Auto mask"); useApp.getState().say(r.ids.length ? "Masked by the Face: " + r.ids.map((q) => sc.nodes[q]?.name).join(", ") : "No eye or brow layers found (name them Eye L, Brow R...)"); }}>✂ Auto mask (eyes, brows)</button></div></>;
}
wireCharMode();      // V2: Object / Edit / Pose (ui/charMode.ts)
// 🦴 Character Editor… - always at the top of Build & rig: the selected character, the only one, or pick one (also: double-click a
// character with the Select tool)
function OpenEditor({ ch }: { ch: Id | null }) {
  const sc = useApp((s) => s.doc.scene), chars = Object.values(sc.nodes).filter((n) => rigOf(n) && n.kind === "group");
  if (!chars.length) return null;
  const one = ch ?? (chars.length === 1 ? chars[0].id : null);
  if (one) return <button className="char-open-editor" title="Attach parts to bones (drag and drop), test pose, bones, 360 views - or double-click the character (Select tool)" onClick={() => openCharEditor(one)}>🦴 Character Editor…</button>;
  return <div className="char-open-row"><span>🦴 Character Editor:</span><select className="char-open-pick" value="" onChange={(e) => { if (e.target.value) { S().select([e.target.value]); openCharEditor(e.target.value); } }}><option value="">choose a character…</option>{chars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>;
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
  { id: "head360", title: "18 · Head from your own layers: 360 turn + expressions" },
  { id: "facekeys", title: "19 · Face Key Editor + Face Puppet: keyed expressions, head keys, a puppet take" },
  { id: "lips", title: "20 · Voice & Lips: lip-sync keys on the Lips row (from typed words)" },
  { id: "fcliplib", title: "21 · Facial clips: copy / paste onto another character + the Facial Clip Library" },
  { id: "tts", title: "22 · Text to speech: two characters talk (Built-in voices), lips keyed from the words" },
  { id: "lipstr", title: "23 · Lip key strength: the same word whispered, said and shouted (45 / 100 / 170 %)" },
  { id: "m3import", title: "24 · Import 3D Motion: a 3D walk seen at 3/4, then a run from the side (bands on the timeline)" },
  { id: "m3skel", title: "25 · Our 3D library on 3 skeletons: a person, a stickman and a full body with shoulders (bone mapping)" },
  { id: "m3body", title: "26 · Body tab + toe bones: toe roll in a walk, an uphill walk (offsets), walking toward the camera (Z 600)" },
  { id: "a360", title: "27 · 360 Angle Creator: each part's drawing per angle - Ben kneeling, the far foot fixed at its point" },
  { id: "mclips", title: "28 · Motion clips: Ben walks (2 loops), waves, sits down - clips joined by Blend in + Align, one fix on top" },  { id: "mke", title: "29 · Motion Key Editor: Ben squats and reaches - hands / feet locked (red keys, straight) vs not locked (grey, arcs)" },  { id: "sprites", title: "30 · Sprite Editor + Hand Pose: Ben punches (a Fist key), waves (Auto Hand Flip: his palm), thumbs up (library hand)" },  { id: "layers", title: "31 · Layer Editor: Ben puts his hands behind his back (a Bottom key), then crosses his arms and swaps the top one" },  { id: "bonehands", title: "32 · Bone hands: Ben's right hand closes smoothly into a fist and points; the left waves open" },  { id: "mymotions", title: "33 · 3D-9: Ben walks and turns from front to side (projection keys); Ben's kneel saved and put on a short kid (retargeted)" },  { id: "fbben", title: "34 · 3D-B: free-bone Ben (layers + bones, no rig) walks, waves and kneels from 3D motions - Human bones, end effectors, Custom Rig GUI" },  { id: "pilot", title: "35 · Motion Pilot: Ben walks under the mouse and back (Move X, Flip, Walk by mouse movement), five butterflies follow a leader (Turn + Flock)" }, { id: "pilot2", title: "36 · Motion Pilot samples: bubbles fade in on a click one after another (Flock), a flame of 4 pictures, a jellyfish (Scale + Wave) whose take was converted to a path" }, { id: "pilot3", title: "37 · Motion Pilot: a cartoon car drives under the mouse and back - Move X, Flip, Y-axis Vibration (engine), its two tires turn (Rotating tires by mouse movement)" },  { id: "scenepilot", title: "38 · Motion Pilot › 🌿 Scene: a windy meadow - three mouse swipes = gusts through the grass and trees, a click = a camera jolt, the clouds drift after the mouse; Ben stands in it" },
  { id: "facemodel", title: "39 · Face model (0.8): one front drawing turns in 360 on a ball (Auto turn) + a face on a cup turns on its ball" },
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
function Card({ id, title, note, demo, children }: { id: string; title: React.ReactNode; note?: string; demo?: string[]; children?: React.ReactNode }) {
  const open = useOpenCard((q) => q.id === id);
  const flip = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest(".guide-btn, button, input, select, label")) return; const nx = open ? "-" : id; useOpenCard.setState({ id: nx }); try { localStorage.setItem("t2.openCard", nx); } catch { /* fine */ } };
  return <section className={"char-card fold" + (open ? " open" : "")} data-card={id}><h4 onClick={flip} title="Click: open / fold this group"><GuideButton id={"ch-" + id} /><span className="t">{title}</span>{note ? <span className="ced-h-note">{note}</span> : null}{void demo}<span className="cc-arrow">▸</span></h4><div className="cc-body">{children}</div></section>;
}
// UI5: the step bar replaces the mode buttons; leaving Face (any way) ends a face build
useCharMode.subscribe((a, b) => { if (a.mode !== b.mode && a.mode !== "face" && useBuild.getState().face) useBuild.setState({ face: null }); });
// V2: the canvas modes (ui/charMode.ts) + the face rig (kept for reference; the step bar is shown instead)
export function ModeBar({ mode }: { mode: CharMode }) {
  const pick = (m: CharMode) => { if (m !== "face" && useBuild.getState().face) useBuild.setState({ face: null }); setCharMode(m); };
  return <div className="char-modes"><GuideButton id="char-modes" />{CHAR_MODES.map(([m, ic, l, tip]) => <button key={m} data-cmode={m} className={"char-mode" + (mode === m ? " on" : "")} title={tip} onClick={() => pick(m)}><span className="ic">{ic}</span>{l}</button>)}
    <button data-cmode="face" className={"char-mode face" + (mode === "face" ? " on" : "")} title="The face rig (the head has its own rig and its own views)" onClick={() => pick("face")}><span className="ic">🙂</span>Face</button></div>;
}
function ExamplesMenu({ all }: { all: boolean }) {
  return <details className="char-examples-menu" open={all || undefined}><summary>▶ Examples <span className="k">{CHAR_EXAMPLES.length} ▾</span></summary>
    <p className="ced-p">Each opens in a new tab and plays (Space = play / pause); a note on the canvas says what to watch.</p>
    <div className="col char-examples">{CHAR_EXAMPLES.map((ex) => <button key={ex.id} data-ex={ex.id} className="char-example" onClick={() => openExample(ex.id)}>{ex.title}</button>)}</div></details>;
}
// ⬚ Object: the whole character (no bones) - make / open it, size, opacity, turn, props
function ObjectCards({ id, rig, all }: { id: Id | null; rig: Rig | undefined; all: boolean }) {
  const name = useApp((s) => (id ? s.doc.scene.nodes[id]?.name : null));
  return <>
    <ExamplesMenu all={all} />
    <Card id="char" title={name ?? "Characters"} demo={["rig"]}>
      <div className="char-start"><button className="char-new" title="The Character Editor, step by step: import an SVG (or use art from the canvas, or the stick person), skeleton, attach parts, IK / FK" onClick={openNewCharacter}>＋ New character…</button><div className="char-modes"><b>Make a character - pick a way</b>
        <button data-studio-open="1" title="Slider mode: pick a base, swap parts, morph the body with sliders, then fix any part at any angle in the 360 Creator" onClick={() => openBodyStudio()}><i>🎚</i>Slider mode<small>base, parts, sliders, 360 Creator</small></button>
        <button data-cmp-open="1" title="Cartoon Animator mode: a face, then drawn clothes, shoes and hands swapped onto the skeleton" onClick={openComposer}><i>🧩</i>Cartoon Animator mode<small>drawn parts: swap, recolour, save</small></button><button data-dexter-open="1" title="Dexter style: its own builder with sliders, pen and FFD for face, hair, body and clothes; ✔ puts the character here, rigged, with the 360 turn" onClick={() => openDexter(charSpot, pickedDexter())}><i>🎭</i>Dexter style<small>own builder: face, hair, body, 360 turn</small></button><button data-cc-open="1" className="old" title="The slider window from before: five views next to each other, look-alikes" onClick={() => openCharacterCreator()}>Classic slider window (look-alikes)</button></div><OpenEditor ch={id} /></div>
      <CharLibrary />
      {id ? <><SizeRow id={id} /><OpacityRow id={id} /><div className="ced-btns"><button className="danger char-remove-rig" onClick={() => removeRig(id)} title="Takes the skeleton off: the art stays as a plain group where it is now">Remove skeleton (keep the art)</button></div></>
        : <p className="ced-p">Select a character on the canvas, or make one: ＋ New character… (an SVG, art you drew in ✎ Edit mode, or the stick person).</p>}
    </Card>
    {id && rig ? <>
      <Card id="turn" title="Turn" demo={["views"]}><ViewBar id={id} rig={rig} /><DexterTurn id={id} spot={charSpot} /><TurnStyle id={id} rig={rig} /></Card>
      <Card id="props" title="Props in hands" demo={["props"]}><PropsBox id={id} rig={rig} /></Card>
    </> : null}
  </>;
}
// K1: under ＋ New character…: the ready-made characters and My characters (saved from the editor's Finish step); click = onto the stage
const charSpot = (): [number, number] => { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85]; };
export function addSaved(c: SavedChar, label = c.name): Id {
  const [x, y] = charSpot(), r = placeCharacter(S().doc.scene, c, x, y), n = r.scene.nodes[r.id];
  S().setScene({ ...r.scene, nodes: { ...r.scene.nodes, [r.id]: { ...n, name: c.name, extra: { ...n.extra, myChar: c.id } } } }, "Add " + label); S().select([r.id]); return r.id;
}
export function addBaseCharacter(): Id | null {
  const s0 = S().doc.scene, r = importCharacter(s0, BASE_CHARACTER_SVG, "biped"); if (!r.id) return null;
  const s1 = addToeBones(attachRest(autoFitPerson(r.scene, r.id), r.id).scene, r.id), c = packCharacter(s1, r.id, "Base character", "base")!      /* 3D-2: our starting characters come with toe bones */, [x, y] = charSpot(), p = placeCharacter(s0, c, x, y), n = p.scene.nodes[p.id];
  S().setScene({ ...p.scene, nodes: { ...p.scene.nodes, [p.id]: { ...n, name: "Base character" } } }, "Add base character"); S().select([p.id]); return p.id;
}
// 3D-B 🧍 3D Motion dummies (Cartoon Animator's "Dummy for 3D Motion"): the base character in plain greys, its face hidden (a plain head),
// standing at one of the 5 angles; "All 5" = a row of the 5 (each with the selected character's 3D motion clip at its angle, if it has one)
export const DUMMY_ANGLES: [number, string][] = [[0, "Front 0"], [-45, "Front Side -45"], [-90, "Side -90"], [-135, "Back Side -135"], [180, "Back 180"]];
function greyDummy(s: Scene, id: Id, view: number, name: string): Scene {
  const nodes = { ...s.nodes }, lum = (c: string) => { const m = /^#?([0-9a-f]{6})/i.exec(c); if (!m) return 0.6; const v = parseInt(m[1], 16); return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255; };
  const grey = (c: string) => { const g = Math.round(150 + lum(c) * 70), h = g.toString(16).padStart(2, "0"); return "#" + h + h + h; };
  const head = (nodes[id] as { children?: Id[] }).children?.map((c) => nodes[c]).find((n) => n?.name?.toLowerCase() === "head");
  const headShapes = head ? subtree(s, head.id, []).map((q) => nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape") : [], area = (n: ShapeNode) => { const b = geomBox(n.geom); return (b.x1 - b.x0) * (b.y1 - b.y0); };
  const keep = headShapes.length ? headShapes.reduce((a, q) => (area(q) > area(a) ? q : a), headShapes[0]).id : null;
  for (const q of subtree(s, id, [])) { const n = nodes[q]; if (!n || n.kind !== "shape") continue;
    if (headShapes.some((h) => h.id === q) && q !== keep) { nodes[q] = { ...n, visible: false, fill: null, stroke: null }; continue; }      // no paint (a view drawing shows a hidden shape again)
    nodes[q] = { ...n, fill: n.fill?.type === "solid" ? { type: "solid", color: grey(n.fill.color) } : n.fill ? { type: "solid", color: "#b8b8b8" } : null, stroke: n.stroke ? { ...n.stroke, color: "#5e5e66" } : null }; }
  nodes[id] = { ...nodes[id], name, extra: { ...nodes[id].extra, dummy: view } as never };
  return setRig({ ...s, nodes }, id, (r) => ({ ...r, view }));
}
export function addDummies(angles: [number, string][]): Id[] {
  const s0 = S().doc.scene, r = importCharacter({ ...s0, nodes: {}, root: [] }, BASE_CHARACTER_SVG, "biped"); if (!r.id) return [];
  const c = packCharacter(addToeBones(attachRest(autoFitPerson(r.scene, r.id), r.id).scene, r.id), r.id, "Dummy", "dummy"); if (!c) return [];
  const sel = S().selection.map((q) => s0.nodes[q]).find((n) => n && mclipsOf(s0, n.id).length), clip = sel ? mclipsOf(s0, sel.id).find((q) => (q.src.kind === "lib" || q.src.kind === "bvh") && q.o) : undefined;      // a rigged or a free-bone character's 3D clip (a free-bone one is made again on each dummy from its 3D motion)
  let s = s0; const made: Id[] = [], [x0, y] = charSpot(), w = Math.abs(c.box.x1 - c.box.x0) * 1.25 || 260;
  angles.forEach(([v, nm], i) => { const p = placeCharacter(s, c, x0 + (i - (angles.length - 1) / 2) * w * (angles.length > 1 ? 1 : 0), y); s = greyDummy(p.scene, p.id, v, "Dummy · " + nm); made.push(p.id); });
  S().setScene(applyPose(s, S().frame), angles.length > 1 ? "Add 5 dummies" : "Add dummy " + angles[0][1]); S().select(made);
  if (clip && angles.length > 1) void import("../ui/motion3dPanel").then(async ({ clipSource }) => { const src = await clipSource(clip); if (!src) return; let s2 = S().doc.scene;
    for (const [i, id] of made.entries()) { const n = bakeMClip(s2, id, src, clip.src, { ...clip.o!, proj: angles[i][0], pk: undefined }, clip.at, `${clip.name} ${angles[i][1]}`); if (n) s2 = settleClips(putMClips(s2, [...mclipsOf(s2), { ...n, loop: clip.loop, speed: clip.speed }]), id); }
    S().setScene(applyPose(s2, S().frame), `"${clip.name}" on the 5 dummies`); S().say(`🧍 5 dummies, each doing "${clip.name}" at its angle`); });
  return made;
}
// Ben, the 360 starting rig: his 360 head (the face turns with every view), his 360 angle setup (hips, feet, arms, hands) and expressions
export async function addBenRig(): Promise<Id | null> {
  const { addLayeredHead360 } = await import("./charExamples"), b = addLayeredHead360({ ...S().doc.scene, nodes: {}, root: [] }), c = packCharacter(b.scene, b.id, "Ben (360 starting rig)", "ben");
  if (!c) return null; const s0 = S().doc.scene, [x, y] = charSpot(), p = placeCharacter(s0, c, x, y), n = p.scene.nodes[p.id];
  S().setScene({ ...p.scene, nodes: { ...p.scene.nodes, [p.id]: { ...n, name: "Ben" } } }, "Add Ben (360 starting rig)"); S().select([p.id]); return p.id;
}
// Max / Mia, the base characters (modes/baseChars.ts): every view drawn from one model, exact skeleton, 360 head with expressions
export async function addBaseChar(which: import("./baseChars").BaseCharId): Promise<Id | null> {
  const B = await import("./baseChars"), D = await B.loadBaseChar(which), [x, y] = charSpot(), r = B.addBaseChar(S().doc.scene, D, x, y);
  S().setScene(applyPose(r.scene, S().frame), "Add " + D.name); S().select([r.id]); return r.id;
}
const basePics: Record<string, string> = {};
const svgUrl = (t: string) => "data:image/svg+xml;utf8," + encodeURIComponent(t);
const STICK_PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><circle cx="30" cy="12" r="8" fill="none" stroke="#222" stroke-width="3"/><path d="M30 20 V46 M30 26 L16 42 M30 26 L44 42 M30 46 L20 74 M30 46 L40 74" stroke="#222" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
const DUMMY_PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><circle cx="30" cy="11" r="8" fill="#c8c8c8" stroke="#5e5e66" stroke-width="1.5"/><path d="M21 21 H39 L41 46 H19 Z" fill="#bdbdbd" stroke="#5e5e66" stroke-width="1.5"/><path d="M21 23 L13 44 M39 23 L47 44 M24 46 L22 75 M36 46 L38 75" stroke="#a9a9a9" stroke-width="6" stroke-linecap="round"/></svg>';
function CharLibrary() {
  const [dum, setDum] = useState(false), list = useMyChars((x) => x.list), loaded = useMyChars((x) => x.loaded), [menu, setMenu] = useState<string | null>(null), [ren, setRen] = useState<{ id: string; name: string } | null>(null), [sure, setSure] = useState("");
  useEffect(() => { if (!loaded) void loadMyChars(); }, [loaded]);
  const [mpic, setMpic] = useState(basePics);
  useEffect(() => { if (!basePics.max) void import("./baseChars").then(async (B) => { for (const q of B.BASE_CHARS) { const r = B.addBaseChar({ ...S().doc.scene, nodes: {}, root: [] }, await B.loadBaseChar(q.id), 0, 0); basePics[q.id] = charThumb(r.scene, r.id); } setMpic({ ...basePics }); }); }, []);
  const err = (e: unknown) => S().say((e as Error).message || String(e));
  const use = async (id: string, edit = false) => { const c = await readMyChar(id); if (!c) { S().say("That character's file is missing - Delete it from the list"); return; } const nid = addSaved(c); setMenu(null); if (edit) openCharEditor(nid, "", "attach"); else S().say(`"${c.name}" added (rigged, every view)`); };
  return <div className="char-lib">
    <div className="char-lib-hd">Ready-made</div>
    <div className="char-lib-grid">
      {([["max", "Max", "Max: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, arms and legs that bend, 360 head with expressions and lip-sync mouths - ready for poses, 2D and 3D motion"], ["mia", "Mia", "Mia: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, arms and legs that bend, long hair, 360 head with expressions and lip-sync mouths - ready for poses, 2D and 3D motion"]] as const).map(([k, nm, tip]) =>
        <button key={k} className="char-lib-item" data-ready={k} title={tip} onClick={() => { void addBaseChar(k).then((id) => id && S().say(`${nm} added (every view drawn, rigged, face ready)`)).catch(err); }}>{mpic[k] ? <img src={svgUrl(mpic[k])} alt="" /> : <i />}<span>{nm}</span></button>)}
      <button className="char-lib-item" data-ready="stick" title="The stick person: every view drawn" onClick={() => { const [x, y] = charSpot(), r = addStickPerson(S().doc.scene, x, y); S().setScene(r.scene, "Add stick person"); S().select([r.id]); S().say("Stick person added"); }}><img src={svgUrl(STICK_PIC)} alt="" /><span>Stick person</span></button>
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
    </div>)}</div> : <p className="ced-p char-lib-empty">None yet: make one with ＋ New character… and tick "Save to My characters" on the editor's last step (Finish).</p>}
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
    {cid && r ? <Card id="parts" title="Part" note={sc.nodes[cid]?.name}>
      <div className="char-chips">{partsOf(sc, cid).map((q) => <button key={q} data-part={sc.nodes[q]?.name} className={"char-part-chip" + (part === q ? " on" : "")} onClick={() => { S().select([q]); useCharMode.setState({ char: cid, part: q }); }}>{sc.nodes[q]?.name}</button>)}</div>
      <p className="ced-p">{part ? `Drawing now goes into ${sc.nodes[part]?.name} and moves with it (in this view). The other parts are faded.` : "Click a part on the canvas or here: the others fade, and what you draw goes into it."}</p>
    </Card> : <Card id="draw" title="Draw new art"><p className="ced-p">Draw with the tools on the left (pens, brush, shapes). Then select the pieces and press ＋ New character… › Use art from the canvas.</p><div className="ced-btns"><button className="char-new2" onClick={openNewCharacter}>＋ New character…</button></div></Card>}
    <LookCard />
    {cid && r ? <Card id="inview" title={part ? sc.nodes[part]?.name ?? "Part" : "Part"} note="bone · shapes" demo={["blink", "studio"]}>
      <PartBox id={cid} rig={r} />
    </Card> : null}
  </>;
}
// 🦴 Pose: pose / key, the selected bone, turn presets, the library, the 3D stage
// 3D-1: Pose has two tabs - Animation 2D (the pose / animation library, turns...) and Animation 3D (3D motions -> Import 3D Motion)
const usePoseTab = create<{ t: "2d" | "3d" }>(() => ({ t: (() => { try { return localStorage.getItem("t2.poseTab") === "3d" ? "3d" : "2d"; } catch { return "2d"; } })() }));
if (typeof window !== "undefined") window.addEventListener("t2-posetab", () => { try { usePoseTab.setState({ t: localStorage.getItem("t2.poseTab") === "3d" ? "3d" : "2d" }); } catch { /* */ } useCharMode.setState({ mode: "pose" }); });
function PoseCards({ id, rig }: { id: Id | null; rig: Rig | undefined }) {
  const t = usePoseTab((q) => q.t), setT = (v: "2d" | "3d") => { usePoseTab.setState({ t: v }); try { localStorage.setItem("t2.poseTab", v); } catch { /* */ } };
  if (!id || !rig) return <Card id="pose" title="Pose"><p className="ced-p">Select a character to pose it (or make one: ⬚ Object › ＋ New character…).</p></Card>;
  const tabs = <div className="seg pose-tabs"><button data-ptab2="2d" className={t === "2d" ? "on" : ""} onClick={() => setT("2d")}>Animation 2D</button><button data-ptab2="3d" className={t === "3d" ? "on" : ""} onClick={() => setT("3d")}>Animation 3D</button></div>;
  if (t === "3d") return <>{tabs}<Anim3DCards id={id} /></>;
  return <>{tabs}
    <button className="pri mke-open" data-mkeopen="1" title="Open the 2D Motion Key Editor (Shift + K): bone picture, lock hands / feet (keyed), IK options, Reverse Joint, Flip Hip, Set Key / Reset" onClick={openMKE}>🤸 Motion Key Editor <span className="dim">Shift+K</span></button>
    <Card id="pose" title="Pose" demo={["pose", "keying"]}><PoseCard id={id} rig={rig} /></Card>
    <BoneCard id={id} rig={rig} />
    <HandsFeetCard id={id} rig={rig} />
    <Card id="turns" title="Turn presets" demo={["views"]}><TurnPresets id={id} /></Card>
    <Card id="lib" title="Library" note="poses · animations" demo={["library"]}><LibraryBox id={id} rig={rig} /></Card>
    <Section id="ch-stage" title="🎬 3D stage and timing"><StageBox id={id} rig={rig} /></Section>
  </>;
}
function Panel() {
  const sc = useApp((s) => s.doc.scene), sel0 = useApp((s) => s.selection), m3ids = useM3((q) => (q.open ? q.ids : null)), sel = sel0.length ? sel0 : m3ids ?? [], ch = charOf(sc, sel[0]), rig = rigOf(ch ?? undefined) ?? undefined, tool = useApp((s) => s.tool);
  const cm = useCharMode((q) => q.mode), building = useBuild((b) => b.face), id = ch && rig ? ch.id : null;
  const [all] = useState(() => { try { return localStorage.getItem("t2.charTab") === "all"; } catch { return false; } });      // tests only (t2.charTab = "all"): every mode's cards at once
  const mode: CharMode = building ? "face" : cm;
  return <div className={"char-panel cmode-" + mode}><CharacterEditor /><ComposerWindow /><DexterWindow /><BodyStudioWindow /><CharacterCreatorWindow /><FaceCreatorWindow />
    <div className="char-body">
      <ToolOptions tool={tool} />
      {mode === "object" || all ? <ObjectCards id={id} rig={rig} all={all} /> : null}
      {mode === "edit" || all ? <EditCards id={id} /> : null}
      {mode === "pose" || all ? <PoseCards id={id} rig={rig} /> : null}
      {mode === "face" || all ? <>
        {building ? <Card id="build" title="Build the face (draw your own parts)" demo={["faceany"]}><BuildBox /></Card> : null}
        <Card id="facecreator" title="🙂 Face Creator" note="sliders · FFD"><FaceCreatorCard id={id} /></Card>
        <Card id="face" title="Face rig" demo={["facev2", "faceany", "face"]}><FaceBox charId={id} /></Card>
        <Card id="headlayers" title="Head from your own layers" note="masks"><HeadLayersCard id={id} /></Card>
      </> : null}
    </div>
  </div>;
}
// 🙂 Face Creator (owner 2026-12-21): make a human (or creature) face with sliders like MetaHuman, bend any part with FFD, then put it on
// the character as named head layers that turn in 360
function FaceCreatorCard({ id }: { id: Id | null }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), pick = sel[0] ?? id, tg = targetOf(sc, pick), made = !!faceParamsFor(sc, pick);
  const ch0 = pick ? charOf(sc, pick) : null, bodyCh = ch0 && (ch0.extra as { bodyCreator?: unknown } | undefined)?.bodyCreator ? ch0 : null;      // a body from the old slider creator (removed 2026-12-24): its merged outlines switch
  const what = tg.kind === "none" ? "Nothing picked: the face becomes an object of its own (or ➕ New character in the window)." : tg.kind === "replace" ? `${tg.name}: ✔ Put on replaces its stick head with named head layers (Face, Eye L / R, Brow L / R, Nose, Mouth, Hair front / back...).` : tg.kind === "rig" ? `${tg.name}: the face goes on its head bone (Whole head hides the old head drawing; Face only puts the features on it).` : `${tg.name}: the face goes on this object and moves with it (Face only = eyes, brows, nose, mouth; Whole head = a full head).`;
  return <div className="fc-card">
    <p className="ced-hint">{made ? "This face was made in the Face Creator: open it to change any slider; ✔ Put on replaces it. " : ""}{what}</p>
    <div className="fc-card-btns">
      <button className="char-btn" data-fc-open="1" onClick={() => openFaceCreator(pick ?? null)}>{made ? "🙂 Edit face" : "🙂 Open Face Creator"}</button>
    </div>
    {bodyCh ? <label className="prop chk" data-olmerge="1" title="Body parts that meet at a joint (hips, shoulders, neck) show one outer outline there; lines away from the joints stay. Drawing only: the shapes, bones, keys and views are not changed."><input type="checkbox" checked={rigOf(bodyCh)?.olMerge !== false} onChange={(e) => S().setScene(setOutlineMerge(S().doc.scene, bodyCh.id, e.target.checked), e.target.checked ? "Merged outlines on" : "Merged outlines off")} /><span>Merged outlines at joints</span></label> : null}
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
    { id: "select", label: "Select", key: "V", group: "Select", sub: ["object", "face"], hint: "Click = a part (hand, head...), Alt+click = the whole character, Ctrl+click = one shape, Tab / Shift+Tab = level up / down; double-click = the Character Editor" },
    { id: "bones", label: "Pose", key: "B", group: "Pose", sub: ["pose"], hint: "Drag a bone's end to turn it, a hand / foot handle to reach (IK; Alt = only that bone), the square hips handle to move the body; double-click a hand / foot = pin it", handler: boneTool("pose") },
    { id: "fas", label: "Face Setup", group: "Pose", sub: ["face"], hint: "Facial Animation Setup: pick an expression, then drag its 12-point box handles (Deform) or the layer (Transform)", handler: faceSetupTool },
    { id: "h360", label: "360 Head", group: "Pose", sub: ["face"], hint: "360 Head Creator: pick a point on its pad, then drag a head layer = move it there (Shift = turn, Alt = size)", handler: head360Tool },
    { id: "a360", icon: "🔄", label: "360 Angle", group: "Pose", sub: ["pose"], hint: "360 Angle Creator: click a part, pick a point on its pad, then drag the part (Shift = turn, Alt = size) or its lattice handles", handler: angle360Tool },
    { id: "stage", label: "Stage", key: "Alt+G", group: "World", sub: ["object", "pose"], hint: "Characters in the 3D world: drag on the ground, Shift + drag to turn", handler: stageTool },
    ...drawTools(["edit", "face"], { direct: "Edit a part's drawing for the current view (its points)", pen: "Draw / add points (in Character views: the shapes go into the chosen part, only in that view)" }, { gradient: "Shift+G" }),      // K4: the same Draw · Paint · Deform as every mode
    ...deformTools({ xform: ["object", "edit", "face"], liquify: ["edit", "face"] }),
    { id: "viewffd", icon: "▦", label: "Reshape (FFD)", group: "Deform", sub: ["edit"], studio: true, hint: "Character views: a lattice over the chosen part in this view - drag points (soft falloff), inside = move it, Alt turn, Ctrl scale, FFD shape presets", handler: viewFfdTool },
  ],
  Panel,
};
export default mode;
export type { SceneNode };
