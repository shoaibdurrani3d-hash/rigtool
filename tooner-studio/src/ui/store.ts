// App state: the project, playhead, selection and undo/redo history.
import { applyShots } from "../engine/shots";
import type { Shot } from "../engine/transitions";
import { newLight } from "../engine/lighting";
import { create } from "zustand";
import { fastClone } from "../engine/clone";
import { useSyncExternalStore } from "react";
import { SR, type Anim, type Pose } from "../core/sr";
import { evalKeys, setKey } from "../engine/keys";
import { cameraStateAt } from "../engine/camera";
import { arrange as arrangeFn } from "../engine/arrange";
import { applyCameraPatch, CAMERA_CHANNELS } from "../engine/cameraEdit";
import { makeClip, newCharacter, newImageLayer, newProject, newRigLayer, projectEnd } from "../engine/project";
import type { ImportedArt } from "../rig/svg";
import type { Asset, Animated, CameraState, CharacterLayer, Clip, Ease, FaceKitLayer, Key, Layer, Project, PropAttach, PropLayer } from "../engine/types";
import { defaultCamera } from "../engine/camera";
import { isTrackAnim, setTrack, trackAt } from "../engine/tracks";
import { keepPlace, migrateProps, newPropTracks } from "../engine/props";
import { upgradeRig } from "../rig/skeleton";
import { makeProjector } from "../engine/camera";
import { newFace } from "../face/newface";
import { faceMod, loadFace } from "../face/loader";
import type { PartItem } from "../rig/svg";
import { paintAt, type PaintKey } from "../vector/animate";
import type { Paint } from "../vector/stroke";
import { bakeLayer, insertClipKeys, poseAt, simplifyTracks, sortedClips } from "../engine/timeline";
import { frontWeight } from "../engine/skeleton3d";
import { charTypeOf } from "../engine/render";
import { toggleSolo as soloToggle } from "../engine/solo";
import { groupVal, isGroupAnim, makeGroup, toggleGroupAnim, ungroup, withDescendants, type GroupChannel } from "../engine/groups";

const MAX_UNDO = 100;

export type Tool = "select" | "direct" | "pen" | "rect" | "ellipse" | "polygon" | "star" | "line" | "width" | "gradient";

export interface State {
  project: Project;
  tool: Tool;
  multi: string[];               // extra selected layers (Shift+click) for boolean ops
  nodeSel: string[];             // selected path nodes "pathIndex:nodeIndex" (Direct Select)
  activeItem: number;            // appearance item being edited / used by the Width tool
  setTool: (t: Tool) => void;
  toggleMulti: (id: string) => void;
  solo: string[];                // 14K: soloed layers / groups / characters (editor state, not saved in the project)
  toggleSolo: (id: string) => void;
  clearSolo: () => void;
  entered: string | null;        // 14K: the group being edited from inside (its members are picked one by one)
  enterGroup: (id: string | null) => void;
  groupSelected: () => void;     // Ctrl+G
  ungroupSelected: () => void;   // Ctrl+Shift+G
  setNodeSel: (n: string[]) => void;
  setActiveItem: (i: number) => void;
  filePath: string | null;
  dirty: boolean;
  time: number;
  playing: boolean;
  selection: string | null;      // layer id
  selectedClip: string | null;
  cameraMode: boolean;           // viewport drags orbit the camera
  viewCam: CameraState | null;
  viewName: string;               // which editor view is showing: "Camera", "Front"…, or "Free"
  arrangeLayer: (id: string, action: import("../engine/arrange").ArrangeAction) => void;
  setViewPreset: (name: "camera" | "front" | "back" | "left" | "right" | "top" | "bottom") => void;
  showMap: boolean;              // the world map panel
  setShowMap: (b: boolean) => void;   // free view (C): an editor-only camera to look round the scene; the shot camera is untouched
  rigEdit: string | null;        // rig layer whose pivots are being edited (shown unposed)
  pivotSel: string[];            // selected pivots while editing
  boneTool: boolean;             // drawing new bones (custom skeleton, edit mode)
  shapeEdit: { part: string; key: string } | null;   // shape key being edited (points)
  kitEdit: { layer: string; part: string; role: string } | null;   // face kit layer whose points are edited on the canvas
  setKitEdit: (v: { layer: string; part: string; role: string } | null) => void;
  kitSel: KitSel | null;                             // face kit part (or one layer of it: role) selected on the canvas (G / R / S)
  setKitSel: (v: KitSel | null) => void;
  kitMulti: KitSel[];                                // more parts picked with Ctrl+click (G / R / S move them all)
  setKitMulti: (v: KitSel[]) => void;
  kitTab: string;                                    // the face panel's tab (the canvas can switch it)
  setKitTab: (v: string) => void;
  kitScope: { layer: string; part: string } | null;  // double-clicked into a part: its layers can be picked
  setKitScope: (v: { layer: string; part: string } | null) => void;
  grid3d: boolean;                                   // ground grid in the viewport (always on while orbiting)
  setGrid3d: (v: boolean) => void;
  onion: { on: boolean; before: number; after: number; step: number; opacity: number; top?: boolean };
  setOnion: (o: Partial<State["onion"]>) => void;
  keepFacing: boolean;                                  // new poses / animations face the way the pose before them does
  setKeepFacing: (on: boolean) => void;
  gizmoMode: "rotate" | "move" | "scale";               // G shows the move arrows, R the rotate rings, S scale (3D objects)
  gizmoSize: number; setGizmoSize: (n: number) => void;  // how big the gizmo is drawn (1 = small … 3)
  gizmoSpace: "local" | "world"; setGizmoSpace: (m: "local" | "world") => void;   // rings / arrows along the bone (local) or the world axes
  setGizmoMode: (m: "rotate" | "move" | "scale") => void;
  motionChain: boolean;                                 // the chain showing where parts move (frames around the playhead)
  setMotionChain: (on: boolean) => void;
  setShapeEdit: (v: { part: string; key: string } | null) => void;
  setBoneTool: (b: boolean) => void;
  rigPart: string | null;        // rig part being edited (appearance / points)
  setPivotSel: (k: string[]) => void;
  setRigPart: (id: string | null) => void;
  setRigEdit: (id: string | null) => void;
  addRig: (art: ImportedArt, name: string, view: "front" | "side") => void;
  past: Project[];
  future: Project[];
  // actions
  commit: (fn: (p: Project) => void, label?: string) => void;
  load: (p: Project, path?: string | null) => void;
  setTime: (t: number) => void;
  setPlaying: (b: boolean) => void;
  select: (id: string | null) => void;
  selectClip: (id: string | null) => void;
  setCameraMode: (b: boolean) => void;
  setViewCam: (v: CameraState | null) => void;
  undo: () => void;
  redo: () => void;
  // editing helpers
  addCharacter: (type: string) => void;
  addImage: (src: string, w: number, h: number, name: string) => void;
  addAudio: (src: string, name: string, srcDur: number, peaks: number[]) => void;
  addProp: (items: PartItem[], w: number, h: number, name: string) => void;
  addAsset: (a: Asset, at?: [number, number]) => void;
  addLight: (preset: string) => void;
  addHelper: (kind: "collider" | "field", sub: string) => void;      // 12B
  updateShot: (id: string, fn: (s: Shot) => void) => void;   // edit a shot; the camera keys follow                   // a sun / lamp / ambient light (phase 8)     // a library item into the scene (at a comp point, or the centre)
  libTab: string; setLibTab: (v: string) => void;          // the library panel's tab
  attachProp: (id: string, to: PropAttach | null, mode: "keep" | "snap") => void;
  switchPropParent: (id: string, to: PropAttach | null) => void;
  bakePhysics: (opts?: Partial<import("../engine/types").BakeOpts>) => Promise<string[]>;     // 11B: the physics on the layers -> keys
  clearBake: () => void;
  addFace: (char: string, attach: string | null) => void;
  addFaceNow: (char: string, attach: string | null) => void;
  addFaceRig: (src: { set?: string; svg?: string; name?: string }, attach: string | null) => Promise<void>;
  addFaceKit: (svg: string | null, name: string | null, attach: string | null) => Promise<void>;
  deleteSelected: () => void;
  duplicateLayer: (id: string) => void;
  addClip: (kind: "anim" | "pose", ref: string, data?: Anim | Pose) => void;
  updateClip: (id: string, patch: Partial<Clip>) => void;
  deleteClip: (id: string) => void;
  updateLayer: (id: string, fn: (l: Layer) => void) => void;
  keyCharacter: (id: string, prop: "x" | "z" | "yaw", v: number) => void;
  toggleAnim: (id: string, prop: "x" | "z" | "yaw") => void;          // layer stopwatch
  toggleKeyAt: (id: string, prop: "x" | "z" | "yaw") => void;         // add/remove a key at the playhead
  toggleCamAnim: (prop: keyof CameraState) => void;
  toggleCamKeyAt: (prop: keyof CameraState) => void;
  resetCamera: () => void;
  selectedKey: KeyRef | null;                 // first selected keyframe
  selKeys: KeyRef[];                          // all selected keyframes
  selectKey: (k: KeyRef | null, add?: boolean) => void;
  setSelKeys: (k: KeyRef[]) => void;
  moveKeys: (owner: string, t0: number, t1: number, base?: Project, track?: string) => void;
  moveSel: (dt: number, base: Project, refs: KeyRef[]) => void;
  retimeSel: (fn: (t: number) => number, base: Project, refs: KeyRef[]) => void;   // every selected key to fn(its time) (Ctrl+drag stretches)
  deleteKeysAt: (owner: string, t: number, track?: string) => void;
  deleteSel: () => void;
  setKeysEase: (owner: string, t: number, ease: Ease, track?: string) => void;
  copySel: () => void;
  setKeyValue: (r: KeyRef, v: number) => void;
  simplify: (id: string) => void;
  pasteKeys: () => void;
  // part animation (FK / IK / tracks)
  selPart: string | null;
  setSelPart: (p: string | null) => void;
  nudgeTracks: (id: string, d: Record<string, number>, base?: Project) => void;
  setTrackValue: (id: string, track: string, v: number) => void;
  toggleTrackAnim: (id: string, track: string) => void;
  toggleTrackKeyAt: (id: string, track: string) => void;
  bake: (id: string) => void;
  togglePin: (id: string, pin: string) => void;
  toggleLock: (id: string, track: string) => void;
  paintKeyOp: (id: string, track: string, op: "off" | "key") => void;
  keyCamera: (prop: keyof CameraState, v: number) => void;
  keyAllCamera: () => void;                       // I: a keyframe on every camera channel at the playhead (like Blender)
  gizmoAuto: boolean;                                      // 14H: a bone shows its default gizmo (rings / arrows) until G / R / S is pressed
  autoKey: boolean; setAutoKey: (b: boolean) => void;     // Auto-key: any camera change at the playhead is recorded as a keyframe
  editCameraInScene: () => void;                  // a free view pulled back, with the camera selected and its gizmo showing
  setCameraBase: (patch: Partial<CameraState>) => void;
  markSaved: (path: string) => void;
  totalDuration: () => number;
}

const clone = fastClone;
export function selectedCharacter(s: State): CharacterLayer | null {
  const l = s.project.layers.find((x) => x.id === s.selection);
  return l && l.kind === "character" ? l : null;
}
// colour keyframes of a layer by track id ("paint.head", "paint.body", "paint.<fill index>")
export function paintLists(l: Layer): Record<string, PaintKey[]> {
  const out: Record<string, PaintKey[]> = {};
  if (l.kind === "character") {
    if (l.look.headPaintKeys?.length) out["paint.head"] = l.look.headPaintKeys;
    if (l.look.bodyPaintKeys?.length) out["paint.body"] = l.look.bodyPaintKeys;
  }
  if (l.kind === "shape") l.appearance.items.forEach((it, i) => { if (it.paintKeys?.length) out["paint." + i] = it.paintKeys; });
  return out;
}
// a camera value at t without the shake noise
export function camValue(cam: Project["camera"], t: number, k: keyof CameraState): number {
  const st = cameraStateAt({ ...cam, shake: 0, base: { ...cam.base, shake: 0 }, keys: { ...cam.keys, shake: undefined } }, t);
  if (k === "shake") return evalKeys(cam.keys.shake, t, cam.base.shake ?? cam.shake ?? 0);
  return st[k] ?? 0;
}
export interface KeyRef { owner: string; t: number; track?: string }   // track: "pos.x|z|yaw", "cam.<prop>" or a part track
// undo grouping: which mouse press is going on (0 = none) and the last commit
const undoGroup = { press: 0, pressCommitted: -1, at: 0, el: null as Element | null };
let pressN = 0;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { undoGroup.press = ++pressN; }, true);
  window.addEventListener("pointerup", () => { undoGroup.press = 0; }, true);
  window.addEventListener("blur", () => { undoGroup.press = 0; });
}
let clipboard: { track: string; dt: number; v: number; ease?: Ease; key?: Record<string, unknown> }[] = [];
export type PlaceProp = "x" | "z" | "yaw";
export const PLACE_PROPS: PlaceProp[] = ["x", "z", "yaw"];
// stopwatch state (older projects: more than one key = animated)
export const isAnimProp = (l: Animated, k: PlaceProp) => l.anim?.[k] ?? l[k].length > 1;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
// every key list of an owner: layer placement props or camera props
// key lists of an owner (all animated ones, or one track)
export function keyLists(p: Project, owner: string, track?: string): Key<number>[][] {
  if (owner === "camera") {
    if (track) { const k = p.camera.keys[track.replace(/^cam\./, "") as keyof CameraState]; return k && k.length ? [k] : []; }
    return Object.values(p.camera.keys).filter(Boolean) as Key<number>[][];
  }
  const l = p.layers.find((x) => x.id === owner);
  if (l && (track ? track.startsWith("paint.") : true)) {
    const pl = paintLists(l);
    if (track) return (pl[track] ? [pl[track] as unknown as Key<number>[]] : []);
    if (l.kind === "shape") return [...Object.values(pl) as unknown as Key<number>[][], ...Object.keys(l.tracks || {}).filter((k) => isTrackAnim(l, k)).map((k) => l.tracks![k])];
  }
  if (l && l.kind === "group") return track ? (isGroupAnim(l, track as GroupChannel) ? [l.tracks![track]] : []) : Object.keys(l.tracks || {}).filter((k) => isGroupAnim(l, k as GroupChannel)).map((k) => l.tracks![k]);   // 14K
  if (l && l.kind === "shape" && track) return isTrackAnim(l, track) && l.tracks?.[track] ? [l.tracks[track]] : [];   // 14E: keyed placement / shape keys
  if (l && l.kind === "face") {
    if (track) {
      if (track.startsWith("face.")) { const f = l.feat[track.slice(5) as keyof typeof l.feat]; return f && f.length ? [f as unknown as Key<number>[]] : []; }
      return isTrackAnim(l, track) && l.tracks[track] ? [l.tracks[track]] : [];
    }
    return [...Object.values(l.feat).filter((x) => x.length) as unknown as Key<number>[][], ...Object.keys(l.tracks).filter((k) => isTrackAnim(l, k)).map((k) => l.tracks[k])];
  }
  if (l && l.kind === "facekit") {
    // pose keys (a pose name per key) live on "pose.<part>" rows; numbers on fk.* tracks
    if (track) {
      if (track.startsWith("pose.")) { const k = l.poseKeys[track.slice(5)]; return k && k.length ? [k as unknown as Key<number>[]] : []; }
      if (track.startsWith("path.")) { const [, pid, role] = track.split("."); const k = l.parts.find((q) => q.id === pid)?.layers.find((q) => q.role === role)?.pathKeys; return k && k.length ? [k as unknown as Key<number>[]] : []; }
      return isTrackAnim(l, track) && l.tracks[track] ? [l.tracks[track]] : [];
    }
    return [...Object.values(l.poseKeys).filter((x) => x.length) as unknown as Key<number>[][], ...l.parts.flatMap((q) => q.layers.filter((y) => y.pathKeys?.length).map((y) => y.pathKeys as unknown as Key<number>[])), ...Object.keys(l.tracks).filter((k) => isTrackAnim(l, k)).map((k) => l.tracks[k])];
  }
  if (l && (l.kind === "prop" || l.kind === "facerig")) {
    if (track) return isTrackAnim(l, track) && l.tracks[track] ? [l.tracks[track]] : [];
    return Object.keys(l.tracks).filter((k) => isTrackAnim(l, k)).map((k) => l.tracks[k]);
  }
  if (!l || (l.kind !== "character" && l.kind !== "rig")) return [];
  if (track) {
    if (track.startsWith("pos.")) { const k = track.slice(4) as PlaceProp; return isAnimProp(l, k) ? [l[k]] : []; }
    return isTrackAnim(l, track) && l.tracks?.[track] ? [l.tracks[track]] : [];
  }
  const out = PLACE_PROPS.filter((k) => isAnimProp(l, k)).map((k) => l[k]);
  for (const k of Object.keys(l.tracks || {})) if (isTrackAnim(l, k)) out.push(l.tracks![k]);
  for (const v of Object.values(paintLists(l))) out.push(v as unknown as Key<number>[]);
  return out;
}
export function keyTimes(p: Project, owner: string, track?: string): number[] {
  // (sorted, then neighbours merged: baked tracks have thousands of keys)
  const all: number[] = [];
  for (const list of keyLists(p, owner, track)) for (const k of list) all.push(k.t);
  all.sort((a, b) => a - b);
  const out: number[] = [];
  for (const t of all) if (!out.length || !near(out[out.length - 1], t)) out.push(t);
  return out;
}
// after removing keys: a track with no keys keeps its value as a static one
function settle(p: Project, owner: string) {
  const l = p.layers.find((x) => x.id === owner) as Animated | undefined;
  if (!l) return;
  for (const k of PLACE_PROPS) if (!l[k].length) l[k] = [{ t: 0, v: 0 }];
}
export const isAnimated = (l: Layer): l is Animated => l.kind === "character" || l.kind === "rig";
export function selectedAnimated(s: State): Animated | null {
  const l = s.project.layers.find((x) => x.id === s.selection);
  return l && isAnimated(l) ? l : null;
}

const uniqueName = (p: Project, n: string) => { let k = 1, out = n; while (p.layers.some((l) => l.name === out)) out = n + " " + ++k; return out; };
export const useStore = create<State>((set, get) => ({
  project: newProject(),
  tool: "select",
  multi: [],
  nodeSel: [],
  activeItem: -1,
  setTool(t) { set({ tool: t, nodeSel: [] }); },
  solo: [],
  toggleSolo(id) { set((s) => ({ solo: soloToggle(s.solo, id) })); },
  clearSolo() { set({ solo: [] }); },
  entered: null,
  enterGroup(id) { set({ entered: id }); },
  groupSelected() {
    const s = get(), ids = [s.selection || "", ...s.multi].filter((q) => q && q !== "__camera");
    let gid: string | null = null;
    s.commit((p) => { gid = makeGroup(p, ids); }, "Make group");
    if (gid) { get().select(gid); }
  },
  ungroupSelected() {
    const s = get(), t = s.time, ids = [s.selection || "", ...s.multi].filter((q) => q && s.project.layers.some((l) => l.id === q && l.kind === "group"));
    if (!ids.length) return;
    let freed: string[] = [];
    s.commit((p) => { freed = ids.flatMap((id) => ungroup(p, id, t)); }, "Ungroup");
    if (freed.length) { get().select(freed[0]); set({ multi: freed.slice(1) }); }
  },
  toggleMulti(id) { const m = get().multi; set({ multi: m.includes(id) ? m.filter((x) => x !== id) : [...m, id] }); },
  setNodeSel(n) { set({ nodeSel: n }); },
  setActiveItem(i) { set({ activeItem: i }); },
  filePath: null,
  dirty: false,
  time: 0,
  playing: false,
  selection: null,
  selectedClip: null,
  cameraMode: false,
  viewCam: null,
  viewName: "Camera",
  autoKey: (() => { try { return localStorage.getItem("tooner.autoKey") === "1"; } catch { return false; } })(),
  showMap: false,
  setShowMap(b) { set({ showMap: b }); },
  rigEdit: null,
  pivotSel: [],
  boneTool: false,
  shapeEdit: null,
  setShapeEdit(v) { set({ shapeEdit: v, nodeSel: [] }); },
  kitEdit: null,
  setKitEdit(v) { set({ kitEdit: v }); },
  kitSel: null,
  setKitSel(v) { set({ kitSel: v, kitMulti: [] }); },
  kitMulti: [],
  setKitMulti(v) { set({ kitMulti: v }); },
  kitTab: (() => { try { return localStorage.getItem("tooner.kitTab") || "Poses"; } catch { return "Poses"; } })(),
  setKitTab(v) { set({ kitTab: v }); try { localStorage.setItem("tooner.kitTab", v); } catch { /* ignore */ } },
  kitScope: null,
  setKitScope(v) { set({ kitScope: v }); },
  grid3d: (() => { try { return localStorage.getItem("tooner.grid3d") === "1"; } catch { return false; } })(),
  setGrid3d(v) { set({ grid3d: v }); try { localStorage.setItem("tooner.grid3d", v ? "1" : "0"); } catch { /* ignore */ } },
  onion: (() => { try { return { on: false, before: 2, after: 2, step: 2, opacity: 0.35, ...JSON.parse(localStorage.getItem("tooner.onion") || "{}"), } as State["onion"]; } catch { return { on: false, before: 2, after: 2, step: 2, opacity: 0.35 }; } })(),
  keepFacing: (() => { try { return localStorage.getItem("tooner.keepFacing") === "1"; } catch { return false; } })(),
  setKeepFacing(on) { set({ keepFacing: on }); try { localStorage.setItem("tooner.keepFacing", on ? "1" : "0"); } catch { /* ignore */ } },
  gizmoMode: (() => { try { const g = localStorage.getItem("tooner.gizmo"); return g === "move" || g === "scale" ? g : "rotate"; } catch { return "rotate"; } })() as "rotate" | "move" | "scale",
  setGizmoMode(m) { set({ gizmoMode: m }); try { localStorage.setItem("tooner.gizmo", m); } catch { /* ignore */ } },
  gizmoSize: (() => { try { return Number(localStorage.getItem("tooner.gizmoSize")) || 1.8; } catch { return 1.8; } })(),
  setGizmoSize(n) { const v = Math.max(0.8, Math.min(3.5, n)); set({ gizmoSize: v }); try { localStorage.setItem("tooner.gizmoSize", String(v)); } catch { /* ignore */ } },
  gizmoSpace: (() => { try { return localStorage.getItem("tooner.gizmoSpace") === "world" ? "world" : "local"; } catch { return "local"; } })() as "local" | "world",
  setGizmoSpace(m) { set({ gizmoSpace: m }); try { localStorage.setItem("tooner.gizmoSpace", m); } catch { /* ignore */ } },
  motionChain: (() => { try { return localStorage.getItem("tooner.chain") === "1"; } catch { return false; } })(),
  setMotionChain(on) { set({ motionChain: on }); try { localStorage.setItem("tooner.chain", on ? "1" : "0"); } catch { /* ignore */ } },
  setOnion(o) { const n = { ...get().onion, ...o }; set({ onion: n }); try { localStorage.setItem("tooner.onion", JSON.stringify(n)); } catch { /* ignore */ } },
  setBoneTool(b) { set({ boneTool: b }); },
  rigPart: null,
  setRigEdit(id) { set((s) => ({ rigEdit: id, pivotSel: [], nodeSel: [], shapeEdit: id ? s.shapeEdit : null, boneTool: id ? s.boneTool : false })); },
  setPivotSel(k) { set({ pivotSel: k }); },
  setRigPart(id) { set({ rigPart: id, nodeSel: [], activeItem: -1 }); },
  addRig(art, name, view) {
    let id = "";
    get().commit((p) => { const r = newRigLayer(p, art, name, view); id = r.id; p.layers.push(r); });
    set({ selection: id, rigEdit: null });
  },
  past: [],
  future: [],

  commit(fn) {
    const prev = get().project;
    const next = clone(prev);
    fn(next);
    // one undo step per gesture: every change during one mouse press (a slider drag) or one
    // burst of typing in the same field is merged into the first
    const now = Date.now(), el = typeof document !== "undefined" ? document.activeElement : null;
    const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA") && el === undoGroup.el && now - undoGroup.at < 900;
    const merge = (undoGroup.press > 0 && undoGroup.pressCommitted === undoGroup.press) || typing;
    undoGroup.at = now; undoGroup.el = el; undoGroup.pressCommitted = undoGroup.press;
    if (merge && get().past.length) set({ project: next, future: [], dirty: true });
    else set((s) => ({ project: next, past: [...s.past.slice(-MAX_UNDO + 1), prev], future: [], dirty: true }));
  },
  load(p, path = null) { migrateProps(p); for (const l of p.layers) if (l.kind === "rig") upgradeRig(l); /* 14M: old humanoid skeletons get the knee / waist / bend binding */ set({ solo: [], entered: null, project: p, filePath: path, dirty: false, past: [], future: [], time: 0, selection: null, selectedClip: null }); },
  setTime(t) { set({ time: Math.max(0, t) }); },
  setPlaying(b) { set({ playing: b }); },
  select(id) { set((s) => ({ selectedKey: null, selKeys: [], selPart: s.selection === id ? s.selPart : null, selection: id, selectedClip: null, multi: [], nodeSel: [], activeItem: -1, rigEdit: s.rigEdit === id ? s.rigEdit : null, rigPart: s.rigEdit === id ? s.rigPart : null, kitSel: s.kitSel && s.kitSel.layer === id ? s.kitSel : null, kitMulti: s.kitSel && s.kitSel.layer === id ? s.kitMulti : [], kitScope: s.kitScope && s.kitScope.layer === id ? s.kitScope : null, kitEdit: s.kitEdit && s.kitEdit.layer === id ? s.kitEdit : null })); },
  selectClip(id) { set({ selectedClip: id }); },
  setCameraMode(b) {
    // C: free view from where the shot camera is now; C again: back to the camera
    const s = get();
    set({ cameraMode: b, viewCam: b ? { ...cameraStateAt(s.project.camera, s.time), shake: 0 } : null, viewName: b ? "Free" : "Camera" });
  },
  setAutoKey(b) { set({ autoKey: b }); try { localStorage.setItem("tooner.autoKey", b ? "1" : "0"); } catch { /* ignore */ } },
  keyAllCamera() { const t = get().time, cs = cameraStateAt(get().project.camera, t); get().commit((p) => { for (const k of CAMERA_CHANNELS) p.camera.keys[k] = setKey(p.camera.keys[k] || [], t, cs[k] as number); }, "Key camera"); },
  // the camera as an object you can grab: selected, with a free view pulled back and turned a little, so the camera and its gizmo are in sight
  editCameraInScene() {
    const s = get(), c = cameraStateAt(s.project.camera, s.time);
    set({ selection: "__camera", cameraMode: true, viewCam: { ...c, dist: c.dist * 2.2, yaw: c.yaw + 28, pitch: Math.min(60, c.pitch + 18), roll: 0, shake: 0 }, viewName: "Free" });
  },
  setViewCam(v) { set({ viewCam: v, viewName: v ? "Free" : "Camera" }); },
  // stacking order: bring to front / forward / backward / send to back (an object keeps its place and size on screen)
  arrangeLayer(id, action) { const probe = clone(get().project); if (!arrangeFn(probe, id, action, get().time)) return; get().commit((p) => { arrangeFn(p, id, action, get().time); }, "Arrange"); },
  // Blender's numpad views: look at the scene from the front / back / left / right / top / bottom (the shot camera is not touched)
  setViewPreset(name) {
    const s = get();
    if (name === "camera") { set({ cameraMode: false, viewCam: null, viewName: "Camera" }); return; }
    const base = s.viewCam || { ...cameraStateAt(s.project.camera, s.time), shake: 0 };
    // world: x right, y DOWN, z away. forward = (sin yaw cos pitch, sin pitch, cos yaw cos pitch): yaw 90 looks toward +x (we stand on the left), pitch 90 looks down
    const A = { front: [0, 0], back: [180, 0], left: [90, 0], right: [-90, 0], top: [0, 89.5], bottom: [0, -89.5] }[name];
    set({ cameraMode: true, viewCam: { ...base, yaw: A[0], pitch: A[1], roll: 0, shake: 0 }, viewName: name[0].toUpperCase() + name.slice(1) });
  },
  undo() {
    const { past, project, future } = get();
    if (!past.length) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], dirty: true });
  },
  redo() {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], future: future.slice(1), past: [...past, project], dirty: true });
  },

  addCharacter(type) {
    let id = "";
    get().commit((p) => { const c = newCharacter(p, type); id = c.id; p.layers.push(c); });
    set({ selection: id });
  },
  addFace(char, attach) {
    void loadFace().then(() => get().addFaceNow(char, attach));
  },
  // face kit: the premade kit or your SVG (few-point strokes / shapes, poses on a sheet)
  async addFaceKit(svg, name, attach) {
    const FM = await loadFace();
    let made: ReturnType<typeof FM.newFaceKit>;
    try { made = FM.newFaceKit(svg || undefined, name || undefined); } catch (e) { alert("Could not use this face: " + (e as Error).message); return; }
    const { warnings, ...kit } = made;
    let id = "";
    get().commit((p) => {
      id = "fkit_" + Date.now().toString(36);
      const n = p.layers.filter((l) => l.kind === "facekit").length;
      const host = attach ? p.layers.find((l) => l.id === attach) : null;
      insertUnder(p, { ...kit, id, name: host ? host.name + " face" : kit.set + (n ? " " + (n + 1) : ""), x: p.width / 2 + (n % 3) * 160, y: p.height * 0.45, scale: attach ? 1 : 1.6, attach: attach ? { layer: attach } : null });
    });
    set({ selection: id });
    if (warnings.length) setTimeout(() => alert(warnings.join("\n")), 50);
  },
  // face rig 2.0 from a starter set or an SVG drawn with the naming scheme
  async addFaceRig(src, attach) {
    const FM = await loadFace();
    let made: ReturnType<typeof FM.newFaceRig>;
    try { made = FM.newFaceRig(src); } catch (e) { alert("Could not use this face: " + (e as Error).message); return; }
    const { warnings, ...rig } = made;
    let id = "";
    get().commit((p) => {
      id = "frig_" + Date.now().toString(36);
      const n = p.layers.filter((l) => l.kind === "facerig").length;
      const host = attach ? p.layers.find((l) => l.id === attach) : null;
      insertUnder(p, { ...rig, id, name: host ? host.name + " face" : rig.set + (n ? " " + (n + 1) : ""), x: p.width / 2 + (n % 3) * 140, y: p.height * 0.45, scale: attach ? 1 : 2.4, attach: attach ? { layer: attach } : null });
    });
    set({ selection: id });
    if (warnings.length) setTimeout(() => alert(warnings.join("\n")), 50);
  },
  addFaceNow(char, attach) {
    let id = "";
    get().commit((p) => {
      id = "face_" + Date.now().toString(36);
      const n = p.layers.filter((l) => l.kind === "face").length;
      const host = attach ? p.layers.find((l) => l.id === attach) : null;
      insertUnder(p, { ...newFace(char), id, name: (host ? host.name + " face" : (char || "Face") + (n ? " " + (n + 1) : "")), x: p.width / 2 + (n % 3) * 120, y: p.height * 0.45, scale: attach ? 1 : 2.6, attach: attach ? { layer: attach } : null });
    });
    set({ selection: id });
  },
  // attach / detach / change bone. "keep": the object stays exactly where it is on
  // screen (values that aren't animated take the new offsets, animated ones keep
  // their keys and the difference is stored); "snap": it jumps onto the bone.
  attachProp(id, to, mode) {
    const st = get(), p = st.project, t = st.time;
    const L = p.layers.find((l) => l.id === id);
    if (!L || L.kind !== "prop") return;
    const cam = makeProjector(cameraStateAt(p.camera, t), p.width, p.height);
    const next = clone(L) as PropLayer;
    next.attach = to; next.parents = [];
    const flat = (k: string) => !isTrackAnim(next, k);
    const zero = (k: string, v = 0) => { if (flat(k)) next.tracks[k] = [{ t: 0, v }]; };
    if (to) { zero("ox"); zero("oy"); zero("oz"); } 
    zero("rot"); zero("rx"); zero("ry");
    let comp: NonNullable<PropAttach["comp"]> = {};
    if (mode === "keep") comp = keepPlace(p, L, next, t, cam, to);
    // fold the compensation into values that aren't animated
    const fold = (track: string, c: "ox" | "oy" | "oz" | "rx" | "ry" | "rz") => {
      if (!comp[c] || !flat(track)) return;
      const v0 = next.tracks[track]?.[0]?.v ?? (track === "x" ? p.width / 2 : track === "y" ? p.height / 2 : track === "z" ? L.z : 0);
      next.tracks[track] = [{ t: 0, v: v0 + comp[c]! }]; delete comp[c];
    };
    fold(to ? "ox" : "x", "ox"); fold(to ? "oy" : "y", "oy"); fold(to ? "oz" : "z", "oz"); fold("rot", "rz");
    if (to) next.attach = { ...to, comp: Object.keys(comp).some((k) => Math.abs(comp[k as keyof typeof comp] || 0) > 1e-6) ? comp : undefined };
    else if (Object.values(comp).some((v) => Math.abs(v || 0) > 1e-6)) next.parents = [{ t: -1e9, to: { layer: "", joint: "", comp } }];   // animated values: keep the difference
    get().commit((q) => { const i = q.layers.findIndex((l) => l.id === id); q.layers[i] = next; });
  },
  // from the playhead on, follow another bone (or nothing) without a jump
  async bakePhysics(opts) {
    const [B, PT, JL] = await Promise.all([import("../engine/bake"), import("../engine/particles"), import("../engine/jolt")]);
    if ((opts?.solver ?? get().project.bake?.opts?.solver) !== "classic") await JL.loadJolt();      // 12B: Jolt (WebAssembly) on first use
    const srcs = get().project.layers.flatMap((l) => (l.kind === "prop" && l.model ? [l.model.src] : []));
    let MM: typeof import("../engine/models") | null = null;
    if (srcs.length) { MM = await import("../engine/models"); await Promise.all(srcs.map((q) => MM!.loadModel(q))); }
    let notes: string[] = [];
    get().commit((p) => { const r = B.bakePhysics(p, opts, { MM, fx: (n) => PT.FX_PRESETS.find((f) => f.name.toLowerCase() === n.toLowerCase()) || null }); notes = r.notes; });
    return notes;
  },
  clearBake() { void import("../engine/bake").then((B) => get().commit((p) => B.clearBake(p))); },
  switchPropParent(id, to) {
    const st = get(), p = st.project, t = st.time;
    const L = p.layers.find((l) => l.id === id);
    if (!L || L.kind !== "prop") return;
    const cam = makeProjector(cameraStateAt(p.camera, t), p.width, p.height);
    const comp = keepPlace(p, L, L, t, cam, to);
    get().updateLayer(id, (l) => {
      const P = l as PropLayer;
      P.parents = [...(P.parents || []).filter((q) => Math.abs(q.t - t) > 1e-4), { t, to: to ? { ...to, comp } : { layer: "", joint: "", comp } }].sort((a, b) => a.t - b.t);
    });
  },
  libTab: "anim",
  setLibTab(v) { set({ libTab: v }); },
  addAsset(a, at) {
    if (a.kind === "audio") { if (a.src) get().addAudio(a.src, a.name, a.dur || 1, a.peaks || []); return; }
    if (a.kind === "model") return;                        // kept for the 3D stage
    let id = "";
    const t = get().time;
    get().commit((p) => {
      id = "prop_" + Date.now().toString(36);
      const S = a.sheet, w = a.fx ? 140 : S ? (a.w || 100) / S.cols : a.w || 100, h = a.fx ? 140 : S ? (a.h || 100) / S.rows : a.h || 100;
      const tr = newPropTracks(at ? at[0] : p.width / 2, at ? at[1] : p.height / 2);
      tr.scale = [{ t: 0, v: a.fx ? 1 : Math.round(Math.min(1, (p.height * 0.3) / Math.max(1, h)) * 1000) / 1000 }];
      tr.z = [{ t: 0, v: -10 }];
      p.layers.push({ id, kind: "prop", name: a.name, visible: true, items: clone(a.items || []), w, h, z: -10, tracks: tr, attach: null, ...(S ? { sheet: { ...S } } : {}), ...(a.fx ? { fx: { ...a.fx } } : {}), ...(a.blend && a.blend !== "normal" ? { blend: a.blend } : {}), ...(S || a.fx ? { start: t } : {}) });
    });
    set({ selection: id });
  },
  updateShot(id, fn) { get().commit((p) => { const S = (p.shots || []).find((q) => q.id === id); if (S) { fn(S); p.shots!.sort((a, b) => a.t0 - b.t0); applyShots(p); } }); },
  addLight(preset) {
    const L = newLight(preset);
    get().commit((p) => { L.name = uniqueName(p, L.name); if (L.type === "point") { L.tracks.x = [{ t: 0, v: p.width / 2 + 220 }]; L.tracks.y = [{ t: 0, v: -260 }]; L.tracks.z = [{ t: 0, v: -80 }]; } p.layers.push(L); });
    set({ selection: L.id });
  },
  addHelper(kind, sub) {
    let id = "";
    void import("../engine/helpers").then((Hm) => {
      get().commit((p) => { const L = Hm.newHelper(p, kind, sub); L.name = uniqueName(p, L.name); id = L.id; p.layers.push(L); });
      set({ selection: id });
    });
  },
  addProp(items, w, h, name) {
    let id = "";
    get().commit((p) => {
      id = "prop_" + Date.now().toString(36);
      const scale = Math.min(1, (p.height * 0.3) / Math.max(1, h));
      const tr = newPropTracks(p.width / 2, p.height / 2);
      tr.scale = [{ t: 0, v: Math.round(scale * 1000) / 1000 }];
      tr.z = [{ t: 0, v: -10 }];
      p.layers.push({ id, kind: "prop", name, visible: true, items, w, h, z: -10, tracks: tr, attach: null });
    });
    set({ selection: id });
  },
  addAudio(src, name, srcDur, peaks) {
    let id = "";
    get().commit((p) => {
      id = "aud_" + Date.now().toString(36);
      p.layers.push({ id, kind: "audio", name, visible: true, src, start: get().time, offset: 0, dur: srcDur, srcDur, volume: 1, peaks });
      const end = get().time + srcDur;
      if (end > p.duration) p.duration = Math.ceil(end);
    });
    set({ selection: id });
  },
  addImage(src, w, h, name) {
    let id = "";
    get().commit((p) => { const l = newImageLayer(p, src, w, h, name); id = l.id; p.layers.unshift(l); });
    set({ selection: id });
  },
  duplicateLayer(id) {
    let nid = "";
    get().commit((p) => {
      const i = p.layers.findIndex((l) => l.id === id);
      if (i < 0) return;
      const c = clone(p.layers[i]);
      nid = c.id = c.kind + "_" + Date.now().toString(36);
      c.name = c.name + " copy";
      if ("clips" in c) for (const k of c.clips) k.id = "clip_" + Math.random().toString(36).slice(2);
      if (c.kind === "character" || c.kind === "rig") c.x = c.x.map((k) => ({ ...k, v: k.v + 120 }));
      p.layers.splice(i + 1, 0, c);
    });
    set({ selection: nid });
  },
  deleteSelected() {
    const { selection, selectedClip, selKeys } = get();
    if (selKeys.length) { get().deleteSel(); return; }
    if (selectedClip) { get().deleteClip(selectedClip); return; }
    if (!selection) return;
    get().commit((p) => { const gone = new Set(withDescendants(p, [selection])); p.layers = p.layers.filter((l) => !gone.has(l.id)); });
    set({ selection: null });
  },
  addClip(kind, ref, data) {
    const s = get();
    const ch = selectedAnimated(s) || s.project.layers.find(isAnimated);
    if (!ch) return;
    let cid = "";
    if (ch.keyMode) {
      s.commit((p) => {
        const L = p.layers.find((l) => l.id === ch.id) as Animated;
        if (L.kind === "rig" && L.skeleton?.library === false) { L.skeleton.library = true; L.skeleton.clipOwns = true; }      // 14M: adding a clip / pose to a shot-pack rig (library off) turns the library on for it
        const end = insertClipKeys(L, kind, ref, data, s.time, charTypeOf(L));
        if (end > p.duration) p.duration = Math.ceil(end);
      });
      set({ selection: ch.id });
      return;
    }
    s.commit((p) => {
      const L = p.layers.find((l) => l.id === ch.id) as Animated;
      if (L.kind === "rig" && L.skeleton?.library === false) { L.skeleton.library = true; L.skeleton.clipOwns = true; }      // 14M
      // start at the playhead, or right after the clip under it
      let start = s.time;
      for (const c of L.clips) if (c.start <= start + 1e-6 && c.start + c.dur > start + 1e-6) start = c.start + c.dur;
      const clip = makeClip(kind, ref, start, data);
      cid = clip.id;
      if (s.keepFacing && L.clips.length && start > 0) {
        // face the same way as the pose just before it: same front / side amount, same direction
        const prev = poseAt(L, Math.max(0, start - 1e-3));
        clip.fv = Math.round(frontWeight(prev) * 1000) / 1000;
        const under = sortedClips(L).filter((c) => c.start < start - 1e-6).pop();
        if (under) clip.mirror = !!under.mirror;
      }
      L.clips.push(clip);
      const end = projectEnd(p);
      if (end > p.duration) p.duration = Math.ceil(end);
    });
    set({ selection: ch.id, selectedClip: cid });
  },
  updateClip(id, patch) {
    get().commit((p) => {
      for (const l of p.layers) if (isAnimated(l)) for (const c of l.clips) if (c.id === id) Object.assign(c, patch);
      const end = projectEnd(p);
      if (end > p.duration) p.duration = Math.ceil(end);
    });
  },
  deleteClip(id) {
    // a shot ("shot:<id>") or a caption cue ("cue:<layer>:<id>")
    if (id.startsWith("shot:")) { get().commit((p) => { p.shots = (p.shots || []).filter((q) => q.id !== id.slice(5)); if (p.shots.length) applyShots(p); else p.shots = undefined; }); set({ selectedClip: null }); return; }
    if (id.startsWith("cue:")) { const [, lid, cid] = id.split(":"); get().commit((p) => { const L = p.layers.find((l) => l.id === lid); if (L && L.kind === "caption") L.cues = L.cues.filter((c) => c.id !== cid); }); set({ selectedClip: null }); return; }
    // face blocks: "expr:<layer>:<id>" (an expression and all it added), "fx:<layer>:<id>" (one emotion mark)
    if (id.startsWith("expr:") || id.startsWith("fx:")) {
      const [kind, lid, xid] = id.split(":");
      const FM = faceMod();
      get().commit((p) => {
        const L = p.layers.find((l) => l.id === lid);
        if (L && L.kind === "facekit") { if (FM) FM.kitRemoveExpr(L, xid); return; }
        if (!L || (L.kind !== "face" && L.kind !== "facerig")) return;
        if (kind === "fx") L.extras = L.extras.filter((x) => x.id !== xid);
        else if (FM && L.kind === "face") FM.removeExpr(L, xid);
        else if (FM && L.kind === "facerig") FM.rigRemoveExpr(L, xid);
      });
      set({ selectedClip: null });
      return;
    }
    get().commit((p) => { for (const l of p.layers) if (isAnimated(l)) l.clips = l.clips.filter((c) => c.id !== id); });
    set({ selectedClip: null });
  },
  updateLayer(id, fn) { get().commit((p) => { const l = p.layers.find((x) => x.id === id); if (l) fn(l); }); },
  keyCharacter(id, prop, v) {
    const t = get().time;
    get().commit((p) => {
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      // stopwatch off: one value for the whole timeline; on: key at the playhead
      if (isAnimProp(l, prop)) l[prop] = setKey(l[prop], t, v);
      else l[prop] = [{ t: 0, v }];
    });
  },
  toggleAnim(id, prop) {
    const t = get().time;
    get().commit((p) => {
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      const v = evalKeys(l[prop], t, 0);
      const on = !isAnimProp(l, prop);
      l.anim = { ...(l.anim || {}), [prop]: on };
      l[prop] = on ? [{ t, v, ease: "smooth" }] : [{ t: 0, v }];
    });
  },
  toggleKeyAt(id, prop) {
    const t = get().time;
    get().commit((p) => {
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      if (!isAnimProp(l, prop)) { l.anim = { ...(l.anim || {}), [prop]: true }; l[prop] = [{ t, v: evalKeys(l[prop], t, 0), ease: "smooth" }]; return; }
      const has = l[prop].some((k) => near(k.t, t));
      if (has) { const rest = l[prop].filter((k) => !near(k.t, t)); l[prop] = rest.length ? rest : [{ t: 0, v: evalKeys(l[prop], t, 0) }]; }
      else l[prop] = setKey(l[prop], t, evalKeys(l[prop], t, 0));
    });
  },
  toggleCamAnim(prop) {
    const t = get().time;
    get().commit((p) => {
      const v = camValue(p.camera, t, prop);
      if (p.camera.keys[prop]?.length) { delete p.camera.keys[prop]; p.camera.base[prop] = v; }
      else p.camera.keys[prop] = [{ t, v, ease: "smooth" }];
    });
  },
  toggleCamKeyAt(prop) {
    const t = get().time;
    get().commit((p) => {
      const v = camValue(p.camera, t, prop);
      const list = p.camera.keys[prop] || [];
      if (list.some((k) => near(k.t, t))) {
        const rest = list.filter((k) => !near(k.t, t));
        if (rest.length) p.camera.keys[prop] = rest; else { delete p.camera.keys[prop]; p.camera.base[prop] = v; }
      } else p.camera.keys[prop] = setKey(list, t, v);
    });
  },
  resetCamera() {
    get().commit((p) => { p.camera = defaultCamera(p.width, p.height); });
  },
  selectedKey: null,
  selKeys: [],
  selectKey(k, add) {
    if (!k) { set({ selectedKey: null, selKeys: [] }); return; }
    const cur = get().selKeys;
    const same = (a: KeyRef) => a.owner === k.owner && a.track === k.track && near(a.t, k.t);
    const next = add ? (cur.some(same) ? cur.filter((a) => !same(a)) : [...cur, k]) : [k];
    set({ selKeys: next, selectedKey: next[0] || null, selectedClip: null });
  },
  setSelKeys(k) { set({ selKeys: k, selectedKey: k[0] || null }); },
  moveKeys(owner, t0, t1, base, track) {
    const src = base || get().project;
    const next = clone(src);
    for (const list of keyLists(next, owner, track)) {
      const moving = list.filter((k) => near(k.t, t0));
      if (!moving.length) continue;
      const keep = list.filter((k) => !near(k.t, t0) && !near(k.t, t1));
      for (const k of moving) k.t = Math.max(0, t1);
      list.length = 0; list.push(...keep, ...moving); list.sort((a, b) => a.t - b.t);
    }
    if (base) set({ project: next }); else get().commit((p) => { Object.assign(p, next); });
  },
  moveSel(dt, base, refs) { get().retimeSel((t) => t + dt, base, refs); },
  retimeSel(fn, base, refs) {
    const next = clone(base);
    for (const r of refs) for (const list of keyLists(next, r.owner, r.track)) {
      for (const k of list) if (near(k.t, r.t) && !(k as Key<number> & { _m?: boolean })._m) { k.t = Math.max(0, fn(r.t)); (k as Key<number> & { _m?: boolean })._m = true; }
    }
    // clean marks, keep lists sorted, later keys win on collisions
    for (const r of refs) for (const list of keyLists(next, r.owner, r.track)) {
      for (const k of list) delete (k as Key<number> & { _m?: boolean })._m;
      list.sort((a, b) => a.t - b.t);
      for (let i = list.length - 1; i > 0; i--) if (near(list[i].t, list[i - 1].t)) list.splice(i - 1, 1);
    }
    set({ project: next, selKeys: refs.map((r) => ({ ...r, t: Math.max(0, fn(r.t)) })), selectedKey: refs[0] ? { ...refs[0], t: Math.max(0, fn(refs[0].t)) } : null });
  },
  deleteKeysAt(owner, t, track) {
    get().commit((p) => {
      if (owner === "camera") {
        for (const k of Object.keys(p.camera.keys) as (keyof CameraState)[]) {
          if (track && "cam." + k !== track) continue;
          const list = p.camera.keys[k]!;
          const v = camValue(p.camera, t, k);
          const rest = list.filter((x) => !near(x.t, t));
          if (rest.length) p.camera.keys[k] = rest; else if (list.length) { delete p.camera.keys[k]; p.camera.base[k] = v; }
        }
        return;
      }
      const fk = p.layers.find((x) => x.id === owner);
      if (fk && fk.kind === "facekit") {
        for (const id of Object.keys(fk.poseKeys)) if (!track || track === "pose." + id) fk.poseKeys[id] = fk.poseKeys[id].filter((x) => !near(x.t, t));
        for (const q of fk.parts) for (const y of q.layers) if (y.pathKeys?.length && (!track || track === "path." + q.id + "." + y.role)) y.pathKeys = y.pathKeys.filter((x) => !near(x.t, t));
        for (const k of Object.keys(fk.tracks)) if (isTrackAnim(fk, k) && (!track || track === k)) { const list = fk.tracks[k], rest = list.filter((x) => !near(x.t, t)); fk.tracks[k] = rest.length ? rest : [{ t: 0, v: evalKeys(list, t, 0) }]; }
        return;
      }
      const l = p.layers.find((x) => x.id === owner) as Animated | undefined;
      if (!l) return;
      for (const k of PLACE_PROPS) if (isAnimProp(l, k) && (!track || track === "pos." + k)) {
        const rest = l[k].filter((x) => !near(x.t, t));
        l[k] = rest.length ? rest : [{ t: 0, v: evalKeys(l[k], t, 0) }];
      }
      for (const k of Object.keys(l.tracks || {})) if (isTrackAnim(l, k) && (!track || track === k)) {
        const list = l.tracks![k];
        const rest = list.filter((x) => !near(x.t, t));
        l.tracks![k] = rest.length ? rest : [{ t: 0, v: evalKeys(list, t, 0) }];
      }
      settle(p, owner);
    });
    set({ selectedKey: null, selKeys: [] });
  },
  deleteSel() {
    const refs = get().selKeys;
    if (!refs.length) return;
    get().commit((p) => {
      for (const r of refs) {
        for (const list of keyLists(p, r.owner, r.track)) {
          const keepV = evalKeys(list, r.t, 0);
          const rest = list.filter((x) => !near(x.t, r.t));
          list.length = 0;
          list.push(...(rest.length || r.track?.startsWith("paint.") || r.track?.startsWith("face.") || r.track?.startsWith("pose.") || r.track?.startsWith("path.") || !r.track ? rest : [{ t: 0, v: keepV }]));
        }
      }
    });
    set({ selectedKey: null, selKeys: [] });
  },
  setKeysEase(owner, t, ease, track) {
    const refs = get().selKeys.length ? get().selKeys : [{ owner, t, track }];
    get().commit((p) => { for (const r of refs) for (const list of keyLists(p, r.owner, r.track)) for (const k of list) if (near(k.t, r.t)) k.ease = ease; });
  },
  setKeyValue(r, v) {
    get().commit((p) => { for (const list of keyLists(p, r.owner, r.track)) for (const k of list) if (near(k.t, r.t)) k.v = v; });
  },
  simplify(id) {
    get().commit((p) => { const l = p.layers.find((x) => x.id === id) as Animated | undefined; if (l) simplifyTracks(l); });
  },
  copySel() {
    const s = get(), refs = s.selKeys;
    if (!refs.length) return;
    const t0 = Math.min(...refs.map((r) => r.t));
    clipboard = [];
    for (const r of refs) {
      if (!r.track || r.owner === "camera" || r.track.startsWith("paint.") || r.track.startsWith("face.")) continue;
      // face kit pose / path keys are copied whole (pose name, blend, point offsets)
      for (const list of keyLists(s.project, r.owner, r.track)) for (const k of list) if (near(k.t, r.t)) clipboard.push({ track: r.track, dt: r.t - t0, v: k.v, ease: k.ease, key: r.track.startsWith("pose.") || r.track.startsWith("path.") ? clone(k as unknown as Record<string, unknown>) : undefined });
    }
  },
  pasteKeys() {
    const s = get();
    const id = s.selection, t = s.time;
    if (!clipboard.length || !id) return;
    s.commit((p) => {
      const fk = p.layers.find((x) => x.id === id);
      if (fk && fk.kind === "facekit") {
        for (const c of clipboard) {
          const at = t + c.dt;
          if (c.track.startsWith("pose.") && c.key) {
            const pid = c.track.slice(5), part = fk.parts.find((q) => q.id === pid);
            if (!part || !part.poses.includes(String(c.key.v))) continue;
            const { src: _src, ...k } = c.key as { src?: string } & Record<string, unknown>; void _src;
            fk.poseKeys[pid] = [...(fk.poseKeys[pid] || []).filter((q) => !near(q.t, at)), { ...(k as unknown as FaceKitLayer["poseKeys"][string][number]), t: at }].sort((a, b) => a.t - b.t);
          } else if (c.track.startsWith("path.") && c.key) {
            const [, pid, role] = c.track.split(".");
            const ly = fk.parts.find((q) => q.id === pid)?.layers.find((q) => q.role === role);
            const key = c.key as { d: number[]; ease?: Ease; pose?: string };
            if (!ly) continue;
            ly.pathKeys = [...(ly.pathKeys || []).filter((q) => !(near(q.t, at) && q.pose === key.pose)), { ...key, t: at }].sort((a, b) => a.t - b.t);
          } else if (c.track.startsWith("fk.")) {
            fk.trackAnim = { ...(fk.trackAnim || {}), [c.track]: true };
            fk.tracks[c.track] = setKey(fk.tracks[c.track] && isTrackAnim(fk, c.track) ? fk.tracks[c.track] : [], at, c.v, c.ease);
          }
        }
        return;
      }
      const l = fk as Animated | undefined;
      if (!l || !isAnimated(l)) return;
      for (const c of clipboard) {
        if (c.track.startsWith("pos.")) { const k = c.track.slice(4) as PlaceProp; l.anim = { ...(l.anim || {}), [k]: true }; l[k] = setKey(isAnimProp(l, k) ? l[k] : [], t + c.dt, c.v, c.ease); }
        else { l.tracks = l.tracks || {}; l.trackAnim = { ...(l.trackAnim || {}), [c.track]: true }; l.tracks[c.track] = setKey(l.tracks[c.track] && isTrackAnim(l, c.track) ? l.tracks[c.track] : [], t + c.dt, c.v, c.ease); }
      }
    });
  },
  selPart: null,
  gizmoAuto: true,
  setSelPart(p) { set((s) => ({ selPart: p, gizmoAuto: s.selPart === p ? s.gizmoAuto : true })); },
  nudgeTracks(id, d, base) {
    const t = get().time;
    const apply = (p: Project) => {
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      const ak = get().autoKey;       // Auto-key: the dragged track gets a key at the playhead
      for (const [k, v] of Object.entries(d)) if (Math.abs(v) > 1e-9) { if (ak && !isTrackAnim(l, k)) { const v0 = trackAt(l, k, t); l.trackAnim = { ...(l.trackAnim || {}), [k]: true }; l.tracks = { ...(l.tracks || {}), [k]: [{ t, v: v0, ease: "smooth" }] }; } setTrack(l, k, t, trackAt(l, k, t) + v); }
    };
    if (base) { const next = clone(base); apply(next); set({ project: next }); }
    else get().commit(apply);
  },
  setTrackValue(id, track, v) {
    const t = get().time;
    get().commit((p) => { const l = p.layers.find((x) => x.id === id) as Animated | undefined; if (l) setTrack(l, track, t, v); });
  },
  toggleTrackAnim(id, track) {
    const t = get().time;
    get().commit((p) => {
      const G = p.layers.find((x) => x.id === id);
      if (G && G.kind === "group") { toggleGroupAnim(G, track as GroupChannel, t); return; }
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      const v = trackAt(l, track, t), on = !isTrackAnim(l, track);
      l.trackAnim = { ...(l.trackAnim || {}), [track]: on };
      l.tracks = { ...(l.tracks || {}), [track]: on ? [{ t, v, ease: track.startsWith("hg") ? "hold" : "smooth" }] : [{ t: 0, v }] };
    });
  },
  toggleTrackKeyAt(id, track) {
    const t = get().time;
    get().commit((p) => {
      const G = p.layers.find((x) => x.id === id);
      if (G && G.kind === "group") {
        const k = track as GroupChannel, list = G.tracks?.[k];
        if (!isGroupAnim(G, k)) toggleGroupAnim(G, k, t);
        else if (list!.some((q) => near(q.t, t))) { const rest = list!.filter((q) => !near(q.t, t)); if (rest.length) G.tracks![k] = rest; else toggleGroupAnim(G, k, t); }
        else G.tracks![k] = setKey(list!, t, groupVal(G, k, t));
        return;
      }
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      const v = trackAt(l, track, t);
      l.tracks = l.tracks || {};
      if (!isTrackAnim(l, track)) { l.trackAnim = { ...(l.trackAnim || {}), [track]: true }; l.tracks[track] = [{ t, v, ease: "smooth" }]; return; }
      const list = l.tracks[track] || [];
      if (list.some((k) => near(k.t, t))) { const rest = list.filter((k) => !near(k.t, t)); l.tracks[track] = rest.length ? rest : [{ t: 0, v }]; }
      else l.tracks[track] = setKey(list, t, v, track.startsWith("hg") ? "hold" : "smooth");
    });
  },
  bake(id) {
    get().commit((p) => {
      const l = p.layers.find((x) => x.id === id) as Animated | undefined;
      if (!l) return;
      bakeLayer(l, charTypeOf(l), (t) => evalKeys(l.yaw, t, 0));
    });
    set({ selectedClip: null });
  },
  paintKeyOp(id, track, op) {
    const t = get().time;
    get().commit((p) => {
      const l = p.layers.find((x) => x.id === id);
      if (!l) return;
      // get / set the paint + its keys for this track
      let cur: Paint | null = null, keys: PaintKey[] | undefined, put: (pp: Paint, k: PaintKey[] | undefined) => void = () => {};
      if (l.kind === "character" && track === "paint.head") { cur = l.look.headPaint || { type: "solid", color: l.look.headFill }; keys = l.look.headPaintKeys; put = (pp, k) => { l.look.headPaint = pp; l.look.headPaintKeys = k; }; }
      if (l.kind === "character" && track === "paint.body") { cur = l.look.bodyPaint || { type: "solid", color: l.look.bodyFill || "#ffffff" }; keys = l.look.bodyPaintKeys; put = (pp, k) => { l.look.bodyPaint = pp; l.look.bodyPaintKeys = k; }; }
      if (l.kind === "shape") { const it = l.appearance.items[Number(track.slice(6))]; if (it) { cur = it.paint; keys = it.paintKeys; put = (pp, k) => { it.paint = pp; it.paintKeys = k; }; } }
      if (!cur) return;
      const now = paintAt(cur, keys, t);
      if (op === "off") { put(now, undefined); return; }
      const at = keys?.find((k) => near(k.t, t));
      if (at) { const rest = (keys || []).filter((k) => k !== at); put(rest.length ? cur : now, rest.length ? rest : undefined); }
      else put(cur, [...(keys || []), { t, paint: now, ease: "smooth" as Ease }].sort((a, b) => a.t - b.t));
    });
  },
  toggleLock(id, track) {
    get().commit((p) => { const l = p.layers.find((x) => x.id === id) as Animated | undefined; if (l) l.locks = (l.locks || []).includes(track) ? (l.locks || []).filter((x) => x !== track) : [...(l.locks || []), track]; });
  },
  togglePin(id, pin) {
    get().commit((p) => { const l = p.layers.find((x) => x.id === id) as Animated | undefined; if (l) l.pins = (l.pins || []).includes(pin) ? (l.pins || []).filter((x) => x !== pin) : [...(l.pins || []), pin]; });
  },

  keyCamera(prop, v) {
    const t = get().time;
    get().commit((p) => { p.camera.keys[prop] = setKey(p.camera.keys[prop] || [], t, v); });
  },
  setCameraBase(patch) { const t = get().time, ak = get().autoKey; get().commit((p) => { applyCameraPatch(p, t, patch, ak); }); },
  markSaved(path) { set({ filePath: path, dirty: false }); },
  // export/playback length = the project duration (adding or moving clips past it extends it)
  totalDuration() { return get().project.duration; }
}));

// Panels (inspector, timeline rows, toolbar) subscribe through this hook: while
// playing, a change that only moves the playhead reaches them at most ~8 times a
// second instead of every frame (the canvas and the playhead still update every
// frame). Any other change - and pausing - goes through at once.
let panelState: State = useStore.getState();
let panelTimer: ReturnType<typeof setTimeout> | null = null;
let panelLast = 0;
const panelSubs = new Set<() => void>();
const PANEL_MS = 120;
function onlyTimeMoved(a: State, b: State) {
  for (const k in b) if (k !== "time" && (a as unknown as Record<string, unknown>)[k] !== (b as unknown as Record<string, unknown>)[k]) return false;
  return true;
}
function flushPanel() {
  panelTimer = null; panelLast = performance.now();
  panelState = useStore.getState();
  for (const f of panelSubs) f();
}
useStore.subscribe((next) => {
  if (next === panelState) return;
  if (next.playing && onlyTimeMoved(panelState, next)) {
    if (!panelTimer) panelTimer = setTimeout(flushPanel, Math.max(0, PANEL_MS - (performance.now() - panelLast)));
    return;
  }
  if (panelTimer) { clearTimeout(panelTimer); panelTimer = null; }
  flushPanel();
});
// a layer that sits on a character (a face) goes right under it, after its other children
export interface KitSel { layer: string; part: string; role?: string }
export function insertUnder(p: Project, l: Layer) {
  const host = (l as { attach?: { layer: string } | null }).attach?.layer;
  const i = host ? p.layers.findIndex((q) => q.id === host) : -1;
  if (i < 0) { p.layers.push(l); return; }
  let j = i + 1;
  while (j < p.layers.length && (p.layers[j] as { attach?: { layer: string } | null }).attach?.layer === host) j++;
  p.layers.splice(j, 0, l);
}
export function usePanelStore(): State {
  return useSyncExternalStore((cb) => { panelSubs.add(cb); return () => { panelSubs.delete(cb); }; }, () => panelState);
}
// the playhead itself (for the few small components that must follow every frame)
export const useTime = () => useStore((s) => s.time);

// first-run demo scene so the app opens with something alive
export function demoProject(): Project {
  const p = newProject();
  p.name = "Welcome";
  const a = newCharacter(p, "man");
  a.x = [{ t: 0, v: 520 }];
  a.clips.push({ ...makeClip("anim", "walk", 0), dur: 3 });
  a.clips.push({ ...makeClip("anim", "wave", 3), dur: 2 });
  const b = newCharacter(p, "woman");
  b.x = [{ t: 0, v: 1350 }]; b.yaw = [{ t: 0, v: 180 }];
  b.clips.push({ ...makeClip("anim", "idle", 0), dur: 2.5 });
  b.clips.push({ ...makeClip("anim", "talk", 2.5), dur: 2.5 });
  p.layers.push(a, b);
  p.duration = 5;
  void SR;
  return p;
}
