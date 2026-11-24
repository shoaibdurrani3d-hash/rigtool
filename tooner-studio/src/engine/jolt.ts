// Jolt Physics (12B): the same world as physics.ts (bodies, ground, contacts, baked tracks) worked out by Jolt, a real
// rigid / soft body engine (WebAssembly, loaded only when a bake needs it). Units: Jolt works in metres with y up and
// z toward the viewer (three.js axes); the scene is in world px with y down and z away, so p_jolt = (x, -y, -z) / U.
//
//   rigid bodies     boxes / spheres / capsules with mass, bounce, friction, air drag; flat (2D) things and characters
//                    turn only in the picture plane, 3D models turn freely (their full rotation is baked)
//   animated → free  a dynamic body follows its keys (steered, so it still hits things) until a time or its first
//                    touch, then flies on with the speed it had plus a push (Blender's "Animated" switched off)
//   surfaces         bounce / sticky / soft (impact modifiers, in their zones) are applied as each contact starts
//   force fields     wind, turbulence, vortex, attract / repel, drag: pushes every step
//   soft bodies      a cloth sheet pinned at its rim (a trampoline's mat): it gives under what lands on it and pushes
//                    it back; its dip is baked (the mat's squash)
import type { Body, Contact, SimResult, Track, V3, World } from "./physics";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JoltT = any;
let J: JoltT = null, loading: Promise<boolean> | null = null;
export function loadJolt(): Promise<boolean> {
  if (J) return Promise.resolve(true);
  if (!loading) loading = import("jolt-physics/wasm-compat").then(async (m) => { J = await (m.default as unknown as () => Promise<JoltT>)(); return true; }).catch((e) => { console.warn("Jolt did not load", e); loading = null; return false; });
  return loading;
}
export const joltReady = () => !!J;

// ---- force fields (12B): scene objects that push dynamic bodies
export interface FieldSpec {
  id: string; kind: "wind" | "turbulence" | "vortex" | "point" | "drag";
  pos: V3;                 // world px
  dir: V3;                 // world, unit: wind's direction / vortex axis
  strength: number;        // m/s² (point: + pulls in, - pushes out; drag: per second)
  radius: number;          // px: reach (0 = everywhere)
  falloff: number;         // 0 = full strength to the edge, 1 = fades from the middle
  noise?: number;          // turbulence / gusts: how fast it changes (Hz)
  seed?: number;
  t0?: number; t1?: number;
}
// the push (world px / s²) a field gives at a point
export function fieldAccel(f: FieldSpec, p: V3, v: V3, t: number, U: number): V3 {
  if ((f.t0 !== undefined && t < f.t0) || (f.t1 !== undefined && t > f.t1)) return [0, 0, 0];
  const d: V3 = [p[0] - f.pos[0], p[1] - f.pos[1], p[2] - f.pos[2]], dist = Math.hypot(d[0], d[1], d[2]);
  let w = 1;
  if (f.radius > 0) { if (dist >= f.radius) return [0, 0, 0]; const u = dist / f.radius; w = 1 - f.falloff * u * u * (3 - 2 * u); }
  const k = f.strength * U * w, s = f.seed || 0, nz = f.noise ?? 1;
  const n = (a: number, b: number, c: number) => Math.sin(a * 1.7 + s) * 0.5 + Math.sin(b * 2.3 + c + s * 1.3) * 0.3 + Math.sin(a * 0.9 - b * 1.1 + c * 1.9 + s * 2.1) * 0.2;
  switch (f.kind) {
    case "wind": { const g = f.noise ? 0.75 + 0.25 * Math.sin(t * nz * Math.PI * 2 + s) : 1; return [f.dir[0] * k * g, f.dir[1] * k * g, f.dir[2] * k * g]; }
    case "turbulence": {
      const q = 1 / (0.6 * U), T = t * nz * 2;
      return [k * n(p[0] * q, p[2] * q, T), k * n(p[1] * q + 3, p[0] * q, T + 1), k * n(p[2] * q + 7, p[1] * q, T + 2)];
    }
    case "vortex": {
      // round the axis (and a little in toward it)
      const a = f.dir, along = d[0] * a[0] + d[1] * a[1] + d[2] * a[2], r: V3 = [d[0] - a[0] * along, d[1] - a[1] * along, d[2] - a[2] * along], rl = Math.hypot(...r) || 1;
      const tg: V3 = [a[1] * r[2] - a[2] * r[1], a[2] * r[0] - a[0] * r[2], a[0] * r[1] - a[1] * r[0]];
      return [(tg[0] / rl) * k - (r[0] / rl) * k * 0.2, (tg[1] / rl) * k - (r[1] / rl) * k * 0.2, (tg[2] / rl) * k - (r[2] / rl) * k * 0.2];
    }
    case "point": { if (dist < 1) return [0, 0, 0]; return [(-d[0] / dist) * k, (-d[1] / dist) * k, (-d[2] / dist) * k]; }
    case "drag": return [-v[0] * f.strength * w, -v[1] * f.strength * w, -v[2] * f.strength * w];
  }
  return [0, 0, 0];
}

// ---- soft bodies (12B)
export interface SoftSpec {
  id: string;
  top: V3;                 // world px: the middle of the sheet
  half: [number, number];  // px: half its size along x and z (before turning)
  yaw?: number;            // degrees
  stiffness: number;       // 0 = slack, 1 = drum-tight
  damping: number;         // 0..1
  mass?: number;           // kg for the whole sheet
  res?: number;            // cells across
}
export interface JoltResult extends SimResult { soft: Record<string, { t: number; dip: number }[]>; rag: Record<string, { t: number; J: Record<string, V3> }[]> }

// ---- the world
export function simulateJolt(w: World, ext: { fields?: FieldSpec[]; softs?: SoftSpec[] } = {}): JoltResult {
  if (!J) throw new Error("Jolt is not loaded");
  const U = w.units, hz = w.hz || 120, dt = 1 / hz, every = Math.max(1, Math.round(hz / (w.sample || 30)));
  const S = new J.JoltSettings(); S.mMaxWorkerThreads = 1;
  const of = new J.ObjectLayerPairFilterTable(2); of.EnableCollision(0, 1); of.EnableCollision(1, 1);
  const bp = new J.BroadPhaseLayerInterfaceTable(2, 2); bp.MapObjectToBroadPhaseLayer(0, new J.BroadPhaseLayer(0)); bp.MapObjectToBroadPhaseLayer(1, new J.BroadPhaseLayer(1));
  S.mObjectLayerPairFilter = of; S.mBroadPhaseLayerInterface = bp;
  S.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(S.mBroadPhaseLayerInterface, 2, S.mObjectLayerPairFilter, 2);
  const jolt = new J.JoltInterface(S); J.destroy(S);
  const ps = jolt.GetPhysicsSystem(), bi = ps.GetBodyInterface();
  ps.SetGravity(new J.Vec3(0, -w.gravity / U, 0));
  const V = new J.Vec3(0, 0, 0), RV = new J.RVec3(0, 0, 0), Q = new J.Quat(0, 0, 0, 1);
  const toJ = (p: V3) => { RV.Set(p[0] / U, -p[1] / U, -p[2] / U); return RV; };
  const velJ = (v: V3) => { V.Set(v[0] / U, -v[1] / U, -v[2] / U); return V; };
  const fromJ = (x: number, y: number, z: number): V3 => [x * U, -y * U, -z * U];

  interface Live { B: Body; id: unknown; body: JoltT; key: number; added: boolean; gone: boolean; free: boolean; capH: number; kicked: number; stuck: { o: Live | null; off: V3 } | null; freeNext: boolean; plane: boolean; part?: { r: number; half: number }; matIn?: number }
  const all: Live[] = [];
  const byKey = new Map<number, Live | "ground">();
  const shapeOf = (B: Body) => {
    const s = B.shape;
    if (s.type === "sphere") return new J.SphereShape(Math.max(0.005, s.r / U), null);
    if (s.type === "box") { const h = s.h.map((q) => Math.max(0.005, q / U)); return new J.BoxShape(new J.Vec3(h[0], h[1], h[2]), Math.min(0.05, Math.min(...h) * 0.3), null); }
    return new J.CapsuleShape(Math.max(0.01, (s.h - 2 * s.r) / 2 / U), Math.max(0.01, s.r / U), null);
  };
  const capH = (B: Body) => (B.shape.type === "capsule" ? B.shape.h / 2 : 0);    // capsule: its pos is its base (y down)
  for (const B of w.bodies) {
    const ch = capH(B), c: V3 = [B.pos[0], B.pos[1] - ch, B.pos[2]];
    const motion = B.kind === "static" ? J.EMotionType_Static : B.kind === "kinematic" ? J.EMotionType_Kinematic : J.EMotionType_Dynamic;
    if (B.q0) Q.Set(B.q0[0], B.q0[1], B.q0[2], B.q0[3]); else Q.Set(0, 0, 0, 1);
    const bcs = new J.BodyCreationSettings(shapeOf(B), toJ(c), Q, motion, B.kind === "static" ? 0 : 1);
    bcs.mRestitution = Math.max(0, Math.min(1, B.bounce)); bcs.mFriction = B.friction;
    bcs.mLinearDamping = B.drag ?? 0.02; bcs.mAngularDamping = 0.25;
    const plane = B.kind === "dynamic" && (B.dof ?? (B.shape.type === "capsule" ? "plane" : "all")) === "plane";
    if (B.kind === "dynamic") {
      bcs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
      bcs.mMassPropertiesOverride.mMass = Math.max(0.01, B.mass);
      bcs.mMotionQuality = J.EMotionQuality_LinearCast;          // fast things do not pass through thin ones
      if (plane) bcs.mAllowedDOFs = J.EAllowedDOFs_TranslationX | J.EAllowedDOFs_TranslationY | J.EAllowedDOFs_TranslationZ | J.EAllowedDOFs_RotationZ;
      if (B.follow) bcs.mGravityFactor = 0;
    }
    const body = bi.CreateBody(bcs); J.destroy(bcs);
    const L: Live = { B, id: body.GetID(), body, key: body.GetID().GetIndexAndSequenceNumber(), added: false, gone: false, free: !B.follow, capH: ch, kicked: 0, stuck: null, freeNext: false, plane };
    byKey.set(L.key, L); all.push(L);
  }
  // the ground: a slab under the flat ground line, or the terrain as a mesh over where things are
  let groundBody: JoltT = null;
  if (w.groundY !== null) {
    let gs: JoltT;
    if (w.groundAt) {
      const xs: number[] = [], zs: number[] = [];
      for (const B of w.bodies) { xs.push(B.pos[0]); zs.push(B.pos[2]); if (B.path) for (let t = w.t0; t <= w.t1; t += 0.25) { const q = B.path(t); xs.push(q[0]); zs.push(q[2]); } if (B.follow) for (let t = w.t0; t <= w.t1; t += 0.25) { const q = B.follow(t); xs.push(q[0]); zs.push(q[2]); } }
      const m = 8 * U, x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, z0 = Math.min(...zs) - m, z1 = Math.max(...zs) + m, N = 48;
      const tl = new J.TriangleList(), P = (i: number, j: number) => { const x = x0 + ((x1 - x0) * i) / N, z = z0 + ((z1 - z0) * j) / N; return new J.Vec3(x / U, -w.groundAt!(x, z) / U, -z / U); };
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), d = P(i + 1, j + 1);
        tl.push_back(new J.Triangle(a, b, c)); tl.push_back(new J.Triangle(b, d, c));      // (counter-clockwise seen from above: the surface faces up)
        J.destroy(a); J.destroy(b); J.destroy(c); J.destroy(d);
      }
      const ms = new J.MeshShapeSettings(tl), r = ms.Create(); gs = r.Get(); J.destroy(tl);
      Q.Set(0, 0, 0, 1);
      const bcs = new J.BodyCreationSettings(gs, new J.RVec3(0, 0, 0), Q, J.EMotionType_Static, 0);
      bcs.mFriction = 0.7; bcs.mRestitution = 0.2;
      groundBody = bi.CreateBody(bcs); J.destroy(bcs);
      // and a floor under all of it (nothing falls forever where the terrain mesh ends)
      let low = -Infinity; for (let i = 0; i <= N; i += 4) for (let j = 0; j <= N; j += 4) low = Math.max(low, w.groundAt!(x0 + ((x1 - x0) * i) / N, z0 + ((z1 - z0) * j) / N));
      const fb = new J.BodyCreationSettings(new J.BoxShape(new J.Vec3(800, 1, 800), 0.05, null), new J.RVec3(0, -low / U - 1, 0), Q, J.EMotionType_Static, 0);
      fb.mFriction = 0.7; fb.mRestitution = 0.2;
      const floor = bi.CreateBody(fb); J.destroy(fb);
      bi.AddBody(floor.GetID(), J.EActivation_DontActivate);
      byKey.set(floor.GetID().GetIndexAndSequenceNumber(), "ground");
    } else {
      Q.Set(0, 0, 0, 1);
      const bcs = new J.BodyCreationSettings(new J.BoxShape(new J.Vec3(500, 1, 500), 0.05, null), new J.RVec3(0, -w.groundY / U - 1, 0), Q, J.EMotionType_Static, 0);
      bcs.mFriction = 0.7; bcs.mRestitution = 0.2;
      groundBody = bi.CreateBody(bcs); J.destroy(bcs);
    }
    bi.AddBody(groundBody.GetID(), J.EActivation_DontActivate);
    byKey.set(groundBody.GetID().GetIndexAndSequenceNumber(), "ground");
  }
  // soft mats (12C): a spring surface over the object's top — whatever presses into it (any body, any limb of a
  // ragdoll) is pushed back up, hard and fast with stiffness, settling with damping (Blender's goal / spring)
  const softs: { s: SoftSpec; w2: number; c2: number; dip: number; ca: number; sa: number }[] = (ext.softs || []).map((s) => {
    const st = Math.max(0, Math.min(1, s.stiffness)), f = 2.2 + 5.5 * st, w0 = 2 * Math.PI * f;           // its natural bounce (Hz)
    const a = ((s.yaw || 0) * Math.PI) / 180;
    return { s, w2: w0 * w0, c2: 2 * (0.04 + 0.6 * Math.max(0, Math.min(1, s.damping))) * w0, dip: 0, ca: Math.cos(a), sa: Math.sin(a) };
  });


  // contacts: who touched whom (deduplicated per pair for 0.15 s), surfaces' reactions, a touch setting a body free
  const contacts: Contact[] = [], lastHit = new Map<string, number>();
  let tNow = w.t0;
  const nameOf = (k: number) => { const L = byKey.get(k); return L === "ground" ? "ground" : L ? L.B.id : "?"; };
  const bounces = new Map<string, { n: number; at: number }>();
  const listener = new J.ContactListenerJS();
  listener.OnContactValidate = (b1: number, b2: number) => {
    const A = byKey.get(J.wrapPointer(b1, J.Body).GetID().GetIndexAndSequenceNumber()), B = byKey.get(J.wrapPointer(b2, J.Body).GetID().GetIndexAndSequenceNumber());
    if (A && B && A !== "ground" && B !== "ground") {
      if (A.B.group && A.B.group === B.B.group) return J.ValidateResult_RejectAllContactsForThisBodyPair;
      for (const [x, y] of [[A, B], [B, A]] as const) if (x.B.ignore && x.B.ignore.id === y.B.id.split("#")[0] && tNow < x.B.ignore.until) return J.ValidateResult_RejectAllContactsForThisBodyPair;      // (any limb of a ragdoll)
    }
    return J.ValidateResult_AcceptAllContactsForThisBodyPair;
  };
  listener.OnContactAdded = (b1: number, b2: number, man: number, set: number) => {
    const B1 = J.wrapPointer(b1, J.Body), B2 = J.wrapPointer(b2, J.Body), M = J.wrapPointer(man, J.ContactManifold), CS = J.wrapPointer(set, J.ContactSettings);
    const k1 = B1.GetID().GetIndexAndSequenceNumber(), k2 = B2.GetID().GetIndexAndSequenceNumber();
    const p = M.GetWorldSpaceContactPointOn1(0), at = fromJ(p.GetX(), p.GetY(), p.GetZ()), n = M.mWorldSpaceNormal, nw: V3 = [n.GetX(), -n.GetY(), -n.GetZ()];
    // (Jolt hands back one shared temporary vector: read each one at once)
    const r3 = (v: JoltT): V3 => [v.GetX(), v.GetY(), v.GetZ()];
    const v1 = r3(B1.GetLinearVelocity()), v2 = r3(B2.GetLinearVelocity());
    const rel: V3 = [(v1[0] - v2[0]) * U, -(v1[1] - v2[1]) * U, -(v1[2] - v2[2]) * U];
    const speed = Math.abs(rel[0] * nw[0] + rel[1] * nw[1] + rel[2] * nw[2]);
    const L1 = byKey.get(k1), L2 = byKey.get(k2);
    // the surface's reaction (the other one's modifiers, at the contact point)
    for (const [me, other] of [[L1, L2], [L2, L1]] as const) {
      if (!other || other === "ground" || !other.B.react || !me || me === "ground") continue;
      const R = other.B.react(at, tNow);
      if (!R) continue;
      if (R.rebound !== undefined) {
        // a rebound over 1 (a trampoline) adds speed: each new bounce of the same body (all of a ragdoll's limbs are one
        // body) gets less of that boost, so it bounces a few times and settles instead of going on for ever
        const who = me.B.id.split("#")[0], h = bounces.get(who) || { n: 0, at: -1 };
        if (tNow - h.at > 0.3) { h.n++; } h.at = tNow; bounces.set(who, h);
        const e = R.rebound > 1 ? 1 + (R.rebound - 1) * Math.pow(0.4, h.n - 1) : R.rebound * Math.pow(0.8, h.n - 1);
        CS.mCombinedRestitution = Math.max(0, Math.min(e, h.n > 1 ? 0.95 : e));
      }
      if (R.soft) CS.mCombinedRestitution = CS.mCombinedRestitution * (1 - Math.min(1, R.soft));
      if (R.sticky && me.B.kind === "dynamic") { CS.mCombinedRestitution = 0; me.stuck = { o: other, off: [0, 0, 0] }; }
    }
    for (const L of [L1, L2]) if (L && L !== "ground" && !L.free && L.B.freeOnContact) L.freeNext = true;
    const a = nameOf(k1), b = nameOf(k2), key = a < b ? a + "|" + b : b + "|" + a, prev = lastHit.get(key);
    lastHit.set(key, tNow);
    if (prev !== undefined && tNow - prev < 0.15) return;
    const mA = L1 && L1 !== "ground" ? L1.B.mass : 1e3;
    if (speed > 0.25 * U) contacts.push({ t: Math.round(tNow * 1000) / 1000, a, b, at: at.map((q) => Math.round(q)) as V3, speed: Math.round(speed), impulse: Math.round(((mA * speed) / U) * 100) / 100, normal: nw });
  };
  listener.OnContactPersisted = () => { /* nothing */ };
  listener.OnContactRemoved = () => { /* nothing */ };
  ps.SetContactListener(listener);

  const tracks: Record<string, Track[]> = Object.fromEntries(all.filter((q) => q.B.kind === "dynamic").map((q) => [q.B.id, [] as Track[]]));
  const softOut: Record<string, { t: number; dip: number }[]> = Object.fromEntries(softs.map((q) => [q.s.id, []]));
  const released: Record<string, number> = {};
  const fields = ext.fields || [];
  // ---- ragdolls (12C): a character becomes ten bodies joined at its joints when physics takes over
  interface RagPart { n: string; L: Live; a: string; b: string; half: number; head: boolean }
  interface Rag { owner: Live; parts: RagPart[]; chestT: number; limb: number }
  const rags: Rag[] = [];
  const ragOut: Record<string, { t: number; J: Record<string, V3> }[]> = {};
  const qRot = (q: number[], v: number[]): V3 => {
    const [x, y, z, w2] = q, ix = w2 * v[0] + y * v[2] - z * v[1], iy = w2 * v[1] + z * v[0] - x * v[2], iz = w2 * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w2 + iw * -x + iy * -z - iz * -y, iy * w2 + iw * -y + iz * -x - ix * -z, iz * w2 + iw * -z + ix * -y - iy * -x];
  };
  const PARTS: [string, string, string, "torso" | "limb" | "head", number][] = [["torso", "hip", "neckTop", "torso", 0.46], ["head", "headC", "headC", "head", 0.1],
    ["uaR", "chest", "elbowR", "limb", 0.03], ["laR", "elbowR", "handR", "limb", 0.025], ["uaL", "chest", "elbowL", "limb", 0.03], ["laL", "elbowL", "handL", "limb", 0.025],
    ["ulR", "hip", "kneeR", "limb", 0.1], ["llR", "kneeR", "ankleR", "limb", 0.055], ["ulL", "hip", "kneeL", "limb", 0.1], ["llL", "kneeL", "ankleL", "limb", 0.055]];
  const JOINTS: [string, string, string][] = [["torso", "head", "neckTop"], ["torso", "uaR", "chest"], ["uaR", "laR", "elbowR"], ["torso", "uaL", "chest"], ["uaL", "laL", "elbowL"], ["torso", "ulR", "hip"], ["ulR", "llR", "kneeR"], ["torso", "ulL", "hip"], ["ulL", "llL", "kneeL"]];
  const toRag = (L: Live, t: number) => {
    const B = L.B, R = B.rag!, J0 = R.at(t);
    if (!PARTS.every(([, a, b]) => J0[a] && J0[b]) || !J0.chest) return false;
    const v0 = velOf(L), kicked = L.kicked;
    bi.RemoveBody(L.id); L.gone = true;
    const parts: RagPart[] = [];
    for (const [n, a, b, kind, share] of PARTS) {
      const A = J0[a], Bp = J0[b], r = Math.max(0.01, R.thick[kind] / U);
      let shape: JoltT, c: V3, half = 0;
      if (kind === "head") { shape = new J.SphereShape(r, null); c = A; Q.Set(0, 0, 0, 1); }
      else {
        const d = [(Bp[0] - A[0]) / U, -(Bp[1] - A[1]) / U, -(Bp[2] - A[2]) / U], len = Math.hypot(d[0], d[1], d[2]) || 1e-3;
        half = len / 2; shape = new J.CapsuleShape(Math.max(0.005, half - r * 0.5), r, null);
        c = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
        // turn the capsule's +Y onto the bone
        const u = [d[0] / len, d[1] / len, d[2] / len], qw = 1 + u[1];
        if (qw < 1e-6) Q.Set(1, 0, 0, 0); else { const qq = [u[2], 0, -u[0], qw], m = Math.hypot(...qq); Q.Set(qq[0] / m, qq[1] / m, qq[2] / m, qq[3] / m); }
      }
      const bcs = new J.BodyCreationSettings(shape, toJ(c), Q, J.EMotionType_Dynamic, 1);
      bcs.mRestitution = Math.max(0, Math.min(1, B.bounce)); bcs.mFriction = Math.max(0.4, B.friction); bcs.mLinearDamping = B.drag ?? 0.02; bcs.mAngularDamping = 1.2;
      bcs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; bcs.mMassPropertiesOverride.mMass = Math.max(0.2, B.mass * share);
      bcs.mMotionQuality = J.EMotionQuality_LinearCast;
      const body = bi.CreateBody(bcs); J.destroy(bcs);
      bi.AddBody(body.GetID(), J.EActivation_Activate);
      bi.SetLinearVelocity(body.GetID(), velJ(v0));
      const PB: Body = { ...B, id: B.id + "#" + n, group: "rag:" + B.id, follow: undefined, freeOnContact: false, rag: undefined };
      const PL: Live = { B: PB, id: body.GetID(), body, key: body.GetID().GetIndexAndSequenceNumber(), added: true, gone: false, free: true, capH: 0, kicked, stuck: null, freeNext: false, plane: false, part: { r: r * U, half: half * U } };
      byKey.set(PL.key, PL); all.push(PL);
      parts.push({ n, L: PL, a, b, half, head: kind === "head" });
    }
    const byN = Object.fromEntries(parts.map((q) => [q.n, q]));
    for (const [p1, p2, at] of JOINTS) {
      const cs = new J.PointConstraintSettings(); cs.mSpace = J.EConstraintSpace_WorldSpace;
      const P0 = toJ(J0[at]); cs.mPoint1 = P0; cs.mPoint2 = P0;
      ps.AddConstraint(cs.Create(byN[p1].L.body, byN[p2].L.body)); J.destroy(cs);
    }
    const h = J0.hip, nk = J0.neckTop, ch = J0.chest, L2 = Math.hypot(nk[0] - h[0], nk[1] - h[1], nk[2] - h[2]) || 1;
    rags.push({ owner: L, parts, chestT: Math.hypot(ch[0] - h[0], ch[1] - h[1], ch[2] - h[2]) / L2, limb: R.thick.limb });
    ragOut[B.id] = [];
    return true;
  };
  // the joints of a ragdoll now (world px)
  const ragJoints = (R: Rag): Record<string, V3> => {
    const out: Record<string, V3> = {};
    for (const P of R.parts) {
      const p = P.L.body.GetPosition(), c = [p.GetX(), p.GetY(), p.GetZ()], r = P.L.body.GetRotation(), q = [r.GetX(), r.GetY(), r.GetZ(), r.GetW()];
      if (P.head) { out[P.a] = fromJ(c[0], c[1], c[2]); continue; }
      const e = qRot(q, [0, P.half, 0]);
      const A = fromJ(c[0] - e[0], c[1] - e[1], c[2] - e[2]), Bp = fromJ(c[0] + e[0], c[1] + e[1], c[2] + e[2]);
      if (P.n === "torso") { out.hip = A; out.neckTop = Bp; out.chest = [A[0] + (Bp[0] - A[0]) * R.chestT, A[1] + (Bp[1] - A[1]) * R.chestT, A[2] + (Bp[2] - A[2]) * R.chestT]; }
      else out[P.b] = Bp;
    }
    return out;
  };
  const live = (B: Body, t: number) => !((B.t0 !== undefined && t < B.t0 - 1e-9) || (B.t1 !== undefined && t > B.t1));
  const posOf = (L: Live): V3 => { const p = L.body.GetPosition(); const c = fromJ(p.GetX(), p.GetY(), p.GetZ()); return [c[0], c[1] + L.capH, c[2]]; };
  const velOf = (L: Live): V3 => { const v = L.body.GetLinearVelocity(); return [v.GetX() * U, -v.GetY() * U, -v.GetZ() * U]; };
  const free = (L: Live, t: number) => {
    L.free = true; released[L.B.id] = t;
    bi.SetGravityFactor(L.id, 1);
    if (L.B.kick) bi.AddLinearVelocity(L.id, velJ(L.B.kick));
    if (L.B.rag) toRag(L, t);
  };
  const n = Math.ceil((w.t1 - w.t0) * hz);
  for (let i = 0; i <= n; i++) {
    const t = w.t0 + i * dt;
    tNow = t;
    for (const L of all) {
      const B = L.B;
      if (!L.added && live(B, t)) {
        // joins the world now: where it is meant to be at this time
        const ch = L.capH, p0 = B.follow ? B.follow(t) : B.path ? B.path(t) : B.pos;
        bi.SetPosition(L.id, toJ([p0[0], p0[1] - ch, p0[2]]), J.EActivation_DontActivate);
        bi.AddBody(L.id, B.sleep ? J.EActivation_DontActivate : J.EActivation_Activate);
        if (B.kind === "dynamic" && !B.follow) {
          bi.SetLinearVelocity(L.id, velJ(B.vel));
          if (B.spin) { V.Set(0, 0, (-B.spin * Math.PI) / 180); bi.SetAngularVelocity(L.id, V); }
        }
        L.added = true;
      }
      if (L.added && !L.gone && B.t1 !== undefined && t > B.t1) { bi.RemoveBody(L.id); L.gone = true; }
      if (!L.added || L.gone) continue;
      if (B.kind === "kinematic" && B.path) {
        const q = B.path(t + dt); Q.Set(0, 0, 0, 1);
        bi.MoveKinematic(L.id, toJ([q[0], q[1] - L.capH, q[2]]), Q, dt);
      } else if (B.kind === "dynamic") {
        if (L.freeNext && !L.free) { L.freeNext = false; free(L, t); }
        if (!L.free && B.follow) {
          // following its keys: steered toward where they say it is next (it still hits things on the way)
          if (B.freeAt !== undefined && t >= B.freeAt) free(L, t);
          else {
            const nx = B.follow(t + dt), cur = posOf(L);
            bi.SetLinearVelocity(L.id, velJ([(nx[0] - cur[0]) / dt, (nx[1] - cur[1]) / dt, (nx[2] - cur[2]) / dt]));
            V.Set(0, 0, 0); bi.SetAngularVelocity(L.id, V);
          }
        } else if (L.stuck) {
          V.Set(0, 0, 0); bi.SetLinearVelocity(L.id, V); bi.SetAngularVelocity(L.id, V); bi.SetGravityFactor(L.id, 0);
        } else {
          while (B.kicks && L.kicked < B.kicks.length && t >= B.kicks[L.kicked].t) {
            const v = velOf(L), k = B.kicks[L.kicked].mul; bi.SetLinearVelocity(L.id, velJ([v[0] * k, v[1] * k, v[2] * k])); L.kicked++;
          }
          if (fields.length) {
            const p = posOf(L), v = velOf(L), acc: V3 = [0, 0, 0];
            for (const f of fields) { const a = fieldAccel(f, p, v, t, U); acc[0] += a[0]; acc[1] += a[1]; acc[2] += a[2]; }
            if (acc[0] || acc[1] || acc[2]) { bi.AddLinearVelocity(L.id, velJ([acc[0] * dt, acc[1] * dt, acc[2] * dt])); bi.ActivateBody(L.id); }
          }
        }
      }
    }
    // soft mats: push back what presses in (its lowest point under the mat's top, inside the mat's area)
    if (softs.length) for (const S of softs) {
      let deepest = 0;
      for (const L of all) {
        if (L.B.kind !== "dynamic" || !L.added || L.gone || !L.free || L.stuck) continue;
        const p = posOf(L), dx = p[0] - S.s.top[0], dz = p[2] - S.s.top[2];
        const lx = dx * S.ca - dz * S.sa, lz = dx * S.sa + dz * S.ca;
        if (Math.abs(lx) > S.s.half[0] || Math.abs(lz) > S.s.half[1]) continue;
        // its lowest point: a ragdoll's limb by its own thickness and how it lies, others by their shape
        let low: number;
        if (L.part) { const r = L.body.GetRotation(), e = qRot([r.GetX(), r.GetY(), r.GetZ(), r.GetW()], [0, L.part.half / U, 0]); low = p[1] + L.part.r + Math.abs(e[1]) * U; }
        else { const sh = L.B.shape; low = L.capH ? p[1] : p[1] + (sh.type === "sphere" ? sh.r : sh.type === "box" ? sh.h[1] : sh.r); }
        const depth = low - S.s.top[1];
        if (depth <= 0) { L.matIn = undefined; continue; }
        // the mat gives most in its middle, little at the rim
        const edge = Math.max(Math.abs(lx) / S.s.half[0], Math.abs(lz) / S.s.half[1]), give = 1 - edge * edge * 0.6;
        // (implicit spring-damper step: stable at any stiffness, never adds energy)
        const v = velOf(L), k = S.w2 / give, c = S.c2;
        // the speed it came in with: the mat gives back at most ~90 % of it (a real trampoline loses a little)
        L.matIn = Math.max(L.matIn ?? 0, v[1]);
        let dv = ((k * depth - c * v[1]) * dt) / (1 + c * dt + k * dt * dt);
        const cap = (L.matIn || 0) * 0.92;
        if (-(v[1] - dv) > cap) dv = Math.max(0, v[1] + cap);
        if (dv > 0) { bi.AddLinearVelocity(L.id, velJ([0, -dv, 0])); bi.ActivateBody(L.id); }
        deepest = Math.max(deepest, depth);
      }
      S.dip = deepest > S.dip ? deepest : S.dip + (deepest - S.dip) * Math.min(1, dt * 18);      // the mat springs back a little slower than it is pushed
    }
    // keys (sampled before the step, like physics.ts: the first one is the start state)
    if (i % every === 0) {
      for (const R of rags) {
        const Jn = ragJoints(R), ys = Object.values(Jn).map((q) => q[1]), torso = R.parts[0].L;
        ragOut[R.owner.B.id].push({ t: Math.round(t * 1000) / 1000, J: Object.fromEntries(Object.entries(Jn).map(([k, q]) => [k, q.map((x) => Math.round(x * 10) / 10) as V3])) });
        tracks[R.owner.B.id].push({ t: Math.round(t * 1000) / 1000, pos: [Math.round(Jn.hip[0] * 10) / 10, Math.round((Math.max(...ys) + R.limb) * 10) / 10, Math.round(Jn.hip[2] * 10) / 10], rot: 0, vel: velOf(torso).map((x) => Math.round(x)) as V3 });
      }
      for (const L of all) {
        if (L.B.kind !== "dynamic" || !L.added || L.gone || !tracks[L.B.id]) continue;
        const p = posOf(L), v = velOf(L), r = L.body.GetRotation();
        const q: [number, number, number, number] = [r.GetX(), r.GetY(), r.GetZ(), r.GetW()];
        // turn in the picture: about the view axis (screen clockwise = +)
        const rz = (-Math.atan2(2 * (q[3] * q[2] + q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])) * 180) / Math.PI;
        tracks[L.B.id].push({ t: Math.round(t * 1000) / 1000, pos: p.map((x) => Math.round(x * 10) / 10) as V3, rot: Math.round(rz * 10) / 10, vel: v.map((x) => Math.round(x)) as V3, q: q.map((x) => Math.round(x * 1e5) / 1e5) as [number, number, number, number] });
      }
      for (const s of softs) softOut[s.s.id].push({ t: Math.round(t * 1000) / 1000, dip: Math.round(s.dip * 10) / 10 });
    }
    if (i < n) jolt.Step(dt, 1);
  }
  // keep the running total of the picture-plane turn continuous (no 180° jumps between keys)
  for (const id of Object.keys(tracks)) { const tr = tracks[id]; for (let k = 1; k < tr.length; k++) { let d = tr[k].rot - tr[k - 1].rot; while (d > 180) { tr[k].rot -= 360; d -= 360; } while (d < -180) { tr[k].rot += 360; d += 360; } } }
  J.destroy(listener);
  J.destroy(V); J.destroy(RV); J.destroy(Q);
  J.destroy(jolt);
  return { tracks, contacts: contacts.sort((a, b) => a.t - b.t), released, soft: softOut, rag: ragOut };
}

// a rotation (three.js axes, as Jolt gives it) -> the model's turn keys (degrees, YXZ like drawModel: rx, ry, rot)
export function quatToModelEuler(q: [number, number, number, number]): { rx: number; ry: number; rot: number } {
  const [x, y, z, w] = q;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m21 = 2 * (x * y + z * w), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m31 = 2 * (x * z - y * w), m33 = 1 - 2 * (x * x + y * y);
  void m11; void m21;
  const ex = Math.asin(-Math.max(-1, Math.min(1, m23)));
  let ey: number, ez: number;
  if (Math.abs(m23) < 0.9999999) { ey = Math.atan2(m13, m33); ez = Math.atan2(m21, m22); } else { ey = Math.atan2(-m31, m11); ez = 0; }
  void m12;
  const D = 180 / Math.PI;
  return { rx: ex * D, ry: ey * D, rot: ez * D };
}
// the model's turn keys -> a rotation (three.js axes)
export function modelEulerToQuat(rx: number, ry: number, rot: number): [number, number, number, number] {
  const D = Math.PI / 180, c1 = Math.cos((rx * D) / 2), c2 = Math.cos((ry * D) / 2), c3 = Math.cos((rot * D) / 2), s1 = Math.sin((rx * D) / 2), s2 = Math.sin((ry * D) / 2), s3 = Math.sin((rot * D) / 2);
  // order YXZ (three.js Euler.setFromQuaternion inverse)
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
