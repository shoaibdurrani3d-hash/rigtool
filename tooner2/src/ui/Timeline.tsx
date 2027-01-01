// Timeline (A1, After Effects style): the playhead + ruler, transport (start / previous key / play / next key / end), frame / length / fps,
// a row per layer (label colour, solo, shy, in / out bar, a summary of its keys) and, opened, a row per property with its stopwatch (animate on /
// off), current value, add / remove key, previous / next key and its keyframes. Keys: click / Shift+click to select, drag to move, Delete
// removes, F9 easy ease (buttons for linear / ease in / ease out / hold), Ctrl+C / Ctrl+V copy keys and paste them at the playhead (onto
// another selected layer too), Alt+drag drags out copies. Lights, modifiers and FX layer settings have rows too. Graph: the value curve of a property, keys dragged in value + time.
import { headClips, headStrength, headToClip, setHeadStrength } from "../core/headRow";
import { partLabel } from "./partPanel";
import { EM_BY } from "../core/particles";
import { SFX_BY } from "../core/shaderFx";
import { GuideButton } from "./guideView";
import { FEAT_LABEL } from "../core/faceSetup";
import { wm } from "./editorWindows";
import { LIP_P, LIPS, lipIndex, lipStrength, shiftLips, voiceOf } from "../core/lips";
import { durOf, endOf, fadeIn, fclipsOf, removeFClip, setFClip, type FClip } from "../core/faceClips";
import { useFP } from "./facePuppet";
import { applyLib, copyFClip, openFClipLib, pasteFClip, saveFClip, useFCB } from "./fclipLibrary";
import { onDragDrop } from "./dragDrop";
import { FACE_KEYS } from "../core/face";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Id, Scene, SceneNode } from "../core/types";
import { CAMK, ORDER } from "../core/anim";
import { CAM_PROPS } from "../core/camera";
import { CURVE_NAME, MCURVES, STRONG, curveAt, type MCurve } from "../core/curves";
import { FXK, LITK, SCK, WINDK, copyKeys, dupKeys, lightPropsFor, pasteKeys, type KeyClip, MODK, readVal, writeVal, PROPS, FX_DEFAULTS, easeKeys, fxCurve, fxKeys, transitionKeys, transitionOf, getProp, handlesOf, isAnimated, keyFrames, moveKeys, newAnim, removeKeys, scaleKeys, setKey, setProp, toggleTrack, valueAt, type Anim, type FxKind, type Key, type LayerOpt } from "../core/anim";
import { updateNodes } from "../core/doc";
import { modMeta } from "../core/mods";
import { parseKeys } from "../core/ffd";
import { retimeFfdClip } from "../core/ffdScene";
import { fbDef, isBoneChar, springGroups } from "../core/freeBones";
import { audioOf, durationOf, newClipId, peaks, type AudioClip } from "../core/audio";
import { SFX } from "../core/sfx";
import { setCaptions } from "../core/captions";
import { pcmFor, preview } from "./audioPlayer";
import { decodeAsset } from "../render/audioDecode";
import { FX_FIELDS, FX_ICON, fxOf } from "../core/layerfx";
import { useApp } from "./store";
import { convertToPath } from "./motionPilot";
import { rigOf, twoAngles } from "../core/rig";
import { useBones } from "./boneTool";
import { editBand, useM3 } from "./motion3dPanel";
import { backToClip, breakClip, copyClip, mclipLane, mfixLane, mweightLane, MotionClipBar, MotionClipMenus, MultiAnglePop, pasteClip, pickedClip, removeClip, useMC } from "./motionClipUI";
import { mclipsOf, mend } from "../core/motionClips";
import { poseKeys, POSE_P, removePoseKeysAt } from "../core/rigKeys";
import { refName, fingerKeys, fingerProps } from "../core/spriteEls";
import { describeLay } from "../core/layerKeys";
import { spriteSetOf } from "../core/sprites";
import { HF_NAMES } from "../core/rig";
import { BURN_BY } from "../core/fxBurn";
import { boneKeySel, boneOfKey, clipBones, isBoneClip, pasteBoneKeys } from "../core/boneKeys";
import { fbMod, targetOf, useBoneEd } from "./boneEditor";

const S = () => useApp.getState();
type KSel = { id: Id; p: string; f: number };
const LABELS = ["", "#e05050", "#e0a030", "#e0d040", "#50b060", "#40a0e0", "#9070e0", "#d060b0"];
let keyClip: KeyClip[] = [], keyClipAt = 0;      // keyClipAt: when keys were last copied (a facial clip copied later wins Ctrl+V, F8)      // the key clipboard (Ctrl+C / Ctrl+V while the timeline has the focus)
// owner 2026-12-10 (copy bone data from one bone to another): the bone picked on the canvas / Layer Manager in a bone tool
const pickedBone = (): { modId: string; bone: string; name: string } | null => {
  const sc = S().doc.scene; if (!["fbones", "fpose", "spring"].includes(S().tool)) return null; const sel = useBoneEd.getState().sel; if (!sel) return null;
  const m = fbMod(sc, targetOf(sc, S().selection[0])), b = m ? fbDef(m.p).bones.find((q) => q.id === sel) : undefined; return m && b ? { modId: m.id, bone: b.id, name: b.n } : null;
};
const boneName = (sc: Scene, trackId: string, bone: string) => fbDef((sc.mods ?? []).find((m) => MODK + m.id === trackId)?.p ?? {}).bones.find((b) => b.id === bone)?.n ?? "bone";
// rows for things that are not scene nodes: modifiers, lights, FX layer settings (each param: track prop id, label, step, number / colour)
type SRow = { id: Id; name: string; cls: string; ps: { pid: string; label: string; step?: number; kind: "num" | "color" | "bool" | "event" }[] };      // bool = P4 spring on / off (hold keys 1 / 0); event = E6 scene take markers (drag to move, Delete to remove)
// owner 2026-12-09: a click on an FFD / Free bones row selects its object and opens it in Animate (the lattice / bones show again)
function openModRow(rowId: string) {
  if (!rowId.startsWith(MODK)) return; const S0 = useApp.getState(), m = (S0.doc.scene.mods ?? []).find((q) => MODK + q.id === rowId); if (!m || (m.type !== "ffd" && m.type !== "bones")) return;
  const t = m.targets[0]; if (!t || !S0.doc.scene.nodes[t]) return; S0.select([t]);
  if (m.type === "ffd") void import("./ffdEditor").then((q) => q.useFfdEd.setState({ layer: m.id, sel: [] }));
  const tool = m.type === "ffd" ? "ffd" : "fpose"; if (S0.mode !== "animate") { useApp.setState({ mode: "animate", tool }); } else S0.setTool(tool);
}
function specialRows(scene: Scene, mode?: string): SRow[] {
  const ck = scene.anim?.tracks[CAMK], cam: SRow[] = mode === "camera" || (ck && Object.values(ck).some((q) => q.length)) ? [{ id: CAMK, name: "🎥 Camera", cls: "lightrow camrow", ps: CAM_PROPS.map((q) => ({ pid: q.id, label: q.label, step: q.step, kind: "num" as const })) }] : [];      // H3
  const out: SRow[] = (scene.mods ?? []).map((m) => ({ id: MODK + m.id, name: modMeta(m.type).icon + " " + m.name + (m.targets[0] && scene.nodes[m.targets[0]] && (m.type === "ffd" || m.type === "bones") ? " · " + scene.nodes[m.targets[0]].name : ""), cls: "modrow", ps: [...modMeta(m.type).params.filter((q) => !q.options && !q.bool && !q.node).map((q) => ({ pid: "p." + q.k, label: q.label, step: q.step, kind: "num" as const })), ...(m.type === "path" && scene.anim?.tracks[MODK + m.id]?.["p.path"]?.length ? [{ pid: "p.path", label: "On which path (free = none)", kind: "event" as const }] : []), ...boneRows(scene, m)] }));
  for (const l of scene.lights ?? []) out.push({ id: LITK + l.id, name: "💡 " + l.name, cls: "lightrow", ps: lightPropsFor(l).map((q) => ({ pid: q.id, label: q.label, step: q.step, kind: q.kind })) });
  // E6: the scene wind once it is keyed (Motion Pilot › 🌿 Scene, Mouse speed) and the scene take's gust / shake events
  const wk = scene.anim?.tracks[WINDK]; if (wk && Object.values(wk).some((q) => q.length)) out.push({ id: WINDK, name: "🌬 Scene wind", cls: "lightrow", ps: [{ pid: "strength", label: "Wind strength", step: 0.05, kind: "num" }, { pid: "direction", label: "Wind direction", step: 0.1, kind: "num" }, { pid: "gustSpeed", label: "Gust speed", step: 0.05, kind: "num" }] });
  const sk = scene.anim?.tracks[SCK]; if (sk && Object.values(sk).some((q) => q.length)) out.push({ id: SCK, name: "🌿 Scene take", cls: "modrow", ps: [{ pid: "gust", label: "Wind gusts (swipes)", kind: "event" as const }, { pid: "shake", label: "Camera shake", kind: "event" as const }].filter((q) => sk[q.pid]?.length) });
  for (const id of scene.root) { const fx = fxOf(scene.nodes[id]); if (fx) out.push({ id: FXK + id, name: FX_ICON[fx.kind] + " " + scene.nodes[id].name, cls: "fxrow", ps: FX_FIELDS[fx.kind].filter((q) => q.type === "num" || q.type === "color").map((q) => ({ pid: "p." + q.k, label: q.label, step: q.step, kind: q.type === "color" ? "color" as const : "num" as const })) }); }
  return [...cam, ...out];
}
// V6b: a free-bones modifier's keyed bones (turn / length / move), named after the bones
function boneRows(scene: Scene, m: { id: string; type: string; p: Record<string, unknown> }): SRow["ps"] {
  if (m.type !== "bones") return []; const tr = scene.anim?.tracks[MODK + m.id] ?? {}, names = new Map(fbDef(m.p as never).bones.map((b) => [b.id, b.n])), what: Record<string, string> = { r: "turn", s: "length", x: "move x", y: "move y" };
  const spr: SRow["ps"] = springGroups(m.p as never).some((g) => g.bones.length) || tr["p.sprOn"]?.length ? [{ pid: "p.sprOn", label: "🌀 Spring on / off", step: 1, kind: "bool" }] : [];      // P4 (CTA): on / off keys
  return [...spr, ...Object.keys(tr).filter((k) => /^p\.[rsxy]_/.test(k)).sort().map((k) => ({ pid: k, label: `🦴 ${names.get(k.slice(4)) ?? "(deleted bone)"} ${what[k[2]]}`, step: k[2] === "s" ? 0.01 : 0.1, kind: "num" as const }))];
}
export const tl = { sel: [] as KSel[], focus: false, scaling: false, clear: () => {}, selectAll: () => {}, frameAt: (_x: number) => 0 };
// F8: a 📚 Facial Clip Library item dropped on a character's 🎬 Facial Clip row = on that character at that frame
const fcLane = (el: Element | null) => (el?.closest("[data-fclane]") as HTMLElement | null)?.dataset.fclane ?? null;
onDragDrop({
  hover(d, a) { if (d.kind !== "fclip") return null; const id = fcLane(a.el); return id ? `→ on ${S().doc.scene.nodes[id]?.name ?? "it"} at frame ${tl.frameAt(a.x)}` : null; },
  drop(d, a) { if (d.kind !== "fclip") return false; const id = fcLane(a.el); if (!id) return false; applyLib(d.ref, id, tl.frameAt(a.x)); return true; },
});
// the property being worked on: its bone / object lights up on the canvas (a character bone row selects that bone for the Pose tool)
function showOnCanvas(id: Id, p: string) {
  const sc = S().doc.scene, n = sc.nodes[id]; if (!n) return;
  const m = /^rig\.[rfzv]\.(.+)$/.exec(p);
  if (m && rigOf(n)) { useBones.getState().set({ sel: { char: id, bone: m[1] }, multi: [m[1]] }); S().select([id]); return; }
  if (!S().selection.includes(id)) S().select([id]);
}      // shared with the key handler (Delete / F9 act on keys while the timeline has focus)
const anim = (s: Scene): Anim => s.anim ?? newAnim();
const setAnim = (s: Scene, p: Partial<Anim>): Scene => ({ ...s, anim: { ...anim(s), ...p } });
const setLayer = (s: Scene, id: Id, p: Partial<LayerOpt>): Scene => { const A = anim(s), L = { ...(A.layers ?? {}) }; L[id] = { ...(L[id] ?? {}), ...p }; return setAnim(s, { layers: L }); };
const fmt = (v: number | string | undefined, step = 1) => (typeof v === "number" ? (step < 1 ? v.toFixed(2) : v.toFixed(1)) : v ?? "");
type PRow = { id: string; label: string; kind: "num" | "color" | "path" | "order" | "voice" | "lips" | "fclip" | "mclip" | "mweight" | "mfix" | "pkeys" | "laykeys" | "fkeys"; step?: number; group?: string; clip?: string };      // F5: voice = the linked voice clip's wave (view only), lips = the Lips keys (mouth shapes)      // order = P6 layer order keys (hold keys of a group's drawing order)
// a character's rows: view, body, 3D stage, then the bones - the selected bone (Bones tool) and every bone / shape that has keys
function rigProps(s: Scene, n: SceneNode, selBones: string[], allBones: boolean): PRow[] {
  const r = rigOf(n); if (!r) return [];
  const tr = s.anim?.tracks[n.id] ?? {}, two = twoAngles(r), mc = mclipsOf(s, n.id).length ? [{ id: "mclip", label: "🎥 Motion", kind: "mclip" as const, group: "Motion" }, ...(pickedClip(s)?.char === n.id ? [{ id: "mweight", label: "◐ Weight · " + (pickedClip(s)?.name ?? ""), kind: "mweight" as const }] : []), { id: "mfix", label: "✎ Motion layer keys (on top)", kind: "mfix" as const }] : [];      // 3D-4: the motion clips + the fixes on top of them
  const pk = poseKeys(s, n.id).length ? [{ id: "pkeys", label: "🤸 Pose keys", kind: "pkeys" as const, group: mc.length ? undefined : "Motion" }] : [], fh = tr["rig.fh"]?.length ? [{ id: "rig.fh", label: "⇋ Flip Hip", kind: "num" as const, step: 1 }] : [];      // 3D-6: the Motion Key Editor's pose keys (red = all locked) + Flip Hip
  const out: PRow[] = [...mc, ...pk, ...fh, { id: "rig.view", label: "View (turn)", kind: "num", group: "Character" }, ...(tr["rig.pitch"]?.length || r.pitch ? [{ id: "rig.pitch", label: "View (up / down)", kind: "num" as const, step: 0.05 }] : [])];
  if (tr["rig.m3cam"]?.length) out.push({ id: "rig.m3cam", label: "3D camera (projection)", kind: "num" });      // V5.1: the keyable 3D camera of 3D Motion
  out.push({ id: "rig.root.x", label: two ? "Body: to the side" : "Body X", kind: "num" }, { id: "rig.root.y", label: "Body: up / down", kind: "num" });
  if (r.stage?.on) out.push({ id: "rig.stage.x", label: "3D ground X", kind: "num" }, { id: "rig.stage.z", label: "3D ground Z (away)", kind: "num" }, { id: "rig.stage.h", label: "3D facing", kind: "num" });
  // F5: Cartoon Animator's Voice Clip track: Voice (the linked clip's wave) + Lips (mouth-shape keys)
  if (r.fx) { const vl = voiceOf(s, n.id), vc = vl ? audioOf(s).clips.find((c) => c.id === vl.clip) : undefined;
    if (vc) out.push({ id: "voice", label: "🗣 Voice · " + vc.name, kind: "voice", group: "Voice", clip: vc.id });
    out.push({ id: LIP_P, label: "👄 Lips", kind: "lips", step: 1, group: vc ? undefined : "Voice" }); }
  // F6: the Facial Clip row (Face Puppet takes as clips)
  if (fclipsOf(s, n.id).length || headClips(s, n.id).length) out.push({ id: "fclip", label: "🎬 Facial Clip", kind: "fclip", group: "Facial Clip" });
  // F4: Cartoon Animator's head tracks - Head (the 360 turn), Face (expressions), Eye (looking / iris size), Face motion (per-frame T / D)
  if (r.h360 || tr["rig.hx"]?.length) out.push({ id: "rig.hx", label: "Head · turn (left / right)", kind: "num", step: 0.05, group: "Head" }, { id: "rig.hy", label: "Head · up / down", kind: "num", step: 0.05 });
  const fe = (eye: boolean) => Object.keys(tr).filter((k) => k.startsWith("rig.e.") && tr[k].length && k.startsWith("rig.e.iris") === eye).sort();
  const lab = (k: string) => { const rest = k.slice(6), at = rest.indexOf("."); return (FEAT_LABEL[rest.slice(0, at) as keyof typeof FEAT_LABEL] ?? rest.slice(0, at)) + " · " + rest.slice(at + 1); };
  fe(false).forEach((k, i) => out.push({ id: k, label: lab(k), kind: "num", step: 0.05, group: i ? undefined : "Face" }));
  fe(true).forEach((k, i) => out.push({ id: k, label: lab(k), kind: "num", step: 0.05, group: i ? undefined : "Eye" }));
  const XL: Record<string, string> = { x: "move X", y: "move Y", r: "turn", sx: "width", sy: "height" };
  Object.keys(tr).filter((k) => (k.startsWith("rig.k.") || k.startsWith("rig.d.")) && tr[k].length).sort().forEach((k, i) => { const [, t, id, c] = k.split("."); out.push({ id: k, label: (s.nodes[id]?.name ?? "Feature") + (t === "k" ? " · " + (XL[c] ?? c) : " · box point " + c), kind: "num", step: t === "k" && c !== "r" ? 0.05 : 0.01, group: i ? undefined : "Face motion" }); });
  let first = true;
  for (const b of r.bones) {
    const ks = ["rig.r.", "rig.f.", "rig.z.", "rig.v."].filter((k) => tr[k + b.id]?.length);
    const isSel = selBones.includes(b.id); if (!allBones && !isSel && !ks.length) continue;
    const g = first ? "Bones" : undefined; first = false;
    out.push({ id: "rig.r." + b.id, label: b.name + (!two ? " · turn" : !b.parent ? " · tilt (whole body)" : " · side to side"), kind: "num", group: g });
    if (two) out.push({ id: "rig.f." + b.id, label: b.name + " · forward / back", kind: "num" });
    if (ks.includes("rig.z.") || isSel) out.push({ id: "rig.z." + b.id, label: b.name + " · toward front", kind: "num", step: 0.05 });
    if (ks.includes("rig.v.") || isSel) out.push({ id: "rig.v." + b.id, label: b.name + " · own view turn", kind: "num" });
  }
  for (const k of Object.keys(tr)) if (k.startsWith("rig.s.") && tr[k].length) out.push({ id: k, label: (s.nodes[k.slice(6)]?.name ?? "Part") + " · shape", kind: "num", step: 0.05 });
  for (const k of Object.keys(tr)) if (k.startsWith("rig.p.") && tr[k].length && s.nodes[k.slice(6)]) out.push({ id: k, label: "🧩 " + partLabel(s, n.id, k.slice(6)) + " · drawing", kind: "num", step: 1 });      // 3D-7: keys show the drawing's name
  { const TL: Record<string, string> = { x: "move X", y: "move Y", r: "turn", w: "width", h: "length" }, bn = (id: string) => r.bones.find((b) => b.id === id)?.name ?? id; let g = true; const add = (id: string, label: string, step: number) => { out.push({ id, label, kind: "num", step, group: g ? "Parts" : undefined }); g = false; };      // 🧩 a part moved / turned / sized (core/partOps.ts)
    for (const k of Object.keys(tr)) { if (!tr[k].length) continue; const i = k.lastIndexOf("."); if (k.startsWith("rig.t.")) add(k, `🧩 ${s.nodes[k.slice(6, i)]?.name ?? "Part"} · ${TL[k.slice(i + 1)]}`, /[wh]$/.test(k) ? 0.05 : 1); else if (/^rig\.f[dyq]\./.test(k)) add(k, "👟 " + bn(k.slice(7)) + (k[5] === "d" ? " · view" : k[5] === "y" ? " · turned round" : " · toes down"), 1); else if (k.startsWith("rig.sk.")) add(k, "🌀 " + bn(k.slice(7)) + " · spring", 0.05); else if (k.startsWith("rig.bs.")) add(k, bn(k.slice(7)) + " · size", 0.05); else if (k.startsWith("rig.ls.")) add(k, bn(k.slice(7)) + " · length", 0.05); else if (/^rig\.m[xy]\./.test(k)) add(k, `${bn(k.slice(7))} · move ${k[5].toUpperCase()}`, 1); } }
  if (tr["rig.lay"]?.length) out.push({ id: "rig.lay", label: "⧉ Layer keys", kind: "laykeys" });      // 3D-8
  { const seen = new Set<string>(); for (const k of Object.keys(tr)) if (k.startsWith("rig.fc.") && tr[k].length) { const part = k.slice(7, k.lastIndexOf(".")); if (!seen.has(part)) { seen.add(part); const rr = rigOf(n), bn = rr?.bones.find((q) => q.id === rr.parts.find((x) => x.node === part)?.bone)?.name; out.push({ id: "fk:" + part, label: "✋ Fingers · " + (bn ?? s.nodes[part]?.name ?? "Hand"), kind: "fkeys" }); } } }      // 3D-5 a bone hand's finger keys
  for (const k of Object.keys(tr)) if (k.startsWith("rig.hf.") && tr[k].length) out.push({ id: k, label: "✋ Hand facing · " + (s.nodes[k.slice(7)]?.name ?? "Hand"), kind: "num", step: 1 });
  for (const k of Object.keys(tr)) if (k.startsWith("rig.x.") && tr[k].length) out.push({ id: k, label: (s.nodes[k.slice(6)]?.name ?? "Part") + " · flip", kind: "num", step: 1 });
  return out;
}
const propsOf = (n: SceneNode, s?: Scene, selBones: string[] = [], allBones = false): PRow[] => {      // characters: their rows first, then the plain transform rows
  const base: PRow[] = PROPS.filter((p) => getProp(n, p.id) !== undefined), rig = s ? rigProps(s, n, selBones, allBones) : [];
  if (n.kind === "group" && n.children.length > 1 && (isBoneChar(n) || s?.anim?.tracks[n.id]?.[ORDER]?.length)) base.push({ id: ORDER, label: "⧉ Layer order", kind: "order" });      // P6 (CTA Motion Key Editor › Layer)
  const fbc: PRow[] = !rig.length && s && mclipsOf(s, n.id).length ? [{ id: "mclip", label: "🎥 Motion", kind: "mclip", group: "Motion" }] : [];      // 3D-B: a free-bone character's 3D motion clips
  { const tr = s?.anim?.tracks[n.id] ?? {}; for (const k of Object.keys(tr)) if ((k.startsWith("em.") || k.startsWith("sx.") || k.startsWith("bn.")) && tr[k].length) base.push({ id: k, label: fxLabel(k), kind: typeof tr[k][0].v === "string" ? "color" : "num", step: 0.01 }); }      // F1: an effect's animated settings
  return rig.length ? [...rig, ...base.map((p, i) => (i ? p : { ...p, group: "Group transform" }))] : [...fbc, ...base];
};
const fxLabel = (k: string) => "✦ " + (k.startsWith("em.") ? EM_BY.get(k.slice(3))?.label : k.startsWith("bn.") ? "Burns: " + BURN_BY.get(k.slice(3))?.label : SFX_BY.get(k.split(".")[2])?.label);
export const propLabel = (p: string) => p.startsWith("em.") || p.startsWith("sx.") || p.startsWith("bn.") ? fxLabel(p) : PROPS.find((q) => q.id === p)?.label ?? (p.startsWith("face.") ? "Face: " + (FACE_KEYS.find((q) => q[0] === p.slice(5))?.[1] ?? p.slice(5)) : p.replace(/^rig\./, ""));

export function Timeline() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), playing = useApp((s) => s.playing), sel = useApp((s) => s.selection), ghosts = useApp((s) => s.ghosts);
  const bsel = useBones((b) => b.sel), bmulti = useBones((b) => b.multi), [allBones, setAllBones] = useState(false), selBones = bsel ? [...new Set([bsel.bone, ...bmulti])] : [];
  const A = anim(scene), [open, setOpen] = useState<Record<Id, boolean>>({}), [ksel, setKsel] = useState<KSel[]>([]), [graph, setGraph] = useState<{ id: Id; p: string } | null>(null), [graphOn, setGraphOn] = useState(false), [hideShy, setHideShy] = useState(false);
  const lane = useRef<HTMLDivElement>(null), [laneW, setLaneW] = useState(600), body = useRef<HTMLDivElement>(null), [bodyH, setBodyH] = useState(200), left = useRef<HTMLDivElement>(null), [leftH, setLeftH] = useState(0);
  tl.sel = ksel;
  // owner 2026-12-10: a bone row's menu (right-click its name or a key): select / copy / cut / paste here / delete that bone's keys
  const [bm, setBm] = useState<{ x: number; y: number; track: string; bone: string } | null>(null);
  // F8: the right-click menu of a facial clip bar (or of an empty 🎬 row: Paste there)
  const [cm, setCm] = useState<{ x: number; y: number; id: string; char?: Id; f?: number } | null>(null);
  useEffect(() => { if (!cm) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".tl-clipmenu")) setCm(null); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") setCm(null); };
    window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k); }; }, [cm]);
  useEffect(() => { if (!bm) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".tl-bonemenu")) setBm(null); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") setBm(null); };
    window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k, true); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k, true); }; }, [bm]);
  // MP-2: right-click a position key (Position X / Y) > Convert to Path (the selected keys' frames, else every position key)
  const [pathM, setPathM] = useState<{ x: number; y: number; id: Id } | null>(null);
  useEffect(() => { if (!pathM) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".tl-bonemenu")) setPathM(null); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") setPathM(null); };
    window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k, true); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k, true); }; }, [pathM]);
  // Cartoon Animator: right-click a key > Transition Curve = the way from the key before to this key
  const [km, setKm] = useState<{ x: number; y: number; keys: KSel[]; path?: Id } | null>(null);
  useEffect(() => { if (!km) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".tl-keymenu")) setKm(null); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") setKm(null); }; window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k, true); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k, true); }; }, [km]);
  const keyMenu = (e: React.MouseEvent, id: Id, p: string, f: number) => { if (boneOfKey(p) && id.startsWith(MODK)) { boneMenu(e, id, p); return; } e.preventDefault(); e.stopPropagation(); const k = { id, p, f }, keys = isSel(k) ? ksel : [k]; if (!isSel(k)) setKsel([k]); setKm({ x: e.clientX, y: e.clientY, keys, ...((p === "t.x" || p === "t.y") && S().doc.scene.nodes[id] ? { path: id } : {}) }); };
  const boneMenu = (e: React.MouseEvent, track: string, p: string) => { if ((p === "t.x" || p === "t.y") && S().doc.scene.nodes[track]) { e.preventDefault(); e.stopPropagation(); setPathM({ x: e.clientX, y: e.clientY, id: track }); return; } const b = boneOfKey(p); if (!b || !track.startsWith(MODK)) return; e.preventDefault(); e.stopPropagation(); setBm({ x: e.clientX, y: e.clientY, track, bone: b.bone }); };
  tl.clear = () => setKsel([]);
  tl.selectAll = () => { const A0 = S().doc.scene.anim; if (!A0) return; const all: KSel[] = []; for (const id in A0.tracks) for (const p in A0.tracks[id]) for (const k of A0.tracks[id][p]) all.push({ id, p, f: k.f }); setKsel(all); S().say(`${all.length} keys selected - Ctrl+C copies, Delete removes them`); };
  // a whole row (horizontal) / a whole frame column (vertical) of keys with one click
  const rowKeys = (id: Id, p: string, add: boolean) => { const ks = (S().doc.scene.anim?.tracks[id]?.[p] ?? []).map((k) => ({ id, p, f: k.f })); setKsel(add ? [...ksel.filter((q) => !(q.id === id && q.p === p)), ...ks] : ks); tl.focus = true; showOnCanvas(id, p); if (ks.length) S().say(`${ks.length} key${ks.length > 1 ? "s" : ""} of this row selected - Delete removes them, drag one to move them all`); };
  const colKeys = (f: number) => { const A0 = S().doc.scene.anim; if (!A0) return; const ks: KSel[] = []; for (const id in A0.tracks) for (const p in A0.tracks[id]) if (A0.tracks[id][p].some((k) => k.f === f)) ks.push({ id, p, f }); setKsel(ks); if (ks.length) S().say(`${ks.length} key${ks.length > 1 ? "s" : ""} at frame ${f} selected - Delete removes them`); };
  // visible frame range (Ctrl+wheel zooms around the mouse, Shift+wheel pans); null = the whole timeline
  const [vr, setVr] = useState<[number, number] | null>(null), v0 = vr ? vr[0] : 0, v1 = vr ? vr[1] : A.frames;
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null), [scaleInfo, setScaleInfo] = useState<string | null>(null);
  const [fxK, setFxK] = useState<FxKind>("overshoot"), [fxA, setFxA] = useState(1), [fxN, setFxN] = useState(3), [fxD, setFxD] = useState(6);
  useEffect(() => { const el = lane.current, bd = body.current; if (!el || !bd) return; const ro = new ResizeObserver(() => { setLaneW(el.clientWidth); setBodyH(bd.clientHeight); }); const lf = left.current; const ro2 = new ResizeObserver(() => setLeftH(lf?.offsetHeight ?? 0)); if (lf) ro2.observe(lf);
    ro.observe(el); ro.observe(bd); setLaneW(el.clientWidth); setBodyH(bd.clientHeight); return () => { ro.disconnect(); ro2.disconnect(); }; }, []);
  const pxF = Math.max(0.5, (laneW - 16) / Math.max(1, v1 - v0)), X = (f: number) => 8 + (f - v0) * pxF, Fc = (x: number) => (x - 8) / pxF + v0, F = (x: number) => Math.max(0, Math.min(A.frames, Math.round(Fc(x))));
  tl.frameAt = (cx: number) => (lane.current ? F(cx - lane.current.getBoundingClientRect().left) : S().frame);      // F8: the frame under a screen x (a library clip dropped on a 🎬 row)
  // Ctrl+wheel: zoom the time axis around the mouse; Shift+wheel: pan (a native listener: React wheel handlers are passive)
  const view = useRef({ v0, v1, frames: A.frames, pxF }); view.current = { v0, v1, frames: A.frames, pxF };
  useEffect(() => {
    const el = lane.current; if (!el) return;
    const wh = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) return;
      e.preventDefault();
      const { v0, v1, frames, pxF } = view.current, r = el.getBoundingClientRect(), fm = (e.clientX - r.left - 8) / pxF + v0, span = v1 - v0;
      let a = v0, b = v1;
      if (e.shiftKey && !e.ctrlKey) { const d = (e.deltaY || e.deltaX) > 0 ? span * 0.15 : -span * 0.15; a += d; b += d; }
      else { const k = e.deltaY > 0 ? 1.25 : 0.8, ns = Math.max(8, Math.min(frames, span * k)); a = fm - (fm - v0) * (ns / span); b = a + ns; }
      if (a < 0) { b -= a; a = 0; } if (b > frames) { a = Math.max(0, a - (b - frames)); b = frames; }
      setVr(b - a >= frames - 0.5 ? null : [a, b]);
    };
    el.addEventListener("wheel", wh, { passive: false }); return () => el.removeEventListener("wheel", wh);
  }, []);
  // Space = play / pause and S = scale the selected keys, while the timeline has the focus (it wins over the canvas shortcuts)
  useEffect(() => {
    let mx = 0; const pm = (e: PointerEvent) => { mx = e.clientX; }; window.addEventListener("pointermove", pm);
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, k = e.key.toLowerCase();
      if (tl.focus && (e.ctrlKey || e.metaKey) && !e.altKey && k === "a" && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"))) { e.preventDefault(); e.stopImmediatePropagation(); tl.selectAll(); return; }
      const inField = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"), pb = (e.ctrlKey || e.metaKey) && !e.altKey && !inField && (k === "c" || k === "x" || k === "v") ? pickedBone() : null;
      // 3D-4: a picked motion clip: B = Break at the playhead, Delete = remove it, Ctrl+C / X copy / cut it, Ctrl+V pastes a copied clip
      const mcs = useMC.getState(); if (tl.focus && !inField && !e.altKey && !tl.sel.length) { const pc = pickedClip();
        if (pc && !e.ctrlKey && !e.metaKey && k === "b") { e.preventDefault(); e.stopImmediatePropagation(); breakClip(pc); return; }
        if (pc && !e.ctrlKey && !e.metaKey && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); e.stopImmediatePropagation(); removeClip(pc); return; }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && pc && (k === "c" || k === "x")) { e.preventDefault(); e.stopImmediatePropagation(); copyClip(pc, k === "x"); return; }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === "v" && mcs.clip && mcs.clipAt > keyClipAt && (!useFCB.getState().data || mcs.clipAt > useFCB.getState().at)) { e.preventDefault(); e.stopImmediatePropagation(); void pasteClip(pc?.char); return; } }
      // F8: a picked facial clip: Ctrl+C / Ctrl+X copy / cut it; Ctrl+V pastes the clip if it was copied after the last keys
      const fcs = useFP.getState().sel, fcb = useFCB.getState();
      if (tl.focus && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !inField) {
        if ((k === "c" || k === "x") && fcs && !tl.sel.length && fclipsOf(S().doc.scene).some((q) => q.id === fcs)) { e.preventDefault(); e.stopImmediatePropagation(); copyFClip(fcs, k === "x"); if (k === "x") useFP.getState().set({ sel: null }); return; }
        if (k === "v" && fcb.data && fcb.at > keyClipAt) { e.preventDefault(); e.stopImmediatePropagation(); pasteFClip(); return; }
      }
      if (pb && (k === "v" ? isBoneClip(keyClip) : !tl.focus)) {      // a bone picked in a bone tool: its keys are copied / cut, bone keys pasted onto it
        e.preventDefault(); e.stopImmediatePropagation(); const sc0 = S().doc.scene;
        if (k === "v") { const r = pasteBoneKeys(sc0, keyClip, S().frame, pb.modId, pb.bone); if (!r.keys.length) { S().say("Nothing pasted"); return; } S().setScene(r.scene, `Paste ${r.keys.length} bone key(s) onto ${pb.name}`, null, true); setKsel(r.keys); S().setFrame(S().frame); S().say(`Pasted onto ${r.map.map(([, b]) => boneName(r.scene, MODK + pb.modId, b)).join(", ")} at frame ${S().frame}`); return; }
        const sel = boneKeySel(sc0, pb.modId, [pb.bone]); if (!sel.length) { S().say(`${pb.name} has no keys to ${k === "x" ? "cut" : "copy"}`); return; }
        keyClip = copyKeys(sc0, sel); keyClipAt = Date.now(); if (k === "x") { commit(removeKeys(sc0, sel), `Cut ${pb.name}'s keys`); setKsel([]); }
        S().say(`${k === "x" ? "Cut" : "Copied"} ${pb.name}'s ${sel.length} key(s) - pick another bone and Ctrl+V pastes them onto it at the playhead`); return;
      }
      if (tl.focus && (e.ctrlKey || e.metaKey) && !e.altKey && k === "x" && !inField) { if (!tl.sel.length) return; e.preventDefault(); e.stopImmediatePropagation(); keyClip = copyKeys(S().doc.scene, tl.sel); keyClipAt = Date.now(); commit(removeKeys(S().doc.scene, tl.sel), "Cut keys"); setKsel([]); S().say(`Cut ${keyClip.length} key(s) - Ctrl+V pastes them at the playhead${isBoneClip(keyClip) ? " (pick another bone first to move them onto it)" : ""}`); return; }
      if (tl.focus && (e.ctrlKey || e.metaKey) && !e.altKey && (k === "c" || k === "v") && !inField) {
        if (k === "c") { if (!tl.sel.length) return; e.preventDefault(); e.stopImmediatePropagation(); keyClip = copyKeys(S().doc.scene, tl.sel); keyClipAt = Date.now(); S().say(`Copied ${keyClip.length} key(s) - Ctrl+V pastes them at the playhead`); return; }
        if (!keyClip.length) return; e.preventDefault(); e.stopImmediatePropagation();
        const sl = S().selection, r = pasteKeys(S().doc.scene, keyClip, S().frame, sl.length === 1 ? sl[0] : undefined);
        if (!r.keys.length) { S().say("Nothing to paste onto: the selected layer has none of those properties"); return; }
        S().setScene(r.scene, `Paste ${r.keys.length} key(s)`, null, true); setKsel(r.keys); S().setFrame(S().frame); return;
      }
      if (!tl.focus || e.ctrlKey || e.metaKey || e.altKey || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"))) return;
      if (e.code === "Space") { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { ensure(); useApp.setState((s) => ({ playing: !s.playing })); } return; }
      if (e.key.toLowerCase() === "s" && !e.shiftKey && tl.sel.length > 1 && !tl.scaling) { e.preventDefault(); e.stopImmediatePropagation(); startScale(mx); }
    };
    window.addEventListener("keydown", kd, true); return () => { window.removeEventListener("keydown", kd, true); window.removeEventListener("pointermove", pm); };
  }, []);      // eslint-disable-line react-hooks/exhaustive-deps
  // S: move the mouse left / right to squeeze / stretch the selected keys in time from the first one; click or Enter applies, Esc cancels
  function startScale(x0: number) {
    const cur = tl.sel, base = S().doc.scene, pivot = Math.min(...cur.map((k) => k.f)); let fac = 1;
    tl.scaling = true; setScaleInfo("Scale keys ×1.00 · move the mouse, click / Enter = apply, Esc = cancel");
    const mv = (e: PointerEvent) => { fac = Math.max(0.05, Math.round((1 + (e.clientX - x0) / 200) * 100) / 100); S().preview(scaleKeys(base, cur, pivot, fac)); setScaleInfo(`Scale keys ×${fac.toFixed(2)} · click / Enter = apply, Esc = cancel`); };
    const end = (ok: boolean) => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerdown", dn, true); window.removeEventListener("keydown", kd, true); tl.scaling = false; setScaleInfo(null);
      if (ok && fac !== 1) { S().commitFrom(base, "Scale keys"); setKsel(cur.map((k) => ({ ...k, f: Math.max(0, Math.round(pivot + (k.f - pivot) * fac)) }))); S().setFrame(S().frame); } else S().preview(base);
    };
    const dn = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); end(true); };
    const kd = (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); end(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); end(false); } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerdown", dn, true); window.addEventListener("keydown", kd, true);
  }
  const commit = (next: Scene, label: string) => S().setScene(next, label);
  const ensure = () => { if (!S().doc.scene.anim) commit(setAnim(S().doc.scene, {}), "Start the timeline"); };
  // rows: every top-level layer (shy ones hidden on request) + selected nodes inside groups
  // (gradient / light layers from the Depth view show their SETTINGS rows below instead of move / rotate / scale)
  const m3sess = useM3((q) => q.sess), fcSel = useFP((q) => q.sel), mcSel = useMC((q) => q.sel), mcMark = useMC((q) => q.mark);      // F6: the picked facial clip lights up      // V5.1: the 3D Motion band being changed is outlined
  const rows: Id[] = scene.root.filter((id) => scene.nodes[id] && !fxOf(scene.nodes[id]) && !(hideShy && A.layers?.[id]?.shy));
  for (const id of sel) if (!rows.includes(id) && scene.nodes[id] && !fxOf(scene.nodes[id])) rows.push(id);
  const mode0 = useApp((q) => q.mode), specials = specialRows(scene, mode0);
  const clips = audioOf(scene).clips, [, auTick] = useState(0);
  useEffect(() => { const A0 = audioOf(scene); for (const c of A0.clips) if (c.kind === "file" && c.asset && A0.assets?.[c.asset]) void decodeAsset(c.asset, A0.assets[c.asset].data).then(() => auTick((x) => x + 1)); }, [scene.audio]);      // waveforms once files are decoded
  const setClip = (id: string, p: Partial<AudioClip>, label: string) => { const sc0 = S().doc.scene, A0 = audioOf(sc0); S().setScene({ ...sc0, audio: { ...A0, clips: A0.clips.map((q) => (q.id === id ? { ...q, ...p } : q)) } }, "Sound: " + label, "au:" + id + label); };
  const addClip = (p: Partial<AudioClip>) => { const sc0 = S().doc.scene, A0 = audioOf(sc0), c: AudioClip = { id: newClipId(), name: "Sound", kind: "sfx", track: "sfx", at: S().frame, vol: 1, fadeIn: 0, fadeOut: 0, trim: 0, ...p }; commit({ ...sc0, audio: { ...A0, clips: [...A0.clips, c] } }, "Add sound"); preview(S().doc.scene, c.kind === "sfx" ? "sfx:" + c.sfx : "file:" + c.asset); };
  const importAudio = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => { const sc0 = S().doc.scene, A0 = audioOf(sc0), id = "a" + Date.now().toString(36), data = String(r.result);
    const c: AudioClip = { id: newClipId(), name: f.name.replace(/\.[^.]+$/, ""), kind: "file", asset: id, track: /music|song|bgm/i.test(f.name) ? "music" : "voice", at: S().frame, vol: 1, fadeIn: 0, fadeOut: 0, trim: 0 };
    commit({ ...sc0, audio: { ...A0, assets: { ...(A0.assets ?? {}), [id]: { name: f.name, data } }, clips: [...A0.clips, c] } }, "Import sound"); void decodeAsset(id, data).then(() => auTick((x) => x + 1)); }; r.readAsDataURL(f); };
  const dragClip = (e: React.PointerEvent, c: AudioClip) => { e.stopPropagation(); tl.focus = true; const base = S().doc.scene, x0 = e.clientX; let df = 0;
    const mv = (ev: PointerEvent) => { const d = Math.max(-c.at, Math.round((ev.clientX - x0) / pxF)); if (d === df) return; df = d; const A0 = audioOf(base); S().preview(shiftLips({ ...base, audio: { ...A0, clips: A0.clips.map((q) => (q.id === c.id ? { ...q, at: Math.max(0, c.at + df) } : q)) } }, c.id, df)); };      // F5: a character's voice clip carries its Lips keys
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Move sound"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
  // F5: a character's Voice row (its voice clip's wave, where it plays) and the Lips row's double-click (the 👄 window at that frame)
  const voiceLane = (p: PRow, id: Id) => { const c = clips.find((q) => q.id === p.clip); if (!c) return <div key={p.id + id} className="tl-lane tlprop grp" />;
    const pcm = pcmFor(scene, c.kind === "sfx" ? "sfx:" + c.sfx : "file:" + c.asset), full = pcm ? durationOf(pcm) - c.trim : 1, len = Math.max(0.05, Math.min(full, c.len ?? full)), wpx = Math.max(6, len * A.fps * pxF), pk = pcm ? peaks(pcm, Math.max(8, Math.min(240, Math.round(wpx / 3))), c.trim, len) : [];
    return <div key={p.id + id} className="tl-lane tlprop grp voice-lane" onPointerDown={laneDown}><div className="au-bar voice" data-voice={c.id} style={{ left: X(c.at), width: wpx }} title={`${c.name}: the voice, frame ${c.at} (move it on the Audio rows: its Lips keys move along)`}>
      <svg width={wpx} height={16} preserveAspectRatio="none" viewBox={`0 0 ${Math.max(1, pk.length)} 2`}><path d={pk.length ? "M 0 1 " + pk.map((v, i) => `L ${i} ${1 - v} L ${i + 0.5} ${1 + v}`).join(" ") : ""} stroke="#ffd6a0" strokeWidth={0.08} fill="none" /></svg></div></div>; };
  // F6: a character's facial clips (bars: drag = move, right edge = loop, Ctrl + right edge = speed, double-click = the Face Puppet window)
  const dragFClip = (e: React.PointerEvent, c: FClip, mode: "move" | "edge" | "bin" | "bout") => {
    e.stopPropagation(); if (e.button !== 0) return; tl.focus = true; useFP.getState().set({ sel: c.id }); if (mode === "move" && ksel.length) setKsel([]); const base = S().doc.scene, x0 = e.clientX, ctrl = e.ctrlKey || e.metaKey; let df = 0;
    const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; const nd = Math.max(1, durOf(c) + df);
      const p: Partial<FClip> = mode === "bin" ? { blendIn: Math.max(0, Math.min(durOf(c), (c.blendIn ?? 0) + df)) || undefined } : mode === "bout" ? { blendOut: Math.max(0, Math.min(durOf(c), (c.blendOut ?? 0) - df)) || undefined } : mode === "move" ? { at: Math.max(0, c.at + df) } : ctrl ? { speed: Math.max(0.1, Math.min(4, (c.len * (c.loop ?? 1)) / nd)) } : { loop: Math.max(1, Math.round(((nd * (c.speed ?? 1)) / c.len) * 4) / 4) };
      S().preview(setFClip(base, c.id, p)); S().setFrame(S().frame); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, mode === "move" ? "Facial clip: move" : mode === "bin" ? "Facial clip: blend in" : mode === "bout" ? "Facial clip: blend out" : ctrl ? "Facial clip: speed" : "Facial clip: loop"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const cutHead = (id: string) => { const r = headToClip(S().doc.scene, id); if (!r) return; useFP.getState().set({ sel: r.clip.id }); S().setScene(r.scene, "Head of the motion: its own clip"); S().say(`🎬 ${r.clip.name}: a facial clip of its own - drag it, loop it, blend it or delete it; the body stays`); };
  const fclipLane = (id: Id) => { const sel = fcSel;
    return <div key={"fclip" + id} className="tl-lane tlprop grp fclip-lane" data-fclane={id} data-drop="fclip" onPointerDown={laneDown} onContextMenu={(e) => { if (!useFCB.getState().data) return; e.preventDefault(); setCm({ x: e.clientX, y: e.clientY, id: "", char: id, f: F(e.clientX - lane.current!.getBoundingClientRect().left) }); }}>{headClips(scene, id).filter((c) => headStrength(c) > 0 || !fclipsOf(scene, id).some((q) => q.at < mend(c) && q.at + durOf(q) > c.at)).map((c) => { const k = headStrength(c), put = (v: number, l: string) => S().setScene(setHeadStrength(S().doc.scene, c.id, v), l); return <div key={"h" + c.id} className={"fc-bar fc-head" + (k ? "" : " off")} data-headbar={c.id} style={{ left: X(c.at), width: Math.max(10, X(mend(c)) - X(c.at)) }} title={`The head's own turn in the 3D motion "${c.name}" (${Math.round(k * 100)} %). It moves with the body's clip. ✂ or double-click = a facial clip of its own, to move, change or delete without the body`} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={() => cutHead(c.id)}>
        <button data-headoff={c.id} title={k ? "The head stays with the body (off)" : "The head turns as recorded (on)"} onClick={() => put(k ? 0 : 1, k ? "Head of the motion: off" : "Head of the motion: on")}>{k ? "👁" : "🚫"}</button><button data-headcut={c.id} disabled={!k} title="Its own facial clip: cut loose from the body" onClick={() => cutHead(c.id)}>✂</button><span>🎥 Head · {c.name}{k && k !== 1 ? ` ${Math.round(k * 100)} %` : ""}</span></div>; })}{fclipsOf(scene, id).map((c) => { const w = Math.max(10, X(c.at + durOf(c)) - X(c.at)), pass = (c.len / (c.speed ?? 1)) * pxF;
      return <div key={c.id} className={"fc-bar" + (c.id === sel ? " on" : "")} data-fcbar={c.id} style={{ left: X(c.at), width: w }} title={`${c.name}: frames ${c.at} - ${c.at + durOf(c)} · speed ${Math.round((c.speed ?? 1) * 100)} % · loops ${c.loop ?? 1} (drag = move, right edge = loop, Ctrl + edge = speed, double-click = Face Puppet)`}
        onPointerDown={(e) => dragFClip(e, c, "move")} onDoubleClick={() => { useFP.getState().set({ sel: c.id }); S().setTool("fpup"); }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); tl.focus = true; useFP.getState().set({ sel: c.id }); setCm({ x: e.clientX, y: e.clientY, id: c.id }); }}>
        {(() => { const all = fclipsOf(scene), fi = fadeIn(all, all.indexOf(c)), fo = Math.min(c.blendOut ?? 0, durOf(c)); return <>
          {fi > 0 ? <i className="fc-ramp in" style={{ width: fi * pxF }} /> : null}{fo > 0 ? <i className="fc-ramp out" style={{ width: fo * pxF }} /> : null}
          <b className="fc-bh in" data-fcbin={c.id} style={{ left: Math.max(0, fi * pxF - 4) }} title={`Blend in: ${fi} frames - drag`} onPointerDown={(e) => dragFClip(e, c, "bin")} />
          <b className="fc-bh out" data-fcbout={c.id} style={{ right: Math.max(6, fo * pxF - 4) }} title={`Blend out: ${fo} frames - drag`} onPointerDown={(e) => dragFClip(e, c, "bout")} /></>; })()}
        <span>🎬 {c.name}</span>{Array.from({ length: Math.max(0, Math.ceil((c.loop ?? 1)) - 1) }, (_, k) => <i key={k} className="fc-loop" style={{ left: (k + 1) * pass }} />)}
        <b className="fc-edge" data-fcedge={c.id} onPointerDown={(e) => dragFClip(e, c, "edge")} /></div>; })}</div>; };
  const openLips = (id: Id, clientX?: number) => { if (clientX !== undefined && lane.current) S().setFrame(F(clientX - lane.current.getBoundingClientRect().left)); S().select([id]); wm.open("lips"); };
  const isSel = (k: KSel) => ksel.some((q) => q.id === k.id && q.p === k.p && q.f === k.f);
  const pickKey = (k: KSel, add: boolean) => { showOnCanvas(k.id, k.p); pickKey0(k, add); };
  const pickKey0 = (k: KSel, add: boolean) => setKsel(add ? (isSel(k) ? ksel.filter((q) => !(q.id === k.id && q.p === k.p && q.f === k.f)) : [...ksel, k]) : isSel(k) ? ksel : [k]);
  // drag selected keys sideways (one undo step)
  const dragKeys = (e: React.PointerEvent, k: KSel) => {
    e.stopPropagation(); tl.focus = true;
    const add = e.shiftKey, cur = add || isSel(k) ? (isSel(k) ? ksel : [...ksel, k]) : [k]; setKsel(cur);
    const base = S().doc.scene, x0 = e.clientX, dup = e.altKey; let df = 0;      // Alt+drag = drag out copies of the keys (the originals stay)
    const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(dup ? dupKeys(base, cur, df) : moveKeys(base, cur, df)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) { S().commitFrom(base, dup ? "Duplicate keys" : "Move keys"); setKsel(cur.map((q) => ({ ...q, f: Math.max(0, q.f + df) }))); S().setFrame(S().frame); } else if (!add) setKsel([k]); };      // a click (no drag) on a key of a bigger selection selects just that key
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const scrub = (e: React.PointerEvent) => {      // drag = move the playhead; a click (no drag) also selects every key in that frame column
    tl.focus = true; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), go = (cx: number) => S().setFrame(F(cx - r.left)), x0 = e.clientX; let moved = false;
    go(e.clientX); const mv = (ev: PointerEvent) => { if (Math.abs(ev.clientX - x0) > 3) moved = true; go(ev.clientX); }, up = (ev: PointerEvent) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (!moved) colKeys(F(ev.clientX - r.left)); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  // drag on empty lane space = box-select keys (Shift adds); a plain click = move the playhead there and clear the key selection
  // CTA's FFD Clip track: a layer's keys as one bar (first -> last key): drag = move it, drag its end = its speed, double-click = edit it
  // in the FFD Editor. The keys stay the orange diamonds (CTA's FFD Layer Key track) on top of it.
  const ffdBar = (id: string, name: string, fs: number[], kind: "clip" | "keys") => { if (fs.length < 2) return null; const a = fs[0], b = fs[fs.length - 1];
    const drag = (e: React.PointerEvent, end: boolean) => { e.stopPropagation(); tl.focus = true; const base = S().doc.scene, x0 = e.clientX; let df = 0;
      const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(end ? retimeFfdClip(base, id, a, Math.max(a + 1, b + d)) : retimeFfdClip(base, id, Math.max(0, a + d), Math.max(0, a + d) + b - a)); };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, end ? "FFD clip speed" : "Move FFD clip"); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
    return [<span key="bar" className={"ffd-clipbar " + kind} data-ffdclip={id} style={{ left: X(a), width: Math.max(8, X(b) - X(a)) }} title={`${name}: frames ${a} - ${b} - drag to move, drag the end to change its speed, double-click to edit it in the FFD Editor`}
      onPointerDown={(e) => drag(e, false)} onDoubleClick={() => openModRow(MODK + id)}><i>{name}</i></span>,
      <span key="barend" className="ffd-clipend" style={{ left: X(b) - 3 }} title="Drag: the clip's speed (its last key)" onPointerDown={(e) => drag(e, true)} />]; };
  const laneDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; tl.focus = true; if (useFP.getState().sel) useFP.getState().set({ sel: null }); if (useMC.getState().sel) useMC.setState({ sel: null });      // a click on an empty spot drops the picked facial clip (Ctrl+C copies keys again)
    const r = lane.current!.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top, add = e.shiftKey, before = add ? ksel : [];
    let moved = false;
    const mv = (ev: PointerEvent) => {
      const x1 = ev.clientX - r.left, y1 = ev.clientY - r.top; if (!moved && Math.hypot(x1 - x0, y1 - y0) < 4) return; moved = true;
      const bx = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) }; setBox(bx);
      const hit: KSel[] = [];
      lane.current!.querySelectorAll<HTMLElement>(".kf[data-kf]").forEach((el) => { const q = el.getBoundingClientRect(), cx = q.left + q.width / 2 - r.left, cy = q.top + q.height / 2 - r.top; if (cx >= bx.x0 && cx <= bx.x1 && cy >= bx.y0 && cy <= bx.y1) { const [id, p, f] = el.dataset.kf!.split("|"); hit.push({ id, p, f: +f }); } });
      setKsel([...before.filter((k) => !hit.some((h) => h.id === k.id && h.p === k.p && h.f === k.f)), ...hit]);
    };
    const up = (ev: PointerEvent) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setBox(null); if (!moved) { if (!add) setKsel([]); S().setFrame(F(ev.clientX - r.left)); } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const applyFx = (k: FxKind | "none") => {
    if (!ksel.length) { S().say("Select keyframes first (click a diamond, drag a box, Shift for more)"); return; }
    commit(fxKeys(S().doc.scene, ksel, k === "none" ? null : { k, a: fxA, n: fxN, d: fxD }), k === "none" ? "Remove easing preset" : "Easing preset: " + k);
  };
  const jump = (dir: -1 | 1) => { const ks = keyFrames(scene, sel.length === 1 ? sel[0] : undefined), f = dir < 0 ? [...ks].reverse().find((q) => q < frame) : ks.find((q) => q > frame); if (f !== undefined) S().setFrame(f); };
  const ease = (how: "linear" | "ease" | "in" | "out" | "hold") => { if (!ksel.length) { S().say("Select keyframes first (click a diamond, Shift+click for more)"); return; } commit(easeKeys(S().doc.scene, ksel, how), "Key easing: " + how); };
  const ticks: number[] = []; { const step = [1, 2, 5, 10, 12, 24, 48, 60, 120, 240].find((s) => s * pxF >= 46) ?? 480; for (let f = Math.ceil(v0 / step) * step; f <= v1; f += step) ticks.push(f); }
  const frozen = useRef(scene); if (!playing) frozen.current = scene; const sceneL = playing ? frozen.current : scene, frameNow = playing ? -1 : frame;
  const diamond = (k: Key, id: Id, p: string) => { const ks = { id, p, f: k.f }, shape = k.o === "hold" ? "hold" : k.fx ? "fxk" : k.ho || k.hi ? "bez" : k.i === "ease" || k.o === "ease" ? "ease" : "lin";
    return <span key={p + k.f} className={"kf " + shape + (isSel(ks) ? " sel" : "") + (k.f === frameNow ? " now" : "") + (p === "p.sprOn" && k.v === 0 ? " off" : "")} data-kf={`${id}|${p}|${k.f}`} style={{ left: X(k.f) }} title={`frame ${k.f}: ${fmt(k.v, 0.01)} (${k.fx ? (k.fx.k === "tc" ? "to the next key: " + (CURVE_NAME[k.fx.c ?? "smooth"] ?? "") : k.fx.k) : shape === "lin" ? "linear" : shape}) · right-click: Transition Curve`} onPointerDown={(e) => { if (e.button !== 0) return; pickKey(ks, e.shiftKey); dragKeys(e, ks); }} onContextMenu={(e) => keyMenu(e, id, p, k.f)} onDoubleClick={() => S().setFrame(k.f)} />; };
  // owner 2026-12-07 "the timeline lag": the key rows are drawn once and kept while playing (the playhead moves alone); they redraw
  // when the keys, rows, zoom or selection change, or when it stops
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // 3D-6 🤸 Pose keys: one diamond per frame with pose keys (red = every hand / foot locked, an arrow to the next red key = a straight path)
  const pkeysLane = (id: Id) => <div key={"pk" + id} className="tl-lane tlprop pkeys-lane" data-pklane={id} onPointerDown={laneDown}>
    {poseKeys(sceneL, id).map((k) => <span key={k.f}>{k.arrow !== null ? <i className="pk-arrow" style={{ left: X(k.f) + 5, width: Math.max(0, X(k.arrow) - X(k.f) - 10) }} /> : null}
      <span className={"kf pk " + (k.red ? "red" : "grey") + (k.f === frameNow ? " now" : "")} data-pk={k.f} style={{ left: X(k.f) }} title={`frame ${k.f}: pose key - ${k.red ? "every hand / foot locked (straight to the next red key)" : "one or more unlocked (they swing in an arc)"}`}
        onPointerDown={(e) => { e.stopPropagation(); if (e.button !== 0) return; tl.focus = true; const base = S().doc.scene, x0 = e.clientX, sel = Object.entries(base.anim?.tracks[id] ?? {}).filter(([p, ks]) => POSE_P.some((q) => p === q || p.startsWith(q)) && ks.some((q) => q.f === k.f)).map(([p]) => ({ id, p, f: k.f })); let df = 0;
          const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(moveKeys(base, sel, df)); S().setFrame(S().frame); };
          const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Move pose key"); else S().setFrame(k.f); };
          window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); commit(removePoseKeysAt(S().doc.scene, id, k.f), "Delete pose key"); S().say(`Pose key at frame ${k.f} deleted (one undo brings it back)`); }} /></span>)}</div>;
  // 3D-8 ⧉ Layer keys: what each key does, by name
  const layLane = (id: Id) => <div key={"ly" + id} className="tl-lane tlprop" data-laylane={id} onPointerDown={laneDown}>
    {(A.tracks[id]?.["rig.lay"] ?? []).map((k) => { const t = describeLay(sceneL, String(k.v ?? "")); return <span key={k.f}><span className={"kf pk " + (k.v ? "red" : "grey") + (k.f === frameNow ? " now" : "")} data-laykf={k.f} style={{ left: X(k.f) }} title={`frame ${k.f}: ${t}`}
      onPointerDown={(e) => { e.stopPropagation(); if (e.button !== 0) return; tl.focus = true; const base = S().doc.scene, x0 = e.clientX, sel = [{ id, p: "rig.lay", f: k.f }]; let df = 0;
        const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(moveKeys(base, sel, df)); S().setFrame(S().frame); };
        const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Move layer key"); else S().setFrame(k.f); };
        window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); commit(removeKeys(S().doc.scene, [{ id, p: "rig.lay", f: k.f }]), "Delete layer key"); }} /><span className={"spk-pill" + (k.v ? "" : " a")} style={{ left: X(k.f) + 7 }}>{k.v ? t : "↺ Release"}</span></span>; })}</div>;
  // 3D-5 ✋ Fingers: one pill per keyed frame, named by its nearest gesture
  const fkLane = (id: Id, part: Id) => <div key={"fk" + id + part} className="tl-lane tlprop" data-fklane={part} onPointerDown={laneDown}>
    {fingerKeys(sceneL, id, part).map((k) => { const sel = fingerProps(part).map((q) => ({ id, p: q, f: k.f })).filter((q) => (A.tracks[id]?.[q.p] ?? []).some((x) => x.f === k.f)); return <span key={k.f}><span className={"kf pk red" + (k.f === frameNow ? " now" : "")} data-fkkf={k.f} style={{ left: X(k.f) }} title={`frame ${k.f}: fingers ${k.name} (blends to the next key) - click = go there, drag = move, right-click = delete`}
      onPointerDown={(e) => { e.stopPropagation(); if (e.button !== 0) return; tl.focus = true; const base = S().doc.scene, x0 = e.clientX; let df = 0;
        const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(moveKeys(base, sel, df)); S().setFrame(S().frame); };
        const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Move finger key"); else S().setFrame(k.f); };
        window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); commit(removeKeys(S().doc.scene, sel), "Delete finger key"); }} /><span className="spk-pill" style={{ left: X(k.f) + 7 }}>{k.name}</span></span>; })}</div>;
  const mctx = { X, pxF, scene: sceneL, laneDown, frameAt: (cx: number) => (lane.current ? F(cx - lane.current.getBoundingClientRect().left) : S().frame) };      // 3D-4
  const lanes = useMemo(() => rows.map((id) => { const n = sceneL.nodes[id], lo = A.layers?.[id] ?? {}, o = open[id] ?? !!rigOf(n), all = keyFrames(sceneL, id);
            return <div key={id} className="tl-lanes">
              <div className="tl-lane layer" onPointerDown={laneDown}>
                <span className="bar" style={{ left: X(lo.inF ?? 0), width: Math.max(4, X(lo.outF ?? A.frames) - X(lo.inF ?? 0)), background: lo.label ? lo.label + "55" : undefined }}>
                  <span className="in" title="In point: drag" onPointerDown={(e) => dragEdge(e, id, "inF")} /><span className="out" title="Out point: drag" onPointerDown={(e) => dragEdge(e, id, "outF")} />
                </span>
                {all.map((f) => <span key={f} className={"kf sum" + (f === frameNow ? " now" : "")} style={{ left: X(f) }} />)}
                {(rigOf(n)?.m3?.bands ?? []).map((b) => <span key={b.id} className={"m3-band" + (m3sess?.band === b.id ? " on" : "")} data-band={b.id} style={{ left: X(b.start), width: Math.max(14, X(b.end) - X(b.start)) }} title={`🎥 ${b.name}: frames ${b.start} - ${b.end}, projection ${Math.round(b.o.proj)}° - click to change it in 3D Motion`} onPointerDown={(e) => { e.stopPropagation(); void editBand(id, b.id); }}>🎥 {b.name} · {Math.round(b.o.proj)}°</span>)}
              </div>
              {o ? propsOf(n, sceneL, bsel?.char === id ? selBones : [], allBones).map((p) => p.kind === "voice" ? voiceLane(p, id) : p.kind === "fclip" ? fclipLane(id) : p.kind === "mclip" ? mclipLane(id, mctx, mcSel) : p.kind === "pkeys" ? pkeysLane(id) : p.kind === "laykeys" ? layLane(id) : p.kind === "fkeys" ? fkLane(id, p.id.slice(3)) : p.kind === "mfix" ? mfixLane(id, mctx, frameNow) : p.kind === "mweight" ? mweightLane(id, mctx) : <div key={p.id} className={"tl-lane tlprop" + (p.group ? " grp" : "") + (p.kind === "lips" ? " lips-lane" : "")} onPointerDown={laneDown} onDoubleClick={p.kind === "lips" ? (e) => openLips(id, e.clientX) : undefined}>{(() => { let lastX = -1e9; return (A.tracks[id]?.[p.id] ?? []).map((k) => { if (p.kind !== "lips") { if (!/^rig\.(p|hf)\./.test(p.id)) return diamond(k, id, p.id); const v = Math.round(Number(k.v)), nm = p.id.startsWith("rig.p.") ? (v ? refName(spriteSetOf(sceneL.nodes[p.id.slice(6)])?.list[v - 1]) : "A") : HF_NAMES[v] || "off";      // 3D-7 the drawing / facing by name
                    return <span key={"s" + k.f}>{diamond(k, id, p.id)}<span className={"spk-pill" + (nm === "A" || nm === "off" ? " a" : "")} style={{ left: X(k.f) + 7 }}>{nm}</span></span>; } const nm = LIPS[lipIndex(Number(k.v))] ?? "", ps = lipStrength(Number(k.v)), t = (nm === "CDGKNRSTXYZ" ? "CDGK" : nm) + (ps !== 100 && nm !== "None" ? ` ${ps}%` : ""), x = X(k.f), room = x - lastX >= t.length * 6 + 10; if (room) lastX = x;
                return <span key={"l" + k.f} title={nm + (ps !== 100 && nm !== "None" ? ` · strength ${ps} %` : "")}>{diamond(k, id, p.id)}{room ? <b className="lip-lbl" style={{ left: x + 7 }}>{t}</b> : null}</span>; }); })()}</div>) : null}
            </div>; }), [A, rows.join(","), open, ksel, v0, v1, pxF, sceneL, frameNow, m3sess, bsel, bmulti, allBones, fcSel, mcSel, mcMark]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const specLanes = useMemo(() => specials.map((sr) => { const id = sr.id, o = open[id] ?? (id === CAMK && mode0 === "camera");
            return <div key={id} className={"tl-lanes" + (id === CAMK ? " camfirst" : "")}>
              <div className="tl-lane layer" onPointerDown={laneDown}>{keyFrames(sceneL, id).map((f) => <span key={f} className={"kf sum" + (f === frameNow ? " now" : "")} style={{ left: X(f) }} />)}
                {(() => { const m = (sceneL.mods ?? []).find((q) => MODK + q.id === id); return m?.type === "ffd" ? [...(ffdBar(m.id, m.name, parseKeys(m.p.keys).map((k) => k.f), m.p.clip ? "clip" : "keys") ?? []), ...parseKeys(m.p.keys).map((k) => <span key={"ffd" + k.f} className={"kf ffdk" + (k.f === frameNow ? " now" : "")} data-ffdk={k.f} style={{ left: X(k.f) }} title={`FFD key at ${k.f} (${k.c ?? "smooth"}) - click to go there; edit in Animate > FFD`} onPointerDown={(e) => { e.stopPropagation(); S().setFrame(k.f); }} />)] : null; })()}</div>
              {o ? sr.ps.map((pp) => <div key={pp.pid} className="tl-lane tlprop" onPointerDown={laneDown}>{(A.tracks[id]?.[pp.pid] ?? []).map((k) => diamond(k, id, pp.pid))}</div>) : null}
            </div>; }), [A, specials.map((q) => q.id + q.ps.length).join(","), open, ksel, v0, v1, pxF, sceneL.mods, frameNow, mode0]);
  return (
    <div className="t2-timeline" onPointerDown={() => { tl.focus = true; }}>
      <div className="tl-head">
        <GuideButton id="timeline" /><b>Timeline</b>
        <MotionClipBar />
        <button title="Go to start" onClick={() => S().setFrame(0)}>⏮</button>
        <button className="tl-prevkey" title="Previous keyframe (Shift+,)" onClick={() => jump(-1)}>◀◆</button>
        <button className={"tl-play" + (playing ? " on" : "")} title="Play / pause (K)" onClick={() => { ensure(); useApp.setState({ playing: !playing }); }}>{playing ? "⏸" : "▶"}</button>
        <button className="tl-nextkey" title="Next keyframe (Shift+.)" onClick={() => jump(1)}>◆▶</button>
        <button title="Go to end" onClick={() => S().setFrame(A.frames)}>⏭</button>
        <label className="tl-num">frame <input type="number" className="tl-frame" min={0} max={A.frames} value={frame} onChange={(e) => S().setFrame(+e.target.value || 0)} /></label>
        <label className="tl-num">of <input type="number" className="tl-frames" min={1} max={100000} value={A.frames} onChange={(e) => commit(setAnim(S().doc.scene, { frames: Math.max(1, +e.target.value || 1) }), "Timeline length")} /></label>
        <label className="tl-num">fps <select className="tl-fps" value={A.fps} onChange={(e) => commit(setAnim(S().doc.scene, { fps: +e.target.value }), "Frame rate")}>{[8, 12, 15, 24, 25, 30, 48, 50, 60].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
        <span className="dim tl-time">{(frame / A.fps).toFixed(2)} s</span>
        <span className="tl-ease">Keys: {([["linear", "Linear"], ["ease", "Easy ease (F9)"], ["in", "Ease in"], ["out", "Ease out"], ["hold", "Hold"]] as const).map(([h, l]) => <button key={h} data-ease={h} title={l} onClick={() => ease(h)}>{l.replace(" (F9)", "")}</button>)}
          <button className="tl-delkeys" title="Delete the selected keys (Delete)" onClick={() => { if (ksel.length) { commit(removeKeys(S().doc.scene, ksel), "Delete keys"); setKsel([]); } }}>🗑</button></span>
        <span className="tl-fx" title="Easing preset for the motion from each selected key to the next one">
          <select className="tl-fxk" value={fxK} onChange={(e) => { const k = e.target.value as FxKind; setFxK(k); setFxA(FX_DEFAULTS[k].a); setFxN(FX_DEFAULTS[k].n); setFxD(FX_DEFAULTS[k].d); }}>{(["overshoot", "elastic", "bounce", "anticipate", "smooth"] as FxKind[]).map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select>
          <FxPreview k={fxK} a={fxA} n={fxN} d={fxD} />
          <label title={fxK === "bounce" ? "Bounciness (0..1)" : "Amount"}>{fxK === "bounce" ? "bnc" : "amt"}<input type="number" className="tl-fxa" step={0.1} min={0} value={fxA} onChange={(e) => setFxA(+e.target.value)} /></label>
          {fxK === "elastic" || fxK === "bounce" ? <label title={fxK === "bounce" ? "Number of bounces" : "Wobbles"}>n<input type="number" className="tl-fxn" min={1} max={12} value={fxN} onChange={(e) => setFxN(Math.max(1, Math.round(+e.target.value)))} /></label> : null}
          {fxK === "elastic" ? <label title="Decay (how fast the wobble dies)">decay<input type="number" className="tl-fxd" step={0.5} min={0} value={fxD} onChange={(e) => setFxD(+e.target.value)} /></label> : null}
          <button className="tl-fxapply" onClick={() => applyFx(fxK)}>Apply</button>
          <button className="tl-tcopen" title="Transition Curve (Cartoon Animator): how the selected keys are reached from the key before - Accelerate, Damping, End in a Bounce… 15 curves. Also: right-click a key" onClick={(e) => { if (!ksel.length) { S().say("Select keyframes first (click a diamond), or right-click a key"); return; } const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setKm({ x: r.left, y: r.bottom + 4, keys: ksel }); }}>⌇ Curve…</button>
        </span>
        <span className="tl-ghost" title="Ghost frames (onion skin): the animated layers (or the selection) a few frames before / after, while paused">
          <label className="prop chk"><input type="checkbox" className="tl-ghost-on" checked={ghosts.on} onChange={(e) => useApp.setState({ ghosts: { ...ghosts, on: e.target.checked } })} /><span>👻 Ghosts</span></label>
          {ghosts.on ? <>
            <label title="Frames before">◀<input type="number" className="tl-ghost-b" min={0} max={10} value={ghosts.before} onChange={(e) => useApp.setState({ ghosts: { ...ghosts, before: Math.max(0, Math.min(10, Math.round(+e.target.value))) } })} /></label>
            <label title="Frames after">▶<input type="number" className="tl-ghost-a" min={0} max={10} value={ghosts.after} onChange={(e) => useApp.setState({ ghosts: { ...ghosts, after: Math.max(0, Math.min(10, Math.round(+e.target.value))) } })} /></label>
            <label title="Every N frames">step<input type="number" className="tl-ghost-s" min={1} max={24} value={ghosts.step} onChange={(e) => useApp.setState({ ghosts: { ...ghosts, step: Math.max(1, Math.round(+e.target.value)) } })} /></label>
            <label title="Opacity of the nearest ghost">α<input type="number" className="tl-ghost-al" min={0.05} max={1} step={0.05} value={ghosts.alpha} onChange={(e) => useApp.setState({ ghosts: { ...ghosts, alpha: Math.max(0.05, Math.min(1, +e.target.value)) } })} /></label>
          </> : null}
        </span>
        <span className="tl-mb" title="Motion blur (layers with ◎ on): shutter angle (180 = film look) and samples (more = smoother, slower)">◎ <input type="number" className="tl-mb-sh" min={0} max={720} step={30} value={A.mb?.shutter ?? 180} onChange={(e) => commit(setAnim(S().doc.scene, { mb: { shutter: Math.max(0, +e.target.value), samples: A.mb?.samples ?? 8 } }), "Motion blur shutter")} />°
          <input type="number" className="tl-mb-n" min={2} max={32} value={A.mb?.samples ?? 8} onChange={(e) => commit(setAnim(S().doc.scene, { mb: { shutter: A.mb?.shutter ?? 180, samples: Math.max(2, Math.min(32, Math.round(+e.target.value))) } }), "Motion blur samples")} /></span>
        <label className="prop chk tl-allbones" title="Characters: a row for every bone (else the selected bone and the keyed ones)"><input type="checkbox" checked={allBones} onChange={(e) => setAllBones(e.target.checked)} /><span>All bones</span></label>
        <label className="prop chk tl-shy"><input type="checkbox" checked={hideShy} onChange={(e) => setHideShy(e.target.checked)} /><span>Hide shy</span></label>
        <button className={"tl-graph" + (graphOn ? " on" : "")} title="Graph editor: the value curve of a property (click a property name first)" onClick={() => setGraphOn(!graphOn)}>📈 Graph</button>
        <button className="tl-close" title="Close the timeline (Shift+T)" onClick={() => useApp.setState({ timeline: false })}>×</button>
      </div>
      {scaleInfo ? <div className="tl-scaleinfo">{scaleInfo}</div> : null}
      {vr ? <div className="tl-zoominfo">frames {Math.round(v0)}–{Math.round(v1)} · Ctrl+wheel zoom, Shift+wheel pan <button onClick={() => setVr(null)}>Fit</button></div> : null}
      <div className="tl-body" ref={body}>
        <div className="tl-left" ref={left}>
          <div className="tl-ruler-l" />
          {rows.map((id) => { const n = scene.nodes[id], lo = A.layers?.[id] ?? {}, o = open[id] ?? !!rigOf(n), anyKeys = !!A.tracks[id];
            return <div key={id} className="tl-layer" data-layer={id}>
              <div className={"tl-row layer" + (sel.includes(id) ? " sel" : "")} onClick={(e) => S().select([id], e.shiftKey ? "add" : "set")}>
                <button className="tw" onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [id]: !o }); }}>{o ? "▾" : "▸"}</button>
                <button className="lbl" title="Label colour (click to change)" style={{ background: lo.label || "transparent" }} onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { label: LABELS[(LABELS.indexOf(lo.label ?? "") + 1) % LABELS.length] || undefined }), "Label colour"); }} />
                <button className={"solo" + (lo.solo ? " on" : "")} title="Solo: show only soloed layers" onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { solo: !lo.solo }), "Solo"); }}>◐</button>
                <button className={"shy" + (lo.shy ? " on" : "")} title="Shy: hide this row with Hide shy" onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { shy: !lo.shy }), "Shy"); }}>☺</button>
                <button className={"mb" + (lo.mb ? " on" : "")} title="Motion blur for this layer (shutter / samples in the bar above)" onClick={(e) => { e.stopPropagation(); ensure(); commit(setLayer(S().doc.scene, id, { mb: !lo.mb }), "Motion blur"); }}>◎</button>
                <span className="nm">{n.name}{anyKeys ? " ◆" : ""}</span>
              </div>
              {o ? propsOf(n, scene, bsel?.char === id ? selBones : [], allBones).map((p) => { const on = isAnimated(scene, id, p.id), v = getProp(n, p.id), keys = A.tracks[id]?.[p.id] ?? [], at = keys.some((k) => k.f === frame);
                if (p.kind === "fkeys") return <div key={p.id} className="tl-row tlprop" data-prop={`${id}|${p.id}`}><span className="pl" title="Finger keys of a bone hand : each key names its gesture; the hand blends between keys. Click = go there, drag = move, right-click = delete">{p.label}</span></div>;
                if (p.kind === "laykeys") return <div key={p.id} className="tl-row tlprop" data-prop={`${id}|rig.lay`}><span className="pl" title="Layer keys (🧩 Part › Order): from each key the parts named on it are drawn there, until the next key; Release = auto. Click = go there, drag = move, right-click = delete">{p.label}</span></div>;
                if (p.kind === "pkeys") return <div key={p.id} className="tl-row tlprop pkeys-row" data-prop={`${id}|pkeys`} data-group={p.group}><span className="pl" title="Every pose key of this character (bones, body, locks). Red = every hand / foot locked there: they go in a straight line to the next red key. Grey = one or more unlocked. Click = go there, drag = move the whole key, right-click = delete it">{p.label}</span></div>;
                if (p.kind === "mclip") return <div key={p.id} className="tl-row tlprop grp mclip-row" data-prop={`${id}|mclip`} data-group={p.group}><span className="pl" title="The Motion layer: every motion is a clip (library animations and poses, 3D motions, Motion Pilot takes). Overlapping clips stack in lanes and blend. Drag = move, right edge = loop / speed, left edge = trim, gold dot = Blend in, double-click = Import 3D Motion, right-click = menu">{p.label}</span></div>;
                if (p.kind === "mweight") return <div key={p.id} className="tl-row tlprop mweight-row" data-prop={`${id}|mweight`}><span className="pl" title="How much the picked clip shows at each frame (its fades, weight, weight keys) - Phase 0.6">{p.label}</span></div>;
                if (p.kind === "mfix") return <div key={p.id} className="tl-row tlprop mfix-row" data-prop={`${id}|mfix`}><span className="pl" title="Pose the character while a clip plays: the change rides on top of the clip (red key) until a grey 'back to the clip' key">{p.label}</span><button className="addk" title="Back to the clip at the playhead (a grey key)" onClick={() => backToClip(id)}>↺</button></div>;
                if (p.kind === "fclip") return <div key={p.id} className="tl-row tlprop grp" data-prop={`${id}|fclip`} data-group={p.group}><span className="pl" title="Face Puppet takes as clips: drag = move, drag the right edge = loop, Ctrl + drag the edge = speed, double-click = the Face Puppet window">{p.label}</span></div>;
                if (p.kind === "voice") return <div key={p.id} className="tl-row tlprop grp" data-prop={`${id}|voice`} data-group={p.group}><span className="pl" title="The character's voice clip (view only: move it on the Audio rows below; its Lips keys move with it)">{p.label}</span></div>;
                return <div key={p.id} className={"tl-row tlprop" + (p.group ? " grp" : "") + (graph?.id === id && graph.p === p.id ? " graphsel" : "")} data-prop={`${id}|${p.id}`} data-group={p.group}>
                  <button className={"sw" + (on ? " on" : "")} title={on ? "Stop animating (keys removed, value kept)" : "Animate this property (a key at the playhead)"} onClick={() => { ensure(); commit(toggleTrack(S().doc.scene, id, p.id, S().frame), (on ? "Stop animating " : "Animate ") + p.label); }}>⏱</button>
                  <span className="pl" onClick={(e) => { if (p.kind !== "path" && p.kind !== "order") setGraph({ id, p: p.id }); rowKeys(id, p.id, e.shiftKey); }} title="Click: select every key of this row (Shift adds), show it in the graph and on the canvas">{p.label}</span>
                  {p.kind === "lips" ? <span className="pv dim lips-pv" title="The mouth shape here - double-click the row (or 👄 Voice & Lips) to key another" onDoubleClick={() => openLips(id)}>{LIPS[Math.round(Number(v ?? 0))]}</span>
                  : p.kind === "order" ? <span className="pv dim" title="The drawing order of this character's layers, keyed: it jumps at each key. Change it in the Motion Key Editor › Layer (or the 🗂 Layer Manager) at another frame">hold keys</span>
                  : p.kind === "path" ? <span className="pv dim" title="Liquify / edit the shape at another frame and key it: it morphs between keys with the same points">outline</span>
                    : p.kind === "color" ? <input type="color" className="pv" value={String(v).slice(0, 7)} onChange={(e) => commit(updateNodes(S().doc.scene, [id], (q) => setProp(q, p.id, e.target.value)), p.label)} />
                    : <input type="number" className="pv" step={p.step ?? 1} value={fmt(v, p.step)} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) S().setScene(updateNodes(S().doc.scene, [id], (q) => setProp(q, p.id, x)), p.label, "tl:" + id + p.id); }} />}
                  <button className={"addk" + (at ? " on" : "")} title={at ? "Remove the key at the playhead" : "Add a key at the playhead"} onClick={() => { ensure(); const f = S().frame; commit(at ? removeKeys(S().doc.scene, [{ id, p: p.id, f }]) : setKey(S().doc.scene, id, p.id, f), at ? "Remove key" : "Add key"); }}>◆</button>
                </div>; }) : null}
            </div>; })}
          {specials.map((sr) => { const id = sr.id, o = open[id] ?? (id === CAMK && mode0 === "camera");
            return <div key={id} className={"tl-layer" + (id === CAMK ? " camfirst" : "")} data-layer={id}>
              <div className={"tl-row layer " + sr.cls}><button className="tw" onClick={() => setOpen({ ...open, [id]: !o })}>{o ? "▾" : "▸"}</button><span className="nm" onClick={() => openModRow(id)} title={id.startsWith(MODK) ? "Click: select its object and edit it (FFD Editor / Pose bones)" : undefined}>{sr.name}{A.tracks[id] ? " ◆" : ""}</span></div>
              {o ? sr.ps.map((pp) => { const pid = pp.pid, on = !!A.tracks[id]?.[pid]?.length, keys = A.tracks[id]?.[pid] ?? [], at = keys.some((k) => k.f === frame), v = readVal(scene, id, pid);
                return <div key={pid} className={"tl-row tlprop" + (graph?.id === id && graph.p === pid ? " graphsel" : "")} data-prop={`${id}|${pid}`}>
                  {pp.kind === "event" ? <i className="sw" /> : <button className={"sw" + (on ? " on" : "")} title={on ? "Stop animating" : "Animate this setting"} onClick={() => { ensure(); commit(toggleTrack(S().doc.scene, id, pid, S().frame), (on ? "Stop animating " : "Animate ") + pp.label); }}>⏱</button>}
                  <span className="pl" onClick={(e) => { setGraph({ id, p: pid }); rowKeys(id, pid, e.shiftKey); }} onContextMenu={(e) => boneMenu(e, id, pid)} title={boneOfKey(pid) ? "Click: select every key of this row (Shift adds) · right-click: copy / cut / paste / delete this bone's keys" : "Click: select every key of this row (Shift adds)"}>{pp.label}</span>
                  {pp.kind === "event" ? <span className="pv dim" title="Where and when each swipe / click happened: drag a marker to move it, Delete removes it (Motion Pilot › 🌿 Scene)">{keys.length}</span>
                  : pp.kind === "bool" ? <input type="checkbox" className="pv pvb" checked={v !== 0} title="On / off at the playhead (keyed: puts a key here)" onChange={(e) => { const x = e.target.checked ? 1 : 0; ensure(); commit(on ? writeVal(setKey(S().doc.scene, id, pid, S().frame, x), id, pid, x) : writeVal(S().doc.scene, id, pid, x), pp.label); }} />
                  : pp.kind === "color" ? <input type="color" className="pv" value={String(v ?? "#ffffff").slice(0, 7)} onChange={(e) => S().setScene(writeVal(S().doc.scene, id, pid, e.target.value), pp.label, "tl:" + id + pid)} />
                    : <input type="number" className="pv" step={pp.step ?? 1} value={fmt(v, pp.step)} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) S().setScene(writeVal(S().doc.scene, id, pid, x), pp.label, "tl:" + id + pid); }} />}
                  {pp.kind === "event" ? <i className="addk" /> : <button className={"addk" + (at ? " on" : "")} title={at ? "Remove the key at the playhead" : "Add a key at the playhead"} onClick={() => { ensure(); const f = S().frame; commit(at ? removeKeys(S().doc.scene, [{ id, p: pid, f }]) : setKey(S().doc.scene, id, pid, f), at ? "Remove key" : "Add key"); }}>◆</button>}
                </div>; }) : null}
            </div>; })}
          <div className="tl-layer" data-layer="audio">
            <div className="tl-row layer audiorow"><span className="nm">🔊 Sound</span>
              <select className="au-add" value="" title="Add a sound effect at the playhead" onChange={(e) => { if (e.target.value) addClip({ kind: "sfx", sfx: e.target.value, name: SFX.find((q) => q.id === e.target.value)?.label ?? e.target.value, track: "sfx" }); }}><option value="">+ effect…</option>{SFX.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
              <button className="mini au-cc" title="Captions: from a script (lined up to a voice clip) or an SRT / VTT file" onClick={() => { const r = setCaptions(S().doc.scene, {}); commit(r.scene, "Captions"); S().select([r.id]); }}>CC</button>
              <label className="mini au-import" title="Import a sound file (voice, music, effect) at the playhead">⤓ file<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a" style={{ display: "none" }} onChange={(e) => importAudio(e.target.files?.[0])} /></label>
            </div>
            {clips.map((c) => <div key={c.id} className={"tl-row tlprop auclip" + (c.mute ? " muted" : "")} data-clip={c.id}>
              <button className={"sw" + (c.mute ? "" : " on")} title={c.mute ? "Unmute" : "Mute"} onClick={() => setClip(c.id, { mute: !c.mute }, "mute")}>{c.mute ? "🔇" : "🔈"}</button>
              <span className="pl" title={c.name} onClick={() => { const sc0 = S().doc.scene; preview(sc0, c.kind === "sfx" ? "sfx:" + c.sfx : "file:" + c.asset); }}>{c.name}</span>
              <select className="au-track" value={c.track} title="Track" onChange={(e) => setClip(c.id, { track: e.target.value as AudioClip["track"] }, "track")}><option value="voice">voice</option><option value="music">music</option><option value="sfx">fx</option></select>
              <input type="number" className="pv au-vol" title="Volume %" min={0} max={300} value={Math.round(c.vol * 100)} onChange={(e) => setClip(c.id, { vol: Math.max(0, +e.target.value) / 100 }, "volume")} />
              <input type="number" className="pv au-fin" title="Fade in (frames)" min={0} value={c.fadeIn} onChange={(e) => setClip(c.id, { fadeIn: Math.max(0, +e.target.value) }, "fade in")} />
              <input type="number" className="pv au-fout" title="Fade out (frames)" min={0} value={c.fadeOut} onChange={(e) => setClip(c.id, { fadeOut: Math.max(0, +e.target.value) }, "fade out")} />
              {c.kind === "file" ? <button className="mini au-ccv" title="Captions for this voice clip" onClick={() => { const r = setCaptions(S().doc.scene, { voice: c.id }); commit(r.scene, "Captions"); S().select([r.id]); }}>CC</button> : null}
              <button className="addk au-del" title="Remove this sound" onClick={() => commit({ ...S().doc.scene, audio: { ...audioOf(S().doc.scene), clips: audioOf(S().doc.scene).clips.filter((q) => q.id !== c.id) } }, "Remove sound")}>×</button>
            </div>)}
          </div>
          {!rows.length ? <div className="dim tl-empty">Draw something, then open a layer (▸) and click ⏱ to animate a property.</div> : null}
        </div>
        <div className="tl-right" ref={lane} style={{ minHeight: Math.max(leftH, bodyH) }}>      {/* as tall as the layer list: the ruler / graph stay in view while it scrolls */}
          <div className="tl-ruler" onPointerDown={scrub}>{ticks.map((f) => <span key={f} className="tick" style={{ left: X(f) }}>{f}</span>)}</div>
          {graphOn ? <Graph A={A} scene={scene} target={graph} X={X} F={F} Fc={Fc} v0={v0} v1={v1} pxF={pxF} frame={frame} h={Math.max(80, bodyH - 22)} /> : lanes}
          {graphOn ? null : specLanes}
          {graphOn ? null : <div className="tl-lanes"><div className="tl-lane layer" onPointerDown={laneDown} />
            {clips.map((c) => { const pcm = pcmFor(scene, c.kind === "sfx" ? "sfx:" + c.sfx : "file:" + c.asset), full = pcm ? durationOf(pcm) - c.trim : 1, len = Math.max(0.05, Math.min(full, c.len ?? full)), wpx = Math.max(6, len * A.fps * pxF), pk = pcm ? peaks(pcm, Math.max(8, Math.min(240, Math.round(wpx / 3))), c.trim, len) : [];
              return <div key={c.id} className="tl-lane tlprop" onPointerDown={laneDown}><div className={"au-bar" + (c.mute ? " muted" : "")} data-clip={c.id} style={{ left: X(c.at), width: wpx }} title={`${c.name}: frame ${c.at}, ${len.toFixed(2)} s (drag to move)`} onPointerDown={(e) => dragClip(e, c)}>
                <svg width={wpx} height={18} preserveAspectRatio="none" viewBox={`0 0 ${Math.max(1, pk.length)} 2`}><path d={pk.length ? "M 0 1 " + pk.map((v, i) => `L ${i} ${1 - v} L ${i + 0.5} ${1 + v}`).join(" ") : ""} stroke="#bfe0ff" strokeWidth={0.08} fill="none" /></svg></div></div>; })}
          </div>}
          {frame >= v0 && frame <= v1 ? <div className="tl-playhead" style={{ left: X(frame) }} /> : null}
          {box ? <div className="tl-box" style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }} /> : null}
        </div>
      </div>
      <MotionClipMenus /><MultiAnglePop />
      {cm ? (() => { const sc0 = S().doc.scene, c = fclipsOf(sc0).find((q) => q.id === cm.id), f = cm.f ?? S().frame, ch = c?.char ?? cm.char ?? null, d = useFCB.getState().data, go = (fn: () => void) => () => { fn(); setCm(null); };
        return <div className="tl-bonemenu tl-clipmenu" role="menu" style={{ left: cm.x, top: Math.max(8, cm.y - 150) }}>
          <b>🎬 {c ? c.name : sc0.nodes[ch ?? ""]?.name ?? "Facial clip"}</b>
          {c ? <><button data-tcm="copy" onClick={go(() => copyFClip(c.id))}>⧉ Copy<span>Ctrl+C</span></button>
            <button data-tcm="cut" onClick={go(() => { copyFClip(c.id, true); useFP.getState().set({ sel: null }); })}>✂ Cut<span>Ctrl+X</span></button></> : null}
          <button data-tcm="paste" disabled={!d || !ch} title={d ? `On ${sc0.nodes[ch ?? ""]?.name ?? "the character"} at frame ${f}` : "Copy a clip first"} onClick={go(() => { if (ch) pasteFClip(ch, f); })}>📋 Paste{d ? ` "${d.name}"` : ""} at frame {f}<span>Ctrl+V</span></button>
          {c ? <><button data-tcm="dup" title="A copy right after it" onClick={go(() => { copyFClip(c.id); pasteFClip(c.char, endOf(c)); })}>⧉ Duplicate after it</button>
            <button data-tcm="save" title="Keep it in the 📚 Facial Clip Library (User Created)" onClick={go(() => saveFClip(c.id))}>★ Add to the library</button></> : null}
          <button data-tcm="lib" onClick={go(openFClipLib)}>📚 Open the Facial Clip Library</button>
          {c ? <button data-tcm="del" onClick={go(() => { commit(removeFClip(sc0, c.id), `Delete facial clip "${c.name}"`); useFP.getState().set({ sel: null }); })}>✕ Delete</button> : null}
        </div>; })() : null}
      {km ? <KeyMenu km={km} close={() => setKm(null)} commit={commit} toPath={(id, a, b) => { setKm(null); if (convertToPath(id, a, b)) setKsel([]); }} /> : null}
      {pathM ? (() => { const mine = ksel.filter((q) => q.id === pathM.id && (q.p === "t.x" || q.p === "t.y")).map((q) => q.f), a = mine.length > 1 ? Math.min(...mine) : undefined, b = mine.length > 1 ? Math.max(...mine) : undefined;
        return <div className="tl-bonemenu" role="menu" style={{ left: pathM.x, top: Math.max(8, pathM.y - 70) }}>
          <b>{S().doc.scene.nodes[pathM.id]?.name}: position keys</b>
          <button data-tpm="topath" onClick={() => { const id = pathM.id; setPathM(null); if (convertToPath(id, a, b)) setKsel([]); }}>⤳ Convert to Path<span>{a !== undefined ? `frames ${a} - ${b}` : "all its position keys"}</span></button>
        </div>; })() : null}
      {bm ? (() => { const sc0 = S().doc.scene, modId = bm.track.slice(MODK.length), nm = boneName(sc0, bm.track, bm.bone), all = boneKeySel(sc0, modId, [bm.bone]), mine = ksel.filter((q) => q.id === bm.track && boneOfKey(q.p)?.bone === bm.bone), use = mine.length ? mine : all, f = S().frame;
        const go = (fn: () => void) => () => { fn(); setBm(null); }, clip = isBoneClip(keyClip) ? clipBones(sc0, keyClip) : [];
        return <div className="tl-bonemenu" role="menu" style={{ left: bm.x, top: Math.max(8, bm.y - 160) }}>
          <b>🦴 {nm}</b>
          <button data-tbm="select" disabled={!all.length} onClick={go(() => setKsel(all))}>Select all its keys ({all.length})</button>
          <button data-tbm="copy" disabled={!use.length} onClick={go(() => { keyClip = copyKeys(sc0, use); keyClipAt = Date.now(); S().say(`Copied ${use.length} key(s) of ${nm} - pick another bone (or right-click its row) and paste`); })}>Copy {mine.length ? "the selected keys" : "its keys"}<span>Ctrl+C</span></button>
          <button data-tbm="cut" disabled={!use.length} onClick={go(() => { keyClip = copyKeys(sc0, use); keyClipAt = Date.now(); commit(removeKeys(sc0, use), `Cut ${nm}'s keys`); setKsel([]); S().say(`Cut ${use.length} key(s) of ${nm} - paste them onto another bone to move them`); })}>Cut (to move onto another bone)<span>Ctrl+X</span></button>
          <button data-tbm="paste" disabled={!clip.length} onClick={go(() => { const r = pasteBoneKeys(sc0, keyClip, f, modId, bm.bone); if (r.keys.length) { S().setScene(r.scene, `Paste ${r.keys.length} bone key(s) onto ${nm}`, null, true); setKsel(r.keys); S().setFrame(f); } })} title={clip.length > 1 ? `The ${clip.length} copied bones go onto ${nm} and the bones below it, in order` : undefined}>Paste onto {nm} at frame {f}{clip.length > 1 ? ` (+ ${clip.length - 1} below)` : ""}<span>Ctrl+V</span></button>
          <button data-tbm="delete" disabled={!use.length} onClick={go(() => { commit(removeKeys(sc0, use), `Delete ${nm}'s keys`); setKsel([]); })}>Delete {mine.length ? "the selected keys" : "all its keys"}<span>Del</span></button>
        </div>; })() : null}
    </div>
  );
  function dragEdge(e: React.PointerEvent, id: Id, which: "inF" | "outF") {
    e.stopPropagation(); ensure(); const base = S().doc.scene, r = lane.current!.getBoundingClientRect();
    const mv = (ev: PointerEvent) => S().preview(setLayer(base, id, { [which]: F(ev.clientX - r.left) })), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); S().commitFrom(base, which === "inF" ? "In point" : "Out point"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  }
}
// a small picture of an easing preset's curve
// the 15 Transition Curves for the way INTO the picked keys (Cartoon Animator: right-click the later key)
function KeyMenu({ km, close, commit, toPath }: { km: { x: number; y: number; keys: KSel[]; path?: Id }; close: () => void; commit: (s: Scene, l: string) => void; toPath: (id: Id, a?: number, b?: number) => void }) {
  const scene = useApp((s) => s.doc.scene), now = transitionOf(scene, km.keys[0]), [st, setSt] = useState(now?.a ?? 0.5), cur = now?.c ?? null, first = km.keys.every((k) => !(scene.anim?.tracks[k.id]?.[k.p] ?? []).some((q) => q.f < k.f));
  const put = (c: MCurve | null, a = st) => commit(transitionKeys(S().doc.scene, km.keys, c, a), c ? "Transition curve: " + CURVE_NAME[c] : "Transition curve: none");
  const pic = (c: MCurve) => { let d = ""; for (let i = 0; i <= 28; i++) { const u = i / 28, v = curveAt(u, c, st); d += (i ? " L " : "M ") + (1 + u * 26).toFixed(1) + " " + (13 - v * 10).toFixed(1); } return <svg width={28} height={16}><path d={d} fill="none" stroke="#ffd27a" strokeWidth={1.3} /></svg>; };
  const mine = km.path ? km.keys.filter((q) => q.id === km.path && (q.p === "t.x" || q.p === "t.y")).map((q) => q.f) : [], a = mine.length > 1 ? Math.min(...mine) : undefined, b = mine.length > 1 ? Math.max(...mine) : undefined;
  return <div className="tl-bonemenu tl-keymenu" role="menu" style={{ left: Math.min(km.x, window.innerWidth - 300), top: Math.max(8, Math.min(km.y, window.innerHeight - 470)) }}>
    <b>Transition Curve <span className="dim">{km.keys.length > 1 ? `${km.keys.length} keys` : `frame ${km.keys[0].f}`}: how it gets here from the key before</span></b>
    {first ? <p className="dim tl-kmnote">This is the first key of its row: nothing comes before it. Pick the later key.</p> : <>
      <div className="tl-kmgrid">{MCURVES.map(([c, l]) => <button key={c} data-tc={c} className={cur === c ? "on" : ""} onClick={() => put(c)}>{pic(c)}<em>{l}</em></button>)}</div>
      <label className="tl-kmst" title="Strength: works on Accelerate, Decelerate, Smooth and Pause and Move (as in Cartoon Animator)"><span>Strength</span><input type="range" min={0} max={1} step={0.05} value={st} disabled={!!cur && !STRONG.has(cur)} onChange={(e) => { const v = +e.target.value; setSt(v); if (cur && STRONG.has(cur)) put(cur, v); }} /><i>{Math.round(st * 100)}</i></label>
      <button data-tc="none" disabled={!cur} onClick={() => { put(null); close(); }}>✕ No curve<span>plain again</span></button></>}
    {km.path ? <button data-tpm="topath" onClick={() => toPath(km.path!, a, b)}>⤳ Convert to Path<span>{a !== undefined ? `frames ${a} - ${b}` : "all its position keys"}</span></button> : null}
  </div>;
}
function FxPreview({ k, a, n, d }: { k: FxKind; a: number; n: number; d: number }) {
  let path = ""; for (let i = 0; i <= 40; i++) { const u = i / 40, v = fxCurve({ k, a, n, d }, u); path += (i ? " L " : "M ") + (2 + u * 40).toFixed(1) + " " + (19 - v * 13).toFixed(1); }
  return <svg className="tl-fxprev" width={44} height={24}><line x1={2} y1={6} x2={42} y2={6} stroke="#3a4150" /><line x1={2} y1={19} x2={42} y2={19} stroke="#3a4150" /><path d={path} fill="none" stroke="#ffd27a" strokeWidth={1.5} /></svg>;
}
// Graph editor: the value curve of one property. Drag a key (value + time); click a key to show its Bezier handles and drag them
// (the other handle of the key follows, so the curve stays smooth; Alt breaks it). Presets / hold keys have no handles.
function Graph({ A, scene, target, X, F, Fc, v0, v1, pxF, frame, h }: { A: Anim; scene: Scene; target: { id: Id; p: string } | null; X: (f: number) => number; F: (x: number) => number; Fc: (x: number) => number; v0: number; v1: number; pxF: number; frame: number; h: number }) {
  const box = useRef<HTMLDivElement>(null), H = h, [gsel, setGsel] = useState<number | null>(null);
  const keys = target ? A.tracks[target.id]?.[target.p] ?? [] : [];
  if (!target || !keys.length || typeof keys[0].v !== "number") return <div className="tl-graph-area dim" ref={box} style={{ height: H }}><p style={{ padding: 10 }}>Click the name of an animated number property (Position, Rotation, Scale, Opacity, Depth) to see its curve here.</p></div>;
  const NK = keys as (Key & { v: number })[];
  // the segment handles in graph units (frame, value)
  const hand: { key: number; side: "o" | "i"; f: number; v: number; kf: number; kv: number }[] = [];
  NK.forEach((k, i) => {
    if (gsel !== k.f) return;
    const nx = NK[i + 1], pv = NK[i - 1];
    if (nx && k.o !== "hold" && !k.fx) { const { ho } = handlesOf(k, nx); hand.push({ key: i, side: "o", f: k.f + ho[0] * (nx.f - k.f), v: k.v + ho[1], kf: k.f, kv: k.v }); }
    if (pv && pv.o !== "hold" && !pv.fx) { const { hi } = handlesOf(pv, k); hand.push({ key: i, side: "i", f: k.f - hi[0] * (k.f - pv.f), v: k.v + hi[1], kf: k.f, kv: k.v }); }
  });
  const pts: number[] = []; for (let f = v0; f <= v1; f += Math.max(0.25, 1 / pxF)) pts.push(valueAt(keys, f) as number);
  let lo = Math.min(...pts, ...hand.map((q) => q.v)), hi = Math.max(...pts, ...hand.map((q) => q.v)); if (hi - lo < 1e-6) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16), V = (y: number) => lo + (1 - (y - 8) / (H - 16)) * (hi - lo);
  let d = ""; let fi = v0; for (const v of pts) { d += (d ? " L " : "M ") + X(fi).toFixed(1) + " " + Y(v).toFixed(1); fi += Math.max(0.25, 1 / pxF); }
  const put = (base: Scene, ks: Key[]) => { const id = target.id, p = target.p, tr = { ...base.anim!.tracks, [id]: { ...base.anim!.tracks[id], [p]: ks } }; S().preview({ ...base, anim: { ...base.anim!, tracks: tr } }); };
  const drag = (e: React.PointerEvent, k: Key) => {
    e.stopPropagation(); setGsel(k.f); const base = S().doc.scene, r = box.current!.getBoundingClientRect(), id = target.id, p = target.p;
    let moved = false;
    const mv = (ev: PointerEvent) => { moved = true; const f = F(ev.clientX - r.left), v = Math.round(V(ev.clientY - r.top) * 100) / 100, ks = (base.anim!.tracks[id][p]).filter((q) => q.f !== k.f && q.f !== f); ks.push({ ...k, f, v }); ks.sort((a, b) => a.f - b.f); put(base, ks); setGsel(f); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) { S().commitFrom(base, "Graph: move key"); S().setFrame(S().frame); } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const dragHandle = (e: React.PointerEvent, hd: (typeof hand)[number]) => {
    e.stopPropagation(); const base = S().doc.scene, r = box.current!.getBoundingClientRect(), id = target.id, p = target.p, alt = e.altKey;
    const mv = (ev: PointerEvent) => {
      const ks = (base.anim!.tracks[id][p] as (Key & { v: number })[]).map((q) => ({ ...q })), i = hd.key, k = ks[i], fr = Fc(ev.clientX - r.left), v = V(ev.clientY - r.top);
      const nx = ks[i + 1], pv = ks[i - 1];
      if (hd.side === "o" && nx) {
        const t = Math.max(0.02, Math.min(1, (fr - k.f) / (nx.f - k.f))); k.ho = [t, v - k.v];
        if (!alt && pv && !pv.fx && pv.o !== "hold") { const slope = k.ho[1] / (t * (nx.f - k.f)), ti = k.hi?.[0] ?? 1 / 3; k.hi = [ti, -slope * ti * (k.f - pv.f)]; }
        if (!nx.hi) nx.hi = handlesOf(k, nx).hi;
      } else if (hd.side === "i" && pv) {
        const t = Math.max(0.02, Math.min(1, (k.f - fr) / (k.f - pv.f))); k.hi = [t, v - k.v];
        if (!alt && nx && !k.fx && k.o !== "hold") { const slope = -k.hi[1] / (t * (k.f - pv.f)), to = k.ho?.[0] ?? 1 / 3; k.ho = [to, slope * to * (nx.f - k.f)]; }
        if (!pv.ho) pv.ho = handlesOf(pv, k).ho;
      }
      put(base, ks);
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); S().commitFrom(base, "Graph: handle"); S().setFrame(S().frame); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  return <div className="tl-graph-area" ref={box} style={{ height: H }} onPointerDown={() => setGsel(null)}>
    <svg width="100%" height={H}><path d={d} fill="none" stroke="#4da3ff" strokeWidth={2} />
      {frame >= v0 && frame <= v1 ? <line x1={X(frame)} x2={X(frame)} y1={0} y2={H} stroke="#e04848" strokeWidth={1} /> : null}
      {hand.map((q) => <g key={q.side + q.key}><line x1={X(q.kf)} y1={Y(q.kv)} x2={X(q.f)} y2={Y(q.v)} stroke="#c8d0dc" strokeWidth={1} /><circle className="gh" data-gh={q.side} cx={X(q.f)} cy={Y(q.v)} r={5} fill="#1a1a1a" stroke="#ffd27a" strokeWidth={2} onPointerDown={(e) => dragHandle(e, q)}><title>Bezier handle (drag; Alt = break the pair)</title></circle></g>)}
      {NK.map((k) => <rect key={k.f} className={"gk" + (gsel === k.f ? " sel" : "") + (k.f === frame ? " now" : "")} data-gk={k.f} x={X(k.f) - 5} y={Y(k.v) - 5} width={10} height={10} fill={gsel === k.f ? "#ffffff" : k.f === frame ? "#ff8a5c" : "#ffd27a"} stroke="#1a1a1a" onPointerDown={(e) => drag(e, k)}><title>{`frame ${k.f}: ${k.v.toFixed(2)} (click: handles)`}</title></rect>)}
      <text x={6} y={14} fill="#8a93a6" fontSize={11}>{scene.nodes[target.id]?.name} · {propLabel(target.p)} ({hi.toFixed(1)} … {lo.toFixed(1)}) · frame {frame}</text>
    </svg>
  </div>;
}
