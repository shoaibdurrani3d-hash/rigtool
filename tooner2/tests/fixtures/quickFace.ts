// Phase 0.8: a head from ONE front drawing made of named layers (our own vector art, no per-view drawings) on the ready-made stick person -
// the face model's "Layers / PSD" source: Auto turn on a ball turns it in 360 (eyes, nose, mouth slide round the head, the front hair bends
// round it, the ears go behind) with nothing set by hand. Used by example 39 and the 0.8 tests.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { setAuto } from "../../src/core/faceModel";
import { ensure360, setLayout } from "../../src/core/head360Edit";

const egg = (cx: number, cy: number, rx: number, ry: number): string => { const k = 0.5523; return `M ${cx - rx} ${cy} C ${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} C ${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} C ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} C ${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} Z`; };
const n2 = (v: number) => +v.toFixed(2);
export function addQuickFaceChar(s: Scene, x: number, y: number, name = "Quick face"): { scene: Scene; id: Id } {
  const r = addStickPerson(s, x, y, 300, name), id = r.id; let out = r.scene;
  const ch = out.nodes[id] as SceneNode & { children: Id[] }, rig = rigOf(ch)!;
  const old = ch.children.filter((c) => /^(Head|Face)$/.test(out.nodes[c]?.name ?? "")), head = old.find((c) => out.nodes[c].name === "Head")!, bind = rig.parts.find((p) => p.node === head)!.bind;
  const R = 33, ink = "#2a1d14", skin = "#f2c9a0", hair = "#5a3b26", hid = id + "_qhead", nodes: Record<Id, SceneNode> = { ...out.nodes };
  for (const c of old) delete nodes[c];
  const kids: Id[] = [];
  const add = (parent: Id, nm: string, d: string, fill: string | null, stroke: { color: string; width: number } | null, list: Id[]): Id => {
    const sid = `${hid}_${nm.replace(/\W+/g, "_")}`; nodes[sid] = { id: sid, kind: "shape", name: nm, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d } as Geom, fill: fill ? { type: "solid", color: fill } : null, stroke } as ShapeNode; list.push(sid); return sid; };
  const grp = (nm: string, build: (gid: Id, list: Id[]) => void) => { const gid = `${hid}_${nm.replace(/\W+/g, "_")}`, list: Id[] = []; build(gid, list); nodes[gid] = { id: gid, kind: "group", name: nm, parent: hid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: list } as SceneNode; kids.push(gid); };
  const line = { color: ink, width: 1.6 };
  add(hid, "Hair back", egg(0, -R * 0.1, R * 1.08, R * 1.05), hair, line, kids);
  add(hid, "Ear L", egg(-R * 0.98, R * 0.08, R * 0.16, R * 0.24), skin, line, kids);
  add(hid, "Ear R", egg(R * 0.98, R * 0.08, R * 0.16, R * 0.24), skin, line, kids);
  add(hid, "Face", egg(0, R * 0.05, R * 0.95, R), skin, line, kids);
  add(hid, "Blush L", egg(-R * 0.5, R * 0.38, R * 0.15, R * 0.08), "#f09a8a", null, kids);
  add(hid, "Blush R", egg(R * 0.5, R * 0.38, R * 0.15, R * 0.08), "#f09a8a", null, kids);
  for (const [sd, sx] of [["L", -1], ["R", 1]] as const) grp(`Eye ${sd}`, (g, l) => { add(g, `Eye white ${sd}`, egg(sx * R * 0.36, R * 0.08, R * 0.17, R * 0.22), "#ffffff", line, l); add(g, `Iris ${sd}`, egg(sx * R * 0.36, R * 0.11, R * 0.09, R * 0.12), "#3b2416", null, l); });
  for (const [sd, sx] of [["L", -1], ["R", 1]] as const) add(hid, `Brow ${sd}`, `M ${n2(sx * R * 0.2)} ${n2(-R * 0.2)} Q ${n2(sx * R * 0.38)} ${n2(-R * 0.32)} ${n2(sx * R * 0.56)} ${n2(-R * 0.2)}`, null, { color: hair, width: 3 }, kids);
  add(hid, "Nose", `M ${n2(-R * 0.03)} ${n2(R * 0.22)} Q ${n2(R * 0.1)} ${n2(R * 0.34)} ${n2(-R * 0.05)} ${n2(R * 0.38)}`, null, { color: "#b9826a", width: 1.8 }, kids);
  add(hid, "Mouth", `M ${n2(-R * 0.25)} ${n2(R * 0.55)} Q 0 ${n2(R * 0.72)} ${n2(R * 0.25)} ${n2(R * 0.55)}`, null, { color: ink, width: 2 }, kids);
  add(hid, "Hair front", `M ${n2(-R * 1.02)} ${n2(-R * 0.05)} C ${n2(-R * 1.05)} ${n2(-R * 0.9)} ${n2(-R * 0.4)} ${n2(-R * 1.15)} 0 ${n2(-R * 1.12)} C ${n2(R * 0.55)} ${n2(-R * 1.12)} ${n2(R * 1.06)} ${n2(-R * 0.85)} ${n2(R * 1.02)} ${n2(-R * 0.05)} C ${n2(R * 0.8)} ${n2(-R * 0.45)} ${n2(R * 0.45)} ${n2(-R * 0.4)} ${n2(R * 0.1)} ${n2(-R * 0.55)} C ${n2(-R * 0.25)} ${n2(-R * 0.4)} ${n2(-R * 0.7)} ${n2(-R * 0.5)} ${n2(-R * 1.02)} ${n2(-R * 0.05)} Z`, hair, line, kids);
  nodes[hid] = { id: hid, kind: "group", name: "head", parent: id, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: kids } as SceneNode;
  nodes[id] = { ...ch, children: ch.children.flatMap((c) => (c === head ? [hid] : old.includes(c) ? [] : [c])) } as SceneNode;
  out = { ...out, nodes };
  out = setRig(out, id, (q) => ({ ...q, parts: [...q.parts.filter((p) => !old.includes(p.node)), { node: hid, bone: q.parts.find((p) => p.node === head)!.bone, bind }], order: q.order ? Object.fromEntries(Object.entries(q.order).map(([k, v]) => [k, (v ?? []).flatMap((c) => (c === head ? [hid] : old.includes(c) ? [] : [c]))])) : q.order }));
  const e = ensure360(out, id); out = setLayout(e.scene, id, "full");
  out = setAuto(out, id, true);
  return { scene: applyRigs(out), id };
}
