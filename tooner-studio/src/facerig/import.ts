// Face rig import: an SVG whose groups / shapes are named with the face naming scheme
//
//   part        eye_L  eye_R  brow_L  brow_R  ear_L  ear_R  cheek_L  cheek_R
//               head  nose  mouth  hair_front  hair_back  acc (glasses, hat...)
//   sub-part    eye_L--white  eye_L--pupil  eye_L--shine  eye_L--lid_top
//               mouth--inner  mouth--teeth_top  mouth--teeth_bottom  mouth--tongue
//   shape key   mouth__open  mouth__smile  mouth--inner__wide  eye_L--lid_top__blink
//
// Any part can be left out. A single eye / brow / ear / cheek is mirrored for the
// other side. Everything is scaled so the head is 100 units in radius, centred.
import type { FRPart, FRRole, FRSub } from "../engine/types";
import type { VPath } from "../vector/geom";
import { bbox, mapPath } from "../vector/geom";
import { cleanName, collect, findFirst, mul, ownStyle, parseCss, parseTransform, parseXml, walkAll, type Mat, type PartItem, type Style, type VecItem, type XNode } from "../rig/svg";
import { align, ptsOf, samplePath, toPath } from "./morph";
import { addPoses } from "./poses";
import { newStroke } from "../vector/stroke";

const ROLE_RE = /^(head|face|ears?|eyes?|eyebrows?|brows?|nose|cheeks?|blush|mouth|hair[_ -]?front|hair[_ -]?back|hair|bangs|acc\w*|glasses|hat)(?:[_ -](L|R|left|right))?(?:--((?:[a-z0-9]|_(?!_))+))?(?:__([a-z0-9_]+))?$/i;
const SUB_NAMES = new Set(["white", "pupil", "iris", "shine", "highlight", "lid_top", "lid_bottom", "lid", "lash", "lashes", "inner", "teeth_top", "teeth_bottom", "teeth", "tongue", "line", "lips", "main"]);
const SUB_ALIAS: Record<string, string> = { iris: "pupil", highlight: "shine", lid: "lid_top", lashes: "lash", teeth: "teeth_top", lips: "line" };
export const DEPTH: Record<FRRole, number> = { head: 0, ear: 0, eye: 0, brow: 2, nose: 24, cheek: 0, mouth: 0, hair_front: 0, hair_back: 0, acc: 6 };
const ORDER: FRRole[] = ["hair_back", "ear", "head", "cheek", "eye", "brow", "nose", "mouth", "hair_front", "acc"];

function roleOf(s: string): FRRole {
  const r = s.toLowerCase().replace(/[ -]/g, "_");
  if (r === "face" || r === "head") return "head";
  if (r.startsWith("ear")) return "ear";
  if (r.startsWith("eyebrow") || r.startsWith("brow")) return "brow";
  if (r.startsWith("eye")) return "eye";
  if (r.startsWith("cheek") || r === "blush") return "cheek";
  if (r === "hair_back") return "hair_back";
  if (r.startsWith("hair") || r === "bangs") return "hair_front";
  if (r === "nose") return "nose";
  if (r === "mouth") return "mouth";
  return "acc";
}
interface Ctx { role: FRRole; side: "L" | "R" | ""; sub: string; key: string; acc: string }
function parseName(n: string, parent: Ctx | null): Ctx | null {
  const m = ROLE_RE.exec(n.trim());
  if (m) {
    const role = roleOf(m[1]);
    const side = m[2] ? (m[2][0].toUpperCase() as "L" | "R") : parent && parent.role === role ? parent.side : "";
    const sub = m[3] ? (SUB_ALIAS[m[3].toLowerCase()] || m[3].toLowerCase()) : parent && parent.role === role ? parent.sub : "main";
    return { role, side, sub, key: m[4] ? m[4].toLowerCase() : parent && parent.role === role && parent.sub === sub ? parent.key : "", acc: role === "acc" ? m[1].toLowerCase() : "" };
  }
  if (!parent) return null;
  // inside a part group: "white", "pupil", "__open", "white__blink"...
  const k = /^([a-z0-9_]+?)?(?:__([a-z0-9_]+))?$/i.exec(n.trim().replace(/^--/, ""));
  if (k && k[1] && SUB_NAMES.has(k[1].toLowerCase())) return { ...parent, sub: SUB_ALIAS[k[1].toLowerCase()] || k[1].toLowerCase(), key: k[2] ? k[2].toLowerCase() : "" };
  if (k && !k[1] && k[2]) return { ...parent, key: k[2].toLowerCase() };
  return null;
}

type Bucket = { base: VecItem[]; keys: Record<string, VecItem[]> };
export interface FaceImport { parts: FRPart[]; warnings: string[] }

export function importFaceSvg(text: string, setName = "My face"): FaceImport {
  const doc = parseXml(text);
  const svg = findFirst(doc, "svg");
  if (!svg) throw new Error("not an SVG file");
  const warnings: string[] = [];
  let css: Record<string, Style> = {};
  walkAll(svg, (n) => { if (n.tag === "style") css = { ...css, ...parseCss(n.text) }; });
  const ids: Record<string, XNode> = {};
  walkAll(svg, (n) => { if (n.attrs.id) ids[n.attrs.id] = n; });
  const vb = (svg.attrs.viewBox || "").split(/[\s,]+/).map(Number);
  const base: Mat = vb.length === 4 ? [1, 0, 0, 1, -vb[0], -vb[1]] : [1, 0, 0, 1, 0, 0];
  const nameOf = (c: XNode) => cleanName(c.attrs["data-name"] || c.attrs["inkscape:label"] || c.attrs.id || "");
  const buckets = new Map<string, Bucket>();      // "role|side|sub|acc"
  const hasMatch = (n: XNode, ctx: Ctx | null): boolean => n.children.some((c) => !!parseName(nameOf(c), ctx) || hasMatch(c, ctx));
  const put = (ctx: Ctx, n: XNode, m: Mat, st: Style) => {
    const items: PartItem[] = [];
    collect(n, m, st, items, css, ids, warnings, 1);
    const vec = items.filter((i): i is VecItem => i.kind === "vector");
    if (items.length > vec.length) warnings.push("Images inside face parts were skipped: use vector shapes.");
    if (!vec.length) return;
    const id = [ctx.role, ctx.side, ctx.sub, ctx.acc].join("|");
    const b = buckets.get(id) || { base: [], keys: {} };
    if (ctx.key) (b.keys[ctx.key] = b.keys[ctx.key] || []).push(...vec); else b.base.push(...vec);
    buckets.set(id, b);
  };
  const walk = (n: XNode, m: Mat, st: Style, ctx: Ctx | null) => {
    for (let c of n.children) {
      if (["defs", "style", "title", "desc", "metadata", "clipPath", "mask", "symbol", "linearGradient", "radialGradient", "pattern", "filter"].includes(c.tag)) continue;
      let own = ownStyle(c, css);
      const named = parseName(nameOf(c), ctx);
      if ({ ...st, ...own }.display === "none" || c.attrs.display === "none") {
        if (!named?.key) continue;
        // shape keys are often hidden layers: use them anyway
        c = { ...c, attrs: { ...c.attrs, display: "", style: (c.attrs.style || "").replace(/display\s*:\s*none;?/g, "") } };
        own = ownStyle(c, css);
      }
      const next = named || ctx;
      const deeper = c.tag === "g" && hasMatch(c, next);
      if (deeper) { walk(c, mul(m, parseTransform(c.attrs.transform)), { ...st, ...own }, next); continue; }
      if (next) put(next, c, m, st);
      else if (c.tag === "g") walk(c, mul(m, parseTransform(c.attrs.transform)), { ...st, ...own }, null);
    }
  };
  walk(svg, base, ownStyle(svg, css), null);
  if (!buckets.size) throw new Error("no named face parts found. Name groups like eye_L, brow_R, mouth, head (see the template).");

  // ---- normalise: head centre at 0,0, radius 100
  const all: VPath[] = [];
  let headPaths: VPath[] = [];
  for (const [id, b] of buckets) { const ps = b.base.flatMap((i) => i.paths); all.push(...ps); if (id.startsWith("head|")) headPaths.push(...ps); }
  if (!headPaths.length) headPaths = all;
  const hb = bbox(headPaths);
  const cx = (hb.x0 + hb.x1) / 2, cy = (hb.y0 + hb.y1) / 2;
  const R = Math.max(1, Math.max(hb.x1 - hb.x0, hb.y1 - hb.y0) / 2) * (buckets.has("head|||") || [...buckets.keys()].some((k) => k.startsWith("head|")) ? 1 : 1.15);
  const k = 100 / R;
  const norm = (it: VecItem): VecItem => ({
    kind: "vector", paths: it.paths.map((p) => mapPath(p, (x, y) => [(x - cx) * k, (y - cy) * k])),
    appearance: { items: it.appearance.items.map((a) => (a.kind === "stroke" ? { ...a, width: a.width * k } : a)) }
  });

  // ---- split / mirror sides, build parts
  type Acc = { role: FRRole; side: "L" | "R" | ""; acc: string; subs: Map<string, Bucket> };
  const parts = new Map<string, Acc>();
  const sided = new Set<FRRole>(["eye", "brow", "ear", "cheek"]);
  const cxOf = (items: VecItem[]) => { const b = bbox(items.flatMap((i) => i.paths)); return (b.x0 + b.x1) / 2; };
  for (const [id, b0] of buckets) {
    const [role, side0, sub, acc] = id.split("|") as [FRRole, "L" | "R" | "", string, string];
    const b: Bucket = { base: b0.base.map(norm), keys: Object.fromEntries(Object.entries(b0.keys).map(([kk, v]) => [kk, v.map(norm)])) };
    const targets: ["L" | "R" | "", Bucket][] = [];
    if (sided.has(role) && !side0) {
      // one drawing with both sides: split by which side of the centre each shape is on
      const L = b.base.filter((i) => cxOf([i]) < 0), Rr = b.base.filter((i) => cxOf([i]) >= 0);
      const pick = (src: VecItem[]) => src.map((i) => b.base.indexOf(i));
      const sub2 = (idx: number[]): Bucket => ({ base: idx.map((i) => b.base[i]), keys: Object.fromEntries(Object.entries(b.keys).map(([kk, v]) => [kk, idx.map((i) => v[i]).filter(Boolean)])) });
      if (L.length) targets.push(["L", sub2(pick(L))]);
      if (Rr.length) targets.push(["R", sub2(pick(Rr))]);
    } else targets.push([side0, b]);
    for (const [side, bb] of targets) {
      const pid = [role, side, acc].join("|");
      const P = parts.get(pid) || { role, side, acc, subs: new Map() };
      const prev = P.subs.get(sub);
      if (prev) { prev.base.push(...bb.base); for (const [kk, v] of Object.entries(bb.keys)) (prev.keys[kk] = prev.keys[kk] || []).push(...v); }
      else P.subs.set(sub, bb);
      parts.set(pid, P);
    }
  }
  // mirror a missing side
  const mirrorItem = (it: VecItem): VecItem => ({ ...it, paths: it.paths.map((p) => mapPath(p, (x, y) => [-x, y])) });
  for (const role of sided) {
    for (const [have, want] of [["L", "R"], ["R", "L"]] as const) {
      const src = parts.get([role, have, ""].join("|"));
      if (src && !parts.get([role, want, ""].join("|"))) {
        const subs = new Map<string, Bucket>();
        for (const [sn, sb] of src.subs) subs.set(sn, { base: sb.base.map(mirrorItem), keys: Object.fromEntries(Object.entries(sb.keys).map(([kk, v]) => [kk, v.map(mirrorItem)])) });
        parts.set([role, want, ""].join("|"), { role, side: want, acc: "", subs, mirrored: true } as Acc & { mirrored: boolean });
      }
    }
  }
  let n = 0;
  const out: FRPart[] = [];
  for (const P of [...parts.values()].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.side.localeCompare(b.side))) {
    const sub: FRSub[] = [...P.subs.entries()].map(([name, b]) => ({ name, items: b.base, keys: b.keys }));
    const bb = bbox(sub.flatMap((s) => s.items.flatMap((i) => i.paths)));
    out.push({
      id: "fp" + (n++) + "_" + P.role + P.side, role: P.role, side: P.side, visible: true,
      name: (P.acc || P.role).replace(/_/g, " ") + (P.side ? " " + P.side : ""),
      sub, anchor: [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], dx: 0, dy: 0, scale: 1, rot: 0, depth: DEPTH[P.role],
      ...((P as Acc & { mirrored?: boolean }).mirrored ? { mirrored: true } : {})
    });
    finishPart(out[out.length - 1]);
  }
  void setName;
  return { parts: out, warnings: Array.from(new Set(warnings)) };
}

// morph-ready: features (and anything with drawn poses) become dense outlines,
// every pose matched point for point with the rest shape
function densify(s: FRSub): FRSub {
  const items = s.items.map((it) => ({ ...it, paths: it.paths.map((p) => toPath(samplePath(p), p.closed)) }));
  const keys: Record<string, VecItem[]> = {};
  for (const [kn, v] of Object.entries(s.keys)) {
    keys[kn] = items.map((it, i) => {
      const ki = v[i];
      if (!ki) return it;
      return { ...ki, paths: it.paths.map((p, j) => { const q = ki.paths[j]; if (!q) return p; return toPath(align(ptsOf(p), samplePath(q, p.nodes.length), p.closed), p.closed); }) };
    });
  }
  return { ...s, items, keys };
}
// a mouth drawn as a single line gets an opening under it (so it can talk)
function autoInner(P: FRPart) {
  if (P.role !== "mouth" || P.sub.some((q) => q.name === "inner")) return;
  const line = P.sub.find((q) => q.name === "line") || P.sub.find((q) => q.name === "main" && q.items.some((i) => i.paths.some((p) => !p.closed)));
  const lp = line?.items.flatMap((i) => i.paths).find((p) => !p.closed && p.nodes.length > 1);
  if (!line || !lp) return;
  const top = ptsOf(lp), lens = [...top, ...top.slice(1, -1).reverse()];
  const st = line.items[0].appearance.items.find((a) => a.kind === "stroke");
  const col = st && st.paint.type === "solid" ? st.paint.color : "#1d1d1d", w = st && st.kind === "stroke" ? st.width : 4;
  const inner: FRSub = { name: "inner", keys: {}, items: [{ kind: "vector", paths: [toPath(lens, true)], appearance: { items: [
    { kind: "fill", on: true, paint: { type: "solid", color: "#5c1e2a" }, opacity: 1, rule: "nonzero" },
    { ...newStroke(col, w), cap: "round", join: "round" }
  ] } }] };
  if (line.name === "main") line.name = "line";
  P.sub.unshift(inner);
}
export function finishPart(P: FRPart): FRPart {
  const feature = P.role === "eye" || P.role === "brow" || P.role === "mouth";
  P.sub = P.sub.map((q) => (feature || Object.keys(q.keys).length ? densify(q) : q));
  autoInner(P);
  addPoses(P);
  return P;
}
