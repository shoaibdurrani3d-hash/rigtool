import { useRef } from "react";
import { SR } from "../core/sr";
import type { Animated, Clip } from "../engine/types";
import { isAnimated, keyTimes, useStore } from "./store";

const PX_PER_S = 90, HEAD_W = 170;

function clipName(c: Clip) {
  if (c.kind === "anim") return SR.ANIMS[c.ref]?.n || (c.data as { n?: string })?.n || c.ref;
  return SR.POSES[c.ref]?.n || (c.data as { n?: string })?.n || "Pose";
}

export default function Timeline() {
  const s = useStore();
  const p = s.project;
  const dur = s.totalDuration();
  const width = Math.max(800, (dur + 2) * PX_PER_S);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "move" | "trim" | "scrub" | "key"; id?: string; x0: number; v0: number; base?: typeof p; cur?: number } | null>(null);

  const timeAt = (clientX: number) => {
    const r = area.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + area.current!.scrollLeft - HEAD_W) / PX_PER_S);
  };
  function scrubDown(e: React.MouseEvent) { drag.current = { kind: "scrub", x0: 0, v0: 0 }; s.setTime(timeAt(e.clientX)); }
  function clipDown(e: React.MouseEvent, L: Animated, c: Clip, trim: boolean) {
    e.stopPropagation();
    s.select(L.id); s.selectClip(c.id);
    drag.current = { kind: trim ? "trim" : "move", id: c.id, x0: e.clientX, v0: trim ? c.dur : c.start, base: useStore.getState().project };
  }
  // keyframe diamonds: click selects (and jumps there), drag retimes
  function keyDown(e: React.MouseEvent, owner: string, t: number) {
    e.stopPropagation();
    if (owner !== "camera") s.select(owner);
    s.selectKey({ owner, t });
    s.setTime(t);
    drag.current = { kind: "key", id: owner, x0: e.clientX, v0: t, cur: t, base: useStore.getState().project };
  }
  function onMove(e: React.MouseEvent) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "scrub") { s.setTime(timeAt(e.clientX)); return; }
    const dt = (e.clientX - d.x0) / PX_PER_S;
    const fps = p.fps;
    const snap = (v: number) => Math.round(v * fps) / fps;
    if (d.kind === "key") {
      const nt = Math.max(0, snap(d.v0 + dt));
      if (nt === d.cur) return;
      s.moveKeys(d.id!, d.v0, nt, d.base);
      d.cur = nt;
      useStore.setState({ selectedKey: { owner: d.id!, t: nt }, time: nt });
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
    if (!d || d.kind === "scrub" || !d.base) return;
    const final = useStore.getState().project;
    if (final === d.base) return;
    useStore.setState({ project: d.base });
    useStore.getState().commit((q) => { Object.assign(q, structuredClone(final)); });
  }
  const ticks = [];
  for (let t = 0; t <= dur + 1; t++) ticks.push(t);
  const camTimes = keyTimes(p, "camera");
  const sk = s.selectedKey;
  const kfCls = (owner: string, t: number, extra = "") => "kf" + extra + (sk && sk.owner === owner && Math.abs(sk.t - t) < 1e-3 ? " sel" : "");
  const fmt = (t: number) => { const f = Math.round(t * p.fps); return Math.floor(f / p.fps) + ":" + String(f % p.fps).padStart(2, "0"); };

  return (
    <div className="timeline panel" onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}>
      <div className="tl-bar">
        <button onClick={() => s.setTime(0)} title="Go to start (Home)">⏮</button>
        <button className="play" onClick={() => s.setPlaying(!s.playing)} title="Play / pause (Space)">{s.playing ? "⏸" : "▶"}</button>
        <span className="tc">{fmt(s.time)} / {fmt(dur)}</span>
        <span className="hint">Drag clips to move · drag a clip's right edge to change its length · ←/→ frame step</span>
      </div>
      <div className="tl-area" ref={area}>
        <div style={{ width: width + HEAD_W, position: "relative" }}>
          <div className="tl-ruler" onMouseDown={scrubDown}>
            <div className="tl-head-spacer" />
            {ticks.map((t) => <div key={t} className="tick" style={{ left: HEAD_W + t * PX_PER_S }}>{t}s</div>)}
          </div>
          <div className="tl-track cam">
            <div className="tl-head">🎥 Camera</div>
            {camTimes.map((t) => <div key={t} className={kfCls("camera", t)} style={{ left: HEAD_W + t * PX_PER_S - 5 }} onMouseDown={(e) => keyDown(e, "camera", t)} title={"Camera keyframe " + t.toFixed(2) + "s"} />)}
          </div>
          {p.layers.map((l) => (
            <div key={l.id} className={"tl-track" + (s.selection === l.id ? " sel" : "") + (s.multi.includes(l.id) ? " multi" : "")} onMouseDown={(e) => { if (e.shiftKey && s.selection && s.selection !== l.id) s.toggleMulti(l.id); else s.select(l.id); }}>
              <div className="tl-head">
                <input type="checkbox" checked={l.visible} onChange={(e) => s.updateLayer(l.id, (x) => { x.visible = e.target.checked; })} onMouseDown={(e) => e.stopPropagation()} title="Visible" />
                {l.kind === "character" ? "🧍 " : l.kind === "rig" ? "🦴 " : l.kind === "shape" ? "✏️ " : "🖼 "}{l.name}
              </div>
              {isAnimated(l) && l.clips.map((c) => (
                <div key={c.id} className={"clip " + c.kind + (s.selectedClip === c.id ? " sel" : "")} style={{ left: HEAD_W + c.start * PX_PER_S, width: Math.max(8, c.dur * PX_PER_S) }}
                  onMouseDown={(e) => clipDown(e, l, c, false)} title={clipName(c)}>
                  {c.blend > 0 && <div className="blend" style={{ width: c.blend * PX_PER_S }} />}
                  <span>{clipName(c)}</span>
                  <div className="trim" onMouseDown={(e) => clipDown(e, l, c, true)} />
                </div>
              ))}
              {isAnimated(l) && keyTimes(p, l.id).map((t) => <div key={"k" + t} className={kfCls(l.id, t, " layer")} style={{ left: HEAD_W + t * PX_PER_S - 4 }} onMouseDown={(e) => keyDown(e, l.id, t)} title={"Position / facing keyframe " + t.toFixed(2) + "s"} />)}
            </div>
          ))}
          <div className="playhead" style={{ left: HEAD_W + s.time * PX_PER_S }} />
        </div>
      </div>
    </div>
  );
}
