// Named commands with JSON data (story / node system): every story node compiles to these, the text script maps onto them and they can be
// run on their own (window.__t2.run in tests, later the assistant). Each command writes keyframes / nodes into the scene; nothing else.
import { CAMK, readVal, valueAt, writeVal, type Ease, type Key } from "./anim";
import { geomBox } from "./geom";
import type { Id, Scene, SceneNode, ShapeNode, GroupNode } from "./types";

export type EaseName = "ease" | "linear" | "hold";
interface Timed { f0: number; f1: number; ease?: EaseName }
export type Cmd =
  | ({ cmd: "moveTo"; target: Id; x: number; y: number } & Timed)
  | ({ cmd: "moveBy"; target: Id; x: number; y: number } & Timed)
  | ({ cmd: "jump"; target: Id; amount: number } & Timed)
  | ({ cmd: "shake"; target: Id; amount: number } & Timed)
  | ({ cmd: "spin"; target: Id; amount: number } & Timed)
  | ({ cmd: "scaleTo"; target: Id; amount: number } & Timed)
  | ({ cmd: "grow"; target: Id } & Timed)
  | ({ cmd: "fadeIn"; target: Id } & Timed)
  | ({ cmd: "fadeOut"; target: Id } & Timed)
  | ({ cmd: "appear"; target: Id } & Timed)
  | ({ cmd: "disappear"; target: Id } & Timed)
  | ({ cmd: "say"; id: Id; who?: Id; text: string; style: "caption" | "bubble"; size?: number } & Timed)
  | ({ cmd: "camMove"; x?: number; y?: number; zoom?: number } & Timed)
  | ({ cmd: "camCut"; x?: number; y?: number; zoom?: number } & Timed)
  | ({ cmd: "camShake"; amount: number } & Timed)
  | ({ cmd: "transition"; id: Id; kind: "fade" | "flash" | "dip" | "cut" } & Timed)
  | ({ cmd: "show"; target: Id; on: boolean } & Timed);
export const ACTION_VERBS = ["moveTo", "moveBy", "jump", "shake", "spin", "scaleTo", "grow", "fadeIn", "fadeOut", "appear", "disappear"] as const;
export type ActionVerb = (typeof ACTION_VERBS)[number];

// ---- the runner -------------------------------------------------------------------------------------------------
export interface RunCtx { base: Scene; owned: Set<string>; rest: Record<string, number | string>; follow?: { id: Id; who: Id; dx: number; dy: number; f0: number; f1: number }[] }      // base = the scene before any story keys (start values); owned = "id|prop" tracks written; rest = their values before the story
const io = (e?: EaseName): { i: "linear" | "ease"; o: Ease } => (e === "linear" ? { i: "linear", o: "linear" } : e === "hold" ? { i: "linear", o: "hold" } : { i: "ease", o: "ease" });
function key(s: Scene, c: RunCtx, id: Id, p: string, f: number, v: number | string, e?: EaseName): Scene {
  const A = s.anim!, tr = { ...(A.tracks[id] ?? {}) }, ks: Key[] = [...(tr[p] ?? [])].filter((k) => k.f !== Math.round(f));
  ks.push({ f: Math.max(0, Math.round(f)), v, ...io(e) }); ks.sort((a, b) => a.f - b.f);
  tr[p] = ks; const k = id + "|" + p; c.owned.add(k);
  if (!(k in c.rest)) { const r = readVal(c.base, id, p); if (r !== undefined) c.rest[k] = r; }
  return { ...s, anim: { ...A, tracks: { ...A.tracks, [id]: tr } } };
}
// the value a property has at frame f so far (earlier commands' keys, else the start value)
function cur(s: Scene, c: RunCtx, id: Id, p: string, f: number): number {
  const ks = s.anim?.tracks[id]?.[p]; const v = ks?.length ? valueAt(ks, f) : readVal(c.base, id, p);
  return typeof v === "number" ? v : p === "opacity" || p === "t.sx" || p === "t.sy" || p === "zoom" ? 1 : 0;
}
const STORY = { story: true };
const isStoryNode = (n: SceneNode) => !!(n.extra as { story?: boolean } | undefined)?.story;
export function removeStoryNodes(s: Scene): Scene {
  const gone = new Set(Object.values(s.nodes).filter(isStoryNode).map((n) => n.id));
  if (!gone.size) return s;
  // children of story groups go too
  let grew = true; while (grew) { grew = false; for (const n of Object.values(s.nodes)) if (n.parent && gone.has(n.parent) && !gone.has(n.id)) { gone.add(n.id); grew = true; } }
  const nodes = { ...s.nodes }; for (const id of gone) delete nodes[id];
  const tracks = { ...(s.anim?.tracks ?? {}) }; for (const id of gone) delete tracks[id];
  return { ...s, nodes, root: s.root.filter((id) => !gone.has(id)), anim: s.anim ? { ...s.anim, tracks } : s.anim };
}
const base = (id: Id, name: string, t: { x: number; y: number }, depth: number, parent: Id | null = null) => ({ id, name, parent, visible: true, locked: true, opacity: 1, depth, t: { x: t.x, y: t.y, rot: 0, sx: 1, sy: 1 }, extra: STORY });
function addNodes(s: Scene, list: SceneNode[]): Scene {
  const nodes = { ...s.nodes }; for (const n of list) nodes[n.id] = n;
  return { ...s, nodes, root: [...s.root, ...list.filter((n) => !n.parent).map((n) => n.id)] };
}
// visible only from f0 to f1 (hold keys)
function window_(s: Scene, c: RunCtx, id: Id, f0: number, f1: number, fadeF = 0): Scene {
  if (f0 > 0) s = key(s, c, id, "opacity", f0 - 1 - fadeF, 0, "hold");
  s = fadeF ? key(key(s, c, id, "opacity", f0 - fadeF, 0, "linear"), c, id, "opacity", f0, 1, "hold") : key(s, c, id, "opacity", f0, 1, "hold");
  return key(s, c, id, "opacity", f1, 0, "hold");
}

export function runCmd(s: Scene, cmd: Cmd, c: RunCtx): Scene {
  const { f0, f1 } = cmd, e = cmd.ease ?? "ease", mid = (f0 + f1) / 2;
  const frame = s.frame;
  switch (cmd.cmd) {
    case "moveTo": case "moveBy": {
      if (!s.nodes[cmd.target]) return s;
      const x0 = cur(s, c, cmd.target, "t.x", f0), y0 = cur(s, c, cmd.target, "t.y", f0), x1 = cmd.cmd === "moveTo" ? cmd.x : x0 + cmd.x, y1 = cmd.cmd === "moveTo" ? cmd.y : y0 + cmd.y;
      s = key(key(s, c, cmd.target, "t.x", f0, x0, e), c, cmd.target, "t.x", f1, x1, e);
      return key(key(s, c, cmd.target, "t.y", f0, y0, e), c, cmd.target, "t.y", f1, y1, e);
    }
    case "jump": {
      if (!s.nodes[cmd.target]) return s;
      const y0 = cur(s, c, cmd.target, "t.y", f0);
      s = key(s, c, cmd.target, "t.y", f0, y0, "ease"); s = key(s, c, cmd.target, "t.y", mid, y0 - cmd.amount, "ease");
      return key(s, c, cmd.target, "t.y", f1, y0, "ease");
    }
    case "shake": {
      if (!s.nodes[cmd.target]) return s;
      const x0 = cur(s, c, cmd.target, "t.x", f0), n = Math.max(2, Math.round((f1 - f0) / 2));
      for (let i = 0; i <= n; i++) { const u = i / n, v = i === 0 || i === n ? x0 : x0 + (i % 2 ? 1 : -1) * cmd.amount * (1 - u); s = key(s, c, cmd.target, "t.x", f0 + (f1 - f0) * u, v, "linear"); }
      return s;
    }
    case "spin": { if (!s.nodes[cmd.target]) return s; const r0 = cur(s, c, cmd.target, "t.rot", f0); return key(key(s, c, cmd.target, "t.rot", f0, r0, e), c, cmd.target, "t.rot", f1, r0 + cmd.amount, e); }
    case "scaleTo": {
      if (!s.nodes[cmd.target]) return s;
      for (const p of ["t.sx", "t.sy"]) { const v0 = cur(s, c, cmd.target, p, f0); s = key(key(s, c, cmd.target, p, f0, v0, e), c, cmd.target, p, f1, v0 === 0 ? cmd.amount : Math.sign(v0) * cmd.amount, e); }
      return s;
    }
    case "grow": {      // pops in from nothing with a little overshoot
      if (!s.nodes[cmd.target]) return s;
      for (const p of ["t.sx", "t.sy"]) { const v = cur(s, c, cmd.target, p, f1) || 1; s = key(s, c, cmd.target, p, f0, 0, "ease"); s = key(s, c, cmd.target, p, f0 + (f1 - f0) * 0.7, v * 1.15, "ease"); s = key(s, c, cmd.target, p, f1, v, "ease"); }
      return s;
    }
    case "fadeIn": return s.nodes[cmd.target] ? key(key(s, c, cmd.target, "opacity", f0, 0, e), c, cmd.target, "opacity", f1, 1, e) : s;
    case "fadeOut": return s.nodes[cmd.target] ? key(key(s, c, cmd.target, "opacity", f0, cur(s, c, cmd.target, "opacity", f0), e), c, cmd.target, "opacity", f1, 0, e) : s;
    case "appear": return s.nodes[cmd.target] ? key(f0 > 0 ? key(s, c, cmd.target, "opacity", f0 - 1, 0, "hold") : s, c, cmd.target, "opacity", f0, 1, "hold") : s;
    case "disappear": return s.nodes[cmd.target] ? key(key(s, c, cmd.target, "opacity", Math.max(0, f0 - 1), cur(s, c, cmd.target, "opacity", f0), "hold"), c, cmd.target, "opacity", f0, 0, "hold") : s;
    case "show": return s.nodes[cmd.target] ? key(s, c, cmd.target, "opacity", f0, cmd.on ? 1 : 0, "hold") : s;
    case "say": {
      const size = cmd.size || Math.round(frame.h * 0.045), id = "story_" + cmd.id;
      const txt = (nid: Id, parent: Id | null, x: number, y: number, depth: number, color: string, outline: string | null): ShapeNode => ({ ...base(nid, "Say: " + cmd.text.slice(0, 24), { x, y }, depth, parent), kind: "shape", geom: { type: "text", text: cmd.text, size, bold: true }, fill: { type: "solid", color }, stroke: outline ? { color: outline, width: size * 0.16 } : null } as ShapeNode);
      const who = cmd.who ? c.base.nodes[cmd.who] : undefined;
      if (cmd.style === "bubble" && who) {
        const b = geomBox(who.kind === "shape" ? who.geom : { type: "rect", w: 100, h: 100 }), wx = cur(s, c, who.id, "t.x", f0), wy = cur(s, c, who.id, "t.y", f0);
        const lines = cmd.text.split("\n"), w = Math.max(...lines.map((l) => l.length)) * size * 0.6 + size * 1.4, h = lines.length * size * 1.25 + size;
        const gy = wy + b.y0 * Math.abs(who.t.sy) - h / 2 - size * 1.2;
        const g = { ...base(id, "Bubble: " + cmd.text.slice(0, 20), { x: wx, y: gy }, who.depth), kind: "group", children: [id + "_b", id + "_t"] } as unknown as GroupNode;
        const bub = { ...base(id + "_b", "Bubble", { x: 0, y: 0 }, who.depth, id), kind: "shape", geom: { type: "rect", w, h, r: size * 0.6 }, fill: { type: "solid", color: "#ffffff" }, stroke: { color: "#1a1a1a", width: size * 0.12 } } as ShapeNode;
        s = addNodes(s, [g, bub, txt(id + "_t", id, 0, 0, who.depth, "#1a1a1a", null)]);
        (c.follow ??= []).push({ id, who: who.id, dx: 0, dy: gy - wy, f0, f1 });      // the bubble follows its speaker (keyed after every move is in)
      } else s = addNodes(s, [txt(id, null, frame.w / 2, frame.h * 0.87, 0, "#ffffff", "#101010")]);      // depth 0 = fixed to the frame (camera moves don't move it)
      return window_(s, c, id, f0, f1);
    }
    case "camMove": {
      for (const p of ["x", "y", "zoom"] as const) { const v = cmd[p]; if (v === undefined) continue; s = key(key(s, c, CAMK, p, f0, cur(s, c, CAMK, p, f0), e), c, CAMK, p, f1, v, e); }
      return s;
    }
    case "camCut": {
      for (const p of ["x", "y", "zoom"] as const) { const v = cmd[p]; if (v === undefined) continue; if (f0 > 0) s = key(s, c, CAMK, p, f0 - 1, cur(s, c, CAMK, p, f0 - 1), "hold"); s = key(s, c, CAMK, p, f0, v, "hold"); }
      return s;
    }
    case "camShake": {
      const n = Math.max(2, Math.round((f1 - f0) / 2)), x0 = cur(s, c, CAMK, "x", f0), y0 = cur(s, c, CAMK, "y", f0);
      for (let i = 0; i <= n; i++) { const u = i / n, a = i === 0 || i === n ? 0 : cmd.amount * (1 - u); s = key(s, c, CAMK, "x", f0 + (f1 - f0) * u, x0 + (i % 2 ? a : -a), "linear"); s = key(s, c, CAMK, "y", f0 + (f1 - f0) * u, y0 + (i % 3 === 1 ? a : -a) * 0.6, "linear"); }
      return s;
    }
    case "transition": {
      if (cmd.kind === "cut") return s;
      const id = "story_" + cmd.id, W = frame.w, H = frame.h;
      const ov = { ...base(id, "Transition: " + cmd.kind, { x: W / 2, y: H / 2 }, 0), opacity: 0, kind: "shape", geom: { type: "rect", w: W * 4, h: H * 4 }, fill: { type: "solid", color: cmd.kind === "flash" ? "#ffffff" : "#000000" }, stroke: null } as ShapeNode;
      s = addNodes(s, [ov]);
      s = key(s, c, id, "opacity", f0, 0, "ease"); s = key(s, c, id, "opacity", mid, cmd.kind === "dip" ? 0.85 : 1, cmd.kind === "flash" ? "linear" : "ease");
      return key(s, c, id, "opacity", f1, 0, "ease");
    }
  }
}
// clears what the last run wrote (its story nodes + owned tracks, putting back the values they had before the story), then runs the commands in
// time order
export interface RunState { owned: string[]; rest: Record<string, number | string> }
export function runAll(scene: Scene, cmds: Cmd[], frames: number, fps: number, prev: RunState = { owned: [], rest: {} }): { scene: Scene } & RunState {
  let s = removeStoryNodes(scene);
  const tracks: Record<Id, Record<string, Key[]>> = {}; for (const id in s.anim?.tracks ?? {}) tracks[id] = { ...s.anim!.tracks[id] };
  for (const o of prev.owned) {
    const [id, p] = o.split("|");
    if (tracks[id]) { delete tracks[id][p]; if (!Object.keys(tracks[id]).length) delete tracks[id]; }
    if (o in prev.rest && !tracks[id]?.[p]) s = writeVal(s, id, p, prev.rest[o]);
  }
  s = { ...s, anim: { ...(s.anim ?? { tracks: {} }), fps, frames, tracks } };
  const rest: Record<string, number | string> = {}; for (const o of prev.owned) if (o in prev.rest) rest[o] = prev.rest[o];
  const ctx: RunCtx = { base: s, owned: new Set(), rest };
  for (const cmd of [...cmds].sort((a, b) => a.f0 - b.f0)) s = runCmd(s, cmd, ctx);
  for (const fl of ctx.follow ?? []) {      // bubbles ride along with their speaker: a key every 2 frames while the speaker moves
    const tx = s.anim?.tracks[fl.who]?.["t.x"], ty = s.anim?.tracks[fl.who]?.["t.y"];
    if (!tx && !ty) continue;
    for (let f = fl.f0; f <= fl.f1; f += 2) { s = key(s, ctx, fl.id, "t.x", f, cur(s, ctx, fl.who, "t.x", f) + fl.dx, "linear"); s = key(s, ctx, fl.id, "t.y", f, cur(s, ctx, fl.who, "t.y", f) + fl.dy, "linear"); }
  }
  // draw order: the scene, then dialogue, then transition overlays on top
  const rank = (id: Id) => { const n = s.nodes[id]; return !n || !isStoryNode(n) ? 0 : n.name.startsWith("Transition") ? 2 : 1; };
  s = { ...s, root: [...s.root].sort((a, b) => rank(a) - rank(b)) };
  // props no longer driven by the story keep their rest value (already written back above); forget them
  const keep: Record<string, number | string> = {}; for (const o of ctx.owned) if (o in rest) keep[o] = rest[o];
  return { scene: s, owned: [...ctx.owned], rest: keep };
}
