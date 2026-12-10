// Top bar (modes, file, undo), left toolbar (the mode's tools), status bar, shortcuts dialog.
import { MULTS, scrub, setMult } from "./scrub";
import { useEffect, useState } from "react";
import { MODES, STRIP_GROUPS, activeMode, loadedModes, modeLog } from "../modes/registry";
import { allActions, combosOf, comboOf, conflicts, onKeymapChange, rebind, resetKeymap } from "./shortcuts";
import { closeFile, newFile, openDoc, saveDoc } from "./actions";
import { IMPORT_ACCEPT, importFiles } from "./importArt";
import { live, useApp } from "./store";
import { meshView, preview, renderer, setBendMesh, setGpuDraw, setMeshView, setPreviewMode } from "./Viewport";
import { skinMode } from "../core/skin";
import { focusStat } from "../core/anim";
import { onSnapChange, setSnap, snapOpts } from "./snap";
import { toolsFor, useCharMode } from "./charMode";
import { RailEditors, WindowsMenu } from "./editorWindows";

export function TopBar() {
  const mode = useApp((s) => s.mode), dirty = useApp((s) => s.dirty), name = useApp((s) => s.doc.meta.name), h = useApp((s) => s.history);
  const s = useApp.getState();
  return (
    <div className="t2-top">
      <span className="logo">Tooner 2</span>
      <div className="modes" role="tablist">
        {MODES.map((m, i) => (
          <button key={m.id} role="tab" data-mode={m.id} className={mode === m.id ? "on" : ""} title={`${m.label} (Ctrl+${i + 1}) — ${m.stage}`} onClick={() => useApp.setState({ mode: m.id })}>
            <span className="ic">{m.icon}</span>{m.label}
          </button>
        ))}
      </div>
      <div className="file">
        <WindowsMenu />
        <button className="file-new" onClick={newFile} title="New file in a new tab (Ctrl+N)">New</button>
        <button className="file-open" onClick={() => void openDoc()} title="Open one or more files, each in its own tab (Ctrl+O)">Open</button>
        <label className="file-import" title="Import an SVG or a picture (PNG / JPEG / WebP) onto the canvas - to bend with FFD, bones, warp..."><input type="file" multiple accept={IMPORT_ACCEPT} hidden onChange={(e) => { void importFiles(e.target.files); e.target.value = ""; }} />Import</label>
        <button className="save" onClick={() => void saveDoc()} title="Save (Ctrl+S)">Save{dirty ? " •" : ""}</button>
        <button className="save-as" onClick={() => void saveDoc(true)} title="Save as a new file (Ctrl+Shift+S)">Save as</button>
        <button disabled={!h.past.length} onClick={() => s.undo()} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!h.future.length} onClick={() => s.redo()} title="Redo (Ctrl+Shift+Z)">↷</button>
        <TimelineToggle />
        <StoryToggle />
        <DepthToggle />
        <SnapControl />
        <PlayButton />
        <button className="keys" onClick={() => useApp.setState({ dialog: "shortcuts" })} title="Keyboard shortcuts (F1)">⌨</button>
        <span className="docname">{name}</span>
      </div>
    </div>
  );
}

// open files: click = show it, × = close (asks to save), + = new file. Copy (Ctrl+C) in one file, paste (Ctrl+V) in another.
export function FileTabs() {
  const tabs = useApp((s) => s.tabs), active = useApp((s) => s.active), dirty = useApp((s) => s.dirty), name = useApp((s) => s.doc.meta.name);
  return (
    <div className="t2-tabs" role="tablist">
      {tabs.map((t, i) => { const on = i === active, d = on ? dirty : t.dirty, nm = on ? name : t.doc.meta.name;
        return <div key={t.id} role="tab" className={"t2-tab" + (on ? " on" : "")} data-tab={i} title={(t.fileName ?? nm) + (d ? " (unsaved)" : "")} onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); void closeFile(i); } }} onClick={() => useApp.getState().switchTab(i)}>
          <span className="nm">{nm}</span>{d ? <span className="dot">•</span> : null}
          <button className="x" title="Close (Ctrl+W)" onClick={(e) => { e.stopPropagation(); void closeFile(i); }}>×</button>
        </div>; })}
      <button className="t2-tab-new" title="New file (Ctrl+N)" onClick={newFile}>+</button>
    </div>
  );
}
// a question with buttons (save changes? ...)
export function AskDialog() {
  const ask = useApp((s) => s.ask);
  if (!ask) return null;
  return (
    <div className="t2-dialog-bg">
      <div className="t2-dialog ask" role="dialog">
        <h3>{ask.title}</h3><p>{ask.text}</p>
        <div className="row">{ask.buttons.map((b, i) => <button key={b} data-ask={b} className={i === 0 ? "primary" : ""} autoFocus={i === 0} onClick={() => ask.resolve(b)}>{b}</button>)}</div>
      </div>
    </div>
  );
}

function StoryToggle() { const on = useApp((s) => s.story); return <button className={"story-toggle" + (on ? " on" : "")} title="Story: shots, actions, dialogue, camera moves and transitions as nodes or a script; Build writes them into the timeline" onClick={() => useApp.setState({ story: !on })}>🎬 Story</button>; }
function TimelineToggle() { const on = useApp((s) => s.timeline); return <button className={"timeline-toggle" + (on ? " on" : "")} title="Timeline: keyframes for position, rotation, scale, opacity, depth, colour (Shift+T)" onClick={() => useApp.setState({ timeline: !on })}>⏱ Timeline</button>; }
function DepthToggle() { const on = useApp((s) => s.depthView); return <button className={"depth-toggle" + (on ? " on" : "")} title="Depth view: see the layers spread by their depth / stacking order (Ctrl+Shift+D)" onClick={() => useApp.setState({ depthView: !on })}>▤ Depth</button>; }
// Snap on / off + what to snap to (points, edges, centres, guides, grid, distance)
export function SnapControl() {
  const [, tick] = useState(0), [open, setOpen] = useState(false);
  useEffect(() => onSnapChange(() => tick((v) => v + 1)), []);
  const chk = (k: "points" | "edges" | "centers" | "guides" | "grid", l: string) => <label className="prop chk"><input type="checkbox" className={"snap-" + k} checked={snapOpts[k]} onChange={(e) => setSnap({ [k]: e.target.checked })} /><span>{l}</span></label>;
  return <span className="snapctl">
    <button className={"snap-toggle" + (snapOpts.on ? " on" : "")} title="Snapping on / off (Ctrl+;): the pointer jumps to points, edges, centres and alignment guides" onClick={() => setSnap({ on: !snapOpts.on })}>🧲 Snap</button>
    <button className="snap-more" title="What to snap to" onClick={() => setOpen(!open)}>▾</button>
    {open ? <div className="snap-pop" onMouseLeave={() => setOpen(false)}>
      {chk("points", "Anchor points")}{chk("edges", "Edges (outlines)")}{chk("centers", "Shape centres")}{chk("guides", "Alignment guides")}{chk("grid", "Grid")}
      {snapOpts.grid ? <label className="prop"><span>Grid size</span><input type="number" min={2} max={1000} value={snapOpts.gridSize} onChange={(e) => setSnap({ gridSize: Math.max(2, +e.target.value || 50) })} /></label> : null}
      <label className="prop slider"><span>Distance</span><input type="range" min={2} max={30} value={snapOpts.dist} onChange={(e) => setSnap({ dist: +e.target.value })} /><code>{snapOpts.dist}px</code></label>
      <p className="dim">Works with the pens, shapes, Edit points, add / delete point, Path scatter, Free transform and moving with Select. Locked layers are snap targets too.</p>
    </div> : null}
  </span>;
}

// ▶ / ⏸ for the motion preview (K); the time label updates while playing
function PlayButton() {
  const playing = useApp((s) => s.playing), time = useApp((s) => Math.floor(s.time * 10) / 10);
  return (<>
    <button className={"play" + (playing ? " on" : "")} onClick={() => useApp.setState({ playing: !playing })} title="Play / pause the motion preview: wind, drift, twinkle (K)">{playing ? "⏸" : "▶"}</button>
    <button className="rewind" onClick={() => useApp.setState({ time: 0 })} title="Back to time 0 (at rest)">⏮</button>
    <span className="time">{time.toFixed(1)} s</span>
  </>);
}

// Tool rail (like Blender / Illustrator): one icon per feature; click = its last-used tool, the small corner = more tools in a flyout
// (also right-click, or click the active icon again). Hover = name + shortcut.
const GROUP_ICONS: Record<string, string> = { Pose: "🦴", Points: "◇", Select: "⬉", Shapes: "▭", Pens: "✒", Paint: "🖌", Generate: "🌲", World: "🌐", Transform: "⤧", Ground: "⛰", "Symbol tools": "✳", Animate: "⏺", Tools: "•", Light: "☀", Lights: "☀" };
const lastInGroup: Record<string, string> = {};
export function Toolbar() {
  const tool = useApp((s) => s.tool), ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode);
  const m0 = ready ? activeMode() : null, cm = useCharMode((q) => q.mode);
  const m = m0 && mode === "character" ? { ...m0, tools: toolsFor(m0.tools, cm) } : m0;      // V2: Character mode shows only the canvas mode's tools
  const [fly, setFly] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => onKeymapChange(() => tick((x) => x + 1)), []);
  useEffect(() => { if (!fly) return; const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".t2-fly, .rail-btn")) setFly(null); }; window.addEventListener("pointerdown", close); return () => window.removeEventListener("pointerdown", close); }, [fly]);
  if (!m) return <div className="t2-tools rail"><div className="dim">…</div></div>;
  const key = (id: string) => combosOf("tool." + mode + "." + id)[0] || "";
  const cur = m.tools.find((t) => t.id === tool);
  if (cur) lastInGroup[mode + ":" + (cur.group ?? "Tools")] = cur.id;
  return (
    <div className="t2-tools rail">
      {[...new Set(m.tools.map((t) => t.group ?? "Tools"))].map((grp) => {
        const list = m.tools.filter((t) => (t.group ?? "Tools") === grp), hot = list.some((t) => t.id === tool);
        if (STRIP_GROUPS.has(grp)) return (      // K4: Draw · Paint · Deform - every tool its own button, as in the Character Editor's Create step
          <div key={grp} className={"tgroup strip" + (hot ? " hot" : "")} data-group={grp}>
            <i className="rail-sep" title={grp} />
            {list.filter((t) => !t.hidden).map((t) => <button key={t.id} data-tool={t.id} data-rail={grp} className={"rail-btn rail-tool" + (tool === t.id ? " on" : "")} title={`${t.label}${key(t.id) ? " (" + key(t.id) + ")" : ""} - ${t.hint}`} onClick={() => { useApp.setState({ tool: t.id }); setFly(null); }}><span className="ic">{t.icon ?? t.label[0]}</span></button>)}
            <span className="rail-hidden">{list.filter((t) => t.hidden).map((t) => <button key={t.id} data-tool={t.id} className={tool === t.id ? "on" : ""} tabIndex={-1} aria-hidden onClick={() => useApp.setState({ tool: t.id })} />)}</span>
          </div>);
        const pick = list.find((t) => t.id === lastInGroup[mode + ":" + grp]) ?? list[0];
        const open = () => setFly(fly === grp ? null : grp);
        return (
          <div key={grp} className={"tgroup" + (hot ? " hot" : "")} data-group={grp}>
            <button className={"rail-btn" + (hot ? " on" : "")} data-rail={grp} title={`${grp}: ${pick.label}${key(pick.id) ? " (" + key(pick.id) + ")" : ""}${list.length > 1 ? " · more tools: right-click / the corner" : ""}`}
              onClick={() => { if (hot && list.length > 1) open(); else { useApp.setState({ tool: pick.id }); setFly(null); } }} onContextMenu={(e) => { e.preventDefault(); if (list.length > 1) open(); }}>
              <span className="ic">{GROUP_ICONS[grp] ?? grp[0]}</span>{list.length > 1 ? <span className="more" onClick={(e) => { e.stopPropagation(); open(); }} /> : null}
            </button>
            {fly === grp ? <div className="t2-fly" role="menu"><div className="fly-head">{grp}</div>{list.map((t) => (
              <button key={t.id} data-tool={t.id} className={tool === t.id ? "on" : ""} title={t.hint} onClick={() => { useApp.setState({ tool: t.id }); setFly(null); }}>
                <span className="tl">{t.label}</span><span className="key">{key(t.id)}</span>
              </button>))}</div> : null}
            <span className="rail-hidden">{list.map((t) => <button key={t.id} data-tool={t.id} className={tool === t.id ? "on" : ""} tabIndex={-1} aria-hidden onClick={() => useApp.setState({ tool: t.id })} />)}</span>
          </div>);
      })}
      <RailEditors />
    </div>
  );
}
// the panel header: the active tool's name + a help toggle (the long help texts are hidden unless "?" is on)
export function PanelHead() {
  const tool = useApp((s) => s.tool), ready = useApp((s) => s.modeReady), [help, setHelp] = useState(() => { try { return localStorage.getItem("t2.help") === "1"; } catch { return false; } });
  useEffect(() => { document.body.classList.toggle("t2-help", help); try { localStorage.setItem("t2.help", help ? "1" : "0"); } catch { /* fine */ } }, [help]);
  const t = ready ? activeMode()?.tools.find((q) => q.id === tool) : undefined;
  return <div className="t2-panelhead"><b>{t?.label ?? "Select"}</b><span className="grp dim">{t?.group ?? ""}</span><button className={"help-toggle" + (help ? " on" : "")} title="Show / hide the help texts" onClick={() => setHelp(!help)}>?</button></div>;
}
export function ModePanel() {
  const ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode);
  const m = ready ? activeMode() : null;
  return <div className="t2-modepanel" data-mode={mode}>{m ? <m.Panel /> : null}</div>;
}

export function StatusBar() {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(t); }, []);
  const s = useApp.getState(), mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  const last = modeLog[modeLog.length - 1];
  return (
    <div className="t2-status">
      <span>{MODES.find((m) => m.id === s.mode)?.label} · {s.tool}</span>
      <span data-k="shapes">{live.items} shapes</span>
      <span>zoom {Math.round(s.view.zoom * 100)}%</span>
      <span data-k="frame">frame {live.frameMs.toFixed(1)} ms · {live.fps} fps</span>
      <button className="mini preview-mode" title="Preview resolution: Auto lowers it only while playing / moving when the frame rate drops (exports are always full quality)" onClick={() => { setPreviewMode(preview.mode === "auto" ? "full" : preview.mode === "full" ? "half" : "auto"); tick((v: number) => v + 1); }}>Preview: {preview.mode === "auto" ? `Auto${preview.q < 1 ? " " + Math.round(preview.q * 100) + "%" : ""}` : preview.mode === "full" ? "Full" : "Half"}</button>
      <button className={"mini gpu-draw" + (renderer?.gpuOn !== false ? " on" : "")} title="GPU vector drawing: shapes that change (sliders, turning, liquify, posing) are drawn by the graphics card in the same frame. Off = the older CPU drawing (to compare)" onClick={() => { setGpuDraw(!(renderer?.gpuOn !== false)); tick((v: number) => v + 1); }}>⚡ GPU drawing: {renderer?.gpuOn !== false ? "on" : "off"}{renderer?.stats.gpu ? ` (${renderer.stats.gpu})` : ""}</button>
      <button className={"mini bend-mode" + (skinMode.mesh ? " on" : "")} title="How parts that bend with several bones are drawn. Mesh = the fast way (the picture is drawn once and bent on the graphics card, like Cartoon Animator). Outline = the outline is reshaped every time (exact lines, slower)" onClick={() => { setBendMesh(!skinMode.mesh); tick((v: number) => v + 1); }}>Bend: {skinMode.mesh ? "mesh" : "outline"}</button>
      <button className={"mini mesh-view" + (meshView.on ? " on" : "")} title="Show the bend grids of the parts that bend (mesh mode)" onClick={() => { setMeshView(!meshView.on); tick((v: number) => v + 1); }}>▦ Mesh</button>
      {focusStat.total ? <span className="focus-stat" title="Solo is on: hidden layers are not calculated while you play or scrub (export still uses everything)">◐ Focus: {focusStat.kept} of {focusStat.total} layers computed</span> : null}
      <span>{live.calls} draw calls · {live.textures} bitmaps · {live.pages} atlas pages{live.queued ? ` · rasterising ${live.queued}` : ""}</span>
      {mem ? <span>JS {Math.round(mem.usedJSHeapSize / 1048576)} MB</span> : null}
      <span title={loadedModes().join(", ")}>modes loaded {loadedModes().length}/7{last ? ` · last switch ${last.ms.toFixed(0)} ms` : ""}</span>
      <ScrubMult />
      <span className="msg" title={s.message ?? ""}>{s.message}</span>
    </div>
  );
}

export function ShortcutsDialog() {
  const open = useApp((s) => s.dialog === "shortcuts");
  const [cap, setCap] = useState<string | null>(null), [note, setNote] = useState("");
  const [, tick] = useState(0);
  useEffect(() => onKeymapChange(() => tick((x) => x + 1)), []);
  useEffect(() => {
    if (!cap) return;
    const kd = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === "Escape") { setCap(null); return; }
      const c = comboOf(e); if (!c) return;
      const cf = conflicts(cap, c);
      rebind(cap, c);
      setNote(`${c} → ${allActions().find((a) => a.id === cap)?.label}` + (cf.length ? ` (removed from: ${cf.map((a) => a.label).join(", ")})` : ""));
      setCap(null);
    };
    window.addEventListener("keydown", kd, true);
    return () => window.removeEventListener("keydown", kd, true);
  }, [cap]);
  if (!open) return null;
  const groups = new Map<string, ReturnType<typeof allActions>>();
  for (const a of allActions()) { const g = groups.get(a.scope) || []; g.push(a); groups.set(a.scope, g); }
  return (
    <div className="t2-dialog-bg" onClick={() => useApp.setState({ dialog: null })}>
      <div className="t2-dialog shortcuts" onClick={(e) => e.stopPropagation()}>
        <h3>Keyboard shortcuts</h3>
        <p className="dim">Click a shortcut, then press the new keys (Esc cancels). A key already used in the same mode moves to the new action.</p>
        {note ? <p className="note">{note}</p> : null}
        {[...groups].map(([scope, list]) => (
          <div key={scope}><h5>{scope === "global" ? "Everywhere" : MODES.find((m) => m.id === scope)?.label + " mode"}</h5>
            {list.map((a) => (
              <div className="krow" key={a.id} data-action={a.id}>
                <span>{a.label}</span>
                <button className={cap === a.id ? "cap" : ""} onClick={() => setCap(a.id)}>{cap === a.id ? "press keys…" : combosOf(a.id).join(", ") || "—"}</button>
              </div>
            ))}
          </div>
        ))}
        <div className="row"><button onClick={() => { resetKeymap(); setNote("All shortcuts reset"); }}>Reset all</button><button onClick={() => useApp.setState({ dialog: null })}>Close</button></div>
      </div>
    </div>
  );
}

// the scrub multiplier for number fields (drag a number field left / right; Shift = x10, Alt = x0.1 on top)
function ScrubMult() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((x) => x + 1); scrub.listeners.add(f); return () => { scrub.listeners.delete(f); }; }, []);
  return <span className="scrub-mult" title="Number fields: drag left / right to change the value. Multiplier per pixel / arrow key; hold Shift = x10, Alt = x0.1">↔ {MULTS.map((m) => <button key={m} data-mult={m} className={scrub.mult === m ? "on" : ""} onClick={() => setMult(m)}>×{m}</button>)}</span>;
}
