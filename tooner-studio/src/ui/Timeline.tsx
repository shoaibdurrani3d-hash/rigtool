import { useEffect, useRef, useState } from "react";
import { SR } from "../core/sr";
import type { Animated, CameraState, Clip, Layer } from "../engine/types";
import { isTrackAnim, POSE_TRACKS, trackLabel } from "../engine/tracks";
import { PART } from "../engine/parts";
import { isAnimated, isAnimProp, keyTimes, PLACE_PROPS, useStore, type KeyRef } from "./store";

const HEAD_W = 190;

function clipName(c: Clip) {
  if (c.kind === "anim") return SR.ANIMS[c.ref]?.n || (c.data as { n?: string })?.n || c.ref;
  return SR.POSES[c.ref]?.n || (c.data as { n?: string })?.n || "Pose";
}
const PLACE_LABEL: Record<string, string> = { x: "Position X", z: "Depth Z", yaw: "Facing" };
const CAM_LABEL: Record<string, string> = { tx: "Target X", ty: "Target Y", tz: "Target Z", dist: "Distance", yaw: "Orbit", pitch: "Tilt", roll: "Roll", fov: "Field of view" };

// sub-rows shown when a layer is twirled open
function layerRows(l: Animated, selPart: string | null): string[] {
  const rows: string[] = [];
  for (const k of PLACE_PROPS) if (isAnimProp(l, k)) rows.push("pos." + k);
  const want = new Set<string>();
  for (const k of Object.keys(l.tracks || {})) if ((l.tracks![k] || []).length && (isTrackAnim(l, k) || (l.tracks![k][0]?.v || 0) !== 0)) want.add(k);
  if (selPart && PART[selPart]) { const d = PART[selPart]; want.add(d.track); if (d.id === "hips") { want.add("x"); want.add("lift"); } }
  const order = [...POSE_TRACKS] as string[];
  rows.push(...[...want].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)).map((k) => "t:" + k));
  return rows;
}

export default function Timeline() {
  const s = useStore();
  const p = s.project;
  const dur = s.totalDuration();
  const [pps, setPps] = useState(90);                 // pixels per second (zoom)
  const [frames, setFrames] = useState(true);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const width = Math.max(800, (dur + 2) * pps);
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drag = useRef<{ kind: "move" | "trim" | "scrub" | "key" | "box"; id?: string; x0: number; y0?: number; v0: number; base?: typeof p; refs?: KeyRef[]; moved?: boolean; add?: boolean } | null>(null);
  const fps = p.fps;
  const snap = (v: number) => Math.round(v * fps) / fps;

  const timeAt = (clientX: number) => {
    const r = area.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + area.current!.scrollLeft - HEAD_W) / pps);
  };
  function scrubDown(e: React.MouseEvent) { drag.current = { kind: "scrub", x0: 0, v0: 0 }; s.setTime(snap(timeAt(e.clientX))); }
  function clipDown(e: React.MouseEvent, L: Animated, c: Clip, trim: boolean) {
    e.stopPropagation();
    s.select(L.id); s.selectClip(c.id);
    drag.current = { kind: trim ? "trim" : "move", id: c.id, x0: e.clientX, v0: trim ? c.dur : c.start, base: useStore.getState().project };
  }
  // keyframe diamonds: click selects (Shift adds), drag moves every selected key
  function keyDown(e: React.MouseEvent, refs: KeyRef[]) {
    e.stopPropagation();
    const st = useStore.getState();
    const same = (a: KeyRef, b: KeyRef) => a.owner === b.owner && a.track === b.track && Math.abs(a.t - b.t) < 1e-3;
    let sel = st.selKeys;
    const already = refs.every((r) => sel.some((q) => same(q, r)));
    if (e.shiftKey) sel = already ? sel.filter((q) => !refs.some((r) => same(q, r))) : [...sel, ...refs.filter((r) => !sel.some((q) => same(q, r)))];
    else if (!already) sel = refs;
    st.setSelKeys(sel);
    if (refs[0].owner !== "camera" && st.selection !== refs[0].owner) useStore.setState({ selection: refs[0].owner });
    if (!e.shiftKey) st.setTime(refs[0].t);
    drag.current = { kind: "key", x0: e.clientX, v0: refs[0].t, base: st.project, refs: sel };
  }
  function areaDown(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest(".clip,.kf,.tl-head,.tl-ruler")) return;
    if (!e.shiftKey) s.selectKey(null);
    const r = area.current!.getBoundingClientRect();
    drag.current = { kind: "box", x0: e.clientX - r.left, y0: e.clientY - r.top, v0: 0, add: e.shiftKey };
  }
  function onMove(e: React.MouseEvent) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "scrub") { s.setTime(snap(timeAt(e.clientX))); return; }
    if (d.kind === "box") {
      const r = area.current!.getBoundingClientRect();
      const x1 = e.clientX - r.left, y1 = e.clientY - r.top;
      if (Math.hypot(x1 - d.x0, y1 - d.y0!) > 3) setBox({ x0: d.x0, y0: d.y0!, x1, y1 });
      return;
    }
    const dt = (e.clientX - d.x0) / pps;
    if (d.kind === "key") {
      const shift = snap(d.v0 + dt) - d.v0;
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
      d.moved = true;
      s.moveSel(shift, d.base!, d.refs!);
      useStore.setState({ time: Math.max(0, d.v0 + shift) });
      return;
    }
    const temp = structuredClone(useStore.getState().project);
    for (const l of temp.layers) if (isAnimated(l)) for (const c of l.clips) if (c.id === d.id) {
      if (d.kind === "move") c.start = Math.max(0, snap(d.v0 + dt)); else c.dur = Math.max(1 / fps, snap(d.v0 + dt));
    }
    useStore.setState({ project: temp });
  }
  function onUp() {
    const d = drag.current;
    drag.current = null;
    if (d && d.kind === "box") {
      if (box) {
        const r = area.current!.getBoundingClientRect();
        const bx0 = Math.min(box.x0, box.x1) + r.left, bx1 = Math.max(box.x0, box.x1) + r.left, by0 = Math.min(box.y0, box.y1) + r.top, by1 = Math.max(box.y0, box.y1) + r.top;
        const refs: KeyRef[] = [];
        area.current!.querySelectorAll<HTMLElement>("[data-kref]").forEach((el) => {
          const b = el.getBoundingClientRect(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
          if (cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1) refs.push(...(JSON.parse(el.dataset.kref!) as KeyRef[]));
        });
        const cur = d.add ? useStore.getState().selKeys : [];
        s.setSelKeys([...cur, ...refs]);
      }
      setBox(null);
      return;
    }
    if (!d || d.kind === "scrub" || !d.base) return;
    const final = useStore.getState().project;
    if (final === d.base) return;
    useStore.setState({ project: d.base });
    useStore.getState().commit((q) => { Object.assign(q, structuredClone(final)); });
  }
  // Ctrl+wheel zooms around the mouse (native listener: React wheel events are passive)
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  useEffect(() => {
    const el = area.current!;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), cur = ppsRef.current;
      const tm = Math.max(0, (e.clientX - r.left + el.scrollLeft - HEAD_W) / cur);
      const n = Math.max(20, Math.min(900, cur * (e.deltaY > 0 ? 1 / 1.2 : 1.2)));
      setPps(n);
      requestAnimationFrame(() => { el.scrollLeft = Math.max(0, tm * n + HEAD_W - (e.clientX - r.left)); });
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // ruler ticks: frames or seconds, spaced so labels never overlap
  const ticks: { t: number; label: string; major: boolean }[] = [];
  if (frames) {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((f) => (f / fps) * pps >= 46) || 600;
    for (let f = 0; f <= (dur + 1) * fps; f += step) ticks.push({ t: f / fps, label: String(f), major: f % fps === 0 });
  } else {
    const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30].find((q) => q * pps >= 46) || 60;
    for (let t = 0; t <= dur + 1 + 1e-9; t += step) ticks.push({ t, label: (Math.round(t * 100) / 100) + "s", major: Math.abs(t - Math.round(t)) < 1e-6 });
  }
  const fmt = (t: number) => { const f = Math.round(t * fps); return frames ? "f " + f : Math.floor(f / fps) + ":" + String(f % fps).padStart(2, "0"); };
  const isSel = (r: KeyRef) => s.selKeys.some((q) => q.owner === r.owner && q.track === r.track && Math.abs(q.t - r.t) < 1e-3);
  const diamond = (refs: KeyRef[], t: number, extra: string, title: string) => (
    <div key={extra + t} data-kref={JSON.stringify(refs)} className={"kf " + extra + (refs.length && refs.every(isSel) ? " sel" : "")} style={{ left: HEAD_W + t * pps - 5 }}
      onMouseDown={(e) => keyDown(e, refs)} title={title + " · " + fmt(t)} />
  );
  // summary diamonds select every key of the owner at that time
  const summary = (owner: string, rows: string[], cls: string) => {
    const times = keyTimes(p, owner);
    return times.map((t) => {
      const refs: KeyRef[] = rows.filter((tr) => keyTimes(p, owner, tr).some((x) => Math.abs(x - t) < 1e-3)).map((track) => ({ owner, track, t }));
      return diamond(refs.length ? refs : [{ owner, t }], t, cls, "Keyframe");
    });
  };
  const camRows = (Object.keys(p.camera.keys) as (keyof CameraState)[]).filter((k) => p.camera.keys[k]?.length).map((k) => "cam." + k);

  function trackRow(L: Layer | null, owner: string, row: string) {
    const track = row.startsWith("t:") ? row.slice(2) : row;
    const label = row.startsWith("cam.") ? CAM_LABEL[row.slice(4)] : row.startsWith("t:") ? trackLabel(track) : PLACE_LABEL[row.slice(4)];
    const A = L as Animated | null;
    const on = row.startsWith("cam.") ? true : row.startsWith("t:") ? !!A && isTrackAnim(A, track) : !!A && isAnimProp(A, row.slice(4) as never);
    const toggle = () => {
      if (row.startsWith("cam.")) s.toggleCamAnim(row.slice(4) as keyof CameraState);
      else if (row.startsWith("t:")) s.toggleTrackAnim(owner, track);
      else s.toggleAnim(owner, row.slice(4) as never);
    };
    const addKey = () => {
      if (row.startsWith("cam.")) s.toggleCamKeyAt(row.slice(4) as keyof CameraState);
      else if (row.startsWith("t:")) s.toggleTrackKeyAt(owner, track);
      else s.toggleKeyAt(owner, row.slice(4) as never);
    };
    return (
      <div key={owner + row} className="tl-track sub">
        <div className="tl-head sub">
          <button className={"watch" + (on ? " on" : "")} onClick={toggle} title="Stopwatch: animate this property">⏱</button>
          <span className="nm">{label}</span>
          <button className="key mini" onClick={addKey} title="Add / remove a keyframe at the playhead (keeps the current value)">◆</button>
        </div>
        {keyTimes(p, owner, track).map((t) => diamond([{ owner, track, t }], t, "sub", label))}
      </div>
    );
  }

  return (
    <div className="timeline panel" onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}>
      <div className="tl-bar">
        <button onClick={() => s.setTime(0)} title="Go to start (Home)">⏮</button>
        <button className="play" onClick={() => s.setPlaying(!s.playing)} title="Play / pause (Space)">{s.playing ? "⏸" : "▶"}</button>
        <span className="tc">{fmt(s.time)} / {fmt(dur)}</span>
        <button className={frames ? "on mini" : "mini"} onClick={() => setFrames(!frames)} title="Show frames or seconds">{frames ? "frames" : "seconds"}</button>
        <span className="zoom">🔍<input type="range" min={20} max={900} value={pps} onChange={(e) => setPps(Number(e.target.value))} title="Timeline zoom (Ctrl+wheel)" /></span>
        <span className="hint">Ctrl+wheel = zoom · ▸ opens part tracks · drag diamonds to retime · Shift/box = multi-select · Ctrl+C/V copy keys · Delete removes</span>
      </div>
      <div className="tl-area" ref={area} onMouseDown={areaDown}>
        <div style={{ width: width + HEAD_W, position: "relative" }}>
          <div className="tl-ruler" onMouseDown={scrubDown}>
            <div className="tl-head-spacer" />
            {ticks.map((k) => <div key={k.t} className={"tick" + (k.major ? " major" : "")} style={{ left: HEAD_W + k.t * pps }}>{k.label}</div>)}
          </div>
          <div className="tl-track cam">
            <div className="tl-head">
              {camRows.length > 0 && <button className="twirl" onClick={() => setOpen({ ...open, camera: !open.camera })}>{open.camera ? "▾" : "▸"}</button>}
              🎥 Camera
            </div>
            {summary("camera", camRows, "")}
          </div>
          {open.camera && camRows.map((r) => trackRow(null, "camera", r))}
          {p.layers.map((l) => {
            const rows = isAnimated(l) ? layerRows(l, s.selection === l.id ? s.selPart : null) : [];
            return [
              <div key={l.id} className={"tl-track" + (s.selection === l.id ? " sel" : "") + (s.multi.includes(l.id) ? " multi" : "")} onMouseDown={(e) => { if ((e.target as HTMLElement).closest(".kf,.clip")) return; if (e.shiftKey && s.selection && s.selection !== l.id) s.toggleMulti(l.id); else if (s.selection !== l.id) s.select(l.id); }}>
                <div className="tl-head">
                  {isAnimated(l) ? <button className="twirl" onClick={() => setOpen({ ...open, [l.id]: !open[l.id] })} title="Show the part tracks">{open[l.id] ? "▾" : "▸"}</button> : <span className="twirl-sp" />}
                  <input type="checkbox" checked={l.visible} onChange={(e) => s.updateLayer(l.id, (x) => { x.visible = e.target.checked; })} onMouseDown={(e) => e.stopPropagation()} title="Visible" />
                  {l.kind === "character" ? "🧍 " : l.kind === "rig" ? "🦴 " : l.kind === "shape" ? "✏️ " : "🖼 "}{l.name}{isAnimated(l) && l.keyMode ? " ◆" : ""}
                </div>
                {isAnimated(l) && l.clips.map((c) => (
                  <div key={c.id} className={"clip " + c.kind + (s.selectedClip === c.id ? " sel" : "")} style={{ left: HEAD_W + c.start * pps, width: Math.max(8, c.dur * pps) }}
                    onMouseDown={(e) => clipDown(e, l, c, false)} title={clipName(c)}>
                    {c.blend > 0 && <div className="blend" style={{ width: c.blend * pps }} />}
                    <span>{clipName(c)}</span>
                    <div className="trim" onMouseDown={(e) => clipDown(e, l, c, true)} />
                  </div>
                ))}
                {isAnimated(l) && summary(l.id, rows.map((r) => (r.startsWith("t:") ? r.slice(2) : r)), "layer")}
              </div>,
              ...(open[l.id] && isAnimated(l) ? rows.map((r) => trackRow(l, l.id, r)) : [])
            ];
          })}
          <div className="playhead" style={{ left: HEAD_W + s.time * pps }} />
          {box && <div className="tl-box" style={{ left: Math.min(box.x0, box.x1) + (area.current?.scrollLeft || 0), top: Math.min(box.y0, box.y1) + (area.current?.scrollTop || 0), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}
        </div>
      </div>
    </div>
  );
}
