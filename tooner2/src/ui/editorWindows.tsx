// Editor windows (P1, owner 2026-12-09: "make the editors floatable / adjustable like in Illustrator and Photoshop, don't make them go away on
// Esc, I can use multiple editors at the same time and close them myself"). A mode registers its editors (Animate: FFD Editor, Bone Editor,
// Pose bones, Spring Editor, Mask Editor); each is a window that is docked (left / right side bar, as tabs) or floating (drag by the title
// bar, resize by any edge / corner, collapse, dock, close). Picking an editor's tool opens its window (docked on the left the first time);
// clicking a window makes its tool the canvas tool; only ✕ closes it (the canvas goes back to the Select tool). Drag a window onto a side
// bar (it lights up) to dock it there; drag a tab out to float it. The layout (open, docked / floating, place, size) is kept per mode.
import { create } from "zustand";
import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "./store";
import { GuideButton } from "./guideView";

export interface EditorDef { id: string; title: string; icon: string; guide: string; Body: () => ReactNode }
type Side = "left" | "right";
export interface Win { open: boolean; dock: Side | null; x: number; y: number; w: number; h: number; collapsed: boolean; z: number }
interface Layout { wins: Record<string, Win>; right: string | null }      // right = the tab shown in the right side bar (null = Scene)
interface WM { layouts: Record<string, Layout>; drop: Side | null; top: number; dragging: string | null }
const KEY = "t2.editorWins";
const DEFS: Record<string, EditorDef[]> = {};
const load = (): Record<string, Layout> => { try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
export const useWM = create<WM>(() => ({ layouts: load(), drop: null, top: 1, dragging: null }));
let saveT = 0;
const save = () => { clearTimeout(saveT); saveT = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(useWM.getState().layouts)); } catch { /* no storage */ } }, 200); };
const defWin = (i: number): Win => ({ open: false, dock: "left", x: 300 + i * 28, y: 90 + i * 28, w: 280, h: 560, collapsed: false, z: 0 });

export function registerEditors(mode: string, defs: EditorDef[]) { DEFS[mode] = defs; }
export const editorsOf = (mode: string) => DEFS[mode] ?? [];
export const isEditor = (mode: string, id: string) => editorsOf(mode).some((d) => d.id === id);
const curMode = () => useApp.getState().mode;
export function layoutOf(mode: string): Layout {
  const L = useWM.getState().layouts[mode] ?? { wins: {}, right: null }, wins: Record<string, Win> = {};
  editorsOf(mode).forEach((d, i) => { wins[d.id] = { ...defWin(i), ...(L.wins?.[d.id] ?? {}) }; });
  return { wins, right: L.right ?? null };
}
function patch(mode: string, f: (L: Layout) => Layout) { const L = f(layoutOf(mode)); useWM.setState((s) => ({ layouts: { ...s.layouts, [mode]: L } })); save(); }
const patchWin = (mode: string, id: string, p: Partial<Win>) => patch(mode, (L) => ({ ...L, wins: { ...L.wins, [id]: { ...L.wins[id], ...p } } }));
const front = () => { const t = useWM.getState().top + 1; useWM.setState({ top: t }); return t; };
const clampPos = (x: number, y: number, w: number) => [Math.max(-w + 80, Math.min(window.innerWidth - 80, x)), Math.max(30, Math.min(window.innerHeight - 40, y))];

// ---------------- what the buttons / menu / tool switches do ----------------
export const wm = {
  open(id: string, activate = true) { const mode = curMode(); if (!isEditor(mode, id)) return; patch(mode, (L) => { const w = { ...L.wins[id], open: true, z: front() }; return { ...L, wins: { ...L.wins, [id]: w }, right: w.dock === "right" ? id : L.right }; }); if (activate && useApp.getState().tool !== id) useApp.getState().setTool(id); },
  close(id: string) { const mode = curMode(); patch(mode, (L) => ({ ...L, wins: { ...L.wins, [id]: { ...L.wins[id], open: false } }, right: L.right === id ? null : L.right })); if (useApp.getState().tool === id) useApp.getState().setTool("select"); },      // owner: closing = back to the Select tool
  focus(id: string) { const mode = curMode(); patchWin(mode, id, { z: front() }); if (useApp.getState().tool !== id) useApp.getState().setTool(id); },
  dock(id: string, side: Side) { const mode = curMode(); patch(mode, (L) => ({ ...L, wins: { ...L.wins, [id]: { ...L.wins[id], open: true, dock: side, collapsed: false } }, right: side === "right" ? id : L.right === id ? null : L.right })); if (useApp.getState().tool !== id) useApp.getState().setTool(id); },
  float(id: string, x?: number, y?: number) { const mode = curMode(); const lr = document.querySelector(".t2-left")?.getBoundingClientRect(); patch(mode, (L) => { const w = L.wins[id]; return { ...L, wins: { ...L.wins, [id]: { ...w, open: true, dock: null, x: x ?? Math.round((lr?.right ?? 240) + 24), y: y ?? Math.max(60, w.y), z: front() } }, right: L.right === id ? null : L.right }; }); },
  toggleCollapse(id: string) { const mode = curMode(); patchWin(mode, id, { collapsed: !layoutOf(mode).wins[id].collapsed }); },
  dockAll() { const mode = curMode(); patch(mode, (L) => ({ ...L, wins: Object.fromEntries(Object.entries(L.wins).map(([k, w]) => [k, { ...w, dock: "left" as const, collapsed: false }])), right: null })); },
  floatAll() { const mode = curMode(), lr = document.querySelector(".t2-left")?.getBoundingClientRect(); let i = 0; patch(mode, (L) => ({ ...L, wins: Object.fromEntries(Object.entries(L.wins).map(([k, w]) => [k, w.open ? { ...w, dock: null, x: Math.round((lr?.right ?? 240) + 24 + 32 * i), y: 70 + 32 * i++, z: front() } : w])), right: null })); },
  reset() { const mode = curMode(), tool = useApp.getState().tool; useWM.setState((s) => { const l = { ...s.layouts }; delete l[mode]; return { layouts: l }; }); save(); if (isEditor(mode, tool)) wm.open(tool, false); },
};

// picking an editor's tool (rail, shortcut, start card, a guide's Try) opens its window, in front / as the shown tab
let subscribed = false;
function follow() {
  if (subscribed) return; subscribed = true;
  useApp.subscribe((s, p) => { if (s.tool !== p.tool || s.mode !== p.mode || s.modeReady !== p.modeReady) { if (s.modeReady && isEditor(s.mode, s.tool)) { const w = layoutOf(s.mode).wins[s.tool]; if (!w.open || w.dock === "right" || !w.dock) wm.open(s.tool, false); } } });
}

// ---------------- dragging a window (title bar or a tab pulled out) / its edges ----------------
const sideAt = (cx: number): Side | null => {
  const l = document.querySelector(".t2-left")?.getBoundingClientRect(), r = document.querySelector(".t2-right")?.getBoundingClientRect();
  if (l && cx <= l.right) return "left"; if (r && cx >= r.left) return "right"; return null;
};
function track(id: string, offX: number, offY: number) {
  const mode = curMode(), w0 = layoutOf(mode).wins[id];
  const move = (e: PointerEvent) => { const [x, y] = clampPos(e.clientX - offX, e.clientY - offY, w0.w); patchWin(mode, id, { x: Math.round(x), y: Math.round(y) }); const d = sideAt(e.clientX); if (useWM.getState().drop !== d || useWM.getState().dragging !== id) useWM.setState({ drop: d, dragging: id }); };
  const up = (e: PointerEvent) => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); const d = sideAt(e.clientX); useWM.setState({ drop: null, dragging: null }); if (d) wm.dock(id, d); };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
}
function resizeFrom(id: string, dir: string, e0: React.PointerEvent) {
  e0.preventDefault(); e0.stopPropagation(); const mode = curMode(), w0 = layoutOf(mode).wins[id], sx = e0.clientX, sy = e0.clientY;
  const move = (e: PointerEvent) => { const dx = e.clientX - sx, dy = e.clientY - sy; let { x, y, w, h } = w0;
    if (dir.includes("e")) w = Math.max(220, w0.w + dx); if (dir.includes("s")) h = Math.max(140, w0.h + dy);
    if (dir.includes("w")) { w = Math.max(220, w0.w - dx); x = w0.x + (w0.w - w); } if (dir.includes("n")) { h = Math.max(140, w0.h - dy); y = Math.max(30, w0.y + (w0.h - h)); }
    patchWin(mode, id, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }); };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
}

// ---------------- the pieces ----------------
const nameNow = () => { const s = useApp.getState(), id = s.selection[0]; return id ? s.doc.scene.nodes[id]?.name ?? "" : ""; };
function EditorBody({ def }: { def: EditorDef }) { const B = def.Body; return <div className="ew-body" data-editor={def.id}><B /></div>; }
// the tabs of the editors docked on one side; pull a tab out (drag) = float it
function DockTabs({ side, shown }: { side: Side; shown: string | null }) {
  const mode = useApp((s) => s.mode); useWM((s) => s.layouts); const L = layoutOf(mode), list = editorsOf(mode).filter((d) => L.wins[d.id].open && L.wins[d.id].dock === side);
  if (!list.length) return null;
  const down = (id: string, e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; const sx = e.clientX, sy = e.clientY;
    const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); wm.float(id, ev.clientX - 60, ev.clientY - 12); track(id, 60, 12); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); wm.open(id); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); };
  return <div className={"ew-tabs ew-tabs-" + side} data-side={side}>
    {side === "right" ? <div className={"ew-tab" + (!shown ? " on" : "")} data-tab="scene" onClick={() => patch(mode, (q) => ({ ...q, right: null }))}>Scene</div> : null}
    {list.map((d) => <div key={d.id} className={"ew-tab" + (shown === d.id ? " on" : "")} data-tab={d.id} title={d.title + " - click: show it · drag out: float it"} onPointerDown={(e) => down(d.id, e)}><span>{d.icon}</span>{d.title}</div>)}
    {shown ? <span className="ew-tabbtns"><GuideButton id={editorsOf(mode).find((d) => d.id === shown)!.guide} /><button className="ew-btn ew-float" title="Float this editor (or drag its tab out)" onClick={() => wm.float(shown)}>⇱</button><button className="ew-btn ew-close" title="Close this editor" onClick={() => wm.close(shown)}>✕</button></span> : null}
  </div>;
}
// the left side bar: the docked editors' tabs + the shown editor (the current tool's) - else the tool's own panel as before
export function LeftPanel({ fallback }: { fallback: ReactNode }) {
  const mode = useApp((s) => s.mode), tool = useApp((s) => s.tool); useApp((s) => s.modeReady); useWM((s) => s.layouts);
  useEffect(follow, []);
  const def = editorsOf(mode).find((d) => d.id === tool), w = def ? layoutOf(mode).wins[def.id] : null, docked = !!(def && w?.open && w.dock === "left");
  return <><DockTabs side="left" shown={docked ? tool : null} />{docked ? <EditorBody def={def!} /> : fallback}</>;
}
// the right side bar: Scene (outliner + properties) + the editors docked there, as tabs
export function RightDock({ base }: { base: ReactNode }) {
  const mode = useApp((s) => s.mode); useWM((s) => s.layouts); const L = layoutOf(mode), shown = L.right && L.wins[L.right]?.open && L.wins[L.right].dock === "right" ? L.right : null, def = shown ? editorsOf(mode).find((d) => d.id === shown) : null;
  return <><DockTabs side="right" shown={shown} />{def ? <EditorBody def={def} /> : base}</>;
}
// the floating windows of this mode
export function FloatingWindows() {
  const mode = useApp((s) => s.mode), tool = useApp((s) => s.tool); useApp((s) => s.selection); useWM((s) => s.layouts); useApp((s) => s.modeReady); const dragging = useWM((s) => s.dragging), drop = useWM((s) => s.drop);
  useEffect(follow, []);
  const L = layoutOf(mode), list = editorsOf(mode).filter((d) => L.wins[d.id].open && !L.wins[d.id].dock).sort((a, b) => L.wins[a.id].z - L.wins[b.id].z), name = nameNow();
  return <>{list.map((d, i) => { const w = L.wins[d.id], on = tool === d.id;
    const tdown = (e: React.PointerEvent) => { if (e.button !== 0 || (e.target as HTMLElement).closest("button, .guide-btn")) return; e.preventDefault(); track(d.id, e.clientX - w.x, e.clientY - w.y); };
    return <div key={d.id} className={"ew-win" + (on ? " active" : "") + (w.collapsed ? " collapsed" : "") + (dragging === d.id && drop ? " ghost" : "")} data-editor={d.id} style={{ left: w.x, top: w.y, width: w.w, height: w.collapsed ? undefined : w.h, zIndex: 30 + i }} onPointerDownCapture={(e) => { if (!(e.target as HTMLElement).closest(".ew-close")) wm.focus(d.id); }}>
      <div className="ew-tb" onPointerDown={tdown} onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest("button, .guide-btn")) wm.toggleCollapse(d.id); }} title="Drag to move · onto a side bar = dock it · double-click = collapse">
        <span className="ew-ic">{d.icon}</span><b>{d.title}</b>{name ? <span className="ew-sub">· {name}</span> : null}<span className="ew-sp" />
        <GuideButton id={d.guide} />
        <button className="ew-btn ew-col" title="Collapse / expand (double-click the title)" onClick={() => wm.toggleCollapse(d.id)}>{w.collapsed ? "▢" : "—"}</button>
        <button className="ew-btn ew-dock" title="Dock in the left side bar" onClick={() => wm.dock(d.id, "left")}>⇲</button>
        <button className="ew-btn ew-close" title="Close (the canvas goes back to the Select tool)" onClick={() => wm.close(d.id)}>✕</button>
      </div>
      {!w.collapsed ? <EditorBody def={d} /> : null}
      {!w.collapsed ? ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((dir) => <i key={dir} className={"ew-rz ew-rz-" + dir} onPointerDown={(e) => resizeFrom(d.id, dir, e)} />) : null}
    </div>; })}<DropZone /></>;
}
// while a window is dragged over a side bar: that side bar lights up = let go to dock it there
function DropZone() {
  const d = useWM((s) => s.drop); if (!d) return null;
  const r = document.querySelector(d === "left" ? ".t2-left" : ".t2-right")?.getBoundingClientRect(); if (!r) return null;
  return <div className="ew-drop" style={{ left: r.left, top: r.top, width: r.width, height: r.height }}>drop here to dock</div>;
}
// the top bar's Windows menu: open / close each editor, dock all, float all, reset the layout
export function WindowsMenu() {
  const mode = useApp((s) => s.mode); useApp((s) => s.modeReady); useWM((s) => s.layouts); const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".ew-menu, .ew-menubtn")) setOpen(false); }; window.addEventListener("pointerdown", c); return () => window.removeEventListener("pointerdown", c); }, [open]);
  const defs = editorsOf(mode); if (!defs.length) return null; const L = layoutOf(mode);
  const act = (f: () => void) => () => { f(); setOpen(false); };
  return <span className="ew-menuwrap"><button className={"ew-menubtn" + (open ? " on" : "")} title="Windows: the editor windows - open / close, dock, float, reset the layout" onClick={() => setOpen(!open)}>⧉ ▾</button>
    {open ? <div className="ew-menu" role="menu"><div className="ew-menuhead"><GuideButton id="editor-windows" />Windows</div>
      {defs.map((d) => <button key={d.id} data-win={d.id} className={L.wins[d.id].open ? "on" : ""} onClick={act(() => (L.wins[d.id].open ? wm.close(d.id) : wm.open(d.id)))}><span className="ck">{L.wins[d.id].open ? "✓" : ""}</span>{d.icon} {d.title}<span className="dim">{L.wins[d.id].open ? (L.wins[d.id].dock ? " · docked " + L.wins[d.id].dock : " · floating") : ""}</span></button>)}
      <hr /><button data-win="dock-all" onClick={act(wm.dockAll)}>Dock all to the left</button><button data-win="float-all" onClick={act(wm.floatAll)}>Float all</button><button data-win="reset" onClick={act(wm.reset)}>Reset layout</button>
    </div> : null}</span>;
}
