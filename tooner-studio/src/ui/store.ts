// App state: the project, playhead, selection and undo/redo history.
import { create } from "zustand";
import { SR, type Anim, type Pose } from "../core/sr";
import { setKey } from "../engine/keys";
import { makeClip, newCharacter, newImageLayer, newProject, newRigLayer, projectEnd } from "../engine/project";
import type { ImportedArt } from "../rig/svg";
import type { Animated, CameraState, CharacterLayer, Clip, Layer, Project } from "../engine/types";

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
  setRigEdit(id) { set({ rigEdit: id }); },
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
  select(id) { set((s) => ({ selection: id, selectedClip: null, multi: [], nodeSel: [], activeItem: -1, rigEdit: s.rigEdit === id ? s.rigEdit : null })); },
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
    const { selection, selectedClip } = get();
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
      // a single key acts as the static value; more keys animate
      if (l[prop].length <= 1 && t === 0) l[prop] = [{ t: 0, v }];
      else l[prop] = setKey(l[prop], t, v);
    });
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
