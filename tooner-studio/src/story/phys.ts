// Story 2.0 physics (Phase 10D): builds one physics world from the scene — characters (capsules that follow their
// animation), the meshes of 3D sets (trees, rocks), props and models placed in the scene (solid, or dynamic with
// "physics: dynamic"), objects let go of (thrown at something, dropped) and object events ("Car drives to (3, 0, 0)",
// "push Crate (2, 0, 0) m/s", "kick Ball toward Bo 6 m/s", "Crate falls") — simulates it, bakes the motion into
// keys and turns every contact into a fact for the rules (hits / touches), a map marker and, in 10D impacts,
// breaking and reactions.
import type { Animated, Ease, Key, Project, PropLayer } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { jointWorld, placementOf } from "../engine/render";
import { ragdoll } from "./ragdoll";
import { bodyHit, HIT_DEFAULT, parseHit, type HitOpts } from "./hits";
import { simulate, simplify, type Body, type Contact, type V3 } from "../engine/physics";
import type { Fact } from "./rules";
import type { StoryDoc } from "./script";

export interface Release { O: PropLayer; name: string; t: number; from: V3; vel: V3; thrower?: string; until?: number; held?: "center" | "base"; spin?: number }   // until: picked up again then
export interface ObjOp { who: string; what: string; t: number; t1?: number; from?: V3; by?: string }   // from: where it came from (rules: the contact point); by: what caused it
import type { Ground } from "./terrain";
export interface EnvColl { name: string; boxes: { min: V3; max: V3 }[]; ground: number; units: number }   // a set's mesh boxes in its own units
export interface PhysCtx {
  p: Project; doc: StoryDoc; U: number; gy: number; duration: number;
  releases: Release[]; ops: ObjOp[]; env: EnvColl[];
  modelBox: (src: string) => { all: { min: V3; max: V3 }; size: number } | null;
  facts: Fact[]; notes: string[]; missing: string[];
  fx: (name: string) => import("../engine/particles").ParticleDef | null;
  pieces?: (src: string, n: number, seed: number) => { centers: V3[]; sizes: number[] } | null;   // a 3D model cut into pieces (10E)
  ground?: Ground;                  // the real terrain of a 3D set (11A): standing, landing, bouncing on it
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
    // as tall as the character (to the top of the head)
    const top = jointWorld(A, p, 0, ["headTop", "headC", "head", "neckTop"]), tall = top ? Math.max(0.8 * U, placementOf(A, p, 0).y - top[1] + 0.12 * U) : 1.65 * U;
    bodies.push({ id: L.id, name: L.name, kind: "kinematic", group: L.id, shape: { type: "capsule", r: 0.24 * U, h: tall }, mass: 70, bounce: 0.2, friction: 0.6, pos: [0, 0, 0], vel: [0, 0, 0], path: (t) => { const q = placementOf(A, p, t); return [q.x, q.y, q.z]; } });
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
  const flights = new Map<string, number>();
  for (const r of c.releases) {
    const d = objDef(r.name), sc = evalKeys(r.O.tracks.scale, r.t, 1);
    const R = r.O.model ? r.O.model.size / 2 : Math.max(r.O.w, r.O.h) * sc / 2;
    // each flight is its own body (an object can be thrown, picked up and thrown again); the hand that let it go
    // is out of its way for a moment, then it can be hit by it like anyone else
    const k = flights.get(r.O.id) || 0; flights.set(r.O.id, k + 1);
    const id = k ? `${r.O.id}~${k}` : r.O.id;
    bodies.push({ id, name: r.O.name, kind: "dynamic", shape: { type: "sphere", r: Math.max(4, R * 0.9) }, mass: num(d?.opts.mass) ?? 0.5, bounce: num(d?.opts.bounce) ?? 0.45, friction: num(d?.opts.friction) ?? 0.4, drag: 0.05, pos: r.from, vel: r.vel, t0: r.t, t1: r.until, ...(r.thrower ? { ignore: { id: r.thrower, until: r.t + 0.3 } } : {}), spin: r.spin ?? 540 });
    names[id] = r.O.name;
    dynamics.set(id, { L: r.O, base: !!r.O.model, hy: R * 0.9 });
  }
  // object events: drive / move (follows a path), push / kick (a kick of speed), fall (wakes up)
  const charOps: ObjOp[] = [], breakOps: ObjOp[] = [];
  const hitOf = (name: string) => parseHit(doc.cast.find((q) => q.name.toLowerCase() === name.toLowerCase())?.hit);
  for (const op of c.ops) {
    // a character: knocked back / over, stumbles, falls, ragdoll (worked out after the simulation)
    const CL = p.layers.find((l) => (l.kind === "character" || l.kind === "rig") && l.name.toLowerCase() === op.who.toLowerCase());
    if (CL) { charOps.push(op); continue; }
    if (/^(?:breaks?|shatters?|explodes?|smash(?:es)?)\b/i.test(op.what.trim())) { breakOps.push(op); continue; }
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
  // what a falling body can land on: the tops of solid things under a point (not trees taller than a person)
  const solids = bodies.filter((b) => b.kind === "static" && b.shape.type === "box");
  const G = c.ground;
  TOP_AT = (x, z) => {
    let y = G ? G.height(x, z) : gy;
    for (const b of solids) {
      const h = (b.shape as { h: V3 }).h, top = b.pos[1] - h[1];
      if (top < (G ? G.height(b.pos[0], b.pos[2]) : gy) - 1.2 * U) continue;
      if (Math.abs(x - b.pos[0]) <= h[0] && Math.abs(z - b.pos[2]) <= h[2]) y = Math.min(y, top);
    }
    return y;
  };
  // moving colliders (a driven car) against characters: the solver moves neither, so their meetings are found here
  const meets: Contact[] = [];
  for (const k of bodies) {
    if (k.kind !== "kinematic" || !k.path || k.shape.type !== "box" || names[k.id] === undefined || p.layers.find((l) => l.id === k.id)?.kind !== "prop") continue;
    const h = k.shape.h;
    for (const ch of bodies) {
      if (ch.kind !== "kinematic" || ch.shape.type !== "capsule" || !ch.path) continue;
      for (let t = 0; t <= c.duration; t += 1 / 60) {
        const a = k.path(t), b = ch.path(t), r = ch.shape.r;
        if (Math.abs(a[0] - b[0]) < h[0] + r && Math.abs(a[2] - b[2]) < h[2] + r && a[1] + h[1] > b[1] - ch.shape.h && a[1] - h[1] < b[1]) {
          const a2 = k.path(t + 0.02), v: V3 = [(a2[0] - a[0]) * 50, 0, (a2[2] - a[2]) * 50], sp = Math.hypot(v[0], v[2]);
          if (sp > 0.3 * U) meets.push({ t: Math.round(t * 1000) / 1000, a: k.id, b: ch.id, at: [b[0], b[1] - 0.9 * U, b[2]], speed: sp, impulse: (k.mass * sp) / U, normal: sp ? [v[0] / sp, 0, v[2] / sp] : [1, 0, 0] });
          break;
        }
      }
    }
  }
  if (!bodies.some((b) => b.kind === "dynamic") && !meets.length && !charOps.length && !breakOps.length) return { contacts: [], bodies: bodies.length };
  const res = bodies.some((b) => b.kind === "dynamic") ? simulate({ gravity: 9.8 * U, groundY: gy, units: U, bodies, t0: 0, t1: c.duration, ...(G?.real ? { groundAt: G.height, groundN: G.normal } : {}) }) : { tracks: {}, contacts: [] as Contact[] };
  res.contacts.push(...meets);
  res.contacts.sort((a, b) => a.t - b.t);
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
    const t1 = B.t1 ?? Infinity;
    const keep = (list: Key<number>[] | undefined) => (list || []).filter((k) => k.t < t0 - 1e-4 || k.t > t1 + 1e-4);
    L.tracks.x = keep(L.tracks.x); L.tracks.y = keep(L.tracks.y); L.tracks.z = keep(L.tracks.z); L.tracks.rot = keep(L.tracks.rot);
    const r0 = evalKeys(L.tracks.rot, t0, 0);
    for (const q of tr) {
      if (q.t < t0 - 1e-4 || q.t > t1 + 1e-4) continue;
      L.tracks.x.push({ t: q.t, v: q.pos[0], ease: "linear" }); L.tracks.y.push({ t: q.t, v: q.pos[1] + yOff, ease: "linear" }); L.tracks.z.push({ t: q.t, v: q.pos[2], ease: "linear" });
      L.tracks.rot.push({ t: q.t, v: Math.round((r0 + (L.model ? 0 : q.rot)) * 10) / 10, ease: "linear" });
      if (L.model) L.tracks.rx = [...(L.tracks.rx || []).filter((k) => k.t < q.t - 1e-4), { t: q.t, v: q.rot, ease: "linear" }];
    }
    for (const k of ["x", "y", "z", "rot", "rx"] as const) if (L.tracks[k]) L.tracks[k] = L.tracks[k]!.sort((a, b) => a.t - b.t);
    L.trackAnim = { ...(L.trackAnim || {}), x: true, y: true, z: true, rot: true };
  }
  // breakable objects: hit hard enough, they shatter into pieces that fly with physics (2D pictures into shards of
  // the picture, 3D models into chunks), with dust and debris
  const breaks: { L: PropLayer; t: number; at: V3; vel: V3 }[] = [];
  // told to break (a rule, an event): it breaks then, whatever hit it
  for (const op of breakOps) {
    const L = layerByName(op.who) as PropLayer | undefined;
    if (!L || L.kind !== "prop") { c.missing.push(`"${op.who}" to break is not an object in the scene`); continue; }
    const tr = res.tracks[L.id], at0 = tr?.find((k) => k.t >= op.t - 1e-3);
    const pos: V3 = at0 ? at0.pos : [evalKeys(L.tracks.x, op.t, 0), evalKeys(L.tracks.y, op.t, gy), L.tracks.z?.length ? evalKeys(L.tracks.z, op.t, L.z) : L.z];
    const out = /explode/i.test(op.what) ? 2.5 : 1;
    breaks.push({ L, t: op.t, at: pos, vel: [0, -1.5 * U * out, 0] });
  }
  for (const q of res.contacts) {
    for (const id0 of [q.a, q.b]) {
      const id = id0.split("~")[0];
      const L = p.layers.find((l): l is PropLayer => l.id === id && l.kind === "prop");
      if (!L || breaks.some((b) => b.L.id === id && b.t <= q.t)) continue;
      const d = objDef(L.name), br = d?.opts.breakable ?? d?.opts.breaks;
      if (!br || /no|off|false/i.test(br)) continue;
      const need = (num(br) ?? 3) * U;                       // metres a second it takes to break it
      if (q.speed < need) continue;
      const tr = res.tracks[id], at0 = tr?.find((k) => k.t >= q.t - 1e-3);
      const B = bodies.find((b) => b.id === id)!;
      const pos: V3 = at0 ? at0.pos : B.kind === "kinematic" && B.path ? B.path(q.t) : B.pos;
      breaks.push({ L, t: q.t, at: pos, vel: at0 ? at0.vel : [q.normal[0] * q.speed * 0.4, -0.3 * q.speed, q.normal[2] * q.speed * 0.4] });
    }
  }
  if (breaks.length) {
    const shards: Body[] = [], made: { L: PropLayer; B: Body; yOff: number }[] = [];
    for (const b of breaks) {
      const L = b.L, d = objDef(L.name), pieces = Math.max(3, Math.min(24, num(d?.opts.pieces) ?? 8));
      L.tracks.opacity = [...(L.tracks.opacity || [{ t: 0, v: 1, ease: "hold" as Ease }]).filter((k) => k.t < b.t - 1e-4), { t: b.t, v: 0, ease: "hold" }];
      c.facts.push({ type: "breaks", who: L.name, target: L.name, t: b.t, at: { x: b.at[0], z: b.at[2] } });
      let seed = L.name.length * 7.13;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const sc = evalKeys(L.tracks.scale, b.t, 1), it = L.items.find((q) => q.kind === "image");
      const cells = L.model || !it ? null : voronoi(L.w, L.h, pieces, rnd);
      // a 3D model breaks along its own surface: pieces of the mesh (true fracture), each turning about its middle
      const seedN = Math.round(L.name.length * 7 + pieces);
      const frac = L.model && c.pieces ? c.pieces(L.model.src, pieces, seedN) : null;
      const mb = L.model ? c.modelBox(L.model.src) : null, mk = L.model && mb ? L.model.size / mb.size : 1;
      const yaw = L.model ? (evalKeys(L.tracks.ry, b.t, 0) * Math.PI) / 180 : 0;
      const baseW: V3 = L.model ? [b.at[0], evalKeys(L.tracks.y, b.t, gy), b.at[2]] : b.at;
      const count = cells ? cells.length : frac ? frac.centers.length : pieces;
      for (let i = 0; i < count; i++) {
        let cx = 0, cy = 0, size: number, clip: [number, number][] | undefined;
        if (cells) { const cl = cells[i]; [cx, cy] = centroid(cl); clip = cl.map(([x, y]) => [x - cx + L.w / 2, y - cy + L.h / 2] as [number, number]); size = Math.sqrt(area(cl)) * sc; }
        else if (frac) size = frac.sizes[i] * mk;
        else size = (L.model ? L.model.size : Math.max(L.w, L.h) * sc) * 0.35;
        let off: V3, pos: V3;
        if (frac) {
          // the piece's middle in the world: the model's base point + its offset (turned with the model)
          const [px, py, pz] = frac.centers[i], x3 = px * mk, z3 = pz * mk, rx = x3 * Math.cos(yaw) + z3 * Math.sin(yaw), rz = -x3 * Math.sin(yaw) + z3 * Math.cos(yaw);
          off = [rx, -py * mk, -rz]; pos = add3(baseW, off);
          off = [pos[0] - b.at[0], pos[1] - b.at[1], pos[2] - b.at[2]];
        } else {
          off = cells ? [(cx - L.w / 2) * sc, (cy - L.h / 2) * sc, 0] : [(rnd() - 0.5) * size, (rnd() - 0.5) * size, (rnd() - 0.5) * size];
          pos = add3(b.at, off);
        }
        const n = Math.hypot(off[0], off[1], off[2]) || 1, burst = (1.5 + rnd() * 2.5) * U;
        const vel: V3 = [b.vel[0] * 0.5 + (off[0] / n) * burst, b.vel[1] * 0.5 - (1.5 + rnd() * 2) * U, b.vel[2] * 0.5 + (off[2] / n) * burst + (rnd() - 0.5) * U];
        const id = `${L.id}_shard${i}`;
        const S: PropLayer = { ...L, id, name: `${L.name} piece ${i + 1}`, parents: undefined, attach: undefined, tracks: { x: [{ t: 0, v: pos[0] }], y: [{ t: 0, v: pos[1] }], z: [{ t: 0, v: pos[2] }], rot: [{ t: 0, v: 0 }], ...(L.model ? { ry: [{ t: 0, v: Math.round((yaw * 180) / Math.PI) }] } : {}), scale: L.model ? [{ t: 0, v: frac ? 1 : 0.35 }] : (L.tracks.scale || [{ t: 0, v: 1 }]), opacity: [{ t: 0, v: 0, ease: "hold" }, { t: b.t, v: 1, ease: "hold" }] },
          ...(L.model && frac ? { model: { ...L.model, piece: { n: pieces, seed: seedN, i } } } : {}),
          items: it && cells ? [{ ...it, m: [1, 0, 0, 1, -(cx - L.w / 2), -(cy - L.h / 2)] as [number, number, number, number, number, number] }] : L.items, ...(clip ? { clip } : {}), trackAnim: undefined };
        p.layers.push(S);
        const Bd: Body = { id, name: S.name, kind: "dynamic", shape: { type: "sphere", r: Math.max(6, size * 0.4) }, mass: 1, bounce: 0.3, friction: 0.6, drag: 0.1, pos, vel, t0: b.t, spin: (rnd() - 0.5) * 1400, group: "shards" + L.id };
        shards.push(Bd); made.push({ L: S, B: Bd, yOff: L.model && !frac ? size * 0.4 : 0 });
      }
      // dust and debris where it broke
      for (const [nm2, k] of [["Debris", 1], ["Dust puff", 1.6]] as const) {
        const fx = c.fx(nm2); if (!fx) continue;
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: `${nm2} · ${L.name}`, visible: true, items: [], w: 140, h: 140, z: b.at[2], tracks: { x: [{ t: 0, v: b.at[0] }], y: [{ t: 0, v: b.at[1] }], z: [{ t: 0, v: b.at[2] }], scale: [{ t: 0, v: k }] }, fx: { ...fx, burst: Math.max(fx.burst, 24), rate: 0 }, start: b.t, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer);
      }
    }
    // the pieces fly in the same world (statics, the ground, the characters), from the moment it broke
    const world2 = bodies.filter((q) => q.kind !== "dynamic" && !breaks.some((b) => b.L.id === q.id));
    const r2 = simulate({ gravity: 9.8 * U, groundY: gy, units: U, bodies: [...world2, ...shards], t0: Math.min(...breaks.map((b) => b.t)), t1: c.duration, ...(G?.real ? { groundAt: G.height, groundN: G.normal } : {}) });
    for (const m of made) {
      const tr = simplify(r2.tracks[m.B.id] || []);
      for (const q of tr) { m.L.tracks.x.push({ t: q.t, v: q.pos[0], ease: "linear" }); m.L.tracks.y.push({ t: q.t, v: q.pos[1] + m.yOff, ease: "linear" }); m.L.tracks.z!.push({ t: q.t, v: q.pos[2], ease: "linear" }); m.L.tracks.rot.push({ t: q.t, v: q.rot, ease: "linear" }); }
      m.L.trackAnim = { x: true, y: true, z: true, rot: true };
    }
    c.notes.push(`broke: ${breaks.map((b) => `${b.L.name} at ${b.t.toFixed(2)} s`).join(", ")}`);
  }
  // a broken object is gone: nothing it would have touched afterwards happens
  res.contacts = res.contacts.filter((q) => !breaks.some((b) => (q.a === b.L.id || q.b === b.L.id) && q.t > b.t + 1e-3));
  // contacts -> facts for the rules (and the world map): fast ones are hits, slow ones touches
  const nm = (id: string) => (id === "ground" ? "ground" : names[id] || id);
  const out = res.contacts.map((q) => ({ ...q, aName: nm(q.a), bName: nm(q.b) }));
  for (const q of out) {
    if (q.bName === "ground" && q.speed < 2 * U) continue;
    c.facts.push({ type: q.speed > 1.5 * U ? "hits" : "touches", who: q.aName, target: q.bName, with: q.aName, t: q.t, at: { x: q.at[0], z: q.at[2] }, why: `${Math.round((q.speed / U) * 10) / 10} m/s` });
  }
  // characters react to what hits them: a flinch for a light hit, thrown down for a heavy one
  for (const q of out) {
    const who = p.layers.find((l) => l.id === q.b && (l.kind === "character" || l.kind === "rig")) as Animated | undefined;
    if (!who) continue;
    const hitter = bodies.find((b) => b.id === q.a), J = ((hitter?.mass ?? 1) * q.speed) / U;    // kg m/s
    // which way the hit goes: the way the hitter was moving (a contact's normal points back out at the hitter)
    const tr = res.tracks[q.a], kv = tr ? [...tr].reverse().find((k) => k.t <= q.t - 0.02) || tr[0] : null;     // just before it touched
    const v = kv && Math.hypot(kv.vel[0], kv.vel[2]) > 1 ? kv.vel : null;
    const dir: V3 = hitter?.kind === "dynamic" ? (v ? [v[0] / Math.hypot(v[0], v[2]), 0, v[2] / Math.hypot(v[0], v[2])] : [-q.normal[0], 0, -q.normal[2]]) : q.normal;
    react(p, who, q.t, dir, J, U, gy, undefined, q.at, hitOf(who.name));
  }
  // characters told to react by a rule or an event: away from what caused it (or the contact point)
  for (const op of charOps) {
    const L = p.layers.find((l) => (l.kind === "character" || l.kind === "rig") && l.name.toLowerCase() === op.who.toLowerCase()) as Animated;
    const me = placementOf(L, p, op.t), src = op.from || (op.by ? (() => { const S = layerByName(op.by!); if (!S) return null; if (S.kind === "character" || S.kind === "rig") { const q = placementOf(S as Animated, p, op.t); return [q.x, 0, q.z] as V3; } const P2 = S as PropLayer; return [evalKeys(P2.tracks.x, op.t, 0), 0, P2.tracks.z?.length ? evalKeys(P2.tracks.z, op.t, P2.z) : P2.z] as V3; })() : null);
    let nx = src ? me.x - src[0] : 1, nz = src ? me.z - src[2] : 0; const n = Math.hypot(nx, nz) || 1; nx /= n; nz /= n;
    if (n < 2) { nx = 1; nz = 0; }
    const sp = num(/([\d.]+)\s*m\/s/i.exec(op.what)?.[1]);
    const w = op.what.toLowerCase();
    const J = /stumble/.test(w) ? 25 : /fall|ragdoll|collapse/.test(w) && !/back|over/.test(w) ? 70 : (sp ?? 4) * 60;
    react(p, L, op.t, [nx, 0, nz], J, U, gy, /ragdoll|fall|collapse|knock/.test(w) ? "ragdoll" : undefined, null, hitOf(L.name));
    c.facts.push({ type: "knocked", who: L.name, target: op.by || "rule", t: op.t, at: { x: me.x, z: me.z } });
  }
  return { contacts: out, bodies: bodies.length };
}

// ---------------------------------------------------------------- shards
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
type Poly = [number, number][];
const area = (P: Poly) => Math.abs(P.reduce((s, [x, y], i) => { const [x2, y2] = P[(i + 1) % P.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
const centroid = (P: Poly): [number, number] => [P.reduce((s, q) => s + q[0], 0) / P.length, P.reduce((s, q) => s + q[1], 0) / P.length];
// the rectangle cut into cells around random points (each cell: the part nearer its point than any other)
export function voronoi(w: number, h: number, n: number, rnd: () => number): Poly[] {
  const pts: [number, number][] = Array.from({ length: n }, () => [w * (0.1 + 0.8 * rnd()), h * (0.1 + 0.8 * rnd())]);
  return pts.map((a, i) => {
    let P: Poly = [[0, 0], [w, 0], [w, h], [0, h]];
    pts.forEach((b, j) => {
      if (i === j || P.length < 3) return;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = b[0] - a[0], ny = b[1] - a[1];
      const inside = (q: [number, number]) => (q[0] - mx) * nx + (q[1] - my) * ny <= 0;
      const out: Poly = [];
      for (let k = 0; k < P.length; k++) {
        const A = P[k], Bq = P[(k + 1) % P.length], ia = inside(A), ib = inside(Bq);
        if (ia) out.push(A);
        if (ia !== ib) { const da = (A[0] - mx) * nx + (A[1] - my) * ny, db = (Bq[0] - mx) * nx + (Bq[1] - my) * ny, u = da / (da - db); out.push([A[0] + (Bq[0] - A[0]) * u, A[1] + (Bq[1] - A[1]) * u]); }
      }
      P = out;
    });
    return P;
  }).filter((P) => P.length >= 3 && area(P) > 4);
}

// ---------------------------------------------------------------- reactions
const sm = (x: number) => { const q = Math.max(0, Math.min(1, x)); return q * q * (3 - 2 * q); };
function bump(L: Animated, k: string, t0: number, t1: number, f: (u: number) => number, n = 14) {
  const old = L.tracks?.[k] || [], out = old.filter((q) => q.t < t0 - 1e-4 || q.t > t1 + 1e-4);
  if (!old.length) out.push({ t: 0, v: 0, ease: "smooth" });
  for (let i = 0; i <= n; i++) { const u = i / n, t = t0 + (t1 - t0) * u; out.push({ t: Math.round(t * 1000) / 1000, v: Math.round((evalKeys(old, t, 0) + f(u)) * 100) / 100, ease: "smooth" }); }
  L.tracks = { ...(L.tracks || {}), [k]: out.sort((a, b) => a.t - b.t) };
}
// the face on a character: a short expression on its sliders
function faceHit(p: Project, L: Animated, t: number, name: string, w: number, hold: number) {
  const F = p.layers.find((l) => l.kind === "facekit" && (l as { attach?: { layer: string } }).attach?.layer === L.id) as Animated | undefined;
  if (!F) return;
  bump(F, "fk.x." + name, t, t + hold, (u) => w * (u < 0.15 ? sm(u / 0.15) : u > 0.7 ? sm((1 - u) / 0.3) : 1), 10);
}
let TOP_AT: ((x: number, z: number) => number) | undefined;     // the top of what is under a point (set per physics run)
export function react(p: Project, L: Animated, t: number, nrm: V3, J: number, U: number, gy: number, style?: "ragdoll", at?: V3 | null, ho: HitOpts = HIT_DEFAULT) {
  const dir = Math.sign(nrm[0] || 1);                       // the way the body goes (on screen: right = clockwise)
  if (J < 0.6) return;
  // below the ragdoll threshold: the part that was hit reacts (and a stagger step when it is hard enough)
  if (style !== "ragdoll" && J * ho.strength < ho.ragdoll) {
    const r = bodyHit(p, L, t, at || null, nrm, J, U, ho);
    faceHit(p, L, t, "pain", Math.min(0.95, 0.45 + 0.35 * r.amount), 1.1);
    return;
  }
  if (J < 0) {
    // a flinch: the body leans away, the head snaps, a wince
    const a = Math.min(1, Math.max(0.3, J / 5));
    bump(L, "b", t, t + 0.7, (u) => dir * 14 * a * (u < 0.12 ? sm(u / 0.12) : sm((1 - u) / 0.88)));
    bump(L, "h", t, t + 0.7, (u) => -12 * a * (u < 0.1 ? sm(u / 0.1) : sm((1 - u) / 0.9)));
    faceHit(p, L, t, "pain", 0.6 + 0.3 * a, 1.1);
    return;
  }
  // thrown: flies along the hit, goes limp limb by limb (ragdoll), lands, slides and stays down
  if (style === "ragdoll" || J * ho.strength >= ho.ragdoll) {
    const vr = Math.min(6, 1.2 + J / 350) * U;
    // (on a terrain: the body falls from where its feet were; the ground under each part is measured from there)
    const fy = placementOf(L, p, t).y;
    if (ragdoll(p, L, { t, dir: nrm, speed: vr, up: (1.2 + 0.25 * vr / U) * U, U, gy: fy, dur: 2.8, groundAt: TOP_AT })) {
      if (L.gy?.length) L.gy = [...L.gy.filter((k) => k.t < t - 1e-3), { t, v: fy, ease: "hold" }];

      faceHit(p, L, t, "shocked", 0.9, 0.7); faceHit(p, L, t + 0.6, "pain", 0.9, 2.5);
      return;
    }
  }
  const v = Math.min(5.5, 1.5 + J / 400) * U, g = 9.8 * U;
  const hx = nrm[0], hz = nrm[2], hn = Math.hypot(hx, hz) || 1;
  const vx = (hx / hn) * v, vz = (hz / hn) * v, vy = (2.2 + 0.2 * v / U) * U;
  const T = (2 * vy) / g, x0 = evalKeys(L.x, t, p.width / 2), z0 = evalKeys(L.z, t, 0);
  const slideV = v * 0.35, slideT = slideV / (6 * U), sc = Math.max(0.05, L.scale || 1);
  const keep = (k: { t: number }[]) => k.filter((q) => q.t < t - 1e-4);
  const xs = keep(L.x || []), zs = keep(L.z || []);
  xs.push({ t, v: x0, ease: "linear" } as never); zs.push({ t, v: z0, ease: "linear" } as never);
  const n = 10;
  for (let i = 1; i <= n; i++) { const u = i / n, tt = t + T * u; xs.push({ t: Math.round(tt * 1000) / 1000, v: Math.round(x0 + vx * T * u), ease: "linear" } as never); zs.push({ t: Math.round(tt * 1000) / 1000, v: Math.round(z0 + vz * T * u), ease: "linear" } as never); }
  const xl = x0 + vx * T, zl = z0 + vz * T, k = slideT * slideV / 2 / (v || 1);
  xs.push({ t: Math.round((t + T + slideT) * 1000) / 1000, v: Math.round(xl + vx * k), ease: "hold" } as never); zs.push({ t: Math.round((t + T + slideT) * 1000) / 1000, v: Math.round(zl + vz * k), ease: "hold" } as never);
  L.x = xs as never; L.z = zs as never;
  // up and down (lift above the ground), and the tumble: a turn and a quarter if hard, then lying
  bump(L, "lift", t, t + T, (u) => ((vy * T * u - 0.5 * g * (T * u) ** 2) / sc) * 0.6, 16);
  const turns = v > 7 * U ? 360 : 0, end = dir * (turns + 90);
  bump(L, "b", t, t + T, (u) => dir * (turns + 90) * sm(u) - (u >= 1 ? 0 : 0), 16);
  const old = L.tracks?.b || [];
  L.tracks = { ...(L.tracks || {}), b: [...old.filter((q) => q.t <= t + T + 1e-4), { t: Math.round((t + T + 0.05) * 1000) / 1000, v: end, ease: "hold" }] };
  bump(L, "h", t, t + T, (u) => -20 * Math.sin(u * Math.PI));
  faceHit(p, L, t, "shocked", 0.9, T + 0.2); faceHit(p, L, t + T + 0.1, "pain", 0.9, 2.5);
  void gy;
}
