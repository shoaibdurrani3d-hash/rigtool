// Duik-style face controllers: ▽ sliders on a line and 2D joystick boxes with a
// dot. Drag them (a whole drag is one undo step); double-click resets. With
// Auto-key on, every change sets a keyframe at the playhead.
import { useRef, useState } from "react";
import type { FaceRigLayer, Project } from "../engine/types";
import { CTRL, cv } from "../facerig/controls";
import { fastClone } from "../engine/clone";
import { setKey } from "../engine/keys";
import { setTrack } from "../engine/tracks";
import { useStore } from "./store";

let autoKey = (() => { try { return localStorage.getItem("tooner.autoKey") !== "0"; } catch { return true; } })();

// change controls live while dragging, commit once at the end
function useLive(id: string) {
  const base = useRef<Project | null>(null);
  return {
    start() { base.current = useStore.getState().project; },
    set(vals: Record<string, number>) {
      const st = useStore.getState(), src = base.current || st.project, t = st.time;
      const temp = fastClone(src), L = temp.layers.find((l) => l.id === id) as FaceRigLayer | undefined;
      if (!L) return;
      for (const [k, raw] of Object.entries(vals)) {
        const c = CTRL[k], v = c ? Math.max(c.min, Math.min(c.max, raw)) : raw;
        if (autoKey) { L.trackAnim = { ...(L.trackAnim || {}), [k]: true }; L.tracks[k] = setKey(L.tracks[k] || [], t, v, c?.hold ? "hold" : "smooth"); }
        else setTrack(L, k, t, v);
      }
      useStore.setState({ project: temp });
    },
    end() {
      const b = base.current; base.current = null;
      if (!b) return;
      const fin = useStore.getState().project;
      if (fin === b) return;
      useStore.setState({ project: b });
      useStore.getState().commit((p) => { Object.assign(p, fastClone(fin)); });
    }
  };
}
function drag(e: React.PointerEvent, el: HTMLElement, live: ReturnType<typeof useLive>, onPos: (fx: number, fy: number) => void) {
  e.preventDefault();
  live.start();
  const r = el.getBoundingClientRect();
  const move = (ev: PointerEvent) => onPos(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)));
  move(e.nativeEvent);
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); live.end(); };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
}

// ▽ on a line. Bipolar sliders have a centre mark.
export function DSlider({ L, label, keys, w = 210 }: { L: FaceRigLayer; label: string; keys: string[]; w?: number }) {
  const t = useStore((s) => s.time);
  const live = useLive(L.id);
  const ref = useRef<SVGRectElement>(null);
  const c = CTRL[keys[0]];
  const v = cv(L, keys[0], t), f = (v - c.min) / (c.max - c.min || 1);
  const H = 54, pad = 16, x = pad + f * (w - pad * 2);
  const setF = (fx: number) => { const val = c.min + fx * (c.max - c.min); live.set(Object.fromEntries(keys.map((k) => [k, Math.round(val * 100) / 100]))); };
  return (
    <div className="dctl" title={label + " · drag the ▽ · double-click to reset"}>
      <svg width={w} height={H} onDoubleClick={() => { live.start(); live.set(Object.fromEntries(keys.map((k) => [k, CTRL[k].def]))); live.end(); }}>
        <line x1={pad} y1={36} x2={w - pad} y2={36} className="dline" />
        {c.min < 0 && <line x1={w / 2} y1={30} x2={w / 2} y2={42} className="dtick" />}
        <path d={`M${x - 13} 8 L${x + 13} 8 L${x} 33 Z`} className="dtri" />
        <rect ref={ref} x={pad} y={0} width={w - pad * 2} height={H} fill="transparent" style={{ cursor: "ew-resize" }}
          onPointerDown={(e) => drag(e, ref.current as unknown as HTMLElement, live, (fx) => setF(fx))} />
      </svg>
      <div className="dlabel">{label} <span>{v.toFixed(2)}</span></div>
    </div>
  );
}
// a box with a dot: x / y drive two controls (custom mapping for the mouth)
export function DJoy({ L, label, x, y, size = 118 }: { L: FaceRigLayer; label: string; x: { key: string; flip?: boolean }; y: { key: string; flip?: boolean } | "mouth"; size?: number }) {
  const t = useStore((s) => s.time);
  const live = useLive(L.id);
  const ref = useRef<HTMLDivElement>(null);
  const cx = CTRL[x.key], vx = cv(L, x.key, t);
  const fx = ((x.flip ? -vx : vx) - cx.min) / (cx.max - cx.min);
  let fy: number;
  if (y === "mouth") { const sm = cv(L, "mouth.smile", t), op = cv(L, "mouth.open", t); fy = sm > 0.001 ? 0.5 - sm * 0.5 : 0.5 + op * 0.5; }
  else { const cy = CTRL[y.key], vy = cv(L, y.key, t); fy = ((y.flip ? -vy : vy) - cy.min) / (cy.max - cy.min); }
  const setP = (px: number, py: number) => {
    const o: Record<string, number> = {};
    const val = cx.min + px * (cx.max - cx.min); o[x.key] = Math.round((x.flip ? -val : val) * 100) / 100;
    if (y === "mouth") { const d = py * 2 - 1; o["mouth.smile"] = d < 0 ? Math.round(-d * 100) / 100 : 0; o["mouth.open"] = d > 0 ? Math.round(d * 100) / 100 : 0; }
    else { const cy = CTRL[y.key], vy = cy.min + py * (cy.max - cy.min); o[y.key] = Math.round((y.flip ? -vy : vy) * 100) / 100; }
    live.set(o);
  };
  return (
    <div className="dctl joy" title={label + " · drag the dot · double-click to centre"}>
      <div ref={ref} className="dbox" style={{ width: size, height: size }}
        onDoubleClick={() => { live.start(); const o: Record<string, number> = { [x.key]: cx.def }; if (y === "mouth") { o["mouth.smile"] = 0; o["mouth.open"] = 0; } else o[y.key] = CTRL[y.key].def; live.set(o); live.end(); }}
        onPointerDown={(e) => drag(e, ref.current!, live, setP)}>
        <div className="ddot" style={{ left: fx * 100 + "%", top: fy * 100 + "%" }} />
      </div>
      <div className="dlabel">{label}</div>
    </div>
  );
}

// the controller board (viewport overlay or the Create tab)
export function FaceBoard({ L, full = false }: { L: FaceRigLayer; full?: boolean }) {
  const [ak, setAk] = useState(autoKey);
  const S = (label: string, ...keys: string[]) => <DSlider key={keys.join()} L={L} label={label} keys={keys} />;
  return (
    <div className={"faceboard" + (full ? " full" : "")}>
      <div className="fb-row joys">
        <DJoy L={L} label="Head" x={{ key: "head.turn" }} y={{ key: "head.nod" }} />
        <DJoy L={L} label="Eye" x={{ key: "look.x" }} y={{ key: "look.y" }} />
        <DJoy L={L} label="Mouth" x={{ key: "mouth.wide" }} y="mouth" />
      </div>
      <div className="fb-row">
        {S("Blink", "eyeL.blink", "eyeR.blink")}
        {S("Smile ↔ Frown", "mouth.smile")}
        {S("Brows", "browL.raise", "browR.raise")}
        {S("Angry", "pose.angry")}{S("Happy", "pose.happy")}{S("Sad", "pose.sad")}
        {S("Surprised", "pose.surprised")}{S("Confused", "pose.confused")}{S("Disgust", "pose.disgust")}
        {full && <>{S("Scared", "pose.scared")}{S("Sleepy", "pose.sleepy")}
          {S("Happy eyes", "eyeL.happy", "eyeR.happy")}{S("Squint", "eyeL.squint", "eyeR.squint")}{S("Wide eyes", "eyeL.wide", "eyeR.wide")}{S("Lid sad ↔ angry", "eyeL.lid", "eyeR.lid")}
          {S("Brow inner", "browL.inner", "browR.inner")}{S("Brow outer", "browL.outer", "browR.outer")}
          {S("Blink L", "eyeL.blink")}{S("Blink R", "eyeR.blink")}{S("Brow L", "browL.raise")}{S("Brow R", "browR.raise")}
          {S("Smirk", "mouth.skew")}{S("Teeth", "mouth.teeth")}{S("Tongue", "mouth.tongue")}{S("Pupil size", "pupil.size")}{S("Cheeks", "cheek.blush")}
          {S("Head tilt", "head.tilt")}</>}
      </div>
      <label className="check fb-ak"><input type="checkbox" checked={ak} onChange={(e) => { autoKey = e.target.checked; setAk(autoKey); try { localStorage.setItem("tooner.autoKey", autoKey ? "1" : "0"); } catch { /* ignore */ } }} />Auto-key (every move sets a keyframe)</label>
    </div>
  );
}
// floating board over the viewport for the selected face rig
export function FaceOverlay() {
  const L = useStore((s) => { const l = s.project.layers.find((q) => q.id === s.selection); return l && l.kind === "facerig" ? l : null; });
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("tooner.faceBoard") !== "0"; } catch { return true; } });
  if (!L) return null;
  const tog = () => { setOpen(!open); try { localStorage.setItem("tooner.faceBoard", open ? "0" : "1"); } catch { /* ignore */ } };
  return (
    <div className={"faceoverlay" + (open ? "" : " shut")} onMouseDown={(e) => e.stopPropagation()}>
      <button className="fo-tog" onClick={tog} title="Show / hide the face controllers">{open ? "▸ Controls" : "◂ Face controls"}</button>
      {open && <FaceBoard L={L} />}
    </div>
  );
}
