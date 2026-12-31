// 🌀 Spring and ▦ FFD on a character that is already animated, on the whole body or on picked parts (owner 2026-12-31: "after you create
// an animation then you can add spring or FFD on whole body or on selected parts, make that working").
//  - an arm, a hand, the head, the neck, the body, a leg: the spring is on its BONES (they lag, overshoot, settle), so nothing comes loose;
//  - hair, a skirt, a dress, a coat: a soft grid that is held where the piece is fixed (hair on the skull, a skirt from the hips up) and
//    swings from there, whatever its drawing at this angle.
// The strength is keyed (rig.sk.<bone> / the layer's sprOn): it starts at the playhead, the frames before stay as they are.
// Pure functions of the scene and the frame; the runs over the frames are kept until the animation changes.
import type { Id, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, worldAff, type Aff } from "./geom";
import { MODK, holdAt, poseNode, setKey, type Anim } from "./anim";
import type { Modifier } from "./mods";
import { charOf, counterparts, drawnRig, partOf, poseBones, rigOf, setRig, twoAngles, viewRig, viewSide, withPins, ikChain, type Rig } from "./rig";
import { addFfdLayer, boxFor } from "./ffdScene";
import { latticeSpringOf, physOf, worldAt } from "./freeBones";
import type { FfdPart } from "./ffd";

type Box = { x0: number; y0: number; x1: number; y1: number };
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d), R2D = 180 / Math.PI;
/** the strengths that have no keys (the keyed ones are in the animation, which the runs hang on) */
const freeSk = (s: Scene, char: Id, r: Rig) => JSON.stringify(Object.entries(r.sk ?? {}).filter(([b]) => !s.anim?.tracks[char]?.["rig.sk." + b]?.length));
export const HAIR = /hair|ponytail|braid|plait/i;

// ---------------- what is seen of a part now ----------------
/** the box of what shows of these nodes at this frame, in the space of the first (hidden drawings of the other angles do not count) */
export function seenBox(s: Scene, ids: Id[], space = ids[0], skip?: RegExp): Box | null {
  const A = s.nodes[space]; if (!A) return null; const Ti = affInv(worldAff(s, A, false)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (id: Id, M: Aff) => { const q = s.nodes[id]; if (!q || q.visible === false || (skip && skip.test(q.name))) return;
    if (q.kind === "group") { for (const c of q.children) { const k = s.nodes[c]; if (k) eat(c, affMul(M, affOf(k.t))); } return; }
    const g = geomBox(q.geom); if (!(g.x1 >= g.x0)) return; for (const [x, y] of [[g.x0, g.y0], [g.x1, g.y0], [g.x0, g.y1], [g.x1, g.y1]]) { const [u, v] = affApply(M, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); } };
  for (const id of ids) if (s.nodes[id]) eat(id, affMul(Ti, worldAff(s, s.nodes[id], false)));
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}
const liveCache = new WeakMap<Scene, Map<string, Box | null>>();
/** the grid of a layer that says box: "live" - it sits on what shows of its part(s); "body" - the standing character's size, where the body is now */
export function liveBox(s: Scene, target: Id, p: Modifier["p"]): Box | null {
  let m = liveCache.get(s); if (!m) liveCache.set(s, (m = new Map())); const key = target + "|" + String(p.box) + "|" + String(p.boxOwn ? "" : p.parts ?? ""); if (m.has(key)) return m.get(key)!;
  let b: Box | null; const kind = String(p.box);
  if (kind.startsWith("body:")) { const v = kind.slice(5).split(",").map(Number), r = rigOf(s.nodes[target])?.root, dx = r?.x ?? 0, dy = r?.y ?? 0; b = v.length === 4 && v.every(Number.isFinite) ? { x0: v[0] + dx, y0: v[1] + dy, x1: v[2] + dx, y1: v[3] + dy } : null; }
  else b = seenBox(s, [target, ...String(p.boxOwn ? "" : p.parts ?? "").split(",").filter((q) => q && s.nodes[q])], target);
  m.set(key, b); return b;
}

// ---------------- the bones through the whole animation ----------------
interface Fr { W: Aff; M: Map<string, Aff>; mir: boolean; view: number; pinned: string }
interface Track { rig: Rig["bones"]; raw: Fr[]; spr?: { key: string; fr: Fr[] } }
const FL: Aff = [-1, 0, 0, 1, 0, 0], tracks = new WeakMap<Anim, Map<Id, Track>>();
const frameOfRig = (r0: Rig, W: Aff): Fr => {      // each real bone as it is seen (a body turned left is drawn from its mirror twin)
  const rg = drawnRig(r0), { a, mirror } = viewSide(rg.view), tw = withPins(viewRig(rg), a), P = poseBones(tw, a), cp = mirror && twoAngles(rg) ? counterparts(rg) : null, M = new Map<string, Aff>();
  for (const [b, m] of P) M.set(cp?.get(b) ?? b, mirror ? affMul(FL, m) : m);
  return { W, M, mir: mirror, view: rg.view, pinned: Object.keys(rg.pins ?? {}).join(",") };
};
function trackOf(s: Scene, char: Id): Track {
  const A = s.anim!; let m = tracks.get(A); if (!m) tracks.set(A, (m = new Map())); const bones = rigOf(s.nodes[char])!.bones; let t = m.get(char); if (!t || t.rig !== bones) m.set(char, (t = { rig: bones, raw: [] })); return t;
}
const rigAt = (s: Scene, char: Id, k: number) => { const n = poseNode(s, s.nodes[char], k); return { n, r: { ...rigOf(n)!, sd: undefined } as Rig, W: n.parent ? affMul(worldAt(s, n.parent, k), affOf(n.t)) : affOf(n.t) }; };
function rawAt(s: Scene, char: Id, k: number): Fr { const t = trackOf(s, char); let f = t.raw[k]; if (!f) { const q = rigAt(s, char, k); t.raw[k] = f = frameOfRig(q.r, q.W); } return f; }
/** ✨ Smoother on the character: the spring follows the evened motion too */
const smooth = (s: Scene, char: Id): number => { const r = rigOf(s.nodes[char]); return r?.step ? 0 : r?.smooth?.motion ?? 0; };
function matAt(s: Scene, char: Id, bone: string, k: number, at: (k: number) => Fr): Aff {
  const F = at(k), m0 = F.M.get(bone) ?? [1, 0, 0, 1, 0, 0], M0 = affMul(F.W, m0), m = smooth(s, char); if (m <= 0.01) return M0;
  const R = Math.max(1, Math.round(1 + 4 * m)), sg = 0.6 + 2.2 * m, end = s.anim?.frames ?? 0, out = [...M0]; let W = 1;
  for (let i = 1; i <= R; i++) { if (k - i < 0 || k + i > end) break; const w = Math.exp(-(i * i) / (2 * sg * sg)); for (const g of [k - i, k + i]) { const G = at(g), q = G.M.get(bone); if (!q || G.mir !== F.mir) continue; const Q = affMul(G.W, q); for (let c = 0; c < 6; c++) out[c] += w * Q[c]; W += w; } }
  return out.map((v) => v / W) as Aff;
}
const jumped = (a: Fr, b: Fr) => a.mir !== b.mir || Math.abs(((b.view - a.view + 540) % 360 + 360) % 360 - 180) > 25;      // another drawn side: the picture changes, nothing was thrown about

// ---------------- the spring on bones ----------------
export interface BoneSpring { b: number; s: number; g?: number }      // bounciness, speed, gravity (0..100)
const strengthAt = (s: Scene, char: Id, r: Rig, bone: string, k: number): number => { const tr = s.anim?.tracks[char]?.["rig.sk." + bone]; return Math.max(0, Math.min(2, tr?.length ? Number(holdAt(tr, k)) : r.sk?.[bone] ?? 1)); };
/** 🎒 the items that dangle (core/items.ts): they hang from their grip and swing with the hand or the hip that carries them */
const dangles = (r: Rig) => r.parts.filter((p) => p.holds && (p.swing ?? 0) > 0);
/** 〰 the elastic limbs, by their upper bone: the hand (the foot) hangs on the shoulder (the hip) like on a rubber band */
const bands = (s: Scene, char: Id, r: Rig): string[] => Object.keys(r.el ?? {}).filter((b) => (r.el![b] ?? 0) > 0 || !!s.anim?.tracks[char]?.["rig.el." + b]?.some((k) => Number(k.v) > 0));
const endBone = (r: Rig, up: string): string | null => { const low = r.bones.find((b) => b.parent === up && (b.role === "forearm" || b.role === "shin")), e = low && r.bones.find((b) => b.parent === low.id && (b.role === "hand" || b.role === "foot")); return e?.id ?? null; };
const springs = (s: Scene, char: Id, r: Rig) => (!!r.spr && Object.keys(r.spr).length > 0) || dangles(r).length > 0 || bands(s, char, r).length > 0;
const boneRuns = new WeakMap<Anim, Map<string, { out: Map<string, number>[]; step: (k: number) => Map<string, number> }>>();
const soft = (v: number, lim: number) => lim * Math.tanh(v / lim);
/** how far each springing bone is behind (or past) its keys at frame k, in degrees on screen */
function boneLag(s: Scene, char: Id, f: number): Map<string, number> {
  const A = s.anim!, r = rigOf(s.nodes[char])!, spr = r.spr ?? {}, hung = dangles(r), key = char + "|" + JSON.stringify(spr) + (hung.length ? JSON.stringify(hung.map((p) => [p.node, p.swing, p.holds, r.it?.[p.node]])) : "") + (r.el ? "|" + JSON.stringify(r.el) : "") + "|" + freeSk(s, char, r) + "|" + smooth(s, char) + "|" + A.fps; let m = boneRuns.get(A); if (!m) boneRuns.set(A, (m = new Map()));
  let run = m.get(key); if (run && trackOf(s, char).rig !== r.bones) run = undefined;
  if (!run) { if (m.size > 12) m.clear(); const at = (k: number) => rawAt(s, char, k), fps = A.fps || 24, SUB = 4, dt = 1 / fps / SUB;
    const st = Object.keys(spr).filter((b) => r.bones.some((q) => q.id === b)).map((b) => { const B = r.bones.find((q) => q.id === b)!, len = B.rest[0]?.len ?? 40, ph = physOf({ ...latticeSpringOf("default"), bounce: spr[b].b, speed: spr[b].s, gravity: spr[b].g ?? 0 }); return { b, len, ph, P: [0, 0], V: [0, 0], T: [0, 0], H: [0, 0], dH: [0, 0], e: -1, F: null as Fr | null }; });
    const itAt = (id: Id, k: number) => { const tr = A.tracks[char]?.["rig.it." + id]; return Math.round(tr?.length ? Number(holdAt(tr, k)) : r.it?.[id] ?? 0); };
    for (const p of hung) st.push({ b: "~" + p.node, len: 0.16 * Math.max(60, ...r.bones.map((q) => (q.rest[0]?.len ?? 0) * 3)), ph: physOf({ ...latticeSpringOf("default"), bounce: 72, speed: 26, gravity: 0 }), P: [0, 0], V: [0, 0], T: [0, 0], H: [0, 0], dH: [0, 0], e: -1, F: null });
    const hangs = (q: (typeof st)[number], k: number): Aff => { const p = hung.find((z) => "~" + z.node === q.b)!, i = itAt(p.node, k), h = p.holds![Math.max(0, Math.min(p.holds!.length - 1, i))], M = affMul(matAt(s, char, h.bone, k, at), h.bind), G = affApply(M, h.g[0], h.g[1]), W = at(k).W, l = Math.hypot(W[2], W[3]) || 1, dn = h.level ? [W[2] / l, W[3] / l] : (() => { const m = Math.hypot(M[2], M[3]) || 1; return [M[2] / m, M[3] / m]; })(); return [dn[0] * l, dn[1] * l, 0, 0, G[0], G[1]]; };
    const elAt = (b: string, k: number) => { const tr = A.tracks[char]?.["rig.el." + b]; return Math.max(0, Math.min(2, tr?.length ? Number(holdAt(tr, k)) : r.el?.[b] ?? 0)); }, rub = bands(s, char, r).map((b) => ({ b, end: endBone(r, b) })).filter((q) => q.end); for (const q of rub) st.push({ b: "=" + q.b, len: 1, ph: physOf({ ...latticeSpringOf("default"), bounce: 66, speed: 42, gravity: 0 }), P: [0, 0], V: [0, 0], T: [0, 0], H: [0, 0], dH: [0, 0], e: -1, F: null });
    const span = (q: (typeof st)[number], k: number): Aff => { const b = q.b.slice(1), U = matAt(s, char, b, k, at), E = matAt(s, char, rub.find((z) => z.b === b)!.end!, k, at); return [E[4] - U[4], E[5] - U[5], 0, 0, U[4], U[5]]; };
    const last = new Map<string, number>();
    const out: Map<string, number>[] = [];
    run = { out, step: (k) => { const res = new Map<string, number>(), F = at(k);
      for (const q of st) { const it = q.b[0] === "~", el = q.b[0] === "=", mat = (z: number) => (it ? hangs(q, z) : el ? span(q, z) : matAt(s, char, q.b, z, at)), M = mat(k), T = [M[0] * q.len, M[1] * q.len], H = [M[4], M[5]], want = it ? hung.find((z) => "~" + z.node === q.b)!.swing! : el ? elAt(q.b.slice(1), k) : strengthAt(s, char, r, q.b, k), place = it ? itAt(q.b.slice(1), k) : 0, first = !q.F || (it && last.get(q.b) !== place); if (it) last.set(q.b, place);
        if (first || (q.e <= 0 && want <= 0)) { const N = mat(Math.min(k + 1, Math.max(k, A.frames))); q.P = [...T]; q.V = [(N[0] * q.len - T[0]) * fps, (N[1] * q.len - T[1]) * fps]; q.dH = [N[4] - H[0], N[5] - H[1]]; q.e = first ? want : 0; }
        else { const j = jumped(q.F!, F); if (j) { q.P = [q.P[0] + T[0] - q.T[0], q.P[1] + T[1] - q.T[1]]; q.dH = [0, 0]; }
          const T0 = j ? T : q.T, dH = j ? [0, 0] : [H[0] - q.H[0], H[1] - q.H[1]], a = [(dH[0] - q.dH[0]) * fps, (dH[1] - q.dH[1]) * fps], w2 = q.ph.w * q.ph.w, c = 2 * q.ph.z * q.ph.w; q.dH = dH;
          for (let i = 1; i <= SUB; i++) for (const x of [0, 1]) { const t = T0[x] + ((T[x] - T0[x]) * i) / SUB; q.V[x] += (-w2 * (q.P[x] - t) - c * q.V[x] + (x ? q.ph.g * q.len * 0.4 : 0)) * dt - (0.3 * a[x]) / SUB; q.P[x] += q.V[x] * dt; }
          const L = Math.hypot(q.P[0], q.P[1]) || 1, l = Math.hypot(T[0], T[1]), kk = el ? Math.max(0.55 * l, Math.min(2 * l, L)) / L : (L + (l - L) * 0.25) / L; q.P = [q.P[0] * kk, q.P[1] * kk];
          q.e += Math.max(-0.2, Math.min(0.2, want - q.e)); }
        q.T = T; q.H = H; q.F = F; if (el) { const l = Math.hypot(T[0], T[1]) || 1, k1 = Math.hypot(q.P[0], q.P[1]) / l; res.set(q.b, Math.max(0.55, Math.min(2, 1 + (k1 - 1) * q.e * 1.4))); res.set("@" + q.b.slice(1), soft(Math.atan2(T[0] * q.P[1] - T[1] * q.P[0], Math.max(T[0] * q.P[0] + T[1] * q.P[1], 0.2 * l * l)) * R2D, 40) * Math.min(1, q.e)); continue; } const cr = T[0] * q.P[1] - T[1] * q.P[0], dot = T[0] * q.P[0] + T[1] * q.P[1], lo = (0.45 * q.len) ** 2;      // pointing at the camera the angle means little: it is held back
        res.set(q.b, soft(Math.atan2(cr, Math.max(dot, lo)) * R2D, 45) * q.e); }
      return res; } }; m.set(key, run); }
  const n = Math.max(0, Math.ceil(f)); for (let k = run.out.length; k <= n; k++) run.out[k] = run.step(k);
  const i0 = Math.floor(f), u = f - i0, a = run.out[i0]; if (u < 1e-6) return a; const b = run.out[n]; return new Map([...a].map(([q, v]) => [q, v + ((b.get(q) ?? v) - v) * u]));
}
/** the bones' own extra turn at frame f (rig.sd), from what each is behind: a bone goes along with the bone it hangs on */
function lagToTurn(r: Rig, F: Fr, lag: Map<string, number>): Record<string, number> {
  const up = new Map(r.bones.map((b) => [b.id, b.parent])), pin = new Set<string>(), sd: Record<string, number> = {}; if (r.pins) for (const e of Object.keys(r.pins)) { pin.add(e); for (const q of ikChain(r, e) ?? []) pin.add(q); }      // a locked hand or foot stays where it is
  const tot = (b: string | null | undefined, d = 0): number => { for (; b && d < 99; b = up.get(b), d++) if (lag.has(b) && !pin.has(b)) return lag.get(b)!; return 0; }, det = F.W[0] * F.W[3] - F.W[1] * F.W[2] < 0 ? -1 : 1, sg = det * (F.mir && !twoAngles(r) ? -1 : 1);
  for (const [b, v] of lag) if (b[0] === "~") { if (Math.abs(v) > 1e-3) sd[b] = Math.round(v * det * 1e3) / 1e3; } else if (b[0] === "=") { if (Math.abs(v - 1) > 1e-3 && !pin.has(b.slice(1))) sd[b] = Math.round(v * 1e4) / 1e4; } else if (b[0] === "@") { const u = b.slice(1); if (Math.abs(v) > 1e-3 && !pin.has(u)) sd[u] = Math.round(((sd[u] ?? 0) + v * sg) * 1e4) / 1e4; } else if (!pin.has(b)) { const d = (v - tot(up.get(b))) * sg; if (Math.abs(d) > 1e-4) sd[b] = Math.round(d * 1e4) / 1e4; } return sd;
}
/** the characters' springs at frame f on their rigs (before they are posed); a rig without springs loses the old turn */
export function springRigs(s: Scene, f: number): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id in s.nodes) { const r = rigOf(s.nodes[id]); if (!r) continue; if (r.mc && !s.anim?.mclips?.some((c) => c.char === id)) { const { mc: _m, ...q } = r; void _m; nodes ??= { ...s.nodes }; nodes[id] = { ...s.nodes[id], extra: { ...(s.nodes[id].extra as object), rig: q } } as SceneNode; }
    if (!r.sd && !springs(s, id, r)) continue; let sd: Record<string, number> | undefined;
    if (s.anim && springs(s, id, r)) { const step = r.step && r.step > 1 ? r.step : 1, g = Math.max(0, step > 1 ? Math.floor(f / step + 1e-6) * step : f), o = lagToTurn(r, rawAt(s, id, Math.floor(g)), boneLag(s, id, g)); if (Object.keys(o).length) sd = o; }
    if (JSON.stringify(sd) === JSON.stringify(r.sd)) continue; nodes ??= { ...s.nodes }; const { sd: _o, ...rest } = rigOf(nodes[id])!; void _o; nodes[id] = { ...nodes[id], extra: { ...(nodes[id].extra as object), rig: sd ? { ...rest, sd } : rest } } as SceneNode; }
  return nodes ? { ...s, nodes } : s;
}
/** the bones with their springs at frame k (hair on a head that itself springs) */
function sprungAt(s: Scene, char: Id, k: number): Fr {
  const r = rigOf(s.nodes[char])!; if (!springs(s, char, r)) return rawAt(s, char, k); const t = trackOf(s, char), key = JSON.stringify(r.spr) + freeSk(s, char, r); if (t.spr?.key !== key) t.spr = { key, fr: [] };
  return (t.spr.fr[k] ??= (() => { const q = rigAt(s, char, k), F = rawAt(s, char, k); return frameOfRig({ ...q.r, sd: lagToTurn(q.r, F, boneLag(s, char, k)) }, q.W); })());
}

// ---------------- hair and clothes: a grid held where they are fixed ----------------
export const SWN = 5, SWM = 7;      // the swing's own grid (the layer's grid is for bending by hand)
type Hold = "hair" | "legs" | "hem" | "top";
/** 0 = held, 1 = free, for the points of an nx x ny grid over B (in the part's own space), at what shows now */
export function holdWeights(s: Scene, target: Id, hold: Hold, B: Box, nx = SWN, ny = SWM): number[] {
  const ch = charOf(s, target), r = rigOf(ch ?? undefined), out: number[] = [], T = s.nodes[target], Ti = affInv(worldAff(s, T, false)), grid = (w: (x: number, y: number, v: number) => number) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = j / (ny - 1); out.push(Math.max(0, Math.min(1, w(B.x0 + ((B.x1 - B.x0) * i) / (nx - 1), B.y0 + (B.y1 - B.y0) * v, v)))); } return out; };
  if (ch && r && hold === "hair") {
    const heads = r.parts.filter((p) => r.bones.find((b) => b.id === p.bone)?.role === "head" && !HAIR.test(s.nodes[p.node]?.name ?? "")).map((p) => p.node), E = heads.length ? seenBox(s, heads, target, new RegExp(HAIR.source + "|hat|cap|beard", "i")) : null;
    if (E) { const cx = (E.x0 + E.x1) / 2, cy = (E.y0 + E.y1) / 2, rx = (E.x1 - E.x0) / 2, ry = (E.y1 - E.y0) / 2, ro = (x: number, y: number) => Math.hypot((x - cx) / rx, (y < cy ? 0.75 : 1) * (y - cy) / ry), far = Math.max(ro(cx, B.y1), ro(B.x0, Math.max(cy, B.y0)), ro(B.x1, Math.max(cy, B.y0))), a0 = 1.12, amp = Math.max(0.12, Math.min(1, (far - a0) / 0.6)); return grid((x, y) => { const u = Math.max(0, (ro(x, y) - a0) / Math.max(0.35, far - a0)); return u * (2 - Math.min(1, u)) * amp; }); }
  }
  if (ch && r && hold === "legs") {
    const F = drawnRig(r), { a, mirror } = viewSide(F.view), P = poseBones(withPins(viewRig(F), a), a), C = affMul(Ti, worldAff(s, ch, false)), hs = r.bones.filter((b) => b.role === "thigh").map((b) => P.get(b.id)).filter((m): m is Aff => !!m).map((m) => affApply(C, mirror ? -m[4] : m[4], m[5])[1]);
    if (hs.length) { const y0 = hs.reduce((x, y) => x + y, 0) / hs.length, d = Math.max(1, B.y1 - y0), amp = Math.min(1, d / Math.max(1, 0.35 * (B.y1 - B.y0))); return grid((_x, y) => { const u = Math.max(0, (y - y0) / d); return u * (0.35 + 0.65 * u) * amp; }); }
  }
  if (hold === "hem") return grid((_x, _y, v) => (Math.max(0, v - 0.6) / 0.4) ** 1.3 * 0.6);
  return grid((_x, _y, v) => v);
}
const nums = (v: unknown, n: number): number[] | null => { const l = String(v ?? "").split(",").map(Number); return l.length === n && l.every(Number.isFinite) ? l : null; };
const swayRuns = new WeakMap<Anim, Map<string, { out: Float32Array[]; step: (k: number) => Float32Array }>>();
const sprOnAt = (s: Scene, m: Modifier, k: number) => { const tr = s.anim?.tracks[MODK + m.id]?.["p.sprOn"], v = tr?.length ? holdAt(tr, k) : m.p.sprOn; return v === true || v === 1 || v === "1" ? 1 : 0; };
/** the swing of a held part at frame f, as one more lattice over its box B (null = none now) */
export function swayPts(s: Scene, m: Modifier, B: Box, f: number, fps: number): FfdPart | null {
  const A = s.anim, target = m.targets[0], ch = charOf(s, target), part = partOf(s, target), r = rigOf(ch ?? undefined), bone = r && part ? r.parts.find((p) => p.node === part.id)?.bone : undefined; if (!A || !ch || !r || !bone) return null;
  const ref = nums(m.p.sprRef, 4), C = nums(m.p.sprC, 6) as Aff | null, w0 = nums(m.p.sprW, SWN * SWM), k0 = num(m.p.sprK, 1); if (!ref || !C || !w0 || !k0) return null;
  const set = { ...latticeSpringOf(String(m.p.sprPreset ?? "default")), ...(m.p.sprB !== undefined ? { bounce: num(m.p.sprB, 50) } : {}), ...(m.p.sprS !== undefined ? { speed: num(m.p.sprS, 50) } : {}), ...(m.p.sprG !== undefined ? { gravity: num(m.p.sprG, 0) } : {}) }, n = SWN * SWM;
  const key = [m.id, m.p.sprPreset, set.bounce, set.speed, set.gravity, A.tracks[MODK + m.id]?.["p.sprOn"]?.length ? "k" : m.p.sprOn, m.p.sprRef, m.p.sprC, m.p.sprW, fps, ch.id, JSON.stringify(r.spr ?? 0) + freeSk(s, ch.id, r), smooth(s, ch.id)].join("|"); let mm = swayRuns.get(A); if (!mm) swayRuns.set(A, (mm = new Map())); let run = mm.get(key);
  if (!run) { if (mm.size > 40) mm.clear(); const ph = physOf(set), SUB = 4, dt = 1 / fps / SUB, at = (k: number) => sprungAt(s, ch.id, k), O = new Float64Array(n * 2), V = new Float64Array(n * 2), hh = Math.hypot(ref[2] - ref[0], ref[3] - ref[1]); let last: Aff | null = null, Fl: Fr | null = null, e = -1;
    const X = Array.from({ length: n }, (_, q) => affApply(C, ref[0] + ((q % SWN) / (SWN - 1)) * (ref[2] - ref[0]), ref[1] + (Math.floor(q / SWN) / (SWM - 1)) * (ref[3] - ref[1])));
    run = { out: [], step: (k) => { const F = at(k), M = matAt(s, ch.id, bone, k, at), on = sprOnAt(s, m, k), sc = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
      if (!last || (e <= 0 && !on)) { const N = matAt(s, ch.id, bone, Math.min(k + 1, Math.max(k, A.frames)), at); O.fill(0); for (let q = 0; q < n; q++) { const a = affApply(M, X[q][0], X[q][1]), b = affApply(N, X[q][0], X[q][1]); V[q * 2] = (b[0] - a[0]) * fps; V[q * 2 + 1] = (b[1] - a[1]) * fps; } e = last ? 0 : on; }
      else { const j = jumped(Fl!, F), dv = ((F.view - Fl!.view + 540) % 360 + 360) % 360 - 180, spin = m.p.sprHold === "hair" ? -Math.cos((F.view * Math.PI) / 180) * 0.4 * hh * sc * Math.sign(F.W[0] || 1) * ((Math.max(-25, Math.min(25, dv)) * Math.PI) / 180) : 0;      // the head turns round: the hair behind it is carried round and trails
        for (let q = 0; q < n; q++) { const a = w0[q]; if (a <= 1e-6) { O[q * 2] = O[q * 2 + 1] = 0; continue; } const p0 = affApply(last, X[q][0], X[q][1]), p1 = affApply(M, X[q][0], X[q][1]), d = [(j ? 0 : p1[0] - p0[0]) + spin * a, j ? 0 : p1[1] - p0[1]], w = ph.w * (1 + 1.2 * (1 - a)), c = 2 * ph.z * w, g = ph.g * hh * sc * a * 0.1;
          for (let i = 0; i < SUB; i++) for (const x of [0, 1]) { const v = q * 2 + x; O[v] -= d[x] / SUB; V[v] += (-w * w * O[v] - c * V[v] + (x ? g : 0)) * dt; O[v] += V[v] * dt; } }
        e += Math.max(-0.2, Math.min(0.2, on - e)); }
      last = M; Fl = F; const o = new Float32Array(n * 2); for (let q = 0; q < n * 2; q++) o[q] = O[q] * e; return o; } }; mm.set(key, run); }
  const N = Math.max(0, Math.ceil(f)), i0 = Math.max(0, Math.floor(f)), u = f - i0; for (let k = run.out.length; k <= N; k++) run.out[k] = run.step(k); const a = run.out[i0], b = run.out[N];
  const Wi = affInv(worldAff(s, s.nodes[target], false)), w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, W1 = holdWeights(s, target, String(m.p.sprHold) as Hold, B), pts: number[] = new Array(n * 2), keep = /jelly|rubbery|wispy/.test(String(m.p.sprPreset ?? "")) ? 1 : 0.35, lim = 0.3 * Math.hypot(w, h); let any = false;
  const top = m.p.sprHold === "hair" ? 0.3 : 0;
  for (let q = 0; q < n; q++) { const ox = a[q * 2] + (b[q * 2] - a[q * 2]) * u, oy = a[q * 2 + 1] + (b[q * 2 + 1] - a[q * 2 + 1]) * u; let x = (Wi[0] * ox + Wi[2] * oy) * k0 * W1[q], y = (Wi[1] * ox + Wi[3] * oy) * k0 * W1[q];
    const rx = (((q % SWN) / (SWN - 1)) - 0.5) * w * 0.5, ry = (Math.floor(q / SWN) / (SWM - 1) - top) * h, rl = Math.hypot(rx, ry) || 1, al = (x * rx + y * ry) / rl; x -= (1 - keep) * al * (rx / rl); y -= (1 - keep) * al * (ry / rl);      // cloth and hair swing, they hardly get longer
    const l = Math.hypot(x, y); if (l > 1e-6) { const kk = (lim * Math.tanh(l / lim)) / l; x *= kk; y *= kk; } pts[q * 2] = x / w; pts[q * 2 + 1] = y / h; if (Math.abs(pts[q * 2]) > 1e-6 || Math.abs(pts[q * 2 + 1]) > 1e-6) any = true; }
  return any ? { nx: SWN, ny: SWM, m: "smooth", pts } : null;
}

// ---------------- what can spring on a character, and putting it on ----------------
export interface SprItem { id: string; label: string; kind: "bone" | "grid"; grp: "hair" | "clothes" | "arms" | "head" | "body" | "legs"; bones?: string[]; target?: Id; set?: Id[]; hold?: Hold; parts: Id[] }
const nameOf = (s: Scene, id: Id) => s.nodes[id]?.name ?? "";
/** the pieces of hair of a character: its own hair part and the hair drawn in the head (at some angles it is there) */
export function hairOf(s: Scene, char: Id): Id[] {
  const r = rigOf(s.nodes[char]); if (!r) return []; const own = r.parts.filter((p) => HAIR.test(nameOf(s, p.node)) && r.bones.find((b) => b.id === p.bone)?.role === "head").map((p) => p.node), out: Id[] = [...own];
  const walk = (id: Id) => { const n = s.nodes[id]; if (!n) return; if (HAIR.test(n.name) && !/brow/i.test(n.name)) { if (!own.length || /hair_back|back hair|ponytail|braid/i.test(n.name)) out.push(id); return; } if (n.kind === "group") n.children.forEach(walk); };
  for (const p of r.parts) if (!own.includes(p.node) && r.bones.find((b) => b.id === p.bone)?.role === "head") walk(p.node); return out;
}
/** the cloth's hidden skin bends with it (no bare skin beside a dress) */
const under = (s: Scene, char: Id, part: Id): Id[] => { const r = rigOf(s.nodes[char])!, p = r.parts.find((q) => q.node === part); return p?.bone === "chest" ? r.parts.filter((q) => q.node !== part && /^torso$/i.test(nameOf(s, q.node)) && q.bone === "chest").map((q) => q.node) : []; };
const ARM = { upperArm: 1, forearm: 1, hand: 1 } as Record<string, number>, LEG = { thigh: 1, shin: 1, foot: 1 } as Record<string, number>;
export function springItems(s: Scene, char: Id): SprItem[] {
  const r = rigOf(s.nodes[char]); if (!r) return []; const role = new Map(r.bones.map((b) => [b.id, b.role])), out: SprItem[] = [], hair = hairOf(s, char), own = new Set(hair);
  if (hair.length) out.push({ id: "hair", label: "Hair", kind: "grid", grp: "hair", target: hair[0], set: hair.slice(1), hold: "hair", parts: hair });
  for (const p of r.parts) { if (own.has(p.node)) continue; const nm = nameOf(s, p.node), rl = role.get(p.bone) ?? ""; if (rl in ARM || rl in LEG || rl === "head" || rl === "neck") continue;
    const legs = !!p.skin?.bones.some((b) => role.get(b) === "thigh") || (p as { cover?: string }).cover === "legs"; if (legs) out.push({ id: "g:" + p.node, label: /outer|coat/i.test(nm) ? "Coat" : nm === "hips" ? "Skirt" : nm[0]?.toUpperCase() + nm.slice(1), kind: "grid", grp: "clothes", target: p.node, set: /^outer/i.test(nm) ? r.parts.filter((q) => q !== p && /^outer/i.test(nameOf(s, q.node))).map((q) => q.node) : under(s, char, p.node), hold: "legs", parts: /^outer/i.test(nm) ? [p.node, ...r.parts.filter((q) => q !== p && /^outer/i.test(nameOf(s, q.node))).map((q) => q.node)] : [p.node] });      // (a long coat is one piece, drawn as two)
    else if (!(/^outer/i.test(nm) && r.parts.some((q) => q !== p && /^outer/i.test(nameOf(s, q.node)))) && /^(outer|jacket|coat|cardigan|cape|scarf|hoodie|vest)/i.test(nm)) out.push({ id: "g:" + p.node, label: /cape|scarf/i.test(nm) ? nm : "Jacket", kind: "grid", grp: "clothes", target: p.node, set: [], hold: /cape|scarf/i.test(nm) ? "top" : "hem", parts: [p.node] }); }
  const by = (f: (b: Rig["bones"][number]) => boolean) => r.bones.filter(f).map((b) => b.id), on = (bs: string[]) => r.parts.filter((p) => bs.includes(p.bone) && !own.has(p.node) && !out.some((q) => q.parts.includes(p.node))).map((p) => p.node), add = (id: string, label: string, grp: SprItem["grp"], bones: string[]) => { if (bones.length) out.push({ id, label, kind: "bone", grp, bones, parts: on(bones) }); };
  for (const [sd, nm] of [["R", "Right"], ["L", "Left"]] as const) add("arm" + sd, nm + " arm", "arms", by((b) => b.side === sd && b.role in ARM));
  add("head", "Head", "head", by((b) => b.role === "head" || b.role === "neck")); add("body", "Body", "body", by((b) => b.role === "spine" || b.role === "chest"));
  for (const [sd, nm] of [["R", "Right"], ["L", "Left"]] as const) add("leg" + sd, nm + " leg", "legs", by((b) => b.side === sd && b.role in LEG && b.role !== "foot"));
  return out;
}
/** the item a picked node belongs to; a hand alone is the hand; any other piece (a single shape, a shirt) hangs from its top */
export function itemFor(s: Scene, char: Id, id: Id): SprItem | null {
  const L = springItems(s, char), up: Id[] = []; for (let n: SceneNode | undefined = s.nodes[id]; n && n.id !== char; n = n.parent ? s.nodes[n.parent] : undefined) up.push(n.id); if (!up.length) return null;
  const hit = up.map((u) => L.find((q) => q.kind === "grid" && q.parts.includes(u))).find(Boolean); if (hit) return hit;
  const part = up[up.length - 1], r = rigOf(s.nodes[char])!, b = r.bones.find((q) => q.id === r.parts.find((p) => p.node === part)?.bone); if (!b) return null;
  if (id !== part && s.nodes[id]?.kind === "shape") return { id: "g:" + id, label: nameOf(s, id), kind: "grid", grp: "clothes", target: id, set: [], hold: "top", parts: [id] };
  if (b.role === "hand") return { id: "b:" + b.id, label: b.side === "R" ? "Right hand" : "Left hand", kind: "bone", grp: "arms", bones: [b.id], parts: [part] };
  if (b.role === "foot") return { id: "b:" + b.id, label: b.side === "R" ? "Right foot" : "Left foot", kind: "bone", grp: "legs", bones: [b.id], parts: [part] };
  return L.find((q) => q.kind === "bone" && q.bones!.includes(b.id)) ?? null;
}
export interface SprSet { preset: string; b: number; s: number; k: number }
export const SPR_LOOKS: { id: string; name: string; note: string; b: number; s: number; k: number }[] = [
  { id: "default", name: "Natural", note: "a natural follow-through", b: 50, s: 45, k: 1 }, { id: "light", name: "Light", note: "quick and light, flutters", b: 60, s: 70, k: 0.9 }, { id: "heavy", name: "Heavy", note: "slow, it lags far behind", b: 30, s: 26, k: 1.1 },
  { id: "bouncy", name: "Bouncy", note: "swings back and forth several times", b: 85, s: 50, k: 1 }, { id: "stiff", name: "Stiff", note: "a small, short follow-through", b: 15, s: 80, k: 0.8 } ];
const AMT: Record<SprItem["grp"], number> = { hair: 1, clothes: 1, arms: 0.8, head: 0.5, body: 0.35, legs: 0.6 };      // the whole body: the body itself and the head move a little, what hangs on them more
export const modOf = (s: Scene, it: SprItem): Modifier | undefined => (it.kind === "grid" ? (s.mods ?? []).find((m) => m.type === "ffd" && m.targets[0] === it.target && !!m.p.sprHold) : undefined);
/** the item's spring at frame f: null = it has none */
export function stateOf(s: Scene, char: Id, it: SprItem, f: number): (SprSet & { on: boolean; keys: number[] }) | null {
  if (it.kind === "grid") { const m = modOf(s, it); if (!m) return null; return { preset: String(m.p.sprLook ?? "default"), b: num(m.p.sprB, 50), s: num(m.p.sprS, 50), k: num(m.p.sprK, 1), on: !!sprOnAt(s, m, f), keys: (s.anim?.tracks[MODK + m.id]?.["p.sprOn"] ?? []).map((k) => k.f) }; }
  const r = rigOf(s.nodes[char]), b = it.bones!.find((q) => r?.spr?.[q]); if (!r || !b) return null; const q = r.spr![b], k = strengthAt(s, char, r, b, f), tr = s.anim?.tracks[char]?.["rig.sk." + b] ?? [];
  return { preset: r.sprLook?.[b] ?? "default", b: q.b, s: q.s, k: Math.max(k, ...tr.map((x) => Number(x.v))), on: k > 0, keys: tr.map((x) => x.f) };
}
const r2 = (v: number) => Math.round(v * 1e3) / 1e3;
const firstKey = (s: Scene, id: Id | string, p: string, f: number, was: number | string, v: number | string): Scene => { const has = !!s.anim?.tracks[id]?.[p]?.length; if (f <= 0 && !has) return s; let o = s; if (!has) o = setKey(o, id, p, 0, was, true); return setKey(o, id, p, f, v, true); };
/** a spring on these items from frame f on (what an item has of its own stays, only its settings change) */
export function putSpring(s0: Scene, char: Id, items: SprItem[], v: SprSet, f: number, whole = false): Scene {
  let s = s0; if (!s.anim) return s0;
  for (const it of items) { const k = r2(v.k * (whole ? AMT[it.grp] : 1)), had = stateOf(s, char, it, f);
    if (it.kind === "bone") { const n = it.bones!.length, spr = Object.fromEntries(it.bones!.map((b, i) => [b, { b: v.b, s: Math.max(1, Math.round(v.s * (n > 1 ? 1.15 - (0.3 * i) / (n - 1) : 1))) }]));      // the tip follows later than the root
      s = setRig(s, char, (r) => ({ ...r, spr: { ...(r.spr ?? {}), ...spr }, sprLook: { ...(r.sprLook ?? {}), ...Object.fromEntries(it.bones!.map((b) => [b, v.preset])) }, sk: { ...(r.sk ?? {}), ...Object.fromEntries(it.bones!.map((b) => [b, k])) } }));
      for (const b of it.bones!) { const p = "rig.sk." + b; if (had) { const tr = s.anim!.tracks[char]?.[p]; if (tr?.length) s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [char]: { ...s.anim!.tracks[char], [p]: tr.map((q) => (Number(q.v) > 0 ? { ...q, v: k } : q)) } } } }; if (!had.on) s = firstKey(s, char, p, f, 0, k); } else s = firstKey(s, char, p, f, 0, k); }
      continue; }
    const P = { sprLook: v.preset, sprPreset: v.preset === "stiff" ? "stiff" : v.preset === "bouncy" ? "bouncy" : v.preset === "heavy" ? "heavy" : v.preset === "light" ? "light" : "default", sprB: v.b, sprS: v.s, sprG: v.preset === "heavy" ? 12 : 0, sprK: k } as Partial<Modifier["p"]>, m = modOf(s, it);
    if (m) { s = { ...s, mods: s.mods!.map((q) => (q.id === m.id ? { ...q, p: { ...q.p, ...P } as Modifier["p"] } : q)) }; if (!had!.on) s = firstKey(s, MODK + m.id, "p.sprOn", f, 0, 1); continue; }
    const set = (it.set ?? []).filter((q) => s.nodes[q]), B = seenBox(s, [it.target!, ...(it.grp === "hair" ? set : [])], it.target!) ?? seenBox({ ...s }, it.parts, it.target!); if (!B) continue; const part = partOf(s, it.target!), r = rigOf(s.nodes[char])!, bone = r.parts.find((p) => p.node === part?.id)?.bone, F = bone ? sprungAt(s, char, Math.max(0, Math.round(f))) : null; if (!F || !bone) continue;
    const C = affMul(affInv(affMul(F.W, F.M.get(bone)!)), worldAff(s, s.nodes[it.target!], false)), a = addFfdLayer(s, it.target!, "🌀 " + it.label, { ...P, box: "live", parts: set.join(","), ...(it.grp === "hair" ? { set: "Hair" } : { boxOwn: true }), nx: 5, ny: 5, sprOn: true, sprHold: it.hold!, sprRef: [B.x0, B.y0, B.x1, B.y1].map(r2).join(","), sprC: C.map((q) => Math.round(q * 1e5) / 1e5).join(","), sprW: holdWeights(s, it.target!, it.hold!, B).map(r2).join(",") } as Partial<Modifier["p"]>);
    s = f > 0 ? firstKey(a.scene, MODK + a.id, "p.sprOn", f, 0, 1) : a.scene; }
  return s;
}
/** from frame f on without it (the frames before keep it) */
export function stopSpring(s0: Scene, char: Id, items: SprItem[], f: number): Scene {
  let s = s0; for (const it of items) { const st = stateOf(s, char, it, f); if (!st) continue; if (f <= 0) { s = dropSpring(s, char, [it]); continue; }
    if (it.kind === "grid") { const m = modOf(s, it)!; s = firstKey(s, MODK + m.id, "p.sprOn", f, 1, 0); } else for (const b of it.bones!) s = firstKey(s, char, "rig.sk." + b, f, st.k, 0); }
  return s;
}
/** taken off everywhere */
export function dropSpring(s0: Scene, char: Id, items: SprItem[]): Scene {
  let s = s0; for (const it of items) { if (it.kind === "grid") { const m = modOf(s, it); if (!m) continue; const own = String(m.p.keys ?? "").length > 4; if (own) { const { sprHold: _h, sprLook: _l, sprRef: _r, sprC: _c, sprW: _w, ...p } = m.p as Record<string, unknown>; void _h; void _l; void _r; void _c; void _w; s = { ...s, mods: s.mods!.map((q) => (q.id === m.id ? { ...q, p: { ...p, sprOn: false } as Modifier["p"] } : q)) }; } else s = { ...s, mods: s.mods!.filter((q) => q.id !== m.id) }; if (s.anim?.tracks[MODK + m.id]) { const T = { ...s.anim.tracks }, { "p.sprOn": _o, ...left } = T[MODK + m.id]; void _o; if (Object.keys(left).length && own) T[MODK + m.id] = left; else delete T[MODK + m.id]; s = { ...s, anim: { ...s.anim, tracks: T } }; } continue; }
    const bs = new Set(it.bones!), cut = <T,>(o: Record<string, T> | undefined) => { if (!o) return undefined; const q = Object.fromEntries(Object.entries(o).filter(([k]) => !bs.has(k))); return Object.keys(q).length ? q : undefined; };
    s = setRig(s, char, (r) => ({ ...r, spr: cut(r.spr), sk: cut(r.sk), sprLook: cut(r.sprLook) })); const T = s.anim?.tracks[char]; if (T) { const t = Object.fromEntries(Object.entries(T).filter(([k]) => !(k.startsWith("rig.sk.") && bs.has(k.slice(7))))); s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [char]: t } } }; } }
  return s;
}

// ---------------- FFD on the body or on parts ----------------
/** the pieces a grid on this node bends with it: hair = all of it, wherever it is drawn at this angle; a dress = the skin under it */
export function gridSet(s: Scene, id: Id): Id[] { const ch = charOf(s, id); if (!ch || ch.id === id) return []; const hair = hairOf(s, ch.id); return hair[0] === id ? hair.slice(1) : under(s, ch.id, id); }
/** where a grid goes on a character or a part of it now (null = not of a character) */
export function gridNow(s: Scene, id: Id): Box | null {
  const ch = charOf(s, id); if (!ch) return null; if (ch.id === id) { const B = seenBox(s, [id]), pd = B ? 0.03 * (B.x1 - B.x0) : 0; return B ? { x0: B.x0 - pd, y0: B.y0 - pd, x1: B.x1 + pd, y1: B.y1 + pd } : null; }
  const hair = hairOf(s, ch.id); return seenBox(s, hair[0] === id ? hair : [id], id);
}
/** a new layer for bending by hand: on the whole character, or on one part / several parts together */
export function putFfd(s: Scene, char: Id, parts: Id[] | null): { scene: Scene; id: string; target: Id } | null {
  if (!parts) return { ...addFfdLayer(s, char, "FFD whole body"), target: char };
  let L = [...new Set(parts)].filter((p) => s.nodes[p]); if (!L.length) return null; const hair = hairOf(s, char); if (L.some((p) => hair.includes(p))) L = [...(hair.length ? [hair[0]] : []), ...L.filter((p) => !hair.includes(p))]; const target = L[0];
  if (L.length === 1) return { ...addFfdLayer(s, target, "FFD " + (hair.includes(target) ? "Hair" : nameOf(s, target)), boxFor(s, target)), target };
  const set = [...(hair[0] === target ? hair.slice(1) : []), ...L.slice(1)], name = L.map((q) => (q === hair[0] ? "Hair" : nameOf(s, q))).join(" + ").slice(0, 40); return { ...addFfdLayer(s, target, "FFD " + name, { box: "live", parts: set.join(","), set: name, boxOwn: false } as Partial<Modifier["p"]>), target };
}
