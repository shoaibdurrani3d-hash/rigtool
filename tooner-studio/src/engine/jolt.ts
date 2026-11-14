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
export interface JoltResult extends SimResult { soft: Record<string, { t: number; dip: number }[]> }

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

  interface Live { B: Body; id: unknown; body: JoltT; key: number; added: boolean; gone: boolean; free: boolean; capH: number; kicked: number; stuck: { o: Live | null; off: V3 } | null; freeNext: boolean; plane: boolean }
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
        tl.push_back(new J.Triangle(a, c, b)); tl.push_back(new J.Triangle(b, c, d));
        J.destroy(a); J.destroy(b); J.destroy(c); J.destroy(d);
      }
      const ms = new J.MeshShapeSettings(tl), r = ms.Create(); gs = r.Get(); J.destroy(tl);
      Q.Set(0, 0, 0, 1);
      const bcs = new J.BodyCreationSettings(gs, new J.RVec3(0, 0, 0), Q, J.EMotionType_Static, 0);
      bcs.mFriction = 0.7; bcs.mRestitution = 0.2;
      groundBody = bi.CreateBody(bcs); J.destroy(bcs);
    } else {
      Q.Set(0, 0, 0, 1);
      const bcs = new J.BodyCreationSettings(new J.BoxShape(new J.Vec3(500, 1, 500), 0.05, null), new J.RVec3(0, -w.groundY / U - 1, 0), Q, J.EMotionType_Static, 0);
      bcs.mFriction = 0.7; bcs.mRestitution = 0.2;
      groundBody = bi.CreateBody(bcs); J.destroy(bcs);
    }
    bi.AddBody(groundBody.GetID(), J.EActivation_DontActivate);
    byKey.set(groundBody.GetID().GetIndexAndSequenceNumber(), "ground");
  }
  // soft sheets
  const softs: { s: SoftSpec; body: JoltT; mid: number; key: number }[] = [];
  for (const s of ext.softs || []) {
    const N = Math.max(6, Math.min(24, s.res ?? 14)), ss = new J.SoftBodySharedSettings();
    const mass = s.mass ?? 6, inv = (N * N) / Math.max(0.1, mass);
    const hx = s.half[0] / U, hz2 = s.half[1] / U, a = ((s.yaw || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = new J.SoftBodySharedSettingsVertex(), lx = (i / (N - 1) - 0.5) * 2 * hx, lz = (j / (N - 1) - 0.5) * 2 * hz2;
      v.mPosition = new J.Float3(lx * ca + lz * sa, 0, -(-lx * sa + lz * ca));
      v.mInvMass = i === 0 || j === 0 || i === N - 1 || j === N - 1 ? 0 : inv;
      ss.mVertices.push_back(v); J.destroy(v);
    }
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const k = j * N + i, f1 = new J.SoftBodySharedSettingsFace(k, k + N, k + 1, 0), f2 = new J.SoftBodySharedSettingsFace(k + 1, k + N, k + N + 1, 0);
      ss.AddFace(f1); ss.AddFace(f2); J.destroy(f1); J.destroy(f2);
    }
    const va = new J.SoftBodySharedSettingsVertexAttributes(), comp = Math.pow(10, -(2 + 5 * Math.max(0, Math.min(1, s.stiffness))));
    va.mCompliance = comp; va.mShearCompliance = comp; va.mBendCompliance = comp * 10;
    ss.CreateConstraints(va, 1, J.SoftBodySharedSettings_EBendType_None); ss.Optimize(); J.destroy(va);
    Q.Set(0, 0, 0, 1);
    const sc = new J.SoftBodyCreationSettings(ss, toJ(s.top), Q, 1);
    sc.mLinearDamping = 0.05 + Math.max(0, Math.min(1, s.damping)) * 2; sc.mGravityFactor = 0.3; sc.mNumIterations = 8;
    const body = bi.CreateSoftBody(sc); J.destroy(sc);
    bi.AddBody(body.GetID(), J.EActivation_Activate);
    softs.push({ s, body, mid: Math.floor(N / 2) * N + Math.floor(N / 2), key: body.GetID().GetIndexAndSequenceNumber() });
  }

  // contacts: who touched whom (deduplicated per pair for 0.15 s), surfaces' reactions, a touch setting a body free
  const contacts: Contact[] = [], lastHit = new Map<string, number>();
  let tNow = w.t0;
  const nameOf = (k: number) => { const L = byKey.get(k); return L === "ground" ? "ground" : L ? L.B.id : softs.find((q) => q.key === k)?.s.id || "?"; };
  const listener = new J.ContactListenerJS();
  listener.OnContactValidate = (b1: number, b2: number) => {
    const A = byKey.get(J.wrapPointer(b1, J.Body).GetID().GetIndexAndSequenceNumber()), B = byKey.get(J.wrapPointer(b2, J.Body).GetID().GetIndexAndSequenceNumber());
    if (A && B && A !== "ground" && B !== "ground") {
      if (A.B.group && A.B.group === B.B.group) return J.ValidateResult_RejectAllContactsForThisBodyPair;
      for (const [x, y] of [[A, B], [B, A]] as const) if (x.B.ignore && x.B.ignore.id === y.B.id && tNow < x.B.ignore.until) return J.ValidateResult_RejectAllContactsForThisBodyPair;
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
      if (R.rebound !== undefined) CS.mCombinedRestitution = Math.max(0, R.rebound);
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
  const live = (B: Body, t: number) => !((B.t0 !== undefined && t < B.t0 - 1e-9) || (B.t1 !== undefined && t > B.t1));
  const posOf = (L: Live): V3 => { const p = L.body.GetPosition(); const c = fromJ(p.GetX(), p.GetY(), p.GetZ()); return [c[0], c[1] + L.capH, c[2]]; };
  const velOf = (L: Live): V3 => { const v = L.body.GetLinearVelocity(); return [v.GetX() * U, -v.GetY() * U, -v.GetZ() * U]; };
  const free = (L: Live, t: number) => {
    L.free = true; released[L.B.id] = t;
    bi.SetGravityFactor(L.id, 1);
    if (L.B.kick) bi.AddLinearVelocity(L.id, velJ(L.B.kick));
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
    // keys (sampled before the step, like physics.ts: the first one is the start state)
    if (i % every === 0) {
      for (const L of all) {
        if (L.B.kind !== "dynamic" || !L.added || L.gone) continue;
        const p = posOf(L), v = velOf(L), r = L.body.GetRotation();
        const q: [number, number, number, number] = [r.GetX(), r.GetY(), r.GetZ(), r.GetW()];
        // turn in the picture: about the view axis (screen clockwise = +)
        const rz = (-Math.atan2(2 * (q[3] * q[2] + q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])) * 180) / Math.PI;
        tracks[L.B.id].push({ t: Math.round(t * 1000) / 1000, pos: p.map((x) => Math.round(x * 10) / 10) as V3, rot: Math.round(rz * 10) / 10, vel: v.map((x) => Math.round(x)) as V3, q: q.map((x) => Math.round(x * 1e5) / 1e5) as [number, number, number, number] });
      }
      for (const s of softs) {
        const mp = J.castObject(s.body.GetMotionProperties(), J.SoftBodyMotionProperties), vs = mp.GetVertices(), v = vs.at(s.mid).mPosition;
        softOut[s.s.id].push({ t: Math.round(t * 1000) / 1000, dip: Math.round(-v.GetY() * U * 10) / 10 });
      }
    }
    if (i < n) jolt.Step(dt, 1);
  }
  // keep the running total of the picture-plane turn continuous (no 180° jumps between keys)
  for (const id of Object.keys(tracks)) { const tr = tracks[id]; for (let k = 1; k < tr.length; k++) { let d = tr[k].rot - tr[k - 1].rot; while (d > 180) { tr[k].rot -= 360; d -= 360; } while (d < -180) { tr[k].rot += 360; d += 360; } } }
  J.destroy(listener);
  J.destroy(V); J.destroy(RV); J.destroy(Q);
  J.destroy(jolt);
  return { tracks, contacts: contacts.sort((a, b) => a.t - b.t), released, soft: softOut };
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
