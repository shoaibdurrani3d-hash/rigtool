// Duik (Angela) style on-screen controls for a Face Kit: head and eye joysticks, ▽ sliders for
// every expression and the 8 lip-sync mouths, each section with a ×1 / ×2 / ×5 range. A whole
// drag is one undo step; double-click resets; with Auto-key on, every move keys the playhead.
import { useRef, useState } from "react";
import type { FaceKitLayer, FaceLayer, Key, Project } from "../engine/types";
import { mouthMap, SHAPES, type Shape } from "../facekit/lipsync";
import { setPose } from "../facekit/ops";
import { setFeature } from "../face/ops";
import { slotState } from "../face/face";
import { SHAPE_VIS, VIS_SHAPE } from "../face/lipsync";
import { fastClone } from "../engine/clone";
import { setKey } from "../engine/keys";
import { setTrack, trackAt } from "../engine/tracks";
import { useStore } from "./store";

const store = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
let autoKey = store("tooner.autoKey", "1") !== "0";

type Host = { id: string; tracks: Record<string, Key<number>[]>; trackAnim?: Record<string, boolean> };
function useLive(id: string) {
  const base = useRef<Project | null>(null);
  return {
    start() { base.current = useStore.getState().project; },
    set(vals: Record<string, number>) {
      const st = useStore.getState(), src = base.current || st.project, t = st.time;
      const temp = fastClone(src), L = temp.layers.find((l) => l.id === id) as unknown as Host | undefined;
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
const val = (L: Host, k: string, t: number) => trackAt(L as never, k, t);

// ▽ on a line, 0 … max (× the section's range)
function KSlider({ L, label, keys, max, w = 210 }: { L: Host; label: string; keys: string[]; max: number; w?: number }) {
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
function KJoy({ L, label, kx, ky, rx, ry, size = 108, extra }: { L: Host; label: string; kx: string; ky: string; rx: number; ry: number; size?: number; extra?: string[] }) {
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
function Section({ id, title, children, mult = true }: { id: string; title: string; children: (m: number) => React.ReactNode; mult?: boolean }) {
  const [m, setM] = useState(() => Number(store("tooner.kb." + id, "1")) || 1);
  const [open, setOpen] = useState(() => store("tooner.kbo." + id, "1") !== "0");
  const pick = (n: number) => { setM(n); try { localStorage.setItem("tooner.kb." + id, String(n)); } catch { /* ignore */ } };
  return (
    <div className="kb-sec">
      <div className="kb-head"><button className="kb-twirl" onClick={() => { setOpen(!open); try { localStorage.setItem("tooner.kbo." + id, open ? "0" : "1"); } catch { /* ignore */ } }}>{open ? "▾" : "▸"} {title}</button>
        {mult && <span className="kb-mult">{[1, 2, 5].map((n) => <button key={n} className={m === n ? "on" : ""} onClick={() => pick(n)} title={"Range ×" + n}>×{n}</button>)}</span>}</div>
      {open && <div className="fb-row">{children(m)}</div>}
    </div>
  );
}

// ---- the lip sync ball (8 mouths round a square, Rest in the middle): drag the ball, the
// nearest mouth is keyed at the playhead; the ball shows the mouth at the playhead
const PAD: Record<Shape, [number, number]> = { AEI: [0, 0], O: [0.5, 0], U: [1, 0], CDK: [0, 0.5], REST: [0.5, 0.5], E: [1, 0.5], MBP: [0, 1], FV: [0.5, 1], L: [1, 1] };
const PAD_LABEL: Record<Shape, string> = { AEI: "AEI", O: "O", U: "U W Q OO", CDK: "CDK", REST: "Rest", E: "E EE", MBP: "M B P", FV: "F V", L: "L TH" };
export function LipPad({ cur, onPick, size = 150 }: { cur: Shape | null; onPick: (sh: Shape, live: boolean) => void; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ball, setBall] = useState<[number, number] | null>(null);
  const near = (fx: number, fy: number) => SHAPES.reduce((b, sh) => (Math.hypot(PAD[sh][0] - fx, PAD[sh][1] - fy) < Math.hypot(PAD[b][0] - fx, PAD[b][1] - fy) ? sh : b), "REST" as Shape);
  const pos = ball || (cur ? PAD[cur] : PAD.REST);
  const m = 14, inner = size - m * 2;
  function down(e: React.PointerEvent) {
    e.preventDefault(); e.stopPropagation();
    const r = ref.current!.getBoundingClientRect();
    let last: Shape | null = null;
    const mv = (ev: PointerEvent | React.PointerEvent) => {
      const fx = Math.max(0, Math.min(1, (ev.clientX - r.left - m) / inner)), fy = Math.max(0, Math.min(1, (ev.clientY - r.top - m) / inner));
      setBall([fx, fy]);
      const sh = near(fx, fy);
      if (sh !== last) { onPick(sh, last !== null); last = sh; }
    };
    mv(e);
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setBall(null); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  }
  return (
    <div className="lippad-wrap">
      <div className="lippad-lbls" style={{ width: size + 64 }}>
        {SHAPES.map((sh) => <span key={sh} className={"lp-l" + (cur === sh ? " on" : "")} style={{ left: 32 + m + PAD[sh][0] * inner, top: sh === "REST" ? 26 + m + inner / 2 - 7 : PAD[sh][1] === 0 ? 0 : PAD[sh][1] === 1 ? size + 20 : 26 + m + inner / 2 - 7, transform: PAD[sh][1] === 0.5 && sh !== "REST" ? (PAD[sh][0] === 0 ? "translateX(-100%) translateX(-22px)" : "translateX(22px)") : "translateX(-50%)" }}>{PAD_LABEL[sh]}</span>)}
        <div ref={ref} className="lippad" style={{ width: size, height: size, left: 32, top: 18 }} onPointerDown={down} title="Lip sync: drag the ball to a mouth (keys it at the playhead)">
          <svg width={size} height={size}><g stroke="currentColor" strokeWidth="1" opacity="0.8">
            <line x1={m} y1={m} x2={size - m} y2={size - m} /><line x1={size - m} y1={m} x2={m} y2={size - m} />
            <line x1={size / 2} y1={m} x2={size / 2} y2={size - m} /><line x1={m} y1={size / 2} x2={size - m} y2={size / 2} /></g></svg>
          <div className="lp-ball" style={{ left: m + pos[0] * inner, top: m + pos[1] * inner }} />
        </div>
      </div>
    </div>
  );
}
function kitMouthNow(L: FaceKitLayer, t: number): Shape | null {
  const mouth = L.parts.find((p) => p.kind === "mouth");
  if (!mouth) return null;
  const v = (L.poseKeys[mouth.id] || []).filter((k) => k.t <= t + 1e-6).pop()?.v ?? mouth.rest;
  const map = mouthMap(L, mouth);
  return (SHAPES.find((sh) => map[sh] === v && sh !== "REST") || (map.REST === v ? "REST" : null)) as Shape | null;
}
// one undo step per drag of the ball
function usePadKey(id: string, write: (L: never, sh: Shape, t: number) => void) {
  const base = useRef<Project | null>(null);
  const timer = useRef(0);
  return (sh: Shape, cont: boolean) => {
    const st = useStore.getState();
    if (!cont || !base.current) base.current = st.project;
    const temp = fastClone(st.project), L = temp.layers.find((l) => l.id === id);
    if (!L) return;
    write(L as never, sh, st.time);
    useStore.setState({ project: temp });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {           // commit once the drag settles
      const b = base.current, fin = useStore.getState().project; base.current = null;
      if (!b || fin === b) return;
      useStore.setState({ project: b });
      useStore.getState().commit((p) => { Object.assign(p, fastClone(fin)); });
    }, 400);
  };
}
export function KitLipPad({ L }: { L: FaceKitLayer }) {
  const t = useStore((s) => s.time);
  const key = usePadKey(L.id, (K: FaceKitLayer, sh, tt) => { const mouth = K.parts.find((p) => p.kind === "mouth"); if (mouth) setPose(K, [mouth.id], mouthMap(K, mouth)[sh], tt, { ease: "smooth", frames: 2 }); });
  if (!L.parts.some((p) => p.kind === "mouth")) return null;
  return <LipPad cur={kitMouthNow(L, t)} onPick={key} />;
}
export function FaceLipPad({ F }: { F: FaceLayer }) {
  const t = useStore((s) => s.time), fps = useStore((s) => s.project.fps);
  const key = usePadKey(F.id, (G: FaceLayer, sh, tt) => setFeature(G, ["mouth"], SHAPE_VIS[sh], tt, { style: 3, dur: 2, amt: 0, cyc: 0 }));
  return <LipPad cur={VIS_SHAPE[slotState(F, "mouth", t, fps).cur] || null} onPick={key} />;
}
// the legacy face's on-screen board: eyes, head turn / tilt, lip sync ball
export function FaceBoard({ F }: { F: FaceLayer }) {
  return (
    <div className="faceboard kitboard">
      <Section id="flook" title="Head & eyes">{(m) => <>
        <KJoy L={F} label="Head (turn, tilt)" kx="turn" ky="tilt" rx={45 * m} ry={15 * m} />
        <KJoy L={F} label="Eyes" kx="pupilX" ky="pupilY" rx={1 * m} ry={1 * m} />
      </>}</Section>
      <Section id="flip" title="Lip sync" mult={false}>{() => <FaceLipPad F={F} />}</Section>
    </div>
  );
}
export function KitBoard({ L }: { L: FaceKitLayer }) {
  const [ak, setAk] = useState(autoKey);
  const eyes = L.parts.filter((p) => p.kind === "eye");
  return (
    <div className="faceboard kitboard">
      <Section id="look" title="Head & eyes">{(m) => <>
        <KJoy L={L} label="Head" kx="fk.head.turn" ky="fk.head.nod" rx={45 * m} ry={25 * m} />
        <KJoy L={L} label="Eyes" kx="fk.look.x" ky="fk.look.y" rx={1 * m} ry={1 * m} />
        {eyes.length > 0 && <KSlider L={L} label="Blink" keys={eyes.map((e) => "fk." + e.id + ".close")} max={1} />}
      </>}</Section>
      <Section id="lip" title="Lip sync" mult={false}>{() => <KitLipPad L={L} />}</Section>
      <label className="check fb-ak"><input type="checkbox" checked={ak} onChange={(e) => { autoKey = e.target.checked; setAk(autoKey); try { localStorage.setItem("tooner.autoKey", autoKey ? "1" : "0"); } catch { /* ignore */ } }} />Auto-key (every move sets a keyframe)</label>
    </div>
  );
}
// the board floating over the viewport while a face kit is selected
export function KitOverlay() {
  const L = useStore((s) => { const l = s.project.layers.find((q) => q.id === s.selection); return l && (l.kind === "facekit" || l.kind === "face") ? l : null; });
  const [open, setOpen] = useState(() => store("tooner.kitBoard", "1") !== "0");
  if (!L) return null;
  const tog = () => { setOpen(!open); try { localStorage.setItem("tooner.kitBoard", open ? "0" : "1"); } catch { /* ignore */ } };
  return (
    <div className={"faceoverlay" + (open ? "" : " shut")} onMouseDown={(e) => e.stopPropagation()}>
      <button className="fo-tog" onClick={tog} title="Show / hide the face controls">{open ? "▸ Controls" : "◂ Face controls"}</button>
      {open && (L.kind === "facekit" ? <KitBoard L={L} /> : <FaceBoard F={L} />)}
    </div>
  );
}
