// Duik (Angela) style on-screen controls for a Face Kit: head and eye joysticks, ▽ sliders for
// every expression and the 8 lip-sync mouths, each section with a ×1 / ×2 / ×5 range. A whole
// drag is one undo step; double-click resets; with Auto-key on, every move keys the playhead.
import { useRef, useState } from "react";
import type { FaceKitLayer, Project } from "../engine/types";
import { fastClone } from "../engine/clone";
import { setKey } from "../engine/keys";
import { setTrack, trackAt } from "../engine/tracks";
import { useStore } from "./store";
import { expressionNames } from "../facekit/ops";
import { mouthMap, SHAPES } from "../facekit/lipsync";

const store = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
let autoKey = store("tooner.autoKey", "1") !== "0";

function useLive(id: string) {
  const base = useRef<Project | null>(null);
  return {
    start() { base.current = useStore.getState().project; },
    set(vals: Record<string, number>) {
      const st = useStore.getState(), src = base.current || st.project, t = st.time;
      const temp = fastClone(src), L = temp.layers.find((l) => l.id === id) as FaceKitLayer | undefined;
      if (!L) return;
      for (const [k, v] of Object.entries(vals)) {
        if (autoKey) { L.trackAnim = { ...(L.trackAnim || {}), [k]: true }; L.tracks[k] = setKey(L.tracks[k] || [], t, v, "smooth"); }
        else setTrack(L as never, k, t, v);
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
function drag(e: React.PointerEvent, el: Element, live: ReturnType<typeof useLive>, onPos: (fx: number, fy: number) => void) {
  e.preventDefault(); e.stopPropagation();
  live.start();
  const r = el.getBoundingClientRect();
  const move = (ev: PointerEvent) => onPos(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)));
  move(e.nativeEvent);
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); live.end(); };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
}
const val = (L: FaceKitLayer, k: string, t: number) => trackAt(L as never, k, t);

// ▽ on a line, 0 … max (× the section's range)
function KSlider({ L, label, keys, max, w = 210 }: { L: FaceKitLayer; label: string; keys: string[]; max: number; w?: number }) {
  const t = useStore((s) => s.time);
  const live = useLive(L.id);
  const ref = useRef<SVGRectElement>(null);
  const v = val(L, keys[0], t), f = Math.max(0, Math.min(1, v / max));
  const H = 50, pad = 16, x = pad + f * (w - pad * 2);
  return (
    <div className="dctl" title={label + " · drag the ▽ · double-click to reset"}>
      <svg width={w} height={H} onDoubleClick={() => { live.start(); live.set(Object.fromEntries(keys.map((k) => [k, 0]))); live.end(); }}>
        <line x1={pad} y1={34} x2={w - pad} y2={34} className="dline" />
        <path d={`M${x - 12} 8 L${x + 12} 8 L${x} 31 Z`} className="dtri" />
        <rect ref={ref} x={pad} y={0} width={w - pad * 2} height={H} fill="transparent" style={{ cursor: "ew-resize" }}
          onPointerDown={(e) => drag(e, ref.current!, live, (fx) => live.set(Object.fromEntries(keys.map((k) => [k, Math.round(fx * max * 100) / 100]))))} />
      </svg>
      <div className="dlabel">{label} <span>{v.toFixed(2)}</span></div>
    </div>
  );
}
// a box with a dot: x / y drive two values (centre = 0)
function KJoy({ L, label, kx, ky, rx, ry, size = 108, extra }: { L: FaceKitLayer; label: string; kx: string; ky: string; rx: number; ry: number; size?: number; extra?: string[] }) {
  const t = useStore((s) => s.time);
  const live = useLive(L.id);
  const ref = useRef<HTMLDivElement>(null);
  const fx = 0.5 + Math.max(-1, Math.min(1, val(L, kx, t) / rx)) / 2, fy = 0.5 + Math.max(-1, Math.min(1, val(L, ky, t) / ry)) / 2;
  const set = (px: number, py: number) => { const o: Record<string, number> = { [kx]: Math.round((px * 2 - 1) * rx * 100) / 100, [ky]: Math.round((py * 2 - 1) * ry * 100) / 100 }; for (const k of extra || []) o[k] = o[k.endsWith("y") ? ky : kx]; live.set(o); };
  return (
    <div className="dctl joy" title={label + " · drag the dot · double-click to centre"}>
      <div ref={ref} className="dbox" style={{ width: size, height: size }} onDoubleClick={() => { live.start(); live.set({ [kx]: 0, [ky]: 0 }); live.end(); }} onPointerDown={(e) => drag(e, ref.current!, live, set)}>
        <div className="dcross" /><div className="ddot" style={{ left: fx * 100 + "%", top: fy * 100 + "%" }} />
      </div>
      <div className="dlabel">{label} <span>{val(L, kx, t).toFixed(0 + (rx <= 2 ? 2 : 0))}, {val(L, ky, t).toFixed(rx <= 2 ? 2 : 0)}</span></div>
    </div>
  );
}
// a section with its own ×1 / ×2 / ×5 range (Duik's "x1 x2")
function Section({ id, title, children }: { id: string; title: string; children: (m: number) => React.ReactNode }) {
  const [m, setM] = useState(() => Number(store("tooner.kb." + id, "1")) || 1);
  const [open, setOpen] = useState(() => store("tooner.kbo." + id, "1") !== "0");
  const pick = (n: number) => { setM(n); try { localStorage.setItem("tooner.kb." + id, String(n)); } catch { /* ignore */ } };
  return (
    <div className="kb-sec">
      <div className="kb-head"><button className="kb-twirl" onClick={() => { setOpen(!open); try { localStorage.setItem("tooner.kbo." + id, open ? "0" : "1"); } catch { /* ignore */ } }}>{open ? "▾" : "▸"} {title}</button>
        <span className="kb-mult">{[1, 2, 5].map((n) => <button key={n} className={m === n ? "on" : ""} onClick={() => pick(n)} title={"Range ×" + n}>×{n}</button>)}</span></div>
      {open && <div className="fb-row">{children(m)}</div>}
    </div>
  );
}

export function KitBoard({ L }: { L: FaceKitLayer }) {
  const [ak, setAk] = useState(autoKey);
  const eyes = L.parts.filter((p) => p.kind === "eye"), mouth = L.parts.find((p) => p.kind === "mouth");
  const rest = eyes[0]?.rest;
  // only the expressions in use (pick more from the icons in the Poses tab), so the board stays small
  const allX = expressionNames(L).filter((n) => n !== rest), usedX = allX.filter((n) => L.tracks["fk.x." + n]?.length);
  const exprs = usedX.length >= 3 ? usedX : [...usedX, ...allX.filter((n) => !usedX.includes(n))].slice(0, 3);
  const map = mouth ? mouthMap(L, mouth) : null;
  const mouths = map ? [...new Set(SHAPES.filter((sh) => sh !== "REST").map((sh) => map[sh]).filter((p) => p && p !== mouth!.rest))] : [];
  return (
    <div className="faceboard kitboard">
      <Section id="look" title="Head & eyes">{(m) => <>
        <KJoy L={L} label="Head" kx="fk.head.turn" ky="fk.head.nod" rx={45 * m} ry={25 * m} />
        <KJoy L={L} label="Eyes" kx="fk.look.x" ky="fk.look.y" rx={1 * m} ry={1 * m} />
        {eyes.length > 0 && <KSlider L={L} label="Blink" keys={eyes.map((e) => "fk." + e.id + ".close")} max={1} />}
      </>}</Section>
      {exprs.length > 0 && <Section id="expr" title="Expressions">{(m) => exprs.map((n) => <KSlider key={n} L={L} label={n} keys={["fk.x." + n]} max={m} />)}</Section>}
      {mouths.length > 0 && <Section id="lips" title="Mouth (lip sync shapes)">{(m) => mouths.map((n) => <KSlider key={n} L={L} label={n} keys={["fk.x." + n]} max={m} />)}</Section>}
      <label className="check fb-ak"><input type="checkbox" checked={ak} onChange={(e) => { autoKey = e.target.checked; setAk(autoKey); try { localStorage.setItem("tooner.autoKey", autoKey ? "1" : "0"); } catch { /* ignore */ } }} />Auto-key (every move sets a keyframe)</label>
    </div>
  );
}
// the board floating over the viewport while a face kit is selected
export function KitOverlay() {
  const L = useStore((s) => { const l = s.project.layers.find((q) => q.id === s.selection); return l && l.kind === "facekit" ? l : null; });
  const [open, setOpen] = useState(() => store("tooner.kitBoard", "1") !== "0");
  if (!L) return null;
  const tog = () => { setOpen(!open); try { localStorage.setItem("tooner.kitBoard", open ? "0" : "1"); } catch { /* ignore */ } };
  return (
    <div className={"faceoverlay" + (open ? "" : " shut")} onMouseDown={(e) => e.stopPropagation()}>
      <button className="fo-tog" onClick={tog} title="Show / hide the face controls">{open ? "▸ Controls" : "◂ Face controls"}</button>
      {open && <KitBoard L={L} />}
    </div>
  );
}
