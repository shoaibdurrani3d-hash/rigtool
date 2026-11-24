// Face Kit import: an SVG with face parts drawn as few-point strokes and shapes.
// Reads both naming styles:
//   yours:   group "eye left angry" > "eye ball", "eye brow stroke", "eye brow",
//            "eye cornea", "pupil", group "eye lid inner shadow" (lid + clipped shadow)
//   ours:    "eye_L__angry" > "eye_L_ball", "brow_back", "brow_front", "lid"...
// Poses drawn side by side on a sheet are lined up on their eyeball / lips. Clip
// paths decide what sits inside what (lids inside the eyeball, shadow inside the
// lid); a stroke-only copy of a shape becomes that shape's outline.
import type { FKBez, FKLayerDef, FKPart, FKStyle } from "../engine/types";
import { cleanName, findFirst, mul, parseCss, parseTransform, parseXml, walkAll, type Mat, type Style, type XNode } from "../rig/svg";
import { affB, bbox, ellipseBez, mapB, moveB, parsePath, polyBez, type Bez } from "./bez";

const PART_WORDS: Record<string, FKPart["kind"]> = { eye: "eye", eyes: "eye", brow: "brow", brows: "brow", eyebrow: "brow", eyebrows: "brow", mouth: "mouth", mouths: "mouth", nose: "nose", head: "head", face: "head" };
const SIDE_WORDS: Record<string, "L" | "R"> = { left: "L", l: "L", right: "R", r: "R" };
// layer words (never part of a pose name)
const ROLE_WORDS = new Set(["ball", "eyeball", "white", "sclera", "cornea", "iris", "pupil", "highlight", "shine", "glint", "lid", "lids", "eyelid", "upper", "lower", "bottom", "top", "inner", "inside", "shadow", "stroke", "back", "front", "outline", "fill", "lip", "lips", "teeth", "tooth", "tongue", "opening", "mark", "marks", "line", "shape", "group", "layer", "copy", "path"]);
const ROLE_ORDER: Record<string, string[]> = {
  eye: ["ball", "cornea", "pupil", "shine", "lower", "lid", "lidShadow", "other"],
  brow: ["browBack", "browFront", "other"],
  mouth: ["lip", "teethTop", "teethBottom", "tongue", "other"],
  nose: ["nose", "other"], head: ["head", "other"], other: ["other"]
};
export const ROLE_LABEL: Record<string, string> = { ball: "Eyeball", cornea: "Cornea", pupil: "Pupil", shine: "Highlight", lower: "Lower lid", lid: "Upper lid", lidShadow: "Lid shadow", browBack: "Back stroke", browFront: "Front stroke", lip: "Lips", teethTop: "Teeth (top)", teethBottom: "Teeth (bottom)", tongue: "Tongue", nose: "Nose", head: "Head", other: "Shape" };

const toks = (name: string) => name.toLowerCase().replace(/_x[0-9a-f]{2,4}_/gi, " ").replace(/[_\-.,:/]+/g, " ").replace(/([a-z])(\d)/g, "$1 $2").split(/\s+/).filter(Boolean);
const rawWords = (name: string) => name.replace(/_x[0-9a-f]{2,4}_/gi, " ").replace(/[_\-.:/]+/g, " ").split(/\s+/).filter(Boolean);
function roleOf(kind: FKPart["kind"], name: string, style: FKStyle): string | null {
  const t = new Set(toks(name));
  const has = (...w: string[]) => w.some((x) => t.has(x));
  if (has("brow", "brows", "eyebrow")) return has("stroke", "back", "outline", "shadow") ? "browBack" : "browFront";
  if (kind === "mouth" || has("teeth", "tooth", "tongue", "lip", "lips")) {
    if (has("teeth", "tooth")) return has("bottom", "lower") ? "teethBottom" : "teethTop";
    if (has("tongue")) return "tongue";
    if (has("lip", "lips", "inner", "inside", "opening", "outline") || kind === "mouth") return "lip";
  }
  if (has("ball", "eyeball", "white", "sclera")) return "ball";
  if (has("cornea", "iris")) return "cornea";
  if (has("pupil", "highlight", "shine", "glint")) return style.fill && /^#f{3}(f{3})?$|white/i.test(style.fill) ? "shine" : "pupil";
  if (has("lid", "lids", "eyelid")) return has("lower", "bottom") ? "lower" : has("shadow") ? "lidShadow" : "lid";
  if (kind === "nose") return "nose";
  if (kind === "head") return "head";
  return null;
}
interface Ctx { kind?: FKPart["kind"]; side?: "L" | "R" | ""; pose?: string; inst?: number; groupRole?: string }
interface Emit { kind: FKPart["kind"]; side: "L" | "R" | ""; pose: string; inst: number; role: string | null; name: string; bez: Bez; style: FKStyle; clip: Bez | null; order: number }

function styleFrom(st: Style): FKStyle {
  const col = (v?: string) => (!v || v === "none" ? null : v.startsWith("url") ? "#888888" : v);
  return {
    fill: st.fill === undefined ? "#000000" : col(st.fill), stroke: col(st.stroke),
    width: st["stroke-width"] ? parseFloat(st["stroke-width"]) : 1,
    cap: (st["stroke-linecap"] as FKStyle["cap"]) || "butt", join: (st["stroke-linejoin"] as FKStyle["join"]) || "miter",
    opacity: st.opacity !== undefined ? parseFloat(st.opacity) : 1
  };
}
const PROPS = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "opacity", "display", "clip-path"];
function own(n: XNode, css: Record<string, Style>): Style {
  const st: Style = {};
  for (const p of PROPS) if (n.attrs[p] !== undefined) st[p] = n.attrs[p];
  for (const c of (n.attrs.class || "").split(/\s+/)) if (c && css["." + c]) Object.assign(st, css["." + c]);
  if (n.attrs.style) for (const part of n.attrs.style.split(";")) { const i = part.indexOf(":"); if (i > 0) st[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return st;
}
function shapes(n: XNode): Bez[] {
  const A = (k: string) => parseFloat(n.attrs[k] || "0");
  switch (n.tag) {
    case "path": return parsePath(n.attrs.d || "");
    case "circle": return [ellipseBez(A("cx"), A("cy"), A("r"), A("r"))];
    case "ellipse": return [ellipseBez(A("cx"), A("cy"), A("rx"), A("ry"))];
    case "rect": return [polyBez([[A("x"), A("y")], [A("x") + A("width"), A("y")], [A("x") + A("width"), A("y") + A("height")], [A("x"), A("y") + A("height")]], true)];
    case "line": return [polyBez([[A("x1"), A("y1")], [A("x2"), A("y2")]], false)];
    case "polyline": case "polygon": { const v = (n.attrs.points || "").trim().split(/[\s,]+/).map(Number); const pts: [number, number][] = []; for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]); return pts.length > 1 ? [polyBez(pts, n.tag === "polygon")] : []; }
  }
  return [];
}
const SKIP = new Set(["defs", "style", "title", "desc", "metadata", "clipPath", "mask", "symbol", "linearGradient", "radialGradient", "pattern", "filter", "text", "image"]);

export interface KitImport { parts: FKPart[]; radius: number; warnings: string[] }
export function importKit(text: string): KitImport {
  const doc = parseXml(text), svg = findFirst(doc, "svg");
  if (!svg) throw new Error("not an SVG file");
  const warnings: string[] = [];
  let css: Record<string, Style> = {};
  walkAll(svg, (n) => { if (n.tag === "style") css = { ...css, ...parseCss(n.text) }; });
  const ids: Record<string, XNode> = {};
  walkAll(svg, (n) => { if (n.attrs.id) ids[n.attrs.id] = n; });
  const clipShapes = (ref: string, m: Mat): Bez | null => {
    const id = /url\(\s*#([^)\s]+)\s*\)/.exec(ref || "")?.[1];
    const cp = id ? ids[id] : undefined;
    if (!cp) return null;
    let found: Bez | null = null;
    walkAll(cp, (q) => { if (!found && q !== cp) { const s = shapes(q)[0]; if (s) found = affB(s, mul(m, parseTransform(q.attrs.transform))); } });
    return found;
  };
  const emits: Emit[] = [];
  let inst = 0, order = 0;
  const nameOf = (c: XNode) => cleanName(c.attrs["data-name"] || c.attrs["inkscape:label"] || (c.attrs.id || "").replace(/-\d+$/, ""));
  const walk = (n: XNode, m: Mat, st: Style, ctx: Ctx, clip: Bez | null) => {
    for (const c of n.children) {
      if (SKIP.has(c.tag)) continue;
      const o = own(c, css), st2: Style = { ...st, ...o };
      if (st2.display === "none") continue;
      const m2 = mul(m, parseTransform(c.attrs.transform));
      const clip2 = o["clip-path"] ? clipShapes(o["clip-path"], m2) || clip : clip;
      const name = nameOf(c), T = toks(name);
      if (T.some((w) => /^(background|bg|guides?|labels?|artboard|reference|notes?)$/.test(w))) continue;    // sheet furniture
      // a group naming a part (+ side / pose) starts a new pose instance; sides only for eyes / brows
      const kw = T.find((w) => PART_WORDS[w]);
      const sided = !kw ? ctx.kind === "eye" || ctx.kind === "brow" : PART_WORDS[kw] === "eye" || PART_WORDS[kw] === "brow";
      const sw = sided ? T.find((w) => SIDE_WORDS[w]) : undefined;
      const poseW = rawWords(name).filter((w) => !PART_WORDS[w.toLowerCase()] && !(sided && SIDE_WORDS[w.toLowerCase()]) && !ROLE_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w));
      let next = ctx;
      if (c.tag === "g" && kw && !ROLE_WORDS.has(T[T.length - 1] || "") && (sw || poseW.length || !ctx.kind)) {
        const kind = PART_WORDS[kw];
        // a brow group inside an eye group keeps the eye's instance (so they move together)
        const keepInst = ctx.kind === "eye" && kind === "brow";
        next = { kind, side: sw ? SIDE_WORDS[sw] : ctx.side ?? "", pose: poseW.length ? poseW.join(" ") : ctx.pose, inst: keepInst ? ctx.inst : ++inst, groupRole: undefined };
      } else if (c.tag === "g" && ctx.kind) {
        const r = roleOf(ctx.kind, name, styleFrom(st2));
        if (r === "lid" || r === "lower" || r === "lidShadow") next = { ...ctx, groupRole: r === "lidShadow" ? "lid" : r };
        else if (!kw && poseW.length && !r) next = { ...ctx, pose: ctx.pose ?? poseW.join(" ") };
      } else if (c.tag === "g" && !ctx.kind && poseW.length) next = { ...ctx, pose: poseW.join(" ") };   // e.g. an outer "angry" group
      if (c.tag === "g" || c.tag === "a" || c.tag === "switch") { walk(c, m2, st2, next, clip2); continue; }
      const bs = shapes(c);
      if (!bs.length) continue;
      const style = styleFrom(st2);
      const kind = next.kind || (kw ? PART_WORDS[kw] : "other");
      let role = roleOf(kind, name, style);
      if (!role && next.groupRole) role = next.groupRole;
      emits.push({ kind, side: next.kind ? next.side || (sw ? SIDE_WORDS[sw] : "") : sw ? SIDE_WORDS[sw] : "", pose: next.pose || (poseW.length && !next.kind ? poseW.join(" ") : "rest"), inst: next.inst ?? 0, role, name, bez: affB(bs[0], m2), style, clip: clip2, order: order++ });
      if (bs.length > 1) warnings.push(`"${name || c.tag}" has ${bs.length} separate pieces: only the first is used (join them or name them separately).`);
    }
  };
  walk(svg, [1, 0, 0, 1, 0, 0], own(svg, css), {}, null);
  if (!emits.length) throw new Error("no shapes found");

  // ---- tidy each pose instance
  const near = (a: Bez, b: Bez) => { const A = bbox([a]), B = bbox([b]); return Math.abs(A.x0 - B.x0) + Math.abs(A.x1 - B.x1) + Math.abs(A.y0 - B.y0) + Math.abs(A.y1 - B.y1); };
  const byInst = new Map<number, Emit[]>();
  for (const e of emits) byInst.set(e.inst, [...(byInst.get(e.inst) || []), e]);
  const keep: Emit[] = [];
  for (const list of byInst.values()) {
    const filled = list.filter((e) => e.style.fill);
    // stroke-only copies of a filled shape become its outline
    for (const e of list) {
      if (!e.style.fill && e.style.stroke && e.bez.closed) {
        const twin = filled.find((f) => f !== e && near(f.bez, e.bez) < 2);
        if (twin) { twin.style = { ...twin.style, stroke: e.style.stroke, width: e.style.width, cap: e.style.cap, join: e.style.join }; (e as Emit & { drop?: boolean }).drop = true; }
      }
    }
    const ball = list.find((e) => e.role === "ball"), lid = list.find((e) => e.role === "lid");
    for (const e of list) {
      if ((e as Emit & { drop?: boolean }).drop) continue;
      // unnamed shapes clipped inside the eyeball are lids (above the middle) or lower lids
      if (e.clip && ball && near(e.clip, ball.bez) < 4 && (!e.role || e.role === "lid" && e !== lid)) {
        const b = bbox([e.bez]), bb = bbox([ball.bez]);
        e.role = b.cy > bb.cy ? "lower" : e.role || "lid";
      }
      if (e.clip && lid && e !== lid && near(e.clip, lid.bez) < 4) e.role = "lidShadow";
      if (!e.role) e.role = e.kind === "nose" ? "nose" : e.kind === "head" ? "head" : "other";
      keep.push(e);
    }
  }
  // eyes / brows drawn without a side: split by which side of the face they are on
  const allEyes = keep.filter((e) => (e.kind === "eye" || e.kind === "brow"));
  if (allEyes.some((e) => !e.side)) {
    const midX = bbox(keep.filter((e) => e.kind === "eye" && e.role === "ball").map((e) => e.bez).concat(keep.filter((e) => e.kind === "mouth").map((e) => e.bez))).cx;
    for (const e of allEyes) if (!e.side) e.side = bbox([e.bez]).cx < midX ? "L" : "R";
  }
  // ---- line poses up: every instance moves onto the rest pose's place (anchor: eyeball / lips / itself)
  const partKey = (e: Emit) => (e.role === "browBack" || e.role === "browFront" ? "brow" : e.kind) + "|" + e.side;
  const restName = (poses: string[]) => poses.find((p) => /^(neutral|rest|default|normal|idle|open)$/i.test(p)) || poses[0];
  const anchorOf = (list: Emit[]) => { const a = list.find((e) => e.role === "ball") || list.find((e) => e.role === "lip") || list[0]; return bbox([a.bez]); };
  const groups = new Map<string, Emit[]>();      // part -> emits
  for (const e of keep) groups.set(partKey(e), [...(groups.get(partKey(e)) || []), e]);
  const instOffset = new Map<string, [number, number]>();
  for (const [pk, list] of groups) {
    const poses = [...new Set(list.map((e) => e.pose))], rest = restName(poses);
    // anchor per instance uses everything in that instance (an eye's brow moves with its eyeball)
    const instAnchor = (i: number) => anchorOf(keep.filter((e) => e.inst === i && (pk.startsWith("brow") ? e.side === pk.split("|")[1] : partKey(e) === pk)));
    const restInst = list.find((e) => e.pose === rest)!.inst, R = instAnchor(restInst);
    for (const i of new Set(list.map((e) => e.inst))) {
      const A = instAnchor(i);
      const dx = R.cx - A.cx, dy = Math.abs(R.cy - A.cy) > Math.max(R.h, 20) ? R.cy - A.cy : 0;
      instOffset.set(pk + "#" + i, [dx, dy]);
    }
  }
  // ---- build parts
  const parts: FKPart[] = [];
  let pid = 0;
  for (const [pk, list] of groups) {
    const [kindS, side] = pk.split("|") as [FKPart["kind"], "L" | "R" | ""];
    const kind = kindS as FKPart["kind"];
    const poses = [...new Set(list.map((e) => e.pose))], rest = restName(poses);
    const roles = [...new Set(list.map((e) => e.role!))].sort((a, b) => (ROLE_ORDER[kind] || ROLE_ORDER.other).indexOf(a) - (ROLE_ORDER[kind] || ROLE_ORDER.other).indexOf(b));
    const layers: FKLayerDef[] = roles.map((role, k) => {
      const ofRole = list.filter((e) => e.role === role).sort((a, b) => a.order - b.order);
      const first = ofRole.find((e) => e.pose === rest) || ofRole[0];
      const pz: Record<string, FKBez> = {};
      for (const pose of poses) {
        const e = ofRole.find((q) => q.pose === pose);
        if (e) { const [dx, dy] = instOffset.get(pk + "#" + e.inst) || [0, 0]; pz[pose] = moveB(e.bez, dx, dy); }
      }
      const clipEmit = first.clip ? keep.find((q) => q.inst === first.inst && q !== first && near(q.bez, first.clip!) < 4) : undefined;
      return { id: role + (ofRole.length > 1 && k ? k : ""), role, name: ROLE_LABEL[role] || first.name || role, visible: true, clip: clipEmit?.role || undefined, style: first.style, poses: pz, quality: 1 };
    });
    const part: FKPart = { id: kind + side + (pid++ ? "" : ""), kind, side, name: ({ eye: "Eye", brow: "Brow", mouth: "Mouth", nose: "Nose", head: "Head", other: "Shapes" } as Record<string, string>)[kind] + (side ? " " + side : ""), visible: true, layers, poses, rest };
    fillMissing(part);
    if (kind === "eye") { for (const l of part.layers) if ((l.role === "lid" || l.role === "lower" || l.role === "cornea" || l.role === "pupil" || l.role === "shine") && !l.clip && part.layers.some((q) => q.role === "ball")) l.clip = "ball"; const sh = part.layers.find((l) => l.role === "lidShadow"); if (sh && !sh.clip) sh.clip = "lid"; }
    if (kind === "mouth") { for (const l of part.layers) if (/^teeth|tongue/.test(l.role) && !l.clip) l.clip = "lip"; part.marks = defaultMarks(part); }
    parts.push(part);
  }
  // ---- face units: centred on the head (or everything), radius for sizing on a character
  const restShapes = parts.flatMap((p) => p.layers.map((l) => l.poses[p.rest]).filter(Boolean)) as Bez[];
  const head = parts.find((p) => p.kind === "head");
  const B = bbox(head ? head.layers.map((l) => l.poses[head.rest]) : restShapes);
  const cx = B.cx, cy = B.cy, radius = Math.max(B.w, B.h) / 2 * (head ? 1 : 1.25) || 100;
  for (const p of parts) for (const l of p.layers) for (const k of Object.keys(l.poses)) l.poses[k] = moveB(l.poses[k], -cx, -cy);
  mirrorMissing(parts);
  parts.sort((a, b) => ["head", "eye", "brow", "nose", "mouth", "other"].indexOf(a.kind) - ["head", "eye", "brow", "nose", "mouth", "other"].indexOf(b.kind) || a.side.localeCompare(b.side));
  for (const p of parts) for (const l of p.layers) if (l.role === "lid" || l.role === "lower") { const lb = bbox([l.poses[p.rest]]); l.pivot = [lb.cx, l.role === "lid" ? lb.y1 : lb.y0]; }
  return { parts, radius, warnings: [...new Set(warnings)] };
}

// a pose missing a layer gets a stand-in that keeps the look: lids parked off the
// eye (hidden by the clip), mouth insides collapsed onto the lips, others copied
export function fillMissing(part: FKPart) {
  const ball = part.layers.find((l) => l.role === "ball");
  const lip = part.layers.find((l) => l.role === "lip");
  const lid = part.layers.find((l) => l.role === "lid");
  const parked: Record<string, [number, number]> = {};         // how far the lid was parked, per pose (its shadow follows)
  if (lid && ball) {
    const have = part.poses.filter((p) => lid.poses[p]);
    for (const pose of part.poses) {
      if (lid.poses[pose] || !have.length || !ball.poses[pose]) continue;
      const src = lid.poses[part.rest] && have.includes(part.rest) ? lid.poses[part.rest] : lid.poses[have[0]];
      const bb = bbox([ball.poses[pose]]), lb = bbox([src]);
      parked[pose] = [bb.cx - lb.cx, bb.y0 - 2 - lb.y1];
      lid.poses[pose] = moveB(src, ...parked[pose]);
    }
  }
  for (const l of part.layers) {
    const have = part.poses.filter((p) => l.poses[p]);
    if (!have.length || l === lid) continue;
    for (const pose of part.poses) {
      if (l.poses[pose]) continue;
      const src = l.poses[part.rest] || l.poses[have[0]];
      const sb = bbox([src]);
      if (l.role === "lidShadow" && parked[pose]) l.poses[pose] = moveB(src, ...parked[pose]);
      else if (l.role === "lower" && ball?.poses[pose]) {
        const bb = bbox([ball.poses[pose]]);
        l.poses[pose] = moveB(src, bb.cx - sb.cx, bb.y1 + 2 - sb.y0);              // top edge just below the eye
      } else if (lip?.poses[pose] && l !== lip) {
        const lb = bbox([lip.poses[pose]]);
        l.poses[pose] = { start: [lb.cx, lb.cy], closed: src.closed, segs: src.segs.map(() => [[lb.cx, lb.cy], [lb.cx, lb.cy], [lb.cx, lb.cy]]) };   // collapsed inside the closed lips
      } else l.poses[pose] = src;
    }
  }
}
export function defaultMarks(_p: FKPart): NonNullable<FKPart["marks"]> {
  return { L: { on: true, curve: 0.5, len: 7, dir: "follow", angle: 0 }, R: { on: true, curve: 0.5, len: 7, dir: "follow", angle: 0 }, B: { on: false, curve: 0, len: 10, dir: "fixed", angle: 0 }, width: 0.8 };
}

// a layer one side has and the other doesn't (in some pose) is mirrored across the face
export function mirrorMissing(parts: FKPart[]) {
  const flip = (b: FKBez): FKBez => mapB(b, ([x, y]) => [-x, y]);
  for (const kind of ["eye", "brow"] as const) {
    const L = parts.find((p) => p.kind === kind && p.side === "L"), R = parts.find((p) => p.kind === kind && p.side === "R");
    if (!L || !R) continue;
    for (const [a, b] of [[L, R], [R, L]]) {
      for (const la of a.layers) {
        let lb = b.layers.find((q) => q.role === la.role);
        if (!lb) { lb = { ...la, poses: {}, pathKeys: undefined }; b.layers.push(lb); }
        for (const pose of a.poses) if (la.poses[pose] && !lb.poses[pose] && b.poses.includes(pose)) lb.poses[pose] = flip(la.poses[pose]);
      }
    }
    for (const p of [L, R]) fillMissing(p);
  }
}
