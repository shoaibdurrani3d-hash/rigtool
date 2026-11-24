// Face rig controls (Duik-style): a handful of sliders and pads drive every part.
// Expressions are snapshots of these values; lip sync writes them too.
import type { Ease, FaceRigLayer, Key } from "../engine/types";
import { trackAt } from "../engine/tracks";

export interface Control { key: string; label: string; group: string; min: number; max: number; def: number; step?: number; hold?: boolean }
const C = (key: string, label: string, group: string, min: number, max: number, def = 0, step = 0.01, hold = false): Control => ({ key, label, group, min, max, def, step, hold });
export const EYE_SWAPS = ["Normal", "Happy ^ ^", "Closed – –", "Heart ♥", "Spiral @", "Star ★", "X x", "Dot •", "Ring ◯"];
export const CONTROLS: Control[] = [
  C("head.turn", "Turn", "Head", -90, 90, 0, 1), C("head.nod", "Nod", "Head", -45, 45, 0, 1), C("head.tilt", "Tilt", "Head", -45, 45, 0, 1),
  C("look.x", "Look X", "Eyes", -1, 1), C("look.y", "Look Y", "Eyes", -1, 1), C("pupil.size", "Pupil size %", "Eyes", 30, 220, 100, 1),
  C("eye.swap", "Eye style", "Eyes", 0, EYE_SWAPS.length - 1, 0, 1, true),
  ...(["L", "R"] as const).flatMap((s) => [
    C(`eye${s}.blink`, "Blink " + s, "Eyes", 0, 1), C(`eye${s}.happy`, "Happy " + s, "Eyes", 0, 1), C(`eye${s}.squint`, "Squint " + s, "Eyes", 0, 1),
    C(`eye${s}.wide`, "Wide " + s, "Eyes", 0, 1), C(`eye${s}.lid`, "Lid angle " + s + " (sad ↔ angry)", "Eyes", -1, 1),
    C(`brow${s}.raise`, "Raise " + s, "Brows", -1, 1), C(`brow${s}.inner`, "Inner " + s, "Brows", -1, 1), C(`brow${s}.outer`, "Outer " + s, "Brows", -1, 1)
  ]),
  C("mouth.open", "Open", "Mouth", 0, 1), C("mouth.wide", "Wide ↔ narrow", "Mouth", -1, 1), C("mouth.smile", "Smile ↔ frown", "Mouth", -1, 1),
  C("mouth.skew", "Smirk (one side)", "Mouth", -1, 1), C("mouth.teeth", "Teeth", "Mouth", 0, 1, 1), C("mouth.tongue", "Tongue", "Mouth", 0, 1, 1),
  C("mouth.x", "Move X", "Mouth", -40, 40, 0, 1), C("mouth.y", "Move Y", "Mouth", -40, 40, 0, 1),
  C("cheek.blush", "Cheeks", "Cheeks", 0, 1, 1),
  // whole-face pose sliders (like Duik's Angry / Confused / Disgust): they mix in expressions
  ...["happy", "angry", "sad", "surprised", "confused", "disgust", "scared", "sleepy"].map((n) => C("pose." + n, n[0].toUpperCase() + n.slice(1), "Poses", 0, 1))
];
export const POSE_EXPR: Record<string, string> = { happy: "Happy", angry: "Angry", sad: "Sad", surprised: "Surprised", confused: "Confused", disgust: "Disgusted", scared: "Scared", sleepy: "Sleepy" };
export const CTRL: Record<string, Control> = Object.fromEntries(CONTROLS.map((c) => [c.key, c]));
// controls an expression sets (the rest - turn, mouth position - are left alone)
export const EXPR_KEYS = CONTROLS.filter((c) => c.group !== "Head" && c.group !== "Poses" && c.key !== "mouth.x" && c.key !== "mouth.y" && !c.key.startsWith("look.")).map((c) => c.key);

// control value at t (its default when never keyed)
export function cv(L: FaceRigLayer, key: string, t: number): number {
  const c = CTRL[key], d = c?.def ?? 0;
  const v = L.tracks[key]?.length ? trackAt(L, key, t) : d;
  return c ? Math.max(c.min, Math.min(c.max, v)) : v;           // typed values stay in range
}
// everything the face needs at t: the controls, plus the pose sliders mixed in
export function controlValues(L: FaceRigLayer, t: number): Record<string, number> {
  const o: Record<string, number> = {};
  for (const c of CONTROLS) o[c.key] = cv(L, c.key, t);
  for (const [n, ex] of Object.entries(POSE_EXPR)) {
    const w = o["pose." + n];
    if (!w) continue;
    const e = EXPRESSIONS.find((q) => q.n === ex);
    if (!e) continue;
    for (const [k, x] of Object.entries(expand(e.v))) { const c = CTRL[k]; if (c && !c.hold) o[k] = Math.max(c.min, Math.min(c.max, o[k] + (x - c.def) * w)); }
  }
  return o;
}
// "eye.blink" / "brow.raise" set both sides
export function expand(v: Record<string, number>): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, x] of Object.entries(v)) {
    const m = /^(eye|brow)\.(blink|happy|squint|wide|lid|raise|inner|outer)$/.exec(k);
    if (m) { o[`${m[1]}L.${m[2]}`] = x; o[`${m[1]}R.${m[2]}`] = x; } else o[k] = x;
  }
  return o;
}

// built-in expressions (control snapshots)
export const EXPRESSIONS: { n: string; v: Record<string, number> }[] = [
  { n: "Neutral", v: {} },
  { n: "Happy", v: { "mouth.smile": 0.8, "mouth.open": 0.2, "eye.happy": 0.35, "brow.raise": 0.2 } },
  { n: "Big grin", v: { "mouth.smile": 1, "mouth.open": 0.25, "mouth.wide": 0.45, "eye.happy": 0.55, "brow.raise": 0.3 } },
  { n: "Laugh", v: { "mouth.smile": 1, "mouth.open": 0.85, "mouth.wide": 0.3, "eye.happy": 1, "brow.raise": 0.5 } },
  { n: "Sad", v: { "mouth.smile": -0.7, "brow.inner": 0.9, "brow.outer": -0.4, "eye.lid": -0.6, "look.y": 0.3 } },
  { n: "Crying", v: { "mouth.smile": -1, "mouth.open": 0.55, "mouth.wide": 0.2, "brow.inner": 1, "brow.outer": -0.5, "eye.lid": -0.8, "eye.blink": 0.45 } },
  { n: "Angry", v: { "brow.inner": -1, "brow.outer": 0.3, "eye.lid": 0.9, "mouth.smile": -0.5, "mouth.open": 0.1 } },
  { n: "Furious", v: { "brow.inner": -1, "brow.outer": 0.5, "eye.lid": 1, "eye.squint": 0.3, "mouth.open": 0.6, "mouth.wide": 0.5, "mouth.smile": -0.6 } },
  { n: "Surprised", v: { "brow.raise": 1, "eye.wide": 1, "mouth.open": 0.7, "mouth.wide": -0.6, "pupil.size": 80 } },
  { n: "Shocked", v: { "brow.raise": 1, "eye.wide": 1, "pupil.size": 55, "mouth.open": 1, "mouth.wide": -0.3 } },
  { n: "Scared", v: { "brow.raise": 0.6, "brow.inner": 0.9, "eye.wide": 0.8, "pupil.size": 60, "mouth.open": 0.4, "mouth.wide": 0.35, "mouth.smile": -0.5 } },
  { n: "Disgusted", v: { "brow.inner": -0.6, "eye.squint": 0.5, "mouth.smile": -0.6, "mouth.skew": 0.6, "look.x": -0.4 } },
  { n: "Smirk", v: { "mouth.skew": 0.8, "mouth.smile": 0.3, "browR.raise": 0.5, "eyeL.squint": 0.3 } },
  { n: "Skeptical", v: { "browL.raise": -0.4, "browR.raise": 0.9, "mouth.skew": -0.4, "mouth.smile": -0.1, "eye.lid": 0.2 } },
  { n: "Sleepy", v: { "eye.blink": 0.65, "brow.raise": -0.3, "mouth.open": 0.1 } },
  { n: "Tired", v: { "eye.blink": 0.45, "eye.lid": -0.3, "mouth.smile": -0.2 } },
  { n: "Bored", v: { "eye.blink": 0.5, "look.x": 0.6, "mouth.smile": -0.15 } },
  { n: "Wink", v: { "eyeR.blink": 1, "mouth.smile": 0.6, "browR.raise": -0.3, "mouth.skew": 0.3 } },
  { n: "Thinking", v: { "look.x": 0.6, "look.y": -0.6, "browL.raise": 0.5, "mouth.skew": 0.4, "mouth.smile": -0.1 } },
  { n: "Confused", v: { "browL.raise": 0.8, "browR.inner": 0.6, "browR.raise": -0.3, "mouth.skew": -0.5, "mouth.open": 0.1 } },
  { n: "Worried", v: { "brow.inner": 1, "brow.outer": -0.3, "mouth.smile": -0.3, "mouth.wide": 0.3 } },
  { n: "Nervous", v: { "brow.inner": 0.8, "mouth.smile": 0.2, "mouth.wide": 0.6, "mouth.open": 0.1, "eye.wide": 0.3 } },
  { n: "In love", v: { "eye.swap": 3, "mouth.smile": 0.7, "mouth.open": 0.15, "brow.raise": 0.4 } },
  { n: "Dizzy", v: { "eye.swap": 4, "mouth.open": 0.3, "mouth.smile": -0.2, "mouth.skew": 0.3 } },
  { n: "Starstruck", v: { "eye.swap": 5, "mouth.smile": 1, "mouth.open": 0.7, "brow.raise": 0.8 } },
  { n: "Knocked out", v: { "eye.swap": 6, "mouth.open": 0.4, "mouth.tongue": 1, "mouth.smile": -0.3 } },
  { n: "Blank stare", v: { "eye.swap": 7, "mouth.smile": -0.1 } },
  { n: "Pout", v: { "mouth.wide": -1, "mouth.smile": -0.3, "brow.inner": -0.4 } },
  { n: "Kiss", v: { "mouth.wide": -1, "mouth.open": 0.1, "eye.blink": 0.9 } },
  { n: "Yell", v: { "mouth.open": 1, "mouth.wide": 0.5, "mouth.smile": -0.3, "brow.inner": -0.8, "eye.lid": 0.6 } },
  { n: "Whistle", v: { "mouth.wide": -1, "mouth.open": 0.25, "look.y": -0.4, "brow.raise": 0.4 } },
  { n: "Determined", v: { "brow.inner": -0.6, "eye.lid": 0.4, "mouth.smile": -0.1, "mouth.skew": 0.2 } },
  { n: "Embarrassed", v: { "mouth.smile": 0.2, "mouth.wide": 0.4, "look.y": 0.6, "brow.inner": 0.7 } },
  { n: "Shy", v: { "look.x": -0.5, "look.y": 0.4, "mouth.smile": 0.3, "eye.blink": 0.3 } }
];
// emotion presets (marks + colours from the emotion panel) on top of a rig expression
export function emotionExpr(name: string): string {
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [[/rage|furious|hothead/, "Furious"], [/embarrass/, "Embarrassed"], [/shy/, "Shy"], [/sweatdrop/, "Bored"], [/cry|teary|wrong/, "Crying"],
    [/sparkle|excited/, "Starstruck"], [/dread|freez/, "Scared"], [/smug|cheeky/, "Smirk"], [/shock|surprise|zapped/, "Shocked"], [/idea|correct|happy/, "Big grin"],
    [/confused/, "Confused"], [/dizzy|dazed/, "Dizzy"], [/hit/, "Knocked out"], [/love/, "In love"], [/pout/, "Pout"], [/sleep|asleep/, "Sleepy"], [/sing/, "Laugh"],
    [/nervous/, "Nervous"], [/gloom/, "Sad"]];
  for (const [re, e] of map) if (re.test(n)) return e;
  return "Happy";
}

// mouth shapes A-H, X (Preston Blair / Rhubarb) as control values
export const VISEMES: Record<string, Record<string, number>> = {
  X: { "mouth.open": 0, "mouth.wide": 0 },
  A: { "mouth.open": 0, "mouth.wide": 0.05 },                       // M B P
  B: { "mouth.open": 0.18, "mouth.wide": 0.45, "mouth.teeth": 1 },   // ee, s, k
  C: { "mouth.open": 0.45, "mouth.wide": 0.2 },                     // eh, ae
  D: { "mouth.open": 0.9, "mouth.wide": 0.25 },                     // ah
  E: { "mouth.open": 0.5, "mouth.wide": -0.6 },                     // oh
  F: { "mouth.open": 0.25, "mouth.wide": -0.95 },                   // oo, w
  G: { "mouth.open": 0.12, "mouth.wide": 0.1, "mouth.teeth": 1 },   // f, v
  H: { "mouth.open": 0.42, "mouth.wide": 0.05, "mouth.tongue": 1 }  // l
};

let seq = 0;
const xid = () => "xp" + Date.now().toString(36) + (seq++).toString(36);
export interface Anim { ease: Ease; frames: number }
// put an expression on the timeline as one block: every control it touches gets a
// key at t (where it was) and at t + frames (the new value); all tagged with the block
export function applyExpression(L: FaceRigLayer, name: string, values: Record<string, number>, t: number, fps: number, A: Anim, keys: string[] = EXPR_KEYS): string {
  const v = expand(values);
  const id = xid();
  L.exprs = [...(L.exprs || []), { id, name, t }];
  const t1 = t + Math.max(0, A.frames) / fps;
  const touch = new Set([...keys, ...Object.keys(v)]);
  for (const k of touch) {
    const c = CTRL[k];
    if (!c) continue;
    const target = v[k] ?? c.def, from = cv(L, k, t);
    const ease: Ease = c.hold ? "hold" : A.ease;
    const list: Key<number>[] = (L.tracks[k] || []).filter((q) => q.t < t - 1e-6 || q.t > t1 + 1e-6);
    if (t1 > t + 1e-6) list.push({ t, v: from, ease, src: id }, { t: t1, v: target, ease, src: id });
    else list.push({ t, v: target, ease: "hold", src: id });
    L.tracks[k] = list.sort((a, b) => a.t - b.t);
    L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
  }
  return id;
}
export function exprSpan(L: FaceRigLayer, id: string): [number, number] {
  const e = (L.exprs || []).find((q) => q.id === id);
  let a = e ? e.t : Infinity, b = e ? e.t + 0.3 : -Infinity;
  for (const list of Object.values(L.tracks)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t); }
  for (const x of L.extras) if (x.src === id) { a = Math.min(a, x.t0); b = Math.max(b, x.t1); }
  for (const c of L.colorEvents) if (c.src === id) { a = Math.min(a, c.t); b = Math.max(b, c.t + c.dur * 0.5 + c.hold); }
  return [a, Math.max(b, a + 0.3)];
}
export function removeExpr(L: FaceRigLayer, id: string) {
  for (const k of Object.keys(L.tracks)) L.tracks[k] = L.tracks[k].filter((q) => q.src !== id);
  L.extras = L.extras.filter((x) => x.src !== id);
  L.colorEvents = L.colorEvents.filter((c) => c.src !== id);
  L.exprs = (L.exprs || []).filter((q) => q.id !== id);
}
export function moveExpr(L: FaceRigLayer, id: string, dt: number) {
  for (const k of Object.keys(L.tracks)) { for (const q of L.tracks[k]) if (q.src === id) q.t += dt; L.tracks[k].sort((a, b) => a.t - b.t); }
  for (const x of L.extras) if (x.src === id) { x.t0 += dt; x.t1 += dt; }
  for (const c of L.colorEvents) if (c.src === id) c.t += dt;
  for (const e of L.exprs || []) if (e.id === id) e.t += dt;
}
// lip sync: cues (Rhubarb / auto / text) -> mouth controls, as one "Lip sync" block
export function applyVisemes(L: FaceRigLayer, cues: { start: number; end: number; value: string }[], t0: number, fps: number, minFrames = 2): number {
  const seqv: { t: number; v: string }[] = [];
  for (const c of cues) {
    if (seqv.length && seqv[seqv.length - 1].v === c.value) continue;
    if (seqv.length && c.end - c.start < minFrames / fps && c.value !== "X") continue;
    seqv.push({ t: t0 + c.start, v: c.value });
  }
  if (!seqv.length) return 0;
  const id = xid();
  L.exprs = [...(L.exprs || []), { id, name: "Lip sync", t: seqv[0].t }];
  const keys = ["mouth.open", "mouth.wide", "mouth.teeth", "mouth.tongue"];
  const a = seqv[0].t, b = t0 + (cues[cues.length - 1]?.end ?? 0) + 0.05;
  for (const k of keys) {
    const list = (L.tracks[k] || []).filter((q) => q.t < a - 1e-6 || q.t > b + 1e-6);
    for (const q of seqv) list.push({ t: q.t, v: VISEMES[q.v]?.[k] ?? CTRL[k].def, ease: "smooth", src: id });
    list.push({ t: b, v: CTRL[k].def, ease: "smooth", src: id });
    L.tracks[k] = list.sort((x, y) => x.t - y.t);
    L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
  }
  return seqv.length;
}
// a blink: closes and reopens over 4 frames (its own little block)
export function blinkAt(L: FaceRigLayer, t: number, fps: number) {
  const id = xid();
  L.exprs = [...(L.exprs || []), { id, name: "Blink", t }];
  for (const k of ["eyeL.blink", "eyeR.blink"]) {
    const v0 = cv(L, k, t);
    const list = (L.tracks[k] || []).filter((q) => q.t < t - 1e-6 || q.t > t + 5 / fps);
    list.push({ t, v: v0, ease: "smooth", src: id }, { t: t + 2 / fps, v: 1, ease: "smooth", src: id }, { t: t + 4 / fps, v: v0, ease: "smooth", src: id });
    L.tracks[k] = list.sort((a, b) => a.t - b.t);
    L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
  }
}
