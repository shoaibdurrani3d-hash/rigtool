// Bone Editor › Subdivision › Show Wireframe (owner 2026-12-10, Cartoon Animator "Smoothing with Subdivisions": "the density needs to show
// the mesh the shape of the object or png image like cartoon animator has"). Each layer's mesh hugs its picture / drawing: the layer is
// drawn small into a mask (picture pixels, vector fills and lines), Expand pushes the edge out, the edge is traced (Alignment = how
// closely it follows the outline - more points on the edge), and the triangle grid (Density) is cut to that edge (Area: Mask) or covers
// the layer's whole box (Area: Full Image). Everything is bent by the bones now, so the mesh moves as the art does.
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { ffdParts, targetBox } from "../core/deform";
import { isBoneChar, layerSkin, restrictSkin, skinBindFor, skinPoint, wfOf, type FBone } from "../core/freeBones";
import { layersOf } from "../core/boneChar";
import { layerEdge, layerSubMesh, maskOf } from "../render/layerEdge";
export { layerEdge };      // (moved to render/layerEdge; kept here for older callers)
import { bentOf } from "../core/skinMesh";

type P = [number, number];
const leafs = (sc: Scene, id: Id): ShapeNode[] => { const out: ShapeNode[] = []; const eat = (n: SceneNode | undefined) => { if (!n || n.visible === false) return; if (n.kind === "group") n.children.forEach((c) => eat(sc.nodes[c])); else if (n.kind === "shape") out.push(n); }; eat(sc.nodes[id]); return out; };
void leafs;
// ---------------- drawing: every layer's mesh, bent by the bones now ----------------
export function drawLayerWire(x: CanvasRenderingContext2D, px: number, sc: Scene, m: Modifier, frame: number, cur: Id | null, onlyCur = false) {
  const target = m.targets[0]; if (!sc.nodes[target]) return; const P0 = ffdParts(sc, target, frame), Wt = worldAff(sc, sc.nodes[target]), Wt0 = worldAff(sc, sc.nodes[target], false), char = isBoneChar(sc.nodes[target]);
  for (const layer of layersOf(sc, target)) {
    if (onlyCur && cur && layer !== cur && char) continue;
    const ws = wfOf(m.p, char ? layer : null), B = targetBox(sc, layer); if (!(B.x1 > B.x0 && B.y1 > B.y0)) continue;
    const Lt: Aff = layer === target ? [1, 0, 0, 1, 0, 0] : affMul(affInv(Wt0), worldAff(sc, sc.nodes[layer], false)), fb = P0?.fb ? (char ? restrictSkin(P0.fb, skinBindFor(sc, target, layer, sc.nodes[layer].extra, P0.fb)) : P0.fb) : null;
    const pt = (lx: number, ly: number): P => { const t = affApply(Lt, lx, ly), r = fb ? skinPoint(fb, t[0], t[1]) : t; return affApply(Wt, r[0], r[1]) as P; };
    // (owner 2026-12-20, CTA) the layer's real Subdivision mesh: its triangles, bent by the bones now (the art bends with exactly these)
    const ls = P0?.fb ? layerSkin(sc, target, layer, sc.nodes[layer].extra, P0.fb) : null, msh = ls?.mesh ?? layerSubMesh(sc, target, layer, ws);
    if (msh) { const bent = ls?.mesh ? bentOf(ls)! : msh.V, on = !char || layer === cur || !cur, T = msh.T, q = (i: number) => affApply(Wt, bent[2 * i], bent[2 * i + 1]);
      x.save(); x.beginPath();
      for (let t = 0; t < T.length; t += 3) { const a = q(T[t]), b = q(T[t + 1]), c = q(T[t + 2]); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(c[0], c[1]); x.closePath(); }
      x.fillStyle = on ? "rgba(225,232,120,0.2)" : "rgba(225,232,120,0.1)"; x.fill("nonzero");      // CTA: the mesh's area tinted pale yellow (the Expand band shows round the art)
      x.strokeStyle = on ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)"; x.lineWidth = px; x.stroke(); x.restore(); continue; }
    const edge = ws.a === "full" ? [[[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]] as P[]] : layerEdge(sc, layer, ws.e, ws.g); if (!edge.length) continue;
    let ex0 = Infinity, ey0 = Infinity, ex1 = -Infinity, ey1 = -Infinity; for (const l of edge) for (const [a, b] of l) { ex0 = Math.min(ex0, a); ey0 = Math.min(ey0, b); ex1 = Math.max(ex1, a); ey1 = Math.max(ey1, b); }
    const n = Math.round(6 + ws.d * 6), step = Math.max(B.x1 - B.x0, B.y1 - B.y0) / n, gx0 = B.x0 + Math.floor((ex0 - B.x0) / step) * step, gy0 = B.y0 + Math.floor((ey0 - B.y0) / step) * step;
    const nx = Math.max(1, Math.ceil((ex1 - gx0) / step)), ny = Math.max(1, Math.ceil((ey1 - gy0) / step)), on = !char || layer === cur || !cur;
    const G: P[] = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) G.push(pt(gx0 + i * step, gy0 + j * step)); const g = (i: number, j: number) => G[j * (nx + 1) + i];
    const clip = new Path2D(); for (const l of edge) { l.forEach(([a, b], i) => { const q = pt(a, b); if (i) clip.lineTo(q[0], q[1]); else clip.moveTo(q[0], q[1]); }); clip.closePath(); }
    x.save(); x.clip(clip, "evenodd"); x.strokeStyle = on ? "rgba(120,200,255,0.6)" : "rgba(120,200,255,0.28)"; x.lineWidth = px; x.beginPath();
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const c = g(i, j); if (i < nx) { const r = g(i + 1, j); x.moveTo(c[0], c[1]); x.lineTo(r[0], r[1]); } if (j < ny) { const d = g(i, j + 1); x.moveTo(c[0], c[1]); x.lineTo(d[0], d[1]); } if (i < nx && j < ny) { const e = g(i + 1, j + 1); x.moveTo(c[0], c[1]); x.lineTo(e[0], e[1]); } }
    x.stroke(); x.restore();
    x.save(); x.strokeStyle = on ? "rgba(140,215,255,0.95)" : "rgba(140,215,255,0.45)"; x.lineWidth = 1.4 * px; x.stroke(clip);      // the edge, and its points (Alignment)
    if (on && ws.a !== "full") { x.fillStyle = "rgba(200,235,255,0.9)"; for (const l of edge) for (const [a, b] of l) { const q = pt(a, b); x.fillRect(q[0] - px, q[1] - px, 2 * px, 2 * px); } }
    x.restore();
  }
}

// ---------------- P3 Auto Active Bone (CTA Layer Manager ▾ menu, on by default) ----------------
// a bone that is not on its layer's image map (no point along it lands on the picture / drawing) is made inactive (◉ off): it no longer
// bends the art; a bone on the art is active again. A picture still loading leaves the bone as it was.
export function autoActive(sc: Scene, target: Id, bones: FBone[]): FBone[] {
  const T = sc.nodes[target]; if (!T || !bones.length) return bones; const char = isBoneChar(T), Wt0 = worldAff(sc, T, false), back = new Map<Id, Aff>();
  const onArt = (b: FBone): boolean | null => {
    const layer = char ? b.l : target; if (!layer || !sc.nodes[layer] || sc.nodes[layer].visible === false) return null;      // a hidden layer: left as it is
    const M = maskOf(sc, layer); if (!M || !M.sig.length) return null;
    let Li = back.get(layer); if (!Li) { Li = layer === target ? [1, 0, 0, 1, 0, 0] : affInv(affMul(affInv(Wt0), worldAff(sc, sc.nodes[layer], false))); back.set(layer, Li); }      // target space -> the layer's own
    for (let k = 0; k <= 10; k++) { const u = k / 10, q = affApply(Li, b.h[0] + (b.t[0] - b.h[0]) * u, b.h[1] + (b.t[1] - b.h[1]) * u), i = Math.floor((q[0] - M.x0) / M.cell), j = Math.floor((q[1] - M.y0) / M.cell);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < M.w && y < M.h && M.m[y * M.w + x]) return true; } }      // a pixel of slack
    return false;
  };
  let changed = false; const out = bones.map((b) => { const on = onArt(b); if (on === null || !on === !!b.ia) return b; changed = true; const n = { ...b }; if (on) delete n.ia; else n.ia = true; return n; });
  return changed ? out : bones;
}
// how many edge points a layer's mesh has with these Expand / Alignment values (used by tests/browser/r2mesh.cjs)
export const edgePoints = (sc: Scene, layer: Id, expand: number, align: number) => layerEdge(sc, layer, expand, align).reduce((a, l) => a + l.length, 0);
