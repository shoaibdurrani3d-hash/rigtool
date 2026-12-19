// E6 Scenery by the mouse (owner 2026-12-19: "Build E6", mockup tests/browser/mockups-e6.html): Motion Pilot › 🌿 Scene. The mouse drives
// the scenery - Tooner's own (Cartoon Animator has no scenery mode). The performance (cursor + button, one sample per frame) becomes:
//   🌬 Wind   swipe = a GUST (event) that travels along the swipe at the swipe's speed: plants near it bend, then swing back (renderer adds
//             gustAt() to each plant's wind); or mouse speed = keys on the scene wind ("wind:" strength / direction / gust speed)
//   📷 Shake  click = a burst, hold = handheld wobble: camera = SHAKE events (screen offset, like the caption shakes); an object = keys
//   💡 Light  cursor near = brighter, mouse speed = flicker, click = flash: keys on a light's intensity or a lamp's brightness ("glow")
//   ☁ Sky     the cloud generators follow the mouse left / right with Lazy Mouse: Position X keys
//   🧲 Physics click = drop (Gravity from that frame + Collision) / shatter there (Shatter at that frame and point); drag + let go =
//             throw (keys while held, Gravity from the release carrying its speed); cursor = magnet / blower (Attractor keyed to the cursor)
// Gusts and shakes are saved as events (anim.gusts / anim.shakes) with a marker key each on the "scene:" track, and computed on every
// frame from them: scrubbing, playing and exporting look the same. Everything here is pure (the window gives it hit-testing).
import type { Id, Scene } from "./types";
import { LITK, MODK, SCK, WINDK, glowOf, lampOf, newAnim, poseNode, readVal, setKey, type Key } from "./anim";
import { newMod, PHYS, type Modifier } from "./mods";
import { thinKeys } from "./pilot";
import { groupNodes, itemOf } from "./doc";
import { noise1, seedOf } from "./motion";
import { affInv, worldAff } from "./geom";

export interface SceneOpts {
  wind: boolean; blows: "plants" | "selected"; wMode: "swipe" | "speed"; wStr: number; gustW: number; calm: number;
  shake: boolean; shakeOn: "camera" | "selected"; burst: boolean; burstAmt: number; burstLen: number; hold: boolean; holdAmt: number;
  light: boolean; lightId: string; near: boolean; range: number; flicker: boolean; flash: boolean; flashAmt: number; flashLen: number;
  sky: boolean; skyLazy: number;
  click: "drop" | "shatter" | "none"; drag: "throw" | "none"; throwK: number; cursor: "off" | "magnet" | "blower"; radius: number;
}
export const SCENE_DEFAULT: SceneOpts = {
  wind: true, blows: "plants", wMode: "swipe", wStr: 1, gustW: 300, calm: 24,
  shake: true, shakeOn: "camera", burst: true, burstAmt: 30, burstLen: 12, hold: false, holdAmt: 8,
  light: true, lightId: "", near: true, range: 600, flicker: false, flash: true, flashAmt: 2, flashLen: 6,
  sky: true, skyLazy: 70,
  click: "none", drag: "none", throwK: 1, cursor: "off", radius: 300,
};
export function upScene(raw: unknown): SceneOpts {
  const r = (raw ?? {}) as Record<string, unknown>, o: Record<string, unknown> = { ...SCENE_DEFAULT };
  for (const k of Object.keys(SCENE_DEFAULT)) if (typeof r[k] === typeof (SCENE_DEFAULT as unknown as Record<string, unknown>)[k]) o[k] = r[k];
  return o as unknown as SceneOpts;
}
// ready Scene profiles (📚 / the list; your own via 💾 = preset kind "scenepilot"): each sets the whole panel
export interface SProfile { id: string; name: string; note: string; o: Partial<SceneOpts> }
const OFF: Partial<SceneOpts> = { wind: false, shake: false, light: false, sky: false, click: "none", drag: "none", cursor: "off" };
export const SCENE_PROFILES: SProfile[] = [
  { id: "s_meadow", name: "Windy meadow", note: "swipes = gusts through the grass and trees, the clouds drift after the mouse", o: { ...OFF, wind: true, wMode: "swipe", wStr: 1.2, gustW: 350, calm: 30, sky: true, skyLazy: 80 } },
  { id: "s_speed", name: "Wind by mouse speed", note: "Cartoon Animator's rule: small slow = breeze, large fast = strong wind, left / right = its direction", o: { ...OFF, wind: true, wMode: "speed", wStr: 1 } },
  { id: "s_quake", name: "Earthquake", note: "every click jolts the camera, holding the button keeps it shaking", o: { ...OFF, shake: true, shakeOn: "camera", burst: true, burstAmt: 45, burstLen: 20, hold: true, holdAmt: 14 } },
  { id: "s_lamp", name: "Flickering street lamp", note: "the lamp flickers when the mouse moves fast, steady when it is still", o: { ...OFF, light: true, near: false, flicker: true, flash: false } },
  { id: "s_thunder", name: "Thunder flash", note: "a click = a flash of the light and a jolt of the camera", o: { ...OFF, light: true, near: false, flash: true, flashAmt: 3, flashLen: 8, shake: true, burst: true, burstAmt: 20, burstLen: 10 } },
  { id: "s_break", name: "Kick and break", note: "click = it shatters where you clicked, drag + let go = thrown", o: { ...OFF, click: "shatter", drag: "throw", throwK: 1 } },
];

// ---- events ----
export interface Gust { id: string; f0: number; pts: [number, number, number, number][]; w: number; calm: number }      // pts: x, y, frame from f0, signed strength
export interface Shake { id: string; f0: number; kind: "burst" | "hold"; a: number; len: number }
export interface SIn { x: number; y: number; down: boolean }
const newEvId = (k: string) => k + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
const markers = (s: Scene, p: "gust" | "shake"): Key[] => s.anim?.tracks[SCK]?.[p] ?? [];

// the gusts blowing at frame f (each swipe sample that is still pushing), cached per anim + frame: the renderer asks per plant
type GS = { x: number; y: number; a: number; w2: number };
let gCache: { a: object | undefined; f: number; out: GS[] } | null = null;
export function gustField(s: Scene, f: number): GS[] {
  if (gCache && gCache.a === s.anim && gCache.f === f) return gCache.out;
  const out: GS[] = [], G = new Map((s.anim?.gusts ?? []).map((g) => [g.id, g]));
  for (const k of markers(s, "gust")) {
    const g = G.get(String(k.v)); if (!g) continue; const tau = Math.max(1, g.calm / 2.5);
    for (const [x, y, df, amp] of g.pts) { const d = f - (k.f + df); if (d < 0 || d > g.calm * 3) continue; const r = Math.min(1, (d + 0.5) / 2) * Math.exp(-d / tau); if (Math.abs(amp * r) > 1e-3) out.push({ x, y, a: amp * r, w2: g.w * g.w }); }
  }
  gCache = { a: s.anim, f, out }; return out;
}
// extra wind at a point (the same units as the scene wind: added to it, so a plant bends as in a strong wind while the gust passes)
// the strongest push near the point (not the sum: a swipe has a sample on every frame, so many lie close together; summed, a slow swipe
// would blow many times harder than its Strength)
export function gustAt(field: GS[], x: number, y: number): number {
  let v = 0; for (const q of field) { const dx = x - q.x, dy = y - q.y, e = (dx * dx + dy * dy) / q.w2; if (e < 9) { const c = q.a * Math.exp(-e); if (Math.abs(c) > Math.abs(v)) v = c; } } return v;
}
// the camera shake at time t (screen offset in frame units), from the shake events
export function sceneShake(s: Scene, t: number): { dx: number; dy: number } {
  const ms = markers(s, "shake"); if (!ms.length) return { dx: 0, dy: 0 };
  const fps = s.anim?.fps ?? 24, F = t * fps, S = new Map((s.anim?.shakes ?? []).map((q) => [q.id, q])); let dx = 0, dy = 0;
  for (const k of ms) {
    const q = S.get(String(k.v)); if (!q) continue; const d = F - k.f, sd = seedOf(q.id) * 50;
    if (q.kind === "burst") { if (d < 0 || d > q.len * 2.5) continue; const a = q.a * Math.exp(-d / Math.max(1, q.len / 3)); dx += Math.sin(d * 2.3 + sd) * a; dy += Math.cos(d * 1.9 + sd * 1.7) * a * 0.8; }
    else { if (d < 0 || d > q.len) continue; const a = q.a * Math.min(1, d / 3, (q.len - d) / 3); dx += (noise1(F * 0.35 + sd) * 2 - 1) * a; dy += (noise1(F * 0.31 + sd + 40) * 2 - 1) * a; }
  }
  return { dx, dy };
}

// ---- what the take will drive (lights + lamps for 💡, clouds for ☁) ----
export function lightTargets(s: Scene): { id: string; name: string }[] {
  const out = (s.lights ?? []).filter((l) => l.type !== "sun").map((l) => ({ id: LITK + l.id, name: "💡 " + l.name }));
  for (const n of Object.values(s.nodes)) if (lampOf(n)) out.push({ id: n.id, name: "🏮 " + n.name });
  return out;
}
export const cloudGroups = (s: Scene): Id[] => Object.values(s.nodes).filter((n) => n.kind === "group" && n.gen?.asset === "cloud").map((n) => n.id);
// where a light / lamp is (frame units): a lamp = its lamp glasses (the nearest counts)
function lightPoints(s: Scene, tid: string): [number, number][] {
  if (tid.startsWith(LITK)) { const l = s.lights?.find((q) => LITK + q.id === tid); return l ? [[l.x, l.y]] : []; }
  const out: [number, number][] = [], eat = (id: Id) => { const n = s.nodes[id]; if (!n) return; if (n.kind === "group") { n.children.forEach(eat); return; } if (/lamp glass$/.test(n.name)) { const W = worldAff(s, n, false); out.push([W[4], W[5]]); } };
  eat(tid); if (!out.length && s.nodes[tid]) { const W = worldAff(s, s.nodes[tid], false); out.push([W[4], W[5]]); } return out;
}

// ---- the take ----
// pick = what a click at (x, y) selects (a generator item's shape is fine: the take groups the item's shapes, e.g. "Bench 1", and acts on
// the group, so a bench falls / flies / breaks as one); box = an object's world box in the scene given
export interface STakeCtx { pick?: (x: number, y: number) => Id | null; box?: (id: Id, s: Scene) => [number, number, number, number] | null; selection?: Id[] }
interface Press { a: number; b: number; moved: number }      // frames (index in the take) of a button press, how far the cursor went
function pressesOf(fr: SIn[]): Press[] {
  const out: Press[] = []; let a = -1;
  for (let i = 0; i <= fr.length; i++) { const d = i < fr.length && fr[i].down; if (d && a < 0) a = i; if (!d && a >= 0) { let m = 0; for (let j = a + 1; j < i; j++) m = Math.max(m, Math.hypot(fr[j].x - fr[a].x, fr[j].y - fr[a].y)); out.push({ a, b: i - 1, moved: m }); a = -1; } }
  return out;
}
// keys from frame f0 replacing what the row had in [a, b]
function putRow(s: Scene, id: Id, p: string, f0: number, vals: number[], tol: number): Scene {
  if (!vals.length) return s; const A = s.anim ?? newAnim(), tr = { ...(A.tracks[id] ?? {}) }, a = f0, b = f0 + vals.length - 1;
  tr[p] = [...(tr[p] ?? []).filter((k) => k.f < a || k.f > b), ...thinKeys(vals, tol).map((k) => ({ ...k, f: k.f + f0 }))].sort((x, y) => x.f - y.f);
  return { ...s, anim: { ...A, frames: Math.max(A.frames, b + 1), tracks: { ...A.tracks, [id]: tr } } };
}
const smooth = (v: number[], k: number) => { const out: number[] = []; let c = v[0] ?? 0; for (const q of v) { c += (q - c) * k; out.push(c); } return out; };
export interface STakeResult { scene: Scene; done: string[] }
export function sceneTake(base: Scene, fr: SIn[], o: SceneOpts, f0: number, ctx: STakeCtx = {}): STakeResult {
  let s = base; const n = fr.length, done: string[] = []; if (!n) return { scene: s, done };
  const A0 = s.anim ?? newAnim(), fps = A0.fps ?? 24, ref = s.frame.h, f1 = f0 + n - 1, P = pressesOf(fr);
  const clicks = P.filter((q) => q.moved < ref * 0.015 && q.b - q.a < 10), drags = P.filter((q) => q.moved >= ref * 0.015);
  // a new take replaces the events whose marker is inside its frames
  // a new take replaces the events inside its frames - only the kinds it records (a shake pass keeps the gusts of an earlier wind pass)
  const redo = { gust: o.wind && o.wMode === "swipe", shake: o.shake && o.shakeOn === "camera" };
  const keepM = (p: "gust" | "shake") => markers(s, p).filter((k) => !redo[p] || k.f < f0 || k.f > f1);
  let gusts = [...(A0.gusts ?? [])], shakes = [...(A0.shakes ?? [])], gm = keepM("gust"), sm = keepM("shake");
  const made = new Map<string, Id>();
  const asOne = (ids: Id[]): Id | null => {      // one object for physics: a generator item's shapes become one group (once per take)
    const ok = ids.filter((id) => s.nodes[id]); if (ok.length < 2) return ok[0] ?? null; const k = [...ok].sort().join();
    const had = made.get(k); if (had) return had; const r = groupNodes(s, ok, s.nodes[ok[0]].name.split(" · ")[0] || "Item"); if (!r.id) return ok[0];
    s = r.scene; made.set(k, r.id); return r.id;
  };
  const pickAt = (i: number) => { const h = ctx.pick?.(fr[i].x, fr[i].y); return h && s.nodes[h] ? asOne(itemOf(s, h)) : null; };
  const throws = o.drag === "throw" ? drags.map((q) => ({ q, id: pickAt(q.a) })).filter((t): t is { q: Press; id: Id } => !!t.id) : [];
  // 🌬 wind
  if (o.wind && o.wMode === "swipe") {
    for (const q of drags) {
      if (throws.some((t) => t.q === q)) continue;
      const pts: Gust["pts"] = [], vx = (i: number) => (fr[Math.min(q.b, i + 1)].x - fr[Math.max(q.a, i - 1)].x) / 2, dir0 = Math.sign(fr[q.b].x - fr[q.a].x) || 1;
      for (let i = q.a; i <= q.b; i++) { const v = vx(i), sp = Math.min(1.6, Math.max(0.35, Math.abs(v) / (ref * 0.012))); pts.push([Math.round(fr[i].x), Math.round(fr[i].y), i - q.a, Math.round(o.wStr * (Math.sign(v) || dir0) * sp * 1000) / 1000]); }
      const g: Gust = { id: newEvId("g"), f0: f0 + q.a, pts, w: o.gustW, calm: o.calm }; gusts.push(g); gm.push({ f: g.f0, v: g.id, i: "linear", o: "hold" });
    }
    if (drags.length) done.push(`🌬 ${drags.length - throws.length} gust${drags.length - throws.length === 1 ? "" : "s"}`);
  }
  if (o.wind && o.wMode === "speed") {      // Cartoon Animator's rule: small slow = breeze, large fast = strong wind, small fast = tremble, left / right = its direction
    const sp = smooth(fr.map((q, i) => (i ? Math.hypot(q.x - fr[i - 1].x, q.y - fr[i - 1].y) : 0)), 0.25), dx = smooth(fr.map((q, i) => (i ? q.x - fr[i - 1].x : 0)), 0.2);
    let dir = s.wind.direction || 1; const str: number[] = [], dr: number[] = [], gsp: number[] = [];
    for (let i = 0; i < n; i++) { if (Math.abs(dx[i]) > ref * 0.002) dir = Math.sign(dx[i]); const k = Math.min(1, sp[i] / (ref * 0.03)); str.push(Math.round(o.wStr * (0.08 + 1.4 * k) * 1000) / 1000); dr.push(dir); gsp.push(Math.round(120 + 600 * k)); }
    s = putRow(putRow(putRow(s, WINDK, "strength", f0, str, 0.02), WINDK, "direction", f0, dr, 0.01), WINDK, "gustSpeed", f0, gsp, 10); done.push("🌬 scene wind keys");
  }
  if (o.wind && o.blows === "selected" && ctx.selection?.length) {      // characters / objects bend in the gusts too: a Wind modifier with no wind of its own
    const ids = ctx.selection.filter((id) => s.nodes[id]); if (ids.length && !(s.mods ?? []).some((m) => m.type === "wind" && m.name.startsWith("🌿") && ids.every((id) => m.targets.includes(id)))) { const m = newMod("wind", ids); s = { ...s, mods: [...(s.mods ?? []), { ...m, name: "🌿 Gusts bend these", p: { ...m.p, strength: 0.0001 } }] }; }
  }
  // 📷 shake
  if (o.shake) {
    const ev: Shake[] = [];
    for (const q of P) { if (q.moved >= ref * 0.015) continue; if (o.burst) ev.push({ id: newEvId("k"), f0: f0 + q.a, kind: "burst", a: o.burstAmt, len: o.burstLen }); if (o.hold && q.b - q.a >= 8) ev.push({ id: newEvId("k"), f0: f0 + q.a + (o.burst ? 1 : 0), kind: "hold", a: o.holdAmt, len: q.b - q.a + 1 }); }
    if (o.shakeOn === "camera") { for (const e of ev) { shakes.push(e); sm.push({ f: e.f0, v: e.id, i: "linear", o: "hold" }); } }
    else for (const id of (ctx.selection ?? []).filter((q) => s.nodes[q])) {      // an object: its own keys (from where it is posed)
      if (!ev.length) break; const last = Math.max(...ev.map((e) => e.f0 + (e.kind === "burst" ? e.len * 2.5 : e.len))), len = Math.ceil(last) - f0 + 1;
      const tmp: Scene = { ...s, anim: { ...(s.anim ?? newAnim()), tracks: { ...(s.anim?.tracks ?? {}), [SCK]: { shake: ev.map((e) => ({ f: e.f0, v: e.id, i: "linear" as const, o: "hold" as const })) } }, shakes: ev } };
      const xs: number[] = [], ys: number[] = [];
      for (let i = 0; i < len; i++) { const f = f0 + i, d = sceneShake(tmp, f / fps), p = poseNode(s, s.nodes[id], f); xs.push(Math.round((p.t.x + d.dx) * 100) / 100); ys.push(Math.round((p.t.y + d.dy) * 100) / 100); }
      s = putRow(putRow(s, id, "t.x", f0, xs, 0.4), id, "t.y", f0, ys, 0.4);
    }
    if (ev.length) done.push(`📷 ${ev.length} shake${ev.length === 1 ? "" : "s"}${o.shakeOn === "camera" ? "" : " (keys)"}`);
  }
  // 💡 light
  const lt = o.light ? (o.lightId && lightTargets(s).some((q) => q.id === o.lightId) ? o.lightId : lightTargets(s)[0]?.id) : undefined;
  if (lt && (o.near || o.flicker || (o.flash && clicks.length))) {
    const pts = lightPoints(s, lt), isL = lt.startsWith(LITK), base0 = isL ? Number(readVal(s, lt, "intensity") ?? 1) : glowOf(s.nodes[lt]);
    const tail = o.flash && clicks.length ? Math.ceil(o.flashLen * 2.5) : 0, len = n + tail, vals: number[] = [];
    for (let i = 0; i < len; i++) {
      const q = fr[Math.min(i, n - 1)], d = pts.length ? Math.min(...pts.map((p) => Math.hypot(q.x - p[0], q.y - p[1]))) : 0;
      let k = o.near && i < n ? 0.35 + 0.65 * Math.max(0, 1 - d / Math.max(1, o.range)) : 1;
      if (o.flicker && i > 0 && i < n) { const v = Math.hypot(q.x - fr[i - 1].x, q.y - fr[i - 1].y); k *= 1 - 0.75 * Math.min(1, v / (ref * 0.025)) * noise1(i * 1.3 + 7); }
      if (o.flash) for (const c of clicks) { const dd = i - c.a; if (dd >= 0 && dd <= o.flashLen * 2.5) k *= 1 + o.flashAmt * Math.exp(-dd / Math.max(1, o.flashLen / 2.5)); }
      vals.push(Math.round(base0 * k * 1000) / 1000);
    }
    vals.push(base0);      // back to how it was after the take
    s = putRow(s, lt, isL ? "intensity" : "glow", f0, vals, Math.max(0.005, base0 * 0.01)); done.push("💡 " + (isL ? "light" : "lamp") + " brightness keys");
  }
  // ☁ sky: the clouds follow the mouse left / right, lagging (Lazy)
  if (o.sky) {
    const al = 1 - Math.min(0.98, o.skyLazy / 100); let c = 0; const off: number[] = []; for (const q of fr) { c += (q.x - fr[0].x - c) * al; off.push(c); }
    const cg = cloudGroups(s); for (const id of cg) { const x0 = poseNode(s, s.nodes[id], f0).t.x; s = putRow(s, id, "t.x", f0, off.map((v) => Math.round((x0 + v) * 10) / 10), 1); }
    if (cg.length) done.push("☁ clouds follow"); }
  // 🧲 physics
  const mods: Modifier[] = [...(s.mods ?? [])], add = (m: Modifier) => { mods.push(m); return m; };
  const hasPhys = (id: Id) => mods.some((m) => PHYS.includes(m.type) && m.targets.includes(id));
  // the floor: 96% down the frame, never above the object's own bottom (a bench standing low on the grass must not be lifted onto it)
  const floor0 = Math.round(s.frame.h * 0.96), floorOf = (id: Id) => Math.max(floor0, Math.ceil(ctx.box?.(id, s)?.[3] ?? 0));
  const collide = (id: Id) => { if (!mods.some((m) => m.type === "collide" && m.targets.includes(id))) { const m = newMod("collide", [id]); add({ ...m, name: "🕹 Floor · " + s.nodes[id].name, p: { ...m.p, floor: floorOf(id) } }); } };
  const fall = (id: Id, f: number, carry: number, what: string) => { if (!mods.some((m) => m.type === "gravity" && m.targets.includes(id))) { const m = newMod("gravity", [id]); add({ ...m, name: `🕹 ${what} · ${s.nodes[id].name}`, p: { ...m.p, from: f, carry } }); } collide(id); };
  let nPhys = 0;
  if (o.click !== "none") for (const q of clicks) {
    const id = pickAt(q.a); if (!id || !s.nodes[id]) continue; nPhys++;
    if (o.click === "drop") fall(id, f0 + q.a, 1, "Drop");
    else { const b = ctx.box?.(id, s), u = b ? Math.max(0, Math.min(1, (fr[q.a].x - b[0]) / Math.max(1, b[2] - b[0]))) : 0.5, v = b ? Math.max(0, Math.min(1, (fr[q.a].y - b[1]) / Math.max(1, b[3] - b[1]))) : 0.5;
      const m = newMod("shatter", [id]); add({ ...m, name: "🕹 Shatter · " + s.nodes[id].name, p: { ...m.p, at: f0 + q.a, u: Math.round(u * 100) / 100, v: Math.round(v * 100) / 100, floor: floorOf(id) } }); }
  }
  for (const t of throws) {      // held: it follows the cursor (keys); let go: Gravity from that frame carries its speed (Throw strength)
    const nd = s.nodes[t.id]; if (!nd) continue; nPhys++; const P0 = nd.parent && s.nodes[nd.parent] ? affInv(worldAff(s, s.nodes[nd.parent], false)) : [1, 0, 0, 1, 0, 0];
    const st = poseNode(s, nd, f0 + t.q.a), xs: number[] = [], ys: number[] = [], gx = fr[t.q.a].x, gy = fr[t.q.a].y;
    for (let i = t.q.a; i <= t.q.b; i++) { const dx = fr[i].x - gx, dy = fr[i].y - gy; xs.push(Math.round((st.t.x + P0[0] * dx + P0[2] * dy) * 10) / 10); ys.push(Math.round((st.t.y + P0[1] * dx + P0[3] * dy) * 10) / 10); }
    s = putRow(putRow(s, t.id, "t.x", f0 + t.q.a, xs, 0), t.id, "t.y", f0 + t.q.a, ys, 0);
    if (t.q.a > 0 || f0 > 0) { s = setKey(s, t.id, "t.x", f0 + t.q.a - 1, st.t.x); s = setKey(s, t.id, "t.y", f0 + t.q.a - 1, st.t.y); }
    // the speed it is let go with: the cursor's over its last few moving frames, if it rested no longer than 6 frames (a quarter second)
    // before the button came up - a flick keeps its speed; resting first = it just drops
    let j = t.q.b; while (j > t.q.a && Math.hypot(fr[j].x - fr[j - 1].x, fr[j].y - fr[j - 1].y) < ref * 0.0005) j--;
    const i0 = Math.max(t.q.a, j - 4), tv = t.q.b - j <= 6 && j > i0 ? [((fr[j].x - fr[i0].x) / (j - i0)) * fps, ((fr[j].y - fr[i0].y) / (j - i0)) * fps] : [0, 0];
    fall(t.id, f0 + t.q.b, o.throwK, "Throw");
    const gi = mods.findIndex((m) => m.type === "gravity" && m.targets.includes(t.id) && m.name.startsWith("🕹 Throw")); if (gi >= 0) mods[gi] = { ...mods[gi], p: { ...mods[gi].p, tvx: Math.round(tv[0] * 10) / 10, tvy: Math.round(tv[1] * 10) / 10 } };
  }
  if (o.cursor !== "off") {      // the cursor as a magnet / blower: an Attractor keyed to it while the take runs
    const sel = [...new Set((ctx.selection ?? []).filter((id) => s.nodes[id]).map((id) => itemOf(s, id).sort().join()))].map((k) => asOne(k.split(","))).filter((x): x is Id => !!x);
    const tg = sel.length ? sel : [...new Set(mods.filter((m) => PHYS.includes(m.type)).flatMap((m) => m.targets))].filter((id) => s.nodes[id]);
    if (tg.length) {
      for (const id of tg) if (!hasPhys(id)) { const d = newMod("drag", [id]); add({ ...d, name: "🕹 Drag · " + s.nodes[id].name }); collide(id); }
      const m0 = newMod("attract", tg), m = add({ ...m0, name: o.cursor === "magnet" ? "🕹 Magnet (cursor)" : "🕹 Blower (cursor)", p: { ...m0.p, mode: o.cursor === "magnet" ? "attract" : "repel", radius: o.radius, strength: 0 } });
      s = { ...s, mods };
      const K = MODK + m.id; s = putRow(putRow(s, K, "p.cx", f0, fr.map((q) => Math.round(q.x)), 2), K, "p.cy", f0, fr.map((q) => Math.round(q.y)), 2);
      const S0 = 900; s = setKey(s, K, "p.strength", f0, S0); s = setKey(s, K, "p.strength", f1, S0); s = setKey(s, K, "p.strength", f1 + 1, 0); if (f0 > 0) s = setKey(s, K, "p.strength", f0 - 1, 0);
      done.push(`🧲 ${o.cursor} on ${tg.length} object${tg.length === 1 ? "" : "s"}`);
    } else done.push("🧲 the cursor had nothing to pull (select objects first)");
  }
  if (mods.length !== (s.mods ?? []).length) s = { ...s, mods };
  if (nPhys) done.push(`🧲 ${nPhys} object${nPhys === 1 ? "" : "s"} ${o.click === "shatter" && !throws.length ? "shattered" : "dropped / thrown"}`);
  // the events + their markers
  const A = s.anim ?? newAnim(), tr = { ...(A.tracks[SCK] ?? {}) };
  const keepIds = (ms: Key[]) => new Set(ms.map((k) => String(k.v)));
  if (gm.length) tr.gust = gm.sort((a, b) => a.f - b.f); else delete tr.gust;
  if (sm.length) tr.shake = sm.sort((a, b) => a.f - b.f); else delete tr.shake;
  const gk = keepIds(gm), sk = keepIds(sm); gusts = gusts.filter((g) => gk.has(g.id)); shakes = shakes.filter((q) => sk.has(q.id));
  const tracks = { ...A.tracks }; if (Object.keys(tr).length) tracks[SCK] = tr; else delete tracks[SCK];
  s = { ...s, anim: { ...A, frames: Math.max(A.frames, f1 + 1), tracks, ...(gusts.length ? { gusts } : { gusts: undefined }), ...(shakes.length ? { shakes } : { shakes: undefined }) } };
  return { scene: s, done };
}
