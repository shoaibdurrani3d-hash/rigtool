// 3D-L (owner 2026-12-13: "rig has to work with all kind of bone structure, like in cartoon animator a biped work with from stickman
// style cartoon to full body with shoulders"): the motion library and Import 3D Motion are written for 16 standard joints (STD: hips,
// chest, neck, head, both arms upper / fore / hand, both legs thigh / shin / foot). Any biped skeleton is mapped onto them, as Cartoon
// Animator's bone mapping does for free-bone characters:
//   - found automatically by the bones' roles (hips = root, upper arm, forearm...), their L / R side, their names (Bip01 R Clavicle,
//     LeftUpLeg, arm_r...) and the shape of the tree (the bone the arms hang from = the chest); the owner can change any slot (rig.libMap);
//   - a slot with no bone just does not move (a stickman without hands / feet / neck) - its turn goes to the next bone down (no chest:
//     the arms and the head take the spine's bend, no neck: the head takes it, a one-bone leg: the foot hangs from the thigh);
//   - extra bones BETWEEN mapped ones: centre bones (a spine of 3 bones, 2 neck bones) share the bend by their length; shoulders / clavicles
//     (between the chest and an upper arm) stay at rest, the arm turns from them; bones past the ends (toes, fingers, tails, hair)
//     keep the character's own pose.
// The motion code works on an ALIAS of the rig (the mapped bones renamed to the standard ids, every other bone prefixed "x:") and the
// result is renamed back (toReal), so the same math runs on every skeleton.
import { restAt, type Bone, type Rig, type Role, type Side } from "./rig";

export const STD = ["hips", "chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL"];
// 3D-2: two optional toe slots (Toe Roll bends them; library poses leave them alone)
export const TOES = ["toeR", "toeL"];
export const STD_PARENT: Record<string, string | null> = { toeR: "ftR", toeL: "ftL", hips: null, chest: "hips", neck: "chest", head: "neck", uaR: "chest", faR: "uaR", haR: "faR", uaL: "chest", faL: "uaL", haL: "faL", thR: "hips", shR: "thR", ftR: "shR", thL: "hips", shL: "thL", ftL: "shL" };
export const STD_NAME: Record<string, string> = { toeR: "Toe R", toeL: "Toe L", hips: "Hips", chest: "Chest", neck: "Neck", head: "Head", uaR: "Upper arm R", faR: "Forearm R", haR: "Hand R", uaL: "Upper arm L", faL: "Forearm L", haL: "Hand L", thR: "Thigh R", shR: "Shin R", ftR: "Foot R", thL: "Thigh L", shL: "Shin L", ftL: "Foot L" };
export type BoneMap = Record<string, string>;      // standard slot -> the rig's bone id (mapped slots only)

// a bone's role from its name when it was left as "extra" (imported skeletons: Mixamo, Biped, CTA, plain words)
type R2 = Role | "clav" | "toe";
export function roleOfName(n: string): R2 | null {
  const s = n.toLowerCase();
  if (/clav|shoulder|collar|scapula/.test(s)) return "clav";
  if (/toe/.test(s)) return "toe";
  if (/fore.?arm|lower.?arm|low.?arm|elbow/.test(s)) return "forearm";
  if (/hand|wrist|palm|fist/.test(s)) return "hand";
  if (/thigh|up.?leg|upper.?leg/.test(s)) return "thigh";
  if (/shin|calf|lower.?leg|low.?leg|knee/.test(s)) return "shin";
  if (/foot|ankle|shoe/.test(s)) return "foot";
  if (/upper.?arm|up.?arm|\barm/.test(s) || /arm/.test(s)) return "upperArm";
  if (/leg/.test(s)) return "thigh";
  if (/neck/.test(s)) return "neck";
  if (/head|skull/.test(s)) return "head";
  if (/hip|pelvis|root/.test(s)) return "root";
  if (/chest|thorax|rib|upper.?body/.test(s)) return "chest";
  if (/spine|torso|body|belly|waist|abdomen|back/.test(s)) return "spine";
  return null;
}
const sideOfName = (n: string): Side | null => (/(^|[\s_.:-])(l|left)([\s_.:-]|$)|^left|left(?=[A-Z])/i.test(n) || /Left/.test(n) ? "L" : /(^|[\s_.:-])(r|right)([\s_.:-]|$)|^right/i.test(n) || /Right/.test(n) ? "R" : null);
const roleOf = (b: Bone): R2 => (b.role !== "extra" ? b.role : roleOfName(b.name) ?? roleOfName(b.id) ?? "extra");
const sideOf = (b: Bone): Side => (b.side !== "C" ? b.side : sideOfName(b.name) ?? sideOfName(b.id) ?? "C");

// the automatic mapping
export function autoMap(r: Rig): BoneMap {
  const bones = r.bones, has = (id: string) => bones.some((b) => b.id === id), m: BoneMap = {};
  const toes = () => { for (const sd of ["R", "L"]) { const ft = m["ft" + sd]; if (!ft) continue; const kids = bones.filter((b) => b.parent === ft); const t = kids.find((b) => roleOf(b) === "toe") ?? (kids.length === 1 ? kids[0] : undefined); if (t) m["toe" + sd] = t.id; } };
  if (has("hips") && has("chest")) { for (const id of STD) if (has(id)) m[id] = id; toes(); return m; }      // the person skeleton (every template / import): as it always was
  if (!bones.length) return m;
  const by = new Map(bones.map((b) => [b.id, b])), kids = new Map<string, Bone[]>();
  for (const b of bones) if (b.parent && by.has(b.parent)) kids.set(b.parent, [...(kids.get(b.parent) ?? []), b]);
  const depth = (b: Bone): number => { let d = 0; for (let q = b; q.parent && by.get(q.parent); q = by.get(q.parent)!) d++; return d; };
  const desc = (b: Bone, want: (q: Bone) => boolean): Bone | undefined => { const Q = [...(kids.get(b.id) ?? [])]; while (Q.length) { const q = Q.shift()!; if (want(q)) return q; Q.push(...(kids.get(q.id) ?? [])); } return undefined; };
  const roots = bones.filter((b) => !b.parent || !by.has(b.parent));
  const hips = bones.find((b) => roleOf(b) === "root" && sideOf(b) === "C") ?? roots[0];
  m.hips = hips.id;
  const shallow = (list: Bone[]) => list.sort((a, b) => depth(a) - depth(b))[0];
  const limb = (side: "R" | "L", top: R2, mid: R2, end: R2, keys: [string, string, string]) => {
    const pick = (role: R2, under?: Bone) => { const pool = bones.filter((b) => roleOf(b) === role && sideOf(b) === side && (!under || isUnder(b, under))); return pool.length ? shallow(pool) : undefined; };
    const isUnder = (b: Bone, a: Bone) => { for (let q = by.get(b.parent ?? ""); q; q = by.get(q.parent ?? "")) if (q.id === a.id) return true; return false; };
    let u = pick(top);
    let lo = u ? pick(mid, u) : undefined, en = (lo ?? u) ? pick(end, lo ?? u) : undefined;
    if (!u) { lo = pick(mid); if (lo) { u = lo; lo = undefined; en = pick(end, u); } }      // only a lower bone named: it is the whole limb
    if (u && !lo) { const c = (kids.get(u.id) ?? []).filter((q) => sideOf(q) !== "C" && roleOf(q) !== end && roleOf(q) !== "toe"); if (c.length === 1 && (kids.get(c[0].id) ?? []).length) lo = c[0]; }      // an unnamed middle bone with a bone after it
    if (lo && !en) { const c = (kids.get(lo.id) ?? []).filter((q) => sideOf(q) !== "C" && roleOf(q) !== "toe"); if (c.length === 1) en = c[0]; }
    if (u) m[keys[0]] = u.id; if (lo) m[keys[1]] = lo.id; if (en) m[keys[2]] = en.id;
  };
  limb("R", "upperArm", "forearm", "hand", ["uaR", "faR", "haR"]); limb("L", "upperArm", "forearm", "hand", ["uaL", "faL", "haL"]);
  limb("R", "thigh", "shin", "foot", ["thR", "shR", "ftR"]); limb("L", "thigh", "shin", "foot", ["thL", "shL", "ftL"]);
  // the chest: the centre bone the arms hang from (the first centre bone up from each upper arm, past the shoulders)
  const centreUp = (id?: string) => { for (let q = id ? by.get(id) : undefined; q; q = by.get(q.parent ?? "")) if (sideOf(q) === "C" && roleOf(q) !== "clav" && q.id !== id) return q; return undefined; };
  const armRoot = centreUp(m.uaR) ?? centreUp(m.uaL);
  let chest = armRoot && armRoot.id !== hips.id ? armRoot : undefined;
  if (!armRoot) chest = bones.find((b) => roleOf(b) === "chest" && sideOf(b) === "C") ?? shallow(bones.filter((b) => roleOf(b) === "spine" && sideOf(b) === "C" && b.id !== hips.id).reverse());
  if (chest) m.chest = chest.id;
  // head + neck: the head bone; the neck = the first centre bone from the chest (or hips) toward it
  const base = chest ?? hips, head = bones.find((b) => roleOf(b) === "head" && sideOf(b) === "C" && b.id !== base.id && (() => { for (let q = by.get(b.parent ?? ""); q; q = by.get(q.parent ?? "")) if (q.id === base.id) return true; return false; })()) ?? bones.find((b) => roleOf(b) === "head" && sideOf(b) === "C");
  if (head) {
    m.head = head.id; const path: Bone[] = []; for (let q = by.get(head.parent ?? ""); q && q.id !== base.id; q = by.get(q.parent ?? "")) path.unshift(q);
    if (path.length && path.every((q) => sideOf(q) === "C")) m.neck = path[0].id;
  } else { const nk = bones.find((b) => roleOf(b) === "neck" && sideOf(b) === "C"); if (nk) m.neck = nk.id; }
  void desc; toes();
  return m;
}
// the mapping in use: automatic, with the owner's changes (rig.libMap: slot -> bone id, "" = no bone)
export function boneMap(r: Rig): BoneMap {
  const a = autoMap(r), o = r.libMap; if (!o) return a;
  const m: BoneMap = { ...a }; for (const [k, v] of Object.entries(o)) { if (!STD.includes(k) && !TOES.includes(k)) continue; if (v && r.bones.some((b) => b.id === v)) m[k] = v; else delete m[k]; }
  return m;
}
// the extra bones between mapped ones: centre chains (they share the bend of the mapped bone they lead to) and limb ones (shoulders: at rest)
export function between(r: Rig, m: BoneMap): { chain: Record<string, string[]>; rest: string[] } {
  const by = new Map(r.bones.map((b) => [b.id, b])), used = new Set(Object.values(m)), chain: Record<string, string[]> = {}, rest: string[] = [];
  for (const [k, id] of Object.entries(m)) {
    let P = STD_PARENT[k]; while (P && !m[P]) P = STD_PARENT[P]; if (!P) continue;
    const pid = m[P], path: string[] = []; let ok = false;
    for (let q = by.get(by.get(id)?.parent ?? ""); q; q = by.get(q.parent ?? "")) { if (q.id === pid) { ok = true; break; } if (used.has(q.id)) break; path.unshift(q.id); }
    if (!ok || !path.length) continue;
    if (k === "chest" || k === "neck" || k === "head") chain[k] = path; else rest.push(...path);
  }
  return { chain, rest };
}
export const isIdentity = (r: Rig, m: BoneMap) => Object.entries(m).every(([k, v]) => k === v) && !Object.keys(between(r, m).chain).length && !between(r, m).rest.length;
// the rig with the mapped bones renamed to the standard ids (other bones "x:<id>"); extra bones between mapped ones at rest
export function aliasRig(r: Rig, m: BoneMap): Rig {
  const inv = new Map(Object.entries(m).map(([k, v]) => [v, k])), nm = (id: string) => inv.get(id) ?? "x:" + id, bt = between(r, m), zero = new Set([...Object.values(bt.chain).flat(), ...bt.rest]);
  const rk = <V>(o: Record<string, V> | undefined): Record<string, V> | undefined => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [nm(k), v])) : o);
  const ang = (o: Record<string, number> | undefined): Record<string, number> | undefined => {      // a centre chain summed onto its mapped bone, the extra bones at rest
    if (!o) return o; const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(o)) out[nm(k)] = zero.has(k) ? 0 : v;
    for (const [k, ch] of Object.entries(bt.chain)) out[k] = (o[m[k]] ?? 0) + ch.reduce((a, q) => a + (o[q] ?? 0), 0);
    return out;
  };
  return { ...r, bones: r.bones.map((b) => ({ ...b, id: nm(b.id), parent: b.parent === null ? null : nm(b.parent) })), pose: ang(r.pose)!, fw: ang(r.fw), z: rk(r.z), vo: rk(r.vo), pins: rk(r.pins), parts: [] };
}
// values of the alias (standard ids / "x:" ids) -> the rig's own bones; a mapped centre bone's bend shared with the extra bones before it
export function toReal(r: Rig, m: BoneMap, vals: Record<string, number> | undefined, base?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...(base ?? {}) }, bt = between(r, m), len = (id: string) => { const b = r.bones.find((q) => q.id === id); return b ? Math.max(1e-3, restAt(b, 0).len) : 1; };      // a chain shares the bend by length
  for (const [k, v] of Object.entries(vals ?? {})) { if (k.startsWith("x:")) { out[k.slice(2)] = v; continue; } const id = m[k]; if (!id) continue; const ch = bt.chain[k]; if (ch) { const all = [...ch, id], L = all.map((q) => len(q)), T = L.reduce((a, x) => a + x, 0) || 1; all.forEach((q, i) => { out[q] = (v * L[i]) / T; }); } else out[id] = v; }
  for (const q of bt.rest) out[q] = 0;
  return out;
}
// the rig's own values -> standard slots (a centre chain summed onto its mapped bone): what a saved pose keeps
export function toStd(r: Rig, m: BoneMap, vals: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {}, bt = between(r, m);
  for (const [k, id] of Object.entries(m)) out[k] = (vals?.[id] ?? 0) + (bt.chain[k] ?? []).reduce((a, q) => a + (vals?.[q] ?? 0), 0);
  return out;
}
// every bone of the rig a library pose / 3D motion writes (mapped + the extra ones between them)
export function drivenBones(r: Rig, m = boneMap(r)): string[] { const bt = between(r, m); return [...STD.filter((k) => m[k]).map((k) => m[k]), ...Object.values(bt.chain).flat(), ...bt.rest]; }
// which standard slot a bone of the rig stands for (extra centre bones: the slot they lead to; shoulders: the upper arm)
export function slotOf(r: Rig, id: string, m = boneMap(r)): string | undefined {
  for (const [k, v] of Object.entries(m)) if (v === id) return k;
  const bt = between(r, m); for (const [k, ch] of Object.entries(bt.chain)) if (ch.includes(id)) return k;
  if (bt.rest.includes(id)) { const by = new Map(r.bones.map((b) => [b.id, b])); for (const [k, v] of Object.entries(m)) { for (let q = by.get(v); q; q = by.get(q.parent ?? "")) if (q.id === id) return k; } }
  return undefined;
}
