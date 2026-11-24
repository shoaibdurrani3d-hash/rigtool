import { LIGHT_LABEL } from "../engine/lighting";
import { fastClone } from "../engine/clone";
import { useEffect, useRef, useState } from "react";
import { SR } from "../core/sr";
import type { Animated, AudioLayer, CameraState, Clip, FaceKitLayer, Layer, ShapeLayer } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { scrubAudio } from "./audio";
import { faceMod } from "../face/loader";
import { CTRL } from "../facerig/controls";
import { ancestors, selectionState, treeRows, visibleRowFor } from "../engine/groups";
import { isTrackAnim, POSE_TRACKS, trackLabel } from "../engine/tracks";
import { PART } from "../engine/parts";
import { isAnimated, isAnimProp, keyLists, keyTimes, paintLists, PLACE_PROPS, usePanelStore, useStore, useTime, type KeyRef } from "./store";
import { EASE_LABEL } from "./controls";

const HEAD_W = 190;

function clipName(c: Clip) {
  if (c.kind === "anim") return SR.ANIMS[c.ref]?.n || (c.data as { n?: string })?.n || c.ref;
  return SR.POSES[c.ref]?.n || (c.data as { n?: string })?.n || "Pose";
}
const PROP_LABEL: Record<string, string> = { x: "Position X", y: "Position Y", z: "Position Z", ox: "Offset X", oy: "Offset Y", oz: "Offset Z", rx: "Rotate X", ry: "Rotate Y", rot: "Rotate Z", scale: "Scale", opacity: "Opacity" };
const PLACE_LABEL: Record<string, string> = { x: "Position X", z: "Depth Z", yaw: "Facing" };
const CAM_LABEL: Record<string, string> = { tx: "Target X", ty: "Target Y", tz: "Target Z", dist: "Distance", yaw: "Orbit", pitch: "Tilt", roll: "Roll", fov: "Field of view", shake: "Shake", shakeSpeed: "Shake speed" };

const KIT_PROP: Record<string, string> = { x: "X", y: "Y", rot: "Rotation", scale: "Scale", sx: "Scale X", sy: "Scale Y", op: "Opacity", close: "Upper lid close", "lid.rot": "Upper lid rotate", lower: "Lower lid raise", "lower.rot": "Lower lid rotate", lineTop: "Line above", lineBottom: "Line below", smooth: "Straight ↔ curve", curve: "Curve", peak: "Peak" };
const MARK: Record<string, string> = { markL: "Left mark", markR: "Right mark", markB: "Bottom mark" };
function kitLabel(L: FaceKitLayer, track: string): string {
  const part = (id: string) => L.parts.find((q) => q.id === id);
  if (track.startsWith("pose.")) return (part(track.slice(5))?.name || "Part") + " · pose";
  if (track.startsWith("path.")) { const [, pid, role] = track.split("."); const P = part(pid); return (P?.name || pid) + " · " + (P?.layers.find((q) => q.role === role)?.name || role) + " path"; }
  const seg = track.split(".");
  if (seg[1] === "look") return "Look " + (seg[2] || "").toUpperCase();
  if (seg[1] === "x") return "Expression · " + seg.slice(2).join(".");
  if (seg[1] === "feat") return ({ eye: "Eyes", brow: "Brows", mouth: "Mouth", nose: "Nose" } as Record<string, string>)[seg[2]] + " · " + ({ scale: "Size", spread: "Spacing", y: "Height" } as Record<string, string>)[seg[3]];
  if (seg[1] === "head") return seg[2] === "nod" ? "Head nod" : "Head turn";
  const P = part(seg[1]), pn = P?.name || seg[1], rest = seg.slice(2).join(".");
  if (KIT_PROP[rest]) return pn + " · " + KIT_PROP[rest];
  if (MARK[seg[2]]) return pn + " · " + MARK[seg[2]] + " " + (KIT_PROP[seg[3]] || seg[3]);
  const ly = P?.layers.find((q) => q.id === seg[2] || q.role === seg[2]);
  return pn + " · " + (ly?.name || seg[2]) + " " + (KIT_PROP[seg[3]] || seg[3] || "");
}
// the layers in timeline order: anything sitting on a character (a face) right under it
function grouped(layers: Layer[]): { l: Layer; child: boolean }[] {
  const host = (l: Layer) => (l as { attach?: { layer: string } | null }).attach?.layer;
  const ids = new Set(layers.map((l) => l.id));
  const isChild = (l: Layer) => { const h = host(l); return !!h && ids.has(h) && (l.kind === "face" || l.kind === "facerig" || l.kind === "facekit"); };
  const out: { l: Layer; child: boolean }[] = [];
  for (const l of layers) {
    if (isChild(l)) continue;
    out.push({ l, child: false });
    for (const c of layers) if (isChild(c) && host(c) === l.id) out.push({ l: c, child: true });
  }
  return out;
}
// sub-rows shown when a layer is twirled open
function layerRows(l: Animated, selPart: string | null): string[] {
  const rows: string[] = [];
  for (const k of PLACE_PROPS) if (isAnimProp(l, k)) rows.push("pos." + k);
  const want = new Set<string>();
  for (const k of Object.keys(l.tracks || {})) if ((l.tracks![k] || []).length && (isTrackAnim(l, k) || (l.tracks![k][0]?.v || 0) !== 0)) want.add(k);
  if (selPart?.startsWith("bone:")) for (const q of ["rot.", "rx.", "ry.", "mx.", "my.", "mz."]) want.add(q + selPart.slice(5));
  if (selPart && PART[selPart]) { const d = PART[selPart]; want.add(d.track); if (d.id === "hips") { want.add("x"); want.add("lift"); } }
  const order = [...POSE_TRACKS] as string[];
  rows.push(...[...want].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)).map((k) => "t:" + k));
  return rows;
}

export default function Timeline() {
  const s = usePanelStore();
  const p = s.project;
  const dur = s.totalDuration();
  const [pps, setPps] = useState(90);                 // pixels per second (zoom)
  const [frames, setFrames] = useState(true);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const width = Math.max(800, (dur + 2) * pps);
  const area = useRef<HTMLDivElement>(null);
  // 14K: selecting something (in the viewport, the Outliner...) scrolls the timeline to its row (to its folded group when it sits inside one)
  const selId = s.selection;
  useEffect(() => {
    if (!selId || selId === "__camera" || !area.current) return;
    const row = area.current.querySelector<HTMLElement>('[data-lid="' + visibleRowFor(useStore.getState().project, selId) + '"]');
    const a = area.current;
    if (row) { const r = row.getBoundingClientRect(), b = a.getBoundingClientRect(); if (r.top < b.top + 30) a.scrollTop -= b.top + 30 - r.top; else if (r.bottom > b.bottom) a.scrollTop += r.bottom - b.bottom; }   // vertical only: the playhead position stays
  }, [selId]);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drag = useRef<{ kind: "move" | "trim" | "trimL" | "scrub" | "key" | "box" | "wa"; id?: string; x0: number; y0?: number; v0: number; v1?: number; v2?: number; base?: typeof p; refs?: KeyRef[]; moved?: boolean; add?: boolean; edge?: "in" | "out" | "both"; anchor?: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [rowH, setRowH] = useState<Record<string, number>>({});        // stretched rows (value curves)
  const [onionUi, setOnionUi] = useState(false);
  function rowResize(e: React.MouseEvent, key: string) {
    e.preventDefault(); e.stopPropagation();
    const y0 = e.clientY, h0 = rowH[key] || 22;
    const mv = (ev: MouseEvent) => setRowH((r) => ({ ...r, [key]: Math.max(22, Math.min(240, h0 + ev.clientY - y0)) }));
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  }
  // every drag follows the mouse anywhere on screen until release (like After Effects)
  const handlers = useRef<{ move: (e: MouseEvent) => void; up: () => void }>({ move: () => {}, up: () => {} });
  function capture() {
    const mv = (e: MouseEvent) => handlers.current.move(e);
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); handlers.current.up(); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  }
  const fps = p.fps;
  const snap = (v: number) => Math.round(v * fps) / fps;

  const timeAt = (clientX: number) => {
    const r = area.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + area.current!.scrollLeft - HEAD_W) / pps);
  };
  function scrubDown(e: React.MouseEvent) { e.preventDefault(); drag.current = { kind: "scrub", x0: 0, v0: 0 }; s.setTime(snap(timeAt(e.clientX))); capture(); }
  function clipDown(e: React.MouseEvent, L: Animated, c: Clip, trim: "" | "R" | "L") {
    e.stopPropagation();
    s.select(L.id); s.selectClip(c.id);
    drag.current = trim === "L" ? { kind: "trimL", id: c.id, x0: e.clientX, v0: c.start, v1: c.dur, v2: c.offset || 0, base: useStore.getState().project }
      : { kind: trim ? "trim" : "move", id: c.id, x0: e.clientX, v0: trim ? c.dur : c.start, base: useStore.getState().project };
    capture();
  }
  function exprDown(e: React.MouseEvent, layer: string, xid: string, t0: number) {
    e.stopPropagation();
    s.select(layer); s.selectClip("expr:" + layer + ":" + xid);
    drag.current = { kind: "move", id: "ex:" + layer + ":" + xid, x0: e.clientX, v0: t0, base: useStore.getState().project };
    capture();
  }
  function fxDown(e: React.MouseEvent, layer: string, xid: string, t0: number, t1: number, trim: "" | "R" | "L") {
    e.stopPropagation();
    s.select(layer); s.selectClip("fx:" + layer + ":" + xid);
    drag.current = { kind: trim === "L" ? "trimL" : trim === "R" ? "trim" : "move", id: "fx:" + layer + ":" + xid, x0: e.clientX, v0: t0, v1: t1, base: useStore.getState().project };
    capture();
  }
  function audioDown(e: React.MouseEvent, l: AudioLayer, trim: "" | "R" | "L") {
    e.stopPropagation();
    s.select(l.id);
    drag.current = trim === "L" ? { kind: "trimL", id: l.id, x0: e.clientX, v0: l.start, v1: l.dur, v2: l.offset, base: useStore.getState().project }
      : { kind: trim ? "trim" : "move", id: l.id, x0: e.clientX, v0: trim ? l.dur : l.start, base: useStore.getState().project };
    capture();
  }
  // work area bar: drag its ends or the whole bar
  function waDown(e: React.MouseEvent, edge: "in" | "out" | "both") {
    e.stopPropagation();
    const wa = p.workArea || { in: 0, out: dur };
    drag.current = { kind: "wa", x0: e.clientX, v0: wa.in, v1: wa.out, edge, base: useStore.getState().project };
    capture();
  }
  // keyframe diamonds: click selects (Shift adds), drag moves every selected key
  function keyDown(e: React.MouseEvent, refs: KeyRef[]) {
    e.stopPropagation();
    const st = useStore.getState();
    const same = (a: KeyRef, b: KeyRef) => a.owner === b.owner && a.track === b.track && Math.abs(a.t - b.t) < 1e-3;
    let sel = st.selKeys;
    const already = refs.every((r) => sel.some((q) => same(q, r)));
    if (e.shiftKey) sel = already ? sel.filter((q) => !refs.some((r) => same(q, r))) : [...sel, ...refs.filter((r) => !sel.some((q) => same(q, r)))];
    else if (!already) sel = refs;
    st.setSelKeys(sel);
    if (refs[0].owner !== "camera" && st.selection !== refs[0].owner) useStore.setState({ selection: refs[0].owner });
    if (!e.shiftKey) st.setTime(refs[0].t);
    // Alt+drag: duplicate the selected keys (the copies stay, the dragged ones move)
    let base = st.project;
    if (e.altKey) {
      base = fastClone(st.project);
      for (const r of sel) for (const list of keyLists(base, r.owner, r.track)) {
        const k = list.find((q) => Math.abs(q.t - r.t) < 1e-3 && !(q as { _m?: boolean })._m);
        if (k) { const c = fastClone(k) as typeof k & { _m?: boolean; src?: string }; c._m = true; delete c.src; list.splice(list.indexOf(k), 0, c); }
      }
    }
    // Ctrl+drag (like After Effects' Alt+drag): stretch the selected keys' timing about the far end
    let anchor: number | undefined;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && sel.length > 1) {
      const ts = sel.map((q) => q.t), lo = Math.min(...ts), hi = Math.max(...ts);
      anchor = Math.abs(refs[0].t - lo) < 1e-3 ? hi : lo;
    }
    drag.current = { kind: "key", x0: e.clientX, v0: refs[0].t, base, refs: sel, add: e.altKey, anchor };
    capture();
  }
  function areaDown(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest(".clip,.kf,.tl-head,.tl-ruler")) return;
    if (!e.shiftKey) s.selectKey(null);
    const r = area.current!.getBoundingClientRect();
    drag.current = { kind: "box", x0: e.clientX - r.left, y0: e.clientY - r.top, v0: 0, add: e.shiftKey };
    capture();
  }
  function onMove(e: { clientX: number; clientY: number }) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "scrub") { const t = snap(timeAt(e.clientX)); s.setTime(t); void scrubAudio(useStore.getState().project, t); return; }
    if (d.kind === "box") {
      const r = area.current!.getBoundingClientRect();
      const x1 = e.clientX - r.left, y1 = e.clientY - r.top;
      if (Math.hypot(x1 - d.x0, y1 - d.y0!) > 3) setBox({ x0: d.x0, y0: d.y0!, x1, y1 });
      return;
    }
    const dt = (e.clientX - d.x0) / pps;
    if (d.kind === "key") {
      const shift = snap(d.v0 + dt) - d.v0;
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
      d.moved = true;
      if (d.anchor !== undefined && Math.abs(d.v0 - d.anchor) > 1e-3) {
        const A = d.anchor, k = Math.max(0.02, (snap(d.v0 + dt) - A) / (d.v0 - A));
        s.retimeSel((t) => Math.round((A + (t - A) * k) * fps * 1000) / (fps * 1000), d.base!, d.refs!);
        useStore.setState({ time: Math.max(0, A + (d.v0 - A) * k) });
        return;
      }
      s.moveSel(shift, d.base!, d.refs!);
      useStore.setState({ time: Math.max(0, d.v0 + shift) });
      return;
    }
    const temp = fastClone(useStore.getState().project);
    if (d.kind === "wa") {
      const span = d.v1! - d.v0;
      let a = d.v0, b = d.v1!;
      if (d.edge === "in") a = Math.max(0, Math.min(b - 1 / fps, snap(d.v0 + dt)));
      else if (d.edge === "out") b = Math.max(a + 1 / fps, snap(d.v1! + dt));
      else { a = Math.max(0, snap(d.v0 + dt)); b = a + span; }
      temp.workArea = { in: a, out: b };
      useStore.setState({ project: temp });
      return;
    }
    if (d.id?.startsWith("et:")) {
      // a face block's end: its last keys move
      const [, lid, xid] = d.id.split(":");
      const L = temp.layers.find((q) => q.id === lid), FM = faceMod(), B = d.base?.layers.find((q) => q.id === lid);
      if (L && B && FM && B.kind === "facekit") { const i = temp.layers.indexOf(L), copy = fastClone(B); FM.kitTrimExpr(copy, xid, snap(d.v0 + dt), fps); temp.layers[i] = copy; }
      useStore.setState({ project: temp });
      return;
    }
    if (d.id?.startsWith("ex:")) {
      // an expression block: everything it added slides together (from the drag start)
      const [, lid, xid] = d.id.split(":");
      const L = temp.layers.find((q) => q.id === lid), FM = faceMod();
      const B = d.base?.layers.find((q) => q.id === lid);
      if (L && B && FM && ((L.kind === "face" && B.kind === "face") || (L.kind === "facerig" && B.kind === "facerig") || (L.kind === "facekit" && B.kind === "facekit"))) {
        const n = Math.max(0, snap(d.v0 + dt));
        const i = temp.layers.indexOf(L), copy = fastClone(B);
        if (copy.kind === "face") FM.moveExpr(copy, xid, n - d.v0); else if (copy.kind === "facerig") FM.rigMoveExpr(copy, xid, n - d.v0); else if (copy.kind === "facekit") FM.kitMoveExpr(copy, xid, n - d.v0);
        temp.layers[i] = copy;
      }
      useStore.setState({ project: temp });
      return;
    }
    if (d.id?.startsWith("fx:")) {
      const [, lid, xid] = d.id.split(":");
      const L = temp.layers.find((q) => q.id === lid);
      const x = L && (L.kind === "face" || L.kind === "facerig") ? L.extras.find((q) => q.id === xid) : null;
      if (x) {
        if (d.kind === "move") { const n = Math.max(0, snap(d.v0 + dt)); x.t1 = n + (d.v1! - d.v0); x.t0 = n; }
        else if (d.kind === "trimL") x.t0 = Math.max(0, Math.min(d.v1! - 1 / fps, snap(d.v0 + dt)));
        else x.t1 = Math.max(x.t0 + 1 / fps, snap(d.v1! + dt));
      }
      useStore.setState({ project: temp });
      return;
    }
    for (const l of temp.layers) if (l.kind === "audio" && l.id === d.id) {
      if (d.kind === "move") l.start = Math.max(0, snap(d.v0 + dt));
      else if (d.kind === "trimL") { const sh = Math.max(-d.v2!, Math.min(d.v1! - 1 / fps, snap(dt)), -d.v0); l.start = d.v0 + sh; l.dur = d.v1! - sh; l.offset = Math.max(0, d.v2! + sh); }
      else l.dur = Math.max(1 / fps, Math.min(l.srcDur - l.offset, snap(d.v0 + dt)));
    }
    for (const l of temp.layers) if (isAnimated(l)) for (const c of l.clips) if (c.id === d.id) {
      if (d.kind === "move") c.start = Math.max(0, snap(d.v0 + dt));
      else if (d.kind === "trimL") {
        // left trim: later in-point, same end
        const sh = Math.max(-d.v2!, Math.min(d.v1! - 1 / fps, snap(dt)), -d.v0);
        c.start = d.v0 + sh; c.dur = d.v1! - sh; c.offset = Math.max(0, d.v2! + sh);
      } else c.dur = Math.max(1 / fps, snap(d.v0 + dt));
    }
    useStore.setState({ project: temp });
  }
  handlers.current = { move: onMove, up: onUp };
  function onUp() {
    const d = drag.current;
    drag.current = null;
    if (d && d.kind === "box") {
      if (box) {
        const r = area.current!.getBoundingClientRect();
        const bx0 = Math.min(box.x0, box.x1) + r.left, bx1 = Math.max(box.x0, box.x1) + r.left, by0 = Math.min(box.y0, box.y1) + r.top, by1 = Math.max(box.y0, box.y1) + r.top;
        const refs: KeyRef[] = [];
        area.current!.querySelectorAll<HTMLElement>("[data-kref]").forEach((el) => {
          const b = el.getBoundingClientRect(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
          if (cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1) refs.push(...(JSON.parse(el.dataset.kref!) as KeyRef[]));
        });
        const cur = d.add ? useStore.getState().selKeys : [];
        s.setSelKeys([...cur, ...refs]);
      }
      setBox(null);
      return;
    }
    if (!d || d.kind === "scrub" || !d.base) return;
    if (d.kind === "key" && d.add && !d.moved) return;              // Alt+click without a drag: nothing to copy
    const final = useStore.getState().project;
    if (final === d.base) return;
    useStore.setState({ project: d.base });
    useStore.getState().commit((q) => { Object.assign(q, fastClone(final)); });
  }
  // Ctrl+wheel zooms around the mouse (native listener: React wheel events are passive)
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  useEffect(() => {
    const el = area.current!;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), cur = ppsRef.current;
      const tm = Math.max(0, (e.clientX - r.left + el.scrollLeft - HEAD_W) / cur);
      const n = Math.max(20, Math.min(900, cur * (e.deltaY > 0 ? 1 / 1.2 : 1.2)));
      setPps(n);
      requestAnimationFrame(() => { el.scrollLeft = Math.max(0, tm * n + HEAD_W - (e.clientX - r.left)); });
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // ruler ticks: frames or seconds, spaced so labels never overlap
  const ticks: { t: number; label: string; major: boolean }[] = [];
  if (frames) {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((f) => (f / fps) * pps >= 46) || 600;
    for (let f = 0; f <= (dur + 1) * fps; f += step) ticks.push({ t: f / fps, label: String(f), major: f % fps === 0 });
  } else {
    const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30].find((q) => q * pps >= 46) || 60;
    for (let t = 0; t <= dur + 1 + 1e-9; t += step) ticks.push({ t, label: (Math.round(t * 100) / 100) + "s", major: Math.abs(t - Math.round(t)) < 1e-6 });
  }
  const fmt = (t: number) => { const f = Math.round(t * fps); return frames ? "f " + f : Math.floor(f / fps) + ":" + String(f % fps).padStart(2, "0"); };
  const isSel = (r: KeyRef) => s.selKeys.some((q) => q.owner === r.owner && q.track === r.track && Math.abs(q.t - r.t) < 1e-3);
  // the key itself (value + style) for shapes and tooltips
  const keyOf = (r: KeyRef) => { for (const l of keyLists(p, r.owner, r.track)) for (const k of l) if (Math.abs(k.t - r.t) < 1e-3) return k; return null; };
  const diamond = (refs: KeyRef[], t: number, extra: string, title: string) => {
    const k = refs[0] ? keyOf(refs[0]) : null;
    const ease = k?.ease || "smooth";
    const now = Math.abs(t - s.time) < 0.5 / fps;
    const tip = title + " · frame " + Math.round(t * fps) + " · " + EASE_LABEL[ease] + (k && typeof (k.v as unknown) === "string" ? " · " + String(k.v) : "") + (k && typeof k.v === "number" && refs.length === 1 && refs[0].track ? " · value " + Math.round(k.v * 100) / 100 : refs.length > 1 ? " · " + refs.length + " keys" : "");
    return (
      <div key={extra + t} data-kref={JSON.stringify(refs)} className={"kf " + extra + " e-" + ease + (refs.length && refs.every(isSel) ? " sel" : "") + (now ? " now" : "")} style={{ left: HEAD_W + t * pps - 5 }}
        onMouseDown={(e) => keyDown(e, refs)} title={tip} />
    );
  };
  // summary diamonds select every key of the owner at that time
  const summary = (owner: string, rows: string[], cls: string) => {
    const times = keyTimes(p, owner);
    // which rows have a key at each time (one pass per row, not per time)
    const at = new Map<number, string[]>(), slot = (x: number) => Math.round(x * 1000);
    for (const tr of rows) for (const x of keyTimes(p, owner, tr)) { const k = slot(x); for (const kk of [k - 1, k, k + 1]) { const l = at.get(kk); if (l) { if (!l.includes(tr)) l.push(tr); } else at.set(kk, [tr]); } }
    return times.map((t) => {
      const refs: KeyRef[] = (at.get(slot(t)) || []).map((track) => ({ owner, track, t }));
      return diamond(refs.length ? refs : [{ owner, t }], t, cls, "Keyframe");
    });
  };
  const camRows = (Object.keys(p.camera.keys) as (keyof CameraState)[]).filter((k) => p.camera.keys[k]?.length).map((k) => "cam." + k);

  // rows of the face part selected on the canvas light up
  function kitRowHl(L: Layer | null, track: string): boolean {
    const ks = s.kitSel;
    if (!ks || !L || L.kind !== "facekit" || L.id !== ks.layer) return false;
    const sels = [ks, ...s.kitMulti];
    return sels.some((q) => {
      const ly = q.role ? L.parts.find((p) => p.id === q.part)?.layers.find((x) => x.role === q.role) : undefined;
      if (ly) return track.startsWith("fk." + q.part + "." + ly.id + ".") || track === "path." + q.part + "." + q.role;
      return track.startsWith("fk." + q.part + ".") || track === "pose." + q.part || track.startsWith("path." + q.part + ".");
    });
  }
  function trackRow(L: Layer | null, owner: string, row: string) {
    const track = row.startsWith("t:") ? row.slice(2) : row;
    const boneName = L?.kind === "rig" && L.skeleton && /^(rot|len)\./.test(track) ? L.skeleton.bones.find((b) => b.id === track.slice(4))?.name : null;
    const label = L?.kind === "facekit" ? kitLabel(L, track) : track.startsWith("face.") ? FACE_LABEL[track.slice(5)] : boneName ? (track.startsWith("rot.") ? "↻ " : "↔ ") + boneName : row.startsWith("cam.") ? CAM_LABEL[row.slice(4)] : track.startsWith("paint.") ? (track === "paint.head" ? "Head colour" : track === "paint.body" ? "Body colour" : "Fill " + (Number(track.slice(6)) + 1) + " colour") : L?.kind === "prop" ? PROP_LABEL[track] || track : (L?.kind === "shape" || L?.kind === "group") ? (track.startsWith("shape.") ? "Shape key · " + ((L as ShapeLayer).shapeKeys?.find((q) => "shape." + q.id === track)?.name || "?") : track === "depth" ? "Parallax depth" : PROP_LABEL[track] || track) : L?.kind === "light" ? LIGHT_LABEL[track] || track : L?.kind === "facerig" ? (CTRL[track] ? CTRL[track].group + " · " + CTRL[track].label : track.startsWith("part.") ? (L.parts.find((q) => q.id === track.split(".")[1])?.name || "part") + " · " + ({ op: "Opacity", x: "X", y: "Y", s: "Scale", r: "Rotation" } as Record<string, string>)[track.split(".")[2]] : track) : row.startsWith("t:") ? trackLabel(track) : PLACE_LABEL[row.slice(4)];
    const A = L as Animated | null;
    const kitRow = track.startsWith("pose.") || track.startsWith("path.");
    const on = row.startsWith("cam.") || track.startsWith("paint.") || track.startsWith("face.") || kitRow ? true : row.startsWith("t:") ? !!A && isTrackAnim(A, track) : !!A && isAnimProp(A, row.slice(4) as never);
    const toggle = () => {
      if (track.startsWith("face.") || kitRow) return;
      if (track.startsWith("paint.")) s.paintKeyOp(owner, track, "off");
      else if (row.startsWith("cam.")) s.toggleCamAnim(row.slice(4) as keyof CameraState);
      else if (row.startsWith("t:")) s.toggleTrackAnim(owner, track);
      else s.toggleAnim(owner, row.slice(4) as never);
    };
    const addKey = () => {
      if (L?.kind === "facekit" && track.startsWith("pose.")) {
        // hold the pose showing now (or remove the key at the playhead)
        const pid = track.slice(5), list = L.poseKeys[pid] || [], here = list.find((k) => Math.abs(k.t - s.time) < 0.5 / fps);
        s.updateLayer(owner, (x) => {
          const K = x as FaceKitLayer, P = K.parts.find((q) => q.id === pid);
          if (!P) return;
          if (here) { K.poseKeys[pid] = list.filter((k) => k !== here).map((k) => ({ ...k })); return; }
          const prev = list.filter((k) => k.t <= s.time).pop();
          K.poseKeys[pid] = [...list, { t: s.time, v: prev ? prev.v : P.rest, ease: "hold" as const, frames: 0 }].sort((a, b) => a.t - b.t);
        });
        return;
      }
      if (track.startsWith("path.")) { const k = keyTimes(p, owner, track).find((q) => Math.abs(q - s.time) < 0.5 / fps); if (k !== undefined) s.deleteKeysAt(owner, k, track); return; }
      if (track.startsWith("face.")) { s.updateLayer(owner, (x) => { const FM = faceMod(); if (FM && x.kind === "face") { const { slotState, setFeature } = FM; const sl = track.slice(5) as keyof typeof x.feat; const cur = slotState(x, sl, s.time, p.fps).cur; setFeature(x, [sl], cur, s.time, { style: 5, dur: 1, amt: 0, cyc: 0 }); } }); return; }
      if (track.startsWith("paint.")) s.paintKeyOp(owner, track, "key");
      else if (row.startsWith("cam.")) s.toggleCamKeyAt(row.slice(4) as keyof CameraState);
      else if (row.startsWith("t:")) s.toggleTrackKeyAt(owner, track);
      else s.toggleKeyAt(owner, row.slice(4) as never);
    };
    const hk = owner + "|" + row, h = rowH[hk] || 22;
    const lists = keyLists(p, owner, track);
    const poseNames = track.startsWith("pose.") && lists[0] ? (lists[0] as unknown as { t: number; v: string }[]) : null;
    return (
      <div key={owner + row} className={"tl-track sub" + (h > 22 ? " tall" : "") + (kitRowHl(L, track) ? " hl" : "")} style={{ height: h }}>
        <div className="tl-head sub">
          <button className={"watch" + (on ? " on" : "")} onClick={toggle} title={kitRow ? "Keys made by the face panel / canvas" : "Stopwatch: animate this property"} disabled={kitRow}>⏱</button>
          <span className="nm" title={label}>{label}</span>
          <button className="key mini" onClick={addKey} title={track.startsWith("path.") ? "Remove the path keyframe at the playhead (drag points on the canvas to add)" : "Add / remove a keyframe at the playhead (keeps the current value)"}>◆</button>
          <div className="row-grip" onMouseDown={(e) => rowResize(e, hk)} onDoubleClick={() => setRowH((r) => ({ ...r, [hk]: h > 22 ? 22 : 90 }))} title="Drag down to stretch the row and see its values (double-click toggles)" />
        </div>
        {poseNames && poseNames.map((k) => <span key={"pn" + k.t} className="pose-name" style={{ left: HEAD_W + k.t * pps + 8 }}>{k.v}</span>)}
        {h > 30 && !poseNames && lists[0] && <Curve list={lists[0]} h={h} pps={pps} dur={dur} fps={fps} />}
        {keyTimes(p, owner, track).map((t) => diamond([{ owner, track, t }], t, "sub", label))}
      </div>
    );
  }

  return (
    <div className="timeline panel" onClick={() => menu && setMenu(null)} onDragStart={(e) => e.preventDefault()}>
      <div className="tl-bar">
        <button onClick={() => s.setTime(0)} title="Go to start (Home)">⏮</button>
        <button className="play" onClick={() => s.setPlaying(!s.playing)} title="Play / pause (Space)">{s.playing ? "⏸" : "▶"}</button>
        <TimeCode fmt={fmt} dur={dur} />
        <button className={frames ? "on mini" : "mini"} onClick={() => setFrames(!frames)} title="Show frames or seconds">{frames ? "frames" : "seconds"}</button>
        <button className={"mini chain-btn" + (s.motionChain ? " on" : "")} onClick={() => s.setMotionChain(!s.motionChain)} title="Motion chain: a chain along the path the selected character's hands, feet and head (or the selected part) travel around the playhead · arrows show the direction · a curved arrow shows which way a part turns">⛓ Chain</button>
        {s.solo.length > 0 && <button className="mini solo-off on" onClick={() => s.clearSolo()} title="Solo off for all: show every layer again">Solo off ({s.solo.length})</button>}
        <span className="onion-wrap">
          <button className={"mini" + (s.onion.on ? " on" : "")} onClick={() => s.setOnion({ on: !s.onion.on })} title="Onion skin: the selected layer a few frames before (red) and after (green)">🧅 Onion</button>
          <button className="mini" onClick={() => setOnionUi(!onionUi)} title="Onion skin settings">▾</button>
          {onionUi && (
            <div className="onion-pop" onMouseLeave={() => setOnionUi(false)}>
              <label>Before <input type="number" className="num tiny" min={0} max={8} value={s.onion.before} onChange={(e) => s.setOnion({ before: Math.max(0, Math.min(8, Number(e.target.value))) })} /></label>
              <label>After <input type="number" className="num tiny" min={0} max={8} value={s.onion.after} onChange={(e) => s.setOnion({ after: Math.max(0, Math.min(8, Number(e.target.value))) })} /></label>
              <label>Every (frames) <input type="number" className="num tiny" min={1} max={24} value={s.onion.step} onChange={(e) => s.setOnion({ step: Math.max(1, Math.min(24, Number(e.target.value))) })} /></label>
              <label>Ghosts <select value={s.onion.top === undefined ? "auto" : s.onion.top ? "top" : "behind"} onChange={(e) => s.setOnion({ top: e.target.value === "auto" ? undefined : e.target.value === "top" })} title="Auto: on top for faces, behind for characters and objects"><option value="auto">Auto</option><option value="behind">Behind</option><option value="top">On top</option></select></label>
              <label>Opacity <input type="range" min={0.05} max={1} step={0.05} value={s.onion.opacity} onChange={(e) => s.setOnion({ opacity: Number(e.target.value) })} /></label>
            </div>
          )}
        </span>
        <button className={"mini" + (s.grid3d ? " on" : "")} onClick={() => s.setGrid3d(!s.grid3d)} title="3D ground grid in the viewport (always shown while orbiting the camera)">▦ Grid</button>
        <span className="zoom">🔍<input type="range" min={20} max={900} value={pps} onChange={(e) => setPps(Number(e.target.value))} title="Timeline zoom (Ctrl+wheel)" /></span>
        <span className="hint">Ctrl+wheel = zoom · ▸ opens part tracks · drag diamonds to retime · Shift/box = multi-select · Ctrl+C/V copy keys · Delete removes</span>
      </div>
      <div className="tl-area" ref={area} onMouseDown={areaDown}>
        <div style={{ width: width + HEAD_W, position: "relative" }}>
          <div className="tl-sticky">
            <div className="tl-ruler" onMouseDown={scrubDown}>
              <div className="tl-head-spacer" />
              {ticks.map((k) => <div key={k.t} className={"tick" + (k.major ? " major" : "")} style={{ left: HEAD_W + k.t * pps }}>{k.label}</div>)}
              <PhGrip pps={pps} onDown={scrubDown} />
            </div>
            <div className="tl-wa">
              <div className="tl-head-spacer">{p.workArea ? <button className="mini" onClick={() => s.commit((q) => { delete q.workArea; })} title="Clear the work area">✕ work area</button> : <span className="hint">B / N = work area</span>}</div>
              {p.workArea && (
                <div className="wa-bar" style={{ left: HEAD_W + p.workArea.in * pps, width: Math.max(4, (p.workArea.out - p.workArea.in) * pps) }} onMouseDown={(e) => waDown(e, "both")} title="Work area: playback loops here, export can use it">
                  <div className="wa-h l" onMouseDown={(e) => waDown(e, "in")} /><div className="wa-h r" onMouseDown={(e) => waDown(e, "out")} />
                </div>
              )}
            </div>
          </div>
          <div className="tl-track cam">
            <div className="tl-head">
              {camRows.length > 0 && <button className="twirl" onClick={() => setOpen({ ...open, camera: !open.camera })}>{open.camera ? "▾" : "▸"}</button>}
              🎥 Camera
            </div>
            {summary("camera", camRows, "")}
          </div>
          {open.camera && camRows.map((r) => trackRow(null, "camera", r))}
          {(p.shots?.length || 0) > 0 && (
            <div className="tl-track shots">
              <div className="tl-head"><span className="twirl-sp" />🎬 Shots</div>
              {p.shots!.slice().sort((a, b) => a.t0 - b.t0).map((sh, i) => (
                <div key={sh.id} className={"clip shot" + (s.selectedClip === "shot:" + sh.id ? " sel" : "")} style={{ left: HEAD_W + sh.t0 * pps, width: Math.max(8, (sh.t1 - sh.t0) * pps) }}
                  onMouseDown={(e) => { e.stopPropagation(); s.select(null); s.selectClip("shot:" + sh.id); }} title={(sh.name || "Shot " + (i + 1)) + " · " + sh.framing + " · " + sh.move + (sh.in.kind !== "cut" ? " · " + sh.in.kind + " in" : "") + " · click to set it up"}>
                  {sh.in.kind !== "cut" && <div className="blend" style={{ width: Math.max(2, (sh.in.dur / 2) * pps) }} />}
                  <span>{(sh.name || String(i + 1)) + " · " + sh.framing}</span>
                </div>
              ))}
            </div>
          )}
          {grouped(treeRows(p).map((r) => r.layer)).map(({ l, child }) => {
            const depth = ancestors(p, l).length;
            const rows = [...(isAnimated(l) ? layerRows(l, s.selection === l.id ? s.selPart : null) : l.kind === "prop" || l.kind === "light" || l.kind === "face" || l.kind === "facerig" || l.kind === "facekit" ? Object.keys(l.tracks).filter((k) => isTrackAnim(l, k)).map((k) => "t:" + k) : (l.kind === "shape" || l.kind === "group") && l.tracks ? Object.keys(l.tracks).filter((k) => isTrackAnim(l, k)).map((k) => "t:" + k) : []), ...Object.keys(paintLists(l)).map((k) => "t:" + k)];
            if (l.kind === "facekit") {
              rows.unshift(...l.parts.filter((q) => l.poseKeys[q.id]?.length).map((q) => "t:pose." + q.id));
              rows.push(...l.parts.flatMap((q) => q.layers.filter((y) => y.pathKeys?.length).map((y) => "t:path." + q.id + "." + y.role)));
            }
            if (l.kind === "face") rows.unshift(...(Object.keys(l.feat) as (keyof typeof l.feat)[]).filter((k) => l.feat[k].length).map((k) => "t:face." + k));
            const twirl = isAnimated(l) || rows.length > 0;
            return [
              <div key={l.id} data-lid={l.id} className={"tl-track" + (child ? " child" : "") + (s.selection === l.id ? " sel" : "") + (s.multi.includes(l.id) ? " multi sel" : "") + (selectionState(p, l, [s.selection || "", ...s.multi]) === 2 ? " insel" : "")} onMouseDown={(e) => { if ((e.target as HTMLElement).closest(".kf,.clip")) return; if (e.shiftKey && s.selection && s.selection !== l.id) s.toggleMulti(l.id); else if (s.selection !== l.id) s.select(l.id); }}>
                <div className="tl-head" style={depth ? { paddingLeft: 6 + depth * 12 } : undefined}>
                  {l.kind === "group" && <button className="twirl grp" onClick={() => s.updateLayer(l.id, (x) => { if (x.kind === "group") x.collapsed = !x.collapsed; })} title="Fold / unfold the group's layers">{l.collapsed ? "▣▸" : "▣▾"}</button>}
                  {twirl ? <button className="twirl" onClick={() => setOpen({ ...open, [l.id]: !open[l.id] })} title="Show the part tracks">{open[l.id] ? "▾" : "▸"}</button> : <span className="twirl-sp" />}
                  <input type="checkbox" checked={l.visible} onChange={(e) => s.updateLayer(l.id, (x) => { x.visible = e.target.checked; })} onMouseDown={(e) => e.stopPropagation()} title="Visible" />
                  <button className={"mini solo" + (s.solo.includes(l.id) ? " on" : "")} title={s.solo.includes(l.id) ? "Un-solo" : "Solo: show only this (and the other soloed layers) in the viewport and preview"} onMouseDown={(e) => e.stopPropagation()} onClick={() => s.toggleSolo(l.id)}>S</button>
                  <button className={"mini lock" + (l.locked ? " on" : "")} title={l.locked ? "Unlock" : "Lock (cannot be picked in the viewport)"} onMouseDown={(e) => e.stopPropagation()} onClick={() => s.updateLayer(l.id, (x) => { x.locked = !x.locked; })}>{l.locked ? "🔒" : "🔓"}</button>
                  {renaming === l.id ? (
                    <input autoFocus className="rename" defaultValue={l.name} onMouseDown={(e) => e.stopPropagation()} onBlur={(e) => { const v = e.target.value.trim(); if (v) s.updateLayer(l.id, (x) => { x.name = v; }); setRenaming(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); e.stopPropagation(); }} />
                  ) : (
                    <span className="lname" onDoubleClick={() => setRenaming(l.id)} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: l.id }); }} title="Double-click to rename · right-click for more">{LAYER_ICON[l.kind]}{l.name}{isAnimated(l) && l.keyMode ? " ◆" : ""}</span>
                  )}
                  <button className="mini del" title="Delete this layer" onMouseDown={(e) => e.stopPropagation()} onClick={() => { s.select(l.id); s.deleteSelected(); }}>🗑</button>
                </div>
                {isAnimated(l) && l.clips.map((c) => (
                  <div key={c.id} className={"clip " + c.kind + (c.over ? " over" : "") + (s.selectedClip === c.id ? " sel" : "")} style={{ left: HEAD_W + c.start * pps, width: Math.max(8, c.dur * pps) }}
                    onMouseDown={(e) => clipDown(e, l, c, "")} title={clipName(c) + (c.offset ? " · starts " + Math.round(c.offset * fps) + "f in" : "")}>
                    {c.blend > 0 && <div className="blend" style={{ width: c.blend * pps }} />}
                    <div className="trim l" onMouseDown={(e) => clipDown(e, l, c, "L")} title="Trim the start (later in-point)" />
                    <span>{clipName(c)}</span>
                    <div className="trim" onMouseDown={(e) => clipDown(e, l, c, "R")} title="Trim the end" />
                  </div>
                ))}
                {(l.kind === "face" || l.kind === "facerig" || l.kind === "facekit") && faceMod() && (l.exprs || []).map((x) => {
                  const [a, b] = l.kind === "face" ? faceMod()!.exprSpan(l, x.id, fps) : l.kind === "facekit" ? faceMod()!.kitExprSpan(l, x.id, fps) : faceMod()!.rigExprSpan(l, x.id), sel = s.selectedClip === "expr:" + l.id + ":" + x.id;
                  return (
                    <div key={x.id} className={"clip expr" + (sel ? " sel" : "")} style={{ left: HEAD_W + a * pps, width: Math.max(8, (b - a) * pps) }} onMouseDown={(e) => exprDown(e, l.id, x.id, x.t)} title={x.name + " · drag to move · Delete removes it (and its keys, marks and colours)"}>
                      <span>{x.name}</span>
                      {l.kind === "facekit" && <div className="trim" title="Drag to make the hold longer / shorter" onMouseDown={(e) => { e.stopPropagation(); s.select(l.id); s.selectClip("expr:" + l.id + ":" + x.id); drag.current = { kind: "trim", id: "et:" + l.id + ":" + x.id, x0: e.clientX, v0: b, base: useStore.getState().project }; capture(); }} />}
                    </div>
                  );
                })}
                {(l.kind === "face" || l.kind === "facerig") && l.extras.map((x) => (
                  <div key={x.id} className={"clip emo" + (s.selectedClip === "fx:" + l.id + ":" + x.id ? " sel" : "")} style={{ left: HEAD_W + x.t0 * pps, width: Math.max(6, (x.t1 - x.t0) * pps) }} onMouseDown={(e) => fxDown(e, l.id, x.id, x.t0, x.t1, "")} title={x.name + " (emotion) · drag to move, edges to trim"}>
                    <div className="trim l" onMouseDown={(e) => fxDown(e, l.id, x.id, x.t0, x.t1, "L")} />
                    <span>{x.name.replace(/_/g, " ")}</span>
                    <div className="trim" onMouseDown={(e) => fxDown(e, l.id, x.id, x.t0, x.t1, "R")} />
                  </div>
                ))}
                {l.kind === "caption" && l.cues.map((c) => (
                  <div key={c.id} className={"clip cue" + (s.selectedClip === "cue:" + l.id + ":" + c.id ? " sel" : "")} style={{ left: HEAD_W + c.t0 * pps, width: Math.max(6, (c.t1 - c.t0) * pps) }}
                    onMouseDown={(e) => { e.stopPropagation(); s.select(l.id); s.selectClip("cue:" + l.id + ":" + c.id); s.setTime(c.t0 + 0.001); }} title={(c.who ? c.who + ": " : "") + c.text}><span>{c.text}</span></div>
                ))}
                {l.kind === "audio" && (
                  <div className="clip audio" style={{ left: HEAD_W + l.start * pps, width: Math.max(8, l.dur * pps) }} onMouseDown={(e) => audioDown(e, l, "")} title={l.name + " · drag to move, edges to trim"}>
                    <div className="trim l" onMouseDown={(e) => audioDown(e, l, "L")} />
                    <Wave l={l} pps={pps} />
                    <div className="trim" onMouseDown={(e) => audioDown(e, l, "R")} />
                  </div>
                )}
                {twirl && summary(l.id, rows.map((r) => (r.startsWith("t:") ? r.slice(2) : r)), "layer")}
              </div>,
              ...(open[l.id] && twirl ? rows.map((r) => trackRow(l, l.id, r)) : [])
            ];
          })}
          <Playhead pps={pps} />
          {p.workArea && <><div className="wa-shade" style={{ left: HEAD_W, width: p.workArea.in * pps }} /><div className="wa-shade" style={{ left: HEAD_W + p.workArea.out * pps, right: 0 }} /></>}
          {box && <div className="tl-box" style={{ left: Math.min(box.x0, box.x1) + (area.current?.scrollLeft || 0), top: Math.min(box.y0, box.y1) + (area.current?.scrollTop || 0), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}
        </div>
      </div>
      {menu && (
        <div className="ctx-menu" style={{ left: menu.x, top: menu.y - 110 }} onMouseLeave={() => setMenu(null)}>
          <button onClick={() => { setRenaming(menu.id); setMenu(null); }}>Rename</button>
          <button onClick={() => { s.groupSelected(); setMenu(null); }}>Make group (Ctrl+G)</button>
          {p.layers.find((q) => q.id === menu.id)?.kind === "group" && <button onClick={() => { s.select(menu.id); s.ungroupSelected(); setMenu(null); }}>Ungroup (Ctrl+Shift+G)</button>}
          <button onClick={() => { s.duplicateLayer(menu.id); setMenu(null); }}>Duplicate</button>
          <button onClick={() => { s.updateLayer(menu.id, (x) => { x.visible = !x.visible; }); setMenu(null); }}>Hide / show</button>
          <button className="danger" onClick={() => { s.select(menu.id); s.deleteSelected(); setMenu(null); }}>Delete</button>
        </div>
      )}
    </div>
  );
}
// waveform of the played part of an audio layer
function Wave({ l, pps }: { l: AudioLayer; pps: number }) {
  const w = Math.max(8, l.dur * pps), n = Math.min(Math.floor(w / 2), 2000);
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const tt = l.offset + (i / n) * l.dur, v = l.peaks[Math.floor(tt * 50)] || 0;
    pts.push(`${(i / n) * w},${12 - v * 11}`);
  }
  for (let i = n; i >= 0; i--) { const tt = l.offset + (i / n) * l.dur, v = l.peaks[Math.floor(tt * 50)] || 0; pts.push(`${(i / n) * w},${12 + v * 11}`); }
  return <svg className="wave" width={w} height={24}><polygon points={pts.join(" ")} /></svg>;
}
const LAYER_ICON: Record<string, string> = { group: "▣ ", character: "🧍 ", rig: "🦴 ", shape: "✏️ ", image: "🖼 ", prop: "📦 ", audio: "🔊 ", face: "🙂 ", facerig: "😀 ", facekit: "👁 ", light: "💡 ", caption: "💬 " };
const FACE_LABEL: Record<string, string> = { eyeL: "Eye L", eyeR: "Eye R", browL: "Brow L", browR: "Brow R", mouth: "Mouth" };

// these follow the playhead every frame; the rest of the timeline updates at panel rate
function TimeCode({ fmt, dur }: { fmt: (t: number) => string; dur: number }) { const t = useTime(); return <span className="tc">{fmt(t)} / {fmt(dur)}</span>; }
function PhGrip({ pps, onDown }: { pps: number; onDown: (e: React.MouseEvent) => void }) { const t = useTime(); return <div className="ph-grip" style={{ left: HEAD_W + t * pps - 7 }} onMouseDown={onDown} title="Drag to scrub" />; }
function Playhead({ pps }: { pps: number }) { const t = useTime(); return <div className="playhead" style={{ left: HEAD_W + t * pps }} />; }

// a stretched row draws its values over time (like the AE graph, read-only)
function Curve({ list, h, pps, dur, fps }: { list: { t: number; v: number }[]; h: number; pps: number; dur: number; fps: number }) {
  if (!list.length || typeof list[0].v !== "number") return null;
  const end = Math.max(dur, list[list.length - 1].t) + 0.5, step = Math.max(1 / fps, 3 / pps);
  const vals: [number, number][] = [];
  for (let t = 0; t <= end + 1e-9; t += step) vals.push([t, evalKeys(list as never, t, list[0].v)]);
  let lo = Math.min(...vals.map((q) => q[1])), hi = Math.max(...vals.map((q) => q[1]));
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const top = 16, H = h - top - 4, y = (v: number) => top + H - ((v - lo) / (hi - lo)) * H;
  const d = vals.map((q, i) => (i ? "L" : "M") + (HEAD_W + q[0] * pps).toFixed(1) + " " + y(q[1]).toFixed(1)).join("");
  return (
    <svg className="tl-curve" width={HEAD_W + end * pps} height={h}>
      <path d={d} />
      {list.map((k) => <circle key={k.t} cx={HEAD_W + k.t * pps} cy={y(k.v)} r={2.5} />)}
      <text x={HEAD_W + 4} y={top + 8}>{Math.round(hi * 100) / 100}</text><text x={HEAD_W + 4} y={h - 6}>{Math.round(lo * 100) / 100}</text>
    </svg>
  );
}
