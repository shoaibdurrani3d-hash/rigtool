// Timeline (A1, After Effects style): the playhead + ruler, transport (start / previous key / play / next key / end), frame / length / fps,
// a row per layer (label colour, solo, shy, in / out bar, a summary of its keys) and, opened, a row per property with its stopwatch (animate on /
// off), current value, add / remove key, previous / next key and its keyframes. Keys: click / Shift+click to select, drag to move, Delete
// removes, F9 easy ease (buttons for linear / ease in / ease out / hold). Graph: the value curve of a property, keys dragged in value + time.
import { useEffect, useRef, useState } from "react";
import type { Id, Scene, SceneNode } from "../core/types";
import { MODK, readVal, writeVal, PROPS, easeKeys, getProp, isAnimated, keyFrames, moveKeys, newAnim, removeKeys, setKey, setProp, toggleTrack, valueAt, type Anim, type Key, type LayerOpt } from "../core/anim";
import { updateNodes } from "../core/doc";
import { modMeta } from "../core/mods";
import { useApp } from "./store";

const S = () => useApp.getState();
type KSel = { id: Id; p: string; f: number };
const LABELS = ["", "#e05050", "#e0a030", "#e0d040", "#50b060", "#40a0e0", "#9070e0", "#d060b0"];
export const tl = { sel: [] as KSel[], focus: false };      // shared with the key handler (Delete / F9 act on keys while the timeline has focus)
const anim = (s: Scene): Anim => s.anim ?? newAnim();
const setAnim = (s: Scene, p: Partial<Anim>): Scene => ({ ...s, anim: { ...anim(s), ...p } });
const setLayer = (s: Scene, id: Id, p: Partial<LayerOpt>): Scene => { const A = anim(s), L = { ...(A.layers ?? {}) }; L[id] = { ...(L[id] ?? {}), ...p }; return setAnim(s, { layers: L }); };
const fmt = (v: number | string | undefined, step = 1) => (typeof v === "number" ? (step < 1 ? v.toFixed(2) : v.toFixed(1)) : v ?? "");
const propsOf = (n: SceneNode) => PROPS.filter((p) => getProp(n, p.id) !== undefined);

export function Timeline() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), playing = useApp((s) => s.playing), sel = useApp((s) => s.selection);
  const A = anim(scene), [open, setOpen] = useState<Record<Id, boolean>>({}), [ksel, setKsel] = useState<KSel[]>([]), [graph, setGraph] = useState<{ id: Id; p: string } | null>(null), [graphOn, setGraphOn] = useState(false), [hideShy, setHideShy] = useState(false);
  const lane = useRef<HTMLDivElement>(null), [laneW, setLaneW] = useState(600), body = useRef<HTMLDivElement>(null), [bodyH, setBodyH] = useState(200), left = useRef<HTMLDivElement>(null), [leftH, setLeftH] = useState(0);
  tl.sel = ksel;
  useEffect(() => { const el = lane.current, bd = body.current; if (!el || !bd) return; const ro = new ResizeObserver(() => { setLaneW(el.clientWidth); setBodyH(bd.clientHeight); }); const lf = left.current; const ro2 = new ResizeObserver(() => setLeftH(lf?.offsetHeight ?? 0)); if (lf) ro2.observe(lf);
    ro.observe(el); ro.observe(bd); setLaneW(el.clientWidth); setBodyH(bd.clientHeight); return () => { ro.disconnect(); ro2.disconnect(); }; }, []);
  const pxF = Math.max(0.5, (laneW - 16) / Math.max(1, A.frames)), X = (f: number) => 8 + f * pxF, F = (x: number) => Math.max(0, Math.min(A.frames, Math.round((x - 8) / pxF)));
  const commit = (next: Scene, label: string) => S().setScene(next, label);
  const ensure = () => { if (!S().doc.scene.anim) commit(setAnim(S().doc.scene, {}), "Start the timeline"); };
  // rows: every top-level layer (shy ones hidden on request) + selected nodes inside groups
  const rows: Id[] = scene.root.filter((id) => scene.nodes[id] && !(hideShy && A.layers?.[id]?.shy));
  for (const id of sel) if (!rows.includes(id) && scene.nodes[id]) rows.push(id);
  const isSel = (k: KSel) => ksel.some((q) => q.id === k.id && q.p === k.p && q.f === k.f);
  const pickKey = (k: KSel, add: boolean) => setKsel(add ? (isSel(k) ? ksel.filter((q) => !(q.id === k.id && q.p === k.p && q.f === k.f)) : [...ksel, k]) : isSel(k) ? ksel : [k]);
  // drag selected keys sideways (one undo step)
  const dragKeys = (e: React.PointerEvent, k: KSel) => {
    e.stopPropagation(); tl.focus = true;
    const add = e.shiftKey, cur = add || isSel(k) ? (isSel(k) ? ksel : [...ksel, k]) : [k]; setKsel(cur);
    const base = S().doc.scene, x0 = e.clientX; let df = 0;
    const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d; S().preview(moveKeys(base, cur, df)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) { S().commitFrom(base, "Move keys"); setKsel(cur.map((q) => ({ ...q, f: Math.max(0, q.f + df) }))); S().setFrame(S().frame); } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const scrub = (e: React.PointerEvent) => {
    tl.focus = true; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), go = (cx: number) => S().setFrame(F(cx - r.left));
    go(e.clientX); const mv = (ev: PointerEvent) => go(ev.clientX), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const jump = (dir: -1 | 1) => { const ks = keyFrames(scene, sel.length === 1 ? sel[0] : undefined), f = dir < 0 ? [...ks].reverse().find((q) => q < frame) : ks.find((q) => q > frame); if (f !== undefined) S().setFrame(f); };
  const ease = (how: "linear" | "ease" | "in" | "out" | "hold") => { if (!ksel.length) { S().say("Select keyframes first (click a diamond, Shift+click for more)"); return; } commit(easeKeys(S().doc.scene, ksel, how), "Key easing: " + how); };
  const ticks: number[] = []; { const step = [1, 2, 5, 10, 12, 24, 48, 60, 120, 240].find((s) => s * pxF >= 46) ?? 480; for (let f = 0; f <= A.frames; f += step) ticks.push(f); }
  const diamond = (k: Key, id: Id, p: string) => { const ks = { id, p, f: k.f }, shape = k.o === "hold" ? "hold" : k.i === "ease" || k.o === "ease" ? "ease" : "lin";
    return <span key={p + k.f} className={"kf " + shape + (isSel(ks) ? " sel" : "")} data-kf={`${id}|${p}|${k.f}`} style={{ left: X(k.f) }} title={`frame ${k.f}: ${fmt(k.v, 0.01)} (${shape === "lin" ? "linear" : shape})`} onPointerDown={(e) => { pickKey(ks, e.shiftKey); dragKeys(e, ks); }} onDoubleClick={() => S().setFrame(k.f)} />; };
  return (
    <div className="t2-timeline" onPointerDown={() => { tl.focus = true; }}>
      <div className="tl-head">
        <b>Timeline</b>
        <button title="Go to start" onClick={() => S().setFrame(0)}>⏮</button>
        <button className="tl-prevkey" title="Previous keyframe (Shift+,)" onClick={() => jump(-1)}>◀◆</button>
        <button className={"tl-play" + (playing ? " on" : "")} title="Play / pause (K)" onClick={() => { ensure(); useApp.setState({ playing: !playing }); }}>{playing ? "⏸" : "▶"}</button>
        <button className="tl-nextkey" title="Next keyframe (Shift+.)" onClick={() => jump(1)}>◆▶</button>
        <button title="Go to end" onClick={() => S().setFrame(A.frames)}>⏭</button>
        <label className="tl-num">frame <input type="number" className="tl-frame" min={0} max={A.frames} value={frame} onChange={(e) => S().setFrame(+e.target.value || 0)} /></label>
        <label className="tl-num">of <input type="number" className="tl-frames" min={1} max={100000} value={A.frames} onChange={(e) => commit(setAnim(S().doc.scene, { frames: Math.max(1, +e.target.value || 1) }), "Timeline length")} /></label>
        <label className="tl-num">fps <select className="tl-fps" value={A.fps} onChange={(e) => commit(setAnim(S().doc.scene, { fps: +e.target.value }), "Frame rate")}>{[8, 12, 15, 24, 25, 30, 48, 50, 60].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
        <span className="dim tl-time">{(frame / A.fps).toFixed(2)} s</span>
        <span className="tl-ease">Keys: {([["linear", "Linear"], ["ease", "Easy ease (F9)"], ["in", "Ease in"], ["out", "Ease out"], ["hold", "Hold"]] as const).map(([h, l]) => <button key={h} data-ease={h} title={l} onClick={() => ease(h)}>{l.replace(" (F9)", "")}</button>)}
          <button className="tl-delkeys" title="Delete the selected keys (Delete)" onClick={() => { if (ksel.length) { commit(removeKeys(S().doc.scene, ksel), "Delete keys"); setKsel([]); } }}>🗑</button></span>
        <label className="prop chk tl-shy"><input type="checkbox" checked={hideShy} onChange={(e) => setHideShy(e.target.checked)} /><span>Hide shy</span></label>
        <button className={"tl-graph" + (graphOn ? " on" : "")} title="Graph editor: the value curve of a property (click a property name first)" onClick={() => setGraphOn(!graphOn)}>📈 Graph</button>
        <button className="tl-close" title="Close the timeline (Shift+T)" onClick={() => useApp.setState({ timeline: false })}>×</button>
      </div>
      <div className="tl-body" ref={body}>
        <div className="tl-left" ref={left}>
          <div className="tl-ruler-l" />
          {rows.map((id) => { const n = scene.nodes[id], lo = A.layers?.[id] ?? {}, o = open[id] ?? false, anyKeys = !!A.tracks[id];
            return <div key={id} className="tl-layer" data-layer={id}>
              <div className={"tl-row layer" + (sel.includes(id) ? " sel" : "")} onClick={(e) => S().select([id], e.shiftKey ? "add" : "set")}>
                <button className="tw" onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [id]: !o }); }}>{o ? "▾" : "▸"}</button>
                <button className="lbl" title="Label colour (click to change)" style={{ background: lo.label || "transparent" }} onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { label: LABELS[(LABELS.indexOf(lo.label ?? "") + 1) % LABELS.length] || undefined }), "Label colour"); }} />
                <button className={"solo" + (lo.solo ? " on" : "")} title="Solo: show only soloed layers" onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { solo: !lo.solo }), "Solo"); }}>◐</button>
                <button className={"shy" + (lo.shy ? " on" : "")} title="Shy: hide this row with Hide shy" onClick={(e) => { e.stopPropagation(); commit(setLayer(S().doc.scene, id, { shy: !lo.shy }), "Shy"); }}>☺</button>
                <span className="nm">{n.name}{anyKeys ? " ◆" : ""}</span>
              </div>
              {o ? propsOf(n).map((p) => { const on = isAnimated(scene, id, p.id), v = getProp(n, p.id), keys = A.tracks[id]?.[p.id] ?? [], at = keys.some((k) => k.f === frame);
                return <div key={p.id} className={"tl-row tlprop" + (graph?.id === id && graph.p === p.id ? " graphsel" : "")} data-prop={`${id}|${p.id}`}>
                  <button className={"sw" + (on ? " on" : "")} title={on ? "Stop animating (keys removed, value kept)" : "Animate this property (a key at the playhead)"} onClick={() => { ensure(); commit(toggleTrack(S().doc.scene, id, p.id, S().frame), (on ? "Stop animating " : "Animate ") + p.label); }}>⏱</button>
                  <span className="pl" onClick={() => setGraph({ id, p: p.id })} title="Click: show it in the graph">{p.label}</span>
                  {p.kind === "color" ? <input type="color" className="pv" value={String(v).slice(0, 7)} onChange={(e) => commit(updateNodes(S().doc.scene, [id], (q) => setProp(q, p.id, e.target.value)), p.label)} />
                    : <input type="number" className="pv" step={p.step ?? 1} value={fmt(v, p.step)} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) S().setScene(updateNodes(S().doc.scene, [id], (q) => setProp(q, p.id, x)), p.label, "tl:" + id + p.id); }} />}
                  <button className={"addk" + (at ? " on" : "")} title={at ? "Remove the key at the playhead" : "Add a key at the playhead"} onClick={() => { ensure(); const f = S().frame; commit(at ? removeKeys(S().doc.scene, [{ id, p: p.id, f }]) : setKey(S().doc.scene, id, p.id, f), at ? "Remove key" : "Add key"); }}>◆</button>
                </div>; }) : null}
            </div>; })}
          {(scene.mods ?? []).map((m) => { const id = MODK + m.id, o = open[id] ?? false, ps = modMeta(m.type).params.filter((q) => !q.options && !q.bool && !q.node);
            return <div key={id} className="tl-layer" data-layer={id}>
              <div className="tl-row layer modrow"><button className="tw" onClick={() => setOpen({ ...open, [id]: !o })}>{o ? "▾" : "▸"}</button><span className="nm">{modMeta(m.type).icon} {m.name}{A.tracks[id] ? " ◆" : ""}</span></div>
              {o ? ps.map((pp) => { const pid = "p." + pp.k, on = !!A.tracks[id]?.[pid]?.length, keys = A.tracks[id]?.[pid] ?? [], at = keys.some((k) => k.f === frame), v = readVal(scene, id, pid);
                return <div key={pid} className="tl-row tlprop" data-prop={`${id}|${pid}`}>
                  <button className={"sw" + (on ? " on" : "")} title={on ? "Stop animating" : "Animate this setting"} onClick={() => { ensure(); commit(toggleTrack(S().doc.scene, id, pid, S().frame), (on ? "Stop animating " : "Animate ") + pp.label); }}>⏱</button>
                  <span className="pl" onClick={() => setGraph({ id, p: pid })}>{pp.label}</span>
                  <input type="number" className="pv" step={pp.step ?? 1} value={fmt(v, pp.step)} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) S().setScene(writeVal(S().doc.scene, id, pid, x), pp.label, "tl:" + id + pid); }} />
                  <button className={"addk" + (at ? " on" : "")} onClick={() => { ensure(); const f = S().frame; commit(at ? removeKeys(S().doc.scene, [{ id, p: pid, f }]) : setKey(S().doc.scene, id, pid, f), at ? "Remove key" : "Add key"); }}>◆</button>
                </div>; }) : null}
            </div>; })}
          {!rows.length ? <div className="dim tl-empty">Draw something, then open a layer (▸) and click ⏱ to animate a property.</div> : null}
        </div>
        <div className="tl-right" ref={lane} style={{ minHeight: Math.max(leftH, bodyH) }}>      {/* as tall as the layer list: the ruler / graph stay in view while it scrolls */}
          <div className="tl-ruler" onPointerDown={scrub}>{ticks.map((f) => <span key={f} className="tick" style={{ left: X(f) }}>{f}</span>)}</div>
          {graphOn ? <Graph A={A} scene={scene} target={graph} X={X} F={F} pxF={pxF} frame={frame} h={Math.max(80, bodyH - 22)} /> : rows.map((id) => { const n = scene.nodes[id], lo = A.layers?.[id] ?? {}, o = open[id] ?? false, all = keyFrames(scene, id);
            return <div key={id} className="tl-lanes">
              <div className="tl-lane layer" onPointerDown={(e) => { setKsel([]); scrub(e); }}>
                <span className="bar" style={{ left: X(lo.inF ?? 0), width: Math.max(4, X(lo.outF ?? A.frames) - X(lo.inF ?? 0)), background: lo.label ? lo.label + "55" : undefined }}>
                  <span className="in" title="In point: drag" onPointerDown={(e) => dragEdge(e, id, "inF")} /><span className="out" title="Out point: drag" onPointerDown={(e) => dragEdge(e, id, "outF")} />
                </span>
                {all.map((f) => <span key={f} className="kf sum" style={{ left: X(f) }} />)}
              </div>
              {o ? propsOf(n).map((p) => <div key={p.id} className="tl-lane tlprop" onPointerDown={(e) => { setKsel([]); scrub(e); }}>{(A.tracks[id]?.[p.id] ?? []).map((k) => diamond(k, id, p.id))}</div>) : null}
            </div>; })}
          {graphOn ? null : (scene.mods ?? []).map((m) => { const id = MODK + m.id, o = open[id] ?? false, ps = modMeta(m.type).params.filter((q) => !q.options && !q.bool && !q.node);
            return <div key={id} className="tl-lanes">
              <div className="tl-lane layer" onPointerDown={(e) => { setKsel([]); scrub(e); }}>{keyFrames(scene, id).map((f) => <span key={f} className="kf sum" style={{ left: X(f) }} />)}</div>
              {o ? ps.map((pp) => <div key={pp.k} className="tl-lane tlprop" onPointerDown={(e) => { setKsel([]); scrub(e); }}>{(A.tracks[id]?.["p." + pp.k] ?? []).map((k) => diamond(k, id, "p." + pp.k))}</div>) : null}
            </div>; })}
          <div className="tl-playhead" style={{ left: X(frame) }} />
        </div>
      </div>
    </div>
  );
  function dragEdge(e: React.PointerEvent, id: Id, which: "inF" | "outF") {
    e.stopPropagation(); ensure(); const base = S().doc.scene, r = lane.current!.getBoundingClientRect();
    const mv = (ev: PointerEvent) => S().preview(setLayer(base, id, { [which]: F(ev.clientX - r.left) })), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); S().commitFrom(base, which === "inF" ? "In point" : "Out point"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  }
}
// Graph editor (basics): the value of one property over time; drag a key up / down (value) and sideways (time)
function Graph({ A, scene, target, X, F, pxF, frame, h }: { A: Anim; scene: Scene; target: { id: Id; p: string } | null; X: (f: number) => number; F: (x: number) => number; pxF: number; frame: number; h: number }) {
  const box = useRef<HTMLDivElement>(null), H = h;
  const keys = target ? A.tracks[target.id]?.[target.p] ?? [] : [];
  if (!target || !keys.length || typeof keys[0].v !== "number") return <div className="tl-graph-area dim" ref={box} style={{ height: H }}><p style={{ padding: 10 }}>Click the name of an animated number property (Position, Rotation, Scale, Opacity, Depth) to see its curve here.</p></div>;
  const vs = keys.map((k) => k.v as number); let lo = Math.min(...vs), hi = Math.max(...vs); if (hi - lo < 1e-6) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16), V = (y: number) => lo + (1 - (y - 8) / (H - 16)) * (hi - lo);
  let d = ""; for (let f = 0; f <= A.frames; f += Math.max(0.25, 1 / pxF)) { const v = valueAt(keys, f) as number; d += (d ? " L " : "M ") + X(f).toFixed(1) + " " + Y(v).toFixed(1); }
  const drag = (e: React.PointerEvent, k: Key) => {
    e.stopPropagation(); const base = S().doc.scene, r = box.current!.getBoundingClientRect(), id = target.id, p = target.p;
    const mv = (ev: PointerEvent) => { const f = F(ev.clientX - r.left), v = Math.round(V(ev.clientY - r.top) * 100) / 100, ks = (base.anim!.tracks[id][p]).filter((q) => q.f !== k.f && q.f !== f); ks.push({ ...k, f, v }); ks.sort((a, b) => a.f - b.f); const tr = { ...base.anim!.tracks, [id]: { ...base.anim!.tracks[id], [p]: ks } }; S().preview({ ...base, anim: { ...base.anim!, tracks: tr } }); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); S().commitFrom(base, "Graph: move key"); S().setFrame(S().frame); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  return <div className="tl-graph-area" ref={box} style={{ height: H }}>
    <svg width="100%" height={H}><path d={d} fill="none" stroke="#4da3ff" strokeWidth={2} />
      {keys.map((k) => <rect key={k.f} className="gk" data-gk={k.f} x={X(k.f) - 5} y={Y(k.v as number) - 5} width={10} height={10} fill="#ffd27a" stroke="#1a1a1a" onPointerDown={(e) => drag(e, k)}><title>{`frame ${k.f}: ${(k.v as number).toFixed(2)}`}</title></rect>)}
      <text x={6} y={14} fill="#8a93a6" fontSize={11}>{scene.nodes[target.id]?.name} · {PROPS.find((q) => q.id === target.p)?.label} ({hi.toFixed(1)} … {lo.toFixed(1)}) · frame {frame}</text>
    </svg>
  </div>;
}
