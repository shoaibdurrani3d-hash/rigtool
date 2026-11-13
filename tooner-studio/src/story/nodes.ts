// Story Nodes (Phase 10C): the story as a node graph, like ComfyUI / Blender's node editors. Every part of the
// story is a node with its settings (widgets): characters, objects, 3D sets, shots, the camera and the light of a
// shot, a character in a shot with its actions, props placed, effects, and logic (When → If → Then → actions).
// Wires carry typed values from an output socket to an input socket. The graph compiles to a Story 2 script, the
// same text the script editor and Tooner Render read, so a graph and a script are two views of one story.
import { parseScript, type StoryDoc } from "./script";

export type Sock = "character" | "object" | "set" | "shot" | "camera" | "light" | "actor" | "action" | "place" | "effect" | "trigger" | "rule" | "do" | "event";
export interface WidgetDef { k: string; label: string; type: "text" | "num" | "select" | "bool" | "area"; options?: string[]; def: string | number | boolean; ph?: string; list?: string }
export interface InDef { k: string; label: string; t: Sock[]; multi?: boolean }
export interface OutDef { k: string; label: string; t: Sock }
export interface NodeDef { type: string; title: string; cat: string; color: string; ins: InDef[]; outs: OutDef[]; widgets: WidgetDef[]; help: string }
export interface GNode { id: string; type: string; x: number; y: number; v: Record<string, string | number | boolean>; w?: number; collapsed?: boolean }
export interface Wire { id: string; from: string; out: string; to: string; in: string }
export interface Graph { nodes: GNode[]; wires: Wire[]; view?: { x: number; y: number; z: number } }

export const SOCK_COLOR: Record<Sock, string> = {
  event: "#ff7eb6", character: "#f0a640", object: "#5ab4ec", set: "#6fd36f", shot: "#c38cff", camera: "#ff6b6b", light: "#ffd84a", actor: "#f59bb0",
  action: "#9bdcff", place: "#4fd6c8", effect: "#ff9f40", trigger: "#e872ff", rule: "#b6b6ff", do: "#86efa0",
};

const T = (k: string, label: string, def = "", ph = "", list?: string): WidgetDef => ({ k, label, type: "text", def, ph, list });
const N = (k: string, label: string, def: number): WidgetDef => ({ k, label, type: "num", def });
const S = (k: string, label: string, options: string[], def = options[0]): WidgetDef => ({ k, label, type: "select", options, def });
const B = (k: string, label: string, def = false): WidgetDef => ({ k, label, type: "bool", def });
const A = (k: string, label: string, def = "", ph = ""): WidgetDef => ({ k, label, type: "area", def, ph });
const TIME = T("t", "time", "0s", "0.6s  or  1.6-2.5s");

export const FRAMINGS = ["wide", "medium", "close-up", "extreme close-up", "full", "two-shot", "over the shoulder", "establishing"];
export const MOVES = ["static", "dolly-in", "dolly-out", "pan left", "pan right", "orbit left", "orbit right", "crane up", "crane down", "punch in", "handheld", "shake"];
export const LIGHTS = ["afternoon", "noon", "morning", "sunset", "night", "moonlight", "indoor lamp", "studio"];
export const TRIGGERS = ["turns_face to", "looks_at", "hits", "touches", "near", "expression", "is", "says", "starts", "ends", "picks", "drops", "catches", "throws", "gives", "breaks", "arrives at", "at time", "every"];

export const NODE_DEFS: NodeDef[] = [
  // ---- the story ----
  { type: "story", title: "Story", cat: "Story", color: "#3b3f5c", help: "The whole film: its size, speed and units. Wire the cast, every shot and the global rules into it.",
    ins: [{ k: "cast", label: "cast", t: ["character", "object", "set"], multi: true }, { k: "shots", label: "shots", t: ["shot"], multi: true }, { k: "rules", label: "rules", t: ["rule"], multi: true }],
    outs: [], widgets: [T("title", "title", "My Story"), S("size", "size", ["1920x1080", "1080x1920", "1280x720", "3840x2160"]), N("fps", "fps", 30), N("units", "1m = px", 250), T("motion", "motion", "overshoot wobble 0.1"), S("captions", "captions", ["off", "karaoke", "pop", "bold", "subtitle"])] },
  // ---- cast ----
  { type: "character", title: "Character", cat: "Cast", color: "#6b4a1e", help: "A character: a rig SVG (or a type: man, woman…) and its face kit.",
    ins: [], outs: [{ k: "out", label: "character", t: "character" }], widgets: [T("name", "name", "Rusty"), T("file", "rig / type", "assets/rusty_rig.svg"), T("face", "face", "kit kiwi"), S("joints", "joints", ["(story)", "elastic", "springy", "bouncy", "stiff", "off"]), N("jamount", "joint amount", 0.7), T("hit", "when hit", "", "strength 1 pressure 0.4 spread 0.5 arms fk legs ik ragdoll 150")] },
  { type: "cloth", title: "Cloth", cat: "Cast", color: "#7a2f5c", help: "Cloth that hangs from a body part and swings with it: a scarf, a cape, a tail, a sash (simulated: gravity, wind, the body, the ground).",
    ins: [{ k: "who", label: "character", t: ["character"] }], outs: [{ k: "out", label: "cloth", t: "object" }],
    widgets: [T("name", "name", "Scarf"), S("kind", "kind", ["scarf", "cape", "tail", "sash", "ribbon"]), S("joint", "on", ["neck", "back", "hips", "head", "right_hand", "left_hand"]), N("length", "length m", 0.7), N("width", "width m", 0.14), T("color", "colour", "#d8403a"), N("stiffness", "stiffness", 0.5), N("wind", "wind", 0.3)] },
  { type: "object", title: "Object", cat: "Cast", color: "#1f4f6e", help: "A prop, vehicle, light or particle effect: picture / SVG / sprite sheet / 3D model (glb), its size in metres.",
    ins: [], outs: [{ k: "out", label: "object", t: "object" }],
    widgets: [T("name", "name", "Hammer"), S("kind", "kind", ["prop", "vehicle", "light", "effect"]), T("file", "file / effect", "assets/hammer.svg"), N("size", "size m", 0.5),
      S("physics", "physics", ["solid", "dynamic", "none"]), N("mass", "mass kg", 0), N("bounce", "bounce", 0), N("breakable", "breaks at m/s", 0), T("mods", "modifiers", "", "spin 90 + float 0.1 + squash"),
      T("on", "rides on", "", "Fireball · Bo head"), S("mode", "particles", ["lock", "trail"]), T("extra", "more", "", "grip: (0.5, 0.85) | color: warm")] },
  { type: "set3d", title: "3D Set", cat: "Cast", color: "#24572a", help: "A whole 3D environment (glTF / GLB). spot = the point of the model (its own units) where the stage is; turn = degrees.",
    ins: [], outs: [{ k: "out", label: "set", t: "set" }],
    widgets: [T("name", "name", "Park"), T("file", "model", "assets/park.glb"), N("size", "size m", 45), T("spot", "spot x, z", "0, 2.1"), N("turn", "turn °", 0), T("sky", "sky", "#a8d4ee"), B("clear", "clear the lens", true)] },
  // ---- shots ----
  { type: "shot", title: "Shot", cat: "Shot", color: "#4b2f6e", help: "One shot: wire its camera, light, the characters in it, props, effects and rules. Shots play in order of their number.",
    ins: [{ k: "camera", label: "camera", t: ["camera"] }, { k: "light", label: "lighting", t: ["light"] }, { k: "actors", label: "characters", t: ["actor"], multi: true }, { k: "props", label: "props", t: ["place"], multi: true }, { k: "effects", label: "effects", t: ["effect"], multi: true }, { k: "events", label: "object motion", t: ["event"], multi: true }, { k: "rules", label: "rules", t: ["rule"], multi: true }],
    outs: [{ k: "out", label: "shot", t: "shot" }], widgets: [N("n", "number", 1), T("label", "label", "wide establishing"), N("dur", "seconds", 5), T("out", "transition out", "", "punch 0.35 · dissolve 0.4")] },
  { type: "camera", title: "Camera", cat: "Shot", color: "#6e2a2a", help: "The shot's camera: framing, who it frames, the move and the lens.",
    ins: [], outs: [{ k: "out", label: "camera", t: "camera" }],
    widgets: [S("preset", "framing", FRAMINGS), T("targets", "targets", "Rusty, Bo"), S("move", "movement", MOVES), N("lens", "lens mm", 35), S("angle", "angle", ["eye", "low", "high", "dutch", "overhead"]), T("height", "height", "", "eye · 1.6m"), N("orbit", "orbit °", 0), T("focus", "focus", "", "Bo")] },
  { type: "lighting", title: "Lighting", cat: "Shot", color: "#6b5a12", help: "The shot's light: a preset, the key light, practical lights (a lamp or a fire that glows).",
    ins: [], outs: [{ k: "out", label: "lighting", t: "light" }],
    widgets: [S("preset", "preset", LIGHTS), T("key", "key", "", "soft_sun | intensity: 0.9 | direction: 45° left-front"), T("practical", "practical", "", "Forge | flicker: true")] },
  // ---- characters in a shot ----
  { type: "actor", title: "Character in Shot", cat: "Character", color: "#6e3442", help: "A character in this shot: where it starts, faces, its pose and expression, its actions in time and what it says.",
    ins: [{ k: "who", label: "character", t: ["character"] }, { k: "actions", label: "actions", t: ["action"], multi: true }],
    outs: [{ k: "out", label: "in shot", t: "actor" }],
    widgets: [T("position", "position", "(0, 0, 0)", "(x, 0, z) · left_of Anvil 0.8m"), T("facing", "facing", "camera"), T("pose", "pose", "standing", "", "poses"), T("expression", "expression", "calm", "happy 70, calm 30", "expressions"), T("endpos", "end position", ""), A("dialogue", "says", "")] },
  { type: "animation", title: "Animation / Pose", cat: "Character", color: "#1d4d66", help: "Play an action or hold a pose at a time (any name from the library: wave, nod, sit, crying…).",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }], widgets: [TIME, T("what", "action", "wave", "", "actions")] },
  { type: "expression", title: "Expression", cat: "Character", color: "#1d4d66", help: "Change the face: one expression or a mix (Sad 20, Angry 80), over a time, with overshoot.",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }], widgets: [TIME, T("mix", "mix", "happy 70, surprised 30", "", "expressions"), N("over", "over s", 0.3), B("overshoot", "overshoot", true)] },
  { type: "hands", title: "Hands", cat: "Character", color: "#1d4d66", help: "Hold, pick up, drop, give, throw or put down an object. hand: which hand (auto = the hand already holding it; a different hand passes it across first). catch with: the hand of the one who receives it.",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }],
    widgets: [TIME, S("op", "do", ["hold", "pick", "drop", "give", "throw to", "throw at", "put on"]), T("what", "object", "Hammer"), S("hand", "hand", ["auto", "right", "left", "both"]), T("to", "to / at / on", ""), S("catch", "catch with", ["right", "left", "both"])] },
  { type: "walk", title: "Walk / Run", cat: "Character", color: "#1d4d66", help: "Walk or run to a place.",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }], widgets: [TIME, S("how", "how", ["walk", "run"]), T("to", "to", "left_of Anvil 0.75m"), S("speed", "speed", ["normal", "slow", "fast"])] },
  { type: "look", title: "Look / Turn", cat: "Character", color: "#1d4d66", help: "Look at someone (eyes / head / body) or turn to them.",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }], widgets: [TIME, S("how", "how", ["look_at", "turn to"]), T("target", "target", "Bo"), S("part", "with", ["eyes", "head", "body"], "head")] },
  { type: "behavior", title: "Behaviour", cat: "Character", color: "#1d4d66", help: "Layered behaviour over a time: sway, lean, posture, nod, shake head, shiver… or any behaviour line.",
    ins: [], outs: [{ k: "out", label: "action", t: "action" }], widgets: [T("t", "time", "0-5s"), T("what", "behaviour", "sway + posture: slump 0.6")] },
  // ---- props, effects ----
  { type: "place", title: "Place Prop", cat: "Objects", color: "#18534e", help: "Put an object in this shot.",
    ins: [{ k: "what", label: "object", t: ["object"] }], outs: [{ k: "out", label: "prop", t: "place" }], widgets: [T("position", "position", "(0, 0, 0.3)", "(x, 0, z) · right_of Anvil 0.6m")] },
  { type: "effect", title: "Effect", cat: "Objects", color: "#6b3d12", help: "A particle effect at a time, on an object or a body part: a burst, or continuous over a time span.",
    ins: [], outs: [{ k: "out", label: "effect", t: "effect" }],
    widgets: [T("t", "time", "2s", "2s  or  0-8s"), T("what", "effect", "sparks", "", "effects"), T("at", "at", "", "Anvil · Bo"), T("part", "part", "", "head · hand"), S("mode", "mode", ["burst", "continuous"])] },
  { type: "motion", title: "Object Motion", cat: "Objects", color: "#6e1f4a", help: "Move an object with physics: drive / move to a place (it pushes and knocks what it meets), push or kick it (needs physics: dynamic), or let it fall.",
    ins: [{ k: "what", label: "object", t: ["object"] }], outs: [{ k: "out", label: "motion", t: "event" }],
    widgets: [T("t", "time", "1-2s", "1s  or  1-2s"), S("how", "does", ["drives to", "moves to", "push", "kick toward", "falls"]), T("value", "where / how", "(4, 0, 0)", "(4, 0, 0) · Bo 6 m/s · (2, 1, 0)")] },
  // ---- logic ----
  { type: "when", title: "When", cat: "Logic", color: "#5a1f66", help: "What starts a rule: someone turns to / looks at / hits / is near / says / picks up…, a time, or every N seconds.",
    ins: [], outs: [{ k: "out", label: "trigger", t: "trigger" }],
    widgets: [T("who", "who", "Bob"), S("verb", "does", TRIGGERS), T("target", "target", "Ann"), T("with", "with / value", "", "Hammer · > 50 · 1m · \"ticket\" · 3s")] },
  { type: "if", title: "If", cat: "Logic", color: "#5a1f66", help: "Conditions on a trigger: a variable test, only once, a cooldown, a delay.",
    ins: [{ k: "in", label: "trigger", t: ["trigger"] }], outs: [{ k: "out", label: "trigger", t: "trigger" }],
    widgets: [T("cond", "if", "", "score > 2"), B("once", "once"), N("cooldown", "cooldown s", 0), N("delay", "delay s", 0)] },
  { type: "then", title: "Then", cat: "Logic", color: "#3c3c7a", help: "A rule: when the trigger happens, do all the wired actions. Wire it into a Shot (this shot only) or the Story (always).",
    ins: [{ k: "when", label: "when", t: ["trigger"] }, { k: "do", label: "do", t: ["do"], multi: true }], outs: [{ k: "out", label: "rule", t: "rule" }], widgets: [] },
  { type: "do_char", title: "Do: Character", cat: "Logic", color: "#1f5a35", help: "A character reacts: an expression, an action, a look (Ann smiles 0.8s · expression happy 60 over 0.3s · look_at Bob).",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("who", "who", "Ann"), T("what", "does", "smiles 0.8s", "", "actions")] },
  { type: "do_light", title: "Do: Light", cat: "Logic", color: "#1f5a35", help: "A light changes: intensity x1.8 over 0.05s, back over 0.4s · off · on · flicker 0.8s · color red 0.5s.",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("light", "light", "LampA"), T("change", "change", "intensity x1.8 over 0.05s, back over 0.4s")] },
  { type: "do_effect", title: "Do: Effect", cat: "Logic", color: "#1f5a35", help: "A particle effect where it happened (at contact) or on someone.",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("what", "effect", "sparks", "", "effects"), T("at", "at", "contact"), N("burst", "burst", 40)] },
  { type: "do_camera", title: "Do: Camera Shake", cat: "Logic", color: "#1f5a35", help: "Shake the camera.",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [N("amount", "amount", 0.3), N("dur", "seconds", 0)] },
  { type: "do_sound", title: "Do: Sound", cat: "Logic", color: "#1f5a35", help: "Play a sound (named with SFX in the script).",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("name", "sound", "clang")] },
  { type: "do_var", title: "Do: Variable", cat: "Logic", color: "#1f5a35", help: "Count things: score += 1 (test it with an If node).",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("name", "name", "score"), S("op", "op", ["+=", "-=", "="]), N("value", "value", 1)] },
  { type: "do_physics", title: "Do: Physics", cat: "Logic", color: "#1f5a35", help: "Physics from a rule: a character goes limp (ragdoll), is knocked back, stumbles or falls; an object breaks, is pushed or kicked. The physics runs again with it.",
    ins: [], outs: [{ k: "out", label: "do", t: "do" }], widgets: [T("who", "who", "Bob"), S("what", "reaction", ["ragdoll", "knocked back", "stumbles", "falls", "flies back", "breaks", "push (2, 1, 0)", "kick toward Bo 6 m/s"]), T("dir", "more", "", "6 m/s")] },
];
export const DEF: Record<string, NodeDef> = Object.fromEntries(NODE_DEFS.map((d) => [d.type, d]));

// node geometry (the editor draws with the same numbers)
export const NODE_W = 250, NODE_HEAD = 26, NODE_ROW = 22, NODE_WROW = 26, NODE_AREA = 56;
export const nodeHeight = (n: GNode) => { const d = DEF[n.type]; return NODE_HEAD + (n.collapsed ? 0 : Math.max(d.ins.length, d.outs.length) * NODE_ROW + d.widgets.reduce((a, w) => a + (w.type === "area" ? NODE_AREA : NODE_WROW), 0) + 8); };
const GAP = 28;
let seq = 0;
const uid = (p: string) => p + "_" + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
export function makeNode(type: string, x: number, y: number, v: Record<string, string | number | boolean> = {}): GNode {
  const d = DEF[type];
  if (!d) throw new Error("unknown node " + type);
  return { id: uid("n"), type, x, y, v: { ...Object.fromEntries(d.widgets.map((w) => [w.k, w.def])), ...v } };
}
export function canWire(g: Graph, from: string, out: string, to: string, inp: string): boolean {
  const a = g.nodes.find((n) => n.id === from), b = g.nodes.find((n) => n.id === to);
  if (!a || !b || a.id === b.id) return false;
  const o = DEF[a.type]?.outs.find((q) => q.k === out), i = DEF[b.type]?.ins.find((q) => q.k === inp);
  return !!o && !!i && i.t.includes(o.t);
}
// connect (a single input replaces what was there)
export function connect(g: Graph, from: string, out: string, to: string, inp: string): Graph {
  if (!canWire(g, from, out, to, inp)) return g;
  const b = g.nodes.find((n) => n.id === to)!, i = DEF[b.type].ins.find((q) => q.k === inp)!;
  const wires = g.wires.filter((w) => !(w.to === to && w.in === inp && (!i.multi || w.from === from)));
  return { ...g, wires: [...wires, { id: uid("w"), from, out, to, in: inp }] };
}
export const removeNode = (g: Graph, id: string): Graph => ({ ...g, nodes: g.nodes.filter((n) => n.id !== id), wires: g.wires.filter((w) => w.from !== id && w.to !== id) });

// the example graph (built-in characters, no files needed): "If Bob turns his face, Ann smiles; when Bob hammers, the lamp flares, sparks fly"
export const NODE_SAMPLE = `STORY: 2
TITLE: Hammer Time
SIZE: 1920x1080
FPS: 30
UNITS: 1m = 250px
MOTION: overshoot wobble 0.1
CAST:
  Bob = man (kit)
  Ann = woman (kit)
  LampA = light (point) | color: warm | intensity: 0.6 | radius: 3m

SHOT 1: wide establishing
DURATION: 5s
CAMERA:
  preset: wide
  targets: Bob, Ann
  lens: 35mm
LIGHTING:
  preset: afternoon
CHARACTERS:
  Bob:
    start: { position: (-1, 0, 0), facing: camera, pose: standing, expression: calm }
    behavior:
      - 1.5s: turn to Ann
      - 3-3.8s: hammer
  Ann:
    start: { position: (1, 0, 0), facing: camera, pose: standing, expression: calm }
RULES:
  - when Bob turns_face to Ann: Ann: smiles 1s
  - when Bob starts hammer:
      LampA: intensity x2.5 over 0.05s, back over 0.4s
      effect: sparks at Bob | burst 30
      camera: shake 0.2
`;

// ---------- graph -> Story 2 script ----------
const s = (v: unknown) => String(v ?? "").trim();
const secs = (v: unknown) => { const q = s(v); return /^[\d.]+(\s*[-–]\s*[\d.]+)?$/.test(q) ? q.replace(/\s*[-–]\s*/, "-") + "s" : q.replace(/\s+/g, ""); };
export interface CompileResult { text: string; errors: string[] }
export function compile(g: Graph): CompileResult {
  const errors: string[] = [];
  const by = (id: string) => g.nodes.find((n) => n.id === id);
  const inputs = (n: GNode, k: string) => g.wires.filter((w) => w.to === n.id && w.in === k).map((w) => by(w.from)).filter(Boolean).sort((a, b) => a!.y - b!.y || a!.x - b!.x) as GNode[];
  const story = g.nodes.find((n) => n.type === "story");
  if (!story) return { text: "", errors: ["add a Story node and wire the cast and shots into it"] };
  const v = story.v, L: string[] = [];
  L.push("STORY: 2", "TITLE: " + (s(v.title) || "Untitled"), "SIZE: " + s(v.size || "1920x1080"), "FPS: " + (Number(v.fps) || 30), "UNITS: 1m = " + (Number(v.units) || 250) + "px");
  if (s(v.motion)) L.push("MOTION: " + s(v.motion));
  if (s(v.captions) && s(v.captions) !== "off") L.push("CAPTIONS: " + s(v.captions));
  // cast: wired into the story, plus anything a shot uses
  const castNodes = new Set(inputs(story, "cast"));
  for (const n of g.nodes) if (n.type === "character" || n.type === "object" || n.type === "set3d" || n.type === "cloth") { if (g.wires.some((w) => w.from === n.id) || n.type === "cloth") castNodes.add(n); }
  L.push("CAST:");
  for (const n of [...castNodes].sort((a, b) => a.y - b.y)) {
    const q = n.v;
    if (!s(q.name)) { errors.push(`a ${DEF[n.type].title} has no name`); continue; }
    if (n.type === "character") L.push(`  ${s(q.name)} = ${s(q.file) || "man"}${s(q.face) ? " (" + s(q.face) + ")" : ""}${s(q.joints) && s(q.joints) !== "(story)" ? " | joints: " + s(q.joints) + (s(q.joints) !== "off" ? " " + (Number(q.jamount) || 0.7) : "") : ""}${s(q.hit) ? " | hit: " + s(q.hit) : ""}`);
    else if (n.type === "cloth") {
      const who = inputs(n, "who")[0];
      if (!who) { errors.push(`the cloth "${s(q.name)}" is not wired to a character`); continue; }
      L.push(`  ${s(q.name)} = ${s(q.kind) || "scarf"} | on: ${s(who.v.name)} ${s(q.joint) || "neck"} | length: ${Number(q.length) || 0.7}m | width: ${Number(q.width) || 0.14}m | color: ${s(q.color) || "#d8403a"} | stiffness: ${Number(q.stiffness) ?? 0.5} | wind: ${Number(q.wind) ?? 0.3}`);
    }
    else if (n.type === "object") {
      const k = s(q.kind) || "prop", f = s(q.file);
      const more = [s(q.physics) === "dynamic" ? "physics: dynamic" : s(q.physics) === "none" ? "collider: none" : "", Number(q.mass) ? `mass: ${Number(q.mass)}kg` : "", Number(q.bounce) ? `bounce: ${Number(q.bounce)}` : "", Number(q.breakable) ? `breakable: ${Number(q.breakable)}` : "",
        s(q.mods) ? `modifiers: ${s(q.mods)}` : "", s(q.on) ? `on: ${s(q.on)}` + (k === "effect" ? ` | mode: ${s(q.mode) || "lock"}` : "") : "", s(q.extra)].filter(Boolean);
      L.push(`  ${s(q.name)} = ${k}${f ? " (" + f + ")" : ""}${Number(q.size) && k !== "light" && (k !== "effect" || s(q.on)) ? " | size: " + Number(q.size) + (k === "effect" ? "" : "m") : ""}${more.length ? " | " + more.join(" | ") : ""}`);
    } else L.push(`  ${s(q.name)} = set (${s(q.file)}) | size: ${Number(q.size) || 30}m${s(q.spot) ? " | spot: " + s(q.spot) : ""}${Number(q.turn) ? " | turn: " + Number(q.turn) : ""}${s(q.sky) ? " | sky: " + s(q.sky) : ""}${q.clear === false ? " | clear: off" : ""}`);
  }
  // shots in order of their number (then left to right)
  const shots = [...new Set([...inputs(story, "shots"), ...g.nodes.filter((n) => n.type === "shot" && g.wires.some((w) => w.from === n.id && w.to === story.id))])].sort((a, b) => (Number(a.v.n) || 0) - (Number(b.v.n) || 0) || a.x - b.x);
  if (!shots.length) errors.push("wire at least one Shot into the Story");
  shots.forEach((sh, i) => {
    const q = sh.v;
    L.push("", `SHOT ${i + 1}: ${s(q.label) || "shot " + (i + 1)}`, `DURATION: ${Number(q.dur) || 4}s`);
    const cam = inputs(sh, "camera")[0];
    if (cam) {
      const c = cam.v; L.push("CAMERA:", "  preset: " + (s(c.preset) || "medium"));
      if (s(c.targets)) L.push((/,/.test(s(c.targets)) ? "  targets: " : "  target: ") + s(c.targets));
      if (s(c.move) && s(c.move) !== "static") L.push("  movement: " + s(c.move));
      if (Number(c.lens)) L.push("  lens: " + Number(c.lens) + "mm");
      if (s(c.angle) && s(c.angle) !== "eye") L.push("  angle: " + s(c.angle));
      if (s(c.height)) L.push("  height: " + s(c.height));
      if (Number(c.orbit)) L.push("  orbit: " + Number(c.orbit) + "°");
      if (s(c.focus)) L.push("  focus: " + s(c.focus));
    } else if (i === 0) errors.push(`shot ${i + 1} has no camera (it uses a medium shot)`);
    const lt = inputs(sh, "light")[0];
    if (lt) { L.push("LIGHTING:", "  preset: " + (s(lt.v.preset) || "afternoon")); if (s(lt.v.key)) L.push("  key: " + s(lt.v.key)); for (const p of s(lt.v.practical).split(/\s*;\s*/).filter(Boolean)) L.push("  practical: " + p); }
    const props = inputs(sh, "props");
    if (props.length) { L.push("PROPS:"); for (const p of props) { const o = inputs(p, "what")[0]; if (!o) { errors.push(`a Place Prop in shot ${i + 1} has no object wired`); continue; } L.push(`  ${s(o.v.name)}: position: ${s(p.v.position) || "(0, 0, 0)"}`); } }
    const actors = inputs(sh, "actors");
    if (actors.length) L.push("CHARACTERS:");
    for (const a of actors) {
      const who = inputs(a, "who")[0];
      if (!who) { errors.push(`a Character in Shot (shot ${i + 1}) has no character wired`); continue; }
      const p = a.v, st = [p.position && "position: " + s(p.position), p.facing && "facing: " + s(p.facing), p.pose && "pose: " + s(p.pose), p.expression && "expression: " + s(p.expression)].filter(Boolean);
      L.push(`  ${s(who.v.name)}:`);
      if (st.length) L.push(`    start: { ${st.join(", ")} }`);
      if (s(p.endpos)) L.push(`    end: { position: ${s(p.endpos)} }`);
      const acts = inputs(a, "actions").map((n) => ({ n, line: actionLine(n) })).filter((q) => q.line).sort((x, y) => parseFloat(s(x.n.v.t)) - parseFloat(s(y.n.v.t)));
      if (acts.length) { L.push("    behavior:"); for (const q of acts) L.push("      - " + q.line); }
      if (s(p.dialogue)) L.push(`    dialogue: "${s(p.dialogue).replace(/"/g, "'")}"`);
    }
    const evs = inputs(sh, "events");
    if (evs.length) { L.push("EVENTS:"); for (const e of evs) { const o = inputs(e, "what")[0]; if (!o) { errors.push(`an Object Motion in shot ${i + 1} has no object wired`); continue; } const how = s(e.v.how), val = s(e.v.value); L.push(`  - ${secs(e.v.t) || "0s"}: ${s(o.v.name)} ${how === "kick toward" ? "kick toward " + val : how === "push" ? "push " + val : how === "falls" ? "falls" : how + " " + val}`); } }
    const fx = inputs(sh, "effects");
    if (fx.length) { L.push("EFFECTS:"); for (const e of fx) { const q = e.v, cont = s(q.mode) === "continuous"; L.push(`  ${/-/.test(s(q.t)) ? "" : "at "}${secs(q.t) || "0s"}: ${s(q.what) || "sparks"}${s(q.at) ? " at " + s(q.at) + (s(q.part) ? " " + s(q.part) : "") : ""}${cont && !/-/.test(s(q.t)) ? " | continuous" : ""}`); } }
    const rules = inputs(sh, "rules").map((r) => ruleText(g, r, errors)).filter(Boolean) as string[];
    if (rules.length) { L.push("RULES:"); for (const r of rules) L.push(r); }
    if (s(q.out)) L.push("TRANSITIONS:", "  out: " + s(q.out));
  });
  const grules = inputs(story, "rules").map((r) => ruleText(g, r, errors)).filter(Boolean) as string[];
  if (grules.length) L.push("", "RULES:", ...grules);
  return { text: L.join("\n") + "\n", errors };
}
function actionLine(n: GNode): string {
  const q = n.v, t = secs(q.t) || "0s";
  switch (n.type) {
    case "animation": return s(q.what) ? `${t}: ${s(q.what)}` : "";
    case "expression": return s(q.mix) ? `${t}: expression -> ${s(q.mix)}${Number(q.over) ? " over " + Number(q.over) + "s" : ""}${q.overshoot ? " (overshoot)" : ""}` : "";
    case "hands": {
      const op = s(q.op), hv = s(q.hand) || "auto", what = s(q.what), to = s(q.to);
      const hand = hv === "left" ? " (left hand)" : hv === "both" ? " (both hands)" : hv === "right" || (hv === "auto" && (op === "hold" || op === "pick")) ? " (right hand)" : "";
      const ct = s(q.catch) && s(q.catch) !== "right" ? ` (catch ${s(q.catch)})` : "";
      if (!what) return "";
      if (op === "give") return `${t}: give ${what} to ${to || "someone"}${hand}${ct}`;
      if (op === "throw to") return `${t}: throw ${what} to ${to}${hand}${ct}`;
      if (op === "throw at") return `${t}: throw ${what} at ${to}${hand}`;
      if (op === "put on") return `${t}: put ${what} on ${to}${hand}`;
      return `${t}: ${op} ${what}${hand}`;
    }
    case "walk": return `${t}: ${s(q.how) || "walk"} to ${s(q.to)}${s(q.speed) && s(q.speed) !== "normal" ? " (speed: " + s(q.speed) + ")" : ""}`;
    case "look": return s(q.how) === "turn to" ? `${t}: turn to ${s(q.target)}` : `${t}: look_at ${s(q.target)} (${s(q.part) || "head"})`;
    case "behavior": return s(q.what) ? `${t}: ${s(q.what)}` : "";
  }
  return "";
}
function triggerText(n: GNode): string {
  const q = n.v, who = s(q.who) || "anyone", tg = s(q.target), w = s(q.with), verb = s(q.verb);
  switch (verb) {
    case "turns_face to": return `when ${who} turns_face to ${tg}`;
    case "looks_at": return `when ${who} looks_at ${tg}`;
    case "hits": case "touches": return `when ${who} ${verb} ${tg}${w ? " with " + w : ""}`;
    case "near": return `when ${who} near ${tg} < ${parseFloat(w) || 1}m`;
    case "expression": { const m = /([<>]=?)\s*([\d.]+)/.exec(w); return `when ${who} expression ${tg || "happy"} ${m ? m[1] + " " + m[2] : "> 50"}`; }
    case "is": return `when ${who} is ${tg || "happy"}`;
    case "says": return `when ${who} says "${(w || tg).replace(/"/g, "")}"`;
    case "starts": case "ends": return `when ${who} ${verb} ${tg}`;
    case "picks": case "drops": case "catches": case "throws": return `when ${who} ${verb} ${tg}`;
    case "gives": return `when ${who} gives ${tg}${w ? " to " + w : ""}`;
    case "arrives at": return `when ${who} arrives at ${tg}`;
    case "breaks": return `when ${who} breaks`;
    case "at time": return `at ${parseFloat(w || tg) || 0}s`;
    case "every": return `every ${parseFloat(w) || 2}s${tg ? " while " + tg : ""}`;
  }
  return `when ${who} ${verb} ${tg}`;
}
function doText(n: GNode): string {
  const q = n.v;
  switch (n.type) {
    case "do_char": return `${s(q.who)}: ${s(q.what)}`;
    case "do_light": return `${s(q.light)}: ${s(q.change)}`;
    case "do_effect": return `effect: ${s(q.what)}${s(q.at) ? " at " + s(q.at) : ""}${Number(q.burst) ? " | burst " + Number(q.burst) : ""}`;
    case "do_camera": return `camera: shake ${Number(q.amount) || 0.3}${Number(q.dur) ? " " + Number(q.dur) + "s" : ""}`;
    case "do_sound": return `sound: ${s(q.name)}`;
    case "do_var": return `set ${s(q.name)} ${s(q.op) || "+="} ${Number(q.value) || 0}`;
    case "do_physics": return `${s(q.who)}: ${s(q.what)}${s(q.dir) ? " " + s(q.dir) : ""}`;
  }
  return "";
}
function ruleText(g: Graph, r: GNode, errors: string[]): string | null {
  const by = (id: string) => g.nodes.find((n) => n.id === id);
  const src = (n: GNode, k: string) => g.wires.filter((w) => w.to === n.id && w.in === k).map((w) => by(w.from)!).filter(Boolean).sort((a, b) => a.y - b.y);
  let t = src(r, "when")[0];
  if (!t) { errors.push("a Then node has no When wired"); return null; }
  const conds: string[] = [];
  for (let guard = 0; t && t.type === "if" && guard < 20; guard++) {
    if (s(t.v.cond)) conds.push("if " + s(t.v.cond)); if (t.v.once) conds.push("once"); if (Number(t.v.cooldown)) conds.push("cooldown " + Number(t.v.cooldown) + "s"); if (Number(t.v.delay)) conds.push("delay " + Number(t.v.delay) + "s");
    t = src(t, "in")[0];
  }
  if (!t || t.type !== "when") { errors.push("an If node has no When before it"); return null; }
  const acts = src(r, "do").map(doText).filter(Boolean);
  if (!acts.length) { errors.push(`the rule "${triggerText(t)}" does nothing (wire Do nodes into its Then)`); return null; }
  const head = `  - ${triggerText(t)}${conds.length ? " " + conds.join(" ") : ""}:`;
  return acts.length === 1 ? head + " " + acts[0] : [head, ...acts.map((a) => "      " + a)].join("\n");
}

// ---------- Story 2 script -> graph (so an existing story opens as nodes) ----------
export function fromScript(text: string): Graph {
  const doc = parseScript(text);
  return fromDoc(doc, text);
}
export function fromDoc(doc: StoryDoc, text = ""): Graph {
  const g: Graph = { nodes: [], wires: [] };
  const add = (type: string, x: number, y: number, v: Record<string, string | number | boolean> = {}) => { const n = makeNode(type, x, y, v); g.nodes.push(n); return n; };
  const wire = (a: GNode, b: GNode, k: string) => { const w = connect(g, a.id, DEF[a.type].outs[0].k, b.id, k); g.wires = w.wires; };
  const motion = /^MOTION\s*:\s*(.+)$/im.exec(text)?.[1].trim();
  const story = add("story", 1700, 40, { title: doc.title || "Story", size: doc.size ? doc.size.join("x") : "1920x1080", fps: doc.fps || 30, units: doc.units || 250, motion: motion || doc.motion || "", captions: /^CAPTIONS\s*:/im.test(text) ? doc.captions || "off" : "off" });
  const cast: Record<string, GNode> = {};
  let cy = 40;
  for (const c of doc.cast) { const jw = /^(elastic|springy|bouncy|stiff|off)\s*([\d.]+)?/i.exec(c.joints || "");
    const n = add("character", 40, cy, { name: c.name, file: c.type, face: [c.face, ...(c.opts || []).filter((o) => o !== "still")].join(" "), joints: jw ? jw[1].toLowerCase() : "(story)", jamount: jw?.[2] ? Number(jw[2]) : 0.7, hit: c.hit || "" }); cast[c.name.toLowerCase()] = n; wire(n, story, "cast"); cy += nodeHeight(n) + GAP; }
  for (const o of doc.objects || []) {
    const rest = Object.entries(o.opts).filter(([k]) => !/^(size|spot|turn|sky|clear|center|physics|mass|bounce|breakable|modifiers|on|mode|collider)$/.test(k)).map(([k, v]) => k + ": " + v).join(" | ");
    const num0 = (v?: string) => Number(/[\d.]+/.exec(v || "")?.[0] || 0);
    if (o.kind === "cloth") {
      const [whoN, ...jw] = (o.opts.on || "").split(/\s+/), who = cast[(whoN || "").toLowerCase()];
      const mm = (v?: string) => { const q = /([\d.]+)\s*(cm|m)?/.exec(v || ""); return q ? Number(q[1]) * (q[2] === "cm" ? 0.01 : 1) : 0; };
      const cl = add("cloth", 40, cy, { name: o.name, kind: o.opts.cloth_kind === "cape" ? "cape" : "scarf", joint: jw.join("_") || "neck", length: mm(o.opts.length) || 0.7, width: mm(o.opts.width) || 0.14, color: o.opts.color || "#d8403a", stiffness: Number(o.opts.stiffness ?? 0.5), wind: Number(o.opts.wind ?? 0.3) });
      if (who) wire(who, cl, "who");
      cast[o.name.toLowerCase()] = cl; cy += nodeHeight(cl) + GAP; continue;
    }
    const n = o.kind === "set"
      ? add("set3d", 40, cy, { name: o.name, file: o.file || "", size: o.size || 30, spot: o.opts.spot || "0, 0", turn: Number(o.opts.turn || 0), sky: o.opts.sky || "#a8d4ee", clear: !/off|no/i.test(o.opts.clear || "") })
      : add("object", 40, cy, { name: o.name, kind: o.kind, file: o.file || o.fx || "", size: o.size || 0, extra: rest, physics: /dynamic|rigid/i.test(o.opts.physics || "") ? "dynamic" : /none|off/i.test(o.opts.collider || "") ? "none" : "solid",
          mass: num0(o.opts.mass), bounce: num0(o.opts.bounce), breakable: o.opts.breakable ? num0(o.opts.breakable) || 3 : 0, mods: o.opts.modifiers || "", on: o.opts.on || "", mode: /trail/i.test(o.opts.mode || "") ? "trail" : "lock" });
    cast[o.name.toLowerCase()] = n; wire(n, story, "cast"); cy += nodeHeight(n) + GAP;
  }
  let sy = 40;
  doc.shots.forEach((sh, i) => {
    const X = 380, y0 = sy;
    const shot = add("shot", 1360, y0, { n: i + 1, label: sh.label || sh.framing, dur: sh.dur || 4, out: sh.transOut && sh.transOut.kind !== "cut" ? (sh.transOut.kind === "move" ? "punch" : sh.transOut.kind) + " " + sh.transOut.dur : "" });
    wire(shot, story, "shots");
    const cam = add("camera", X, y0, { preset: sh.framing === "establish" ? "establishing" : sh.framing === "closeup" ? "close-up" : sh.framing || "medium", targets: sh.on.join(", "), move: sh.move && sh.move !== "static" ? sh.move.replace(/_/g, " ") : "static", lens: sh.lens || 35, angle: sh.angle || "eye", height: sh.height || "", orbit: sh.orbit || 0, focus: sh.focus || "" });
    wire(cam, shot, "camera");
    let y = y0 + nodeHeight(cam) + GAP;
    if (sh.lights?.preset || sh.light) { const lt = add("lighting", X, y, { preset: (sh.lights?.preset || sh.light || "afternoon").toLowerCase(), practical: (sh.lights?.practical || []).map((p) => p.on + (p.flicker ? " | flicker: true" : "")).join("; ") }); wire(lt, shot, "light"); y += nodeHeight(lt) + GAP; }
    for (const o of sh.objects || []) { const tgt = cast[o.name.toLowerCase()]; if (!tgt) continue; const p = add("place", X, y, { position: o.position || "(0, 0, 0)" }); wire(tgt, p, "what"); wire(p, shot, "props"); y += nodeHeight(p) + GAP; }
    const ay0 = y0;
    let ay = ay0;
    for (const c of sh.chars || []) {
      const who = cast[c.name.toLowerCase()];
      const items = sh.items.filter((it) => (it.kind === "timed" || it.kind === "line") && it.who.toLowerCase() === c.name.toLowerCase());
      const said = items.filter((it) => it.kind === "line").map((it) => (it as { text: string }).text).join(" ");
      const a = add("actor", 1020, ay, { position: c.start?.position || "", facing: c.start?.facing || "", pose: c.start?.pose || "", expression: c.start?.expression || "", endpos: c.end?.position || "", dialogue: said });
      if (who) wire(who, a, "who");
      wire(a, shot, "actors");
      let ty = ay;
      for (const it of items) {
        if (it.kind !== "timed") continue;
        const tt = it.t1 !== undefined ? `${+it.t0.toFixed(2)}-${+it.t1.toFixed(2)}s` : `${+it.t0.toFixed(2)}s`;
        const what = it.what.replace(/^expr:\s*/i, "expression ");
        const em = /^expression\s*(?:->)?\s*(.+?)(?:\s+over\s+([\d.]+)\s*s)?\s*(\(overshoot\))?$/i.exec(what);
        const n = em ? add("expression", 700, ty, { t: tt, mix: em[1], over: Number(em[2] || 0), overshoot: !!em[3] }) : typedAction(add, 700, ty, tt, what);
        wire(n, a, "actions"); ty += nodeHeight(n) + GAP;
      }
      ay = Math.max(ay + nodeHeight(a) + GAP, ty);
    }
    for (const it of sh.items) {
      if (it.kind !== "timed" || !(doc.objects || []).some((o) => o.name.toLowerCase() === it.who.toLowerCase()) || doc.cast.some((c) => c.name.toLowerCase() === it.who.toLowerCase())) continue;
      const w = it.what.trim(), tt = it.t1 !== undefined ? `${+it.t0.toFixed(2)}-${+it.t1.toFixed(2)}s` : `${+it.t0.toFixed(2)}s`;
      let how = "moves to", value = w, m: RegExpExecArray | null;
      if ((m = /^(drives?|moves?|rolls?|slides?)\s+(?:to\s+)?(.+)$/i.exec(w))) { how = /drive/i.test(m[1]) ? "drives to" : "moves to"; value = m[2]; }
      else if ((m = /^kick\w*\s+toward\s+(.+)$/i.exec(w))) { how = "kick toward"; value = m[1]; }
      else if ((m = /^(?:push\w*|pushed|kick\w*)\s*(.*)$/i.exec(w))) { how = "push"; value = m[1]; }
      else if (/^fall/i.test(w)) { how = "falls"; value = ""; }
      const n = add("motion", X, y, { t: tt, how, value });
      const tgt = cast[it.who.toLowerCase()]; if (tgt) wire(tgt, n, "what");
      wire(n, shot, "events"); y += nodeHeight(n) + GAP;
    }
    for (const e of sh.effects || []) { const n = add("effect", X, y, { t: e.t1 !== undefined ? `${e.t ?? 0}-${e.t1}` : `${e.t ?? 0}s`, what: e.what, at: e.at || "", part: e.part || "", mode: e.mode }); wire(n, shot, "effects"); y += nodeHeight(n) + GAP; }
    let ry = Math.max(y, ay, y0 + nodeHeight(shot) + GAP);
    for (const r of sh.rules || []) { const n = ruleNodes(g, r.text, X, ry); if (n) { wire(n.then, shot, "rules"); ry = n.bottom + GAP; } }
    sy = ry + 60;
  });
  let ry = sy;
  for (const r of doc.rules || []) { const n = ruleNodes(g, r.text, 380, ry); if (n) { g.wires = connect(g, n.then.id, "out", story.id, "rules").wires; ry = n.bottom + GAP; } }
  return g;
}
// a behaviour line -> the node that says it best (walk, look, hands, a library action), or a Behaviour node
function typedAction(add: (type: string, x: number, y: number, v?: Record<string, string | number | boolean>) => GNode, x: number, y: number, t: string, what: string): GNode {
  let m: RegExpExecArray | null;
  const w = what.trim();
  if ((m = /^(walk|run)s?\s+to\s+(.+?)(?:\s*\(speed:\s*(slow|fast|normal)\))?$/i.exec(w))) return add("walk", x, y, { t, how: m[1].toLowerCase(), to: m[2], speed: (m[3] || "normal").toLowerCase() });
  if ((m = /^turns?\s+to\s+(\w+)$/i.exec(w))) return add("look", x, y, { t, how: "turn to", target: m[1] });
  if ((m = /^look_?at\s+(\w+)(?:\s*\((eyes|head|body)\))?$/i.exec(w))) return add("look", x, y, { t, how: "look_at", target: m[1], part: (m[2] || "head").toLowerCase() });
  const hand = /\bleft\b(?! \))(?=.*hand)|\(left hand\)/i.test(w) ? "left" : /both|two/i.test(w) ? "both" : /right hand/i.test(w) ? "right" : "auto";
  const cm = /\(catch (left|right|both)\)/i.exec(w), catchWith = cm ? cm[1].toLowerCase() : "right";
  const clean = w.replace(/\s*\((?:catch|in )?\s*(?:the )?(?:right|left|both|two)(?:[ _]hands?)?\)/gi, "").trim();
  if ((m = /^(hold|pick|drop)s?(?:\s+up)?\s+(?:the |a )?(\w+)$/i.exec(clean))) return add("hands", x, y, { t, op: m[1].toLowerCase(), what: m[2], hand, catch: catchWith });
  if ((m = /^gives?\s+(?:the |a )?(\w+)\s+to\s+(\w+)$/i.exec(clean))) return add("hands", x, y, { t, op: "give", what: m[1], hand, to: m[2], catch: catchWith });
  if ((m = /^throws?\s+(?:the |a )?(\w+)\s+(to|at)\s+(\w+)$/i.exec(clean))) return add("hands", x, y, { t, op: "throw " + m[2].toLowerCase(), what: m[1], hand, to: m[3], catch: catchWith });
  if ((m = /^puts?\s+(?:the |a )?(\w+)\s+on\s+(.+)$/i.exec(clean))) return add("hands", x, y, { t, op: "put on", what: m[1], hand, to: m[2], catch: catchWith });
  if (/^[\w -]+$/.test(w) && !/\b(sway|lean|posture|nod|shake|shiver|look|head_turn)\b/i.test(w) && w.split(/\s+/).length <= 3) return add("animation", x, y, { t, what: w });
  return add("behavior", x, y, { t, what: w });
}
// a rule line -> When (+ If) + Then + Do nodes; returns the Then node
function ruleNodes(g: Graph, text: string, x: number, y: number): { then: GNode; bottom: number } | null {
  const lines = text.split("\n"), head = lines[0];
  let q = false, at = -1;
  for (let i = 0; i < head.length; i++) { if (head[i] === '"') q = !q; if (!q && head[i] === ":") { at = i; break; } }
  if (at < 0) return null;
  let trig = head.slice(0, at).trim();
  const acts = [...head.slice(at + 1).split(";"), ...lines.slice(1)].map((a) => a.trim().replace(/^-\s*/, "")).filter(Boolean);
  const add = (type: string, xx: number, yy: number, v: Record<string, string | number | boolean>) => { const n = makeNode(type, xx, yy, v); g.nodes.push(n); return n; };
  const link = (a: GNode, b: GNode, k: string) => { g.wires = connect(g, a.id, "out", b.id, k).wires; };
  const iv: Record<string, string | number | boolean> = {};
  let m: RegExpExecArray | null;
  if (/\bonce\b/i.test(trig)) { iv.once = true; trig = trig.replace(/\bonce\b/i, ""); }
  if ((m = /\bcooldown\s+([\d.]+)\s*s?/i.exec(trig))) { iv.cooldown = Number(m[1]); trig = trig.replace(m[0], ""); }
  if ((m = /\bdelay\s+([\d.]+)\s*s?/i.exec(trig))) { iv.delay = Number(m[1]); trig = trig.replace(m[0], ""); }
  if ((m = /\b(?:if|and if)\s+(\w+\s*(?:>=|<=|==|=|>|<|!=)\s*-?[\d.]+)/i.exec(trig))) { iv.cond = m[1]; trig = trig.replace(m[0], ""); }
  trig = trig.replace(/\s+/g, " ").trim();
  const wv: Record<string, string> = { who: "", verb: "turns_face to", target: "", with: "" };
  if ((m = /^when (\w+) (?:turns?_?face|turns?|faces?) (?:to(?:ward)?s? )?(\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "turns_face to", target: m[2] });
  else if ((m = /^when (\w+) (?:looks?_?at|looks? at) (\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "looks_at", target: m[2] });
  else if ((m = /^when (\w+) (hits?|touches?) (\w+)(?: with (\w+))?$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: /touch/i.test(m[2]) ? "touches" : "hits", target: m[3], with: m[4] || "" });
  else if ((m = /^when (\w+) near (\w+)(?: < ?([\d.]+)\s*m?)?$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "near", target: m[2], with: (m[3] || "1") + "m" });
  else if ((m = /^when (\w+) expression (\w+) ([<>]=?) ?([\d.]+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "expression", target: m[2], with: m[3] + " " + m[4] });
  else if ((m = /^when (\w+) says "(.+)"$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "says", with: m[2] });
  else if ((m = /^when (\w+) (starts|ends) (\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: m[2].toLowerCase(), target: m[3] });
  else if ((m = /^when (\w+) (picks|drops|catches|throws) (\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: m[2].toLowerCase(), target: m[3] });
  else if ((m = /^when (\w+) gives (\w+)(?: to (\w+))?$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "gives", target: m[2], with: m[3] || "" });
  else if ((m = /^when (\w+) arrives at (\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "arrives at", target: m[2] });
  else if ((m = /^when (\w+) (?:breaks|shatters|smashes)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "breaks", target: "" });
  else if ((m = /^when (\w+) is (\w+)$/i.exec(trig))) Object.assign(wv, { who: m[1], verb: "is", target: m[2] });
  else if ((m = /^at ([\d.]+)\s*s?$/i.exec(trig))) Object.assign(wv, { verb: "at time", with: m[1] + "s" });
  else if ((m = /^every ([\d.]+)\s*s?(?: while (\w+))?$/i.exec(trig))) Object.assign(wv, { verb: "every", with: m[1] + "s", target: m[2] || "" });
  else return null;
  const when = add("when", x, y, wv);
  let last = when;
  if (Object.keys(iv).length) { const f = add("if", x + 320, y, iv); link(when, f, "in"); last = f; }
  const then = add("then", x + 640, y, {});
  let dy = last === when ? y : y + nodeHeight(last) + GAP, bottom = y + nodeHeight(when);
  link(last, then, "when");
  acts.forEach((a, i) => {
    let d: GNode;
    if ((m = /^effects?\s*:?\s*([\w -]+?)(?:\s+(?:at|on)\s+(\w+))?\s*(?:\|\s*burst\s*(\d+))?$/i.exec(a))) d = add("do_effect", x + 320, dy, { what: m[1].trim(), at: m[2] || "", burst: Number(m[3] || 0) });
    else if ((m = /^camera\s*:\s*shake\s*([\d.]+)?(?:\s+([\d.]+)\s*s)?$/i.exec(a))) d = add("do_camera", x + 320, dy, { amount: Number(m[1] || 0.3), dur: Number(m[2] || 0) });
    else if ((m = /^(?:sound|sfx)\s*:\s*(\w+)/i.exec(a))) d = add("do_sound", x + 320, dy, { name: m[1] });
    else if ((m = /^(?:set\s+)?(\w+)\s*(\+=|-=|=)\s*(-?[\d.]+)$/i.exec(a))) d = add("do_var", x + 320, dy, { name: m[1], op: m[2], value: Number(m[3]) });
    else if ((m = /^(\w+)\s*:\s*((?:intensity|off|on|flicker|colou?r)\b.*)$/i.exec(a))) d = add("do_light", x + 320, dy, { light: m[1], change: m[2] });
    else if ((m = /^(\w+)\s*:?\s+(.+)$/.exec(a))) d = add("do_char", x + 320, dy, { who: m[1], what: m[2] });
    else return;
    link(d, then, "do");
    dy += nodeHeight(d) + GAP; bottom = Math.max(bottom, dy - GAP);
  });
  return { then, bottom };
}
