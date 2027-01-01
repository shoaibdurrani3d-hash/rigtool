// Visual guides (owner 2026-12-09: "don't only place text, show an example of how each setting works"): the pictures in a guide are drawn by
// the app's OWN engines, never hand-drawn - a brush example is a stroke painted by paintBrushStroke with that recipe; a paint-mode example
// is the same canvas composite a Paint layer uses; an FFD example is a little scene (one object + FFD layer) bent through ffdParts, so a
// shape preset, a motion clip, Softness or Spring look exactly as they will on the canvas. An option with `vary` is drawn 3+ times
// (low / middle / high value); a motion example plays as a loop (+ a strip of frames, for the printed PDF). ▶ Try it puts the settings on
// the current brush / the selected object.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Ex, ExBones, ExBrush, ExChar, ExFfd, ExFx, ExMask, ExMove, ExPaint, ExScene } from "./guides";
import { backgroundOf, colourSelect } from "../core/charMask";
import { fbDef, poseFb, skinPoint, springAt, SPRING_PRESETS } from "../core/freeBones";
import { easeKeys, setKey, valueAt } from "../core/anim";
import { fullRecipe, loadTipImg, paintBrushStroke, type DabRecipe } from "../core/brushEngine";
import { base, BRUSH_PRESETS } from "./brushLib";
import { brush, brushChanged, recipeOf, type BrushSettings } from "./brushTool";
import { emptyScene } from "../core/doc";
import { newMod } from "../core/mods";
import { ffdParts } from "../core/deform";
import { fieldOf, ffdPoint } from "../core/ffd";
import { FFD_SHAPES_ALL, shapePts } from "../core/ffdShapes";
import { addFfdLayer, applyClip, writeFfdKey } from "../core/ffdScene";
import { worldAt } from "../core/freeBones";
import { affApply, worldAff, type Aff } from "../core/geom";
import { falloff, useFfdEd } from "./ffdEditor";
import type { Scene, SceneNode } from "../core/types";
import { useApp } from "./store";

type O = Record<string, unknown>;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
// set a dotted path ("d.dyn.sizeJ") in a copy
function setPath<T extends O>(o: T, path: string, v: unknown): T { const out = clone(o) as O, ks = path.split("."); let q = out; for (const k of ks.slice(0, -1)) { q[k] = { ...((q[k] as O) ?? {}) }; q = q[k] as O; } q[ks[ks.length - 1]] = v; return out as T; }
const merge = (a: O, b: O | undefined): O => { if (!b) return a; const o: O = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && a[k] && typeof a[k] === "object" ? { ...(a[k] as O), ...(b[k] as O) } : b[k]; return o; };
export const withVary = <T extends Ex>(ex: T, v: unknown): T => (ex.vary ? setPath(ex as unknown as O, ex.vary.p, v) as unknown as T : ex);

// ---------------- brush ----------------
// the brush an example describes: a built-in preset (or the plain base), its settings changed, its recipe changed
function brushOf(ex: ExBrush): { s: BrushSettings; r: DabRecipe } {
  const pre = ex.b ? BRUSH_PRESETS.find((q) => q.name === ex.b)?.s : undefined, s = { ...clone(pre ?? base), ...(ex.s ?? {}) } as BrushSettings;
  const r = fullRecipe(merge(recipeOf(s) as unknown as O, ex.d) as unknown as DabRecipe); return { s, r };
}
const LINE: Record<NonNullable<ExBrush["line"]>, (t: number) => [number, number]> = {
  wave: (t) => [0.06 + t * 0.88, 0.5 + Math.sin(t * Math.PI * 2) * 0.22], flat: (t) => [0.06 + t * 0.88, 0.5],
  arc: (t) => [0.08 + t * 0.84, 0.78 - Math.sin(t * Math.PI) * 0.5], zig: (t) => [0.06 + t * 0.88, 0.5 + (((t * 4) % 1) < 0.5 ? ((t * 4) % 1) * 2 - 0.5 : 1.5 - ((t * 4) % 1) * 2) * 0.5],
};
function BrushPic({ ex, w = 170, h = 64 }: { ex: ExBrush; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; let live = true;
    const draw = () => {
      if (!live) return; const x = c.getContext("2d")!, K = 2; x.setTransform(K, 0, 0, K, 0, 0); x.fillStyle = "#fbf8f1"; x.fillRect(0, 0, w, h);
      const { s, r } = brushOf(ex), f = LINE[ex.line ?? "wave"], N = 40, size = Math.max(3, Math.min(s.size, h * (ex.big ? 0.62 : 0.42)));
      const P = Array.from({ length: N }, (_, i) => { const t = i / (N - 1), q = f(t); return { x: q[0] * w, y: q[1] * h, pr: ex.pen === "even" ? 1 : 0.25 + 0.75 * Math.sin(t * Math.PI) }; });
      const geom = { type: "bezier" as const, closed: false, nodes: P.map((q) => ({ x: q.x, y: q.y, ix: 0, iy: 0, ox: 0, oy: 0 })) };
      x.save(); x.globalAlpha = s.opacity; paintBrushStroke(x, geom, { color: ex.col ?? "#24324c", width: size, brush: { r, seed: 7, pr: P.map((q) => q.pr) } }, K); x.restore();
    };
    const r0 = brushOf(ex).r; if (r0.tipImg) void loadTipImg(r0.tipImg).then(draw); draw(); return () => { live = false; };
  }, [ex, w, h]);
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} className="gx-pic" />;
}
// a Paint layer mode: the same canvas composite a raster stroke uses - a blue blob, then a warm stroke in that mode over it
function PaintPic({ ex, w = 170, h = 64 }: { ex: ExPaint; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!; x.setTransform(2, 0, 0, 2, 0, 0); x.clearRect(0, 0, w, h);
    const L = new OffscreenCanvas(w * 2, h * 2), l = L.getContext("2d")!; l.setTransform(2, 0, 0, 2, 0, 0);
    const g = l.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "#2f6fd0"); g.addColorStop(1, "#38b28a"); l.fillStyle = g; l.beginPath(); l.ellipse(w * 0.42, h * 0.5, w * 0.3, h * 0.36, 0, 0, Math.PI * 2); l.fill();
    l.globalCompositeOperation = (ex.lock ? "source-atop" : ex.mode) as GlobalCompositeOperation;
    if (ex.lock && ex.mode !== "source-over") { const T = new OffscreenCanvas(w * 2, h * 2), t = T.getContext("2d")!; t.drawImage(L, 0, 0); t.setTransform(2, 0, 0, 2, 0, 0); t.globalCompositeOperation = ex.mode as GlobalCompositeOperation; t.fillStyle = "#e8602c"; t.fillRect(w * 0.3, 0, w * 0.45, h); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = "source-atop"; l.drawImage(T, 0, 0); }
    else { l.fillStyle = "#e8602c"; l.fillRect(w * 0.3, 0, w * 0.45, h); }
    x.fillStyle = "#fbf8f1"; x.fillRect(0, 0, w, h); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(L, 0, 0);
  }, [ex, w, h]);
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} className="gx-pic" />;
}

// ---------------- FFD ----------------
// one little object (a jelly with a face) carrying one FFD layer, in a scene of its own: the real ffdParts bends it
const BOX = { x0: -50, y0: -50, x1: 50, y1: 50 };
function ffdScene(ex: ExFfd): { s: Scene; frames: number } {
  let s: Scene = { ...emptyScene(), nodes: { o: { id: "o", kind: "shape", name: "o", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 100, h: 100 }, fill: null, stroke: null } as never }, root: ["o"], mods: [] };
  const persp = ex.p?.mode === "persp", nx = persp ? 2 : Number(ex.p?.nx ?? 5), ny = persp ? 2 : Number(ex.p?.ny ?? 5); let frames = 1;
  if (ex.clip) { const r = applyClip(s, "o", ex.clip, 0, { loops: 1 }); if (r) { s = r.scene; frames = s.anim?.frames ?? 24; s = { ...s, mods: (s.mods ?? []).map((m) => ({ ...m, p: { ...m.p, ...(ex.p ?? {}) } as never })) }; } }
  else {
    const r = addFfdLayer({ ...s, anim: { fps: 24, frames: 1, tracks: {} } }, "o", "FFD", { box: "-50,-50,50,50", ...(ex.p ?? {}) } as never); s = r.scene;
    let pts: number[] | null = null;
    if (ex.sh) { const sh = FFD_SHAPES_ALL.find((q) => q.id === ex.sh); if (sh) pts = shapePts(sh, nx, ny, ex.amt ?? 1); }
    if (ex.fall) { const F = ex.fall, wt = falloff(nx, ny, 100, 100, F.sel, F.r, F.c as never); pts = wt.flatMap((a) => [(a * F.d[0]) / 100, (a * F.d[1]) / 100]); }
    if (ex.to) { const sh = FFD_SHAPES_ALL.find((q) => q.id === ex.to), L = ex.len ?? 18; if (sh) { s = writeFfdKey(writeFfdKey(s, r.id, 0, new Array(nx * ny * 2).fill(0), (ex.c ?? "smooth") as never), r.id, L, shapePts(sh, nx, ny, ex.amt ?? 1)); frames = L + 14; s = { ...s, anim: { fps: 24, frames, tracks: {} } }; } }      // rest -> the shape with this key curve
    else if (pts) s = writeFfdKey(s, r.id, 0, pts);
    if (ex.move) { frames = 48; s = { ...s, anim: { fps: 24, frames, tracks: { o: { "t.x": [{ f: 0, v: -40, i: "ease" }, { f: 8, v: 40, i: "ease" }, { f: 24, v: 40, i: "ease" }, { f: 32, v: -40, i: "ease" }, { f: 48, v: -40 }] } } } }; }
  }
  if (!s.mods?.length) s = { ...s, mods: [newMod("ffd", ["o"])] };
  return { s, frames };
}
// the jelly: a body outline, two eyes, a mouth, three belly stripes (box units -50..50)
const ring = (cx: number, cy: number, rx: number, ry: number, n = 40, a0 = 0, a1 = Math.PI * 2): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const BODY: [number, number][] = (() => { const out: [number, number][] = []; const r = 18; const P = [[-40 + r, -46], [40 - r, -46], [40, -46 + r], [40, 46 - r], [40 - r, 46], [-40 + r, 46], [-40, 46 - r], [-40, -46 + r]];
  for (let k = 0; k < 4; k++) { const a = P[k * 2], b = P[k * 2 + 1]; for (let i = 0; i <= 8; i++) out.push([a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]); const cx = [40 - r, 40 - r, -40 + r, -40 + r][k], cy = [-46 + r, 46 - r, 46 - r, -46 + r][k], st = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][k]; out.push(...ring(cx, cy, r, r, 8, st, st + Math.PI / 2).slice(1)); }
  return out; })();
const FACE: { pts: [number, number][]; fill?: string; w?: number }[] = [
  { pts: ring(-15, -14, 7, 9, 24), fill: "#1d2333" }, { pts: ring(15, -14, 7, 9, 24), fill: "#1d2333" }, { pts: ring(0, 6, 13, 9, 20, 0.15 * Math.PI, 0.85 * Math.PI), w: 3 },
  ...[22, 30, 38].map((y) => ({ pts: Array.from({ length: 17 }, (_, i) => [-36 + i * 4.5, y] as [number, number]), w: 1.6 })),
];
function drawFfd(x: CanvasRenderingContext2D, s: Scene, f: number, map: (p: [number, number]) => [number, number], lattice: boolean) {
  const P = ffdParts(s, "o", f), F = P ? fieldOf(P.ls) : null, W: Aff = worldAt(s, "o", f), B = P?.B ?? BOX;
  const pt = (q: [number, number]): [number, number] => { const a = F ? ffdPoint(F, B, q[0], q[1]) : q; return map(affApply(W, a[0], a[1])); };
  const path = (pts: [number, number][], close: boolean) => { x.beginPath(); pts.forEach((q, i) => { const [u, v] = pt(q); if (i) x.lineTo(u, v); else x.moveTo(u, v); }); if (close) x.closePath(); };
  const dense = BODY.flatMap((q, i) => { const b = BODY[(i + 1) % BODY.length]; return [0, 0.5].map((t) => [q[0] + (b[0] - q[0]) * t, q[1] + (b[1] - q[1]) * t] as [number, number]); });
  path(dense, true); x.fillStyle = "#7cc7a4"; x.fill(); x.lineWidth = 2.2; x.strokeStyle = "#2a5a46"; x.stroke();
  for (const q of FACE) { path(q.pts, !!q.fill); if (q.fill) { x.fillStyle = q.fill; x.fill(); } else { x.lineWidth = q.w ?? 2; x.strokeStyle = "#2a5a46"; x.lineCap = "round"; x.stroke(); } }
  if (lattice) {      // the lattice: its rest grid bent by the same field (what you see on the canvas)
    const m = (s.mods ?? [])[0], nx = Math.max(2, Number(m?.p.mode === "persp" ? 2 : m?.p.nx ?? 5)), ny = Math.max(2, Number(m?.p.mode === "persp" ? 2 : m?.p.ny ?? 5));
    const G = (i: number, j: number): [number, number] => [B.x0 + (i / (nx - 1)) * (B.x1 - B.x0), B.y0 + (j / (ny - 1)) * (B.y1 - B.y0)];
    x.lineWidth = 1; x.strokeStyle = "rgba(47,111,208,0.7)";
    for (let j = 0; j < ny; j++) { path(Array.from({ length: 21 }, (_, k) => { const a = G(0, j), b = G(nx - 1, j); return [a[0] + ((b[0] - a[0]) * k) / 20, a[1]] as [number, number]; }), false); x.stroke(); }
    for (let i = 0; i < nx; i++) { path(Array.from({ length: 21 }, (_, k) => { const a = G(i, 0), b = G(i, ny - 1); return [a[0], a[1] + ((b[1] - a[1]) * k) / 20] as [number, number]; }), false); x.stroke(); }
    x.fillStyle = "#fff"; x.strokeStyle = "#2f6fd0";
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [u, v] = pt(G(i, j)); const z = nx * ny > 40 ? 1.5 : 2.2; x.fillRect(u - z, v - z, z * 2, z * 2); x.strokeRect(u - z, v - z, z * 2, z * 2); }
  }
}
function FfdPic({ ex, w = 128, h = 112, film = false }: { ex: ExFfd; w?: number; h?: number; film?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), { s, frames } = useMemo(() => ffdScene(ex), [ex]);
  const fit = useMemo(() => {      // a view that holds the object over the whole motion
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let f = 0; f < frames; f += Math.max(1, Math.floor(frames / 24))) { const P = ffdParts(s, "o", f), F = P ? fieldOf(P.ls) : null, W = worldAt(s, "o", f);
      for (const q of BODY) { const a = F ? ffdPoint(F, P!.B, q[0], q[1]) : q, [u, v] = affApply(W, a[0], a[1]); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); } }
    x0 = Math.min(x0, -54); y0 = Math.min(y0, -54); x1 = Math.max(x1, 54); y1 = Math.max(y1, 54);
    const k = Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.94, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return (p: [number, number]): [number, number] => [w / 2 + (p[0] - cx) * k, h / 2 + (p[1] - cy) * k];
  }, [s, frames, w, h]);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!; let f = 0, raf = 0, last = 0;
    const paint = (fr: number) => { x.setTransform(2, 0, 0, 2, 0, 0); x.fillStyle = "#fbf8f1"; x.fillRect(0, 0, w, h); drawFfd(x, s, fr, fit, !film && ex.lattice !== false); };
    if (frames <= 1 || film) { paint(film ? ex.frame ?? 0 : 0); return; }
    const tick = (t: number) => { if (t - last >= 1000 / 24) { last = t; paint(f); f = (f + 1) % frames; } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [s, frames, fit, film, w, h, ex]);
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} className="gx-pic" />;
}
// a motion clip / spring as a strip of frames (the printed guide cannot play)
function FfdFilm({ ex }: { ex: ExFfd }) {
  const n = useMemo(() => ffdScene(ex).frames, [ex]), fs = [0, 0.2, 0.4, 0.6, 0.8].map((t) => Math.round(t * (n - 1)));
  return <div className="gx-film">{fs.map((f) => <figure key={f}><FfdPic ex={{ ...ex, frame: f }} w={78} h={64} film /><figcaption>f{f}</figcaption></figure>)}</div>;
}

// ---------------- VFX: cards of the effects library ----------------
function FxPic({ ex }: { ex: ExFx }) {
  const [pics, set] = useState<string[]>([]);
  useEffect(() => { let on = true; void import("./fxThumbs").then((m) => Promise.all(ex.ids.map((id) => m.fxPic(id)))).then((l) => { if (on) set(l); }); return () => { on = false; }; }, [ex]);
  return <div className="gx-strip">{ex.ids.map((id, i) => <figure key={id}>{pics[i] ? <img className="gx-pic" src={pics[i]} width={132} height={99} alt="" /> : <div className="gx-pic" style={{ width: 132, height: 99 }} />}{ex.l ? <figcaption>{ex.l[i]}</figcaption> : null}</figure>)}</div>;
}

// ---------------- one example / a strip of values ----------------
function Pic({ ex }: { ex: Ex }) {
  if (ex.k === "brush") return <BrushPic ex={ex} />;
  if (ex.k === "paint") return <PaintPic ex={ex} />;
  if (ex.k === "char") return <CharPic ex={ex} />;
  if (ex.k === "scene") return <SceneEx ex={ex} />;
  if (ex.k === "bones") return <BonesPic ex={ex} />;
  if (ex.k === "move") return <MovePic ex={ex} />;
  if (ex.k === "mask") return <MaskPic ex={ex} />;
  if (ex.k === "fx") return <FxPic ex={ex} />;
  return <FfdPic ex={ex} />;
}
export function ExView({ ex, big }: { ex: Ex; big?: boolean }) {
  if (ex.vary) return <div className="gx-strip">{ex.vary.v.map((v, i) => <figure key={i}><Pic ex={withVary(ex, v)} /><figcaption>{ex.vary!.l?.[i] ?? String(v)}</figcaption></figure>)}</div>;
  const moving = ex.k === "ffd" && (ex.clip || ex.move || ex.to);
  return <div className={"gx-one" + (big ? " big" : "")}><Pic ex={ex} />{moving ? <FfdFilm ex={ex as ExFfd} /> : null}</div>;
}
// ▶ Try it: the brush example becomes the current brush; an FFD example goes on the selected object (a new layer at the playhead)
export function tryEx(ex: Ex): string {
  const S = useApp.getState();
  if (ex.k === "brush") { const { s, r } = brushOf(ex); Object.assign(brush, { kind: "paint", art: undefined }, s, { dab: r }); void loadTipImg(r.tipImg); brushChanged(); S.setTool("paintbrush"); return "Brush set - paint on the canvas"; }
  if (ex.k === "paint") { Object.assign(brush, { raster: true, rasterMode: ex.mode, lockAlpha: !!ex.lock }); brushChanged(); S.setTool("paintbrush"); return "Raster brush in " + ex.mode; }
  if (ex.k === "char") return tryChar(ex);
  if (ex.k === "scene") { void tryScene(ex); return "Done on the scene (Ctrl+Z undoes it)"; }
  if (ex.k === "bones" || ex.k === "move") return tryAnim(ex);
  if (ex.k === "fx") { const id = ex.ids[0]; if (id.startsWith("kind:")) return "Pick a layer, then Shader drawing"; void import("./vfxTools").then((m) => m.putEffect(id)); return "Effect added"; }
  if (ex.k === "mask") { useApp.getState().setTool("cmask"); return "Character Mask: click a picture, paint a part, Apply"; }
  const t = S.selection[0]; if (!t || !S.doc.scene.nodes[t]) return "Select an object first, then ▶ Try it";
  let sc = S.doc.scene, id: string | null = null; const f = S.frame;
  if (ex.clip) { const r = applyClip(sc, t, ex.clip, f); if (r) { sc = r.scene; id = r.id; } }
  else {
    const n = (sc.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === t).length + 1, r = addFfdLayer(sc, t, "FFD " + n, (ex.p ?? {}) as never); sc = r.scene; id = r.id;
    const nx = Number(ex.p?.nx ?? 5), ny = Number(ex.p?.ny ?? 5), sh = ex.sh ? FFD_SHAPES_ALL.find((q) => q.id === ex.sh) : undefined;
    if (sh) sc = writeFfdKey(sc, r.id, f, shapePts(sh, nx, ny, ex.amt ?? 1));
    const to = ex.to ? FFD_SHAPES_ALL.find((q) => q.id === ex.to) : undefined;      // a key pair: rest here, the shape len frames later, with the curve
    if (to) { const L = ex.len ?? 18; sc = writeFfdKey(writeFfdKey(sc, r.id, f, new Array(nx * ny * 2).fill(0), (ex.c ?? "smooth") as never), r.id, f + L, shapePts(to, nx, ny, ex.amt ?? 1)); if (sc.anim && sc.anim.frames < f + L + 1) sc = { ...sc, anim: { ...sc.anim, frames: f + L + 12 } }; }
  }
  if (!id) return "Could not apply it"; S.setScene(sc, "Guide: try it"); useFfdEd.getState().set({ layer: id, sel: [] });
  if (S.mode !== "animate") useApp.setState({ mode: "animate", tool: "ffd" }); else S.setTool("ffd");
  return "Added to " + (sc.nodes[t]?.name ?? "the object") + " at frame " + f + " - press Space to play";
}

// ---------------- Character ----------------
// the two ready-made characters, made once (the same way the Character panel adds them), in a scene of their own
const charCache = new Map<string, Promise<{ s: Scene; id: string }>>();
function charBase(who: "base" | "stick"): Promise<{ s: Scene; id: string }> {
  let p = charCache.get(who);
  if (!p) { p = (async () => {
    if (who === "stick") { const { addStickPerson } = await import("../core/stickPerson"); const r = addStickPerson(emptyScene(), 0, 0); return { s: r.scene, id: r.id }; }
    const [{ makeReady }, { addDexChar }] = await Promise.all([import("./dexReady"), import("../core/dexter/toRig")]), r = addDexChar(emptyScene(), await makeReady(1), 0, 0);      // Dex, one of the builder's ready people
    return { s: r.scene, id: r.id };
  })(); charCache.set(who, p); }
  return p;
}
type CharPicData = { paths: { d: string; fill: string; stroke: string; w: number; op: number }[]; box: { x0: number; y0: number; x1: number; y1: number } | null; bones: [number, number, number, number][] };
export async function charPic(ex: ExChar, t = 0): Promise<CharPicData> {
  const [{ s, id }, R, { shapesOf }, { editFade }, { bendPreset }, SK] = await Promise.all([charBase(ex.who ?? "base"), import("../core/rig"), import("../core/myChars"), import("./charMode"), import("../core/bend"), import("../core/skin")]);
  const mesh = SK.skinMode.mesh; SK.skinMode.mesh = false;      // the canvas bends skinned parts on the GPU (a warp); a picture needs the bent outline: the same bend on the CPU
  try { return charPicIn(ex, t, s, id, R, shapesOf, editFade, bendPreset); } finally { SK.skinMode.mesh = mesh; }
}
type RigM = typeof import("../core/rig");
function charPicIn(ex: ExChar, t: number, s: Scene, id: string, R: RigM, shapesOf: typeof import("../core/myChars").shapesOf, editFade: typeof import("./charMode").editFade, bendPreset: typeof import("../core/bend").bendPreset): CharPicData {
  const k = ex.pk ?? 1, sw = Math.sin(t * Math.PI * 2);
  let s2 = R.setRig(s, id, (r0) => {
    let r = { ...r0, view: ex.turn ? t * 360 : ex.view ?? 0, pitch: ex.pitch ?? 0, pose: { ...r0.pose }, fw: { ...(r0.fw ?? {}) } };
    for (const [b, v] of Object.entries(ex.pose ?? {})) r.pose[b] = v * k;
    for (const [b, v] of Object.entries(ex.swing ?? {})) r.pose[b] = (r.pose[b] ?? 0) + v * sw;
    for (const [b, v] of Object.entries(ex.fw ?? {})) r.fw[b] = v;
    if (ex.mirror) r = { ...r, ...R.mirrorPose(r) };
    if (ex.bend || ex.zone !== undefined) r = { ...r, parts: r.parts.map((q) => { if (!q.skin) return q; const pr = bendPreset((ex.bend ?? q.skin.shape ?? "round") as never, q.skin.bones); return { ...q, skin: { ...q.skin, ...pr, ...(ex.zone !== undefined ? { shape: "custom" as const, zones: Object.fromEntries(q.skin.bones.map((b) => [b, { a: ex.zone!, b: ex.zone! }])) } : {}) } }; }) };
    return r;
  });
  if (ex.mode === "edit") {      // Edit mode: the other parts fade (editFade fades the part groups; the picture reads each shape's own opacity, so the shapes in them fade here)
    const ch = s2.nodes[id], pid = ch && ch.kind === "group" ? ch.children.find((c) => new RegExp(ex.part ?? "arm_L", "i").test(s2.nodes[c]?.name ?? "")) : undefined, nodes = { ...s2.nodes };
    const fade = (q: string) => { const n = nodes[q]; if (!n) return; if (n.kind === "group") n.children.forEach(fade); else nodes[q] = { ...n, opacity: n.opacity * 0.2 } as SceneNode; };
    if (ch && ch.kind === "group" && pid) { for (const c of ch.children) if (c !== pid) fade(c); s2 = { ...s2, nodes }; } void editFade;
  }
  const { paths, box: b0 } = shapesOf(s2, id), bones: [number, number, number, number][] = [], ch = s2.nodes[id];
  let box = b0; void ch;
  if (ex.focus?.length) {      // zoom onto these bones (an arm: its shoulder, elbow, wrist, hand) - the bend is big enough to see
    const rig = R.rigOf(s2.nodes[id])!, M = R.poseBones(R.viewRig(rig), R.viewSide(rig.view).a), W = worldAff(s2, s2.nodes[id], false), P: [number, number][] = [];
    for (const b of ex.focus) { const m = M.get(b); if (m) P.push(affApply(W, m[4], m[5])); }
    if (P.length >= 2) { const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), L = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), m = L * 0.45; box = { x0: Math.min(...xs) - m, y0: Math.min(...ys) - m, x1: Math.max(...xs) + m, y1: Math.max(...ys) + m }; }
  }
  if (ex.bones || ex.mode === "pose") {      // the skeleton as the Pose tool shows it: each bone from its joint to its child's joint
    const rig = R.rigOf(s2.nodes[id])!, M = R.poseBones(R.viewRig(rig), R.viewSide(rig.view).a), W = worldAff(s2, s2.nodes[id], false);
    for (const b of rig.bones) { if (!b.parent) continue; const a = M.get(b.parent), c = M.get(b.id); if (!a || !c) continue; const p = affApply(W, a[4], a[5]), q = affApply(W, c[4], c[5]); bones.push([p[0], p[1], q[0], q[1]]); }
  }
  return { paths, box, bones };
}
function CharPic({ ex, w: w0, h: h0 }: { ex: ExChar; w?: number; h?: number }) {
  const w = w0 ?? (ex.focus ? 150 : 104), h = h0 ?? (ex.focus ? 120 : 150);
  const [d, setD] = useState<CharPicData | null>(null), [vb, setVb] = useState<string | null>(null), moving = !!(ex.turn || ex.swing);
  useEffect(() => {
    let live = true, timer = 0, t = 0;
    const once = async () => { const q = await charPic(ex, t); if (!live) return; setD(q);
      setVb((old) => { if (old && moving) return old; const b = q.box; if (!b) return "0 0 100 100"; const bw = b.x1 - b.x0, bh = b.y1 - b.y0, m = Math.max(bw, bh) * (moving ? 0.28 : ex.focus ? 0.15 : 0.08), W = Math.max(bw + 2 * m, (bh + 2 * m) * (w / h)), H = W * (h / w); return ex.focus ? `${(b.x0 + b.x1) / 2 - W / 2} ${(b.y0 + b.y1) / 2 - H / 2} ${W} ${H}` : `${(b.x0 + b.x1) / 2 - W / 2} ${b.y1 + m - H} ${W} ${H}`; });
      if (moving) { t = (t + 1 / 36) % 1; timer = window.setTimeout(() => void once(), 1000 / 12); } };
    void once().catch(() => undefined); return () => { live = false; window.clearTimeout(timer); };
  }, [ex, moving, w, h]);
  return <svg className="gx-pic gx-char" width={w} height={h} viewBox={vb ?? "0 0 100 100"} style={ex.who === "stick" ? { background: "#2c313c" } : undefined}>{d ? <>
    {d.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} fillRule="evenodd" stroke={p.stroke} strokeWidth={p.w} opacity={p.op} />)}
    {d.bones.map(([x0, y0, x1, y1], i) => <g key={"b" + i}><line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#2f6fd0" strokeWidth={4} strokeLinecap="round" opacity={0.85} vectorEffect="non-scaling-stroke" /><circle cx={x1} cy={y1} r={3} fill="#fff" stroke="#2f6fd0" vectorEffect="non-scaling-stroke" /></g>)}
  </> : null}</svg>;
}
// ▶ Try it on a character example: the selected character takes the pose / view / bend shape (one undo step)
function tryChar(ex: ExChar): string {
  const S = useApp.getState(); let id: string | null = null;
  for (let n: SceneNode | undefined = S.doc.scene.nodes[S.selection[0] ?? ""]; n; n = n.parent ? S.doc.scene.nodes[n.parent] : undefined) if ((n.extra as { rig?: unknown } | undefined)?.rig) { id = n.id; break; }
  if (!id) return "Select a character first, then ▶ Try it";
  void Promise.all([import("../core/rig"), import("../core/bend")]).then(([R, B]) => {
    const s = R.setRig(useApp.getState().doc.scene, id!, (r0) => {
      let r = { ...r0, pose: { ...r0.pose }, fw: { ...(r0.fw ?? {}) } }; const ids = new Set(r.bones.map((b) => b.id));
      for (const [b, v] of Object.entries(ex.pose ?? {})) if (ids.has(b)) r.pose[b] = v * (ex.pk ?? 1);
      for (const [b, v] of Object.entries(ex.fw ?? {})) if (ids.has(b)) r.fw[b] = v;
      if (ex.view !== undefined) r.view = ex.view; if (ex.pitch !== undefined) r.pitch = ex.pitch; if (ex.mirror) r = { ...r, ...R.mirrorPose(r) };
      if (ex.bend) r = { ...r, parts: r.parts.map((q) => (q.skin ? { ...q, skin: { ...q.skin, ...B.bendPreset(ex.bend as never, q.skin.bones) } } : q)) };
      return r;
    });
    useApp.getState().setScene(s, "Guide: try it");
  });
  return "Done on the selected character (Ctrl+Z undoes it)";
}

// ---------------- scenes (Environment / Look & Light) ----------------
// ONE offscreen WebGL renderer for every scene picture (browsers keep ~16 WebGL contexts), pictures made one after another; each waits
// for its raster jobs like a frame export does, then is copied to its own 2D canvas
const sceneCache = new Map<string, Promise<Scene>>();
function sceneBase(q: string, th: string): Promise<Scene> {
  const k = q + "|" + th; let p = sceneCache.get(k);
  if (!p) { p = import("../gen/quick").then((m) => m.quickScene(q as never, th as never, emptyScene())); sceneCache.set(k, p); }
  return p;
}
async function sceneOf(ex: ExScene): Promise<Scene> {
  const [base, L, LS, SUN] = await Promise.all([sceneBase(ex.q ?? "forest", ex.th ?? "day"), import("../core/looks"), import("../gen/lightsets"), import("../core/sun")]);
  let s = base;
  if (ex.mood) { const m = L.MOODS.find((q) => q.id === ex.mood); if (m) s = { ...s, look: L.lookFromMood(m, s.look.kit), frame: { ...s.frame, bg: m.bg }, palette: [...m.palette], mapLight: { ...(s.mapLight ?? {}), tint: m.palette[2] } } as Scene; }
  if (ex.setup) { const st = LS.LIGHT_SETUPS.find((q) => q.id === ex.setup); if (st) s = LS.applySetup(s, st); }
  if (ex.preset) { const pr = L.RENDER_PRESETS.find((q) => q.id === ex.preset); if (pr) s = { ...s, look: L.applyPatch(s.look, pr.look) }; }
  if (ex.kit) s = L.applyKit(s, ex.kit);
  if (ex.look) s = { ...s, look: merge(s.look as unknown as O, ex.look) as unknown as Scene["look"] };
  if (ex.lamp) { const L0 = { id: "gxlamp", type: "point", name: "Lamp", on: true, x: ex.lamp[0] * s.frame.w, y: ex.lamp[1] * s.frame.h, angle: 90, color: "#ffb35c", intensity: 1.2, radius: 240, spread: 30, rim: 0, halo: 0.6, link: "all", ids: [] }; s = { ...s, lights: [...(s.lights ?? []), { ...L0, ...(ex.lights ?? {}) } as never] }; }      // the example lamp (alone changed)
  else if (ex.lights) s = { ...s, lights: (s.lights ?? []).map((q) => (q.type === "sun" ? q : { ...q, ...ex.lights })) as Scene["lights"] };
  if (ex.sun !== undefined) s = { ...s, sun: { ...SUN.defaultSun(), time: ex.sun } };
  if (ex.wind !== undefined) s = { ...s, wind: { ...s.wind, strength: ex.wind } };
  return s;
}
let gxRd: { rd: import("../render/renderer").Renderer; cv: HTMLCanvasElement; dirty: { v: boolean } } | null = null, gxQ: Promise<void> = Promise.resolve();
const PW = 160, PH = 90;
function renderPic(s: Scene, t: number, out: HTMLCanvasElement, crop?: [number, number, number]): Promise<void> {
  gxQ = gxQ.then(async () => {
    if (!out.isConnected) return;
    if (!gxRd) { const { Renderer } = await import("../render/renderer"), cv = document.createElement("canvas"); cv.width = PW * 2; cv.height = PH * 2; const rd = new Renderer(cv), dirty = { v: false }; rd.showFrame = false; rd.onDirty = () => { dirty.v = true; }; gxRd = { rd, cv, dirty }; }
    const { rd, cv, dirty } = gxRd, [x0, y0, cw] = crop ?? [0, 0, 1], view = { cx: s.frame.w * (x0 + cw / 2), cy: s.frame.h * (y0 + cw / 2), zoom: cv.width / (s.frame.w * cw) }; dirty.v = false;      // crop: a part of the frame, zoomed
    let st = rd.render(s, view, cv.width, cv.height, 1, undefined, t);
    for (let k = 0; k < 40 && (st.queued > 0 || dirty.v); k++) { dirty.v = false; await rd.idle(); if (!st.queued) await new Promise((r) => setTimeout(r, 30)); st = rd.render(s, view, cv.width, cv.height, 1, undefined, t); }
    const x = out.getContext("2d")!; x.clearRect(0, 0, out.width, out.height); x.drawImage(cv, 0, 0, out.width, out.height);      // copied in the same task (the WebGL picture is cleared after it)
  }).catch(() => undefined);
  return gxQ;
}
// the guide closes: its WebGL context goes too
export function releaseGuideRenderer() { const g = gxRd; gxRd = null; if (g) { g.rd.dispose(); (g.cv.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); } }
function ScenePic({ ex, t = 0 }: { ex: ExScene; t?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let live = true; void sceneOf(ex).then((s) => { if (live && ref.current) return renderPic(s, t, ref.current, ex.crop); }); return () => { live = false; }; }, [ex, t]);
  return <canvas ref={ref} width={PW * 2} height={PH * 2} style={{ width: PW, height: PH }} className="gx-pic gx-scene" />;
}
function SceneEx({ ex }: { ex: ExScene }) {
  if (ex.wind === undefined) return <ScenePic ex={ex} />;
  return <div className="gx-film">{[0, 0.8, 1.6].map((t) => <figure key={t}><ScenePic ex={ex} t={t} /><figcaption>{t} s</figcaption></figure>)}</div>;      // wind: 3 moments
}
// ▶ Try it on a scene example: the mood / preset / kit / setup / look / sun / wind goes on the CURRENT scene (one undo step)
export async function tryScene(ex: ExScene): Promise<void> {
  const S = useApp.getState(), [L, LS, SUN] = await Promise.all([import("../core/looks"), import("../gen/lightsets"), import("../core/sun")]); let s = S.doc.scene;
  if (ex.mood) { const m = L.MOODS.find((q) => q.id === ex.mood); if (m) s = { ...s, look: L.lookFromMood(m, s.look.kit), frame: { ...s.frame, bg: m.bg }, palette: [...m.palette] } as Scene; }
  if (ex.setup) { const st = LS.LIGHT_SETUPS.find((q) => q.id === ex.setup); if (st) s = LS.applySetup(s, st); }
  if (ex.preset) { const pr = L.RENDER_PRESETS.find((q) => q.id === ex.preset); if (pr) s = { ...s, look: L.applyPatch(s.look, pr.look) }; }
  if (ex.kit) s = L.applyKit(s, ex.kit);
  if (ex.look) s = { ...s, look: merge(s.look as unknown as O, ex.look) as unknown as Scene["look"] };
  if (ex.sun !== undefined) s = { ...s, sun: { ...(s.sun ?? SUN.defaultSun()), on: true, time: ex.sun } };
  if (ex.wind !== undefined) s = { ...s, wind: { ...s.wind, strength: ex.wind } };
  if (!Object.keys(s.nodes).length) { const { quickScene } = await import("../gen/quick"); s = { ...quickScene((ex.q ?? "forest") as never, (ex.th ?? "day") as never, s), look: s.look, frame: s.frame, palette: s.palette, sun: s.sun, wind: s.wind }; }      // an empty scene: the example's scene too
  S.setScene(s, "Guide: try it");
}

// ---------------- Free bones ----------------
// a stalk (art in the object's own space, y down, base at y = 50) with three bones up its middle and the real bones modifier on it
const STALK: [number, number][] = (() => { const L: [number, number][] = [], R: [number, number][] = []; for (let i = 0; i <= 24; i++) { const t = i / 24, y = 50 - t * 100, w = 13 - t * 9; L.push([-w, y]); R.push([w, y]); } return [...L, ...R.reverse()]; })();
const BANDS = [40, 20, 0, -20, -40].map((y) => { const w = 13 - ((50 - y) / 100) * 9; return Array.from({ length: 9 }, (_, i) => [-w + (2 * w * i) / 8, y] as [number, number]); });
function bonesScene(ex: ExBones): Scene {
  const bones = [{ id: "b1", n: "Bone 1", par: null, h: [0, 50], t: [0, 15] }, { id: "b2", n: "Bone 2", par: "b1", h: [0, 15], t: [0, -20] }, { id: "b3", n: "Bone 3", par: "b2", h: [0, -20], t: [0, -50] }];
  const p: Record<string, unknown> = { bones: JSON.stringify(bones), pins: JSON.stringify(ex.pin ? [[0, 0]] : []), soft: ex.soft ?? 0.5 };
  bones.forEach((b, i) => { if (ex.r?.[i]) p["r_" + b.id] = ex.r[i]; if (ex.s?.[i] !== undefined) p["s_" + b.id] = ex.s[i]; });
  if (ex.spring) { const pr = SPRING_PRESETS.find((q) => q.id === ex.spring) ?? SPRING_PRESETS[0]; p.spr = JSON.stringify([{ id: "g1", name: "Spring", bones: ["b1", "b2", "b3"], preset: pr.id, ...pr.s, ...(ex.set ?? {}) }]); }
  const m = newMod("bones", ["o"]); m.p = { ...m.p, ...p } as never;
  const frames = ex.move ? 48 : 1, tracks = ex.move ? { o: { "t.x": [{ f: 0, v: -28, i: "ease" as const }, { f: 8, v: 28, i: "ease" as const }, { f: 24, v: 28, i: "ease" as const }, { f: 32, v: -28, i: "ease" as const }, { f: 48, v: -28 }] } } as Record<string, Record<string, import("../core/anim").Key[]>> : {};
  return { ...emptyScene(), nodes: { o: { id: "o", kind: "shape", name: "o", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 26, h: 100 }, fill: null, stroke: null } as never }, root: ["o"], mods: [m], anim: { fps: 24, frames, tracks } };
}
function BonesPic({ ex }: { ex: ExBones }) {
  const ref = useRef<HTMLCanvasElement>(null), w = 104, h = 120, s0 = useMemo(() => bonesScene(ex), [ex]), moving = !!(ex.move || ex.swing);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!; let f = 0, raf = 0, last = 0;
    const paint = (fr: number) => {
      let s = s0; if (ex.swing) { const m = s.mods![0], k = Math.sin((fr / 36) * Math.PI * 2) * ex.swing; s = { ...s, mods: [{ ...m, p: { ...m.p, r_b1: k * 0.4, r_b2: k * 0.7, r_b3: k } as never }] }; }
      const P = ffdParts(s, "o", fr), W = worldAt(s, "o", fr), sk = P?.fb, k = Math.min(w, h) / 130, map = (q: [number, number]): [number, number] => { const a = sk ? skinPoint(sk, q[0], q[1]) : q, b = affApply(W, a[0], a[1]); return [w / 2 + b[0] * k, h * 0.52 + b[1] * k]; };
      x.setTransform(2, 0, 0, 2, 0, 0); x.fillStyle = "#fbf8f1"; x.fillRect(0, 0, w, h); x.fillStyle = "#d9d2c0"; x.fillRect(0, h * 0.52 + 50 * k, w, h);
      x.beginPath(); STALK.forEach((q, i) => { const [u, v] = map(q); if (i) x.lineTo(u, v); else x.moveTo(u, v); }); x.closePath(); x.fillStyle = "#7cc7a4"; x.fill(); x.lineWidth = 1.6; x.strokeStyle = "#2a5a46"; x.stroke();
      for (const L of BANDS) { x.beginPath(); L.forEach((q, i) => { const [u, v] = map(q); if (i) x.lineTo(u, v); else x.moveTo(u, v); }); x.lineWidth = 1; x.stroke(); }
      if (ex.bones !== false) {      // the bones as the Bone editor draws them: posed by the same modifier (keys + spring)
        const m = s.mods![0], pose = poseFb(fbDef(m.p), m.p, springAt(s, m, fr, 24));
        x.strokeStyle = "#2f6fd0"; x.lineWidth = 2.5; x.lineCap = "round"; for (const b of pose.values()) { const H = affApply(W, b.H[0], b.H[1]), T = affApply(W, b.T[0], b.T[1]); x.beginPath(); x.moveTo(w / 2 + H[0] * k, h * 0.52 + H[1] * k); x.lineTo(w / 2 + T[0] * k, h * 0.52 + T[1] * k); x.stroke(); x.fillStyle = "#fff"; x.beginPath(); x.arc(w / 2 + H[0] * k, h * 0.52 + H[1] * k, 2.5, 0, 7); x.fill(); x.stroke(); }
        if (ex.pin) { const q = affApply(W, 0, 0); x.fillStyle = "#e8602c"; x.beginPath(); x.arc(w / 2 + q[0] * k, h * 0.52 + q[1] * k, 3.5, 0, 7); x.fill(); }
      }
      if (ex.wire) {      // Subdivision › Show Wireframe: the mesh the art bends on (Density 1..10 = 12..66 cells, as the Bone Editor draws it)
        const n = Math.round(6 + Math.min(10, Math.max(1, ex.wire)) * 6), pt = (u: number, v: number) => map([-13 + 26 * u, -50 + 100 * v]); x.strokeStyle = "rgba(47,111,208,0.55)"; x.lineWidth = 0.6;
        for (let j = 0; j <= n; j++) { x.beginPath(); for (let i = 0; i <= n; i++) { const c = pt(i / n, j / n); if (i) x.lineTo(c[0], c[1]); else x.moveTo(c[0], c[1]); } x.stroke(); }
        for (let i = 0; i <= n; i++) { x.beginPath(); for (let j = 0; j <= n; j++) { const c = pt(i / n, j / n); if (j) x.lineTo(c[0], c[1]); else x.moveTo(c[0], c[1]); } x.stroke(); }
      }
    };
    if (!moving) { paint(0); return; }
    const N = ex.move ? 48 : 36, tick = (t: number) => { if (t - last >= 1000 / 24) { last = t; paint(f); f = (f + 1) % N; } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [s0, ex, moving]);
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} className="gx-pic gx-bones" />;
}

// ---------------- Character Mask: a mummy picture (body, head, red arm on a backdrop) cut by the tool's own mask code ----------------
const MW = 200;
let mummy: { cv: OffscreenCanvas; px: Uint8ClampedArray } | null = null;
function mummyPic() {
  if (mummy) return mummy; const cv = new OffscreenCanvas(MW, MW), x = cv.getContext("2d")!;
  x.fillStyle = "#efe6cf"; x.fillRect(0, 0, MW, MW); x.fillStyle = "#c9c0a8"; for (let i = 0; i < 8; i++) x.fillRect(0, 22 + i * 24, MW, 2);      // a backdrop with lines
  x.fillStyle = "#8a8f9c"; x.fillRect(74, 52, 52, 128); x.fillStyle = "#b6bac4"; for (let i = 0; i < 9; i++) x.fillRect(74, 58 + i * 14, 52, 4);      // the body (wrapped)
  x.fillStyle = "#e9c39b"; x.beginPath(); x.arc(100, 34, 22, 0, 7); x.fill(); x.fillStyle = "#222"; x.fillRect(91, 30, 5, 5); x.fillRect(104, 30, 5, 5);
  x.fillStyle = "#d8352a"; x.fillRect(124, 70, 58, 16); x.fillStyle = "#e9c39b"; x.beginPath(); x.arc(184, 78, 9, 0, 7); x.fill();      // the red arm + hand
  mummy = { cv, px: x.getImageData(0, 0, MW, MW).data }; return mummy;
}
const SHOULDER = [126, 78];
function maskCanvas(sel: Uint8Array) { const c = new OffscreenCanvas(MW, MW), x = c.getContext("2d")!, im = x.createImageData(MW, MW); for (let i = 0; i < sel.length; i++) if (sel[i]) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); return c; }
function armMask(feather = 0) { const { px } = mummyPic(), a = colourSelect(px, MW, MW, [78 * MW + 150], 40, true), h = colourSelect(px, MW, MW, [78 * MW + 184], 40, true); for (let i = 0; i < a.length; i++) a[i] |= h[i];
  const m = maskCanvas(a); if (!feather) return m; const f = new OffscreenCanvas(MW, MW), x = f.getContext("2d")!; x.filter = `blur(${feather}px)`; x.drawImage(m, 0, 0); return f; }
function MaskPic({ ex }: { ex: ExMask }) {
  const ref = useRef<HTMLCanvasElement>(null), w = 120;
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!, { cv, px } = mummyPic(); let raf = 0, f = 0, last = 0;
    const tint = (m: OffscreenCanvas, col: string, a = 0.6) => { const t = new OffscreenCanvas(MW, MW), tx = t.getContext("2d")!; tx.drawImage(m, 0, 0); tx.globalCompositeOperation = "source-in"; tx.fillStyle = col; tx.fillRect(0, 0, MW, MW); x.globalAlpha = a; x.drawImage(t, 0, 0); x.globalAlpha = 1; };
    const checker = () => { for (let j = 0; j < MW; j += 10) for (let i = 0; i < MW; i += 10) { x.fillStyle = (i + j) % 20 ? "#cfcfcf" : "#f4f4f4"; x.fillRect(i, j, 10, 10); } };
    const paint = (turn: number) => {
      x.setTransform((w * 2) / MW, 0, 0, (w * 2) / MW, 0, 0); x.clearRect(0, 0, MW, MW);
      if (ex.show === "wand") { x.drawImage(cv, 0, 0); tint(maskCanvas(colourSelect(px, MW, MW, [78 * MW + 150], ex.tol ?? 40, true)), "#2f6fd0"); x.fillStyle = "#fff"; x.strokeStyle = "#000"; x.beginPath(); x.arc(150, 78, 4, 0, 7); x.fill(); x.stroke(); return; }
      if (ex.show === "brush") { x.drawImage(cv, 0, 0); const m = new OffscreenCanvas(MW, MW), mx = m.getContext("2d")!, hd = ex.hard ?? 0.6;
        for (let i = 0; i <= 20; i++) { const cx = 70 + i * 3, cy = 40 + Math.sin(i / 3) * 18, g = mx.createRadialGradient(cx, cy, 0, cx, cy, 22); g.addColorStop(0, "#fff"); g.addColorStop(Math.max(0.01, Math.min(0.99, hd)), "#fff"); g.addColorStop(1, "rgba(255,255,255,0)"); mx.fillStyle = g; mx.beginPath(); mx.arc(cx, cy, 22, 0, 7); mx.fill(); }
        tint(m, "#ff3b30"); return; }
      if (ex.show === "lasso") { x.drawImage(cv, 0, 0); const pts = [[72, 8], [130, 10], [128, 60], [100, 66], [70, 58]]; const m = new OffscreenCanvas(MW, MW), mx = m.getContext("2d")!; mx.fillStyle = "#fff"; mx.beginPath(); pts.forEach((q, i) => (i ? mx.lineTo(q[0], q[1]) : mx.moveTo(q[0], q[1]))); mx.closePath(); mx.fill(); tint(m, "#2fb35a");
        x.setLineDash([4, 3]); x.strokeStyle = "#000"; x.lineWidth = 1.5; x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.stroke(); x.setLineDash([]); return; }
      if (ex.show === "view") { x.drawImage(cv, 0, 0); const v = new OffscreenCanvas(MW, MW), vx = v.getContext("2d")!; vx.fillStyle = "rgba(12,14,22,0.82)"; vx.fillRect(0, 0, MW, MW); vx.globalCompositeOperation = "destination-out"; vx.drawImage(armMask(), 0, 0); x.drawImage(v, 0, 0); return; }
      if (ex.show === "bg") { checker(); const pic = new OffscreenCanvas(MW, MW), p2 = pic.getContext("2d")!; p2.drawImage(cv, 0, 0); if ((ex.tol ?? -1) >= 0) { p2.globalCompositeOperation = "destination-out"; p2.drawImage(maskCanvas(backgroundOf(px, MW, MW, ex.tol!)), 0, 0); } x.drawImage(pic, 0, 0); return; }
      // cut / order: the rest of the picture (with or without the hole) + the arm part turned about the shoulder
      const m = armMask(ex.feather ?? 0), rest = new OffscreenCanvas(MW, MW), rx = rest.getContext("2d")!; rx.drawImage(cv, 0, 0); if (!ex.keep) { rx.globalCompositeOperation = "destination-out"; rx.drawImage(m, 0, 0); }
      const arm = new OffscreenCanvas(MW, MW), ax = arm.getContext("2d")!; ax.drawImage(cv, 0, 0); ax.globalCompositeOperation = "destination-in"; ax.drawImage(m, 0, 0);
      const drawArm = () => { x.save(); x.translate(SHOULDER[0], SHOULDER[1]); x.rotate((turn * Math.PI) / 180); x.translate(-SHOULDER[0], -SHOULDER[1]); x.drawImage(arm, 0, 0); x.restore(); };
      if (ex.show === "order" && !ex.front) { x.fillStyle = "#26304a"; x.fillRect(0, 0, MW, MW); drawArm(); x.drawImage(rest, 0, 0); } else { x.fillStyle = "#26304a"; x.fillRect(0, 0, MW, MW); x.drawImage(rest, 0, 0); drawArm(); }
    };
    if (!ex.swing) { paint(ex.turn ?? 0); return; }
    const tick = (t: number) => { if (t - last >= 1000 / 24) { last = t; paint(Math.sin((f / 36) * Math.PI * 2) * 40 + 30); f = (f + 1) % 36; } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [ex]);
  return <canvas ref={ref} width={w * 2} height={w * 2} style={{ width: w, height: w }} className="gx-pic gx-mask" />;
}

// ---------------- timeline: a ball between two keys ----------------
function MovePic({ ex }: { ex: ExMove }) {
  const ref = useRef<HTMLCanvasElement>(null), w = 170, h = 64;
  const keys = useMemo(() => {      // the keys made by the timeline's own functions: setKey, easeKeys (Keys: Linear / Easy ease / in / out / hold), an easing preset
    let s: Scene = { ...emptyScene(), nodes: { b: { id: "b", kind: "shape", name: "b", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 5, ry: 5 }, fill: null, stroke: null } as never }, root: ["b"], anim: { fps: 24, frames: 24, tracks: {} } };
    s = setKey(setKey(s, "b", "t.x", 0, 0), "b", "t.x", 18, 100);
    if (ex.ease) s = easeKeys(s, [{ id: "b", p: "t.x", f: 0 }, { id: "b", p: "t.x", f: 18 }], ex.ease as never);
    const tr = s.anim!.tracks.b["t.x"]; return ex.tc ? tr.map((q) => (q.f === 0 ? { ...q, fx: { k: "tc" as const, c: ex.tc as never, a: 0.5 } } : q)) : ex.fx ? tr.map((q) => (q.f === 0 ? { ...q, fx: { k: ex.fx as never } } : q)) : tr;
  }, [ex]);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!; let f = 0, raf = 0, last = 0; const X = (v: number) => 12 + (v / 100) * (w - 24);
    const paint = (fr: number) => {
      x.setTransform(2, 0, 0, 2, 0, 0); x.fillStyle = "#fbf8f1"; x.fillRect(0, 0, w, h);
      x.fillStyle = "#9aa0ad"; for (let k = 0; k <= 18; k++) { const v = Number(valueAt(keys, k)); x.beginPath(); x.arc(X(v), 16, 2, 0, 7); x.fill(); }      // the spacing chart: one dot per frame
      x.strokeStyle = "#d0c8b6"; x.beginPath(); x.moveTo(X(0), 44); x.lineTo(X(100), 44); x.stroke();
      const v = Number(valueAt(keys, Math.min(fr, 18))); x.fillStyle = "#e8602c"; x.beginPath(); x.arc(X(v), 44, 7, 0, 7); x.fill();
    };
    const tick = (t: number) => { if (t - last >= 1000 / 24) { last = t; paint(f); f = (f + 1) % 30; } raf = requestAnimationFrame(tick); };
    paint(18); raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [keys]);
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} className="gx-pic gx-move" />;
}
// ▶ Try it on a Free bones / timeline example: a spring preset goes on the selected object's bones (its spring groups); an ease goes on
// the selected keys (the timeline's own Keys buttons)
function tryAnim(ex: ExBones | ExMove): string {
  const S = useApp.getState();
  if (ex.k === "move") return (ex.tc ? "Right-click a key on the timeline › Transition Curve (" + ex.tc + ")" : "Select keys on the timeline, then use its Keys buttons (" + (ex.ease ?? ex.fx) + ")");
  const t = S.selection[0], m = (S.doc.scene.mods ?? []).find((q) => q.type === "bones" && q.targets[0] === t); if (!m) return "Select an object with Free bones first";
  const pr = SPRING_PRESETS.find((q) => q.id === ex.spring); if (!pr) return "Nothing to put on";
  const def = fbDef(m.p), gs = [{ id: "g" + Date.now().toString(36), name: pr.name, bones: def.bones.map((b) => b.id), preset: pr.id, ...pr.s }];
  S.setScene({ ...S.doc.scene, mods: (S.doc.scene.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, spr: JSON.stringify(gs), sprOn: true } as never } : q)) }, "Guide: spring " + pr.name);
  return "Spring " + pr.name + " on its bones - move the object and play";
}
