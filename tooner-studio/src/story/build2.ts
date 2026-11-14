// Story 2.0 builder pieces: where everyone stands and faces in each shot, the shot's lens and lights,
// objects placed in the scene and effects on them. Called by buildStory with the project being built.
import type { StoryDoc, StoryLightSpec } from "./script";
import { lightPresetOf } from "./script2";
import type { Animated, Key, LightLayer, Project } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { applyLightPreset, LIGHT_PRESETS, newLight } from "../engine/lighting";
import { FX_PRESETS, type ParticleDef } from "../engine/particles";
import { fovFromLens } from "../engine/camera";

export interface B2 { doc: StoryDoc; p: Project; ids: Record<string, string>; spans: { t0: number; t1: number }[]; W: number; H: number; note: (s: string) => void }
export interface P2 { x: number; z: number }

const lc = (s: string) => s.toLowerCase().trim();
const U = (c: B2) => c.doc.units || 180;                   // pixels per metre
// a hold key: the value jumps there at t (a cut), replacing a key at the same time
export function holdKey(list: Key<number>[] | undefined, t: number, v: number): Key<number>[] {
  const out = (list || []).filter((k) => Math.abs(k.t - t) > 1e-3);
  out.push({ t, v: Math.round(v * 100) / 100, ease: "hold" });
  return out.sort((a, b) => a.t - b.t);
}
const layerOf = (c: B2, name: string) => { const id = c.ids[lc(name)]; return id ? c.p.layers.find((l) => l.id === id) as Animated | undefined : undefined; };
const posAt = (c: B2, L: Animated, t: number): P2 => ({ x: evalKeys(L.x, t, c.W / 2), z: evalKeys(L.z, t, 0) });

// object positions per shot (PROPS blocks; an object keeps its place until a shot moves it)
export function objectPositions(c: B2): Record<string, P2>[] {
  const out: Record<string, P2>[] = [];
  let cur: Record<string, P2> = {};
  for (const o of c.doc.objects || []) cur[lc(o.name)] = { x: c.W / 2, z: 0 };
  c.doc.shots.forEach((s, i) => {
    cur = { ...cur };
    for (const o of s.objects || []) { const q = o.position ? resolve(c, o.position, i, cur) : null; if (q) cur[lc(o.name)] = q; else if (o.position) c.note(`line ${o.src}: position "${o.position}" not understood`); }
    out.push(cur);
  });
  return out;
}
// a position: (x, y, z) metres · (…) relative_to Name · left_of / right_of / behind / in_front_of / near Name [d m] · center / left_of_frame / right_of_frame · a MARK · an object
export function resolve(c: B2, spec: string, shot: number, objs: Record<string, P2>, selfPrev?: P2): P2 | null {
  const s = spec.trim(), t0 = c.spans[shot]?.t0 ?? 0, u = U(c);
  const anchorOf = (name: string): P2 | null => {
    const n = lc(name);
    if (objs[n]) return objs[n];
    const L = layerOf(c, name);
    if (L) return posAt(c, L, t0 + 1e-3);
    const mk = c.doc.marks?.[n];
    if (mk) return resolve(c, mk, shot, objs);
    return null;
  };
  let m: RegExpExecArray | null;
  if (/^same$/i.test(s)) return selfPrev || null;
  if ((m = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+))?\s*\)\s*(?:(?:relative[_ ]to|from|of)\s+(\w+))?\s*$/i.exec(s))) {
    const x = Number(m[1]), z = Number(m[3] ?? 0);
    const base = m[4] ? anchorOf(m[4]) : { x: c.W / 2, z: 0 };
    if (!base) return null;
    return { x: base.x + x * u, z: base.z + z * u };
  }
  if ((m = /^(left[_ ]of|right[_ ]of|behind|in[_ ]front[_ ]of|front[_ ]of|near|next[_ ]to)\s+(\w+)(?:\s+(-?[\d.]+)\s*m?)?\s*$/i.exec(s))) {
    const base = anchorOf(m[2]);
    if (!base) return null;
    const d = (m[3] ? Number(m[3]) : 1.2) * u, k = lc(m[1]).replace(/\s/g, "_");
    if (k === "left_of") return { x: base.x - d, z: base.z };
    if (k === "right_of" || k === "next_to" || k === "near") return { x: base.x + d, z: base.z };
    if (k === "behind") return { x: base.x, z: base.z + d };
    return { x: base.x, z: base.z - d };
  }
  const slot: Record<string, number> = { center: 0.5, centre: 0.5, center_frame: 0.5, middle: 0.5, left_of_frame: 0.3, frame_left: 0.3, left: 0.3, right_of_frame: 0.7, frame_right: 0.7, right: 0.7, far_left: 0.15, far_right: 0.85 };
  const k = lc(s).replace(/[\s-]+/g, "_");
  if (slot[k] !== undefined) return { x: c.W * slot[k], z: 0 };
  return anchorOf(s);
}

// facing words -> yaw (characters: 90 = camera, 0 = screen right, 180 = left, 270 = away); flat rigs only mirror
export function facingYaw(c: B2, L: Animated, spec: string, shot: number, objs: Record<string, P2>, me: P2): number | null {
  const s = lc(spec).replace(/[_-]+/g, " ");
  const flat = L.kind === "rig" && L.depth !== "3d";
  let m: RegExpExecArray | null;
  if (/^(camera|front|viewer|us)$/.test(s)) return flat ? 0 : 90;
  if ((m = /^(-?\d+)\s*°?\s*(left|right)?$/.exec(s))) return flat ? 0 : m[2] === "left" ? 90 + Number(m[1]) : 90 - Number(m[1]);
  if (/slightly\s+(left|right)/.test(s)) return flat ? 0 : /left/.test(s) ? 112 : 68;
  if (/^(3\/4|¾|three quarter)\s+left$/.test(s)) return flat ? 0 : 135;
  if (/^(3\/4|¾|three quarter)\s+right$/.test(s)) return flat ? 0 : 45;
  if (/^(screen\s+)?right$/.test(s)) return flat ? 0 : 0;
  if (/^(screen\s+)?left$/.test(s)) return flat ? 180 : 180;
  if (/^(away|back|behind)$/.test(s)) return flat ? 0 : 270;
  // toward someone / something: three quarters toward them ("profile Name" = full side)
  const prof = /^profile\s+/.test(s), name = s.replace(/^(profile|toward|towards|to|at)\s+/, "").trim();
  const T = resolve(c, name, shot, objs);
  if (!T) return null;
  const right = T.x >= me.x;
  if (flat) return right ? 0 : 0;
  return prof ? (right ? 0 : 180) : (right ? 45 : 135);
}

// start / end positions and facing of every character in every shot (keys that cut with the shot)
export function placeCast(c: B2, objs: Record<string, P2>[]) {
  c.doc.shots.forEach((s, i) => {
    const sp = c.spans[i];
    if (!sp) return;
    const chars = s.chars || [];
    // who is in the shot: the ones its CHARACTERS block names (a shot without one keeps who was there)
    if (s.chars) for (const cm of c.doc.cast) {
      const L = layerOf(c, cm.name);
      if (!L) continue;
      const inShot = chars.some((q) => lc(q.name) === lc(cm.name)) || s.items.some((it) => it.kind !== "pause" && lc(it.who) === lc(cm.name));
      L.show = holdKey(L.show, sp.t0, inShot ? 1 : 0);
    }
    // absolute ones first, then the ones placed relative to others
    const order = [...chars].sort((a, b) => Number(/_of|behind|near|next|relative/i.test(a.start?.position || "")) - Number(/_of|behind|near|next|relative/i.test(b.start?.position || "")));
    for (const ch of order) {
      const L = layerOf(c, ch.name);
      if (!L) continue;
      const prev = posAt(c, L, Math.max(0, sp.t0 - 1e-3));
      if (ch.start?.position) {
        const q = resolve(c, ch.start.position, i, objs[i], prev);
        if (q) { L.x = holdKey(L.x, sp.t0, q.x); L.z = holdKey(L.z, sp.t0, q.z); }
        else c.note(`line ${ch.src}: ${ch.name}'s position "${ch.start.position}" not understood`);
      }
      if (ch.end?.position && !/^same$/i.test(ch.end.position)) c.note(`line ${ch.src}: ${ch.name} moving to "${ch.end.position}" needs walking (Phase 10B); stays put`);
    }
    for (const ch of chars) {
      const L = layerOf(c, ch.name);
      if (!L) continue;
      const me = posAt(c, L, sp.t0 + 1e-3);
      if (ch.start?.facing) { const y = facingYaw(c, L, ch.start.facing, i, objs[i], me); if (y !== null) L.yaw = holdKey(L.yaw, sp.t0, y); else c.note(`line ${ch.src}: facing "${ch.start.facing}" not understood`); }
      if (ch.end?.facing && !/^same$/i.test(ch.end.facing)) {
        const y = facingYaw(c, L, ch.end.facing, i, objs[i], me);
        if (y !== null) { const y0 = evalKeys(L.yaw, sp.t1 - 0.6, 0); const list = (L.yaw || []).filter((k) => k.t < sp.t1 - 0.6 - 1e-3 || k.t > sp.t1 + 1e-3); list.push({ t: sp.t1 - 0.6, v: y0, ease: "smooth" }, { t: sp.t1 - 0.05, v: y, ease: "hold" }); L.yaw = list.sort((a, b) => a.t - b.t); }
      }
    }
  });
}

// a shot's lens: field of view changes and the distance with it, so the framing stays and the perspective changes
export function applyLens(c: B2) {
  const K = c.p.camera.keys;
  c.doc.shots.forEach((s, i) => {
    const sp = c.spans[i];
    if (!s.lens || !sp) return;
    const f1 = fovFromLens(s.lens, c.W, c.H), old = (K.fov || []).slice();
    const inShot = (t: number) => t >= sp.t0 - 1e-4 && t <= sp.t1 + 1e-4;
    const f0At = (t: number) => evalKeys(old, t, c.p.camera.base.fov || 40);
    const r = (t: number) => Math.tan((f0At(t) * Math.PI) / 360) / Math.tan((f1 * Math.PI) / 360);
    if (K.dist) K.dist = K.dist.map((k) => (inShot(k.t) ? { ...k, v: Math.round(k.v * r(k.t)) } : k));
    const fk = (K.fov || []).filter((k) => !inShot(k.t));
    fk.push({ t: sp.t0, v: Math.round(f1 * 100) / 100, ease: "hold" }, { t: Math.max(sp.t0, sp.t1 - 1e-3), v: Math.round(f1 * 100) / 100, ease: "hold" });
    K.fov = fk.sort((a, b) => a.t - b.t);
  });
}

// lights per shot: the key light (direction, strength, colour, soft / hard), fill (ambient), rim, practicals on objects
export function shotLights(c: B2, objs: Record<string, P2>[], baseLight?: string) {
  const groups: { spec: StoryLightSpec; first: number; last: number }[] = [];
  c.doc.shots.forEach((s, i) => { if (!s.lights) return; const g = groups[groups.length - 1]; if (g && g.spec === s.lights && g.last === i - 1) g.last = i; else groups.push({ spec: s.lights, first: i, last: i }); });
  const u = U(c);
  groups.forEach((g, gi) => {
    const t0 = gi === 0 ? 0 : c.spans[g.first].t0, t1 = gi === groups.length - 1 ? undefined : c.spans[g.last].t1;
    const spec = g.spec;
    const presetName = (spec.preset && (LIGHT_PRESETS.find((q) => lc(q.name) === lc(spec.preset!))?.name || lightPresetOf(spec.preset))) || (baseLight && LIGHT_PRESETS.find((q) => lc(q.name) === lc(baseLight))?.name) || "Noon";
    const L = newLight(presetName, "light_" + Math.random().toString(36).slice(2, 9));
    L.name = "Light · shots " + (g.first + 1) + (g.last > g.first ? "–" + (g.last + 1) : "");
    applyLightPreset(L, presetName, 0);
    const set = (k: string, v: number | undefined) => { if (v !== undefined && isFinite(v)) L.tracks[k] = [{ t: 0, v }]; };
    if (spec.key) {
      if (spec.key.off) set("strength", 0);
      else { set("strength", spec.key.intensity); set("angle", spec.key.angle); set("height", spec.key.height); if (spec.key.color) L.color = spec.key.color; if (spec.key.style) L.style = spec.key.style as LightLayer["style"]; }
    }
    if (spec.fill) { if (spec.fill.intensity !== undefined) set("ambient", 0.55 + 0.6 * spec.fill.intensity); }
    if (spec.rim) set("rim", spec.rim.intensity);
    L.t0 = t0; if (t1 !== undefined) L.t1 = t1;
    c.p.layers.push(L);
    for (const pr of spec.practical || []) {
      const at = objs[g.first][lc(pr.on)] || (() => { const Lc = layerOf(c, pr.on); return Lc ? posAt(c, Lc, c.spans[g.first].t0) : null; })();
      if (!at) { c.note(`practical light on "${pr.on}": nothing by that name`); continue; }
      const P = newLight(/fire|flame|torch|candle/i.test(pr.on) ? "Fire glow" : "Indoor lamp", "light_" + Math.random().toString(36).slice(2, 9));
      P.name = "Practical · " + pr.on;
      if (pr.color) P.color = pr.color;
      P.tracks.x = [{ t: 0, v: at.x }]; P.tracks.y = [{ t: 0, v: -0.5 * u }]; P.tracks.z = [{ t: 0, v: at.z }];
      if (pr.intensity !== undefined) P.tracks.strength = [{ t: 0, v: pr.intensity }];
      if (pr.radius) P.tracks.radius = [{ t: 0, v: pr.radius * u }];
      if (pr.flicker) {
        // flicker: strength wobbles a little, irregularly (seeded, so every render is the same)
        const base = pr.intensity ?? 1, end = t1 ?? Math.max(t0 + 1, ...c.spans.map((q) => q.t1));
        let r = 7; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
        const keys: Key<number>[] = [];
        for (let t = t0; t <= end; t += 0.06 + rnd() * 0.08) keys.push({ t: Math.round(t * 1000) / 1000, v: Math.round(base * (0.72 + rnd() * 0.42) * 100) / 100, ease: "smooth" });
        P.tracks.strength = keys; P.trackAnim = { ...(P.trackAnim || {}), strength: true };
      }
      P.t0 = t0; if (t1 !== undefined) P.t1 = t1;
      c.p.layers.push(P);
    }
  });
  return groups.length > 0;
}

// a particle preset for a name like fire_embers, smoke_light, sparks, dust
export function fxFor(name: string): ParticleDef | null {
  const toks = lc(name).split(/[_\s-]+/).filter(Boolean);
  const alias: Record<string, string> = { embers: "fire", ember: "fire", flame: "fire", flames: "fire", campfire: "fire", spark: "sparks", steam: "steam", puff: "dust puff", dust: "dust puff", splash: "water splash", drip: "water drip", stars: "hit stars", ring: "impact ring", sparkle: "magic sparkle", magic: "magic sparkle", tear: "tears", crying: "tears", speed: "speed dust", wind: "wind streaks", boom: "explosion", explode: "explosion" };
  for (const t of toks) { const want = alias[t] || t; const f = FX_PRESETS.find((q) => lc(q.name) === want) || FX_PRESETS.find((q) => lc(q.name).includes(want)); if (f) return f; }
  return null;
}
