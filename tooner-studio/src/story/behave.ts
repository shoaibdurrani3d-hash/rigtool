// Story 2.0 behaviour (Phase 10B): expressions as weighted mixes, layered modifiers on top of the action
// (posture, lean, sway, nod, head turns), gaze, turning to face someone, and walking from A to B.
// Everything becomes ordinary keys on the face kit / character tracks, so it can be edited afterwards.
import type { Animated, Ease, FaceKitLayer, Key } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { applyExpression, setPose } from "../facekit/ops";
import { expressionNames } from "../facekit/ops";
import { exprPoseFor } from "../facekit/kit";

export interface Mix { name: string; w: number }
const lc = (s: string) => s.toLowerCase().trim();

// ---------------------------------------------------------------- keys
// replace a stretch of a track with samples of (what it was) + f(u), u = 0..1 over t0..t1
export function overlay(list: Key<number>[] | undefined, t0: number, t1: number, f: (u: number) => number, n = 8, def = 0, ease: Ease = "smooth"): Key<number>[] {
  const old = list || [];
  const out = old.filter((k) => k.t < t0 - 1e-4 || k.t > t1 + 1e-4);
  if (!old.length) out.push({ t: 0, v: def, ease: "smooth" });
  for (let i = 0; i <= n; i++) { const u = i / n, t = t0 + (t1 - t0) * u; out.push({ t: Math.round(t * 1000) / 1000, v: Math.round((evalKeys(old, t, def) + f(u)) * 1000) / 1000, ease }); }
  return out.sort((a, b) => a.t - b.t);
}
// ease in over `rise`, hold, ease out over `fall`
const envelope = (u: number, T: number, rise: number, fall: number) => { const t = u * T; return t < rise ? sm(t / rise) : t > T - fall ? sm((T - t) / fall) : 1; };
const sm = (x: number) => { const q = Math.max(0, Math.min(1, x)); return q * q * (3 - 2 * q); };

// ---------------------------------------------------------------- expression mixer
// the face's expression sliders (fk.x.<name>) give a blend: rest + w1 (pose1 - rest) + w2 (pose2 - rest) …
// A single full expression uses the expression itself (its own lids, marks, mouth); a mix rests the
// face and keys the sliders. "over" = how long the change takes.
export function sliderNames(F: FaceKitLayer) { return Object.keys(F.tracks).filter((k) => k.startsWith("fk.x.")); }
export function applyMix(F: FaceKitLayer, mix: Mix[], t: number, over: number, ease: Ease, fps: number, report?: (s: string) => void): boolean {
  const names = expressionNames(F), find = (n: string) => names.find((q) => lc(q) === lc(n)) || names.find((q) => lc(q).startsWith(lc(n)));
  const ok = mix.map((m) => ({ ...m, name: find(m.name.replace(/_/g, " ")) || "" })).filter((m) => m.name);
  for (const m of mix) if (!find(m.name.replace(/_/g, " "))) report?.(`expression "${m.name}"`);
  if (!ok.length) return false;
  const frames = Math.max(1, Math.round(over * fps));
  const single = ok.length === 1 && ok[0].w >= 99.5;
  // sliders to their new values (0 for the ones not in this mix)
  const want = new Map(single ? [] : ok.map((m) => ["fk.x." + m.name, m.w / 100] as [string, number]));
  for (const k of new Set([...sliderNames(F), ...want.keys()])) {
    const list = F.tracks[k] || [{ t: 0, v: 0 }];
    const v0 = evalKeys(list, t, 0), v1 = want.get(k) ?? 0;
    if (Math.abs(v0 - v1) < 1e-4 && !want.has(k)) continue;
    const rest = list.filter((q) => q.t < t - 1e-4 || q.t > t + over + 1e-4);
    rest.push({ t, v: v0, ease }, { t: t + Math.max(1 / fps, over), v: v1, ease: "smooth" });
    F.tracks[k] = rest.sort((a, b) => a.t - b.t);
    F.trackAnim = { ...(F.trackAnim || {}), [k]: true };
  }
  if (single) { applyExpression(F, ok[0].name, t, { ease, frames }, fps); return true; }
  // a mix: the face goes to rest under the sliders (each part to its rest pose)
  for (const p of F.parts) if (p.kind !== "head" && p.poses.includes(p.rest)) setPose(F, [p.id], p.rest, t, { ease, frames }, undefined, fps);
  F.exprs = [...(F.exprs || []), { id: "xp" + Math.random().toString(36).slice(2, 8), name: ok.map((m) => m.name + " " + Math.round(m.w)).join(", "), t }];
  void exprPoseFor;
  return true;
}
// per feature: "eyes: shocked", "brows: angry", "mouth: smile" (the strongest of a mix)
export function applyFeature(F: FaceKitLayer, feature: string, pose: string, t: number, over: number, ease: Ease, fps: number): boolean {
  const kind = /eye/.test(feature) ? "eye" : /brow/.test(feature) ? "brow" : /mouth|lip/.test(feature) ? "mouth" : /nose/.test(feature) ? "nose" : "";
  const parts = F.parts.filter((p) => p.kind === kind);
  const ids = parts.map((p) => ({ p, pose: exprPoseFor(p, pose) || (p.poses.includes(pose) ? pose : null) })).filter((q) => q.pose);
  for (const q of ids) setPose(F, [q.p.id], q.pose!, t, { ease, frames: Math.max(1, Math.round(over * fps)) }, undefined, fps);
  return ids.length > 0;
}

// posture from emotion (the body follows the face): head drops when sad, chest lifts when happy…
const POSTURE: Record<string, { h?: number; sq1?: number; sq0?: number; b?: number }> = {
  sad: { h: 10, sq1: -2.5 }, crying: { h: 12, sq1: -3 }, tired: { h: 8, sq1: -2 }, bored: { h: 6, sq1: -1.5 }, shame: { h: 12, sq1: -2 }, concerned: { h: 4, sq1: -1 }, pensive: { h: 5 },
  happy: { h: -4, sq1: 1.5 }, excited: { h: -6, sq1: 2.5 }, laughing: { h: -5, sq1: 1.5 }, confident: { h: -6, sq1: 2 }, triumph: { h: -8, sq1: 3 }, pleased: { h: -3, sq1: 1 },
  angry: { h: 3, sq0: 2.5, sq1: 1 }, rage: { h: 4, sq0: 4, sq1: 1.5 }, irritated: { h: 2, sq0: 1.5 },
  scared: { h: 6, sq1: -4, sq0: -2 }, nervous: { h: 4, sq1: -2, sq0: -1.5 }, shocked: { h: -4, sq1: 2 }, surprised: { h: -3, sq1: 1.5 }
};
export function posture(L: Animated, mix: Mix[], t: number, over = 0.45, amount = 1) {
  const target: Record<string, number> = {};
  for (const m of mix) { const P = POSTURE[lc(m.name)]; if (!P) continue; for (const [k, v] of Object.entries(P)) target[k] = (target[k] || 0) + (v as number) * (m.w / 100) * amount; }
  for (const k of ["h", "sq0", "sq1"]) {
    const list = L.tracks?.[k] || [];
    const v0 = evalKeys(list, t, 0), v1 = target[k] || 0;
    if (Math.abs(v0 - v1) < 0.05 && !list.length) continue;
    const out = list.filter((q) => q.t < t - 1e-4 || q.t > t + over + 1e-4);
    if (!out.length) out.push({ t: 0, v: 0, ease: "smooth" });
    out.push({ t, v: v0, ease: "smooth" }, { t: t + over, v: v1, ease: "smooth" });
    L.tracks = { ...(L.tracks || {}), [k]: out.sort((a, b) => a.t - b.t) };
  }
}

// ---------------------------------------------------------------- layered modifiers
// a word in a behaviour line that adds to whatever the body is doing. Returns false if not one.
// amt: the number after it ("lean_forward 0.3"); side: +1 when the character faces screen right
export function modifier(L: Animated, word: string, t0: number, t1: number, side: number): boolean {
  const w = lc(word).replace(/[_-]+/g, " ").trim();
  const num = Number(/(-?\d+(?:\.\d+)?)/.exec(w)?.[1] ?? NaN);
  const amt = isFinite(num) ? num : 1, T = Math.max(0.3, t1 - t0);
  const env = (u: number) => envelope(u, T, Math.min(0.35, T / 3), Math.min(0.35, T / 3));
  const tr = (k: string, f: (u: number) => number, n = 10) => { L.tracks = { ...(L.tracks || {}), [k]: overlay(L.tracks?.[k], t0, t1, f, n) }; };
  let m: RegExpExecArray | null;
  if (/^(slight )?sway(ing)?\b/.test(w)) { const a = /slight/.test(w) ? 0.6 : 1.2; tr("b", (u) => Math.sin(u * T * Math.PI * 0.8) * 2.2 * a * env(u), 16); tr("x", (u) => Math.sin(u * T * Math.PI * 0.8) * 5 * a * env(u), 16); return true; }
  if (/^lean (forward|in)/.test(w)) { tr("b", (u) => side * 9 * (isFinite(num) ? num * 2 : 1) * env(u)); tr("h", (u) => 4 * env(u)); return true; }
  if (/^lean (back|backward|away)/.test(w)) { tr("b", (u) => -side * 7 * (isFinite(num) ? num * 2 : 1) * env(u)); tr("h", (u) => -3 * env(u)); return true; }
  if ((m = /^posture:? (slump|slumped|hunch|hunched|tense|proud|upright|chest up)/.exec(w))) {
    const k = m[1];
    if (/slump|hunch/.test(k)) { tr("h", (u) => 10 * amt * env(u)); tr("sq1", (u) => -3 * amt * env(u)); }
    else if (/tense/.test(k)) { tr("sq0", (u) => -2 * amt * env(u)); tr("h", (u) => 2 * amt * env(u)); }
    else { tr("h", (u) => -6 * amt * env(u)); tr("sq1", (u) => 2.5 * amt * env(u)); }
    return true;
  }
  if (/^nod(ding|s)?\b/.test(w)) { tr("h", (u) => Math.sin(u * Math.PI * 2 * Math.max(1, Math.round(T / 0.45))) * 9 * env(u), 24); return true; }
  if (/^(shake head|head shake|shakes head|no)$/.test(w)) { tr("t", (u) => Math.sin(u * Math.PI * 2 * Math.max(1, Math.round(T / 0.4))) * 18 * env(u), 24); return true; }
  if ((m = /^head turn (-?\d+(?:\.\d+)?)\s*°?\s*(left|right)?/.exec(w))) { const d = Number(m[1]) * (m[2] === "left" ? -1 : 1); tr("t", (u) => d * env(u)); return true; }
  if (/^(look|looks|looking|gaze) down\b/.test(w)) { tr("h", (u) => 9 * env(u)); return true; }
  if (/^(look|looks|looking|gaze) up\b/.test(w)) { tr("h", (u) => -9 * env(u)); return true; }
  if (/^(shiver|shake|tremble|trembling)$/.test(w)) { tr("x", (u) => Math.sin(u * T * 60) * 2.5 * env(u), Math.min(80, Math.round(T * 30))); return true; }
  if (/^(breathe|breathing|hold still|shocked hold|idle)$/.test(w)) return true;            // idle life already breathes
  return false;
}

// gaze: eyes (face kit look), head (head turn), body (turn three quarters) toward a point; side = +1 when it is to the right
export function gaze(F: FaceKitLayer | null, L: Animated, mode: "eyes" | "head" | "body", dx: number, dy: number, t0: number, t1: number) {
  const n = Math.hypot(dx, dy) || 1, lx = Math.max(-1, Math.min(1, (dx / n) * 1.3)), ly = Math.max(-1, Math.min(1, (dy / n) * 0.8));
  const T = Math.max(0.3, t1 - t0), env = (u: number) => envelope(u, T, Math.min(0.25, T / 3), Math.min(0.3, T / 3));
  if (F) for (const [k, v] of [["fk.look.x", lx], ["fk.look.y", ly]] as const) { F.tracks[k] = overlay(F.tracks[k], t0, t1, (u) => v * env(u), 8); F.trackAnim = { ...(F.trackAnim || {}), [k]: true }; }
  if (mode !== "eyes") L.tracks = { ...(L.tracks || {}), t: overlay(L.tracks?.t, t0, t1, (u) => Math.sign(dx) * Math.min(28, Math.abs(lx) * 28) * env(u), 8) };
}
// turn the body to face a yaw over `dur` (characters: 90 = camera, 45 = three quarters right…)
export function turnTo(L: Animated, yaw: number, t: number, dur = 0.4) {
  const y0 = evalKeys(L.yaw, t, L.kind === "character" ? 90 : 0);
  const out = (L.yaw || []).filter((k) => k.t < t - 1e-4 || k.t > t + dur + 1e-4);
  out.push({ t, v: y0, ease: "smooth" }, { t: t + dur, v: yaw, ease: "hold" });
  L.yaw = out.sort((a, b) => a.t - b.t);
}

// ---------------------------------------------------------------- walking
export interface Walk { who: string; t0: number; t1: number; to: string; from?: string; run: boolean; style?: string; arrive?: string; src: number; shot: number }
// "walk to Ann", "walk from (0,0,0) to right_of Fire 1m | style: casual | speed: fast | arrive_pose: stand", "run to Car"
export function parseWalk(text: string): { to: string; from?: string; run: boolean; speed?: string; style?: string; arrive?: string } | null {
  const m = /^(walk|walks|walking|run|runs|running|jog|jogs|stroll|strolls|go|goes|move|moves|step|steps)\s+(?:from\s+(.+?)\s+)?to\s+([^|]+?)\s*(\|.*)?$/i.exec(text.trim());
  if (!m) return null;
  const o: Record<string, string> = {};
  for (const p of (m[4] || "").split("|")) { const q = /^\s*([\w_ ]+?)\s*:\s*(.+?)\s*$/.exec(p); if (q) o[lc(q[1]).replace(/\s+/g, "_")] = q[2]; }
  return { from: m[2], to: m[3].trim(), run: /run|jog/i.test(m[1]), speed: o.speed, style: o.style, arrive: o.arrive_pose || o.arrive };
}
// metres per second for a walk
export function walkSpeed(run: boolean, speed?: string, style?: string) {
  let v = run ? 3.6 : 1.35;
  if (/slow|stroll|sneak/i.test((speed || "") + " " + (style || ""))) v *= 0.65;
  if (/fast|quick|hurry|brisk/i.test((speed || "") + " " + (style || ""))) v *= 1.35;
  return v;
}
