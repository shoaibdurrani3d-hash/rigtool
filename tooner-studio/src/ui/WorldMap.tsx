// World map (Phase 10A): the scene seen like a game map, following the playhead. Top view or a small orbiting 3D
// view of the ground: characters (capsules, facing arrow, name), objects and effects, lights (sun direction,
// lamps with their reach), the camera (frustum, target, where it travels over the whole video), set layers as
// walls. Click a character or object to select it; drag one to move it (keyed at the playhead when animated).
import { useEffect, useRef, useState } from "react";
import { useStore } from "./store";
import { cameraStateAt, makeProjector, type V3 } from "../engine/camera";
import { charTypeOf, isShown, placementOf, syncCameraScene } from "../engine/render";
import { lightRigAt } from "../engine/lighting";
import { evalKeys } from "../engine/keys";
import { activeAttach } from "../engine/props";
import { trackAt, setTrack } from "../engine/tracks";
import type { Animated, Key, Project, PropLayer } from "../engine/types";

type View = { yaw: number; pitch: number; zoom: number; panX: number; panZ: number };
interface Item { id: string; x: number; z: number; y: number; r: number; kind: "char" | "prop" | "fx" }

const setStatic = (keys: Key<number>[], t: number, v: number): Key<number>[] => {
  if (keys.length <= 1) return [{ t: 0, v }];
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-3); out.push({ t, v, ease: "smooth" }); return out.sort((a, b) => a.t - b.t);
};

// docked (in the Story Nodes editor): shows a preview project with its own clock; read only
export default function WorldMap({ onClose, preview, docked, busy }: { onClose?: () => void; preview?: Project | null; docked?: boolean; busy?: boolean }) {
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
  const xf = useRef<{ toScreen: (p: V3) => [number, number]; k: number } | null>(null);
  const drag = useRef<{ kind: "orbit" | "pan" | "move"; x: number; y: number; id?: string; v0: View; base?: Project } | null>(null);
  const [, force] = useState(0);

  useEffect(() => { view.current.pitch = mode === "top" ? 90 : 32; view.current.yaw = mode === "top" ? 0 : -28; force((n) => n + 1); }, [mode]);

  useEffect(() => {
    const c = cv.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#14161b"; ctx.fillRect(0, 0, w, h);
    draw(ctx, w, h, project, time, selection, view.current, items, xf);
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
    if (hit) { useStore.getState().select(hit.id); drag.current = { kind: "move", x: e.clientX, y: e.clientY, id: hit.id, v0: { ...view.current }, base: useStore.getState().project }; }
    else drag.current = { kind: e.shiftKey || e.button === 1 || mode === "top" ? "pan" : "orbit", x: e.clientX, y: e.clientY, v0: { ...view.current } };
    const mv = (ev: MouseEvent) => {
      const d = drag.current; if (!d) return;
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y, X = xf.current!;
      if (d.kind === "orbit") { view.current.yaw = d.v0.yaw + dx * 0.4; view.current.pitch = Math.max(8, Math.min(90, d.v0.pitch + dy * 0.4)); force((n) => n + 1); return; }
      if (d.kind === "pan") { const a = (view.current.yaw * Math.PI) / 180; view.current.panX = d.v0.panX - (dx * Math.cos(a) + dy * Math.sin(a)) / X.k; view.current.panZ = d.v0.panZ - (-dx * Math.sin(a) + dy * Math.cos(a)) / X.k / Math.max(0.2, Math.sin((view.current.pitch * Math.PI) / 180)); force((n) => n + 1); return; }
      if (d.kind === "move" && d.id && d.base && Math.hypot(dx, dy) > 2) {
        // move it on the ground: screen drag -> world x / z (the view's turn taken out)
        const a = (view.current.yaw * Math.PI) / 180, sp = Math.max(0.2, Math.sin((view.current.pitch * Math.PI) / 180));
        const wx = (dx * Math.cos(a) + (dy / sp) * Math.sin(a)) / X.k, wz = (-dx * Math.sin(a) + (dy / sp) * Math.cos(a)) / X.k;
        const t = useStore.getState().time, B = d.base.layers.find((l) => l.id === d.id);
        useStore.setState({ project: { ...d.base, layers: d.base.layers.map((l) => {
          if (l.id !== d.id) return l;
          if (l.kind === "character" || l.kind === "rig") { const b = B as Animated; return { ...l, x: setStatic(b.x, t, evalKeys(b.x, t, 0) + wx), z: setStatic(b.z, t, evalKeys(b.z, t, 0) - wz) } as typeof l; }
          if (l.kind === "prop" && !activeAttach(l, t)) { const q = JSON.parse(JSON.stringify(l)) as PropLayer, b = B as PropLayer; setTrack(q, "x", t, trackAt(b, "x", t) + wx); if (q.tracks.z?.length) setTrack(q, "z", t, trackAt(b, "z", t) - wz); else q.z = b.z - wz; return q; }
          return l;
        }) } });
      }
    };
    const up = () => {
      const d = drag.current; drag.current = null;
      window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up);
      if (d?.kind === "move" && d.base && useStore.getState().project !== d.base) { const fin = useStore.getState().project; useStore.setState({ project: d.base }); useStore.getState().commit((q) => { Object.assign(q, JSON.parse(JSON.stringify(fin))); }); }
    };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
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
      <canvas ref={cv} onMouseDown={down} onWheel={wheel} onContextMenu={(e) => e.preventDefault()} />
      {preview && <div className="wm-time"><button onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
        <input type="range" min={0} max={Math.max(0.5, preview.duration || 1)} step={1 / 30} value={ptime} onChange={(e) => { setPlaying(false); setPtime(Number(e.target.value)); }} /><span>{ptime.toFixed(2)} s</span></div>}
      <div className="wm-legend"><span className="c-char">● character</span><span className="c-prop">■ object</span><span className="c-fx">✦ effect</span><span className="c-light">☀ light</span><span className="c-cam">▲ camera</span><span style={{ color: "#cfb3ff" }}>⚡ rule</span><span style={{ color: "#ff8a70" }}>💥 hit</span></div>
    </div>
  );
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, P: Project, t: number, selection: string | null, v: View, items: React.MutableRefObject<Item[]>, xf: React.MutableRefObject<{ toScreen: (p: V3) => [number, number]; k: number } | null>) {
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
  }
  items.current = it;
  // fit: everyone, the camera, the camera's travel
  const xs = [...it.map((q) => q.x), cam.pos[0], cs.tx, ...trail.map((q) => q[0])], zs = [...it.map((q) => q.z), cam.pos[2], cs.tz, ...trail.map((q) => q[2])];
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2 + v.panX, cz = (Math.min(...zs) + Math.max(...zs)) / 2 + v.panZ;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), U * 4) * 1.15;
  const k = (Math.min(w, h - 26) / span) * v.zoom;
  const a = (v.yaw * Math.PI) / 180, b = (v.pitch * Math.PI) / 180;
  // (screen y: farther = up; height shows only when tilted)
  const S = (p: V3): [number, number] => { const x = p[0] - cx, z = p[2] - cz, y = p[1] - gy; const xr = x * Math.cos(a) - z * Math.sin(a), zr = x * Math.sin(a) + z * Math.cos(a); return [w / 2 + xr * k, h / 2 - (zr * Math.sin(b)) * k + y * Math.cos(b) * k]; };
  xf.current = { toScreen: S, k };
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
  for (const q of it.filter((x) => x.kind !== "char")) {
    const L = props.find((l) => l.id === q.id)!, [x, y] = S([q.x, gy, q.z]);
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
  ctx.fillStyle = "#7d8394"; ctx.font = "10px sans-serif"; ctx.fillText(`t ${t.toFixed(2)} s · 1 square = 1 m · drag = ${v.pitch > 80 ? "pan" : "orbit"} · drag a character / object = move it`, 6, h - 6);
}
