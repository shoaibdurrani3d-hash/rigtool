// Top bar (modes, file, undo), left toolbar (the mode's tools), status bar, shortcuts dialog.
import { useEffect, useState } from "react";
import { MODES, activeMode, loadedModes, modeLog } from "../modes/registry";
import { allActions, combosOf, comboOf, conflicts, onKeymapChange, rebind, resetKeymap } from "./shortcuts";
import { closeFile, newFile, openDoc, saveDoc } from "./actions";
import { live, useApp } from "./store";
import { onSnapChange, setSnap, snapOpts } from "./snap";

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
        <button className="file-new" onClick={newFile} title="New file in a new tab (Ctrl+N)">New</button>
        <button className="file-open" onClick={() => void openDoc()} title="Open one or more files, each in its own tab (Ctrl+O)">Open</button>
        <button className="save" onClick={() => void saveDoc()} title="Save (Ctrl+S)">Save{dirty ? " •" : ""}</button>
        <button className="save-as" onClick={() => void saveDoc(true)} title="Save as a new file (Ctrl+Shift+S)">Save as</button>
        <button disabled={!h.past.length} onClick={() => s.undo()} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!h.future.length} onClick={() => s.redo()} title="Redo (Ctrl+Shift+Z)">↷</button>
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

export function Toolbar() {
  const tool = useApp((s) => s.tool), ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode);
  const m = ready ? activeMode() : null;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [, tick] = useState(0);
  useEffect(() => onKeymapChange(() => tick((x) => x + 1)), []);
  return (
    <div className="t2-tools">
      {!m ? <div className="dim">loading…</div> : [...new Set(m.tools.map((t) => t.group ?? "Tools"))].map((grp) => {
        const list = m.tools.filter((t) => (t.group ?? "Tools") === grp), hot = list.some((t) => t.id === tool), shut = closed[grp] && !hot;
        return (
          <div key={grp} className={"tgroup" + (hot ? " hot" : "")} data-group={grp}>
            <button className="tg-head" onClick={() => setClosed({ ...closed, [grp]: !closed[grp] })}>{shut ? "▸" : "▾"} {grp}</button>
            {shut ? null : <div className="tg-list">{list.map((t) => (
              <button key={t.id} data-tool={t.id} className={tool === t.id ? "on" : ""} title={`${t.label} (${combosOf("tool." + mode + "." + t.id).join(", ") || "no key"}) — ${t.hint}`} onClick={() => useApp.setState({ tool: t.id })}>
                <span className="tl">{t.label}</span><span className="key">{combosOf("tool." + mode + "." + t.id)[0] || ""}</span>
              </button>))}</div>}
          </div>);
      })}
    </div>
  );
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
      <span>{live.calls} draw calls · {live.textures} bitmaps · {live.pages} atlas pages{live.queued ? ` · rasterising ${live.queued}` : ""}</span>
      {mem ? <span>JS {Math.round(mem.usedJSHeapSize / 1048576)} MB</span> : null}
      <span title={loadedModes().join(", ")}>modes loaded {loadedModes().length}/7{last ? ` · last switch ${last.ms.toFixed(0)} ms` : ""}</span>
      <span className="msg">{s.message}</span>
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
