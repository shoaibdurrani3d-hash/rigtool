// Multi-view rigs: switch the view being edited, add drawings for other angles,
// generate ¾ / back views automatically from the front view, 2.5D depth.
import type { RigLayer, RigPart, RigView } from "../engine/types";
import type { P2 } from "../vector/geom";
import { mapPath } from "../vector/geom";
import { uid } from "../engine/project";
import { matchName, partsBox } from "./bones";
import { viewAngle } from "./rigpose";
import type { PartItem } from "./svg";

export const VIEW_ANGLES: [number, string][] = [[0, "Front"], [45, "¾ Front"], [90, "Side"], [135, "¾ Back"], [180, "Back"]];
export const angleName = (a: number) => VIEW_ANGLES.find((v) => v[0] === a)?.[1] || a + "°";

// make views[i] the edited (primary) view; all editing tools work on the primary
export function editView(r: RigLayer, i: number) {
  const vs = r.views || [];
  const v = vs[i];
  if (!v) return;
  vs[i] = { art: r.art, parts: r.parts, joints: r.joints };
  r.art = v.art; r.parts = v.parts; r.joints = v.joints;
  r.views = vs;
}

// 2.5D depth from part names (art units toward the viewer)
const FEATURE = ["eye", "eyes", "pupil", "mouth", "nose", "brow", "brows", "eyebrow", "glasses", "beard", "mustache", "moustache", "cheek", "cheeks", "blush", "lips", "teeth", "tongue", "freckles"];
export function isFeature(name: string) {
  const t = name.toLowerCase().replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^a-z]+/);
  return t.some((w) => FEATURE.includes(w));
}
export function autoDepth(r: RigLayer) {
  const headR = Math.max(10, Math.hypot(r.joints.headTop[0] - r.joints.neck[0], r.joints.headTop[1] - r.joints.neck[1]) / 2);
  for (const p of r.parts) {
    const n = p.name.toLowerCase();
    if (/nose/.test(n)) p.depth = headR * 1.0;
    else if (isFeature(p.name)) p.depth = headR * 0.8;
    else if (/(back|rear).*hair|hair.*(back|rear)|ponytail|bun/.test(n)) p.depth = -headR * 0.7;
    else if (/hair|fringe|bangs|hat|cap/.test(n)) p.depth = headR * 0.25;
    else if (/\bears?\b/.test(n)) p.depth = -headR * 0.1;
    else if (matchName(p.name).group === "torso" && /tie|button|pocket|logo/.test(n)) p.depth = headR * 0.4;
  }
}

function mapItems(items: PartItem[], f: (x: number, y: number) => P2): PartItem[] {
  return items.map((it) => {
    if (it.kind === "vector") return { ...it, paths: it.paths.map((p) => mapPath(p, f)), appearance: JSON.parse(JSON.stringify(it.appearance)) };
    // bitmaps: transform the placement (affine maps exactly)
    const o = f(it.m[4], it.m[5]), ex = f(it.m[4] + it.m[0], it.m[5] + it.m[1]), ey = f(it.m[4] + it.m[2], it.m[5] + it.m[3]);
    return { ...it, m: [ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]] };
  });
}

// A starting drawing for another angle, made from the front view: ¾ views squash
// the body and slide the face features toward the turn (by their depth); back
// views mirror the front and hide the face features. Edit it like any view.
export function generateView(r: RigLayer, angle: number): RigView | null {
  const all: RigView[] = [{ art: r.art, parts: r.parts, joints: r.joints }, ...(r.views || [])];
  const front = all.find((v) => viewAngle(v.art) === 0);
  if (!front) return null;
  const box = partsBox(front.parts);
  const cx = front.joints.neck ? (front.joints.neck[0] + front.joints.hip[0]) / 2 : (box.x0 + box.x1) / 2;
  const back = angle > 90, a = (angle * Math.PI) / 180;
  const squash = angle === 0 || angle === 180 ? 1 : 0.82;
  const turn = Math.sin(a);                       // ¾: features slide toward the facing side (screen right)
  const headR = Math.max(10, Math.hypot(front.joints.headTop[0] - front.joints.neck[0], front.joints.headTop[1] - front.joints.neck[1]) / 2);
  const parts: RigPart[] = front.parts.map((p) => {
    const dep = p.depth ?? (isFeature(p.name) ? headR * 0.8 : 0);
    const f = (sh: number) => (x: number, y: number): P2 => {
      let dx = (x - cx) * squash;
      if (back) dx = -dx;
      return [cx + dx + sh, y];
    };
    const baseShift = turn * dep * 0.45 * (back ? -1 : 1);
    // face features drawn inside a head group (eyes, mouth… not on their own layers):
    // small shapes within the head slide like features, and vanish from behind
    const inner = p.bone === "HEAD" && !/hair|hat|cap/i.test(p.name) ? innerFeatures(p.items) : new Set<number>();
    const items: PartItem[] = [];
    p.items.forEach((it, i) => {
      if (inner.has(i)) { if (!back) items.push(...mapItems([it], f(baseShift + turn * headR * 0.32))); }
      else items.push(...mapItems([it], f(baseShift)));
    });
    return { ...p, id: uid("part"), items, visible: back && (isFeature(p.name) || dep > headR * 0.5) ? false : p.visible };
  });
  const joints: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(front.joints)) {
    let dx = (v[0] - cx) * squash;
    if (back) dx = -dx;
    joints[k] = [cx + dx, v[1]];
  }
  return { art: { ...front.art, view: "front", angle }, parts, joints };
}

// indices of small shapes lying inside the part's biggest shape (eyes, nose, mouth, brows)
function innerFeatures(items: PartItem[]): Set<number> {
  const boxes = items.map((it) => {
    if (it.kind !== "vector") return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of it.paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    return isFinite(x0) ? { x0, y0, x1, y1, a: (x1 - x0) * (y1 - y0) } : null;
  });
  const big = boxes.reduce((b, q) => (q && (!b || q.a > b.a) ? q : b), null as (typeof boxes)[number]);
  const out = new Set<number>();
  if (!big || items.length < 3) return out;
  boxes.forEach((q, i) => {
    if (!q || q === big) return;
    const inside = q.x0 >= big.x0 - 1 && q.x1 <= big.x1 + 1 && q.y0 >= big.y0 - 1 && q.y1 <= big.y1 + 1;
    if (inside && q.a < big.a * 0.15) out.add(i);
  });
  return out;
}
