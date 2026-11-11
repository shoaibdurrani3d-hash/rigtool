// A fast colour picker (replaces the system one, which lagged): a swatch that opens a small
// panel with a saturation/brightness square, hue bar, hex field, recent colours and an
// eyedropper. Changes are sent at most once per frame while dragging (one undo per drag).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Ev = { target: { value: string } };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
function hexToHsv(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "") || /^#?([0-9a-f]{3})$/i.exec(hex || "");
  let h6 = m ? m[1] : "000000";
  if (h6.length === 3) h6 = h6.split("").map((c) => c + c).join("");
  const r = parseInt(h6.slice(0, 2), 16) / 255, g = parseInt(h6.slice(2, 4), 16) / 255, b = parseInt(h6.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx];
}
function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return "#" + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
const recent: string[] = (() => { try { return JSON.parse(localStorage.getItem("tooner.recentColors") || "[]"); } catch { return []; } })();
function remember(c: string) { const i = recent.indexOf(c); if (i >= 0) recent.splice(i, 1); recent.unshift(c); recent.length = Math.min(recent.length, 14); try { localStorage.setItem("tooner.recentColors", JSON.stringify(recent)); } catch { /* ignore */ } }
const BASIC = ["#000000", "#ffffff", "#2d1f0f", "#f3c39b", "#ffd7ae", "#e0533b", "#f4b400", "#3aa655", "#38539a", "#7b4fa0", "#c21d2c", "#888888"];

export function ColorPick({ value, onChange, title }: { value: string; onChange: (e: Ev) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : /^#[0-9a-f]{3}$/i.test(value) ? "#" + value.slice(1).split("").map((c) => c + c).join("") : "#000000";
  return (
    <>
      <button ref={btn} type="button" className="cpick" title={title || "Colour"} style={{ background: hex }} onClick={() => setOpen(!open)} />
      {open && btn.current && createPortal(<Panel at={btn.current.getBoundingClientRect()} value={hex} onChange={onChange} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
function Panel({ at, value, onChange, onClose }: { at: DOMRect; value: string; onChange: (e: Ev) => void; onClose: () => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [txt, setTxt] = useState(value);
  const hsvRef = useRef(hsv); hsvRef.current = hsv;
  const box = useRef<HTMLDivElement>(null), sv = useRef<HTMLDivElement>(null), hue = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null), raf = useRef(0);
  const send = (c: string) => { pending.current = c; if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; if (pending.current) onChange({ target: { value: pending.current } }); }); };
  const apply = (h: number, s: number, v: number) => { hsvRef.current = [h, s, v]; setHsv([h, s, v]); const c = hsvToHex(h, s, v); setTxt(c); send(c); };
  useEffect(() => {
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { remember(hsvToHex(...hsvRef.current)); onClose(); } };
    const t = setTimeout(() => window.addEventListener("mousedown", out), 0);
    return () => { clearTimeout(t); window.removeEventListener("mousedown", out); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // (the element is read when the drag starts: on the first render the ref is still empty)
  const dragIn = (ref: React.RefObject<HTMLDivElement>, fn: (fx: number, fy: number) => void) => (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return; e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const r = el.getBoundingClientRect(), mv = (ev: PointerEvent) => fn(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
    mv(e.nativeEvent);
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const pick = (c: string) => { const h = hexToHsv(c); setHsv(h); setTxt(c); send(c); remember(c); };
  const W = 220, left = Math.min(window.innerWidth - W - 12, Math.max(8, at.left - W / 2)), top = at.bottom + 260 > window.innerHeight ? Math.max(8, at.top - 262) : at.bottom + 6;
  const Eye = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
  return (
    <div ref={box} className="cpanel" style={{ left, top, width: W }} onMouseDown={(e) => e.stopPropagation()}>
      <div ref={sv} className="cp-sv" style={{ background: `hsl(${hsv[0]} 100% 50%)` }} onPointerDown={dragIn(sv, (x, y) => apply(hsvRef.current[0], x, 1 - y))}>
        <div className="cp-w" /><div className="cp-b" />
        <div className="cp-dot" style={{ left: hsv[1] * 100 + "%", top: (1 - hsv[2]) * 100 + "%", background: hsvToHex(...hsv) }} />
      </div>
      <div ref={hue} className="cp-hue" onPointerDown={dragIn(hue, (x) => apply(Math.min(359.9, x * 360), hsvRef.current[1], hsvRef.current[2]))}><div className="cp-hk" style={{ left: (hsv[0] / 360) * 100 + "%" }} /></div>
      <div className="cp-row">
        <span className="cp-now" style={{ background: hsvToHex(...hsv) }} />
        <input className="cp-hex" value={txt} onChange={(e) => { setTxt(e.target.value); const c = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(c)) pick(c.startsWith("#") ? c : "#" + c); }} />
        {Eye && <button type="button" className="mini" title="Pick a colour from the screen" onClick={async () => { try { const r = await new Eye().open(); pick(r.sRGBHex); } catch { /* cancelled */ } }}>💧</button>}
      </div>
      <div className="cp-sw">{[...recent, ...BASIC.filter((c) => !recent.includes(c))].slice(0, 20).map((c) => <button type="button" key={c} style={{ background: c }} title={c} onClick={() => pick(c)} />)}</div>
    </div>
  );
}
