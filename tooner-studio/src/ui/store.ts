// App state: the project, playhead, selection and undo/redo history.
import { create } from "zustand";
import { SR, type Anim, type Pose } from "../core/sr";
import { evalKeys, setKey } from "../engine/keys";
import { cameraStateAt } from "../engine/camera";
import { makeClip, newCharacter, newImageLayer, newProject, newRigLayer, projectEnd } from "../engine/project";
import type { ImportedArt } from "../rig/svg";
import type { Animated, CameraState, CharacterLayer, Clip, Ease, Key, Layer, Project } from "../engine/types";
import { defaultCamera } from "../engine/camera";

const MAX_UNDO = 100;

export type Tool = "select" | "direct" | "pen" | "rect" | "ellipse" | "polygon" | "star" | "line" | "width";

export interface State {
  project: Project;
  tool: Tool;
  multi: string[];               // extra selected layers (Shift+click) for boolean ops
  nodeSel: string[];             // selected path nodes "pathIndex:nodeIndex" (Direct Select)
  activeItem: number;            // appearance item being edited / used by the Width tool
  setTool: (t: Tool) => void;
  toggleMulti: (id: string) => void;
  setNodeSel: (n: string[]) => void;
  setActiveItem: (i: number) => void;
  filePath: string | null;
  dirty: boolean;
  time: number;
  playing: boolean;
  selection: string | null;      // layer id
  selectedClip: string | null;
  cameraMode: boolean;           // viewport drags orbit the camera
  rigEdit: string | null;        // rig layer whose pivots are being edited (shown unposed)
  pivotSel: string[];            // selected pivots while editing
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
  undo: () => void;
  redo: () => void;
  // editing helpers
  addCharacter: (type: string) => void;
  addImage: (src: string, w: number, h: number, name: string) => void;
  deleteSelected: () => void;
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
  selectedKey: { owner: string; t: number } | null;                 // owner = layer id or "camera"
  selectKey: (k: { owner: string; t: number } | null) => void;
  moveKeys: (owner: string, t0: number, t1: number, base?: Project) => void;
  deleteKeysAt: (owner: string, t: number) => void;
  setKeysEase: (owner: string, t: number, ease: Ease) => void;
  keyCamera: (prop: keyof CameraState, v: number) => void;
  setCameraBase: (patch: Partial<CameraState>) => void;
  markSaved: (path: string) => void;
  totalDuration: () => number;
}

function clone<T>(o: T): T { return typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o)); }
export function selectedCharacter(s: State): CharacterLayer | null {
  const l = s.project.layers.find((x) => x.id === s.selection);
  return l && l.kind === "character" ? l : null;
}
export type PlaceProp = "x" | "z" | "yaw";
export const PLACE_PROPS: PlaceProp[] = ["x", "z", "yaw"];
// stopwatch state (older projects: more than one key = animated)
export const isAnimProp = (l: Animated, k: PlaceProp) => l.anim?.[k] ?? l[k].length > 1;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
// every key list of an owner: layer placement props or camera props
function keyLists(p: Project, owner: string): Key<number>[][] {
  if (owner === "camera") return Object.values(p.camera.keys).filter(Boolean) as Key<number>[][];
  const l = p.layers.find((x) => x.id === owner);
  if (!l || (l.kind !== "character" && l.kind !== "rig")) return [];
  return PLACE_PROPS.filter((k) => isAnimProp(l, k)).map((k) => l[k]);
}
export function keyTimes(p: Project, owner: string): number[] {
  const out: number[] = [];
  for (const list of keyLists(p, owner)) for (const k of list) if (!out.some((t) => near(t, k.t))) out.push(k.t);
  return out.sort((a, b) => a - b);
}
export const isAnimated = (l: Layer): l is Animated => l.kind === "character" || l.kind === "rig";
export function selectedAnimated(s: State): Animated | null {
  const l = s.project.layers.find((x) => x.id === s.selection);
  return l && isAnimated(l) ? l : null;
}

export const useStore = create<State>((set, get) => ({
  project: newProject(),
  tool: "select",
  multi: [],
  nodeSel: [],
  activeItem: -1,
  setTool(t) { set({ tool: t, nodeSel: [] }); },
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
  rigEdit: null,
  pivotSel: [],
  rigPart: null,
  setRigEdit(id) { set({ rigEdit: id, pivotSel: [], nodeSel: [] }); },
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
    set((s) => ({ project: next, past: [...s.past.slice(-MAX_UNDO + 1), prev], future: [], dirty: true }));
  },
  load(p, path = null) { set({ project: p, filePath: path, dirty: false, past: [], future: [], time: 0, selection: null, selectedClip: null }); },
  setTime(t) { set({ time: Math.max(0, t) }); },
  setPlaying(b) { set({ playing: b }); },
  select(id) { set((s) => ({ selectedKey: null, selection: id, selectedClip: null, multi: [], nodeSel: [], activeItem: -1, rigEdit: s.rigEdit === id ? s.rigEdit : null, rigPart: s.rigEdit === id ? s.rigPart : null })); },
  selectClip(id) { set({ selectedClip: id }); },
  setCameraMode(b) { set({ cameraMode: b }); },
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
  addImage(src, w, h, name) {
    let id = "";
    get().commit((p) => { const l = newImageLayer(p, src, w, h, name); id = l.id; p.layers.unshift(l); });
    set({ selection: id });
  },
  deleteSelected() {
    const { selection, selectedClip, selectedKey } = get();
    if (selectedKey) { get().deleteKeysAt(selectedKey.owner, selectedKey.t); return; }
    if (selectedClip) { get().deleteClip(selectedClip); return; }
    if (!selection) return;
    get().commit((p) => { p.layers = p.layers.filter((l) => l.id !== selection); });
    set({ selection: null });
  },
  addClip(kind, ref, data) {
    const s = get();
    const ch = selectedAnimated(s) || s.project.layers.find(isAnimated);
    if (!ch) return;
    let cid = "";
    s.commit((p) => {
      const L = p.layers.find((l) => l.id === ch.id) as Animated;
      // start at the playhead, or right after the clip under it
      let start = s.time;
      for (const c of L.clips) if (c.start <= start + 1e-6 && c.start + c.dur > start + 1e-6) start = c.start + c.dur;
      const clip = makeClip(kind, ref, start, data);
      cid = clip.id;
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
      const v = cameraStateAt({ ...p.camera, shake: 0 }, t)[prop];
      if (p.camera.keys[prop]?.length) { delete p.camera.keys[prop]; p.camera.base[prop] = v; }
      else p.camera.keys[prop] = [{ t, v, ease: "smooth" }];
    });
  },
  toggleCamKeyAt(prop) {
    const t = get().time;
    get().commit((p) => {
      const v = cameraStateAt({ ...p.camera, shake: 0 }, t)[prop];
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
  selectKey(k) { set({ selectedKey: k, selectedClip: null }); },
  moveKeys(owner, t0, t1, base) {
    const src = base || get().project;
    const next = clone(src);
    for (const list of keyLists(next, owner)) {
      const moving = list.filter((k) => near(k.t, t0));
      if (!moving.length) continue;
      const keep = list.filter((k) => !near(k.t, t0) && !near(k.t, t1));
      for (const k of moving) k.t = Math.max(0, t1);
      list.length = 0; list.push(...keep, ...moving); list.sort((a, b) => a.t - b.t);
    }
    if (base) set({ project: next }); else get().commit((p) => { Object.assign(p, next); });
  },
  deleteKeysAt(owner, t) {
    get().commit((p) => {
      if (owner === "camera") {
        for (const k of Object.keys(p.camera.keys) as (keyof CameraState)[]) {
          const list = p.camera.keys[k]!;
          const v = cameraStateAt({ ...p.camera, shake: 0 }, t)[k];
          const rest = list.filter((x) => !near(x.t, t));
          if (rest.length) p.camera.keys[k] = rest; else if (list.length) { delete p.camera.keys[k]; p.camera.base[k] = v; }
        }
        return;
      }
      const l = p.layers.find((x) => x.id === owner) as Animated | undefined;
      if (!l) return;
      for (const k of PLACE_PROPS) if (isAnimProp(l, k)) {
        const rest = l[k].filter((x) => !near(x.t, t));
        l[k] = rest.length ? rest : [{ t: 0, v: evalKeys(l[k], t, 0) }];
      }
    });
    set({ selectedKey: null });
  },
  setKeysEase(owner, t, ease) {
    get().commit((p) => { for (const list of keyLists(p, owner)) for (const k of list) if (near(k.t, t)) k.ease = ease; });
  },
  keyCamera(prop, v) {
    const t = get().time;
    get().commit((p) => { p.camera.keys[prop] = setKey(p.camera.keys[prop] || [], t, v); });
  },
  setCameraBase(patch) {
    const t = get().time;
    get().commit((p) => {
      for (const k of Object.keys(patch) as (keyof CameraState)[]) {
        const v = patch[k] as number;
        const keys = p.camera.keys[k];
        if (keys && keys.length) p.camera.keys[k] = setKey(keys, t, v);   // animated: edit at playhead
        else p.camera.base[k] = v;
      }
    });
  },
  markSaved(path) { set({ filePath: path, dirty: false }); },
  // export/playback length = the project duration (adding or moving clips past it extends it)
  totalDuration() { return get().project.duration; }
}));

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
