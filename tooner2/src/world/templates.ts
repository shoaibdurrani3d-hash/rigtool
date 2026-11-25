// 3D-look world templates: a street (like the owner's street references), a lakeside cabin with a mirror lake, a campsite at night.
import type { Obj3, Scene, World3 } from "../core/types";
import { defaultWorld, newObj, setWorld } from "./engine";

const r = (a: number, b: number) => a + Math.random() * (b - a);
const blob = (cx: number, cz: number, rx: number, rz: number, n = 40, k = 0.18): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, s = 1 + k * Math.sin(a * 3 + 1) + k * 0.6 * Math.sin(a * 5); return [cx + Math.cos(a) * rx * s, cz + Math.sin(a) * rz * s]; });
export function street(): World3 {
  const objs: Obj3[] = [newObj("road", 0, 0, { pts: [[0, -3000], [0, 30000]], opts: { width: 720, crosswalk: 3900 } })];
  const cols = ["#d98a6a", "#e8c89a", "#7ab0c8", "#c87a8a", "#a8b880", "#9a8ac0"];
  for (const side of [-1, 1]) { let z = -400, k = side > 0 ? 3 : 0; while (z < 16000) { const wd = 520 + ((k * 37) % 5) * 90, h = [620, 940, 1500, 2300, 720][k % 5], d = 700;
    objs.push(newObj("building", side * (360 + 300 + d / 2 + 10), z + wd / 2, { rot: side > 0 ? -90 : 90, seed: k, opts: { w: wd, d, h, shop: k % 2 === 0, roof: h < 800 ? "gable" : "flat" }, colors: [cols[k % 6], "#a84a3a", ["#d0504a", "#3a8ac0", "#e0a030"][k % 3]] })); z += wd + 60; k++; } }
  for (let z = 300; z < 14000; z += 1300) { objs.push(newObj("lamp", -420, z)); objs.push(newObj("lamp", 420, z + 650)); objs.push(newObj("roundtree", 480, z + 300)); }
  return { ...defaultWorld(), cam: { x: -60, z: -900, h: 170, yaw: 4, pitch: 3, fov: 55 }, objs, backdrop: [] };
}
export function lakeside(): World3 {
  const objs: Obj3[] = [newObj("lake", 0, 4200, { pts: blob(0, 4200, 2600, 1700) }), newObj("building", 1500, 6400, { rot: -25, opts: { w: 700, d: 520, h: 520, roof: "gable" }, colors: ["#e8d8b0", "#5a3a5a"] })];
  for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2, s = 1.25 + (i % 4) * 0.12, x = Math.cos(a) * 2600 * s, z = 4200 + Math.sin(a) * 1700 * s; if (z < 2000 && Math.abs(x) < 1600) continue; objs.push(newObj(i % 2 ? "pine" : "roundtree", x, z, { s: r(0.9, 1.4) })); }
  objs.push(newObj("bench", -600, 2200, { rot: 10 }), newObj("rock", 700, 2300, { s: 1.2 }));
  return { ...defaultWorld(), cam: { x: 200, z: 300, h: 600, yaw: -6, pitch: 8, fov: 55 }, theme: "golden", objs };
}
export function campsite(): World3 {
  const objs: Obj3[] = [newObj("fire", 0, 2000, { s: 1.4 })];
  [[-500, 2300, 30], [420, 2450, -35], [-80, 1450, 180], [650, 1650, -110]].forEach(([x, z, rot]) => objs.push(newObj("tent", x, z, { rot, colors: [["#f0a35e", "#5a8ac0", "#c0504a", "#7aa050"][Math.floor(Math.random() * 4)]] })));
  objs.push(newObj("bench", -300, 1750, { rot: 40 }), newObj("bench", 300, 1800, { rot: -40 }));
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, rr = 1500 + (i % 3) * 400; objs.push(newObj("pine", Math.cos(a) * rr, 2000 + Math.sin(a) * rr * 0.9, { s: r(1, 1.5) })); }
  objs.push(newObj("lake", -2400, 3000, { pts: blob(-2400, 3000, 700, 450, 30) }));
  return { ...defaultWorld(), cam: { x: 0, z: -1500, h: 1700, yaw: 0, pitch: 30, fov: 50 }, theme: "night", objs };
}
export const WORLD_TEMPLATES: { id: string; label: string; make: () => World3 }[] = [{ id: "w-street", label: "3D street", make: street }, { id: "w-lakeside", label: "3D lakeside cabin", make: lakeside }, { id: "w-campsite", label: "3D campsite (night)", make: campsite }];
export const applyWorldTemplate = (s: Scene, id: string): Scene => setWorld(s, WORLD_TEMPLATES.find((t) => t.id === id)!.make());
