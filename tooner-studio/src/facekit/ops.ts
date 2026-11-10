// Face Kit edits used by the panel / timeline (pure functions on the layer).
import type { Ease, FaceKitLayer, FKPart } from "../engine/types";
import { canonical, layerShape } from "./kit";
import { affB, bbox, flatB } from "./bez";

let seq = 0;
const nid = (p: string) => p + Date.now().toString(36) + (seq++).toString(36);
export interface Anim { ease: Ease; frames: number; hold?: number; back?: boolean }   // hold = frames the pose stays; back = return to the pose before after it
// put a pose key on parts (replaces a key at the same time)
export function setPose(L: FaceKitLayer, partIds: string[], pose: string, t: number, A: Anim, src?: string, fps = 30) {
  for (const id of partIds) {
    const part = L.parts.find((p) => p.id === id);
    if (!part || !part.poses.includes(pose)) continue;
    const before = (L.poseKeys[id] || []).filter((k) => k.t < t - 1e-4).pop()?.v ?? part.rest;
    const list = (L.poseKeys[id] || []).filter((k) => Math.abs(k.t - t) > 1e-4);
    list.push({ t, v: pose, ease: A.ease, frames: A.frames, ...(src ? { src } : {}) });
    // the end key (like a pose clip): the pose holds, then blends back (or just stays)
    if (A.hold && A.hold > 0) {
      const te = t + (A.frames + A.hold) / fps;
      const rest = list.filter((k) => !(k.t > t + 1e-4 && k.t <= te + 1e-4 && k.src === src && src));
      rest.push({ t: te, v: A.back === false ? pose : before, ease: A.ease, frames: A.back === false ? 0 : Math.max(1, A.frames), ...(src ? { src } : {}) });
      L.poseKeys[id] = rest.sort((a, b) => a.t - b.t);
    } else L.poseKeys[id] = list.sort((a, b) => a.t - b.t);
  }
}
const MOUTH_FOR: Record<string, string[]> = { angry: ["angry", "frown"], sad: ["sad", "frown"], bored: ["bored", "neutral", "rest"], happy: ["happy", "smile"], neutral: ["neutral", "rest"], surprised: ["O", "surprised"] };
// a whole-face expression: eyes + brows take the pose of that name, the mouth a matching one
export function expressionNames(L: FaceKitLayer): string[] {
  const eyes = L.parts.find((p) => p.kind === "eye");
  return eyes ? eyes.poses : [];
}
export function applyExpression(L: FaceKitLayer, name: string, t: number, A: Anim, fps = 30): string {
  const id = nid("xp");
  const ids = L.parts.filter((p) => (p.kind === "eye" || p.kind === "brow" || p.kind === "nose") && p.poses.includes(name)).map((p) => p.id);
  setPose(L, ids, name, t, A, id, fps);
  const mouth = L.parts.find((p) => p.kind === "mouth");
  if (mouth) { const m = [name, ...(MOUTH_FOR[name.toLowerCase()] || [])].find((q) => mouth.poses.includes(q)); if (m) setPose(L, [mouth.id], m, t, A, id, fps); }
  L.exprs = [...(L.exprs || []), { id, name, t }];
  return id;
}
export function exprSpan(L: FaceKitLayer, id: string, fps: number): [number, number] {
  const e = (L.exprs || []).find((q) => q.id === id);
  let a = e ? e.t : Infinity, b = e ? e.t + 0.3 : -Infinity;
  for (const list of Object.values(L.poseKeys)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t + Math.max(1, k.frames) / fps); }
  for (const list of Object.values(L.tracks)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t); }
  for (const q of L.blinks || []) if (q.id === id) { a = Math.min(a, q.t); b = Math.max(b, q.t + q.frames / fps); }
  return [a, Math.max(b, a + 0.25)];
}
// drag a block's end: its last keys move (the hold gets longer / shorter)
export function trimExpr(L: FaceKitLayer, id: string, newEnd: number, fps: number) {
  let last = -Infinity, first = Infinity;
  for (const list of Object.values(L.poseKeys)) for (const k of list) if (k.src === id) { last = Math.max(last, k.t); first = Math.min(first, k.t); }
  for (const list of Object.values(L.tracks)) for (const k of list) if (k.src === id) { last = Math.max(last, k.t); first = Math.min(first, k.t); }
  if (!isFinite(last) || last - first < 1e-4) return;
  const to = Math.max(first + 1 / fps, newEnd);
  for (const k of Object.keys(L.poseKeys)) { for (const q of L.poseKeys[k]) if (q.src === id && Math.abs(q.t - last) < 1e-4) q.t = to; L.poseKeys[k].sort((a, b) => a.t - b.t); }
  for (const k of Object.keys(L.tracks)) { for (const q of L.tracks[k]) if (q.src === id && Math.abs(q.t - last) < 1e-4) q.t = to; L.tracks[k].sort((a, b) => a.t - b.t); }
}
// bake: the block's keys become ordinary keys you edit one by one (the block goes away)
export function bakeExpr(L: FaceKitLayer, id: string) {
  for (const list of Object.values(L.poseKeys)) for (const k of list) if (k.src === id) delete k.src;
  for (const list of Object.values(L.tracks)) for (const k of list) if (k.src === id) delete k.src;
  const b = (L.blinks || []).filter((q) => q.id === id);
  for (const q of b) for (const p of L.parts.filter((x) => x.kind === "eye")) {          // a baked blink becomes lid keys
    const k = "fk." + p.id + ".close", d = q.frames / 30;
    L.tracks[k] = [...(L.tracks[k] || []), { t: q.t, v: 0, ease: "smooth" as const }, { t: q.t + d / 2, v: 1, ease: "smooth" as const }, { t: q.t + d, v: 0, ease: "smooth" as const }].sort((x, y) => x.t - y.t);
    L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
  }
  L.blinks = (L.blinks || []).filter((q) => q.id !== id);
  L.exprs = (L.exprs || []).filter((q) => q.id !== id);
}
export function removeExpr(L: FaceKitLayer, id: string) {
  for (const k of Object.keys(L.poseKeys)) L.poseKeys[k] = L.poseKeys[k].filter((q) => q.src !== id);
  for (const k of Object.keys(L.tracks)) L.tracks[k] = L.tracks[k].filter((q) => q.src !== id);
  L.blinks = (L.blinks || []).filter((q) => q.id !== id);
  L.exprs = (L.exprs || []).filter((q) => q.id !== id);
}
export function moveExpr(L: FaceKitLayer, id: string, dt: number) {
  for (const k of Object.keys(L.poseKeys)) { for (const q of L.poseKeys[k]) if (q.src === id) q.t += dt; L.poseKeys[k].sort((a, b) => a.t - b.t); }
  for (const k of Object.keys(L.tracks)) { for (const q of L.tracks[k]) if (q.src === id) q.t += dt; L.tracks[k].sort((a, b) => a.t - b.t); }
  for (const q of L.blinks || []) if (q.id === id) q.t += dt;
  for (const e of L.exprs || []) if (e.id === id) e.t += dt;
}
// a keyed blink (both lids close and open over `frames`)
export function blinkKeys(L: FaceKitLayer, t: number, _fps: number, frames = 6) {
  // a blink is its own little layer: it closes the lids on top of whatever they do, so your
  // lid animation before and after it stays exactly as it was
  const id = nid("bl");
  L.blinks = [...(L.blinks || []), { id, t, frames }];
  L.exprs = [...(L.exprs || []), { id, name: "Blink", t }];
}
// new art, same animation: parts match by kind + side, layers by role
export function replaceArt(L: FaceKitLayer, parts: FKPart[], radius: number): string[] {
  const notes: string[] = [];
  const next = parts.map((np) => {
    const old = L.parts.find((p) => p.kind === np.kind && p.side === np.side);
    if (!old) return np;
    if (old.id !== np.id) {
      if (L.poseKeys[old.id]) { L.poseKeys[np.id] = L.poseKeys[old.id]; delete L.poseKeys[old.id]; }
    }
    for (const nl of np.layers) {
      const ol = old.layers.find((l) => l.role === nl.role);
      if (!ol) continue;
      nl.visible = ol.visible;
      if (ol.pathKeys?.length) notes.push(`${np.name} · ${nl.name}: path keyframes were cleared (the new drawing has different points).`);
    }
    const lost = (L.poseKeys[np.id] || []).filter((k) => !np.poses.includes(k.v));
    if (lost.length) notes.push(`${np.name}: ${lost.length} key(s) use poses the new file doesn't have (${[...new Set(lost.map((k) => k.v))].join(", ")}).`);
    return np;
  });
  L.parts = next;
  L.radius = radius;
  return notes;
}
// path keyframe at t for a layer (full offset list at the layer's resolution)
export function pathKeyLen(part: FKPart, role: string): number {
  const l = part.layers.find((q) => q.role === role);
  if (!l) return 0;
  const C = canonical(l, part), any = Object.values(C)[0];
  return any ? flatB(any).length : 0;
}

// ---- path keyframes (AE style): the offset list a layer has at t, and writing one
import { easeU } from "../engine/keys";
import type { FKLayerDef } from "../engine/types";
import type { Bez } from "./bez";
// offsets of the keys made on `pose` (or the older keys made before poses were tracked)
export function pathOffsetAt(l: FKLayerDef, t: number, n: number, pose?: string): number[] {
  const pk = (l.pathKeys || []).filter((k) => k.d.length === n && (k.pose === pose || (pose !== undefined && k.pose === undefined && !(l.pathKeys || []).some((q) => q.pose === pose))));
  if (!pk.length) return new Array(n).fill(0);
  let j = -1;
  for (let i = 0; i < pk.length; i++) if (pk[i].t <= t + 1e-6) j = i;
  if (j < 0) return pk[0].d.slice();
  if (j === pk.length - 1) return pk[j].d.slice();
  const a = pk[j], b = pk[j + 1], u = easeU(b.ease || "smooth", (t - a.t) / Math.max(1e-6, b.t - a.t));
  return a.d.map((v, i) => v + (b.d[i] - v) * u);
}
export function setPathKey(l: FKLayerDef, t: number, d: number[], pose?: string) {
  // the old untracked keys of this layer join the pose they are edited on
  const keys = (l.pathKeys || []).filter((k) => k.d.length === d.length).map((k) => (k.pose === undefined && pose !== undefined ? { ...k, pose } : k));
  const rest = keys.filter((k) => !(Math.abs(k.t - t) <= 1e-4 && k.pose === pose));
  rest.push({ t, d: d.map((v) => Math.round(v * 1000) / 1000), ease: "smooth", ...(pose !== undefined ? { pose } : {}) });
  l.pathKeys = rest.sort((a, b) => a.t - b.t);
}
// editable points of a shape: anchors (moving one carries its two handles) and handles
// `at` = flat index of the point's x; `moves` = flat x-indices that move with it
export interface EditPt { kind: "a" | "h"; at: number; moves: number[]; p: [number, number]; anchor?: [number, number]; anchorAt?: number; opp?: number; layer?: string }
export function editPoints(b: Bez): EditPt[] {
  const out: EditPt[] = [], n = b.segs.length;
  const A = (j: number) => (j === 0 ? 0 : 2 + (j - 1) * 6 + 4);           // anchor j (0 = start)
  const P = (i: number): [number, number] => i === 0 ? b.start : b.segs[Math.floor((i - 2) / 6)][((i - 2) % 6) / 2];
  const count = b.closed ? n : n + 1;
  const outH = (j: number) => (j < n ? 2 + j * 6 : -1);                    // handle leaving anchor j
  const inH = (j: number) => (j > 0 ? 2 + (j - 1) * 6 + 2 : b.closed && n ? 2 + (n - 1) * 6 + 2 : -1);   // handle arriving at anchor j
  for (let j = 0; j < count; j++) {
    const moves = [A(j)];
    if (outH(j) >= 0) moves.push(outH(j));
    if (inH(j) >= 0) moves.push(inH(j));
    if (b.closed && j === 0 && n) moves.push(A(n));                         // the closing point is the start point
    out.push({ kind: "a", at: A(j), moves, p: P(A(j)) });
  }
  for (let j = 0; j < count; j++) {
    const o = outH(j), i = inH(j);
    if (o >= 0) out.push({ kind: "h", at: o, moves: [o], p: P(o), anchor: P(A(j)), anchorAt: A(j), opp: i >= 0 ? i : undefined });
    if (i >= 0 && !(b.closed && j === 0 && false)) out.push({ kind: "h", at: i, moves: [i], p: P(i), anchor: P(A(j)), anchorAt: A(j), opp: o >= 0 ? o : undefined });
  }
  return out;
}

// ---- mirror a part to the other side (shapes, path keys, keyed values: flipped)
const flipB = (b: Bez): Bez => ({ start: [-b.start[0], b.start[1]], closed: b.closed, segs: b.segs.map((s) => s.map((p) => [-p[0], p[1]]) as [P2, P2, P2]) });
type P2 = [number, number];
const FLIP_SUFFIX = /\.(x|rot|lid\.rot|lower\.rot)$/;
export function mirrorPart(L: FaceKitLayer, partId: string): string | null {
  const src = L.parts.find((p) => p.id === partId);
  if (!src || !src.side) return null;
  const dst = L.parts.find((p) => p.kind === src.kind && p.side === (src.side === "L" ? "R" : "L"));
  if (!dst) return null;
  const idMap: Record<string, string> = {};
  dst.layers = src.layers.map((l) => {
    const old = dst.layers.find((q) => q.role === l.role);
    const id = old ? old.id : l.id + "m";
    idMap[l.id] = id;
    const poses: Record<string, Bez> = {};
    for (const [k, b] of Object.entries(l.poses)) poses[k] = flipB(b);
    return {
      ...l, id, poses: poses as FKLayerDef["poses"], style: { ...l.style }, pivot: l.pivot ? [-l.pivot[0], l.pivot[1]] : undefined,
      pathKeys: l.pathKeys?.map((k) => ({ ...k, d: k.d.map((v, i) => (i % 2 === 0 ? -v : v)) }))
    };
  });
  dst.poses = [...src.poses]; dst.rest = src.rest; dst.blink = src.blink;
  L.poseKeys[dst.id] = (L.poseKeys[src.id] || []).map((k) => ({ ...k }));
  // keyed values: fk.<src>.<...> -> fk.<dst>.<...>, sideways moves and rotations flipped
  for (const k of Object.keys(L.tracks)) {
    if (!k.startsWith("fk." + src.id + ".")) continue;
    let rest = k.slice(("fk." + src.id + ".").length);
    const lid = rest.split(".")[0];
    if (idMap[lid]) rest = idMap[lid] + rest.slice(lid.length);
    const nk = "fk." + dst.id + "." + rest, flip = FLIP_SUFFIX.test(k);
    L.tracks[nk] = L.tracks[k].map((q) => ({ ...q, v: flip ? -q.v : q.v }));
    if (L.trackAnim?.[k]) L.trackAnim = { ...L.trackAnim, [nk]: true };
  }
  return dst.name;
}

// ---- your edited shape becomes a pose (next to angry, sad...) or updates one
// save the face as you see it as a pose on several parts at once (both eyes, or the whole face):
// it then plays from the whole-face buttons and both-sides rows like the premade ones
export function saveFacePose(L: FaceKitLayer, partIds: string[], name: string, t: number, fps: number): number {
  let n = 0;
  const src = nid("xp");
  for (const id of partIds) if (savePose(L, id, name, t, fps, false)) { setPose(L, [id], name.trim(), t, { ease: "smooth", frames: 0 }, src); n++; }
  if (n) L.exprs = [...(L.exprs || []), { id: src, name: name.trim(), t }];
  return n;
}
export function savePose(L: FaceKitLayer, partId: string, name: string, t: number, fps: number, key = true): boolean {
  const part = L.parts.find((p) => p.id === partId);
  if (!part || !name.trim()) return false;
  name = name.trim();
  for (const l of part.layers) {
    const s = layerShape(L, part, l, t, fps);
    if (s) l.poses = { ...l.poses, [name]: { start: [...s.start] as P2, closed: s.closed, segs: s.segs.map((g) => g.map((p) => [...p]) as [P2, P2, P2]) } };   // a new object: the matched-shape cache is keyed on it
  }
  if (!part.poses.includes(name)) part.poses = [...part.poses, name];
  // the edits that made it are now part of the pose
  for (const l of part.layers) l.pathKeys = (l.pathKeys || []).filter((k) => Math.abs(k.t - t) > 1e-4);
  if (key) setPose(L, [part.id], name, t, { ease: "smooth", frames: 0 });
  return true;
}
export function updatePose(L: FaceKitLayer, partId: string, pose: string, t: number, fps: number): boolean {
  const part = L.parts.find((p) => p.id === partId);
  if (!part || !part.poses.includes(pose)) return false;
  for (const l of part.layers) {
    const s = layerShape(L, part, l, t, fps);
    if (s) l.poses = { ...l.poses, [pose]: s };
    l.pathKeys = (l.pathKeys || []).filter((k) => k.pose !== pose && k.pose !== undefined);
  }
  return true;
}

// ---- one part file (eyes / brows / mouth / nose): only those parts change, fitted to
// the old ones; poses the new art lacks borrow the old art's motion
export interface PartImportOpts { fit: boolean; borrow: boolean; browsFollow: boolean; head?: boolean }
export function importParts(L: FaceKitLayer, parts: FKPart[], radius: number, o: PartImportOpts): string[] {
  const notes: string[] = [];
  const k0 = L.radius / Math.max(1, radius);
  const restBox = (p: FKPart) => { const bs = p.layers.map((l) => l.poses[p.rest] || Object.values(l.poses)[0]).filter(Boolean); return bs.length ? bbox(bs) : null; };
  const moved: Record<string, [number, number]> = {};
  for (const np0 of parts) {
    if (np0.kind === "head" && !o.head && !parts.every((q) => q.kind === "head")) continue;     // a guide head in a part file
    const old = L.parts.find((p) => p.kind === np0.kind && p.side === np0.side);
    let np = np0;
    // to this face's units, then onto the old part
    const scaleAll = (p: FKPart, m: [number, number, number, number, number, number]) => { for (const l of p.layers) { for (const k of Object.keys(l.poses)) l.poses[k] = affB(l.poses[k], m); if (l.pivot) { const q = affB({ start: l.pivot, segs: [], closed: false }, m).start; l.pivot = q as P2; } } };
    scaleAll(np, [k0, 0, 0, k0, 0, 0]);
    if (old) {
      // fit like with like: the eyeball to the eyeball, a cornea-only (dot) eye to the old cornea...
      const role = ["ball", "cornea", "lip", "browBack", "browFront", "nose", "head"].find((r) => old.layers.some((l) => l.role === r) && np.layers.some((l) => l.role === r));
      const roleBox = (p: FKPart) => { const l = role ? p.layers.find((q) => q.role === role) : undefined; const b = l && (l.poses[p.rest] || Object.values(l.poses)[0]); return b ? bbox([b]) : restBox(p); };
      const ob = roleBox(old), nb = roleBox(np);
      if (o.fit && ob && nb && nb.w > 0 && nb.h > 0) {
        const s = np.kind === "eye" ? Math.sqrt((ob.w * ob.h) / (nb.w * nb.h)) : ob.w / nb.w;
        scaleAll(np, [s, 0, 0, s, ob.cx - nb.cx * s, ob.cy - nb.cy * s]);
      } else if (ob && nb) moved[np.kind + np.side] = [nb.cx - ob.cx, nb.cy - ob.cy];
      // borrow the old art's poses (their motion, moved onto the new drawing)
      if (o.borrow) {
        const lost = old.poses.filter((q) => !np.poses.includes(q));
        for (const pose of lost) {
          let did = false;
          for (const nl of np.layers) {
            const ol = old.layers.find((q) => q.role === nl.role) || (nl.role === "cornea" ? old.layers.find((q) => q.role === "ball") : undefined);
            const nr = nl.poses[np.rest] || Object.values(nl.poses)[0];
            if (!ol || !nr) continue;
            const C = canonical(ol, old), oR = C[old.rest], oP = C[pose];
            if (!oR || !oP) continue;
            nl.poses[pose] = transferPose(nr, oR, oP);
            did = true;
          }
          if (did) np.poses = [...np.poses, pose];
        }
        if (lost.length) notes.push(`${np.name}: ${lost.filter((q) => np.poses.includes(q)).length} pose(s) borrowed from the old art (${lost.join(", ")}). Draw them in your file to replace them.`);
      }
      // same ids so keys, tracks and expressions keep working
      np = { ...np, id: old.id, blink: old.blink, marks: np.marks || old.marks, layers: np.layers.map((l) => { const ol = old.layers.find((q) => q.role === l.role); return ol ? { ...l, id: ol.id, visible: ol.visible } : l; }) };
      for (const ol of old.layers) if (ol.pathKeys?.length && np.layers.some((l) => l.role === ol.role)) notes.push(`${np.name} · ${ol.name}: path keyframes were cleared (new drawing).`);
      L.parts = L.parts.map((p) => (p === old ? np : p));
    } else L.parts.push(np);
  }
  // brows keep their place above eyes that moved
  if (o.browsFollow) for (const [k, d] of Object.entries(moved)) if (k.startsWith("eye")) {
    const brow = L.parts.find((p) => p.kind === "brow" && p.side === k.slice(3));
    if (brow && !parts.some((p) => p.kind === "brow")) for (const l of brow.layers) { const np: typeof l.poses = {}; for (const q of Object.keys(l.poses)) np[q] = affB(l.poses[q], [1, 0, 0, 1, d[0], d[1]]); l.poses = np; }
  }
  return notes;
}
// move a new drawing the way the old one moved from rest to `pose` (each point follows the
// nearest old points, weighted)
export function transferPose(nr: Bez, oR: Bez, oP: Bez): Bez {
  const RA = [oR.start, ...oR.segs.map((s) => s[2])], PA = [oP.start, ...oP.segs.map((s) => s[2])];
  const RAll = flatB(oR), PAll = flatB(oP), pts: P2[] = [];
  for (let i = 0; i < RAll.length; i += 2) pts.push([RAll[i], RAll[i + 1]]);
  const D: P2[] = []; for (let i = 0; i < PAll.length; i += 2) D.push([PAll[i] - RAll[i], PAll[i + 1] - RAll[i + 1]]);
  void RA; void PA;
  const move = (p: P2): P2 => {
    let wx = 0, wy = 0, ws = 0;
    for (let i = 0; i < pts.length; i++) { const d2 = (pts[i][0] - p[0]) ** 2 + (pts[i][1] - p[1]) ** 2 + 1e-3; const w = 1 / (d2 * d2); wx += D[i][0] * w; wy += D[i][1] * w; ws += w; }
    return [p[0] + wx / ws, p[1] + wy / ws];
  };
  return { start: move(nr.start), closed: nr.closed, segs: nr.segs.map((s) => s.map(move) as [P2, P2, P2]) };
}

// copy the left corner mark's settings (and its keyed rotate / scale) to the right one, mirrored
export function mirrorMark(L: FaceKitLayer, mouthId: string, from: "L" | "R" = "L") {
  const m = L.parts.find((p) => p.id === mouthId)?.marks;
  if (!m) return;
  const to = from === "L" ? "R" : "L";
  m[to] = { ...m[from] };
  for (const k of ["rot", "scale"]) {
    const a = "fk." + mouthId + ".mark" + from + "." + k, b = "fk." + mouthId + ".mark" + to + "." + k;
    if (L.tracks[a]) { L.tracks[b] = L.tracks[a].map((q) => ({ ...q, v: k === "rot" ? -q.v : q.v })); if (L.trackAnim?.[a]) L.trackAnim = { ...L.trackAnim, [b]: true }; }
  }
}
