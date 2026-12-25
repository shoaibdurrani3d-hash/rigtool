// 🔄 360 Turn (Character › Create › Turn, and step 4 "360 Views"): the one maker for how a character's head turns. The same window as in the
// Face Creator (ui/faceTurnUI.ts: angle pad, Layout Quick / Normal / Adv. 25 / 360°, Preview, Record, Layers with ✂ masks, Fix this point),
// working on the character on the canvas: its drawn or generated turn stays under your changes (rig.h360.fix, core/turnRig.ts), drawn here by
// the app's own renderer, so what you see is what the canvas and the video show. Every change is one undo step.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { setKey } from "../core/anim";
import { emptyScene } from "../core/doc";
import { dvAt, fixPlace, isZero, padToTurn, pkey, QUICK_DEFAULT, xfAt, type Head360, type HLayout, type TurnFix } from "../core/head360";
import { ensure360, quickSetup } from "../core/head360Edit";
import { faceLayer, maskState, setMasked } from "../core/headLayers";
import { charOf, rigOf, setRig } from "../core/rig";
import { fixOnRig, headAt, readyTurn, regrid, setFix, setPitch, withWas, type HeadAt } from "../core/turnRig";
import type { Id, Scene, SceneNode } from "../core/types";
import { Renderer } from "../render/renderer";
import { FC_CSS } from "./faceCreatorUI";
import { mountTurn, TURN_CSS } from "./faceTurnUI";
import { openGuide } from "./guideView";
import { hitTest } from "./hit";
import { useApp } from "./store";

const S = () => useApp.getState();
export const useTurnWindow = create<{ id: Id | null; note: string }>(() => ({ id: null, note: "" }));
export const closeTurn = () => useTurnWindow.setState({ id: null });
/** the character a 360 Turn can be made for: the picked one, else the only one on the canvas */
export function turnChar(): Id | null {
  const sc = S().doc.scene; for (const q of S().selection) { const c = charOf(sc, q); if (c && rigOf(c)) return c.id; }
  const all = Object.values(sc.nodes).filter((n) => rigOf(n)); return all.length === 1 ? all[0].id : null;
}
const refuse = (t: string): false => { S().say(t); useTurnWindow.setState({ note: t }); window.setTimeout(() => { if (useTurnWindow.getState().note === t) useTurnWindow.setState({ note: "" }); }, 7000); return false; };
export function openTurn(id: Id | null = turnChar()): boolean {
  if (!id) return refuse("Pick a character first (click it on the canvas): its head turns in the 360 Turn window");
  let s = S().doc.scene; if (!rigOf(s.nodes[id])?.h360) { const e = ensure360(s, id); if (!e.ok) return refuse("The head of \"" + s.nodes[id]?.name + "\" has no layers to turn. " + (e.why ?? "") + ", or put a Face Creator face on it (step 2)"); s = e.scene; const h = rigOf(s.nodes[id])?.h360; if (h && !Object.keys(h.pts).length) s = quickSetup(s, id, { ...QUICK_DEFAULT }); }      // a head without a turn gets one from its front drawing
  s = readyTurn(s, id); if (!Object.keys(rigOf(s.nodes[id])!.h360!.sets ?? {}).length) return refuse("This head is one plain drawing. Put a Face Creator face on it first (step 2 Face), then turn it here");
  if (s !== S().doc.scene) S().setScene(s, "360 Turn: ready"); useTurnWindow.setState({ id, note: "" }); return true;
}

/** the character's head as the window's source (see fcSource in ui/faceTurnUI.ts) */
function rigSource(id: Id, step: () => string) {
  const sc = () => S().doc.scene, rig = () => rigOf(sc().nodes[id])!, T = (): TurnFix => { const f = rig().h360!.fix; if (f) return f; const n = fixOnRig(sc(), id), p = rig().h360!.pit ?? [15, 15]; return { ...n, quick: { ...n.quick, u: p[0], d: p[1] } }; };
  const set = (s: Scene, label = "360 Turn") => S().setScene(s, label, "turn360:" + step());
  // the head alone, at rest, turned: cached for the frame being drawn
  let C: { k: string; doc: Scene; s: Scene; at: HeadAt } | null = null;
  const posed = (x: number, y: number, masked = true) => { const doc = sc(), hx = padToTurn(T(), x), k = [hx.toFixed(4), y.toFixed(4), masked].join(); if (C && C.doc === doc && C.k === k) return C;
    const n = doc.nodes[id]; let s = setRig({ ...emptyScene(), textures: doc.textures, lib: doc.lib, fonts: doc.fonts, nodes: { ...doc.nodes, [id]: { ...n, parent: null, visible: true, opacity: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as SceneNode }, root: [id] } as Scene, id, (r) => ({ ...r, view: 0, pitch: 0, pose: {}, fw: {}, z: {}, vo: {}, root: undefined, pins: undefined, m3: undefined, fv: {}, hx, hy: y, hl: 0 }));
    if (!masked) { const nodes = { ...s.nodes }; for (const ids of Object.values(rigOf(s.nodes[id])!.h360!.sets ?? {})) for (const q of ids) { const m = nodes[q]; if (m && (m.extra as { mask?: unknown } | undefined)?.mask && !/^iris/.test(m.name)) nodes[q] = { ...m, extra: { ...m.extra, mask: undefined } } as SceneNode; } s = { ...s, nodes }; }
    return (C = { k, doc, s, at: headAt(s, id, hx, y) }); };
  // the picture: the head with room for hair and turning, 400 : 470 as in the Face Creator
  const vb = ((): [number, number, number, number] => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const face = posed(0, 0).at.box.Face ?? Object.values(posed(0, 0).at.box)[0]; for (const v of [0, 1, -1]) { const hx = v; for (const b of Object.values(headAt(setRig(posed(0, 0).s, id, (r) => ({ ...r, hx })), id, hx, 0).box)) { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } }
    if (face) { const fh = face[3] - face[1]; y1 = Math.min(y1, face[3] + fh * 0.35); } const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = Math.max((y1 - y0) * 1.16, ((x1 - x0) * 1.1 * 470) / 400), w = (h * 400) / 470; return [cx - w / 2, cy - h / 2, w, h]; })();
  const gl = document.createElement("canvas"), rd = new Renderer(gl); rd.showFrame = false;
  const paint = (s: Scene, box: number[], W: number, H: number, bg: string) => { if (gl.width !== W || gl.height !== H) { gl.width = W; gl.height = H; } const zoom = W / box[2], n = s.nodes[id]; return rd.render({ ...s, frame: { ...s.frame, w: box[2], h: box[3], bg }, nodes: { ...s.nodes, [id]: { ...n, t: { ...n.t, x: -box[0], y: -box[1] } } } } as Scene, { cx: box[2] / 2, cy: box[3] / 2, zoom }, W, H, 1, undefined, 0); };
  let last: (() => void) | null = null, wait = 0; rd.onDirty = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => last?.()); };
  const cvIn = (el: HTMLElement, cls: string) => { let c = el.querySelector("canvas"); if (!c) { el.innerHTML = ""; c = document.createElement("canvas"); c.className = cls; c.style.cssText = "width:100%;height:100%;display:block"; el.appendChild(c); } return c; };
  const faceId = () => { for (const ids of Object.values(rig().h360!.sets ?? {})) for (const q of ids) { const m = (sc().nodes[q]?.extra as { mask?: { id: Id; invert?: boolean } } | undefined)?.mask; if (m && !m.invert && !/^iris/.test(sc().nodes[q].name)) return m.id; } return faceLayer(sc(), id); };
  const ids = (n: string) => rig().h360!.sets?.[n] ?? [], irisIn = (n: string) => ids(n).filter((q) => /^iris/.test(sc().nodes[q]?.name ?? "")).flatMap((q) => (sc().nodes[q] as SceneNode & { children?: Id[] }).children ?? []).filter((q) => /^iris_in/.test(sc().nodes[q]?.name ?? ""));
  return {
    T, setT: (t: TurnFix, label?: string) => set(setFix(sc(), id, withWas(sc(), id, t, rig().h360!.fix)), label), ensure: () => {}, vb: () => vb,
    at: (x: number, y: number) => { const a = posed(x, y).at; return { S: { box: a.box, W: rig().h360!.fw ?? 1 }, order: [...a.order], at: Object.fromEntries(Object.keys(a.box).map((n) => [n, { name: n, T: a.T[n], bend: null, hide: !!a.hide[n] }])) }; },
    stage: (el: HTMLElement, x: number, y: number, o: { masked: boolean; ghost: [number, number][] }) => {
      last = () => { if (!el.isConnected) return; const c = cvIn(el, "tw-stage"), k = Math.min(2, window.devicePixelRatio || 1), W = Math.max(40, Math.round(el.clientWidth * k)), H = Math.max(40, Math.round(el.clientHeight * k)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const X = c.getContext("2d")!;
        const main = posed(x, y, o.masked).s, list: [Scene, number][] = [...o.ghost.map(([a, b], i): [Scene, number] => [posed(a, b, o.masked).s, i ? 0.5 : 1]), [main, o.ghost.length ? 0.6 : 1]];
        for (const [s, a] of list) { paint(s, vb, W, H, "#262932"); X.globalAlpha = a; X.drawImage(gl, 0, 0); } X.globalAlpha = 1; posed(x, y); }; last(); },
    card: (el: HTMLElement, x: number, y: number, masked: boolean) => { const c = cvIn(el, "tw-card"); c.width = 160; c.height = 176; const s = posed(x, y, masked).s, box = [vb[0], vb[1] + (vb[3] - (vb[2] * 176) / 160) / 2, vb[2], (vb[2] * 176) / 160], go = (n: number) => { if (!c.isConnected) return; const st = paint(s, box, 160, 176, "#d9d3c8"); c.getContext("2d")!.drawImage(gl, 0, 0); if (st.queued && n < 12) setTimeout(() => go(n + 1), 60); }; go(0); },
    key: () => JSON.stringify(T().pts) + T().layout + JSON.stringify(rig().h360!.pit ?? 0),
    mask: (n: string) => { const f = faceId(), q = ids(n).find((z) => !/^iris|_line$/.test(sc().nodes[z]?.name ?? "")); return !!q && !!f && maskState(sc(), id, q, f) !== "off"; },
    setMask: (n: string, on: boolean) => { const f = faceId(); if (!f) return; let s = setMasked(sc(), id, ids(n).filter((z) => !/^iris/.test(sc().nodes[z]?.name ?? "")), on, f); const nodes = { ...s.nodes }; for (const q of irisIn(n)) nodes[q] = { ...nodes[q], extra: { ...nodes[q].extra, mask: on ? { id: f, mode: "alpha", invert: false } : undefined } } as SceneNode; s = { ...s, nodes }; set(s, "360 Turn: ✂ mask"); },
    pick: (_e: unknown, p: [number, number]) => { if (!C) return null; const h = hitTest(C.s, p[0], p[1], 1); if (!h) return null; const own = new Map(Object.entries(rig().h360!.sets ?? {}).flatMap(([n, l]) => l.map((q) => [q, n] as const))); for (let q: Id | null = h, i = 0; q && i < 12; i++) { const n = own.get(q); if (n) return n; q = C.s.nodes[q]?.parent ?? null; } return null; },
    fresh: () => undefined,
    average: (t: TurnFix, key: string): TurnFix => { const [x, y] = key.split(":").map(Number), w = { ...t, pts: { ...t.pts } }; delete w.pts[key]; const H = { layout: w.layout, frame: "head", pts: w.pts, grid: w.grid } as Head360, xf: Record<string, object> = {}, dv: Record<string, number[]> = {}; for (const n of Object.keys(rig().h360!.sets ?? {})) { const o = xfAt(H, n, x, y); if (!isZero(o)) xf[n] = { x: o.x, y: o.y, r: o.r, sx: o.sx, sy: o.sy, ...(o.h >= 0.5 ? { h: 1 } : {}) }; const D = Object.values(w.pts).some((p) => p.dv?.[n]) ? dvAt(H, n, x, y) : []; if (D.some((q) => Math.abs(q) > 1e-6)) dv[n] = D; }
      return { ...t, pts: { ...t.pts, [key]: { ...(Object.keys(xf).length ? { xf } : {}), ...(Object.keys(dv).length ? { dv } : {}) } } }; },
    layout: (l: HLayout) => set(setFix(sc(), id, regrid(T(), { layout: l })), "360 Turn: layout"),
    quick: (q: TurnFix["quick"]) => { const f = regrid(T(), { quick: q }); set(setPitch(setFix(sc(), id, f), id, q.u, q.d), "360 Turn: biggest angles"); },
    recorded: (take: { fps: number; hx: number[]; hy: number[] }) => {
      let s = sc(); const fps = s.anim?.fps ?? 24, f0 = S().frame, n = Math.round((take.hx.length / take.fps) * fps), f = T(), hl = (rig().hl ?? 0) / 90;
      for (let i = 0; i <= n; i += 2) { const j = Math.min(take.hx.length - 1, Math.round((i / fps) * take.fps)); s = setKey(setKey(s, id, "rig.hx", f0 + i, Math.round((padToTurn(f, take.hx[j]) - hl) * 1000) / 1000), id, "rig.hy", f0 + i, take.hy[j]); }
      set(s, "360 Turn: recorded head turn"); return `written as Head keys on the timeline from frame ${f0}`; },
    rig: true, dispose: () => { last = null; rd.dispose(); (gl.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); }, place: fixPlace, pkey,
  };
}

const HEAD = `<div id="fc-top"><h1>🔄 360 Turn <small data-tw-name></small></h1><button data-tw="undo" title="Undo (Ctrl+Z)">↶</button><button data-tw="redo" title="Redo (Ctrl+Y)">↷</button><button data-tw="reset" title="Takes all your changes off: the turn as it was drawn or generated">↺ Generated turn</button><span style="flex:1"></span><span class="tw-look">On the canvas the head looks</span><div class="seg tw-hl" data-tw-hl></div><button class="on" data-tw="close" title="Everything is already on the character">✔ Done</button></div><div id="fc-main" style="display:none"></div>`;
export function TurnWindow() { const id = useTurnWindow((q) => q.id), there = useApp((s) => !!id && !!rigOf(s.doc.scene.nodes[id])?.h360); const note = useTurnWindow((q) => q.note); return id && there ? <Win key={id} id={id} /> : note ? <div className="t2-note" onClick={() => useTurnWindow.setState({ note: "" })}>🔄 {note}</div> : null; }
function Win({ id }: { id: Id }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = box.current!, sh = host.shadowRoot ?? host.attachShadow({ mode: "open" }); sh.innerHTML = `<style>${FC_CSS}${TURN_CSS}.tw-look{color:var(--mut);font-size:12px}.tw-hl{display:flex;margin-right:10px}.fcx .tw-hl button{white-space:nowrap;min-width:72px;padding-left:4px;padding-right:4px}.fcx #fc-tstage{background:#262932}</style><div class="fcx">${HEAD}</div>`;
    const root = sh.querySelector(".fcx") as HTMLElement, q = <E extends HTMLElement>(s: string) => root.querySelector<E>(s)!; let n = 0, made = Math.random().toString(36).slice(2, 7);
    const src = rigSource(id, () => made + n), ui = mountTurn(root, { src, push: () => { n++; }, guide: () => openGuide("ch-turn360") });
    q("[data-tw-name]").textContent = S().doc.scene.nodes[id]?.name ?? "";
    const look = () => { const hl = rigOf(S().doc.scene.nodes[id])?.hl ?? 0; q("[data-tw-hl]").innerHTML = [[-45, "◀ Left"], [0, "Front"], [45, "Right ▶"]].map(([v, l]) => `<button data-hl="${v}" class="${Math.abs(hl - +v) < 1 ? "on" : ""}">${l}</button>`).join(""); root.querySelectorAll<HTMLElement>("[data-hl]").forEach((b) => (b.onclick = () => { n++; S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, hl: +b.dataset.hl! })), "Where the head looks"); look(); })); }; look();
    ui.show(true);
    const act: Record<string, () => void> = { undo: () => { S().undo(); ui.redraw(); look(); }, redo: () => { S().redo(); ui.redraw(); look(); }, reset: () => { n++; S().setScene(setFix(S().doc.scene, id, { layout: src.T().layout, quick: src.T().quick, pts: {} }), "360 Turn: your changes off"); ui.redraw(); }, close: closeTurn };
    root.querySelectorAll<HTMLElement>("[data-tw]").forEach((b) => (b.onclick = () => act[b.dataset.tw!]()));
    const keys = (e: KeyboardEvent) => { const t = (e.composedPath()[0] ?? e.target) as HTMLElement, typing = t?.tagName === "INPUT" && !/^(range|checkbox)$/.test((t as HTMLInputElement).type); if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); act[e.key.toLowerCase() === "y" || e.shiftKey ? "redo" : "undo"](); return; } if (ui.key(e, typing)) { e.stopImmediatePropagation(); return; } if (e.key === "Escape") { e.stopImmediatePropagation(); closeTurn(); return; } if (!typing) e.stopImmediatePropagation(); };
    window.addEventListener("keydown", keys, true); const ro = new ResizeObserver(() => ui.redraw()); ro.observe(root); (window as unknown as { __tw?: unknown }).__tw = { ui, src };
    return () => { window.removeEventListener("keydown", keys, true); ro.disconnect(); ui.show(false); src.dispose(); sh.innerHTML = ""; };
  }, [id]);
  return <div ref={box} data-fc-window="1" data-turn-window="1" style={{ position: "fixed", inset: 0, zIndex: 950 }} />;
}
