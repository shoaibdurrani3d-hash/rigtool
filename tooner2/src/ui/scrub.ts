// Scrub sliders (owner round 7): every number field in the app is also a slider. Drag left / right on it to change the value
// (step x multiplier per pixel); a click without dragging types as before. The multiplier (x0.1 / x1 / x10 / x100) is picked in the
// status bar; Shift = x10 more, Alt = x0.1 more, while dragging or with the arrow keys. A whole drag is one undo step.
import { record } from "../core/history";
import { useApp } from "./store";

export const MULTS = [0.1, 1, 10, 100] as const;
const LS = "t2.scrubMult";
const load = (): number => { try { const v = Number(localStorage.getItem(LS)); return (MULTS as readonly number[]).includes(v) ? v : 1; } catch { return 1; } };
export const scrub = { mult: load(), listeners: new Set<() => void>() };
export function setMult(m: number) { scrub.mult = m; try { localStorage.setItem(LS, String(m)); } catch { /* storage off */ } scrub.listeners.forEach((f) => f()); }

const isNum = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === "number" && !t.disabled && !t.readOnly;
const decimals = (x: number) => { const s = String(x); const i = s.indexOf("."); return i < 0 ? 0 : Math.min(6, s.length - i - 1); };
// the amount one pixel (or one arrow press) changes a field by
function unit(el: HTMLInputElement, e: { shiftKey: boolean; altKey: boolean }): number {
  const st = parseFloat(el.step); const step = Number.isFinite(st) && st > 0 ? st : 1;
  return step * scrub.mult * (e.shiftKey ? 10 : 1) * (e.altKey ? 0.1 : 1);
}
function clampRound(el: HTMLInputElement, v: number, u: number): number {
  const lo = parseFloat(el.min), hi = parseFloat(el.max);
  if (Number.isFinite(lo)) v = Math.max(lo, v); if (Number.isFinite(hi)) v = Math.min(hi, v);
  const d = Math.max(decimals(u), decimals(parseFloat(el.step) || 1)); return +v.toFixed(d);
}
// write a value the way typing does, so React's onChange runs
const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
function put(el: HTMLInputElement, v: number) { if (String(v) === el.value) return; setter.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }

export function installScrub(): () => void {
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !isNum(e.target)) return;
    const el = e.target, x0 = e.clientX, v0 = parseFloat(el.value) || 0, s0 = useApp.getState(), base = s0.doc.scene, h0 = s0.history;
    let on = false, acc = 0, lastX = x0;
    const mv = (ev: PointerEvent) => {
      if (!on) { if (Math.abs(ev.clientX - x0) < 4) return; on = true; document.body.classList.add("t2-scrubbing"); el.blur(); }
      acc += (ev.clientX - lastX) * unit(el, ev); lastX = ev.clientX;      // the modifiers can change mid-drag
      put(el, clampRound(el, v0 + acc, unit(el, ev))); ev.preventDefault();
    };
    const up = () => {
      window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true);
      if (!on) return; document.body.classList.remove("t2-scrubbing");
      const s = useApp.getState();      // all the edits of the drag = one undo step
      if (s.doc.scene !== base && s.history !== h0) useApp.setState({ history: record(h0, base, "Scrub " + (el.closest("label")?.querySelector("span")?.textContent ?? el.title ?? "value")) });
    };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true);
  };
  // arrow keys step by the multiplier too (Shift x10, Alt x0.1)
  const key = (e: KeyboardEvent) => {
    if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || !isNum(e.target) || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); const el = e.target, u = unit(el, e); put(el, clampRound(el, (parseFloat(el.value) || 0) + (e.key === "ArrowUp" ? u : -u), u));
  };
  document.addEventListener("pointerdown", down, true); document.addEventListener("keydown", key, true);
  return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("keydown", key, true); };
}
