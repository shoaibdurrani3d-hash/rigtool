// Recolor (owner round 7 phase 6, like Illustrator's Recolor Artwork) for the selection (or the whole scene): a colour wheel with a
// marker per colour (drag one; Linked = all turn / saturate together like a harmony), brightness, the list current -> new (edit any new
// colour, Keep = leave it), harmony rules from a base colour, reduce to N colours, random hues, global hue / saturation / brightness /
// temperature. The picture updates live; Apply = one undo step, Cancel / Esc = back.
import { useEffect, useMemo, useRef, useState } from "react";
import { HARMONY_RULES, adjust, applyColorMap, collectColors, fromWheel, harmonize, randomHues, reduce, wheelOf, type ColorMap, type HarmonyRule } from "../core/recolor";
import { useApp } from "./store";

const S = () => useApp.getState();
const R = 100;      // wheel radius (px)
export function RecolorDialog() {
  const open = useApp((s) => s.dialog === "recolor");
  return open ? <Recolor /> : null;
}
function Recolor() {
  const base = useMemo(() => S().doc.scene, []), ids = useMemo(() => S().selection, []), sw = useMemo(() => collectColors(base, ids), [base, ids]);
  const [cur, setCur] = useState(() => sw.map((q) => q.c)), [keep, setKeep] = useState(() => sw.map(() => false)), [sel, setSel] = useState(0), [linked, setLinked] = useState(true);
  const [g, setG] = useState({ hue: 0, sat: 0, bright: 0, temp: 0 }), [rule, setRule] = useState<HarmonyRule>("complementary"), [baseC, setBaseC] = useState(sw[0]?.c ?? "#4a7bc0"), [nRed, setNRed] = useState(0), [seed, setSeed] = useState(1), [pal, setPal] = useState(false);
  const done = useRef(false), wheel = useRef<SVGSVGElement>(null);
  const final = cur.map((c, i) => (keep[i] ? sw[i].c : adjust(c, g)));
  const sceneOut = () => { const map: ColorMap = {}; sw.forEach((q, i) => { map[q.c] = final[i]; }); const sc = applyColorMap(base, ids, map); return pal ? { ...sc, palette: [...new Set(final)].slice(0, 16) } : sc; };
  useEffect(() => { S().preview(sceneOut()); });      // live preview of every change
  useEffect(() => () => { if (!done.current) S().preview(base); }, []);      // closed without Apply (Esc / Cancel): back to how it was
  const close = (apply: boolean) => { done.current = true; if (apply) { S().preview(sceneOut()); S().commitFrom(base, "Recolor"); } else S().preview(base); useApp.setState({ dialog: null }); };
  const set = (i: number, c: string) => setCur(cur.map((q, k) => (k === i ? c : q)));
  // wheel: drag a marker (hue = angle, saturation = distance from the centre); linked = every colour turns / saturates by the same amount
  const drag = (e: React.PointerEvent, i: number) => {
    e.preventDefault(); setSel(i); const start = cur, w0 = wheelOf(start[i]);
    const mv = (ev: PointerEvent) => {
      const r = wheel.current!.getBoundingClientRect(), x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2;
      const h = (Math.atan2(y, x) * 180) / Math.PI, s = Math.min(1, Math.hypot(x, y) / R), dh = h - w0.h, ks = w0.s > 0.01 ? s / w0.s : 1;
      setCur(start.map((c, k) => { if (keep[k] || (!linked && k !== i)) return c; if (k === i) return fromWheel(h, s, w0.l); const w = wheelOf(c); return fromWheel(w.h + dh, w.s * ks, w.l); }));
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const bright = (d: number) => setCur(cur.map((c, k) => { if (keep[k] || (!linked && k !== sel)) return c; const w = wheelOf(c); return fromWheel(w.h, w.s, w.l + d); }));
  const maxN = Math.max(1, ...sw.map((q) => q.n));
  if (!sw.length) return <div className="t2-dialog-bg" onClick={() => close(false)}><div className="t2-dialog recolor" onClick={(e) => e.stopPropagation()}><h3>🎨 Recolor</h3><p className="dim">No colours to recolor.</p><button onClick={() => close(false)}>Close</button></div></div>;
  return (
    <div className="t2-dialog-bg rc-bg">      {/* no dark cover: the picture shows the colours live */}
      <div className="t2-dialog recolor" role="dialog">
        <h3>🎨 Recolor {ids.length ? `· ${ids.length} selected` : "· whole scene"} · {sw.length} colours</h3>
        <div className="rc-body">
          <div className="rc-left">
            <svg ref={wheel} className="rc-wheel" width={R * 2 + 20} height={R * 2 + 20} viewBox={`${-R - 10} ${-R - 10} ${R * 2 + 20} ${R * 2 + 20}`}>
              <foreignObject x={-R} y={-R} width={R * 2} height={R * 2}><div className="rc-wheel-bg" /></foreignObject>
              {linked ? final.map((c, i) => { const w = wheelOf(cur[i]); return keep[i] ? null : <line key={"l" + i} x1={0} y1={0} x2={Math.cos((w.h * Math.PI) / 180) * w.s * R} y2={Math.sin((w.h * Math.PI) / 180) * w.s * R} stroke="rgba(255,255,255,.5)" strokeWidth={1} />; }) : null}
              {cur.map((c, i) => { const w = wheelOf(c), r = 5 + 6 * Math.sqrt(sw[i].n / maxN); return <circle key={i} className={"rc-mark" + (i === sel ? " on" : "")} data-i={i} cx={Math.cos((w.h * Math.PI) / 180) * w.s * R} cy={Math.sin((w.h * Math.PI) / 180) * w.s * R} r={r} fill={final[i]} stroke={i === sel ? "#fff" : "#1a1a1a"} strokeWidth={i === sel ? 3 : 1.5} opacity={keep[i] ? 0.35 : 1} onPointerDown={(e) => drag(e, i)} />; })}
            </svg>
            <div className="row rc-wheel-tools">
              <label className="prop chk"><input type="checkbox" className="rc-linked" checked={linked} onChange={(e) => setLinked(e.target.checked)} /><span>🔗 Linked (harmony)</span></label>
              <button className="mini rc-darker" title="Darker" onClick={() => bright(-0.05)}>☾ −</button><button className="mini rc-lighter" title="Lighter" onClick={() => bright(0.05)}>☀ +</button>
            </div>
            <div className="rc-global">
              {([["hue", "Hue shift°", -180, 180, 1], ["sat", "Saturation", -1, 1, 0.01], ["bright", "Brightness", -1, 1, 0.01], ["temp", "Temperature", -1, 1, 0.01]] as const).map(([k, l, mn, mx, st]) =>
                <label key={k} className="prop slider" data-k={"rc-" + k}><span>{l}</span><input type="range" className={"rc-" + k} min={mn} max={mx} step={st} value={g[k]} onChange={(e) => setG({ ...g, [k]: +e.target.value })} /><code>{k === "hue" ? g[k] : g[k].toFixed(2)}</code></label>)}
            </div>
          </div>
          <div className="rc-right">
            <div className="row rc-tools">
              <select className="rc-rule" value={rule} onChange={(e) => setRule(e.target.value as HarmonyRule)}>{Object.keys(HARMONY_RULES).map((k) => <option key={k} value={k}>{k}</option>)}</select>
              <input type="color" className="rc-base" title="Base colour of the harmony" value={baseC} onChange={(e) => setBaseC(e.target.value)} />
              <button className="rc-harmony" onClick={() => setCur(harmonize(sw.map((q) => q.c), baseC, rule))}>Harmony</button>
              <label title="Reduce to this many colours">Colours <select className="rc-reduce" value={nRed} onChange={(e) => { const n = +e.target.value; setNRed(n); setCur(reduce(sw, n)); }}><option value={0}>all</option>{[1, 2, 3, 4, 5, 6, 8, 10, 12].filter((n) => n < sw.length).map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <button className="rc-random" onClick={() => { setCur(randomHues(cur, seed)); setSeed(seed + 1); }}>🎲 Random</button>
              <button className="rc-reset" onClick={() => { setCur(sw.map((q) => q.c)); setG({ hue: 0, sat: 0, bright: 0, temp: 0 }); setKeep(sw.map(() => false)); setNRed(0); }}>Reset</button>
            </div>
            <div className="rc-list">
              <div className="rc-row head"><span>Current</span><span /><span>New</span><span>Keep</span></div>
              {sw.map((q, i) => <div key={q.c} className={"rc-row" + (i === sel ? " on" : "")} data-c={q.c} onClick={() => setSel(i)}>
                <span className="rc-sw" style={{ background: q.c }} title={`${q.c} · used ${q.n}×`} />
                <span className="dim">→</span>
                <input type="color" className="rc-new" value={final[i]} disabled={keep[i]} onChange={(e) => set(i, e.target.value)} />
                <input type="checkbox" className="rc-keep" checked={keep[i]} onChange={(e) => setKeep(keep.map((v, k) => (k === i ? e.target.checked : v)))} />
              </div>)}
            </div>
          </div>
        </div>
        <div className="row rc-foot">
          <label className="prop chk"><input type="checkbox" className="rc-pal" checked={pal} onChange={(e) => setPal(e.target.checked)} /><span>Also make these the scene palette</span></label>
          <span style={{ flex: 1 }} />
          <button className="rc-cancel" onClick={() => close(false)}>Cancel</button>
          <button className="rc-apply primary" onClick={() => close(true)}>Apply</button>
        </div>
      </div>
    </div>
  );
}
