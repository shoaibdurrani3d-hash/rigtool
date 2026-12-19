// The bones' skin at a point, through the layer's Subdivision mesh when it has one (core/subdiv): the mesh's points are bent by the skin
// once per pose, a point of the art goes with its triangle (CTA: Low density bends in facets, High smoothly). Without a mesh (tests, a
// Character Mask part) the skin is used directly.
import { skinBlend } from "./skinFast";
import { bendMesh, meshAt, type SubMesh } from "./subdiv";
export interface MeshSkin { b: number[]; k: number; eps: number; mesh?: SubMesh }
const bentC = new WeakMap<object, Float64Array>();
export function bentOf(sk: MeshSkin): Float64Array | null {
  if (!sk.mesh) return null; let bent = bentC.get(sk);
  if (!bent) { bent = bendMesh(sk.mesh, (x, y) => skinBlend(sk.b, sk.k, sk.eps, x, y, sk)); bentC.set(sk, bent); }
  return bent;
}
export function skinAt(sk: MeshSkin, x: number, y: number): [number, number] {
  if (sk.mesh) { const r = meshAt(sk.mesh, bentOf(sk)!, x, y); if (r) return r; }
  return skinBlend(sk.b, sk.k, sk.eps, x, y, sk);
}
