// Story 2.0 physics (Phase 10D): builds one physics world from the scene — characters (capsules that follow their
// animation), the meshes of 3D sets (trees, rocks), props and models placed in the scene (solid, or dynamic with
// "physics: dynamic"), objects let go of (thrown at something, dropped) and object events ("Car drives to (3, 0, 0)",
// "push Crate (2, 0, 0) m/s", "kick Ball toward Bo 6 m/s", "Crate falls") — simulates it, bakes the motion into
// keys and turns every contact into a fact for the rules (hits / touches), a map marker and, in 10D impacts,
// breaking and reactions.
import type { Animated, Ease, Key, Project, PropLayer } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { placementOf } from "../engine/render";
import { simulate, simplify, type Body, type Contact, type V3 } from "../engine/physics";
import type { Fact } from "./rules";
import type { StoryDoc } from "./script";

export interface Release { O: PropLayer; name: string; t: number; from: V3; vel: V3; group?: string; held?: "center" | "base" }
export interface ObjOp { who: string; what: string; t: number; t1?: number }
export interface EnvColl { name: string; boxes: { min: V3; max: V3 }[]; ground: number; units: number }   // a set's mesh boxes in its own units
export interface PhysCtx {
  p: Project; doc: StoryDoc; U: number; gy: number; duration: number;
  releases: Release[]; ops: ObjOp[]; env: EnvColl[];
  modelBox: (src: string) => { all: { min: V3; max: V3 }; size: number } | null;
  facts: Fact[]; notes: string[]; missing: string[];
}
export interface PhysOut { contacts: (Contact & { aName: string; bName: string })[]; bodies: number }

const putKey = (list: Key<number>[] | undefined, t: number, v: number, ease: Ease = "linear") => { const out = (list || []).filter((k) => k.t < t - 1e-4); out.push({ t, v: Math.round(v * 10) / 10, ease }); return out; };
const num = (s?: string) => { const m = /-?[\d.]+/.exec(s || ""); return m ? Number(m[0]) : undefined; };
const vec = (s: string): V3 | null => { const m = /\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(s); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };

export function runPhysics(c: PhysCtx): PhysOut {
  const { p, doc, U, gy } = c;
  const bodies: Body[] = [];
  const objDef = (n: string) => (doc.objects || []).find((o) => o.name.toLowerCase() === n.toLowerCase());
  const layerByName = (n: string) => p.layers.find((l) => l.name.toLowerCase() === n.toLowerCase() && !l.name.endsWith("(rule)"));
  const names: Record<string, string> = {};
  // characters: standing capsules that follow their animation (they push, block and get hit)
  for (const L of p.layers) {
    if (L.kind !== "character" && L.kind !== "rig") continue;
    const A = L as Animated;
    bodies.push({ id: L.id, name: L.name, kind: "kinematic", shape: { type: "capsule", r: 0.24 * U, h: 1.65 * U }, mass: 70, bounce: 0.2, friction: 0.6, pos: [0, 0, 0], vel: [0, 0, 0], path: (t) => { const q = placementOf(A, p, t); return [q.x, gy, q.z]; } });
    names[L.id] = L.name;
  }
  // 3D sets: every mesh (trees, rocks, a house) is a solid box
  for (const E of c.env) {
    const S = p.layers.find((l): l is PropLayer => l.kind === "prop" && !!l.model?.env && l.name === E.name);
    if (!S?.model) continue;
    const M = S.model, k = M.size / E.units, an = M.anchor || { x: 0, z: 0 }, ay = an.y ?? E.ground;
    const at: V3 = [evalKeys(S.tracks.x, 0, p.width / 2), evalKeys(S.tracks.y, 0, gy), S.z];
    const yaw = (evalKeys(S.tracks.ry, 0, 0) * Math.PI) / 180, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const toW = (q: V3): V3 => { const x = (q[0] - an.x) * k, y = (q[1] - ay) * k, z = (q[2] - an.z) * k; const rx = x * cs + z * sn, rz = -x * sn + z * cs; return [at[0] + rx, at[1] - y, at[2] - rz]; };
    E.boxes.forEach((b, i) => {
      const cs8: V3[] = [];
      for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) cs8.push(toW([x, y, z]));
      const mn: V3 = [Math.min(...cs8.map((q) => q[0])), Math.min(...cs8.map((q) => q[1])), Math.min(...cs8.map((q) => q[2]))];
      const mx: V3 = [Math.max(...cs8.map((q) => q[0])), Math.max(...cs8.map((q) => q[1])), Math.max(...cs8.map((q) => q[2]))];
      if (mn[1] > gy + 5 || mx[1] < gy - 6 * U) return;            // under the ground, or high in the sky (clouds)
      const id = `${S.id}#${i}`;
      bodies.push({ id, name: E.name, kind: "static", shape: { type: "box", h: [(mx[0] - mn[0]) / 2, (mx[1] - mn[1]) / 2, (mx[2] - mn[2]) / 2] }, mass: 1e4, bounce: 0.3, friction: 0.6, pos: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2], vel: [0, 0, 0] });
      names[id] = E.name;
    });
  }
  // props and models standing in the scene: solid, or dynamic (they wait until something touches them)
  const released = new Set(c.releases.map((r) => r.O.id));
  const dynamics = new Map<string, { L: PropLayer; base: boolean; hy: number }>();
  for (const L of p.layers) {
    if (L.kind !== "prop" || L.fx || L.model?.env || L.attach || (L.parents || []).length || released.has(L.id) || L.name.endsWith("(rule)")) continue;
    const d = objDef(L.name), phys = (d?.opts.physics || "").toLowerCase(), col = (d?.opts.collider || "").toLowerCase();
    if (/none|off|no/.test(col) || /none|off/.test(phys)) continue;
    let h: V3, pos: V3, base = false;
    if (L.model) {
      const mb = c.modelBox(L.model.src), k = mb ? L.model.size / mb.size : 1;
      const s: V3 = mb ? [(mb.all.max[0] - mb.all.min[0]) / 2 * k, (mb.all.max[1] - mb.all.min[1]) / 2 * k, (mb.all.max[2] - mb.all.min[2]) / 2 * k] : [L.model.size / 2, L.model.size / 2, L.model.size / 2];
      h = s; base = true;
      pos = [evalKeys(L.tracks.x, 0, 0), evalKeys(L.tracks.y, 0, gy) - s[1], L.tracks.z?.length ? evalKeys(L.tracks.z, 0, L.z) : L.z];
    } else {
      const sc = evalKeys(L.tracks.scale, 0, 1), w = L.w * sc, hh = L.h * sc;
      h = [w / 2, hh / 2, Math.max(0.05 * U, Math.min(w, hh) * 0.35)];
      pos = [evalKeys(L.tracks.x, 0, 0), evalKeys(L.tracks.y, 0, gy), L.tracks.z?.length ? evalKeys(L.tracks.z, 0, L.z) : L.z];
    }
    const dyn = /dynamic|rigid|active|yes|on/.test(phys);
    const shape = /sphere|ball/.test(col) ? { type: "sphere" as const, r: Math.max(h[0], h[1]) } : { type: "box" as const, h };
    bodies.push({ id: L.id, name: L.name, kind: dyn ? "dynamic" : "static", shape, mass: num(d?.opts.mass) ?? (dyn ? 5 : 100), bounce: num(d?.opts.bounce) ?? 0.3, friction: num(d?.opts.friction) ?? 0.5, pos, vel: [0, 0, 0], sleep: dyn });
    names[L.id] = L.name;
    if (dyn) dynamics.set(L.id, { L, base, hy: shape.type === "box" ? h[1] : shape.r });
  }
  // let go of: thrown at something, dropped — a real flight from the hand
  for (const r of c.releases) {
    const d = objDef(r.name), sc = evalKeys(r.O.tracks.scale, r.t, 1);
    const R = r.O.model ? r.O.model.size / 2 : Math.max(r.O.w, r.O.h) * sc / 2;
    bodies.push({ id: r.O.id, name: r.O.name, kind: "dynamic", shape: { type: "sphere", r: Math.max(4, R * 0.9) }, mass: num(d?.opts.mass) ?? 0.5, bounce: num(d?.opts.bounce) ?? 0.45, friction: num(d?.opts.friction) ?? 0.4, drag: 0.05, pos: r.from, vel: r.vel, t0: r.t, group: r.group, spin: 540 });
    names[r.O.id] = r.O.name;
    dynamics.set(r.O.id, { L: r.O, base: !!r.O.model, hy: R * 0.9 });
  }
  // object events: drive / move (follows a path), push / kick (a kick of speed), fall (wakes up)
  for (const op of c.ops) {
    const B = bodies.find((b) => b.name.toLowerCase() === op.who.toLowerCase() && b.kind !== "static" || (b.name.toLowerCase() === op.who.toLowerCase() && !b.id.includes("#")));
    const L = layerByName(op.who) as PropLayer | undefined;
    let m: RegExpExecArray | null;
    const w = op.what.trim();
    if ((m = /^(?:drives?|moves?|rolls?|slides?|flies|goes)\s+(?:to\s+)?(.+?)(?:\s+in\s+([\d.]+)\s*s)?$/i.exec(w))) {
      const to = vec(m[1]); if (!to || !L) { c.missing.push(`"${op.who} ${w}": a place like (3, 0, 0)`); continue; }
      const dur = op.t1 !== undefined ? op.t1 - op.t : Number(m[2] || 1.5);
      const x0 = evalKeys(L.tracks.x, op.t, 0), z0 = L.tracks.z?.length ? evalKeys(L.tracks.z, op.t, L.z) : L.z, y0 = evalKeys(L.tracks.y, op.t, gy);
      const x1 = p.width / 2 + to[0] * U, z1 = to[2] * U;
      // keyed motion (ease in / out), and a moving collider that pushes what it meets
      L.tracks.x = putKey(putKey(L.tracks.x, op.t, x0, "smooth"), op.t + dur, x1, "hold"); L.tracks.z = putKey(putKey(L.tracks.z, op.t, z0, "smooth"), op.t + dur, z1, "hold");
      L.trackAnim = { ...(L.trackAnim || {}), x: true, z: true };
      if (L.model && Math.abs(x1 - x0) + Math.abs(z1 - z0) > 1) L.tracks.ry = [{ t: 0, v: Math.round((Math.atan2(-(z1 - z0), x1 - x0) * 180) / Math.PI) }];   // faces where it goes
      const idx = bodies.findIndex((b) => b.id === L.id);
      const half: V3 = idx >= 0 && bodies[idx].shape.type === "box" ? (bodies[idx].shape as { h: V3 }).h : [0.5 * U, 0.5 * U, 0.5 * U];
      const kin: Body = { id: L.id, name: L.name, kind: "kinematic", shape: { type: "box", h: half }, mass: num(objDef(L.name)?.opts.mass) ?? 800, bounce: 0.2, friction: 0.5, pos: [x0, y0, z0], vel: [0, 0, 0],
        path: (t) => [evalKeys(L.tracks.x, t, x0), (L.model ? evalKeys(L.tracks.y, t, y0) - half[1] : evalKeys(L.tracks.y, t, y0)), L.tracks.z?.length ? evalKeys(L.tracks.z, t, z0) : z0] };
      if (idx >= 0) bodies[idx] = kin; else bodies.push(kin);
      names[L.id] = L.name; dynamics.delete(L.id);
      continue;
    }
    if ((m = /^(?:is\s+)?(?:pushed|push(?:es)?|kick(?:s|ed)?|hit|thrown|launched|shoved)\s*(.*)$/i.exec(w)) || (m = /^(?:gets?\s+)?(?:pushed|kicked)\s*(.*)$/i.exec(w))) {
      if (!B || B.kind !== "dynamic") { c.notes.push(`"${op.who}" needs "physics: dynamic" to be pushed`); continue; }
      const v = vec(m[1]);
      let vel: V3;
      if (v) vel = [v[0] * U, -v[1] * U, v[2] * U];
      else {
        const tw = /toward(?:s)?\s+(\w+)/i.exec(m[1]), sp = (num(/([\d.]+)\s*m\/s/i.exec(m[1])?.[1]) ?? 4) * U, T = tw ? layerByName(tw[1]) : undefined;
        const tp = T && (T.kind === "character" || T.kind === "rig") ? placementOf(T as Animated, p, op.t) : null;
        const dx = tp ? tp.x - B.pos[0] : 1, dz = tp ? tp.z - B.pos[2] : 0, n = Math.hypot(dx, dz) || 1;
        vel = [(dx / n) * sp, -0.25 * sp, (dz / n) * sp];
      }
      B.t0 = op.t; B.vel = vel; B.sleep = false;
      continue;
    }
    if (/^(?:falls?|drops?|tips over|wakes?)/i.test(w)) { if (B && B.kind === "dynamic") { B.t0 = op.t; B.sleep = false; } continue; }
    c.notes.push(`"${op.who}: ${w}" is not an object motion (drives to (x, 0, z), push (x, y, z), kick toward Name 5 m/s, falls)`);
  }
  if (!bodies.some((b) => b.kind === "dynamic")) return { contacts: [], bodies: bodies.length };
  const res = simulate({ gravity: 9.8 * U, groundY: gy, units: U, bodies, t0: 0, t1: c.duration });
  // bake: the motion of every dynamic body into its object's keys
  for (const [id, D] of dynamics) {
    const tr = simplify(res.tracks[id] || []);
    const B = bodies.find((b) => b.id === id)!;
    if (!tr.length) continue;
    const L = D.L, t0 = B.t0 ?? 0;
    // a sleeper that never moved keeps its place
    const moved = tr.some((q) => Math.hypot(q.pos[0] - tr[0].pos[0], q.pos[1] - tr[0].pos[1], q.pos[2] - tr[0].pos[2]) > 1);
    if (!moved && B.sleep) continue;
    const yOff = D.base ? D.hy : 0;
    const keep = (list: Key<number>[] | undefined) => (list || []).filter((k) => k.t < t0 - 1e-4);
    L.tracks.x = keep(L.tracks.x); L.tracks.y = keep(L.tracks.y); L.tracks.z = keep(L.tracks.z); L.tracks.rot = keep(L.tracks.rot);
    const r0 = evalKeys(L.tracks.rot, t0, 0);
    for (const q of tr) {
      if (q.t < t0 - 1e-4) continue;
      L.tracks.x.push({ t: q.t, v: q.pos[0], ease: "linear" }); L.tracks.y.push({ t: q.t, v: q.pos[1] + yOff, ease: "linear" }); L.tracks.z.push({ t: q.t, v: q.pos[2], ease: "linear" });
      L.tracks.rot.push({ t: q.t, v: Math.round((r0 + (L.model ? 0 : q.rot)) * 10) / 10, ease: "linear" });
      if (L.model) L.tracks.rx = [...(L.tracks.rx || []).filter((k) => k.t < q.t - 1e-4), { t: q.t, v: q.rot, ease: "linear" }];
    }
    L.trackAnim = { ...(L.trackAnim || {}), x: true, y: true, z: true, rot: true };
  }
  // contacts -> facts for the rules (and the world map): fast ones are hits, slow ones touches
  const nm = (id: string) => (id === "ground" ? "ground" : names[id] || id);
  const out = res.contacts.map((q) => ({ ...q, aName: nm(q.a), bName: nm(q.b) }));
  for (const q of out) {
    if (q.bName === "ground" && q.speed < 2 * U) continue;
    c.facts.push({ type: q.speed > 1.5 * U ? "hits" : "touches", who: q.aName, target: q.bName, with: q.aName, t: q.t, at: { x: q.at[0], z: q.at[2] }, why: `${Math.round((q.speed / U) * 10) / 10} m/s` });
  }
  return { contacts: out, bodies: bodies.length };
}
