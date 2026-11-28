// Story / node system: a graph of Shot, Action, Say (dialogue / caption), Camera and Transition nodes, saved in scene.story. Shots chain with
// "next" links (a Transition can sit between two shots); a shot's "do" links start its actions at the shot start (+ their delay); an action's
// "then" link starts the next one when it ends. Build = compile to named commands (commands.ts) -> keyframes, text and overlays on the
// timeline. The same story is also a plain text script (parseScript / toScript), both ways.
import { ACTION_VERBS, runAll, type ActionVerb, type Cmd, type EaseName } from "./commands";
import type { Id, Scene } from "./types";

export type StoryKind = "shot" | "action" | "say" | "camera" | "transition";
export type Val = string | number | boolean;
export interface StoryNode { id: string; kind: StoryKind; x: number; y: number; p: Record<string, Val> }
export type Port = "next" | "do" | "then";
export interface StoryLink { from: string; to: string; port: Port }
export interface Story { nodes: StoryNode[]; links: StoryLink[]; owned?: string[]; rest?: Record<string, number | string> }      // owned / rest: what the last Build wrote (cleared on the next Build)

export const KIND_LABEL: Record<StoryKind, string> = { shot: "Shot", action: "Action", say: "Say", camera: "Camera", transition: "Transition" };
export const CAM_VERBS = ["move", "zoom", "pan", "shake"] as const;
export const TRANSITIONS = ["fade", "flash", "dip", "cut"] as const;
export const DEFAULTS: Record<StoryKind, Record<string, Val>> = {
  shot: { name: "Shot", dur: 0, camSet: false, camX: 0, camY: 0, camZoom: 1, show: "" },      // dur 0 = as long as its actions (at least 1 s)
  action: { target: "", verb: "moveTo", x: 0, y: 0, amount: 100, dur: 1, at: 0, ease: "ease" },
  say: { who: "", text: "Hello!", dur: 2, at: 0, style: "caption", size: 0 },
  camera: { verb: "zoom", x: 0, y: 0, zoom: 1.3, amount: 20, dur: 1.5, at: 0, ease: "ease" },
  transition: { type: "fade", dur: 0.6 },
};
let seq = 0;
export const storyId = (k: StoryKind) => k[0] + Date.now().toString(36).slice(-4) + (seq++).toString(36);
export const newNode = (kind: StoryKind, x: number, y: number, p: Record<string, Val> = {}): StoryNode => ({ id: storyId(kind), kind, x, y, p: { ...DEFAULTS[kind], ...p } });
export const emptyStory = (): Story => ({ nodes: [], links: [] });
// which ports a node has / what a link from a port may go to
export const outPorts = (k: StoryKind): Port[] => (k === "shot" ? ["next", "do"] : k === "transition" ? ["next"] : ["then"]);
export function canLink(a: StoryNode, port: Port, b: StoryNode): boolean {
  if (a.id === b.id) return false;
  if (port === "next") return b.kind === "shot" || b.kind === "transition";
  return b.kind === "action" || b.kind === "say" || b.kind === "camera";
}
// adding a link: a port that leads on (next / then) has one target; an input has one source (except a shot's actions from "do")
export function link(st: Story, from: string, port: Port, to: string): Story {
  const links = st.links.filter((l) => !(l.from === from && l.port === port && port !== "do") && !(l.to === to));
  return { ...st, links: [...links, { from, to, port }] };
}

// ---- names <-> ids (a target can be written as the object's name) ----------------------------------------------
export function findNode(scene: Scene, ref: string): Id | undefined {
  if (!ref) return undefined;
  if (scene.nodes[ref]) return ref;
  const r = ref.trim().toLowerCase(), all = Object.values(scene.nodes).filter((n) => !(n.extra as { story?: boolean } | undefined)?.story);
  return (all.find((n) => n.name.toLowerCase() === r) ?? all.find((n) => n.name.toLowerCase().startsWith(r)))?.id;
}
const nameOf = (scene: Scene, id: string) => scene.nodes[id]?.name ?? id;

// ---- timing ------------------------------------------------------------------------------------------------------
export interface Placed { node: StoryNode; t0: number; t1: number; shot?: string }      // seconds
export interface Plan { shots: Placed[]; items: Placed[]; transitions: Placed[]; length: number; errors: string[] }
const num = (v: Val | undefined, d = 0) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(+v) ? +v : d);
export function shotOrder(st: Story): StoryNode[] {
  const by = new Map(st.nodes.map((n) => [n.id, n])), nextOf = (id: string) => st.links.find((l) => l.from === id && l.port === "next")?.to;
  const hasIn = new Set(st.links.filter((l) => l.port === "next").map((l) => l.to));
  const starts = st.nodes.filter((n) => (n.kind === "shot" || n.kind === "transition") && !hasIn.has(n.id)).sort((a, b) => a.x - b.x || a.y - b.y);
  const out: StoryNode[] = [], seen = new Set<string>();
  for (const s of starts) { let cur: StoryNode | undefined = s; while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.push(cur); const nx = nextOf(cur.id); cur = nx ? by.get(nx) : undefined; } }
  return out;
}
export function plan(st: Story): Plan {
  const by = new Map(st.nodes.map((n) => [n.id, n])), errors: string[] = [];
  const shots: Placed[] = [], items: Placed[] = [], transitions: Placed[] = [];
  let t = 0; const pendingTr: StoryNode[] = [];
  for (const n of shotOrder(st)) {
    if (n.kind === "transition") { pendingTr.push(n); continue; }
    // the shot's actions: from "do" (start at the shot start + delay), then along "then" links
    const local: Placed[] = [], seen = new Set<string>();
    const walk = (id: string, start: number) => {
      const a = by.get(id); if (!a || seen.has(id)) return; seen.add(id);
      const t0 = start + Math.max(0, num(a.p.at)), t1 = t0 + Math.max(0.04, num(a.p.dur, 1));
      local.push({ node: a, t0, t1, shot: n.id });
      for (const l of st.links) if (l.from === id && l.port === "then") walk(l.to, t1);
    };
    for (const l of st.links) if (l.from === n.id && l.port === "do") walk(l.to, 0);
    const need = Math.max(1, ...local.map((q) => q.t1)), dur = num(n.p.dur) > 0 ? num(n.p.dur) : need;
    for (const tr of pendingTr.splice(0)) { const d = Math.max(0.04, num(tr.p.dur, 0.6)); transitions.push({ node: tr, t0: Math.max(0, t - d / 2), t1: t + d / 2 }); }
    shots.push({ node: n, t0: t, t1: t + dur });
    for (const q of local) items.push({ ...q, t0: q.t0 + t, t1: q.t1 + t });
    t += dur;
  }
  for (const tr of pendingTr) { const d = Math.max(0.04, num(tr.p.dur, 0.6)); transitions.push({ node: tr, t0: Math.max(0, t - d / 2), t1: t + d / 2 }); }
  const orphans = st.nodes.filter((n) => n.kind !== "shot" && n.kind !== "transition" && !items.some((q) => q.node.id === n.id));
  if (orphans.length) errors.push(`${orphans.length} node${orphans.length > 1 ? "s are" : " is"} not connected to a shot (not built)`);
  return { shots, items, transitions, length: t, errors };
}

// ---- compile: story -> commands ----------------------------------------------------------------------------------
export function compile(scene: Scene, st: Story, fps: number): { cmds: Cmd[]; frames: number; errors: string[] } {
  const P = plan(st), F = (t: number) => Math.round(t * fps), cmds: Cmd[] = [], errors = [...P.errors];
  // shots: camera at the cut, layers shown only in their shots
  const shown = new Map<string, Id[]>();
  for (const s of P.shots) shown.set(s.node.id, String(s.node.p.show ?? "").split(",").map((x) => findNode(scene, x.trim())).filter((x): x is Id => !!x));
  const managed = new Set([...shown.values()].flat());
  for (const s of P.shots) {
    const f0 = F(s.t0);
    if (s.node.p.camSet) cmds.push({ cmd: "camCut", f0, f1: f0, x: num(s.node.p.camX), y: num(s.node.p.camY), zoom: num(s.node.p.camZoom, 1) || 1 });
    for (const id of managed) cmds.push({ cmd: "show", target: id, on: shown.get(s.node.id)!.includes(id), f0, f1: f0 });
  }
  for (const q of P.items) {
    const n = q.node, p = n.p, f0 = F(q.t0), f1 = Math.max(f0 + 1, F(q.t1)), ease = (String(p.ease || "ease") as EaseName);
    if (n.kind === "action") {
      const target = findNode(scene, String(p.target ?? "")), verb = String(p.verb) as ActionVerb;
      if (!target) { errors.push(`Action "${verb}": no object called "${p.target}"`); continue; }
      if (!ACTION_VERBS.includes(verb)) { errors.push(`Unknown action "${verb}"`); continue; }
      const t = { target, f0, f1, ease };
      if (verb === "moveTo" || verb === "moveBy") cmds.push({ cmd: verb, ...t, x: num(p.x), y: num(p.y) });
      else if (verb === "jump" || verb === "shake" || verb === "spin" || verb === "scaleTo") cmds.push({ cmd: verb, ...t, amount: num(p.amount, verb === "spin" ? 360 : verb === "scaleTo" ? 1 : 100) });
      else cmds.push({ cmd: verb, ...t });
    } else if (n.kind === "say") {
      const who = findNode(scene, String(p.who ?? ""));
      cmds.push({ cmd: "say", id: n.id, who, text: String(p.text ?? ""), style: p.style === "bubble" ? "bubble" : "caption", size: num(p.size) || undefined, f0, f1 });
    } else if (n.kind === "camera") {
      const v = String(p.verb);
      if (v === "move") cmds.push({ cmd: "camMove", f0, f1, ease, x: num(p.x), y: num(p.y), zoom: num(p.zoom, 1) || 1 });
      else if (v === "zoom") cmds.push({ cmd: "camMove", f0, f1, ease, zoom: num(p.zoom, 1) || 1 });
      else if (v === "pan") cmds.push({ cmd: "camMove", f0, f1, ease, x: num(p.x), y: num(p.y) });
      else cmds.push({ cmd: "camShake", f0, f1, amount: num(p.amount, 20) });
    }
  }
  for (const q of P.transitions) cmds.push({ cmd: "transition", id: q.node.id, kind: (TRANSITIONS as readonly string[]).includes(String(q.node.p.type)) ? (q.node.p.type as "fade") : "fade", f0: F(q.t0), f1: Math.max(F(q.t0) + 1, F(q.t1)) });
  return { cmds, frames: Math.max(1, F(P.length)), errors };
}
// Build: the story's commands written into the timeline (replacing what the last Build wrote)
export function buildStory(scene: Scene): { scene: Scene; errors: string[]; cmds: Cmd[] } {
  const st = scene.story; if (!st) return { scene, errors: ["No story yet"], cmds: [] };
  const fps = scene.anim?.fps ?? 24, { cmds, frames, errors } = compile(scene, st, fps);
  const r = runAll(scene, cmds, frames, fps, { owned: st.owned ?? [], rest: st.rest ?? {} });
  return { scene: { ...r.scene, story: { ...st, owned: r.owned, rest: r.rest } }, errors, cmds };
}

// ---- text script ---------------------------------------------------------------------------------------------------
// SHOT "Camp at night" 4s camera 960 540 zoom 1.2 show Tent, Fox
//   Fox moveTo 1200 700 2s ease
//   then Fox jump 120 0.6s
//   at 0.5s SAY Fox "Nice fire!" 2s bubble
//   CAMERA zoom 1.4 2s
// TRANSITION fade 0.5s
// Indented lines belong to the shot above; "then" = starts when the line above ends; "at Ns" = a delay. Names with spaces go in quotes.
const tokens = (line: string) => { const out: string[] = []; const re = /"((?:[^"\\]|\\.)*)"|(\S+)/g; let m; while ((m = re.exec(line))) out.push(m[1] !== undefined ? "\u0001" + m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"') : m[2]); return out; };
const isQ = (t?: string) => !!t && t[0] === "\u0001";
const unq = (t: string) => (isQ(t) ? t.slice(1) : t);
const isDur = (t?: string) => !!t && !isQ(t) && /^\d*\.?\d+s$/i.test(t);
const q = (s: string) => (/^[\w.-]+$/.test(s) ? s : JSON.stringify(s));
const fmtN = (v: Val | undefined) => String(Math.round(num(v) * 1000) / 1000);
const VERB_LC = new Map(ACTION_VERBS.map((v) => [v.toLowerCase(), v]));

export function parseScript(text: string, scene?: Scene): { story: Story; errors: string[] } {
  const st = emptyStory(), errors: string[] = [];
  let shot: StoryNode | null = null, prevNode: StoryNode | null = null, lastSeq: StoryNode | null = null, col = 0, row = 0;
  const add = (n: StoryNode) => { st.nodes.push(n); return n; };
  text.split(/\r?\n/).forEach((raw, li) => {
    const line = raw.replace(/#.*$/, "").trimEnd(); if (!line.trim()) return;
    let T = tokens(line.trim()); const err = (m: string) => errors.push(`line ${li + 1}: ${m}`);
    const head = (T[0] ?? "").toUpperCase();
    if (head === "SHOT") {
      const p: Record<string, Val> = { name: isQ(T[1]) ? unq(T[1]) : "Shot " + (st.nodes.filter((n) => n.kind === "shot").length + 1), dur: 0 };
      for (let i = isQ(T[1]) ? 2 : 1; i < T.length; i++) {
        const t = T[i].toLowerCase();
        if (isDur(T[i])) p.dur = parseFloat(t); else if (t === "auto") p.dur = 0;
        else if (t === "camera") { p.camSet = true; p.camX = +T[++i] || 0; p.camY = +T[++i] || 0; if ((T[i + 1] ?? "").toLowerCase() === "zoom") { i++; p.camZoom = +T[++i] || 1; } }
        else if (t === "show") { p.show = T.slice(i + 1).map(unq).join(" ").split(",").map((x) => x.trim()).filter(Boolean).join(", "); break; }
        else err(`SHOT: did not understand "${unq(T[i])}"`);
      }
      shot = add(newNode("shot", 40 + col * 460, 40, p)); col++; row = 0; prevNode = null;
      if (lastSeq) st.links.push({ from: lastSeq.id, to: shot.id, port: "next" });
      lastSeq = shot; return;
    }
    if (head === "TRANSITION") {
      const type = (T[1] ?? "fade").toLowerCase(), dur = isDur(T[2]) ? parseFloat(T[2]) : 0.6;
      if (!(TRANSITIONS as readonly string[]).includes(type)) err(`unknown transition "${type}" (fade, flash, dip, cut)`);
      const n = add(newNode("transition", 40 + col * 460 - 230, 40, { type, dur }));
      if (lastSeq) st.links.push({ from: lastSeq.id, to: n.id, port: "next" });
      lastSeq = n; shot = null; prevNode = null; return;
    }
    if (!shot) { err("an action needs a SHOT line above it"); return; }
    let then = false, at = 0;
    for (;;) { const h = (T[0] ?? "").toLowerCase(); if (h === "then") { then = true; T = T.slice(1); } else if (h === "at" && isDur(T[1])) { at = parseFloat(T[1]); T = T.slice(2); } else break; }
    let dur: number | undefined, ease: string | undefined; const rest: string[] = [];
    for (const t of T) { if (isDur(t) && dur === undefined) dur = parseFloat(t); else if (!isQ(t) && ["ease", "linear", "hold"].includes(t.toLowerCase())) ease = t.toLowerCase(); else rest.push(t); }
    const h = (rest[0] ?? "").toUpperCase(); let n: StoryNode | null = null;
    if (h === "SAY") {
      const qi = rest.findIndex(isQ); if (qi < 0) { err('SAY needs the text in quotes: SAY Fox "Hello"'); return; }
      const who = qi > 1 ? unq(rest[1]) : "", style = rest.slice(qi + 1).some((x) => x.toLowerCase() === "bubble") ? "bubble" : "caption";
      n = newNode("say", 0, 0, { who, text: unq(rest[qi]), style, dur: dur ?? 2, at });
    } else if (h === "CAMERA") {
      const v = (rest[1] ?? "").toLowerCase(), a = rest.slice(2).map(unq);
      const p: Record<string, Val> = { verb: v, dur: dur ?? 1.5, at, ease: ease ?? "ease" };
      if (v === "move") { p.x = +a[0] || 0; p.y = +a[1] || 0; if ((a[2] ?? "").toLowerCase() === "zoom") p.zoom = +a[3] || 1; else p.zoom = 1; }
      else if (v === "zoom") p.zoom = +a[0] || 1;
      else if (v === "pan") { p.x = +a[0] || 0; p.y = +a[1] || 0; }
      else if (v === "shake") p.amount = +a[0] || 20;
      else { err(`CAMERA: unknown move "${v}" (move, zoom, pan, shake)`); return; }
      n = newNode("camera", 0, 0, p);
    } else {
      // <target> <verb> [numbers]
      const vi = rest.findIndex((t, i) => i > 0 && !isQ(t) && VERB_LC.has(t.toLowerCase()));
      if (vi < 1) { err(`did not find an action in "${line.trim()}" (${ACTION_VERBS.join(", ")})`); return; }
      const target = rest.slice(0, vi).map(unq).join(" "), verb = VERB_LC.get(rest[vi].toLowerCase())!, a = rest.slice(vi + 1).map((x) => +unq(x));
      if (scene && !findNode(scene, target)) err(`no object called "${target}"`);
      const p: Record<string, Val> = { target, verb, dur: dur ?? 1, at, ease: ease ?? "ease" };
      if (verb === "moveTo" || verb === "moveBy") { p.x = a[0] || 0; p.y = a[1] || 0; } else if (a.length) p.amount = a[0];
      n = newNode("action", 0, 0, p);
    }
    n.x = 40 + (col - 1) * 460; n.y = 150 + row * 90; row++;
    add(n);
    if (then && prevNode) st.links.push({ from: prevNode.id, to: n.id, port: "then" });
    else st.links.push({ from: shot.id, to: n.id, port: "do" });
    prevNode = n;
  });
  return { story: st, errors };
}

export function toScript(st: Story, scene?: Scene): string {
  const by = new Map(st.nodes.map((n) => [n.id, n])), out: string[] = [], nm = (s: string) => q(scene ? nameOf(scene, s) : s);
  const line = (n: StoryNode, then: boolean): string => {
    const p = n.p, pre = (then ? "then " : "") + (num(p.at) > 0 ? `at ${fmtN(p.at)}s ` : ""), d = `${fmtN(p.dur)}s`;
    if (n.kind === "say") return `${pre}SAY ${p.who ? nm(String(p.who)) + " " : ""}${JSON.stringify(String(p.text)).replace(/\\n/g, "\\n")} ${d}${p.style === "bubble" ? " bubble" : ""}`;
    if (n.kind === "camera") {
      const v = String(p.verb), e = p.ease && p.ease !== "ease" ? " " + p.ease : "";
      const a = v === "move" ? `${fmtN(p.x)} ${fmtN(p.y)} zoom ${fmtN(p.zoom)}` : v === "zoom" ? fmtN(p.zoom) : v === "pan" ? `${fmtN(p.x)} ${fmtN(p.y)}` : fmtN(p.amount);
      return `${pre}CAMERA ${v} ${a} ${d}${e}`;
    }
    const v = String(p.verb), e = p.ease && p.ease !== "ease" ? " " + p.ease : "";
    const a = v === "moveTo" || v === "moveBy" ? ` ${fmtN(p.x)} ${fmtN(p.y)}` : ["jump", "shake", "spin", "scaleTo"].includes(v) ? ` ${fmtN(p.amount)}` : "";
    return `${pre}${nm(String(p.target))} ${v}${a} ${d}${e}`;
  };
  for (const n of shotOrder(st)) {
    if (n.kind === "transition") { out.push(`TRANSITION ${n.p.type} ${fmtN(n.p.dur)}s`); continue; }
    const p = n.p;
    out.push(`SHOT ${JSON.stringify(String(p.name))} ${num(p.dur) > 0 ? fmtN(p.dur) + "s" : "auto"}${p.camSet ? ` camera ${fmtN(p.camX)} ${fmtN(p.camY)} zoom ${fmtN(p.camZoom)}` : ""}${String(p.show ?? "").trim() ? " show " + p.show : ""}`);
    const seen = new Set<string>();
    const walk = (id: string, then: boolean) => { const a = by.get(id); if (!a || seen.has(id)) return; seen.add(id); out.push("  " + line(a, then)); for (const l of st.links) if (l.from === id && l.port === "then") walk(l.to, true); };
    for (const l of st.links) if (l.from === n.id && l.port === "do") walk(l.to, false);
  }
  return out.join("\n") + "\n";
}
