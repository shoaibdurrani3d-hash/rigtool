// 3D-6 (Cartoon Animator's 2D Motion Key Editor for rigged characters; mockup docs/mockups/mockups-3d6-motionkey.html): the keys the
// editor makes besides the bone turns (ui/boneTool keyRigChanges) - locks + their points (straight paths between keys), Set Key Full Body /
// Selected Part, Reset / Reset All, Flip Hip - and what the timeline's 🤸 Pose keys row shows (red = every hand / foot locked there).
import type { Id, Scene } from "./types";
import { getProp, removeKeys, setKey, valueAt, holdAt } from "./anim";
import { isIkEnd, limbOf, lockPoint, rigOf, setRig, type IkOpts, type Rig } from "./rig";

export const endsOf = (r: Rig): string[] => r.bones.filter((b) => isIkEnd(r, b)).map((b) => b.id);
export const POSE_P = ["rig.r.", "rig.f.", "rig.mx.", "rig.my.", "rig.ls.", "rig.bs.", "rig.pin.", "rig.root.", "rig.lock", "rig.view", "mfix.rig.r.", "mfix.rig.f.", "mfix.rig.root.", "mfix.rig.view"];
const isPoseP = (p: string) => POSE_P.some((q) => p === q || p.startsWith(q));
// the locks a character has at frame f (its lock keys, else as it is now)
export function locksAt(s: Scene, char: Id, f: number): string[] {
  const t = s.anim?.tracks[char]?.["rig.lock"]; if (t?.length) return String(holdAt(t, f) ?? "").split(",").filter(Boolean);
  return Object.keys(rigOf(s.nodes[char])?.pins ?? {});
}
// the 🤸 Pose keys row: one entry per frame with a pose key; red = every hand / foot locked at that key; arrow = red and the next key too
export function poseKeys(s: Scene, char: Id): { f: number; red: boolean; arrow: number | null }[] {
  const tr = s.anim?.tracks[char] ?? {}, r = rigOf(s.nodes[char]); if (!r) return [];
  const fs = new Set<number>(); for (const [p, ks] of Object.entries(tr)) if (isPoseP(p)) for (const k of ks) fs.add(k.f);
  const ends = endsOf(r), list = [...fs].sort((a, b) => a - b).map((f) => { const L = locksAt(s, char, f); return { f, red: ends.length > 0 && ends.every((e) => L.includes(e)), arrow: null as number | null }; });
  list.forEach((k, i) => { if (k.red && list[i + 1]?.red) k.arrow = list[i + 1].f; });
  return list;
}
// key the locks at f: which are on (a hold key) + each locked hand / foot's point (and angle); the first lock key also keeps frame 0
export function keyLocks(s: Scene, char: Id, f: number): Scene {
  const n = s.nodes[char], r = rigOf(n); if (!r) return s; let out = s;
  if (!out.anim?.tracks[char]?.["rig.lock"]?.length && f > 0) out = setKey(out, char, "rig.lock", 0, "");
  out = setKey(out, char, "rig.lock", f, String(getProp(n, "rig.lock") ?? ""));
  for (const [e, p] of Object.entries(r.pins ?? {})) for (const c of ["x", "y", "z", "r"] as const) { const v = p[c]; if (v !== undefined) out = setKey(out, char, `rig.pin.${e}.${c}`, f, Math.round(v * 1000) / 1000); }
  return out;
}
// lock / unlock a hand or foot where it is now (Ctrl + click, 🔒); key = also a lock key at f
export function toggleLock(s: Scene, char: Id, end: string, f: number, key: boolean): Scene {
  const r = rigOf(s.nodes[char]); if (!r) return s; const pins = { ...(r.pins ?? {}) };
  if (pins[end]) delete pins[end]; else { const q = lockPoint(r, end); if (!q) return s; pins[end] = q; }
  const out = setRig(s, char, (q) => ({ ...q, pins: Object.keys(pins).length ? pins : undefined, pinv: { ...(q.pinv ?? {}), ...(pins[end] ? { [end]: pins[end] } : {}) } }));
  return key ? keyLocks(out, char, f) : out;
}
// the editor's constraints (the rig keeps them)
export const setIk = (s: Scene, char: Id, p: Partial<IkOpts>): Scene => setRig(s, char, (r) => ({ ...r, ik: { ...(r.ik ?? {}), ...p } }));
// Reset: these bones (and the bones below them) back to rest - turns, own moves, stretches; all = every bone + the body
export function resetBones(s: Scene, char: Id, ids: string[] | null): Scene {
  return setRig(s, char, (r) => {
    const set = new Set<string>(); if (ids) { const add = (id: string) => { set.add(id); for (const b of r.bones) if (b.parent === id) add(b.id); }; ids.forEach(add); } else r.bones.forEach((b) => set.add(b.id));
    const drop = <T,>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => !set.has(k))) : o);
    const pose = { ...r.pose }, fw = { ...(r.fw ?? {}) }; for (const id of set) { pose[id] = 0; fw[id] = 0; }
    return { ...r, pose, fw, mv: drop(r.mv), ls: drop(r.ls), bs: drop(r.bs), ...(ids ? {} : { root: { x: 0, y: 0 } }) };
  });
}
// Flip Hip: the body mirrored from frame f on (a hold key; the first one also keeps frame 0 as it was)
export function flipHip(s: Scene, char: Id, f: number): Scene {
  const r = rigOf(s.nodes[char]); if (!r) return s; const t = s.anim?.tracks[char]?.["rig.fh"], now = t?.length ? Number(valueAt(t, f) ?? 0) : r.fh ?? 0;
  let out = s; if (!t?.length && f > 0) out = setKey(out, char, "rig.fh", 0, r.fh ?? 0);
  out = setKey(out, char, "rig.fh", f, now >= 0.5 ? 0 : 1);
  return setRig(out, char, (q) => ({ ...q, fh: now >= 0.5 ? 0 : 1 }));
}
// Selected Part: the picked bone's limb (a hand / foot keys its arm / leg; its lock too)
export function partBones(r: Rig, id: string): string[] { const l = limbOf(r, id); const b = r.bones.find((q) => q.id === id); return [...new Set([...(l ?? []), id, ...(b && (b.role === "hand" || b.role === "foot") ? [] : r.bones.filter((q) => q.parent === id && (q.role === "hand" || q.role === "foot")).map((q) => q.id))])]; }
// remove every pose key at frame f (the editor's Delete on the 🤸 row)
export function removePoseKeysAt(s: Scene, char: Id, f: number): Scene {
  const tr = s.anim?.tracks[char] ?? {}, sel: { id: Id; p: string; f: number }[] = [];
  for (const [p, ks] of Object.entries(tr)) if (isPoseP(p) && ks.some((k) => k.f === f)) sel.push({ id: char, p, f });
  return sel.length ? removeKeys(s, sel) : s;
}
