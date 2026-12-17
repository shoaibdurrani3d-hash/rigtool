// 3D-B (owner 2026-12-17: "Build 3D-B", mockup tests/browser/mockups-3db.html sheet 2; Cartoon Animator's free-bone actors: Composer ›
// Edit End Effector, Create Custom Rig GUI): a free-bone character (Animate › 🦴 Bone Editor › Make Bone Character) made ready for the
// Motion Key Editor and for 3D motion.
// 🧍 Human bones: bones placed by the LAYER NAMES and joined into one body - arm -> upper arm + forearm (elbow in the middle), leg -> thigh +
// shin, body -> hip + chest, head -> neck + head, hand / foot -> one bone each (separate upper arm / forearm / thigh / shin layers: one bone
// each); hip at the root, every bone Connected (a limb hangs from the chest / hip). Unknown layers keep their bones (their loose root bones
// hang from the head, the chest or the hip). 🦴 Map (p.hmap: slot -> bone id; none stored = found by bone / layer names and place).
// ✋ End Effectors (p.ee: bone ids; CTA's rules refuse the root, a branch bone, the first bone under a branch and the middle of a short chain).
import type { Id, Scene } from "./types";
import { fbDef, isBoneChar, pruneBoneKeys, type FBone, type FbDef } from "./freeBones";
import type { Modifier } from "./mods";
import { charMod, layerBox, makeBoneChar } from "./boneChar";

export const HSLOTS = ["hips", "chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL"] as const;
export type HSlot = (typeof HSLOTS)[number];
export const HSLOT_NAME: Record<HSlot, string> = { hips: "Hip", chest: "Chest", neck: "Neck", head: "Head", uaR: "Upper arm R", faR: "Forearm R", haR: "Hand R", uaL: "Upper arm L", faL: "Forearm L", haL: "Hand L", thR: "Thigh R", shR: "Shin R", ftR: "Foot R", thL: "Thigh L", shL: "Shin L", ftL: "Foot L" };
let seq = 0; const uid = () => "h" + Date.now().toString(36).slice(-4) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
const r2 = (v: number) => Math.round(v * 100) / 100;

// ---- what a layer / bone name says ----
type Kind = "head" | "neck" | "body" | "hip" | "arm" | "uarm" | "farm" | "hand" | "leg" | "thigh" | "shin" | "foot";
export function sideOf(name: string): "L" | "R" | "C" {
  const n = name.toLowerCase(); if (/left/.test(n)) return "L"; if (/right/.test(n)) return "R";
  if (/(^|[\s_.\-])l([\s_.\-\d]|$)/.test(n)) return "L"; if (/(^|[\s_.\-])r([\s_.\-\d]|$)/.test(n)) return "R"; return "C";
}
export function kindOf(name: string): Kind | null {
  const n = name.toLowerCase().replace(/[^a-z]/g, " ");
  if (/fore ?arm|lower ?arm|elbow/.test(n)) return "farm"; if (/upper ?arm|up ?arm/.test(n)) return "uarm"; if (/hand|wrist|palm|fist/.test(n)) return "hand";
  if (/thigh|upper ?leg|up ?leg/.test(n)) return "thigh"; if (/shin|calf|lower ?leg|knee/.test(n)) return "shin"; if (/foot|feet|shoe|boot|ankle|toe/.test(n)) return "foot";
  if (/\barm|sleeve/.test(n)) return "arm"; if (/\bleg|trouser|pant/.test(n)) return "leg";
  if (/neck/.test(n)) return "neck"; if (/head|face|skull/.test(n)) return "head"; if (/hip|pelvis|waist|bottom|shorts|skirt/.test(n)) return "hip";
  if (/body|torso|chest|trunk|hoodie|shirt|coat|jacket|dress|spine|top/.test(n)) return "body";
  return null;
}
const ACC = /hair|hat|cap|ear|eye|brow|mouth|nose|glass|beard|mustache|helmet/i;

// ---- 🧍 Human bones from layer names ----
export function humanBones(s0: Scene, charId: Id): { scene: Scene; made: number; layers: string[]; unknown: string[] } {
  let s = s0; const g = s.nodes[charId]; if (!g || g.kind !== "group") return { scene: s0, made: 0, layers: [], unknown: [] };
  if (!isBoneChar(g) || !charMod(s, charId)) s = makeBoneChar(s, charId);
  const m = charMod(s, charId)!, old = fbDef(m.p).bones, G = s.nodes[charId] as { children: Id[] };
  const lay = G.children.filter((c) => s.nodes[c]).map((c) => ({ id: c, name: s.nodes[c].name ?? "", k: kindOf(s.nodes[c].name ?? ""), sd: sideOf(s.nodes[c].name ?? ""), B: layerBox(s, charId, c) }));
  const known = lay.filter((q) => q.k), unknown = lay.filter((q) => !q.k);
  // the body's middle (x) to tell inner / outer edges of the arms, and an unsided limb's side (the character's right is on the screen's left)
  const all = known.length ? known : lay, cx = (Math.min(...all.map((q) => q.B.x0)) + Math.max(...all.map((q) => q.B.x1))) / 2;
  for (const q of known) if (q.sd === "C" && ["arm", "uarm", "farm", "hand", "leg", "thigh", "shin", "foot"].includes(q.k!)) q.sd = (q.B.x0 + q.B.x1) / 2 < cx ? "R" : "L";
  const pick = (k: Kind, sd: "L" | "R" | "C" = "C") => known.find((q) => q.k === k && (sd === "C" || q.sd === sd));
  const bones: FBone[] = [], add = (n: string, h: [number, number], t: [number, number], par: string | null, l: string) => { const b: FBone = { id: uid(), n, par, h: [r2(h[0]), r2(h[1])], t: [r2(t[0]), r2(t[1])], l }; bones.push(b); return b; };
  const mid = (B: { x0: number; x1: number }) => (B.x0 + B.x1) / 2;
  // body: hip (bottom -> middle) + chest (middle -> top); a separate hip layer: the hip bone in it
  const body = pick("body"), hipL = pick("hip"), head = pick("head"), neckL = pick("neck"); let hip: FBone | null = null, chest: FBone | null = null;
  if (body) { const B = body.B, h = B.y1 - B.y0, x = mid(B);
    if (hipL) { const HB = hipL.B; hip = add("Hip", [mid(HB), HB.y0 + (HB.y1 - HB.y0) * 0.35], [x, B.y1 - h * 0.02], null, hipL.id); chest = add("Chest", hip.t, [x, B.y0 + h * 0.06], hip.id, body.id); }
    else { hip = add("Hip", [x, B.y1 - h * 0.06], [x, B.y0 + h * 0.5], null, body.id); chest = add("Chest", hip.t, [x, B.y0 + h * 0.06], hip.id, body.id); } }
  else if (hipL) { const HB = hipL.B; hip = add("Hip", [mid(HB), HB.y1], [mid(HB), HB.y0], null, hipL.id); }
  const top = chest ?? hip;
  // neck + head
  let headB: FBone | null = null;
  if (head) { const B = head.B, h = B.y1 - B.y0, x = mid(B);
    if (neckL) { const NB = neckL.B; const nk = add("Neck", top ? top.t : [mid(NB), NB.y1], [mid(NB), NB.y0], top?.id ?? null, neckL.id); headB = add("Head", nk.t, [x, B.y0 + h * 0.04], nk.id, head.id); }
    else { const nk = add("Neck", top ? top.t : [x, B.y1], [x, B.y1 - h * 0.14], top?.id ?? null, head.id); headB = add("Head", nk.t, [x, B.y0 + h * 0.04], nk.id, head.id); } }
  // arms: the shoulder on the arm's inner top (toward the body), the wrist at its outer bottom; an elbow in the middle
  for (const sd of ["R", "L"] as const) {
    const arm = pick("arm", sd), ua = pick("uarm", sd), fa = pick("farm", sd), hand = pick("hand", sd); let wrist: FBone | null = null;
    const inner = (B: { x0: number; x1: number }) => (mid(B) < cx ? B.x0 + (B.x1 - B.x0) * 0.72 : B.x0 + (B.x1 - B.x0) * 0.28), outer = (B: { x0: number; x1: number }) => (mid(B) < cx ? B.x0 + (B.x1 - B.x0) * 0.4 : B.x0 + (B.x1 - B.x0) * 0.6);
    if (arm && !ua && !fa) { const B = arm.B, h = B.y1 - B.y0, S: [number, number] = [inner(B), B.y0 + h * 0.06], W: [number, number] = [outer(B), B.y1 - h * 0.03], E: [number, number] = [(S[0] + W[0]) / 2, (S[1] + W[1]) / 2];
      const u = add("Upper arm " + sd, S, E, top?.id ?? null, arm.id); wrist = add("Forearm " + sd, u.t, W, u.id, arm.id); }
    else if (ua || fa) { let u: FBone | null = null;
      if (ua) { const B = ua.B, h = B.y1 - B.y0; u = add("Upper arm " + sd, [inner(B), B.y0 + h * 0.06], [mid(B), B.y1 - h * 0.04], top?.id ?? null, ua.id); }
      if (fa) { const B = fa.B, h = B.y1 - B.y0; wrist = add("Forearm " + sd, u ? u.t : [mid(B), B.y0], [mid(B), B.y1 - h * 0.03], u?.id ?? top?.id ?? null, fa.id); } else wrist = u; }
    if (hand) { const B = hand.B; add("Hand " + sd, wrist ? wrist.t : [mid(B), B.y0], [mid(B), B.y1 - (B.y1 - B.y0) * 0.05], wrist?.id ?? top?.id ?? null, hand.id); }
  }
  // legs: hip joint at the top, knee in the middle, ankle at the bottom; the foot from the ankle to the foot's bottom
  for (const sd of ["R", "L"] as const) {
    const leg = pick("leg", sd), th = pick("thigh", sd), sh = pick("shin", sd), foot = pick("foot", sd); let ankle: FBone | null = null;
    if (leg && !th && !sh) { const B = leg.B, h = B.y1 - B.y0, x = mid(B); const t = add("Thigh " + sd, [x, B.y0 + h * 0.03], [x, B.y0 + h * 0.5], hip?.id ?? null, leg.id); ankle = add("Shin " + sd, t.t, [x, B.y1 - h * 0.03], t.id, leg.id); }
    else if (th || sh) { let t: FBone | null = null;
      if (th) { const B = th.B; t = add("Thigh " + sd, [mid(B), B.y0 + (B.y1 - B.y0) * 0.03], [mid(B), B.y1], hip?.id ?? null, th.id); }
      if (sh) { const B = sh.B; ankle = add("Shin " + sd, t ? t.t : [mid(B), B.y0], [mid(B), B.y1 - (B.y1 - B.y0) * 0.04], t?.id ?? hip?.id ?? null, sh.id); } else ankle = t; }
    if (foot) { const B = foot.B; add("Foot " + sd, ankle ? ankle.t : [mid(B), B.y0], [mid(B), B.y1 - (B.y1 - B.y0) * 0.08], ankle?.id ?? hip?.id ?? null, foot.id); }
  }
  if (!bones.length) return { scene: s0, made: 0, layers: [], unknown: unknown.map((q) => q.name) };
  // the bones of the layers it did not know stay; their loose root bones hang from the head (hair, hat...), else the chest / hip
  const done = new Set(known.map((q) => q.id)), keep = old.filter((b) => !b.l || !done.has(b.l)).map((b) => {
    if (b.par && old.some((q) => q.id === b.par && (!q.l || !done.has(q.l)))) return b;
    const nm = (b.l ? s.nodes[b.l]?.name : "") ?? ""; return { ...b, par: (ACC.test(nm) ? headB?.id : null) ?? top?.id ?? null };
  });
  const list = [...bones, ...keep], ids = new Set(list.map((b) => b.id)), map: Partial<Record<HSlot, string>> = {};
  for (const b of bones) { const sl = (Object.entries(HSLOT_NAME) as [HSlot, string][]).find(([, n]) => n === b.n)?.[0]; if (sl) map[sl] = b.id; }
  const pins = fbDef(m.p).pins.map((q) => (q.length >= 3 && q[2] && !ids.has(q[2] as string) ? ([q[0], q[1]] as typeof q) : q));
  const ee = autoEE(list, map);
  s = { ...s, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, bones: JSON.stringify(list), pins: JSON.stringify(pins), hmap: JSON.stringify(map), ee: JSON.stringify(ee) } } : q)) };
  s = pruneBoneKeys(s, m.id, list);
  return { scene: s, made: bones.length, layers: known.map((q) => q.name), unknown: unknown.map((q) => q.name) };
}

// ---- 🦴 the map to the 3D skeleton ----
const parse = <T,>(v: unknown, d: T): T => { if (typeof v !== "string" || !v) return d; try { return JSON.parse(v) as T; } catch { return d; } };
// found by bone names, else by the layer's name and the bone's place in its layer (first / second bone of an arm / leg / body / head)
export function autoMapFb(s: Scene, charId: Id, def: FbDef): Partial<Record<HSlot, string>> {
  const out: Partial<Record<HSlot, string>> = {}, put = (sl: HSlot, id: string) => { if (!out[sl]) out[sl] = id; };
  const exact = new Map(Object.entries(HSLOT_NAME).map(([k, v]) => [v.toLowerCase(), k as HSlot]));
  for (const b of def.bones) { const e = exact.get(b.n.toLowerCase()); if (e) put(e, b.id); }
  for (const b of def.bones) {
    if (Object.values(out).includes(b.id)) continue;
    const lname = (b.l ? s.nodes[b.l]?.name : "") ?? "", own = kindOf(b.n), k = own ?? kindOf(lname), sd0 = sideOf(b.n) !== "C" ? sideOf(b.n) : sideOf(lname); if (!k) continue;
    const inLayer = def.bones.filter((q) => q.l === b.l && (b.l || q === b)), idx = inLayer.indexOf(b), sd = sd0 === "C" ? "L" : sd0;
    const ss = (a: string) => (a + sd) as HSlot;
    if (k === "hip") put("hips", b.id); else if (k === "neck") put("neck", b.id);
    else if (k === "head") put(own === "head" || idx > 0 || inLayer.length === 1 ? "head" : "neck", b.id);
    else if (k === "body") put(idx === 0 && inLayer.length > 1 ? "hips" : "chest", b.id);
    else if (k === "uarm") put(ss("ua"), b.id); else if (k === "farm") put(ss("fa"), b.id); else if (k === "hand") put(ss("ha"), b.id);
    else if (k === "thigh") put(ss("th"), b.id); else if (k === "shin") put(ss("sh"), b.id); else if (k === "foot") put(ss("ft"), b.id);
    else if (k === "arm") put(ss(idx === 0 ? "ua" : "fa"), b.id); else if (k === "leg") put(ss(idx === 0 ? "th" : "sh"), b.id);
  }
  if (!out.hips && out.chest) { const c = def.bones.find((b) => b.id === out.chest); if (c && !c.par) { out.hips = c.id; delete out.chest; } }
  return out;
}
export function mapOf(s: Scene, charId: Id, m: Modifier | null = charMod(s, charId)): Partial<Record<HSlot, string>> {
  if (!m) return {}; const def = fbDef(m.p), ids = new Set(def.bones.map((b) => b.id)), stored = parse<Record<string, string>>(m.p.hmap, {});
  const auto = autoMapFb(s, charId, def), out: Partial<Record<HSlot, string>> = { ...auto };
  for (const [k, v] of Object.entries(stored)) { if (!(HSLOTS as readonly string[]).includes(k)) continue; if (v && ids.has(v)) out[k as HSlot] = v; else delete out[k as HSlot]; }
  return out;
}
export const missingSlots = (map: Partial<Record<HSlot, string>>): HSlot[] => HSLOTS.filter((k) => !map[k]);
// enough for 3D motion: the hip and both legs (arms / head optional)
export const motionReady = (map: Partial<Record<HSlot, string>>) => !!map.hips && !!map.thL && !!map.thR && !!map.shL && !!map.shR;
export function setMapSlot(s: Scene, charId: Id, slot: HSlot, boneId: string): Scene {
  const m = charMod(s, charId); if (!m) return s; const cur = parse<Record<string, string>>(m.p.hmap, {}), next = { ...cur, [slot]: boneId };
  return { ...s, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, hmap: JSON.stringify(next) } } : q)) };
}

// ---- ✋ End Effectors ----
export const eeOf = (p: Modifier["p"]): string[] => parse<string[]>(p.ee, []).filter((v) => typeof v === "string");
export function autoEE(bones: FBone[], map: Partial<Record<HSlot, string>>): string[] {
  const out: string[] = []; for (const sl of ["haR", "haL", "ftR", "ftL", "head"] as HSlot[]) { const id = map[sl]; if (id && bones.some((b) => b.id === id) && !eeRefusal(bones, id)) out.push(id); }
  return out;
}
// CTA's rules: why this bone can't be an end effector (null = it can)
export function eeRefusal(bones: FBone[], id: string): string | null {
  const b = bones.find((q) => q.id === id); if (!b) return "no such bone";
  const kids = (x: string) => bones.filter((q) => q.par === x);
  if (!b.par || !bones.some((q) => q.id === b.par)) return `${b.n}: the root can't be an end effector`;
  if (kids(b.id).length >= 2) return `${b.n}: a branch bone can't be an end effector`;
  if (kids(b.par).length >= 2) return `${b.n}: the first bone under a branch can't be an end effector`;
  if (kids(b.id).length === 1) { let n = 1; for (let q: FBone | undefined = b; q && kids(q.id).length === 1; q = kids(q.id)[0]) n++; for (let q = bones.find((x) => x.id === b.par); q && q.par && kids(q.par).length === 1; q = bones.find((x) => x.id === q!.par)) n++; if (n <= 3) return `${b.n}: the middle of a short chain can't be an end effector`; }
  return null;
}
export function toggleEE(s: Scene, charId: Id, id: string): { scene: Scene; msg: string } {
  const m = charMod(s, charId); if (!m) return { scene: s, msg: "No bones" }; const def = fbDef(m.p), cur = eeOf(m.p), b = def.bones.find((q) => q.id === id); if (!b) return { scene: s, msg: "No such bone" };
  if (cur.includes(id)) return { scene: setEE(s, m.id, cur.filter((q) => q !== id)), msg: `${b.n} is not an end effector any more` };
  const why = eeRefusal(def.bones, id); if (why) return { scene: s, msg: why };
  return { scene: setEE(s, m.id, [...cur, id]), msg: `✋ ${b.n} is an end effector (IK handle, lockable)` };
}
export const setEE = (s: Scene, modId: string, ids: string[]): Scene => ({ ...s, mods: (s.mods ?? []).map((q) => (q.id === modId ? { ...q, p: { ...q.p, ee: JSON.stringify(ids) } } : q)) });
// the chain an end effector pulls by IK: its bones up to (not past) the first branch / the root
export function eeChain(bones: FBone[], id: string): number {
  const kids = (x: string) => bones.filter((q) => q.par === x).length; let n = 1;
  for (let q = bones.find((b) => b.id === id); q?.par; q = bones.find((b) => b.id === q!.par)) { const P = bones.find((b) => b.id === q!.par); if (!P || !P.par || kids(P.id) >= 2) break; n++; }
  return Math.max(2, n);
}
