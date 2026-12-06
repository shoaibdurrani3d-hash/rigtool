// V4 turn widget (TOONER2_FEATURE_PLAN.md section 9 "V4 plan"): the views of a character as dots, turn (columns) x up / level / down
// (rows). Click a dot = that view; drag between dots = the views in between (the turn and the up / down are continuous). The front half
// (Side L .. Front .. Side R) or the back half (Side R .. Back .. Side L). Dots: yellow = now, blue = has its own settings (editor step 6),
// grey = blends from its neighbours. Used by the Character Editor's step 6, the Object mode Turn card and the widget on the canvas;
// a head shows one row (its own turn).
import React, { useRef, useState } from "react";
import { create } from "zustand";
import { normView } from "../core/rig";

const FRONT: [number, string][] = [[-90, "Side L"], [-45, "¾ L"], [0, "Front"], [45, "¾ R"], [90, "Side R"]];
const BACK: [number, string][] = [[90, "Side R"], [135, "¾ back R"], [180, "Back"], [225, "¾ back L"], [270, "Side L"]];
const ROWS: [number, string][] = [[1, "Up"], [0, "Level"], [-1, "Down"]];
export const TURN_NAME: Record<number, string> = { 0: "Front", 45: "¾ R", 90: "Side R", 135: "¾ back R", 180: "Back", 225: "¾ back L", 270: "Side L", 315: "¾ L" };
export const ROW_NAME: Record<number, string> = { 1: "up", 0: "level", [-1]: "down" };
export const rowOf = (pitch: number) => (pitch >= 0.5 ? 1 : pitch <= -0.5 ? -1 : 0);
export const inBack = (v: number) => { const n = normView(v); return n > 90 + 1e-6 && n < 270 - 1e-6; };
// the same view nearest to the present angle (the turn is unlimited: 400 = 40 after a full turn; keys turn the short way)
export const nearTurn = (cur: number, v: number) => { const k = Math.round((cur - v) / 360 - 1e-9 * Math.sign(cur - v)); return v + 360 * k; };
export function TurnGrid({ view, pitch = 0, rows = 3, owned, onSet, onEnd, dotClass, className, w = 270, snap = false }: {
  view: number; pitch?: number; rows?: 1 | 3; owned?: Set<string>; snap?: boolean;      // snap: only the dots (the editor edits one view at a time)
  onSet: (view: number, pitch: number, label: string) => void; onEnd?: () => void; dotClass?: string; className?: string; w?: number;
}) {
  const [backSel, setBack] = useState<boolean | null>(null), back = backSel ?? inBack(view), cols = back ? BACK : FRONT, box = useRef<HTMLDivElement>(null);
  const rws = rows === 3 ? ROWS : [ROWS[1]], left = 46, right = 28, top = rows === 3 ? 14 : 16, gx = (w - left - right) / 4, gy = rows === 3 ? 34 : 0, h = top * 2 + gy * (rws.length - 1) + 16;
  const n = normView(view), t0 = cols[0][0], rel = (((n - t0) % 360) + 360) % 360, shown = rel <= 180 + 1e-6, mx = left + (rel / 45) * gx, my = top + (rows === 3 ? (1 - Math.max(-1, Math.min(1, pitch))) * gy : 0);
  const near = (c: number, r: number) => Math.abs((((n - c) % 360) + 540) % 360 - 180) < 22.5 && (rows === 1 || Math.abs(pitch - r) < 0.5);
  const at = (cx: number, cy: number): [number, number, string] => {
    const b = box.current!.getBoundingClientRect(); let fx = (cx - b.left - left) / gx, fy = rows === 3 ? (cy - b.top - top) / gy : 1;
    fx = Math.max(0, Math.min(4, fx)); fy = Math.max(0, Math.min(2, fy));
    const sx = Math.round(fx), sy = Math.round(fy); if (snap || Math.abs(fx - sx) < 0.22) fx = sx; if (snap || Math.abs(fy - sy) < 0.22) fy = sy;      // close to a dot: exactly that view
    const t = t0 + fx * 45, p = rows === 3 ? 1 - fy : 0, lab = Number.isInteger(fx) && Number.isInteger(fy) ? `${cols[fx][1]}${rows === 3 ? " · " + ROWS[fy][1].toLowerCase() : ""}` : `${Math.round(normView(t))}°${rows === 3 && p ? (p > 0 ? " up " : " down ") + Math.round(Math.abs(p) * 100) + "%" : ""}`;
    return [t, Math.round(p * 100) / 100, lab];
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const go = (ev: { clientX: number; clientY: number }) => { const [t, p, lab] = at(ev.clientX, ev.clientY); onSet(t, p, lab); };
    go(e); const mv = (ev: PointerEvent) => go(ev), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); onEnd?.(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  return <div className={"tg " + (className ?? "")} data-half={back ? "back" : "front"}>
    <div className="tg-box" ref={box} style={{ width: w, height: h }} onPointerDown={down}>
      <svg width={w} height={h} className="tg-lines">{rws.map((_, ri) => <line key={ri} x1={left} x2={left + 4 * gx} y1={top + ri * gy} y2={top + ri * gy} />)}{cols.map((_, ci) => (rows === 3 ? <line key={"c" + ci} x1={left + ci * gx} x2={left + ci * gx} y1={top} y2={top + 2 * gy} /> : null))}</svg>
      {rows === 3 ? rws.map(([, l], ri) => <span key={l} className="tg-row" style={{ top: top + ri * gy - 7 }}>{l}</span>) : null}
      {rws.map(([r]) => cols.map(([c, l], ci) => { const t = normView(c), key = `${t}:${r}`, on = near(c, r), own = owned?.has(key);
        return <button key={key} data-v={t} data-row={r} className={"tg-dot" + (r === 0 && dotClass ? " " + dotClass : "") + (on ? " on" : own ? " own" : "")} style={{ left: left + ci * gx - 9, top: top + (rows === 3 ? (1 - r) * gy : 0) - 9 }} title={`${l}${rows === 3 ? " · " + ROWS[1 - r][1].toLowerCase() : ""}${own ? " (has its own settings)" : ""}`} />; }))}
      {shown ? <i className="tg-now" style={{ left: mx - 5, top: my - 5 }} /> : null}
      <div className="tg-cols" style={{ top: top + gy * (rws.length - 1) + 12 }}>{cols.map(([c, l], ci) => <span key={c} style={{ left: left + ci * gx }}>{l}</span>)}</div>
    </div>
    <button className={"mini tg-back" + (back ? " on" : "")} title="Show the back half of the turn (Side R .. Back .. Side L)" onClick={() => setBack(!back)}>⟲ {back ? "Front half" : "Back half"}</button>
  </div>;
}

// the widget on the canvas (Object mode): modes/character.tsx hands its component over (the viewport draws it); shown or not (remembered)
const useTurnShow = create<{ on: boolean }>(() => ({ on: (() => { try { return localStorage.getItem("t2.turnWidget") !== "0"; } catch { return true; } })() }));
export const turnSlots = {
  canvas: null as null | ((p: { box: HTMLDivElement | null }) => React.ReactElement | null),
  extra: [] as ((p: { box: HTMLDivElement | null }) => React.ReactElement | null)[],      // more floating widgets on the canvas (V5.1: the 3D widget)
  shown: () => useTurnShow.getState().on,
  show: (on: boolean) => { useTurnShow.setState({ on }); try { localStorage.setItem("t2.turnWidget", on ? "1" : "0"); } catch { /* */ } },
  useShown: () => useTurnShow((q) => q.on),
};
