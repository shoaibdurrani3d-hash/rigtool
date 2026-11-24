// World map (Phase 10A): the scene seen like a game map, following the playhead. Top view or a small orbiting 3D
// view of the ground: characters (capsules, facing arrow, name), objects and effects, lights (sun direction,
// lamps with their reach), the camera (frustum, target, where it travels over the whole video), set layers as
// walls. Click a character or object to select it; drag one to move it (keyed at the playhead when animated).
import { useEffect, useRef, useState } from "react";
import { useStore } from "./store";
import { cameraStateAt, makeProjector, type V3 } from "../engine/camera";
import { applyCameraPatch } from "../engine/cameraEdit";
import { charTypeOf, isShown, placementOf, syncCameraScene } from "../engine/render";
import { lightRigAt, newLight } from "../engine/lighting";
import { evalKeys } from "../engine/keys";
import { activeAttach, propWorld } from "../engine/props";
import { FX_PRESETS } from "../engine/particles";
import { trackAt, setTrack } from "../engine/tracks";
import type { Animated, Key, Project, PropLayer } from "../engine/types";

type MMod = typeof import("../engine/models");
export type MapPlace = { kind: "character" | "object" | "effect" | "light" | "camera" | "aim" | "walk"; x: number; y: number; z: number; what?: string; who?: string };
type Hover = { x: number; z: number; y: number; n: V3; onSet: boolean };
type XF = { toScreen: (p: V3) => [number, number]; fromScreen: (mx: number, my: number, y?: number) => [number, number]; k: number; cx: number; cz: number };
type View = { yaw: number; pitch: number; zoom: number; panX: number; panZ: number; freeze?: { cx: number; cz: number; k: number } };      // freeze: the map's framing is held while an object is being dragged, so it stays under the mouse
interface Item { id: string; x: number; z: number; y: number; r: number; kind: "char" | "prop" | "fx" | "handle" | "cam" | "camturn"; of?: string }

const setStatic = (keys: Key<number>[], t: number, v: number): Key<number>[] => {
  if (keys.length <= 1) return [{ t: 0, v }];
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-3); out.push({ t, v, ease: "smooth" }); return out.sort((a, b) => a.t - b.t);
};

// docked (in the Story Nodes editor): shows a preview project with its own clock; read only
// the set (a 3D environment) as placed at time t: what the map needs to render it from above and read its surface
function envOf(P: Project, t: number) {
  const L = P.layers.find((l): l is PropLayer => l.kind === "prop" && l.visible && !!l.model?.env);
  if (!L || !L.model) return null;
  const cam = makeProjector(cameraStateAt(P.camera, t), P.width, P.height), W = propWorld(P, L, t, cam);
  if (!W) return null;
  const sc = L.tracks.scale?.length ? trackAt(L, "scale", t) : 1;
  return { src: L.model.src, at: W.pos, size: L.model.size * sc, rot: { yaw: trackAt(L, "ry", t), pitch: trackAt(L, "rx", t), roll: W.rot }, anchor: L.model.anchor };
}
const CRATE = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="4" y="4" width="92" height="92" rx="4" fill="#b98546" stroke="#5a3b1c" stroke-width="6"/><path d="M8 8L92 92M92 8L8 92" stroke="#7a5228" stroke-width="7"/><rect x="4" y="4" width="92" height="92" rx="4" fill="none" stroke="#5a3b1c" stroke-width="6"/></svg>');

export default function WorldMap({ onClose, preview, docked, busy, onPlace }: { onClose?: () => void; preview?: Project | null; docked?: boolean; busy?: boolean; onPlace?: (q: MapPlace) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const storeProject = useStore((s) => s.project), storeTime = useStore((s) => s.time), storeSel = useStore((s) => s.selection);
  const [ptime, setPtime] = useState(0), [playing, setPlaying] = useState(false);
  const project = preview || storeProject, time = preview ? ptime : storeTime, selection = preview ? null : storeSel;
  useEffect(() => {
    if (!playing || !preview) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => { const dt = (now - last) / 1000; last = now; setPtime((t) => { const d = Math.max(0.5, preview.duration || 1); return t + dt > d ? 0 : t + dt; }); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, preview]);
  const [mode, setMode] = useState<"top" | "3d">("top");
  const view = useRef<View>({ yaw: 0, pitch: 90, zoom: 1, panX: 0, panZ: 0 });
  const items = useRef<Item[]>([]);
  const xf = useRef<XF | null>(null);
  // three.js (only when the project has a 3D set), the surface under the mouse, the right-click menu
  const MM = useRef<MMod | null>(null);
  const hover = useRef<Hover | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; at: Hover } | null>(null);
  const env = envOf(project, time);
  useEffect(() => {
    if (!env) return;
    let off = () => {};
    void import("../engine/models").then(async (m) => { MM.current = m; off = m.onModelLoaded(() => force((n) => n + 1)); await m.loadModel(env.src); force((n) => n + 1); });
    return () => off();
  }, [env?.src]);
  const drag = useRef<{ kind: "orbit" | "pan" | "move" | "rotate" | "cammove" | "camturn"; x: number; y: number; id?: string; v0: View; base?: Project; X0?: XF; m0?: [number, number] } | null>(null);
  const [, force] = useState(0);

  useEffect(() => { view.current.pitch = mode === "top" ? 90 : 32; view.current.yaw = mode === "top" ? 0 : -28; force((n) => n + 1); }, [mode]);

  useEffect(() => {
    const c = cv.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#14161b"; ctx.fillRect(0, 0, w, h);
    draw(ctx, w, h, project, time, selection, view.current, items, xf, env && MM.current ? { M: MM.current, ...env } : null, hover.current);
    (window as unknown as Record<string, unknown>).__toonerMap = { items: items.current, toScreen: xf.current?.toScreen };     // for the test scripts
  });

  const pick = (mx: number, my: number) => {
    const X = xf.current; if (!X) return null;
    let best: Item | null = null, bd = 1e9;
    for (const it of items.current) { const [sx, sy] = X.toScreen([it.x, it.y, it.z]); const d = Math.hypot(sx - mx, sy - my); if (d < Math.max(10, it.r * X.k) + 4 && d < bd) { bd = d; best = it; } }
    return best;
  };
  const down = (e: React.MouseEvent) => {
    const r = cv.current!.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const hit = e.button === 0 && !e.altKey && !preview ? pick(mx, my) : null;
    if (hit && (hit.kind === "cam" || hit.kind === "camturn")) { useStore.getState().select("__camera"); drag.current = { kind: hit.kind === "cam" ? "cammove" : "camturn", x: e.clientX, y: e.clientY, id: "__camera", v0: { ...view.current }, base: useStore.getState().project }; }
    else if (hit && hit.kind === "handle") { useStore.getState().select(hit.of!); drag.current = { kind: "rotate", x: e.clientX, y: e.clientY, id: hit.of, v0: { ...view.current }, base: useStore.getState().project }; }
    else if (hit) { useStore.getState().select(hit.id); drag.current = { kind: "move", x: e.clientX, y: e.clientY, id: hit.id, v0: { ...view.current }, base: useStore.getState().project }; }
    else drag.current = { kind: e.shiftKey || e.button === 1 || mode === "top" ? "pan" : "orbit", x: e.clientX, y: e.clientY, v0: { ...view.current } };
    if (drag.current) { drag.current.X0 = xf.current || undefined; drag.current.m0 = [mx, my]; if ((drag.current.kind === "move" || drag.current.kind === "rotate" || drag.current.kind === "cammove" || drag.current.kind === "camturn") && xf.current) view.current.freeze = { cx: xf.current.cx, cz: xf.current.cz, k: xf.current.k }; }        // the view as it was when the drag started: moves are measured on the ground under the mouse, exactly
    const mv = (ev: MouseEvent) => {
      const d = drag.current; if (!d) return;
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y, X = xf.current!;
      if (d.kind === "orbit") { view.current.yaw = d.v0.yaw + dx * 0.4; view.current.pitch = Math.max(8, Math.min(90, d.v0.pitch + dy * 0.4)); force((n) => n + 1); return; }
      if (d.kind === "pan" && d.X0 && d.m0) {
        // the ground point that was under the mouse stays under it: the view's centre moves by the opposite of how far that point moved
        const r2 = cv.current!.getBoundingClientRect(), [ax, az] = d.X0.fromScreen(d.m0[0], d.m0[1]), [bx, bz] = d.X0.fromScreen(ev.clientX - r2.left, ev.clientY - r2.top);
        view.current.panX = d.v0.panX - (bx - ax); view.current.panZ = d.v0.panZ - (bz - az); force((n) => n + 1); return;
      }
      if ((d.kind === "cammove" || d.kind === "camturn") && d.base && d.X0 && d.m0) {
        const r4 = cv.current!.getBoundingClientRect(), t = useStore.getState().time, cam0 = d.base.camera;
        const c0 = cameraStateAt({ ...cam0, base: { ...cam0.base, shake: 0 }, keys: { ...cam0.keys, shake: undefined } }, t);
        const [bx, bz] = d.X0.fromScreen(ev.clientX - r4.left, ev.clientY - r4.top, d.base.groundY), q = JSON.parse(JSON.stringify(d.base)) as Project;
        if (d.kind === "cammove") {
          const [ax, az] = d.X0.fromScreen(d.m0[0], d.m0[1], d.base.groundY);
          applyCameraPatch(q, t, { tx: c0.tx + (bx - ax), tz: c0.tz + (bz - az) }, useStore.getState().autoKey);        // the camera moves; its aim, lens and distance stay
        } else {
          // aim: the camera stays where it is and turns toward the mouse (yaw 0 looks along +z, yaw 90 along +x)
          const D2R = Math.PI / 180, f0 = [Math.sin(c0.yaw * D2R) * Math.cos(c0.pitch * D2R), Math.sin(c0.pitch * D2R), Math.cos(c0.yaw * D2R) * Math.cos(c0.pitch * D2R)];
          const px = c0.tx - f0[0] * c0.dist, pz = c0.tz - f0[2] * c0.dist;
          let yaw = (Math.atan2(bx - px, bz - pz) * 180) / Math.PI; if (ev.shiftKey) yaw = Math.round(yaw / 15) * 15;
          const f1x = Math.sin(yaw * D2R) * Math.cos(c0.pitch * D2R), f1z = Math.cos(yaw * D2R) * Math.cos(c0.pitch * D2R);
          applyCameraPatch(q, t, { yaw: Math.round(yaw * 10) / 10, tx: px + f1x * c0.dist, tz: pz + f1z * c0.dist }, useStore.getState().autoKey);
        }
        useStore.setState({ project: q });
        return;
      }
      if (d.kind === "rotate" && d.id && d.base) {
        // turn a card by dragging its handle: the card's X axis points from its centre to the handle (x = cos, z = sin of the turn)
        const r2 = cv.current!.getBoundingClientRect(), [wx, wz] = X.fromScreen(ev.clientX - r2.left, ev.clientY - r2.top, d.base.groundY);
        const t = useStore.getState().time, B = d.base.layers.find((l) => l.id === d.id) as PropLayer | undefined;
        if (B) {
          const cx0 = trackAt(B, "x", t), cz0 = B.tracks.z?.length ? trackAt(B, "z", t) : B.z;
          let deg = (Math.atan2(wz - cz0, wx - cx0) * 180) / Math.PI;
          if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
          useStore.setState({ project: { ...d.base, layers: d.base.layers.map((l) => { if (l.id !== d.id) return l; const q = JSON.parse(JSON.stringify(l)) as PropLayer; setTrack(q, "ry", t, Math.round(deg * 10) / 10); return q; }) } });
        }
        return;
      }
      if (d.kind === "move" && d.id && d.base && Math.hypot(dx, dy) > 2) {
        // move it on the ground: screen drag -> world x / z (the view's turn taken out)
        // (the ground point under the mouse at the start and now: the object travels that difference, so it stays under the mouse)
        const r3 = cv.current!.getBoundingClientRect(), [ax, az] = d.X0 && d.m0 ? d.X0.fromScreen(d.m0[0], d.m0[1], d.base.groundY) : [0, 0], [bx, bz] = d.X0 ? d.X0.fromScreen(ev.clientX - r3.left, ev.clientY - r3.top, d.base.groundY) : [0, 0];
        const wx = bx - ax, wz = -(bz - az);       // (z below is applied as "minus wz", as before)
        const t = useStore.getState().time, B = d.base.layers.find((l) => l.id === d.id);
        useStore.setState({ project: { ...d.base, layers: d.base.layers.map((l) => {
          if (l.id !== d.id) return l;
          if (l.kind === "character" || l.kind === "rig") { const b = B as Animated; return { ...l, x: setStatic(b.x, t, evalKeys(b.x, t, 0) + wx), z: setStatic(b.z, t, evalKeys(b.z, t, 0) - wz) } as typeof l; }
          if (l.kind === "prop" && !activeAttach(l, t)) { const q = JSON.parse(JSON.stringify(l)) as PropLayer, b = B as PropLayer; setTrack(q, "x", t, trackAt(b, "x", t) + wx); if (q.tracks.z?.length) setTrack(q, "z", t, trackAt(b, "z", t) - wz); else q.z = b.z - wz; return q; }
          return l;
        }) } });
      }
    };
    const esc = (ev: KeyboardEvent) => {      // 14K: Esc cancels the drag and puts everything back
      if (ev.key !== "Escape" || !drag.current) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      const d = drag.current; drag.current = null; view.current.freeze = undefined;
      window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); window.removeEventListener("keydown", esc, true);
      if (d.base) useStore.setState({ project: d.base });
      force((n) => n + 1);
    };
    const up = () => {
      const d = drag.current; drag.current = null; view.current.freeze = undefined;
      window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); window.removeEventListener("keydown", esc, true);
      if ((d?.kind === "move" || d?.kind === "rotate" || d?.kind === "cammove" || d?.kind === "camturn") && d.base && useStore.getState().project !== d.base) { const fin = useStore.getState().project; useStore.setState({ project: d.base }); useStore.getState().commit((q) => { Object.assign(q, JSON.parse(JSON.stringify(fin))); }); }
    };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up); window.addEventListener("keydown", esc, true);
  };
  // the point of the world under the mouse: on a 3D set, its surface (height and slope); else the ground
  const surfaceUnder = (mx: number, my: number): Hover | null => {
    const X = xf.current; if (!X) return null;
    const gy = project.groundY;
    let [x, z] = X.fromScreen(mx, my, gy), y = gy, n: V3 = [0, -1, 0], onSet = false;
    if (env && MM.current) {
      // tilted: the point drawn under the mouse is up the slope, so settle it (a few rounds)
      for (let i = 0; i < 4; i++) {
        const s = MM.current.surfaceAt(env.src, env.at, env.size, env.rot, env.anchor, x, z);
        if (!s) break;
        y = s.y; n = s.n; onSet = true;
        const q = X.fromScreen(mx, my, y); if (Math.hypot(q[0] - x, q[1] - z) < 1) { x = q[0]; z = q[1]; break; } x = q[0]; z = q[1];
      }
    }
    return { x, z, y, n, onSet };
  };
  const moveHover = (e: React.MouseEvent) => {
    if (drag.current || menu) return;
    const r = cv.current!.getBoundingClientRect();
    hover.current = surfaceUnder(e.clientX - r.left, e.clientY - r.top); force((n) => n + 1);
    (window as unknown as { __toonerMapHover?: Hover | null }).__toonerMapHover = hover.current;     // read by the e2e tests
  };
  const context = (e: React.MouseEvent) => {
    e.preventDefault();
    const r = cv.current!.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, at = surfaceUnder(mx, my);
    if (at) { hover.current = at; setMenu({ x: Math.max(0, Math.min(mx, r.width - 200)), y: Math.max(0, Math.min(my, r.height - 210)), at }); }
  };
  const place = (kind: MapPlace["kind"], what?: string) => {
    const at = menu?.at; setMenu(null);
    if (!at) return;
    const q: MapPlace = { kind, x: at.x, y: at.y, z: at.z, what };
    if (onPlace) { onPlace(q); return; }
    placeInProject(q);
  };
  const wheel = (e: React.WheelEvent) => { view.current.zoom = Math.max(0.2, Math.min(8, view.current.zoom * (e.deltaY > 0 ? 1 / 1.15 : 1.15))); force((n) => n + 1); };

  return (
    <div className={"world-map" + (docked ? " docked" : "")}>
      <div className="wm-head">
        <b>World map{preview ? " · preview" : ""}{busy ? " · updating…" : ""}</b>
        <div className="seg"><button className={mode === "top" ? "on" : ""} onClick={() => setMode("top")}>Top</button><button className={mode === "3d" ? "on" : ""} onClick={() => setMode("3d")}>3D</button></div>
        <button title="Fit everything" onClick={() => { view.current.zoom = 1; view.current.panX = 0; view.current.panZ = 0; force((n) => n + 1); }}>Fit</button>
        {onClose && <button onClick={onClose} title="Close">×</button>}
      </div>
      <canvas ref={cv} onMouseDown={(e) => { if (e.button === 2) return; setMenu(null); down(e); }} onMouseMove={moveHover} onMouseLeave={() => { if (!menu) { hover.current = null; force((n) => n + 1); } }} onWheel={wheel} onContextMenu={context} />
      {menu && <div className="wm-menu" style={{ left: menu.x, top: menu.y + (cv.current?.offsetTop || 0) }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="wm-menu-h">Put here · {(Math.abs(project.groundY - menu.at.y) < 9 ? 0 : (project.groundY - menu.at.y) / (project.units || 180)).toFixed(1)} m up{menu.at.onSet ? " · " + slopeOf(menu.at.n).toFixed(0) + "° slope" : ""}</div>
        <div onClick={() => place("character")}>🧍 Character</div>
        {onPlace && <div onClick={() => place("walk")}>🚶 Walk here (the selected character)</div>}
        <div onClick={() => place("object")}>📦 Object</div>
        <div className="wm-sub">✦ Effect ▸<div className="wm-subm">{["fire", "smoke", "sparks", "explosion", "dust", "rain", "snow", "confetti", "bubbles", "sparkle"].map((n) => { const d = FX_PRESETS.find((f) => f.name.toLowerCase().includes(n)); return d ? <div key={n} onClick={() => place("effect", d.name)}>{d.name}</div> : null; })}</div></div>
        <div onClick={() => place("light")}>💡 Lamp (point light)</div>
        <div onClick={() => place("camera")}>🎥 Camera here (looking at its target)</div>
        <div onClick={() => place("aim")}>🎯 Aim the camera here</div>
        <div className="wm-menu-x" onClick={() => setMenu(null)}>Cancel</div>
      </div>}
      {preview && <div className="wm-time"><button onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
        <input type="range" min={0} max={Math.max(0.5, preview.duration || 1)} step={1 / 30} value={ptime} onChange={(e) => { setPlaying(false); setPtime(Number(e.target.value)); }} /><span>{ptime.toFixed(2)} s</span></div>}
      <div className="wm-legend"><span className="c-char">● character</span><span className="c-prop">■ object</span><span className="c-fx">✦ effect</span><span className="c-light">☀ light</span><span className="c-cam">▲ camera</span><span style={{ color: "#cfb3ff" }}>⚡ rule</span><span style={{ color: "#ff8a70" }}>💥 hit</span></div>
    </div>
  );
}

const slopeOf = (n: V3) => (Math.acos(Math.min(1, Math.abs(n[1]))) * 180) / Math.PI;

// right-click on the main map: the thing goes into the project at that point (keyed at the playhead when animated)
function placeInProject(q: MapPlace) {
  const S = useStore.getState(), P = S.project, U = P.units || 180, t = S.time;
  if (q.kind === "character") {
    S.addCharacter("man");
    const id = useStore.getState().selection;
    S.commit((p) => { const L = p.layers.find((l) => l.id === id) as Animated | undefined; if (L) { L.x = [{ t: 0, v: Math.round(q.x) }]; L.z = [{ t: 0, v: Math.round(q.z) }]; } });
    return;
  }
  if (q.kind === "object" || q.kind === "effect") {
    const fx = q.kind === "effect" ? FX_PRESETS.find((f) => f.name === q.what) : undefined;
    if (q.kind === "effect" && !fx) return;
    S.addAsset(fx ? { id: "", kind: "fx", name: fx.name, fx: { ...fx } } as never : { id: "", kind: "image", name: "Crate", w: 100, h: 100, items: [{ kind: "image", src: CRATE, w: 100, h: 100, m: [1, 0, 0, 1, 0, 0] }] } as never);
    const id = useStore.getState().selection;
    S.commit((p) => { const L = p.layers.find((l) => l.id === id) as PropLayer | undefined; if (!L) return; L.tracks.x = [{ t: 0, v: Math.round(q.x) }]; L.tracks.y = [{ t: 0, v: Math.round(q.y) }]; L.tracks.z = [{ t: 0, v: Math.round(q.z) }]; L.z = Math.round(q.z); });
    return;
  }
  if (q.kind === "light") {
    const L = newLight("Indoor lamp");
    S.commit((p) => { L.tracks.x = [{ t: 0, v: Math.round(q.x) }]; L.tracks.y = [{ t: 0, v: Math.round(q.y - 2 * U) }]; L.tracks.z = [{ t: 0, v: Math.round(q.z) }]; p.layers.push(L); });
    useStore.setState({ selection: L.id });
    return;
  }
  const cs = cameraStateAt(P.camera, t);
  if (q.kind === "aim") { S.setCameraBase({ tx: Math.round(q.x), ty: Math.round(q.y - 1.1 * U), tz: Math.round(q.z) }); return; }
  // the camera at eye height over that point, still looking at its target
  const pos: V3 = [q.x, q.y - 1.6 * U, q.z], d: V3 = [cs.tx - pos[0], cs.ty - pos[1], cs.tz - pos[2]], dist = Math.hypot(d[0], d[1], d[2]) || 1;
  S.setCameraBase({ dist: Math.round(dist), yaw: Math.round((Math.atan2(d[0], d[2]) * 180) / Math.PI * 10) / 10, pitch: Math.round((Math.asin(d[1] / dist) * 180) / Math.PI * 10) / 10 });
}

type EnvDraw = { M: MMod; src: string; at: V3; size: number; rot: { yaw: number; pitch: number; roll: number }; anchor?: { x: number; z: number; y?: number } };
// 14C: a cut-out piece is a flat card standing in the world; seen from above it is a line (its width) that turns about its middle
const isCard = (L: PropLayer) => L.billboard === false && !L.fx && !L.model && !L.helper && L.items.some((i) => i.kind === "image");
function cardGeom(L: PropLayer, x: number, z: number, t: number) {
  const half = ((L.w * (L.tracks.scale?.length ? trackAt(L, "scale", t) : 1)) / 2), ry = ((L.tracks.ry?.length ? trackAt(L, "ry", t) : 0) * Math.PI) / 180, ex = Math.cos(ry), ez = Math.sin(ry);
  return { ax: x - ex * half, az: z - ez * half, hx: x + ex * half, hz: z + ez * half };
}
function draw(ctx: CanvasRenderingContext2D, w: number, h: number, P: Project, t: number, selection: string | null, v: View, items: React.MutableRefObject<Item[]>, xf: React.MutableRefObject<XF | null>, env: EnvDraw | null = null, hover: Hover | null = null) {
  syncCameraScene(P);
  const gy = P.groundY, U = P.units || 180;
  const chars = P.layers.filter((l): l is Animated => (l.kind === "character" || l.kind === "rig") && l.visible);
  const props = P.layers.filter((l): l is PropLayer => l.kind === "prop" && l.visible);
  const cs = cameraStateAt(P.camera, t), cam = makeProjector(cs, P.width, P.height);
  // where the camera goes over the whole video
  const dur = Math.max(1, P.duration || 1), trail: V3[] = [];
  for (let i = 0; i <= 60; i++) { const tt = (dur * i) / 60, c2 = makeProjector(cameraStateAt(P.camera, tt), P.width, P.height); trail.push(c2.pos); }
  const it: Item[] = [];
  for (const L of chars) { const pl = placementOf(L, P, t), T = charTypeOf(L), H = ((T?.ul || 60) + (T?.ll || 60) + (T?.spine || 60) + (T?.headR || 30) * 2) * (L.scale || 1); it.push({ id: L.id, x: pl.x, z: pl.z, y: gy - H, r: Math.max(18, H * 0.12), kind: "char" }); }
  for (const L of props) {
    const a = activeAttach(L, t), host = a && chars.find((q) => q.id === a.layer);
    if (a && !host) continue;
    const x = host ? placementOf(host, P, t).x : trackAt(L, "x", t), z = host ? placementOf(host, P, t).z : (L.tracks.z?.length ? trackAt(L, "z", t) : L.z);
    it.push({ id: L.id, x, z, y: host ? gy - 120 : trackAt(L, "y", t), r: 14, kind: L.fx ? "fx" : "prop" });
    // a flat card standing in the world (a cut-out piece): drawn as a line as wide as the card, with a handle to turn it
    if (isCard(L) && !host) { const g = cardGeom(L, x, z, t); it.push({ id: L.id + "#turn", of: L.id, x: g.hx, z: g.hz, y: gy, r: 9, kind: "handle" }); }
  }
  {
    // the camera is an object here too: grab its body to move it, the yellow handle in front of it to aim it
    const fwl = Math.hypot(cam.forward[0], cam.forward[2]) || 1, len = Math.max(60, 0.2 * cs.dist);
    it.push({ id: "__camera", x: cam.pos[0], z: cam.pos[2], y: gy, r: 16, kind: "cam" });
    it.push({ id: "__camera#turn", of: "__camera", x: cam.pos[0] + (cam.forward[0] / fwl) * len, z: cam.pos[2] + (cam.forward[2] / fwl) * len, y: gy, r: 9, kind: "camturn" });
  }
  items.current = it;
  // fit: everyone, the camera, the camera's travel
  const xs = [...it.map((q) => q.x), cam.pos[0], cs.tx, ...trail.map((q) => q[0])], zs = [...it.map((q) => q.z), cam.pos[2], cs.tz, ...trail.map((q) => q[2])];
  const cx = v.freeze ? v.freeze.cx : (Math.min(...xs) + Math.max(...xs)) / 2 + v.panX, cz = v.freeze ? v.freeze.cz : (Math.min(...zs) + Math.max(...zs)) / 2 + v.panZ;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), U * 4) * 1.15;
  const k = v.freeze ? v.freeze.k : (Math.min(w, h - 26) / span) * v.zoom;
  const a = (v.yaw * Math.PI) / 180, b = (v.pitch * Math.PI) / 180;
  // (screen y: farther = up; height shows only when tilted)
  const S = (p: V3): [number, number] => { const x = p[0] - cx, z = p[2] - cz, y = p[1] - gy; const xr = x * Math.cos(a) - z * Math.sin(a), zr = x * Math.sin(a) + z * Math.cos(a); return [w / 2 + xr * k, h / 2 - (zr * Math.sin(b)) * k + y * Math.cos(b) * k]; };
  // screen -> the world point on the plane at height y (the inverse of S)
  const fromScreen = (mx: number, my: number, y = gy): [number, number] => {
    const xr = (mx - w / 2) / k, zr = (h / 2 - my + (y - gy) * Math.cos(b) * k) / (k * Math.max(0.05, Math.sin(b)));
    return [xr * Math.cos(a) + zr * Math.sin(a) + cx, -xr * Math.sin(a) + zr * Math.cos(a) + cz];
  };
  xf.current = { toScreen: S, fromScreen, k, cx, cz };
  // the 3D set seen from above, laid on the ground (rendered once per placement)
  if (env) {
    const top = env.M.topView(env.src, env.at, env.size, env.rot, env.anchor);
    if (top) {
      const O = S([top.x0, gy, top.z1]), X1 = S([top.x1, gy, top.z1]), Z0 = S([top.x0, gy, top.z0]), iw = top.img.width, ih = top.img.height;
      ctx.save(); ctx.transform((X1[0] - O[0]) / iw, (X1[1] - O[1]) / iw, (Z0[0] - O[0]) / ih, (Z0[1] - O[1]) / ih, O[0], O[1]);
      ctx.globalAlpha = 0.9; ctx.imageSmoothingQuality = "high"; ctx.drawImage(top.img, 0, 0); ctx.restore();
    }
  }
  // ground grid: 1 m squares
  ctx.lineWidth = 1;
  const gx0 = Math.floor((cx - span) / U) * U, gx1 = cx + span, gz0 = Math.floor((cz - span) / U) * U, gz1 = cz + span;
  for (let x = gx0; x <= gx1; x += U) { const [x1, y1] = S([x, gy, gz0]), [x2, y2] = S([x, gy, gz1]); ctx.strokeStyle = Math.abs(x - P.width / 2) < 1 ? "#3a4256" : "#232733"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  for (let z = gz0; z <= gz1; z += U) { const [x1, y1] = S([gx0, gy, z]), [x2, y2] = S([gx1, gy, z]); ctx.strokeStyle = Math.abs(z) < 1 ? "#3a4256" : "#232733"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  // set layers: walls at their depth
  for (const L of P.layers) {
    if (L.kind !== "image" || !L.visible || (L.t0 !== undefined && t < L.t0) || (L.t1 !== undefined && t >= L.t1)) continue;
    const half = (L.w * (L.scale || 1)) / 2, z = L.z || 0;
    if (Math.abs(z - cz) > span * 3) continue;
    const [x1, y1] = S([L.x - half, gy, z]), [x2, y2] = S([L.x + half, gy, z]);
    ctx.strokeStyle = "rgba(120,170,230,0.35)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.fillStyle = "rgba(150,180,220,0.6)"; ctx.font = "10px sans-serif"; ctx.fillText(L.name, Math.max(4, Math.min(w - 80, (x1 + x2) / 2 - 20)), (y1 + y2) / 2 - 3);
  }
  ctx.lineWidth = 1;
  // camera travel, frustum and target
  ctx.strokeStyle = "rgba(255,138,61,0.35)"; ctx.setLineDash([4, 4]); ctx.beginPath(); trail.forEach((q, i) => { const [x, y] = S([q[0], gy, q[2]]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
  const half = Math.atan(P.width / 2 / cam.focal), far = Math.max(span * 0.6, cs.dist * 1.1);
  const fw: V3 = [cam.forward[0], 0, cam.forward[2]], fl = Math.hypot(fw[0], fw[2]) || 1;
  const dir = (ang: number): V3 => { const c = Math.cos(ang), s = Math.sin(ang), dx = fw[0] / fl, dz = fw[2] / fl; return [dx * c - dz * s, 0, dx * s + dz * c]; };
  const cp = S([cam.pos[0], gy, cam.pos[2]]);
  ctx.fillStyle = "rgba(255,138,61,0.10)"; ctx.strokeStyle = "#ff8a3d";
  const l1 = dir(-half), l2 = dir(half);
  const e1 = S([cam.pos[0] + l1[0] * far, gy, cam.pos[2] + l1[2] * far]), e2 = S([cam.pos[0] + l2[0] * far, gy, cam.pos[2] + l2[2] * far]);
  ctx.beginPath(); ctx.moveTo(cp[0], cp[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  const tp = S([cs.tx, gy, cs.tz]); ctx.beginPath(); ctx.arc(tp[0], tp[1], 4, 0, Math.PI * 2); ctx.stroke();
  ctx.save(); ctx.translate(cp[0], cp[1]); ctx.rotate(Math.atan2(e1[1] + e2[1] - 2 * cp[1], e1[0] + e2[0] - 2 * cp[0])); ctx.fillStyle = "#ff8a3d"; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, -7); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill(); ctx.restore();
  {
    const th = it.find((q) => q.kind === "camturn"), hp = th ? S([th.x, gy, th.z]) : null;
    if (hp) { ctx.strokeStyle = selection === "__camera" ? "#fff" : "#ff8a3d"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cp[0], cp[1]); ctx.lineTo(hp[0], hp[1]); ctx.stroke(); ctx.fillStyle = "#ffd36a"; ctx.beginPath(); ctx.arc(hp[0], hp[1], 6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = "#0008"; ctx.lineWidth = 1; ctx.stroke(); }
    if (selection === "__camera") { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cp[0], cp[1], 13, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1; }
  }
  if (cs.fstop) { ctx.fillStyle = "#ff8a3d"; ctx.font = "10px sans-serif"; ctx.fillText("f/" + cs.fstop.toFixed(1), cp[0] + 10, cp[1] + 12); }
  // lights: the sun's direction (rays across the map), lamps with their reach
  const rig = lightRigAt(P, t);
  if (rig?.key) {
    const d = rig.key.dir, n = Math.hypot(d[0], d[2]) || 1, ux = d[0] / n, uz = d[2] / n;
    ctx.strokeStyle = rig.key.color; ctx.globalAlpha = 0.55;
    for (let i = -2; i <= 2; i++) {
      const ox = cx - uz * i * span * 0.18, oz = cz + ux * i * span * 0.18;
      const A = S([ox + ux * span * 0.45, gy, oz + uz * span * 0.45]), B = S([ox + ux * span * 0.2, gy, oz + uz * span * 0.2]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      const ang = Math.atan2(B[1] - A[1], B[0] - A[0]); ctx.beginPath(); ctx.moveTo(B[0], B[1]); ctx.lineTo(B[0] - 6 * Math.cos(ang - 0.4), B[1] - 6 * Math.sin(ang - 0.4)); ctx.lineTo(B[0] - 6 * Math.cos(ang + 0.4), B[1] - 6 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fillStyle = rig.key.color; ctx.fill();
    }
    ctx.globalAlpha = 1;
    const sx = S([cx + ux * span * 0.47, gy, cz + uz * span * 0.47]); ctx.fillStyle = rig.key.color; ctx.font = "14px sans-serif"; ctx.fillText("☀", sx[0] - 6, sx[1] + 5);
  }
  for (const pl of rig?.points || []) {
    const c0 = S([pl.pos[0], gy, pl.pos[2]]);
    ctx.strokeStyle = pl.color; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(c0[0], c0[1], pl.radius * k, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(c0[0], c0[1], 5, 0, Math.PI * 2); ctx.fill();
  }
  // where things go over the whole video: moving objects (thrown, dropped, driven, pushed) and characters
  const pathOf = (f: (tt: number) => V3 | null) => { const pts: V3[] = []; for (let i = 0; i <= 90; i++) { const q = f((dur * i) / 90); if (q) pts.push(q); } return pts; };
  const drawPath = (pts: V3[], col: string) => {
    if (pts.length < 2) return;
    const moved = pts.some((q) => Math.hypot(q[0] - pts[0][0], q[2] - pts[0][2]) > U * 0.15);
    if (!moved) return;
    ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.setLineDash([3, 3]); ctx.beginPath();
    pts.forEach((q, i) => { const [x, y] = S(q); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  };
  for (const L of props) { if (L.model?.env || L.fx || !(L.tracks.x?.length > 1 || (L.tracks.z?.length || 0) > 1)) continue; drawPath(pathOf((tt) => (activeAttach(L, tt) ? null : [trackAt(L, "x", tt), trackAt(L, "y", tt), L.tracks.z?.length ? trackAt(L, "z", tt) : L.z])), "#7fd1a8"); }
  for (const L of chars) drawPath(pathOf((tt) => { const q = placementOf(L, P, tt); return [q.x, gy, q.z]; }), "#5aa9ff");
  // every collision over the video: a small cross with its time (now: the pulsing ring below)
  for (const e of P.storyEvents || []) {
    if (e.kind !== "hit" || e.x === undefined || e.z === undefined || Math.abs(t - e.t) < 0.9) continue;
    const [sx, sy] = S([e.x, gy, e.z]);
    ctx.strokeStyle = "rgba(255,110,90,0.55)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx - 4, sy - 4); ctx.lineTo(sx + 4, sy + 4); ctx.moveTo(sx + 4, sy - 4); ctx.lineTo(sx - 4, sy + 4); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(255,140,120,0.7)"; ctx.font = "9px sans-serif"; ctx.fillText(e.t.toFixed(1) + "s", sx + 6, sy - 4);
  }
  // objects and effects
  for (const q of it.filter((x) => x.kind !== "char" && x.kind !== "handle" && x.kind !== "cam" && x.kind !== "camturn")) {
    const L = props.find((l) => l.id === q.id)!, [x, y] = S([q.x, gy, q.z]);
    if (isCard(L) && !activeAttach(L, t)) {
      const g = cardGeom(L, q.x, q.z, t), [ax, ay] = S([g.ax, gy, g.az]), [bx, by] = S([g.hx, gy, g.hz]), sel = selection === q.id;
      ctx.strokeStyle = sel ? "#ffffff" : "#7fd1a8"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = "#ffd36a"; ctx.strokeStyle = "#0008"; ctx.beginPath(); ctx.arc(bx, by, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();       // the turn handle
    }
    ctx.fillStyle = q.kind === "fx" ? "#ffb347" : "#7fd1a8"; ctx.strokeStyle = selection === q.id ? "#fff" : "#0008";
    if (q.kind === "fx") { ctx.font = "15px sans-serif"; ctx.fillText("✦", x - 6, y + 5); } else { ctx.fillRect(x - 6, y - 6, 12, 12); ctx.strokeRect(x - 6, y - 6, 12, 12); }
    ctx.fillStyle = "#cfd3dc"; ctx.font = "10px sans-serif"; ctx.fillText(L.name.slice(0, 18), x + 9, y + 14);       // under, so names of characters on the same spot stay readable
  }
  // characters: a capsule from the feet (with height when tilted), the facing arrow, the name
  for (const L of chars) {
    const q = it.find((x) => x.id === L.id)!, shown = isShown(L, t);
    const feet = S([q.x, gy, q.z]), head = S([q.x, q.y, q.z]);
    ctx.globalAlpha = shown ? 1 : 0.25;
    ctx.strokeStyle = selection === L.id ? "#ffffff" : "#5aa9ff"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(feet[0], feet[1]); ctx.lineTo(head[0], head[1]); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = selection === L.id ? "#ffffff" : "#5aa9ff"; ctx.beginPath(); ctx.arc(feet[0], feet[1], 7, 0, Math.PI * 2); ctx.fill();
    const yr = (evalKeys(L.yaw, t, L.kind === "rig" ? 90 : 90) * Math.PI) / 180, fd = U * 0.6;
    const faceDir: V3 = L.kind === "rig" && L.depth !== "3d" ? [0, 0, -1] : [Math.cos(yr), 0, -Math.sin(yr)];
    const tip = S([q.x + faceDir[0] * fd, gy, q.z + faceDir[2] * fd]);
    ctx.strokeStyle = "#ffd36a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(feet[0], feet[1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = "#e8eaf0"; ctx.font = "11px sans-serif"; ctx.fillText(L.name + (shown ? "" : " (off)"), feet[0] + 9, feet[1] - 6);
    ctx.globalAlpha = 1;
  }
  // what the story's rules and hits did, around now: a ring that pulses out, and what happened
  let stack = 0;
  for (const e of P.storyEvents || []) {
    const age = t - e.t;
    if (age < -0.05 || age > 0.9) continue;
    let x = e.x, z = e.z;
    if (x === undefined || z === undefined) { const who = chars.find((c) => e.label.toLowerCase().startsWith(c.name.toLowerCase())); if (who) { const pl = placementOf(who, P, t); x = pl.x; z = pl.z; } }
    if (x === undefined || z === undefined) continue;
    const [sx, sy] = S([x, gy, z]), u = Math.max(0, age) / 0.9;
    ctx.strokeStyle = e.kind === "hit" ? "rgba(255,90,70," + (1 - u) + ")" : "rgba(190,140,255," + (1 - u) + ")"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, 8 + u * 26, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = e.kind === "hit" ? "#ff8a70" : "#cfb3ff"; ctx.font = "10px sans-serif"; ctx.fillText((e.kind === "hit" ? "💥 " : "⚡ ") + e.label.slice(0, 40), Math.min(w - 160, sx + 10), sy + 22 + 12 * stack++);
  }
  // the mouse on the world: a yellow ring lying on the surface (tilted with the slope), its height and slope
  if (hover) {
    const n = hover.n, r = U * 0.6, c: V3 = [hover.x, hover.y, hover.z];
    const ref: V3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const cr = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let u = cr(n, ref); const ul = Math.hypot(...u) || 1; u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const vv = cr(n, u);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const th = (i / 40) * Math.PI * 2, p = S([c[0] + r * (u[0] * Math.cos(th) + vv[0] * Math.sin(th)), c[1] + r * (u[1] * Math.cos(th) + vv[1] * Math.sin(th)), c[2] + r * (u[2] * Math.cos(th) + vv[2] * Math.sin(th))]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.fillStyle = "rgba(255,214,64,0.18)"; ctx.fill(); ctx.strokeStyle = "#ffd640"; ctx.lineWidth = 2; ctx.stroke();
    // the slope: a tick from the middle along the surface normal (downhill on the top view)
    const c0 = S(c), c1 = S([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r]);
    ctx.beginPath(); ctx.moveTo(c0[0], c0[1]); ctx.lineTo(c1[0], c1[1]); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = "#ffd640"; ctx.beginPath(); ctx.arc(c0[0], c0[1], 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.font = "10px sans-serif"; ctx.fillText(`${((hover.x - P.width / 2) / U).toFixed(1)}, ${(hover.z / U).toFixed(1)} m · ${(Math.abs(gy - hover.y) < U * 0.05 ? 0 : (gy - hover.y) / U).toFixed(1)} m up${hover.onSet ? " · " + slopeOf(n).toFixed(0) + "°" : ""}`, c0[0] + 12, c0[1] - 10);
  }
  ctx.fillStyle = "#7d8394"; ctx.font = "10px sans-serif"; ctx.fillText(`t ${t.toFixed(2)} s · 1 square = 1 m · drag = ${v.pitch > 80 ? "pan" : "orbit"} · drag a character / object = move it · right-click = put something here`, 6, h - 6);
}
