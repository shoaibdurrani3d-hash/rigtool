// Gradient bar with colour points (owner round 7, custom gradients): click the bar to add a point (its colour = the gradient there),
// drag a point left / right to move it, drag it down off the bar or Alt+click to remove it (2 stay), click a point to edit its colour,
// alpha and position below.
import { useRef, useState } from "react";
import type { Stop } from "../core/types";
import { stopAt } from "../core/gradients";

const rgb = (c: string) => c.slice(0, 7);
const alphaOf = (c: string) => (c.length >= 9 ? parseInt(c.slice(7, 9), 16) / 255 : 1);
const withAlpha = (c: string, a: number) => rgb(c) + (a >= 0.999 ? "" : Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0"));
const css = (c: string) => { const a = alphaOf(c), v = parseInt(rgb(c).slice(1), 16); return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a.toFixed(3)})`; };
const sorted = (s: Stop[]) => [...s].sort((a, b) => a.at - b.at);

export function GradientBar({ stops, onChange }: { stops: Stop[]; onChange: (s: Stop[], label: string, key?: string) => void }) {
  const bar = useRef<HTMLDivElement>(null), [sel, setSel] = useState(0), S = sorted(stops), cur = S[Math.min(sel, S.length - 1)];
  const u = (cx: number) => { const r = bar.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (cx - r.left) / r.width)); };
  const add = (e: React.PointerEvent) => {
    if (e.target !== bar.current) return;
    const at = Math.round(u(e.clientX) * 1000) / 1000, next = sorted([...S, { at, color: stopAt(S, at) }]);
    onChange(next, "Add colour point"); setSel(next.findIndex((q) => q.at === at));
  };
  const grab = (e: React.PointerEvent, i: number) => {
    e.stopPropagation(); e.preventDefault(); setSel(i);
    if (e.altKey) { if (S.length > 2) { onChange(S.filter((_, k) => k !== i), "Remove colour point"); setSel(0); } return; }
    const y0 = e.clientY, base = S; let gone = false;
    const mv = (ev: PointerEvent) => {
      gone = base.length > 2 && ev.clientY - y0 > 40;      // dragged off the bar: removed on release
      const next = base.map((q, k) => (k === i ? { ...q, at: Math.round(u(ev.clientX) * 1000) / 1000 } : q));
      onChange(gone ? base.filter((_, k) => k !== i) : next, "Move colour point", "gbar-move");
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (gone) setSel(0); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const edit = (q: Partial<Stop>, label: string) => { const i = S.indexOf(cur); onChange(S.map((s, k) => (k === i ? { ...s, ...q } : s)), label, "gbar-" + label); };
  return <div className="gbar-wrap">
    <div className="gbar" ref={bar} title="Click to add a colour point; drag points; drag down / Alt+click removes" onPointerDown={add}
      style={{ background: `linear-gradient(90deg, ${S.map((q) => `${css(q.color)} ${(q.at * 100).toFixed(1)}%`).join(", ")}), repeating-conic-gradient(#777 0 25%, #bbb 0 50%) 0 0 / 10px 10px` }}>
      {S.map((q, i) => <span key={i} className={"gstop" + (q === cur ? " on" : "")} data-i={i} style={{ left: `${q.at * 100}%`, background: rgb(q.color) }} onPointerDown={(e) => grab(e, i)} />)}
    </div>
    {cur ? <div className="gbar-edit">
      <input type="color" className="gstop-color" value={rgb(cur.color)} onChange={(e) => edit({ color: withAlpha(e.target.value, alphaOf(cur.color)) }, "colour")} />
      <label>α <input type="number" className="gstop-alpha" min={0} max={1} step={0.01} value={Math.round(alphaOf(cur.color) * 100) / 100} onChange={(e) => edit({ color: withAlpha(cur.color, +e.target.value) }, "alpha")} /></label>
      <label>at <input type="number" className="gstop-at" min={0} max={100} value={Math.round(cur.at * 100)} onChange={(e) => edit({ at: Math.max(0, Math.min(100, +e.target.value)) / 100 }, "position")} />%</label>
      {S.length > 2 ? <button className="mini gstop-del" title="Remove this colour point" onClick={() => { onChange(S.filter((s) => s !== cur), "Remove colour point"); setSel(0); }}>×</button> : null}
      <span className="dim">{S.length} points</span>
    </div> : null}
  </div>;
}
