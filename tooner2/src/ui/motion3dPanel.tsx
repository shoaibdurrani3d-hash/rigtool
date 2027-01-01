// 3D-1 (ANIMATION_2D_3D_PLAN.md "3D-1", mockup a3d sheet 1; Cartoon Animator's Import 3D Motion): Pose › Animation 3D (the motion grid:
// click / drag onto the character = the 🎥 Import 3D Motion window opens LINKED) and that window (3D view seen from the projection camera +
// its tools, Link, playback, mark in / out, Projection | Body | Hand tabs, fix chips, Camera Tracking, Apply to Timeline). The engine below
// (sessions, bands, the keyable 3D camera, Motion record) is V5.1's; its canvas widget and sidebar are retired.
// V5 / V5.1 3D Motion -> 2D (plan section 9 "V5.1 plan", mockup m13; owner 2026-12-06: "keep it on the canvas ... show the widget and the
// settings in the right hand sidebar ... we have our timeline and poses ... it doesn't have to play on 2 canvases"). No window: the
// settings are the right sidebar (Motion3DSide, mounted by Character mode in place of its cards), the 3D widget floats on the MAIN canvas
// (Motion3DWidget, a Viewport slot), everything plays on the main timeline. A motion put on the timeline is a BAND (rig.m3.bands: its
// source + settings + range): click it on the timeline to change it live, or remove it. The 3D camera (projection) is keyable (track
// rig.m3cam on the character). Pose tab: pose with the widget (FK / IK) + the Pose mode cards + Copy / Paste; Motion record keys bone
// drags while the timeline plays.
import { sideHeadsToo } from "../core/composer";
import { HandTab } from "./handTab";
import { GuideButton } from "./guideView";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { applyPose, removeKeys, setKey, valueAt, type Key } from "../core/anim";
import { capturePose, libPoseRig, myPoseRig, type LibAnim, type MotionLib } from "../core/motionLib";
import { autoMap, between, boneMap, drivenBones, STD, STD_NAME } from "../core/boneMap";
import { addToeBones, missingToes } from "../core/toes";
import { bipedBones, boneTip, ikChain, poseBones, restAt, rigOf, setRig, withPins, type Rig } from "../core/rig";
import { parseFbx, fbxToParsed } from "../core/fbx";
import { applyMotion3D, bvhToClip, parsedToClip, CAM3, clearMotion3D, dummy3D, M3_DEFAULT, reduceKeys, sourceName, type BvhClip, type M3Band, type M3Opts, type M3Source } from "../core/motion3d";
import type { Id, Scene } from "../core/types";
import { keyRigChanges, useBones } from "./boneTool";
import { recState } from "./motionRec";
import { toLib3D } from "../core/lib3d";
import { wm } from "./editorWindows";
import { dragStart, onDragDrop, type DropAt } from "./dragDrop";
import { hitTest, worldBox } from "./hit";
import { drawOrder } from "../core/doc";
import { charOf } from "../core/rig";
import { sourceLen } from "../core/motion3d";
import { FIX, mclipsOf, mend, putMClips, type MClip, type MSrc } from "../core/motionClips";
import { bakeMClip, dropMClip, replaceMClip, settleClips } from "../core/motionClipOps";
import { deletePreset, exportPreset, importPresets, presetsOf, usePresetList } from "./presetStore";
import { applyMyMotion, useMC } from "./motionClipUI";
import { openFb3d } from "./fbHumanUI";
import { clipFromMotion, motionInfo, type MyMotion } from "../core/myMotions";
import { USER_CAT, type Preset } from "../core/presets";
import { bigClip, bigNow, bigThumb, loadBig, type BigItem } from "../core/bigLib";
import { isToon, loadRecorded, recordedNow, recordedOf, recordedThumb } from "../core/recorded";

const S = () => useApp.getState();
/** the recordings whose body turns all the way round */
const AROUND = "Turn & Walk around";
type Tab = "proj" | "body" | "hand" | "bones";
type Src = "rec" | "big" | "lib" | "mine" | "file" | "my";
type Sess = { band: string; isNew: boolean; before: Scene; prev: Scene; fresh?: boolean };      // before = the scene without this clip, prev = the scene before the change being made (one undo step each), fresh = added in this window: another motion takes its place
export const useM3 = create<{ open: boolean; ids: Id[]; src: M3Source | null; o: M3Opts; tab: Tab; srcTab: Src; sess: Sess | null; range: [number, number]; turns: boolean; note: string;
  wid: { x: number; y: number; fold: boolean; psi: number; ik: boolean }; rec: { rate: number; countIn: boolean; loop: boolean; reduce: number; state: "" | "count" | "run" };
  v3: { zoom: number; px: number; py: number; tool: "rotate" | "pan" | "zoom" | "pose" }; play: { on: boolean; rate: number; loop: boolean }; auto: boolean; info: boolean; cur: string | null; fresh: { before: Scene; start: number } | null; ap: number | null }>(() => ({
  open: false, ids: [], src: null, o: { ...M3_DEFAULT }, tab: "proj", srcTab: "rec", sess: null, range: [0, 0], turns: false, note: "",
  wid: { x: 14, y: -14, fold: false, psi: -35, ik: true }, rec: { rate: 0.5, countIn: true, loop: true, reduce: 60, state: "" },
  v3: { zoom: 1, px: 0, py: 0, tool: "rotate" }, play: { on: false, rate: 1, loop: true }, auto: false, info: false, cur: null, fresh: null, ap: null }));
let libCache: { lib: MotionLib; thumbs: Record<string, string> } | null = null;
// 📚 the motions of the big library that the scene uses are read in, so their clips can be changed (a saved file only knows their names)
const needBig = async () => { const s = S().doc.scene, ids = new Set<string>(); for (const c of mclipsOf(s)) if (c.src.kind === "bvh" && c.src.id.startsWith("rec_")) ids.add(c.src.id); for (const n of Object.values(s.nodes)) for (const b of rigOf(n)?.m3?.bands ?? []) if (b.src.kind === "bvh" && b.src.id.startsWith("rec_")) ids.add(b.src.id); if (!ids.size) return; await loadRecorded(); for (const id of ids) if (!recordedOf(id)) await bigClip(id).catch(() => null); };
export const loadLib = async () => { await needBig(); if (!libCache) { const [l, t] = await Promise.all([import("../data/stickrigLib.json"), import("../data/stickrigThumbs.json"), loadRecorded()]); libCache = { lib: (l.default ?? l) as unknown as MotionLib, thumbs: (t.default ?? t) as unknown as Record<string, string> }; } return libCache; };
const MINE = "t2.m3mine";
export const loadMine = (): BvhClip[] => { try { return JSON.parse(localStorage.getItem(MINE) || "[]") as BvhClip[]; } catch { return []; } };
const saveMine = (l: BvhClip[]) => { try { localStorage.setItem(MINE, JSON.stringify(l)); } catch { S().say("Your motions are too big to keep on this computer (the newest one stays until you close)"); } };
// 3D-9 a motion file: BVH (text) or FBX (binary / text: Mixamo, ActorCore, Unreal, Blender) -> a clip + what was found
async function readMotionFile(f: File): Promise<{ clip: BvhClip; missing: string[]; note: string }> {
  const name = f.name.replace(/\.[^.]+$/, "");
  if (/\.fbx$/i.test(f.name)) { const P = fbxToParsed(await parseFbx(await f.arrayBuffer())); const r = parsedToClip(P, name); r.clip.from = "fbx";
    const fg = Object.keys(r.clip.fc ?? {}), nL = fg.filter((k) => k.startsWith("L.")).length, nR = fg.filter((k) => k.startsWith("R.")).length;
    return { ...r, note: `Imported ${f.name}: ${r.clip.n} frames (24 fps), ${P.nJoints} joints. ${r.missing.length ? "Not found: " + r.missing.join(", ") + " (those bones keep their pose)." : "Every body joint found."} ${fg.length ? `Fingers: left ${nL}, right ${nR} → bone hand curls (sprite hands: the nearest gesture).` : "No finger joints."}` }; }
  const r = bvhToClip(await f.text(), name), fg = Object.keys(r.clip.fc ?? {}).length;
  return { ...r, note: (r.missing.length ? `Imported ${r.clip.n} frames - not found: ${r.missing.join(", ")} (those bones keep their pose)` : `Imported ${r.clip.n} frames, every joint found`) + (fg ? ` · ${fg} fingers → hands` : "") };
}
const bandsOf = (s: Scene, id: Id): M3Band[] => rigOf(s.nodes[id])?.m3?.bands ?? [];
const camKeys = (s: Scene, id: Id) => (s.anim?.tracks[id]?.[CAM3] ?? []) as Key[];
const resolve = (b: { src: M3Band["src"] }): M3Source | null => b.src.kind === "lib" ? (() => { const a = (libCache ? (b.src.d3 ? toLib3D(libCache.lib) : libCache.lib).anims.find((q) => q.id === b.src.id) : undefined) ?? myAnimsNow().find((q) => q.id === b.src.id); return a ? { kind: "lib", anim: a } : null; })() : (() => { const c = recordedOf(b.src.id) ?? loadMine().find((q) => q.id === b.src.id); return c ? { kind: "bvh", clip: c } : null; })();
// K5: your own animations (presets "anim": saved from a character's keys) - in the Library under "User Created"
const myAnim = (p: Preset<LibAnim>): LibAnim => ({ ...p.data, id: p.id, n: p.name, cat: USER_CAT });
const myAnimsNow = (): LibAnim[] => presetsOf<LibAnim>("anim").map(myAnim);
const is3D = (a: LibAnim) => a.keys.some(([, k]) => !!k.d3);      // G3a: a motion of the 3D library
const newBandId = () => "mc" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
// 3D-4: what a clip was made from, and that source again (null = gone, or a collected clip)
const refOf = (src: M3Source): MSrc => (src.kind === "lib" ? { kind: "lib", id: src.anim.id, ...(is3D(src.anim) ? { d3: true } : {}) } : { kind: "bvh", id: src.clip.id, name: src.clip.name });
const resolveClip = (c: MClip): M3Source | null => (c.src.kind === "collect" || c.src.kind === "my" || c.src.kind === "pilot" || c.src.kind === "lib2d" || c.src.kind === "animal" ? null : resolve({ src: c.src }));
const clipOf = (s: Scene, id: string) => mclipsOf(s).find((c) => c.id === id);
export const clipSource = async (c: MClip): Promise<M3Source | null> => { await loadLib(); return resolveClip(c); };
// a motion clip made again from its 3D motion (after toe bones / bone mapping changed): its place, trims, speed, loops, joins kept
export function rebakeClip(s: Scene, c: MClip, o: M3Opts = c.o!, src = resolveClip(c)): Scene {
  if (!src || !o) return s; const without = putMClips(s, mclipsOf(s).filter((q) => q.id !== c.id)), n = bakeMClip(without, c.char, src, c.src, o, c.at, c.name); if (!n) return s;
  const keep = n.full === c.full ? { off: c.off, len: c.len, u0: c.u0, loop: c.loop, speed: c.speed } : { speed: c.speed, loop: Math.max(1 / Math.max(1, n.full), (c.len * (c.loop ?? 1)) / Math.max(1, n.full)) };      // 3D-9: projection keys bake the loops in (or out): the same length on the timeline
  return putMClips(without, [...mclipsOf(without), { ...n, ...keep, id: c.id, name: c.name, align: c.align, foot: c.foot, curve: c.curve, strength: c.strength, blendIn: c.blendIn, cam: c.cam, t0: c.t0, pre: c.pre }]);
}
const rebakeAll = (s: Scene, id: Id): Scene => { let out = s; for (const c of mclipsOf(s, id)) out = rebakeClip(out, c); return settleClips(out, id); };

// ---- open / close, sessions (a band being made or changed: live on the canvas, no history until Add / Apply) ----
export function open3DMotion(ids: Id[], src?: LibAnim | M3Source) {
  const st0 = useM3.getState(); if (st0.sess && st0.ids.join() !== ids.join()) endSession();
  useM3.setState({ open: true, ids, note: "" }); if (S().tool !== "bones") S().setTool("bones");
  if (S().mode === "character") wm.open("m3d");
  void loadLib().then(() => { if (src) pickSource("kind" in src ? src : { kind: "lib", anim: src }); });
}
function startSession(band: string | null) {
  const st = useM3.getState(); if (st.sess) return;
  // 3D-1 click-saver: a new motion is seen from the angle the character is drawn at now (CTA makes you pick it every time)
  const id = st.ids[0]; if (id) { const s0 = S().doc.scene, up = sideHeadsToo(s0, id); if (up !== s0) S().setScene(up, "Side views of the head"); }
  const sc = S().doc.scene, was = st.fresh, own = !!was && st.ap !== null && Math.abs(st.o.proj - st.ap) > 0.5, r = id ? rigOf(applyPose(was ? was.before : sc, was ? was.start : S().frame).nodes[id]) : null, auto = !band && !own && !!r && !camKeys(sc, id).length;      // another motion in the same place: the angle from before the first one (not the one the last motion turned to), or the one set by hand
  const made = !band && st.src?.kind === "lib" ? st.src.anim : null;      // 3D-L: a motion made for one camera (walk toward the camera) brings it; one that does not loop plays once
  const rec = !band && st.src?.kind === "bvh" ? recordedOf(st.src.clip.id) : null, round = rec?.cat === AROUND || !!rec?.around;      // a recording that turns and walks around starts facing you, and comes nearer (bigger) and goes away (smaller)
  const proj = made?.cam !== undefined ? made.cam : auto ? ((v) => (Math.abs(v) < 30 && !round ? 45 : v))(Math.round(((((r!.view % 360) + 540) % 360) - 180))) : st.o.proj;      // (a character that faces you turns to 3/4: a step or a punch seen from the front does not read)
  const old = st.fresh, start = old ? old.start : S().frame;      // another motion clicked: it takes the place of the one just added
  useM3.setState({ ap: band ? null : proj, fresh: null, sess: { band: band ?? newBandId(), isNew: !band, before: !band && old ? old.before : sc, prev: sc, fresh: !band }, o: band ? st.o : { ...st.o, start, proj, ...(made?.z || rec ? { zOn: true, ...(rec ? { zAmount: 500 } : {}) } : {}), ...(made && !made.loop ? { loops: 1 } : {}), ...(!band && st.src?.kind === "bvh" ? { loops: st.src.clip.loop ? 3 : 1 } : {}) }, auto: auto && made?.cam === undefined });
}
/** the window lets go of the clip: it stays on the timeline as it is */
export function endSession() { if (raf) { cancelAnimationFrame(raf); recompute(); } stopPlay(); useM3.setState({ sess: null, fresh: null, cur: null }); }
export function pickSource(src: M3Source) {
  const q = useM3.getState().sess; if (q) { if (raf) { cancelAnimationFrame(raf); recompute(); } useM3.setState({ sess: null, fresh: q.fresh ? { before: q.before, start: useM3.getState().o.start } : null }); }
  stopPlay(); useM3.setState({ src }); startSession(null); schedule(); }
// open a band of the timeline: its settings back in the panel, changes re-make it live
export async function editBand(charId: Id, bandId: string) {
  await loadLib(); if (useM3.getState().sess) endSession();
  const c = clipOf(S().doc.scene, bandId);
  if (c?.fb) { openFb3d(charId, c.id); return; }      // 3D-B: a free-bone character's clip: its own 🎥 3D Motion window, linked
  if (c) { const src = resolveClip(c); if (!src || !c.o) { S().say(c.src.kind === "my" ? `"${c.name}" is a ★ My 3D motion (saved, retargeted): change it on the timeline (speed, loops, blend, align, Break, Flatten) or in the 🎞 Motion clip window` : c.src.kind === "pilot" ? `"${c.name}" is a 🕹 Motion Pilot take: move / trim / loop / speed it on the timeline, Flatten = ordinary keys; a new take = 🕹 Motion Pilot › ● Record` : c.src.kind === "collect" ? `"${c.name}" is a collected clip: change it on the timeline (speed, loops, blend, align, Break, Flatten) - it has no one 3D motion to open` : `The 3D motion of this clip (${c.name}) is not here any more - import the BVH again, or keep the clip as it is`); return; }
    useM3.setState({ open: true, ids: [charId], src, o: { ...c.o, start: c.at, loops: Math.max(1, Math.round(c.loop ?? 1)), speed: c.speed ?? 1, blend: c.blendIn ?? 0 }, tab: "proj" }); if (S().mode === "character") wm.open("m3d"); if (S().tool !== "bones") S().setTool("bones");
    startSession(bandId); schedule(); return; }
  const b = bandsOf(S().doc.scene, charId).find((q) => q.id === bandId); if (!b) return;
  const src = resolve(b); if (!src) { S().say(`The motion of this band (${b.name}) is not here any more - remove the band, or import the BVH again`); }
  useM3.setState({ open: true, ids: [charId], src, o: { ...b.o, start: b.start }, tab: "proj" }); if (S().mode === "character") wm.open("m3d"); if (S().tool !== "bones") S().setTool("bones");
  startSession(bandId); if (src) schedule();
}
// the scene without a band (its keys and its record), on each chosen character
function withoutBand(s: Scene, ids: Id[], bandId: string): Scene {
  for (const c of mclipsOf(s)) if (c.id === bandId || c.id.startsWith(bandId + "_")) s = dropMClip(s, c.id);
  for (const id of ids) { const b = bandsOf(s, id).find((q) => q.id === bandId); if (!b) continue; s = clearMotion3D(s, id, b.start, b.end, b.o.track); s = setRig(s, id, (r) => ({ ...r, m3: { bands: (r.m3?.bands ?? []).filter((q) => q.id !== bandId) } })); }
  return s;
}
// every band of a character made again (after a 3D camera key changed), except one
function remakeBands(s: Scene, id: Id, except?: string): Scene {
  s = rebakeAll(s, id);
  for (const b of [...bandsOf(s, id)].sort((x, y) => x.start - y.start)) {
    if (b.id === except) continue; const src = resolve(b); if (!src) continue;
    s = clearMotion3D(s, id, b.start, b.end, b.o.track); const r = applyMotion3D(s, id, src, { ...b.o, start: b.start });
    s = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: (q.m3?.bands ?? []).map((x) => (x.id === b.id ? { ...x, end: r.end } : x)) } }));
  }
  return s;
}
// the session's motion with the panel's settings -> the canvas (no history). While a control is dragged: a DRAFT without the foot /
// hand contact IK (2/3 of the cost); letting go runs the full pass once
let raf = 0, drafting = false, drafted = false;
function recompute() {
  raf = 0; const st = useM3.getState(); if (!st.open || !st.src || !st.sess) return;
  let sc = withoutBand(st.sess.before, st.ids, st.sess.band), a = st.o.start, b = st.o.start, turns = false; const o = drafting ? { ...st.o, footContact: false, handContact: false } : st.o; drafted ||= drafting;
  const src = st.src, sid = st.sess.band;
  // 3D-4: the motion is ONE clip on the character's 🎥 Motion row (changing a clip keeps its id, fixes, joins and trims)
  for (const id of st.ids) { const old = st.sess.isNew ? undefined : clipOf(st.sess.before, sid);
    const sc1 = old ? rebakeClip(sc, { ...old, at: st.o.start }, o, src) : (() => { const c = bakeMClip(sc, id, src, refOf(src), o, st.o.start, sourceName(src)); return c ? putMClips(sc, [...mclipsOf(sc), { ...c, id: st.ids.length > 1 ? sid + "_" + id : sid }]) : sc; })();
    const c = mclipsOf(sc1, id).find((q) => q.id === sid || q.id === sid + "_" + id); if (old && c) { sc = putMClips(sc1, mclipsOf(sc1).map((q) => (q === c ? { ...q, loop: o.loops, speed: o.speed, blendIn: o.blend || undefined, o: { ...st.o } } : q))); } else sc = sc1;
    sc = settleClips(sc, id); const cc = mclipsOf(sc, id).find((q) => q.id === sid || q.id === sid + "_" + id); if (cc) { a = cc.at; b = Math.max(b, mend(cc)); }
    turns ||= src.kind === "bvh" && !!cc && Math.abs(Number(cc.keys["rig.view"]?.at(-1)?.v ?? 0) - Number(cc.keys["rig.view"]?.[0]?.v ?? 0)) > 20; }
  useM3.setState({ range: [a, b], turns }); useApp.setState((s) => ({ doc: { ...s.doc, scene: applyPose(sc, s.frame) } })); if (drafting) return;
  // kept at once, one undo step per change (Cartoon Animator): nothing to apply, nothing lost when the window closes
  own = true; S().commitFrom(st.sess.prev, (st.sess.isNew ? "3D motion: " : "Change 3D motion: ") + sourceName(src)); own = false;
  const first = st.sess.isNew; useM3.setState({ sess: { ...st.sess, isNew: false, prev: S().doc.scene }, cur: sid }); if (!S().timeline) useApp.setState({ timeline: true });
  if (first) { S().setFrame(a); startPlay(); S().say(`🎥 ${sourceName(src)}: frames ${a} - ${b}. It is on the timeline; another motion you click takes its place`); }
}
// anything else changed the scene (undo, a pose, another window): the clip is let go; the next change here takes it up again as it is now
let own = false; const scenePlain = (st: { history: unknown }, b: { history: unknown }) => st.history === b.history;
useApp.subscribe((a, b) => { if (own || scenePlain(a, b)) return; const q = useM3.getState(); if (q.sess) useM3.setState({ sess: null, fresh: null }); if (q.play.on) stopPlay(); });
const retake = () => { const st = useM3.getState(); if (st.sess || !st.cur || !st.src || !clipOf(S().doc.scene, st.cur)) return; startSession(st.cur); };
export const schedule = () => { if (!raf) raf = requestAnimationFrame(recompute); };
export const startDraft = () => { drafting = true; const up = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); drafting = false; if (drafted) { drafted = false; schedule(); } }; window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true); };
export const setO = (p: Partial<M3Opts>) => { retake(); useM3.setState((s) => ({ o: { ...s.o, ...p } })); schedule(); };
export function removeSessionBand() {
  const st = useM3.getState(), id = st.sess?.band ?? st.cur; if (!id) return; const s0 = S().doc.scene, s1 = withoutBand(s0, st.ids, id); stopPlay(); useM3.setState({ sess: null, src: null, cur: null, fresh: null });
  S().setScene(applyPose(s1, S().frame), "Remove 3D motion", null, true); S().say("The motion is gone (Ctrl+Z brings it back)");
}
// ---- the keyable 3D camera ----
export const camAt = (s: Scene, id: Id, f: number, fallback: number) => { const k = camKeys(s, id); return k.length ? Number(valueAt(k, f)) : fallback; };
// owner 2026-12-07 ("some time camera works sometime it doesn't"): the camera turned the character only inside a 3D motion band. Now a
// 3D camera key outside the bands also keys the character's view there (a plain pose turns with the camera, the same way as in a band)
const inBand = (s: Scene, id: Id, f: number) => bandsOf(s, id).some((b) => f >= b.start && f <= b.end) || mclipsOf(s, id).some((c) => f >= c.at && f < mend(c));
function plainViews(s: Scene, id: Id): Scene {
  for (const k of camKeys(s, id)) { if (inBand(s, id, k.f)) continue; const cur = Number(rigOf(applyPose(s, k.f).nodes[id])?.view ?? 0), v = Number(k.v), turn = 360 * Math.round((cur - v) / 360); s = setKey(s, id, "rig.view", k.f, v + turn); }
  return s;
}
function camChange(f: (s: Scene) => Scene, label: string) {
  const st = useM3.getState();
  if (st.sess) { let b = f(st.sess.before); for (const id of st.ids) b = plainViews(remakeBands(b, id, st.sess.band), id); useM3.setState({ sess: { ...st.sess, before: b } }); schedule(); return; }
  let s = f(S().doc.scene); for (const id of st.ids) s = plainViews(remakeBands(s, id), id); S().setScene(applyPose(s, S().frame), label);
}
// set the projection: with 3D camera keys = a key at the playhead (every band follows); else the band's own angle
export function setProj(v: number) {
  const st = useM3.getState(), id = st.ids[0], fr = S().frame; if (!id) return;
  if (camKeys(st.sess?.before ?? S().doc.scene, id).length) { camChange((s) => st.ids.reduce((q, i) => setKey(q, i, CAM3, fr, v), s), "3D camera"); return; }
  if (!st.sess) { const b = mclipsOf(S().doc.scene, id).find((q) => fr >= q.at && fr < mend(q) && q.src.kind !== "collect") ?? bandsOf(S().doc.scene, id).find((q) => fr >= q.start && fr <= q.end); if (b) { void editBand(id, b.id).then(() => setO({ proj: v })); return; }
    const s0 = S().doc.scene; let s1 = s0; for (const i of st.ids) { const r = rigOf(s0.nodes[i]); if (!r) continue; const turn = 360 * Math.round((r.view - v) / 360); s1 = setRig(s1, i, (q) => ({ ...q, view: v + turn })); if (useBones.getState().autoKey || s0.anim?.tracks[i]?.["rig.view"]?.length) s1 = setKey(s1, i, "rig.view", fr, v + turn); }
    if (s1 !== s0) S().setScene(s1, "3D camera: view " + Math.round(v) + "°", "m3view", true); }
  setO({ proj: v });
}
export function toggleCamKey() {
  const st = useM3.getState(), id = st.ids[0], fr = S().frame; if (!id) return; const base = st.sess?.before ?? S().doc.scene, has = camKeys(base, id).some((k) => k.f === fr);
  const v = camAt(base, id, fr, st.o.proj);
  camChange((s) => st.ids.reduce((q, i) => (has ? removeKeys(q, [{ id: i, p: CAM3, f: fr }, ...(inBand(q, i, fr) ? [] : [{ id: i, p: "rig.view", f: fr }])]) : setKey(q, i, CAM3, fr, v)), s), has ? "Remove 3D camera key" : "3D camera key");
  S().say(has ? `3D camera key at frame ${fr} removed` : `◆ 3D camera ${Math.round(v)}° keyed at frame ${fr}: key another angle at another frame and the camera turns between them`);
}

// ---- Motion record: the timeline plays, held bones are keyed every frame; one undo per pass, keys thinned (Reduce) ----
let recRaf = 0, recT: ReturnType<typeof setTimeout> | null = null;
export function startRecord() {
  const st = useM3.getState(), id = st.ids[0]; if (!id || st.rec.state) return; if (st.sess) endSession();
  const fps = S().doc.scene.anim?.fps ?? 24, f0 = S().frame, f1 = Math.max(f0 + 1, S().doc.scene.anim?.frames ?? f0 + 48);
  recState.on = true; recState.held = null; recState.apply = null;
  let cur = f0, passStart = f0, passBefore = S().doc.scene, last = 0, acc = 0; const touched = new Map<Id, Set<string>>();
  const endPass = () => {
    if (!touched.size) { passBefore = S().doc.scene; return; }
    let s = S().doc.scene; const tol = (useM3.getState().rec.reduce / 100) * 2;      // Reduce 60 % = keys kept within 1.2 deg
    for (const [cid, bs] of touched) { const r = rigOf(s.nodes[cid]); const hip = r?.bones.find((b) => !b.parent)?.id; const props = [...bs].flatMap((b) => ["rig.r." + b, "rig.f." + b, ...(b === hip ? ["rig.root.x", "rig.root.y"] : [])]); s = reduceKeys(s, cid, props, passStart, cur, tol); }
    S().preview(s); S().commitFrom(passBefore, `Record: ${[...touched.values()].reduce((n, q) => n + q.size, 0)} bone(s), frames ${passStart} - ${cur}`); touched.clear(); passBefore = S().doc.scene;
  };
  let applied = false;      // the hold is already on this frame's scene (put there right after the frame step)
  const hold = () => { if (!recState.held || !recState.apply) return; const s0 = S().doc.scene, s1 = applied ? s0 : recState.apply(s0), h = recState.held; S().preview(keyRigChanges(s0, s1, h.char, cur, true, h.bones)); let t = touched.get(h.char); if (!t) touched.set(h.char, (t = new Set())); h.bones.forEach((b) => t!.add(b)); };
  const step = () => {
    hold(); cur++; applied = false;
    if (cur > f1) { endPass(); if (!useM3.getState().rec.loop) { stopRecord(); return false; } cur = f0; passStart = f0; }
    S().setFrame(cur); if (recState.held && recState.apply) { S().preview(recState.apply(S().doc.scene)); applied = true; } return true;
  };
  // at most 2 frames per screen refresh: a slow machine records slower instead of falling behind (and spiralling)
  const tick = (now: number) => { if (!last) last = now; acc = Math.min(2, acc + ((now - last) / 1000) * fps * useM3.getState().rec.rate); last = now; while (acc >= 1) { acc -= 1; if (!step()) return; } recRaf = requestAnimationFrame(tick); };
  const run = () => { recT = null; useM3.setState((q) => ({ rec: { ...q.rec, state: "run" } })); recRaf = requestAnimationFrame(tick); };
  recEnd = () => { if (recRaf) cancelAnimationFrame(recRaf); recRaf = 0; endPass(); };
  if (st.rec.countIn) { useM3.setState((q) => ({ rec: { ...q.rec, state: "count" } })); recT = setTimeout(run, 1000); } else run();
  S().say(`● Recording from frame ${f0} at ${st.rec.rate}×: drag a bone, a hand or a foot (canvas or 3D widget) - it is keyed every frame while you hold it`);
}
let recEnd: (() => void) | null = null;
export function stopRecord() {
  if (recT) { clearTimeout(recT); recT = null; } const e = recEnd; recEnd = null; if (e) e();
  recState.on = false; recState.held = null; recState.apply = null; if (useM3.getState().rec.state) useM3.setState((q) => ({ rec: { ...q.rec, state: "" } }));
}

// ---- 3D-1: preview playback (the window's own: a speed, a loop over the motion's frames; the main timeline stays as it is) ----
let playRaf = 0;
export function stopPlay() { if (playRaf) cancelAnimationFrame(playRaf); playRaf = 0; if (useM3.getState().play.on) useM3.setState((q) => ({ play: { ...q.play, on: false } })); }
const playRange = (): [number, number] => { const st = useM3.getState(); return st.sess ? [st.range[0], Math.max(st.range[0] + 1, st.range[1])] : [0, S().doc.scene.anim?.frames ?? 120]; };
export function startPlay() {
  stopPlay(); const fps = S().doc.scene.anim?.fps ?? 24; let last = 0, acc = S().frame; useM3.setState((q) => ({ play: { ...q.play, on: true } }));
  const tick = (now: number) => { const st = useM3.getState(); if (!st.play.on) return; if (!last) last = now; acc += ((now - last) / 1000) * fps * st.play.rate; last = now; const [a, b] = playRange();
    if (acc > b) { if (!st.play.loop) { S().setFrame(b); stopPlay(); return; } acc = a + ((acc - a) % Math.max(1, b - a)); } if (acc < a) acc = a;
    if (Math.floor(acc) !== S().frame) S().setFrame(Math.floor(acc)); playRaf = requestAnimationFrame(tick); };
  playRaf = requestAnimationFrame(tick);
}
// the motion's own frame at the playhead (mark in / out are in these)
function motionFrameNow(): number | null {
  const st = useM3.getState(); if (!st.src) return null; const fps = S().doc.scene.anim?.fps ?? 24, a = st.o.mIn ?? 0, b = st.o.mOut ?? sourceLen(st.src), L = Math.max(1, b - a);
  const u = ((S().frame - (st.o.start + st.o.blend)) * (24 / fps)) * st.o.speed; if (u < 0) return a; return Math.round(a + (u % L));
}
export function markIn() { const u = motionFrameNow(); if (u === null) return; const st = useM3.getState(), out = st.o.mOut ?? sourceLen(st.src!); setO({ mIn: Math.min(u, out - 1) }); S().say(`⇤ Mark in: the motion now starts at its frame ${Math.min(u, out - 1)}`); }
export function markOut() { const u = motionFrameNow(); if (u === null) return; const st = useM3.getState(), a = st.o.mIn ?? 0; setO({ mOut: Math.max(u, a + 1) }); S().say(`⇥ Mark out: the motion now ends at its frame ${Math.max(u, a + 1)}`); }
// drag a motion of the grid onto a character on the canvas = it moves with it
const bigSad = (e: unknown) => { S().say("This motion could not be read: " + (e instanceof Error ? e.message : e)); return null; };
// the clip a dropped motion would take the place of: the bar under the pointer (timeline), or with Alt the character's clip at the playhead
const barAt = (a: DropAt) => { const id = (a.el?.closest("[data-mcbar]") as HTMLElement | null)?.dataset.mcbar; return id ? clipOf(S().doc.scene, id) ?? null : null; };
export const clipAtPlayhead = (s: Scene, char: Id, f: number): MClip | null => { const L = mclipsOf(s, char).filter((c) => f >= c.at && f < mend(c)), sel = useMC.getState().sel; return L.find((c) => c.id === sel) ?? L.filter((c) => !c.mask && c.mode !== "add").at(-1) ?? L.at(-1) ?? null; };
/** Cartoon Animator: Alt + drag a motion onto the character (here also: drop it on a clip of the timeline) = it takes the place of that clip */
export async function replaceClipWith(clipId: string, ref: string): Promise<boolean> {
  const c0 = clipOf(S().doc.scene, clipId); if (!c0) return false; endSession(); let name = "", out: Scene;
  if (ref.startsWith("my:")) { const p = presetsOf<MyMotion>("m3").find((q) => q.id === ref.slice(3)); if (!p) return false; name = p.name; out = replaceMClip(S().doc.scene, clipId, (w, c) => clipFromMotion(w, c.char, p.data, { id: p.id, name: p.name }, c.at).clip); }
  else {
    await loadLib(); if (ref.startsWith("bvh:rec_") && !recordedOf(ref.slice(4))) await bigClip(ref.slice(4)).catch(bigSad); const src = srcById(ref); if (!src) return false; name = sourceName(src);
    const base = c0.o ?? { ...M3_DEFAULT, ...useM3.getState().o }, loops = (src.kind === "bvh" ? src.clip.loop : src.anim.loop) ? Math.max(1, Math.round(base.loops ?? 1)) : 1, { mIn: _a, mOut: _b, pk: _c, ...rest } = base; void _a; void _b; void _c;      // marks and projection keys belong to the old motion
    const o: M3Opts = { ...rest, start: c0.at, loops, speed: 1 }; out = replaceMClip(S().doc.scene, clipId, (w, c) => { const n = bakeMClip(w, c.char, src, refOf(src), o, c.at, name); return n ? { ...n, o } : null; });
  }
  const s0 = S().doc.scene; if (out === s0) { S().say("This motion does not fit this character"); return false; }
  own = true; S().setScene(out, "Replace motion: " + name); own = false; useMC.setState({ sel: clipId }); if (!S().timeline) useApp.setState({ timeline: true });
  const n = clipOf(out, clipId)!, fixes = Object.entries(out.anim?.tracks[n.char] ?? {}).some(([p, ks]) => p.startsWith(FIX) && ks.some((k) => k.f >= n.at && k.f < mend(n) && Math.abs(Number(k.v)) > 1e-6));
  S().say(`🎥 "${name}" took the place of "${c0.name}" (frames ${n.at} - ${mend(n)})${fixes ? " · your keys on top of the old motion (row ✎ Motion layer keys) are still there: delete them if they do not fit" : ""}`); return true;
}
onDragDrop({
  hover(d, a) { if (d.kind !== "m3") return null; const bar = barAt(a); if (bar) return `takes the place of "${bar.name}"`; if (!a.canvas) return null; const c = m3CharAt(a.wx, a.wy, a.zoom); if (!c) return "drop it on a character"; const at = a.alt ? clipAtPlayhead(S().doc.scene, c, S().frame) : null; return at ? `→ ${S().doc.scene.nodes[c]?.name}: takes the place of "${at.name}"` : `→ ${S().doc.scene.nodes[c]?.name}: this motion${mclipsOf(S().doc.scene, c).length ? " · hold Alt = in place of the clip at the playhead" : ""}`; },
  drop(d, a) { if (d.kind !== "m3") return false; const bar = barAt(a); if (bar) { void replaceClipWith(bar.id, d.ref); return true; } if (!a.canvas) return false; const c = m3CharAt(a.wx, a.wy, a.zoom); if (!c) return true;
    if (a.alt) { const at = clipAtPlayhead(S().doc.scene, c, S().frame); if (at) { void replaceClipWith(at.id, d.ref); return true; } S().say("No motion clip at the playhead: it is added as a new one"); }
    if (d.ref.startsWith("my:")) { const p = presetsOf<MyMotion>("m3").find((q) => q.id === d.ref.slice(3)); if (p) applyMyMotion(c, p.id, p.name, p.data); return true; }      // 3D-9 a ★ My 3D motion: a clip, retargeted
    void loadLib().then(async () => { if (d.ref.startsWith("bvh:rec_") && !recordedOf(d.ref.slice(4))) await bigClip(d.ref.slice(4)).catch(bigSad); const src = srcById(d.ref); if (src) open3DMotion([c], src); }); return true; },
});
function m3CharAt(wx: number, wy: number, zoom: number): Id | null {
  const sc = S().doc.scene, h = hitTest(sc, wx, wy, 8 / zoom), c = h ? charOf(sc, h) : null; if (c && rigOf(c)) return c.id;
  for (const n of [...drawOrder(sc)].reverse()) { const b = worldBox(sc, n); if (wx >= b.x0 && wx <= b.x1 && wy >= b.y0 && wy <= b.y1) { const q = charOf(sc, n.id); if (q && rigOf(q)) return q.id; } }      // a thin stick figure: anywhere in its parts' boxes
  return null;
}
function srcById(ref: string): M3Source | null {
  if (ref.startsWith("bvh:")) { const c = recordedOf(ref.slice(4)) ?? loadMine().find((q) => q.id === ref.slice(4)); return c ? { kind: "bvh", clip: c } : null; }
  const a = libCache ? [...toLib3D(libCache.lib).anims, ...myAnimsNow()].find((q) => q.id === ref) : undefined; return a ? { kind: "lib", anim: a } : null;
}

// ---- small controls ----
const Chk = ({ cls, on, set, label, note, dis }: { cls: string; on: boolean; set: (v: boolean) => void; label: string; note?: string; dis?: boolean }) => <label className={"ced-check m3-chk" + (dis ? " dim" : "")}><input type="checkbox" className={cls} checked={on} disabled={dis} onChange={(e) => set(e.target.checked)} /> {label}{note ? <span className="m3-note">{note}</span> : null}</label>;
const Sl = ({ cls, label, v, min, max, step = 1, fmt, set, extra }: { cls: string; label: React.ReactNode; v: number; min: number; max: number; step?: number; fmt: (v: number) => string; set: (v: number) => void; extra?: React.ReactNode }) => <label className="ced-row"><span>{label}</span><span className="ced-sv"><input type="range" className={cls} min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><em>{fmt(v)}</em>{extra}</span></label>;
const Q = ({ t }: { t: string }) => <span className="m3-q" title={t}>?</span>;

// ---- the 3D view: the character's dummy seen from the projection camera (Rotate = turn the camera = the projection, like Cartoon
// Animator); Pan / Zoom / Home; Pose = drag a joint (IK hand / foot, FK bone) when the Link is off ----
type WView = { k: number; mx: number[]; y1: number; psi: number };
const W3 = 300, H3 = 200, CX = W3 * 0.5, CY = H3 * 0.86;
const wproj = (v: WView, x: number, y: number, z: number): [number, number] => { const p = (v.psi * Math.PI) / 180, X = (x - v.mx[0]) * v.k, Y = (y - v.y1) * v.k, Z = (z - v.mx[2]) * v.k; return [CX + (X * Math.cos(p) + Z * Math.sin(p)) * 0.82, CY + (Y * 0.92 + (-X * Math.sin(p) + Z * Math.cos(p)) * 0.3) * 0.82]; };
function wviewOf(r: Rig, psi: number): WView { const d = dummy3D(r), ys = d.bones.flatMap((q) => [q.a[1], q.b[1]]), y1 = Math.max(...ys), y0 = Math.min(...ys); return { k: 172 / Math.max(1, y1 - y0), mx: d.bones.find((q) => q.id === "hips")?.a ?? [0, y1, 0], y1, psi }; }
const tipIn = (r: Rig, bone: string, v: WView): [number, number] | null => { const q = dummy3D(r).bones.find((b) => b.id === bone); return q ? wproj(v, q.b[0], q.b[1], q.b[2]) : null; };
// pose: turn the given bones (side / forward angles) until the end's tip is at (tx, ty) in the view (damped Gauss-Newton)
function poseTo(r: Rig, bones: string[], end: string, tx: number, ty: number, v: WView): Rig {
  const P = bones.flatMap((b) => [["p", b], ["f", b]] as ["p" | "f", string][]), get = (q: Rig, [k, b]: ["p" | "f", string]) => (k === "p" ? q.pose[b] ?? 0 : q.fw?.[b] ?? 0);
  const put = (q: Rig, x: number[]): Rig => { const pose = { ...q.pose }, fw = { ...(q.fw ?? {}) }; P.forEach(([k, b], i) => { if (k === "p") pose[b] = x[i]; else fw[b] = x[i]; }); return { ...q, pose, fw }; };
  let x = P.map((p) => get(r, p)), cur = r;
  for (let it = 0; it < 4; it++) {
    const t = tipIn(cur, end, v); if (!t) break; const ex = tx - t[0], ey = ty - t[1]; if (Math.hypot(ex, ey) < 1) break;
    const J: number[][] = P.map((_, i) => { const x2 = [...x]; x2[i] += 0.5; const t2 = tipIn(put(r, x2), end, v)!; return [(t2[0] - t[0]) / 0.5, (t2[1] - t[1]) / 0.5]; });
    let a = 0, b = 0, d = 0; for (const j of J) { a += j[0] * j[0]; b += j[0] * j[1]; d += j[1] * j[1]; } const l = 0.05 * (a + d) + 1e-6; a += l; d += l;
    const det = a * d - b * b; if (Math.abs(det) < 1e-12) break; const u = (d * ex - b * ey) / det, w = (a * ey - b * ex) / det;
    let dx = J.map((j) => j[0] * u + j[1] * w); const m = Math.max(...dx.map(Math.abs)); if (m > 30) dx = dx.map((q) => (q * 30) / m);
    const x2 = x.map((q, i) => q + dx[i]), c2 = put(r, x2), t2 = tipIn(c2, end, v)!; if (Math.hypot(tx - t2[0], ty - t2[1]) >= Math.hypot(ex, ey)) break; x = x2; cur = c2;
  }
  return cur;
}
function View3D() {
  const ids = useM3((q) => q.ids), o = useM3((q) => q.o), v3 = useM3((q) => q.v3), wid = useM3((q) => q.wid), sess = useM3((q) => q.sess), sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame);
  const ref = useRef<SVGSVGElement>(null), selBone = useBones((s) => s.sel), [hot, setHot] = useState<string | null>(null);
  const id = ids[0], r = id ? rigOf(sc.nodes[id]) : null;
  const setV = (p: Partial<typeof v3>) => useM3.setState((s) => ({ v3: { ...s.v3, ...p } }));
  if (!id || !r) return <div className="m3-v3 m3-v3-empty">Select a character</div>;
  const proj = camAt(sess?.before ?? sc, id, frame, o.proj), v = wviewOf(r, proj), d = dummy3D(r);
  const Z = (q: [number, number]): [number, number] => [CX + (q[0] - CX) * v3.zoom + v3.px, CY + (q[1] - CY) * v3.zoom + v3.py], unZ = (x: number, y: number): [number, number] => [(x - v3.px - CX) / v3.zoom + CX, (y - v3.py - CY) / v3.zoom + CY];
  const P = (p: number[]) => Z(wproj(v, p[0], p[1], p[2])), F = (x: number, z: number) => P([x / v.k + v.mx[0], v.y1, z / v.k + v.mx[2]]);
  const joints = d.bones.filter((q) => q.side !== "C" || q.id === "head").map((q) => ({ id: q.id, p: P(q.b) }));
  const down = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation(); const b = ref.current!.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top, x0 = e.clientX, y0 = e.clientY;
    const drag = (mv: (ev: PointerEvent) => void, end?: () => void) => { const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); end?.(); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
    let j: { id: string; p: [number, number] } | null = null, bd = 12; for (const q of joints) { const dd = Math.hypot(q.p[0] - mx, q.p[1] - my); if (dd < bd) { bd = dd; j = q; } }
    if (v3.tool === "pose" && j && !sess) {      // pose: IK = a hand / foot pulls its arm / leg; FK = the bone under the joint turns
      const bone = r.bones.find((q) => q.id === j!.id)!, end = (bone.role === "hand" || bone.role === "foot") && wid.ik, c = end ? ikChain(r, bone.id) : null;
      const moved = c ? [c[0], c[1]] : [bone.id], tipBone = c ? c[1] : bone.id, base = S().doc.scene, v0 = v;
      useBones.getState().set({ sel: { char: id, bone: bone.id }, multi: [bone.id] });
      let last = unZ(mx, my), q = 0; const pull = (s: Scene) => setRig(s, id, (r2) => poseTo(r2, moved, tipBone, last[0], last[1], v0));
      const solve = () => { q = 0; if (recState.on) { recState.held = { char: id, bones: moved }; recState.apply = pull; } S().preview(pull(S().doc.scene)); };
      drag((ev) => { last = unZ(ev.clientX - b.left, ev.clientY - b.top); if (!q) q = requestAnimationFrame(solve); }, () => { if (q) { cancelAnimationFrame(q); solve(); }
        if (recState.on) { recState.held = null; recState.apply = null; return; }
        if (useBones.getState().autoKey) S().preview(keyRigChanges(base, S().doc.scene, id, S().frame, !useBones.getState().soft));
        S().commitFrom(base, end ? "Pose in 3D (IK)" : "Pose in 3D"); });
      return;
    }
    if (v3.tool === "pan") { const p0 = [v3.px, v3.py]; drag((ev) => setV({ px: p0[0] + ev.clientX - x0, py: p0[1] + ev.clientY - y0 })); return; }
    if (v3.tool === "zoom") { const z0 = v3.zoom; drag((ev) => setV({ zoom: Math.max(0.3, Math.min(4, z0 * Math.exp(-(ev.clientY - y0) / 120))) })); return; }
    // rotate: turning the 3D view turns the projection camera (left / right drag)
    startDraft(); const p0 = proj; drag((ev) => { let a = Math.round(p0 - (ev.clientX - x0) * 0.6); a = ((((a + 180) % 360) + 360) % 360) - 180; setProj(a); });
  };
  const hover = (e: React.PointerEvent) => { if (v3.tool !== "pose") { if (hot) setHot(null); return; } const b = ref.current!.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top; let h: string | null = null, bd = 12; for (const q of joints) { const dd = Math.hypot(q.p[0] - mx, q.p[1] - my); if (dd < bd) { bd = dd; h = q.id; } } if (h !== hot) setHot(h); };
  const col = (sd: string) => (sd === "L" ? "#f39a3b" : sd === "R" ? "#5fd36f" : "#4c9dff"), head = d.bones.find((q) => q.id === "head"), selId = selBone?.char === id ? selBone.bone : null;
  const T = (k: typeof v3.tool, ico: string, t: string) => <button key={k} data-v3t={k} className={v3.tool === k ? "on" : ""} title={t} onClick={() => setV({ tool: k })}>{ico}</button>;
  return <div className="m3-v3" onWheel={(e) => { e.stopPropagation(); setV({ zoom: Math.max(0.3, Math.min(4, v3.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))) }); }}>
    <div className="m3-v3tools">
      <button data-v3t="home" title="Home: the whole dummy, zoom 1" onClick={() => setV({ zoom: 1, px: 0, py: 0 })}>⌂</button>
      {T("zoom", "🔍", "Zoom: drag up / down (or the mouse wheel)")}{T("pan", "✥", "Pan: drag the view")}{T("rotate", "⟲", "Rotate: drag left / right = turn the camera round the character (the projection)")}
      {T("pose", "✋", "Pose: drag a joint (Link off) - IK: a hand / foot pulls its limb, FK: the bone turns")}
      <button data-v3t="track" className={o.track ? "on" : ""} title="2D Camera Tracking: the scene camera follows the character" onClick={() => setO({ track: !o.track })}>🎥</button>
    </div>
    <svg ref={ref} width={W3} height={H3} className="m3-3d-svg" onPointerDown={down} onPointerMove={hover}>
      <defs><linearGradient id="m3sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b4152" /><stop offset="1" stopColor="#23262f" /></linearGradient></defs>
      <rect width={W3} height={H3} fill="url(#m3sky)" />
      {Array.from({ length: 9 }, (_, i) => (i - 4) * 34).map((q) => { const a1 = F(q, -136), a2 = F(q, 136), b1 = F(-136, q), b2 = F(136, q); return <g key={q}><line x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} stroke="#555b6e" /><line x1={b1[0]} y1={b1[1]} x2={b2[0]} y2={b2[1]} stroke="#555b6e" /></g>; })}
      {d.bones.map((q) => { const a = P(q.a), b2 = P(q.b), on = q.id === selId; return <line key={q.id} x1={a[0]} y1={a[1]} x2={b2[0]} y2={b2[1]} stroke={on ? "#ff9f1a" : col(q.side)} strokeWidth={on ? 6 : 4.5} strokeLinecap="round" />; })}
      {head ? (() => { const t = P(head.b); return <circle cx={t[0]} cy={t[1]} r={9 * v3.zoom} fill="#4c9dff" stroke="#8fc3ff" strokeWidth={2} />; })() : null}
      {v3.tool === "pose" ? joints.map((q) => <circle key={q.id} className="m3-joint" data-j={q.id} cx={q.p[0]} cy={q.p[1]} r={q.id === hot || q.id === selId ? 7 : 4.5} fill={q.id === selId ? "#ff9f1a" : "#fff"} stroke="#111" strokeWidth={1.5} />) : null}
      <text x={10} y={18} fontSize={13} fontWeight={700} fill="#ffd23f" className="m3-v3ang">{Math.round(proj)}°</text>
    </svg>
  </div>;
}

// ---- the Import 3D Motion window ----
const PRESETS = [-180, -135, -90, -45, 0, 45, 90, 135, 180];
export function Import3DPanel() {
  const ids = useM3((q) => q.ids), tab = useM3((q) => q.tab), o = useM3((q) => q.o), sess = useM3((q) => q.sess), src = useM3((q) => q.src), turns = useM3((q) => q.turns), range = useM3((q) => q.range), play = useM3((q) => q.play), auto = useM3((q) => q.auto), info = useM3((q) => q.info), note = useM3((q) => q.note), cur = useM3((q) => q.cur);
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), selIds = useApp((s) => s.selection), file = useRef<HTMLInputElement>(null), hoverRef = useRef(false), [camOpts, setCamOpts] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) { if (useM3.getState().rec.state) stopRecord(); else if (useM3.getState().play.on) stopPlay(); }
      if (hoverRef.current && (e.ctrlKey || e.metaKey) && (e.key === "[" || e.key === "]") && useM3.getState().src) { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === "[") markIn(); else markOut(); }      // Set Start / Set End (only with the pointer over this window: elsewhere Ctrl+[ / ] = layer order)
    };
    window.addEventListener("keydown", k, true); return () => { window.removeEventListener("keydown", k, true); stopPlay(); };
  }, []);
  // the window opened without a character: the selected one
  useEffect(() => { if (!ids.length) { const c = charOf(S().doc.scene, selIds[0]); if (c && rigOf(c)) useM3.setState({ ids: [c.id], open: true }); } }, [ids.length, selIds]);
  const id = ids[0];
  if (!id || !sc.nodes[id]) return <div className="m3-imp"><p className="ced-p">Click a motion in the list of step 4 3D Motion: it goes on the character and plays.</p></div>;
  const base = sc, keyed = camKeys(base, id), hasKey = keyed.some((k) => k.f === frame), proj = camAt(base, id, frame, o.proj);
  const has = !!src && !!(sess || (cur && clipOf(sc, cur))), len = src ? sourceLen(src) : 0;
  const importFile = async (f: File) => {
    try { const r = await readMotionFile(f); if (r.clip.n < 2 || !r.clip.j.hips) { useM3.setState({ note: `"${f.name}" has no usable motion (no hips joint found)` }); return; }
      const l = [r.clip, ...loadMine().filter((m) => m.name !== r.clip.name)]; saveMine(l); useM3.setState({ note: r.note }); pickSource({ kind: "bvh", clip: r.clip });
    } catch { useM3.setState({ note: `Could not read "${f.name}" as a ${/\.fbx$/i.test(f.name) ? "FBX" : "BVH"} file` }); }
  };
  const setPlay = (p: Partial<typeof play>) => useM3.setState((q) => ({ play: { ...q.play, ...p } }));
  const [ra, rb] = sess ? range : [0, sc.anim?.frames ?? 120];
  // fix chips (one click instead of hunting): what the motion / angle shows that a setting fixes
  const chips: [string, string, () => void][] = [];
  if (src && turns && !o.flip) chips.push(["fx-flip", "This motion turns round → Flip Body", () => setO({ flip: true })]);
  if (src && o.root && !o.footContact) chips.push(["fx-feet", "Feet slide → Foot Contact", () => setO({ footContact: true })]);
  if (src && turns && !o.lockHip) chips.push(["fx-hip", "Limbs bend badly when it turns → Lock to Hip", () => setO({ lockHip: true })]);
  if (src && o.footRot && Math.abs(Math.abs(proj) - 90) <= 20) chips.push(["fx-foot", "Foot spins in a side view → Foot Rotation off", () => setO({ footRot: false })]);
  return <div className="m3-imp" onPointerDownCapture={startDraft} onPointerEnter={() => { hoverRef.current = true; }} onPointerLeave={() => { hoverRef.current = false; }}>
    <div className="row m3-namebar"><span className="dim">Name</span><input className="m3-name" readOnly value={src ? sourceName(src) : ""} placeholder="no motion yet" />
      <button className="mini" data-m3b="file" title="Import a motion file (BVH; FBX with 3D-9)" onClick={() => file.current?.click()}>📂</button>
      <button className={"mini" + (info ? " on" : "")} data-m3b="info" title="About this motion" onClick={() => useM3.setState({ info: !info })}>ⓘ</button>
      <button className="mini" data-m3b="more" title="More motions: step 4 · 3D Motion" onClick={() => { try { localStorage.setItem("t2.poseTab", "3d"); localStorage.setItem("t2.charStep", "motion"); } catch { /* */ } window.dispatchEvent(new Event("t2-posetab")); }}>＋</button>
      <input ref={file} type="file" accept=".bvh,.fbx" className="m3-file" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} /></div>
    {info && src ? <p className="m3-info dim">{sourceName(src)} · {src.kind === "lib" ? src.anim.cat : recordedOf(src.clip.id)?.cat ?? "BVH file"} · {len} frames (24 fps){o.mIn || o.mOut ? ` · used ${o.mIn ?? 0} - ${o.mOut ?? len}` : ""}{sess ? ` · on the timeline ${range[0]} - ${range[1]}` : ""}</p> : null}
    {note ? <p className="m3-msg">{note}</p> : null}
    <View3D />
    <div className="row m3-playbar">
      <select data-m3="rate" value={play.rate} title="Preview speed" onChange={(e) => setPlay({ rate: +e.target.value })}>{[0.25, 0.5, 1, 2, 4].map((q) => <option key={q} value={q}>{q}x</option>)}</select>
      <button className="mini" data-m3b="start" title="Start" onClick={() => S().setFrame(ra)}>⏮</button>
      <button className="mini" data-m3b="prev" title="Previous frame" onClick={() => S().setFrame(Math.max(0, frame - 1))}>◀</button>
      <button className={"mini" + (play.on ? " on" : "")} data-m3b="play" title="Play / pause (the motion's frames, looping)" onClick={() => (play.on ? stopPlay() : startPlay())}>{play.on ? "⏸" : "▶"}</button>
      <button className="mini" data-m3b="stop" title="Stop (back to the start)" onClick={() => { stopPlay(); S().setFrame(ra); }}>■</button>
      <button className="mini" data-m3b="next" title="Next frame" onClick={() => S().setFrame(frame + 1)}>▶|</button>
      <button className="mini" data-m3b="end" title="End" onClick={() => S().setFrame(rb)}>⏭</button>
      <button className={"mini" + (play.loop ? " on" : "")} data-m3b="loop" title="Loop" onClick={() => setPlay({ loop: !play.loop })}>🔁</button>
      <input className="m3-frame" type="number" value={frame} onChange={(e) => S().setFrame(Math.max(0, Math.round(+e.target.value || 0)))} onKeyDown={(e) => e.stopPropagation()} /></div>
    <div className="row m3-marks"><button className="mini" data-m3b="in" disabled={!src} title="Set Start (Ctrl+[ with the pointer over this window): the motion starts at its frame under the playhead" onClick={markIn}>⇤ Mark in</button>
      <button className="mini" data-m3b="out" disabled={!src} title="Set End (Ctrl+]): the motion ends at its frame under the playhead" onClick={markOut}>Mark out ⇥</button>
      <span className="dim m3-markv">{src ? `${o.mIn ?? 0} - ${o.mOut ?? len} of ${len}` : ""}</span>
      {o.mIn || o.mOut ? <button className="mini" data-m3b="clrmark" title="Use the whole motion again" onClick={() => setO({ mIn: undefined, mOut: undefined })}>✕</button> : null}</div>
    <div className="m3-tabs3">{([["proj", "Projection"], ["body", "Body"], ["hand", "Hand"], ["bones", "Bones"]] as [Tab, string][]).map(([k, l]) => <button key={k} data-tab={k} className={tab === k ? "on" : ""} onClick={() => useM3.setState({ tab: k })}>{l}</button>)}</div>
    {tab === "proj" ? <>
      <div className="m3-grp"><b>Camera Projection</b>{auto && sess?.fresh ? <span className="dim"> · auto: snapped to how the character is drawn</span> : null}</div>
      <div className="row m3-projrow"><input type="range" className="m3-angle" min={-180} max={180} value={Math.round(proj)} onChange={(e) => setProj(+e.target.value)} />
        <input type="number" className="m3-anglen" min={-180} max={180} value={Math.round(proj)} onChange={(e) => setProj(Math.max(-180, Math.min(180, +e.target.value || 0)))} onKeyDown={(e) => e.stopPropagation()} />
        <button className={"m3-camkey" + (hasKey ? " on" : keyed.length ? " part" : "")} title={hasKey ? "Remove the 3D camera key here" : "Key the 3D camera at the playhead (the camera can turn during the motion)"} onClick={toggleCamKey}>◆</button></div>
      <div className="m3-presets">{PRESETS.map((q) => <button key={q} data-proj={q} className={Math.round(proj) === q || (Math.abs(q) === 180 && Math.abs(Math.round(proj)) === 180) ? "on" : ""} onClick={() => setProj(q)}>{q}</button>)}</div>
      <div className="row wrap"><Chk cls="m3-lockhip" on={o.lockHip} set={(v) => setO({ lockHip: v })} label="Lock to Hip" /><Chk cls="m3-flip" on={o.flip} set={(v) => setO({ flip: v })} label="Flip Body" /><Sl cls="m3-head" label="Head looks round" v={Math.round((o.head ?? 1) * 100)} min={0} max={150} fmt={(v) => v + "%"} set={(v) => setO({ head: v / 100 })} /><Chk cls="m3-turnwith" on={o.turnWith} set={(v) => setO({ turnWith: v })} label="Turn with the motion" /></div>
      <div className="m3-grp"><b>Motion</b></div>
      <div className="row m3-projrow"><span className="m3-lab">Ground Offset</span><input type="range" className="m3-ground" min={-30} max={30} value={o.ground} onChange={(e) => setO({ ground: +e.target.value })} /><input type="number" className="m3-groundn" value={o.ground} onChange={(e) => setO({ ground: Math.max(-30, Math.min(30, +e.target.value || 0)) })} onKeyDown={(e) => e.stopPropagation()} /></div>
      <div className="row wrap"><Chk cls="m3-hand" on={o.handContact} set={(v) => setO({ handContact: v })} label="Hand Contact" /><Chk cls="m3-foot" on={o.footContact} set={(v) => setO({ footContact: v })} label="Foot Contact" /><Chk cls="m3-root" on={o.root} set={(v) => setO({ root: v })} label="Root Motion" /></div>
      <Sl cls="m3-speed" label="Speed" v={o.speed} min={0.25} max={3} step={0.05} fmt={(v) => v.toFixed(2) + "×"} set={(v) => setO({ speed: v })} />
      <div className="row"><button className="mini m3-reset" data-m3b="reset" title="Every setting back to its default (the projection stays)" onClick={() => { const st = useM3.getState(); useM3.setState({ o: { ...M3_DEFAULT, start: st.o.start, proj: st.o.proj } }); schedule(); }}>Reset</button></div>
    </> : tab === "body" ? <BodyTab id={id} o={o} />
    : tab === "bones" ? <BoneMapCard id={id} /> : <HandTab id={id} />}
    {chips.length ? <div className="m3-fix" data-m3="fix"><b>Fix</b>{chips.map(([k, t, f]) => <button key={k} className="mini" data-fix={k} onClick={f}>{t}</button>)}</div> : null}
    <div className="m3-grp m3-tlgrp"><b>On the timeline</b> <span className="dim">starts at frame {sess ? o.start : frame}</span></div>
    <Sl cls="m3-loops" label="Loops" v={o.loops} min={1} max={12} fmt={(v) => String(v)} set={(v) => setO({ loops: v })} />
    <Sl cls="m3-blend" label="Blend in" v={o.blend} min={0} max={24} fmt={(v) => v + " f"} set={(v) => setO({ blend: v })} />
    <div className="row"><Chk cls="m3-track" on={o.track} set={(v) => setO({ track: v })} label="Camera Tracking" note="the scene camera follows" /><button className="mini" data-m3b="camopts" onClick={() => setCamOpts(!camOpts)}>{camOpts ? "▴" : "▾"}</button></div>
    {camOpts ? <div className="m3-camopts">
      <div className="ced-row"><span>Follow</span><span className="ced-seg m3-follow"><button className={o.follow === "x" ? "on" : ""} onClick={() => setO({ follow: "x" })}>X only</button><button className={o.follow === "xy" ? "on" : ""} onClick={() => setO({ follow: "xy" })}>X + Y</button></span></div>
      <Sl cls="m3-smooth" label="Smooth" v={o.smooth} min={0} max={2} step={0.05} fmt={(v) => v.toFixed(1) + " s"} set={(v) => setO({ smooth: v })} />
      <Sl cls="m3-lead" label="Lead" v={o.lead} min={0} max={60} fmt={(v) => v + "%"} set={(v) => setO({ lead: v })} /></div> : null}
    <div className="m3-applyrow">{has ? <><button className="pri m3-done" title="It is already on the timeline; the playhead goes to its end, so the next motion joins on there" onClick={() => { const e = range[1]; endSession(); S().setFrame(e); if (S().mode === "character") wm.close("m3d"); useM3.setState({ src: null }); }}>✓ Done</button><button className="danger m3-remove" onClick={removeSessionBand}>✕ Remove this motion</button></>
      : <p className="dim">Click a motion in the list: it goes on the character and plays.</p>}</div>
  </div>;
}

// 3D-L: a picture for each of our own 3D motions (they have none in the 2D library's thumbnails): its middle key on a stick person, seen at 3/4
const THUMB = new Map<string, string>();
function ownThumb(a: LibAnim): string {
  let t = THUMB.get(a.id); if (t) return t;
  const r0: Rig = { bones: bipedBones(300), parts: [], view: 45, pose: {}, template: "biped" }, k = a.keys[Math.floor(a.keys.length / 2)][1], r = { ...libPoseRig(r0, k), view: 45 };
  const M = poseBones(withPins(r, 45), 45), seg: string[] = []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, head = "";
  for (const b of r.bones) { const m = M.get(b.id); if (!m) continue; const [tx, ty] = boneTip(m, restAt(b, 45).len); x0 = Math.min(x0, m[4], tx); x1 = Math.max(x1, m[4], tx); y0 = Math.min(y0, m[5], ty); y1 = Math.max(y1, m[5], ty);
    if (b.role === "head") head = `<circle cx="${(m[4] + tx) / 2}" cy="${(m[5] + ty) / 2}" r="${restAt(b, 45).len * 0.5}" fill="#dfdfdf" stroke="#242424" stroke-width="7"/>`;
    else seg.push(`<line x1="${m[4]}" y1="${m[5]}" x2="${tx}" y2="${ty}" stroke="${b.side === "L" ? "#959595" : "#242424"}" stroke-width="11" stroke-linecap="round"/>`); }
  const pad = 40, W = x1 - x0 + 2 * pad, H = y1 - y0 + 2 * pad, S = Math.max(W, H * 60 / 66);
  t = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 + x1) / 2 - S / 2} ${(y0 + y1) / 2 - (S * 66 / 60) / 2} ${S} ${S * 66 / 60}"><rect x="-9999" y="-9999" width="99999" height="99999" fill="#fff"/>${seg.filter((q) => q.includes("#959595")).join("")}${seg.filter((q) => !q.includes("#959595")).join("")}${head}</svg>`);
  THUMB.set(a.id, t); return t;
}

// ---- 3D-2 Body tab (mockup 3d2_mock, Cartoon Animator's set): offsets in degrees + presets, Depth (Z strength 0 - 600), Feet (Foot Rotation,
// Toe Roll + bend, Foot Contact on the toe tip), Back Character Auto / On / Off, Reset
const OFF_PRESETS: [string, string, Partial<M3Opts>][] = [["made", "As made", { nDeg: 0, tDeg: 0, hDeg: 0 }], ["uphill", "Uphill", { hDeg: 4, tDeg: 8, nDeg: -6 }], ["downhill", "Downhill", { hDeg: -4, tDeg: -6, nDeg: 6 }], ["proud", "Proud", { hDeg: 0, tDeg: -8, nDeg: -6 }], ["tired", "Tired", { hDeg: 2, tDeg: 16, nDeg: 14 }]];
function BodyTab({ id, o }: { id: Id; o: M3Opts }) {
  const r = useApp((s) => rigOf(s.doc.scene.nodes[id])), toes = r ? missingToes(r).length === 0 && !!boneMap(r).toeR : false, deg = (v: number) => (v > 0 ? "+" : "") + v + "°";
  const preset = OFF_PRESETS.find(([, , p]) => (p.nDeg ?? 0) === (o.nDeg ?? 0) && (p.tDeg ?? 0) === (o.tDeg ?? 0) && (p.hDeg ?? 0) === (o.hDeg ?? 0))?.[0];
  const back = o.back ?? (o.backChar ? "on" : "auto");
  return <div className="m3-body">
    <div className="m3-grp"><GuideButton id="m3-body" /><b>Motion Offset</b> <span className="dim">degrees, + leans forward</span></div>
    <Sl cls="m3-ndeg" label="Neck" v={o.nDeg ?? 0} min={-45} max={45} fmt={deg} set={(v) => setO({ nDeg: v })} />
    <Sl cls="m3-tdeg" label="Torso" v={o.tDeg ?? 0} min={-45} max={45} fmt={deg} set={(v) => setO({ tDeg: v })} />
    <Sl cls="m3-hdeg" label="Hip" v={o.hDeg ?? 0} min={-45} max={45} fmt={deg} set={(v) => setO({ hDeg: v })} />
    <div className="m3-offp">{OFF_PRESETS.map(([k, l, p]) => <button key={k} data-offp={k} className={"mini" + (preset === k ? " on" : "")} onClick={() => setO(p)}>{l}</button>)}</div>
    <div className="m3-grp"><b>Depth</b></div>
    <Chk cls="m3-z" on={o.zOn} set={(v) => setO({ zOn: v })} label="Enable Z Axis" note="toward the camera = bigger" />
    <Sl cls="m3-zamount" label="Strength" v={Math.min(600, o.zAmount)} min={0} max={600} step={10} fmt={(v) => String(v)} set={(v) => setO({ zAmount: v })} />
    <div className="m3-zp">{[0, 50, 300, 600].map((q) => <button key={q} data-zp={q} className={"mini" + (o.zAmount === q ? " on" : "")} onClick={() => setO({ zAmount: q, zOn: true })}>{q}</button>)}</div>
    <div className="m3-grp"><b>Feet</b> {toes ? null : <span className="dim">· no toe bones (Bones tab › ＋ Add toe bones)</span>}</div>
    <div className="row wrap"><Chk cls="m3-footrot" on={o.footRot} set={(v) => setO({ footRot: v })} label="Foot Rotation" /><Chk cls="m3-toeroll" on={o.toeRoll !== false} dis={!toes} set={(v) => setO({ toeRoll: v })} label="Toe Roll" /></div>
    <Sl cls="m3-toebend" label="Toe bend" v={o.toeBend ?? 60} min={0} max={100} fmt={(v) => v + "%"} set={(v) => setO({ toeBend: v })} />
    <Chk cls="m3-toecontact" on={o.toeContact !== false} dis={!toes} set={(v) => setO({ toeContact: v })} label="Foot Contact on the toe tip" />
    <div className="m3-grp"><b>Back Character</b></div>
    <div className="ced-seg m3-backseg">{([["auto", "Auto (135° – 180°)"], ["on", "On"], ["off", "Off"]] as const).map(([k, l]) => <button key={k} data-back={k} className={back === k ? "on" : ""} onClick={() => setO({ back: k, backChar: k === "on" })}>{l}</button>)}</div>
    <div className="row"><button className="mini m3-bodyreset" data-m3b="bodyreset" onClick={() => setO({ nDeg: 0, tDeg: 0, hDeg: 0, neck: 100, torso: 100, hip: 100, zOn: false, zAmount: 300, footRot: true, toeRoll: true, toeBend: 60, toeContact: true, back: "auto", backChar: false })}>↺ Reset</button></div>
  </div>;
}

// ---- 3D-L Bone mapping (Cartoon Animator's bone mapping for free-bone characters): which of the character's bones plays each of the
// 16 joints a 3D motion / library pose moves. Found automatically (roles, L / R, names, the tree); any slot can be changed or left empty
const GROUPS_BM: [string, string[]][] = [["Body", ["hips", "chest", "neck", "head"]], ["Right arm", ["uaR", "faR", "haR"]], ["Left arm", ["uaL", "faL", "haL"]], ["Right leg", ["thR", "shR", "ftR", "toeR"]], ["Left leg", ["thL", "shL", "ftL", "toeL"]]];
export async function addToes(id: Id) {
  await loadLib(); const st = useM3.getState();
  if (st.sess && st.ids.includes(id)) { useM3.setState({ sess: { ...st.sess, before: addToeBones(st.sess.before, id) } }); schedule(); return; }
  S().setScene(applyPose(remakeBands(addToeBones(S().doc.scene, id), id), S().frame), "Add toe bones");
}
export async function setLibMap(id: Id, f: (m: Record<string, string> | undefined) => Record<string, string> | undefined) {
  await loadLib();      // (the bands' library motions, to make them again)
  const put = (s: Scene) => setRig(s, id, (r) => { const m = f(r.libMap); if (!m || !Object.keys(m).length) { const { libMap: _l, ...q } = r; return q as Rig; } return { ...r, libMap: m }; });
  const st = useM3.getState();
  if (st.sess && st.ids.includes(id)) { useM3.setState({ sess: { ...st.sess, before: put(st.sess.before) } }); schedule(); return; }
  S().setScene(applyPose(remakeBands(put(S().doc.scene), id), S().frame), "Bone mapping");
}
export function BoneMapCard({ id }: { id: Id }) {
  const r = useApp((s) => rigOf(s.doc.scene.nodes[id])); if (!r) return null;
  const m = boneMap(r), au = autoMap(r), own = r.libMap ?? {}, found = STD.filter((k) => m[k]).length, bt = between(r, m), name = (bid: string) => r.bones.find((b) => b.id === bid)?.name || bid;
  const driven = new Set(drivenBones(r, m)), keep = r.bones.filter((b) => !driven.has(b.id)).map((b) => b.name || b.id);
  const kind = r.bones.some((b) => b.id === "hips") && r.bones.some((b) => b.id === "chest") ? "Person skeleton" : found <= 11 ? "Simple (stickman) skeleton" : "Custom skeleton";
  return <div className="m3-bones" data-m3="bones">
    <p className="m3-bmsum"><GuideButton id="m3-bones" /><b>{kind}</b> · {found} of 16 joints found{Object.keys(own).length ? " · " + Object.keys(own).length + " set by you" : ""}</p>
    <div className="m3-bmgrid">{GROUPS_BM.map(([g, ks]) => <div key={g} className="m3-bmgrp"><b>{g}</b>{ks.map((k) => <label key={k} className="m3-bmrow"><span>{STD_NAME[k].replace(/ [RL]$/, "")}</span>
      <select data-slot={k} className={k in own ? "own" : m[k] ? "" : "none"} value={m[k] ?? ""} onChange={(e) => { const v = e.target.value; void setLibMap(id, (o) => { const n = { ...(o ?? {}) }; if ((au[k] ?? "") === v) delete n[k]; else n[k] = v; return n; }); }}>
        <option value="">— none —</option>{r.bones.map((b) => <option key={b.id} value={b.id}>{b.name || b.id}</option>)}</select></label>)}</div>)}</div>
    {Object.keys(bt.chain).length || bt.rest.length || keep.length ? <div className="m3-bmextra dim">
      {Object.entries(bt.chain).map(([k, ch]) => <p key={k}>↕ <b>{ch.map(name).join(", ")}</b> share the {k === "chest" ? "spine" : "neck"}'s bend with {name(m[k])}</p>)}
      {bt.rest.length ? <p>⟂ <b>{bt.rest.map(name).join(", ")}</b> stay at rest (the arms turn from them)</p> : null}
      {keep.length ? <p>• <b>{keep.join(", ")}</b> keep their own pose</p> : null}</div> : null}
    {found < 16 ? <p className="dim m3-bmmiss">No bone: {STD.filter((k) => !m[k]).map((k) => STD_NAME[k]).join(", ")} - their turn goes to the next bone down.</p> : null}
    {missingToes(r).length ? <div className="row"><button className="mini m3-addtoes" data-m3b="addtoes" title="A toe bone at the ball of each foot: the shoe bends there, Toe Roll keeps the toes on the floor (Body tab)" onClick={() => void addToes(id)}>＋ Add toe bones</button></div> : null}
    <div className="row"><button className="mini" data-m3b="automap" disabled={!Object.keys(own).length} title="Every slot back to what was found automatically" onClick={() => void setLibMap(id, () => undefined)}>↺ Auto map</button></div>
  </div>;
}

// ---- Pose › Animation 3D: the motion grid (click or drag onto the character = the window, linked), import, the bands, pose, record ----
// 3D-4: a motion put on the timeline before 3D-4 (keys + a band record) -> a clip: its keys go, the clip plays the same motion
export async function bandToClip(id: Id, bandId: string) {
  await loadLib(); const s0 = S().doc.scene, b = bandsOf(s0, id).find((q) => q.id === bandId); if (!b) return; const src = resolve(b);
  if (!src) { S().say(`The motion of this band (${b.name}) is not here any more - it stays as keys`); return; }
  let s = setRig(clearMotion3D(s0, id, b.start, b.end, b.o.track), id, (r) => ({ ...r, m3: { bands: (r.m3?.bands ?? []).filter((q) => q.id !== bandId) } }));
  const c = bakeMClip(s, id, src, b.src, b.o, b.start, b.name); if (!c) return; s = settleClips(putMClips(s, [...mclipsOf(s), { ...c, id: "mc" + bandId }]), id);
  S().setScene(applyPose(s, S().frame), "Make it a clip: " + b.name); S().say(`🎥 ${b.name} is now a clip on the 🎥 Motion row (keys you added after it stay as keys)`);
}
function Bands({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), sess = useM3((q) => q.sess), bands = bandsOf(sc, id).sort((a, b) => a.start - b.start), clips = mclipsOf(sc, id).sort((a, b) => a.at - b.at);
  if (!bands.length && !clips.length) return <p className="dim">None yet: click a motion above.</p>;
  return <div className="m3-bands">{clips.map((c) => <button key={c.id} data-clip={c.id} className={"m3-bandbtn" + (sess?.band === c.id ? " on" : "")} title="Change this motion (the window opens with its settings)" onClick={() => void editBand(id, c.id)}>🎥 {c.name}<em>{c.at} - {mend(c)} · {Math.round(c.o?.proj ?? 0)}°</em></button>)}
    {bands.map((b) => <span key={b.id} className="m3-oldband"><button data-band={b.id} className={"m3-bandbtn" + (sess?.band === b.id ? " on" : "")} title="A motion put on before 3D-4 (keys): change it in the window" onClick={() => void editBand(id, b.id)}>🎥 {b.name}<em>{b.start} - {b.end} · {Math.round(b.o.proj)}° · keys</em></button><button className="mini m3-mkclip" data-mkclip={b.id} title="Its keys are taken out and the same motion becomes one clip (move / loop / speed / blend / align). Keys you made after it stay." onClick={() => void bandToClip(id, b.id)}>Make it a clip</button></span>)}</div>;
}
let poseClip: ReturnType<typeof capturePose> | null = null;
// 📚 every recording of the two collections: search (all the words), a kind, 60 at a time
const BIG_MORE = 60, KIND: Record<string, string> = { "Turn & Walk around": "Turn", "Walk & Run": "Walk", Idle: "Talk & Feel", "Bow, Gun & Magic": "Fight", Sit: "Sit & Lie", "Sport & Work": "Sport" };
type AnyItem = Pick<BigItem, "id" | "name" | "cat" | "n" | "loop"> & { big?: BigItem };
// the picked ones (● Recorded) come first in their kind
const everyMotion = (big: BigItem[]): AnyItem[] => { if (!big.length) return []; const out: AnyItem[] = [], mine = recordedNow().map((c): AnyItem => ({ id: c.id, name: c.name, cat: c.cat === "Walk & Run" && /run|jog|sprint/i.test(c.name) ? "Run" : KIND[c.cat] ?? c.cat, n: c.n, loop: !!c.loop })), cats = [...new Set([...big.map((m) => m.cat), ...mine.map((m) => m.cat)])]; for (const k of cats) out.push(...mine.filter((m) => m.cat === k), ...big.filter((m) => m.cat === k).map((m) => ({ ...m, big: m }))); return out; };
function BigLib({ q, setQ, tile }: { q: string; setQ: (v: string) => void; tile: (m: AnyItem) => React.ReactNode }) {
  const [big, setBig] = useState(bigNow()), all = useMemo(() => everyMotion(big), [big]), [cat, setCat] = useState(""), [n, setN] = useState(BIG_MORE), [bad, setBad] = useState("");
  useEffect(() => { if (!big.length) Promise.all([loadBig(), loadRecorded()]).then(([l]) => setBig([...l]), (e) => setBad(String(e))); }, [big]); useEffect(() => setN(BIG_MORE), [q, cat]);
  const cats = useMemo(() => { const c = new Map<string, number>(); for (const m of all) c.set(m.cat, (c.get(m.cat) ?? 0) + 1); return [...c]; }, [all]), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = all.filter((m) => { if (cat && m.cat !== cat) return false; const t = (m.name + " " + m.cat).toLowerCase(); return words.every((w) => t.includes(w)); });
  return <>
    <input className="m3-search m3-bigsearch" placeholder="Search every motion: salsa, ladder, zombie, drunk…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
    <div className="row"><select className="m3-bigcat" value={cat} onChange={(e) => setCat(e.target.value)} style={{ flex: 1 }}><option value="">Every kind ({all.length})</option>{cats.map(([c, k]) => <option key={c} value={c}>{c} ({k})</option>)}</select><button className="mini m3-bigdice" title="Show me something: a random page" disabled={!hit.length} onClick={() => { const m = hit[Math.floor(Math.random() * hit.length)]; setCat(m.cat); setQ(m.name); }}>🎲</button></div>
    {bad ? <p className="ced-p">The library could not be read: {bad}</p> : null}
    <div className="m3-grid m3-biggrid">{!all.length && !bad ? <p className="dim">Opening the library…</p> : hit.slice(0, n).map(tile)}</div>
    <div className="row"><span className="dim">{hit.length > n ? `${n} of ${hit.length}` : `${hit.length} motions`}</span>{hit.length > n ? <button className="mini m3-bigmore" onClick={() => setN(n + BIG_MORE)}>▾ {Math.min(BIG_MORE, hit.length - n)} more</button> : null}</div>
    <div className="dim m3-credit">Real people, recorded: CMU Graphics Lab Motion Capture Database (NSF EIA-0196217) · 100STYLE, Ian Mason (CC BY 4.0). ✏️ Cartoon: KayKit Character Animations, Kay Lousberg, www.kaylousberg.com (CC0).</div>
  </>;
}
export function Anim3DCards({ id }: { id: Id }) {
  const [data, setData] = useState(libCache), [q, setQ] = useState(""), [cat, setCat] = useState(""), [rcat, setRcat] = useState(""), [mine, setMine] = useState(loadMine), srcTab = useM3((x) => x.srcTab), src = useM3((x) => x.src), file = useRef<HTMLInputElement>(null);
  const my3 = usePresetList<MyMotion>("m3"), wid = useM3((x) => x.wid), rec = useM3((x) => x.rec), setRec = (p: Partial<typeof rec>) => useM3.setState((s) => ({ rec: { ...s.rec, ...p } })), mine3 = usePresetList<LibAnim>("anim");
  const [bigN, setBigN] = useState(bigNow().length); useEffect(() => { if (!bigN) Promise.all([loadBig(), loadRecorded()]).then(([l]) => setBigN(l.length), () => {}); }, [bigN]);
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  const importFile = async (f: File) => {
    try { const r = await readMotionFile(f); if (r.clip.n < 2 || !r.clip.j.hips) { S().say(`"${f.name}" has no usable motion (no hips joint found)`); return; }
      const l = [r.clip, ...mine.filter((m) => m.name !== r.clip.name)]; setMine(l); saveMine(l); useM3.setState({ srcTab: "mine", note: r.note }); open3DMotion([id], { kind: "bvh", clip: r.clip });
    } catch { S().say(`Could not read "${f.name}" as a ${/\.fbx$/i.test(f.name) ? "FBX" : "BVH"} file`); }
  };
  const CH = ["Locomotion", "Walk & Run Styles", "Action & Fight", "Sports Loops", "Dance", ...(mine3.length ? [USER_CAT] : [])], LAB: Record<string, string> = { "Walk & Run Styles": "Walk & Run", "Sports Loops": "Sports" };
  const all = data ? [...toLib3D(data.lib).anims, ...mine3.map(myAnim)] : [], cats = [...new Set(all.map((a) => a.cat))], ql = q.trim().toLowerCase(), shown = all.filter((a) => (!cat || a.cat === cat || (cat === "__own" && a.own)) && (!ql || (a.n + " " + a.cat + " " + a.id).toLowerCase().includes(ql)));
  const copy = () => { const r = rigOf(S().doc.scene.nodes[id]); if (!r) return; poseClip = capturePose(r); S().say("Pose copied - go to another frame (or character) and Paste"); };
  const paste = () => { if (!poseClip) { S().say("Copy a pose first"); return; } const c = poseClip, s0 = S().doc.scene; let s1 = setRig(s0, id, (r) => ({ ...myPoseRig(r, { id: "", n: "", cat: "", native: c }), pins: r.pins }));      /* 3D-L: by slot (any skeleton) */ if (useBones.getState().autoKey) s1 = keyRigChanges(s0, s1, id, S().frame, true); S().setScene(s1, "Paste pose"); };
  const tile = (key: string, ref: string, name: string, sub: string, thumb: string | undefined, onPick: () => void, on: boolean, extra?: React.ReactNode, badge = "BVH") => <div key={key} data-m3={key} className={"m3-tile" + (on ? " on" : "")} title={`${name} · ${sub}\\nClick it (or drag it onto a character): it plays on the character`} onClick={onPick}
    onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button")) return; dragStart(e, { kind: "m3", ref }, name, "🎥"); }}>{thumb ? <img src={thumb.startsWith("data:") ? thumb : "data:image/png;base64," + thumb} alt="" draggable={false} /> : <i className="m3-bvh">{badge}</i>}<span className="m3-3dbadge">3D</span><b>{name}</b><em>{sub}</em>{extra}</div>;
  return <>
    <div className="ced-card m3-libcard"><h4><GuideButton id="m3-lib" />3D Motions <span className="ced-h-note">click or drag onto the character</span></h4>
      <div className="ced-seg m3-srctab">{([["big", `📚 All motions${bigN ? " · " + (bigN + recordedNow().length).toLocaleString("en") : ""}`], ["rec", "● Recorded"], ["lib", "Simple"], ["mine", "Imported"], ["my", `★ Mine${my3.length ? " " + my3.length : ""}`]] as [Src, string][]).map(([k, l]) => <button key={k} data-src={k} className={srcTab === k ? "on" : ""} onClick={() => useM3.setState({ srcTab: k })}>{l}</button>)}</div>
      {srcTab === "rec" ? <>
        <input className="m3-search" placeholder="Search: walk, dance, kick…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <div className="m3-chips"><button className={!rcat ? "on" : ""} onClick={() => setRcat("")}>All {recordedNow().length}</button><button data-rcat="__toon" className={rcat === "__toon" ? "on" : ""} title="Made by an animator for cartoon characters: clear poses, quick, and they loop (KayKit)" onClick={() => setRcat("__toon")}>✏️ Cartoon {recordedNow().filter(isToon).length}</button>{[...new Set(recordedNow().map((c) => c.cat))].map((c) => <button key={c} data-rcat={c} className={rcat === c ? "on" : ""} onClick={() => setRcat(c)}>{c}</button>)}</div>
        <div className="m3-grid">{!data ? <p className="dim">Loading the 3D motions…</p> : recordedNow().filter((c) => (!rcat || c.cat === rcat || (rcat === "__toon" && isToon(c))) && (!ql || (c.name + " " + c.cat).toLowerCase().includes(ql))).map((c) => tile(c.id, "bvh:" + c.id, c.name, `${c.cat} · ${(c.n / 24).toFixed(1)} s${c.loop ? " · loops" : ""}`, recordedThumb(c), () => open3DMotion([id], { kind: "bvh", clip: c }), src?.kind === "bvh" && src.clip.id === c.id))}</div>
        <div className="dim m3-credit">Real people, recorded: CMU Graphics Lab Motion Capture Database (NSF EIA-0196217) · 100STYLE, Ian Mason (CC BY 4.0). ✏️ Cartoon: KayKit Character Animations, Kay Lousberg, www.kaylousberg.com (CC0)</div>
      </> : srcTab === "big" ? <BigLib q={q} setQ={setQ} tile={(m) => tile(m.id, "bvh:" + m.id, m.name, `${m.cat} · ${(m.n / 24).toFixed(1)} s${m.loop ? " · loops" : ""}`, m.big ? bigThumb(m.big) : recordedThumb(recordedOf(m.id)!), () => void (m.big ? bigClip(m.id) : Promise.resolve(recordedOf(m.id))).then((c) => { if (c) open3DMotion([id], { kind: "bvh", clip: c }); }, bigSad), src?.kind === "bvh" && src.clip.id === m.id)} />
      : srcTab === "lib" ? <>
        <input className="m3-search" placeholder="Search: walk, turn, sit…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <div className="m3-chips"><button className={!cat ? "on" : ""} onClick={() => setCat("")}>All {all.length}</button><button data-cat="__own" className={cat === "__own" ? "on" : ""} title="Our own true 3D motions (3D-L): turns, walks made for a camera, kneel / sit, dance, gestures" onClick={() => setCat("__own")}>★ Ours {all.filter((a) => a.own).length}</button>{CH.filter((c) => cats.includes(c)).map((c) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{LAB[c] ?? c}</button>)}
          <select className="m3-catmore" value={CH.includes(cat) || cat === "__own" ? "" : cat} onChange={(e) => setCat(e.target.value)}><option value="">More…</option>{cats.filter((c) => !CH.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
        <div className="m3-grid">{!data ? <p className="dim">Loading the 3D motions…</p> : shown.slice(0, 60).map((a) => tile(a.id, a.id, a.n, `${a.cat} · ${a.len} f`, data.thumbs["a:" + a.id] ?? (a.own ? ownThumb(a) : undefined), () => open3DMotion([id], a), src?.kind === "lib" && src.anim.id === a.id))}</div>
        {shown.length > 60 ? <p className="dim">{shown.length - 60} more: search or pick a category</p> : null}
      </> : srcTab === "my" ? <><div className="m3-grid m3-mygrid">{my3.length ? my3.map((p) => tile(p.id, "my:" + p.id, p.name, motionInfo(p.data) + (p.data.from ? ` · from ${p.data.from}` : ""), undefined, () => applyMyMotion(id, p.id, p.name, p.data), false,
          <><button className="m3-del" title="Remove from My 3D motions" onClick={(e) => { e.stopPropagation(); void deletePreset("m3", p.id); }}>✕</button><button className="m3-exp" title="Export file (copy it to another computer)" onClick={(e) => { e.stopPropagation(); void exportPreset(p); }}>⬇</button></>, "★")) : <p className="ced-p">None yet: right-click a motion clip on the timeline › ★ Save to My 3D motions (Cartoon Animator's Perform in the Custom library).</p>}</div>
        <div className="row"><button className="mini m3-myimport" onClick={() => void importPresets("m3").then((n) => S().say(n ? `${n} motion(s) added to My 3D motions` : "No 3D motion files in what you picked"))}>⬆ Import file…</button><span className="dim">Click = a clip on {S().doc.scene.nodes[id]?.name} at the playhead · drag onto any character</span></div></>
      : <div className="m3-grid">{mine.length ? mine.map((c) => tile(c.id, "bvh:" + c.id, c.name, `${c.from === "fbx" ? "FBX" : "BVH"} · ${c.n} f${c.fc ? " · fingers" : ""}`, undefined, () => open3DMotion([id], { kind: "bvh", clip: c }), src?.kind === "bvh" && src.clip.id === c.id,
          <button className="m3-del" title="Remove" onClick={(e) => { e.stopPropagation(); const l = mine.filter((m) => m.id !== c.id); setMine(l); saveMine(l); }}>✕</button>, c.from === "fbx" ? "FBX" : "BVH")) : <p className="ced-p">No motion files yet: 📂 FBX / BVH file below (Mixamo, CMU, Truebones, Blender, Cascadeur…).</p>}</div>}
      <div className="row wrap m3-impbtns"><button className="m3-import" onClick={() => file.current?.click()}>📂 FBX / BVH file</button>
        <input ref={file} type="file" accept=".bvh,.fbx" className="m3-file2" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} /></div></div>
    <div className="ced-card"><h4><GuideButton id="m3-lib" />On the timeline <span className="ced-h-note">click = change it</span></h4><Bands id={id} /></div>
    <div className="ced-card"><h4><GuideButton id="m3" />Pose with the 3D view<Q t="Pick ✋ Pose in the 3D view and drag a joint: IK = a hand / foot pulls its arm / leg, FK = the bone turns." /></h4>
      <div className="ced-row"><span>Drag</span><span className="ced-seg m3-ikfk2"><button className={wid.ik ? "on" : ""} data-ik="ik" onClick={() => useM3.setState((s) => ({ wid: { ...s.wid, ik: true } }))}>IK hands / feet</button><button className={!wid.ik ? "on" : ""} data-ik="fk" onClick={() => useM3.setState((s) => ({ wid: { ...s.wid, ik: false } }))}>FK one bone</button></span></div>
      <div className="ced-btns"><button className="m3-copy" onClick={copy}>Copy pose</button><button className="m3-paste" onClick={paste}>Paste pose</button><button className="m3-poseview" onClick={() => { open3DMotion([id]); useM3.setState((s) => ({ v3: { ...s.v3, tool: "pose" } })); }}>✋ Pose in the 3D view</button></div></div>
    <div className={"ced-card m3-rec" + (rec.state ? " on" : "")}><h4><GuideButton id="m3" />Motion record<Q t="The timeline plays from the playhead; drag a bone / hand / foot (canvas or 3D view) and it is keyed on every frame while you hold it. Reduce keeps the fewest keys within about a degree." /></h4>
      <div className="ced-row"><span>Speed</span><span className="ced-seg m3-recrate">{[0.25, 0.5, 1].map((x) => <button key={x} className={rec.rate === x ? "on" : ""} onClick={() => setRec({ rate: x })}>{x}×</button>)}</span></div>
      <Chk cls="m3-countin" on={rec.countIn} set={(v) => setRec({ countIn: v })} label="1 s count-in" />
      <Chk cls="m3-recloop" on={rec.loop} set={(v) => setRec({ loop: v })} label="Loop the range" note="a pass each time round" />
      <Sl cls="m3-reduce" label="Reduce keys" v={rec.reduce} min={0} max={100} fmt={(v) => v + "%"} set={(v) => setRec({ reduce: v })} />
      <div className="ced-btns">{rec.state ? <button className="m3-recstop pri" onClick={stopRecord}>■ Stop {rec.state === "count" ? "(starting…)" : ""}</button> : <button className="m3-rec-btn" onClick={() => { if (!useM3.getState().ids.length) useM3.setState({ ids: [id] }); startRecord(); }}>● Record</button>}</div></div>
  </>;
}
