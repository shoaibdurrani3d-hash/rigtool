// MP-2 object animations: what Motion Pilot's Blend Motion plays on ANY object besides a character motion and an FFD clip (Cartoon Animator
// blends any saved animation: an elastic motion like Fade In, a prop's own keys - opacity, size, turn, sprite switch, deform - a picture
// sequence). An object animation is a few key rows from frame 0, stored relative so it plays on any object wherever it stands:
// opacity = 0..1 of the object's own opacity; t.sx / t.sy = a size factor (1 = as the object is when the animation ends); t.rot = degrees
// away from how it ends; t.x / t.y = units moved from where it starts; seq = the picture shown (a group's layer, 0 = the bottom one);
// ffd = lattice keys (a deform). The elastic motions below are built from the timeline's own easing presets (overshoot, bounce, elastic).
import type { Key } from "./anim";
import type { Id, Scene } from "./types";
import { parseKeys, type FfdKey } from "./ffd";
import { ffdLayersOf } from "./deform";

export interface OAnim { id: string; name: string; cat: string; len: number; loop?: boolean; tr: Record<string, Key[]>; kids?: Record<string, Record<string, Key[]>>; ffd?: { nx: number; ny: number; keys: FfdKey[] } }      // kids = rows for its parts by name (a car's "Tire": every part whose name starts with it)
const K = (f: number, v: number, o: Partial<Key> = {}): Key => ({ f, v, i: "ease", o: "ease", ...o });
const both = (ks: Key[]) => ({ "t.sx": ks, "t.sy": ks });
export const ELASTIC_CAT = "Elastic motion";
export const ELASTIC: OAnim[] = [
  { id: "el_fadein", name: "Fade In", cat: ELASTIC_CAT, len: 16, tr: { opacity: [K(0, 0), K(16, 1)] } },
  { id: "el_fadeout", name: "Fade Out", cat: ELASTIC_CAT, len: 16, tr: { opacity: [K(0, 1), K(16, 0)] } },
  { id: "el_pop", name: "Pop In", cat: ELASTIC_CAT, len: 14, tr: { ...both([K(0, 0, { fx: { k: "overshoot", a: 1.6 } }), K(14, 1)]), opacity: [K(0, 0), K(4, 1)] } },
  { id: "el_bounce", name: "Bounce In", cat: ELASTIC_CAT, len: 22, tr: { ...both([K(0, 0, { fx: { k: "bounce", a: 0.5, n: 3 } }), K(22, 1)]), opacity: [K(0, 0), K(3, 1)] } },
  { id: "el_elastic", name: "Elastic In", cat: ELASTIC_CAT, len: 26, tr: { ...both([K(0, 0, { fx: { k: "elastic", a: 1, n: 3, d: 6 } }), K(26, 1)]), opacity: [K(0, 0), K(3, 1)] } },
  { id: "el_spin", name: "Spin In", cat: ELASTIC_CAT, len: 18, tr: { "t.rot": [K(0, -360, { o: "linear" }), K(18, 0)], ...both([K(0, 0.2), K(18, 1)]), opacity: [K(0, 0), K(5, 1)] } },
  { id: "el_squash", name: "Squash & Stretch", cat: ELASTIC_CAT, len: 16, loop: true, tr: { "t.sx": [K(0, 1), K(4, 1.15), K(8, 1), K(12, 0.9), K(16, 1)], "t.sy": [K(0, 1), K(4, 0.87), K(8, 1), K(12, 1.12), K(16, 1)] } },
  { id: "el_pulse", name: "Pulse", cat: ELASTIC_CAT, len: 12, loop: true, tr: both([K(0, 1), K(6, 1.12), K(12, 1)]) },
  { id: "el_blink", name: "Blink", cat: ELASTIC_CAT, len: 12, loop: true, tr: { opacity: [K(0, 1), K(6, 0.15), K(12, 1)] } },
];
// Prop motions (Cartoon Animator's Puppet and Path Feature Reference, "Supported Prop Motions": rotating tires, kindling flames): a prop's
// own parts move - here by name, so it works on any prop drawn with parts of that name
export const PROP_CAT = "Prop motion";
export const PROP_MOTIONS: OAnim[] = [
  { id: "pm_tires", name: "Rotating tires", cat: PROP_CAT, len: 24, loop: true, tr: {}, kids: { tire: { "t.rot": [K(0, 0, { i: "linear", o: "linear" }), K(24, 360, { i: "linear", o: "linear" })] }, wheel: { "t.rot": [K(0, 0, { i: "linear", o: "linear" }), K(24, 360, { i: "linear", o: "linear" })] } } },
  { id: "pm_flames", name: "Kindling flames", cat: PROP_CAT, len: 12, loop: true, tr: {}, kids: { flame: { "t.sx": [K(0, 1), K(3, 0.9), K(6, 1.08), K(9, 0.95), K(12, 1)], "t.sy": [K(0, 1), K(3, 1.15), K(6, 0.92), K(9, 1.1), K(12, 1)], "t.rot": [K(0, 0), K(4, -4), K(8, 3), K(12, 0)] } } },
  { id: "pm_wings", name: "Flapping wings", cat: PROP_CAT, len: 14, loop: true, tr: {}, kids: { wing: { "t.sy": [K(0, 1), K(6, -0.75), K(14, 1)], "t.rot": [K(0, 0), K(6, 9), K(14, 0)] }, tail: { "t.rot": [K(0, 5), K(7, -6), K(14, 5)] } } },      // a bird from the side: the wings up and down, the tail after them
  { id: "pm_flutter", name: "Fluttering wings", cat: PROP_CAT, len: 8, loop: true, tr: {}, kids: { flutter: { "t.sx": [K(0, 1), K(4, 0.22), K(8, 1)] } } },      // a butterfly from above
  { id: "pm_run4", name: "Running legs", cat: PROP_CAT, len: 14, loop: true, tr: {}, kids: { "paw a": { "t.rot": [K(0, -34), K(7, 34), K(14, -34)] }, "paw b": { "t.rot": [K(0, 34), K(7, -34), K(14, 34)] }, tail: { "t.rot": [K(0, 0), K(4, 14), K(10, -10), K(14, 0)] }, claw: { "t.rot": [K(0, 0), K(7, 9), K(14, 0)] } } },      // an animal from the side: the legs named Paw a and Paw b go against each other
  { id: "pm_swim", name: "Swimming tail", cat: PROP_CAT, len: 16, loop: true, tr: {}, kids: { tail: { "t.sx": [K(0, 1), K(4, 0.35), K(8, 1), K(12, 0.35), K(16, 1)], "t.rot": [K(0, 0), K(4, 8), K(8, 0), K(12, -8), K(16, 0)] }, fin: { "t.rot": [K(0, 0), K(8, 22), K(16, 0)] } } },
];
export const OANIM_PROPS = ["opacity", "t.rot", "t.sx", "t.sy", "t.x", "t.y", "t.z", "depth", "seq"];
// a row made relative (sizes as factors of how it ends, a turn from how it ends, a move from where it starts), from frame f0
function relRows(p: string, ks: Key[], f0: number): Key[] {
  const first = Number(ks[0].v), last = Number(ks[ks.length - 1].v);
  const rel = (v: number) => (p === "t.sx" || p === "t.sy" ? v / (Math.abs(last) > 1e-6 ? last : Math.abs(first) > 1e-6 ? first : 1) : p === "t.rot" ? v - last : p === "t.x" || p === "t.y" || p === "t.z" ? v - first : v);
  return ks.map((k) => ({ ...k, f: k.f - f0, v: Math.round(rel(Number(k.v)) * 1e4) / 1e4 }));
}
// the object's own keys (and its first FFD layer's keys) -> an object animation for Blend Motion (null = it has fewer than two keys)
export function captureOAnim(s: Scene, id: Id, name: string): OAnim | null {
  const tracks = s.anim?.tracks[id] ?? {}, rows = OANIM_PROPS.filter((p) => (tracks[p]?.length ?? 0) > 1 && tracks[p].every((k) => typeof k.v === "number"));
  const fl = ffdLayersOf(s, id).map((m) => ({ m, ks: parseKeys(m.p.keys) })).find((q) => q.ks.length > 1);
  // its parts' own keys (a car's tires turning), by part name
  const kr: Record<string, Record<string, Key[]>> = {}, eat = (q: Id) => { const n = s.nodes[q]; if (!n) return; if (q !== id) { const tr2 = s.anim?.tracks[q] ?? {}, ps = OANIM_PROPS.filter((p) => (tr2[p]?.length ?? 0) > 1 && tr2[p].every((k) => typeof k.v === "number")); if (ps.length && !kr[n.name]) kr[n.name] = Object.fromEntries(ps.map((p) => [p, tr2[p]])); } if (n.kind === "group") n.children.forEach(eat); };
  eat(id);
  const fs = [...rows.flatMap((p) => tracks[p].map((k) => k.f)), ...(fl?.ks.map((k) => k.f) ?? []), ...Object.values(kr).flatMap((r) => Object.values(r).flatMap((ks) => ks.map((k) => k.f)))]; if (!fs.length) return null;
  const f0 = Math.min(...fs), f1 = Math.max(...fs); if (f1 <= f0) return null;
  const tr: Record<string, Key[]> = {};
  for (const p of rows) tr[p] = relRows(p, tracks[p], f0);
  const ffd = fl ? { nx: Number(fl.m.p.nx ?? 5), ny: Number(fl.m.p.ny ?? 5), keys: fl.ks.map((k) => ({ ...k, f: k.f - f0, pts: [...k.pts] })) } : undefined;
  const kids: Record<string, Record<string, Key[]>> = {};
  for (const [nm, rows] of Object.entries(kr)) { const o: Record<string, Key[]> = {}; for (const [p, ks] of Object.entries(rows)) o[p] = relRows(p, ks, f0); kids[nm] = o; }
  return { id: "oa_" + Date.now().toString(36), name: name.trim() || "My animation", cat: "User Created", len: f1 - f0, tr, ...(Object.keys(kids).length ? { kids } : {}), ...(ffd ? { ffd } : {}) };
}
// a group's pictures as a sequence: picture k from own frame k * hold (it switches, never blends)
export const SEQ_HOLD = 2;
export function seqAnim(n: number, hold = SEQ_HOLD): OAnim {
  return { id: "seq", name: "Picture sequence", cat: "Picture sequence", len: n * hold, loop: true, tr: { seq: Array.from({ length: n }, (_, k) => ({ f: k * hold, v: k, i: "linear" as const, o: "hold" as const })) } };
}
