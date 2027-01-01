// Top bar (modes, file, undo), left toolbar (the mode's tools), status bar, shortcuts dialog.
import { MULTS, scrub, setMult } from "./scrub";
import { useEffect, useState } from "react";
import { MODES, activeMode, loadedModes, modeLog } from "../modes/registry";
import { allActions, applyKeySet, combosOf, comboOf, conflicts, CTA_KEYS, onKeymapChange, rebind, resetKeymap } from "./shortcuts";
import { closeFile, fitFrame, fitNodes, newFile, openDoc, saveDoc } from "./actions";
import type React from "react";
import { IMPORT_ACCEPT, importFiles } from "./importArt";
import { live, useApp } from "./store";
import { meshView, preview, renderer, setBendMesh, setGpuDraw, setMeshView, setPreviewMode } from "./Viewport";
import { skinMode } from "../core/skin";
import { focusStat } from "../core/anim";
import { onSnapChange, setSnap, snapOpts } from "./snap";
import { toolsFor, useCharMode } from "./charMode";
import { STEPS, stepNow, useStep } from "./stepBar";
import { WindowsList } from "./editorWindows";
import { pickAndTrace } from "./traceWindow";
import { GuideButton } from "./guideView";
import { toggleOrbit, useOrbit } from "./orbit3d";

// a top-bar menu (File / Edit / View): click = open, a click outside or on an item = close
function Menu({ label, cls, children }: { label: string; cls: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".t2-menu." + cls)) setOpen(false); }; window.addEventListener("pointerdown", c); return () => window.removeEventListener("pointerdown", c); }, [open, cls]);
  return <span className={"t2-menu " + cls}><button className={"t2-menubtn" + (open ? " on" : "")} data-menu={cls} onClick={() => setOpen(!open)}>{label} ▾</button>
    {open ? <div className="t2-menupop" role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest("button:not(.keep), label.mi")) setTimeout(() => setOpen(false), 0); }}>{children}</div> : null}</span>;
}
const perfLS = "t2.perf";
export const perfOn = () => { try { return localStorage.getItem(perfLS) === "1"; } catch { return false; } };
export function TopBar() {
  const mode = useApp((s) => s.mode), dirty = useApp((s) => s.dirty), name = useApp((s) => s.doc.meta.name), h = useApp((s) => s.history), tabs = useApp((s) => s.tabs.length);
  const tl = useApp((s) => s.timeline), story = useApp((s) => s.story), depth = useApp((s) => s.depthView), o3 = useOrbit((q) => q.on), [, tick] = useState(0);
  useEffect(() => onSnapChange(() => tick((v) => v + 1)), []);
  const s = useApp.getState(), re = () => tick((v) => v + 1);
  const ck = (on: boolean) => <span className="ck">{on ? "✓" : ""}</span>;
  return (
    <div className="t2-top">
      <span className="logo">Tooner 2</span><span className="t2-build" data-build={__T2_BUILD__} title={"The build that is open: the day it was built and its commit (" + __T2_BUILD__ + "). The newest installer shows the same label in its build notes."}>{__T2_BUILD__}</span>
      <Menu label="File" cls="m-file">
        <div className="mh"><GuideButton id="files" />Files</div>
        <button className="file-new" onClick={newFile}><span className="ck" />New<span className="key">Ctrl+N</span></button>
        <button className="file-open" onClick={() => void openDoc()}><span className="ck" />Open…<span className="key">Ctrl+O</span></button>
        <label className="file-import mi" title="Import an SVG, a picture (PNG / JPEG / WebP) or a Photoshop file (PSD: every layer comes in as its own layer) onto the canvas"><input type="file" multiple accept={IMPORT_ACCEPT} hidden onChange={(e) => { void importFiles(e.target.files); e.target.value = ""; }} /><span className="ck" />Import…</label>
        <button className="file-trace" title="A drawing or photo (PNG, JPEG) becomes flat vector shapes you can colour, bend and rig" onClick={() => pickAndTrace()}><span className="ck" />Picture to shapes…</button>
        <hr />
        <button className="save" onClick={() => void saveDoc()}><span className="ck" />Save{dirty ? " •" : ""}<span className="key">Ctrl+S</span></button>
        <button className="save-as" onClick={() => void saveDoc(true)}><span className="ck" />Save as…<span className="key">Ctrl+Shift+S</span></button>
        <button className="save-psd" title="The scene as it looks at the playhead, as a Photoshop file: one PSD layer per layer, see-through where nothing is painted; a character or a group is a PSD group with one layer per part" onClick={() => void import("./psd").then((m) => m.savePsd())}><span className="ck" />Save as PSD (layers)…</button>
        <hr />
        <button className="file-close" onClick={() => void closeFile(useApp.getState().active)}><span className="ck" />Close file<span className="key">Ctrl+W</span></button>
      </Menu>
      <Menu label="Edit" cls="m-edit">
        <button disabled={!h.past.length} onClick={() => s.undo()}><span className="ck" />Undo<span className="key">Ctrl+Z</span></button>
        <button disabled={!h.future.length} onClick={() => s.redo()}><span className="ck" />Redo<span className="key">Ctrl+Shift+Z</span></button>
        <hr />
        <button className="keys" onClick={() => useApp.setState({ dialog: "shortcuts" })}><span className="ck" />Keyboard shortcuts…<span className="key">F1</span></button>
      </Menu>
      <Menu label="View" cls="m-view">
        <button className={"timeline-toggle" + (tl ? " on" : "")} onClick={() => useApp.setState({ timeline: !tl })}>{ck(tl)}Timeline<span className="key">Shift+T</span></button>
        <button className={"story-toggle" + (story ? " on" : "")} onClick={() => useApp.setState({ story: !story })}>{ck(story)}Story</button>
        <button className={"orbit-toggle" + (o3 ? " on" : "")} onClick={() => toggleOrbit()}>{ck(o3)}3D view (orbit)<span className="key">Alt+3</span></button>
        <button className={"depth-toggle" + (depth ? " on" : "")} onClick={() => useApp.setState({ depthView: !depth })}>{ck(depth)}Depth view<span className="key">Ctrl+Shift+D</span></button>
        <hr /><button className="fit-frame" onClick={fitFrame}><span className="ck" />Fit the frame<span className="key">Home</span></button>
        <button className="fit-sel" onClick={() => { if (!fitNodes()) useApp.getState().say("Pick something first"); }}><span className="ck" />Fit the selection<span className="key">Shift+Home</span></button>
        <hr /><div className="mh">Snapping</div>
        <button className={"snap-toggle keep" + (snapOpts.on ? " on" : "")} onClick={() => { setSnap({ on: !snapOpts.on }); re(); }}>{ck(snapOpts.on)}Snap<span className="key">Ctrl+;</span></button>
        {(["points", "edges", "centers", "guides", "grid"] as const).map((k) => <button key={k} className={"keep snap-" + k} onClick={() => { setSnap({ [k]: !snapOpts[k] }); re(); }}>{ck(snapOpts[k])}{{ points: "Anchor points", edges: "Edges", centers: "Shape centres", guides: "Alignment guides", grid: "Grid" }[k]}</button>)}
        <hr /><div className="mh">Drawing</div>
        <button className="preview-mode keep" onClick={() => { setPreviewMode(preview.mode === "auto" ? "full" : preview.mode === "full" ? "half" : "auto"); re(); }}><span className="ck" />Preview: {preview.mode === "auto" ? "Auto" : preview.mode === "full" ? "Full" : "Half"}</button>
        <button className={"gpu-draw keep" + (renderer?.gpuOn !== false ? " on" : "")} onClick={() => { setGpuDraw(!(renderer?.gpuOn !== false)); re(); }}>{ck(renderer?.gpuOn !== false)}GPU drawing</button>
        <button className={"bend-mode keep" + (skinMode.mesh ? " on" : "")} onClick={() => { setBendMesh(!skinMode.mesh); re(); }}>{ck(skinMode.mesh)}Bend on a mesh (fast)</button>
        <button className={"mesh-view keep" + (meshView.on ? " on" : "")} onClick={() => { setMeshView(!meshView.on); re(); }}>{ck(meshView.on)}Show bend grids</button>
        <button className="perf-toggle keep" onClick={() => { try { localStorage.setItem(perfLS, perfOn() ? "0" : "1"); } catch { /* */ } re(); }}>{ck(perfOn())}Performance numbers (status bar)</button>
      </Menu>
      <Menu label="Windows" cls="m-win"><WindowsList /></Menu>
      <span className="t2-topsep" />
      <div className="modes" role="tablist">
        {MODES.map((m, i) => (
          <button key={m.id} role="tab" data-mode={m.id} className={mode === m.id ? "on" : ""} title={`${m.label} (Ctrl+${i + 1}) — ${m.stage}`} onClick={() => useApp.setState({ mode: m.id })}>{m.label}</button>
        ))}
      </div>
      <div className="file">
        {tabs < 2 ? <span className="docname">{name}{dirty ? " •" : ""}</span> : null}
        <button className="undo" disabled={!h.past.length} onClick={() => s.undo()} title="Undo (Ctrl+Z)">↶</button>
        <button className="redo" disabled={!h.future.length} onClick={() => s.redo()} title="Redo (Ctrl+Shift+Z)">↷</button>
        <span className="t2-topsep" />
        <PlayButton />
      </div>
    </div>
  );
}

// open files: click = show it, × = close (asks to save), + = new file. Copy (Ctrl+C) in one file, paste (Ctrl+V) in another.
export function FileTabs() {
  const tabs = useApp((s) => s.tabs), active = useApp((s) => s.active), dirty = useApp((s) => s.dirty), name = useApp((s) => s.doc.meta.name);
  if (tabs.length < 2) return null;      // one file: its name is in the top bar (File > New opens a second tab)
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


// ▶ / ⏸ for the motion preview (K); the time label updates while playing
function PlayButton() {
  const playing = useApp((s) => s.playing), time = useApp((s) => Math.floor(s.time * 10) / 10);
  return (<>
    <button className={"play" + (playing ? " on" : "")} onClick={() => useApp.setState({ playing: !playing })} title="Play / pause the motion preview: wind, drift, twinkle (K)">{playing ? "⏸" : "▶"}</button>
    <button className="rewind" onClick={() => useApp.setState({ time: 0 })} title="Back to time 0 (at rest)">⏮</button>
    <span className="time">{time.toFixed(1)} s</span>
  </>);
}

// UI2 (owner 2026-12-20 mockup): the tool column - every tool with its icon AND its name, under its group's heading; only the tools of
// this mode / step. Editor windows are not here any more (Windows ▾ in the top bar).
const GROUP_LABEL: Record<string, string> = { Generate: "Generate", "Symbol tools": "Symbols" };
// owner 2026-12-20: the tool column shows FAMILIES - one Shapes button (rectangle, ellipse), one Pen button (every path editing tool),
// Paint, Deform, and in Animate / Character one Animate, Face and Character button. Click = the family's last tool; the corner ◢
// (or right-click) opens the list of its tools.
const FAM_OF: Record<string, string> = { rect: "Shapes", ellipse: "Shapes", direct: "Pen", pen: "Pen", curve: "Pen", freehand: "Pen", width: "Pen", addpt: "Pen", delpt: "Pen",
  paintbrush: "Paint", eraser: "Paint", gradient: "Paint", xform: "Deform", liquify: "Deform", cage: "Deform", modhandles: "Deform", viewffd: "Deform",
  fas: "Face", fke: "Face", hturn: "Face", fpup: "Face", bones: "Character", stage: "Character",
  ffd: "Animate", fbones: "Animate", fpose: "Animate", spring: "Animate", pilot: "Animate", cmask: "Animate" };
const FAM_ICON: Record<string, string> = { Shapes: "▭", Pen: "✒", Paint: "🖌", Deform: "⌇", Face: "🙂", Character: "🦴", Animate: "⏺" };
export const famOf = (t: { id: string; group?: string }) => FAM_OF[t.id] ?? t.group ?? "Tools";
const famLast: Record<string, string> = (() => { try { return JSON.parse(localStorage.getItem("t2.famLast") || "{}"); } catch { return {}; } })();
export function Toolbar() {
  const tool = useApp((s) => s.tool), ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode);
  const m0 = ready ? activeMode() : null, cm = useCharMode((q) => q.mode);
  const m = m0 && mode === "character" ? { ...m0, tools: toolsFor(m0.tools, cm) } : m0;      // Character mode shows only the step's tools
  const [, tick] = useState(0), [fly, setFly] = useState<{ fam: string; x: number; y: number } | null>(null);
  useEffect(() => onKeymapChange(() => tick((x) => x + 1)), []);
  useEffect(() => { if (!fly) return; const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".tl-fly")) setFly(null); }; window.addEventListener("pointerdown", off, true); return () => window.removeEventListener("pointerdown", off, true); }, [fly]);
  if (!m) return <div className="t2-tools rail"><div className="dim">…</div></div>;
  const key = (id: string) => combosOf("tool." + mode + "." + id)[0] || "";
  const t0 = m.tools.find((t) => t.id === tool); if (t0 && !t0.hidden) { const f = famOf(t0); if (famLast[mode + ":" + f] !== t0.id) { famLast[mode + ":" + f] = t0.id; try { localStorage.setItem("t2.famLast", JSON.stringify(famLast)); } catch { /* fine */ } } }
  const fams = [...new Set(m.tools.map(famOf))];
  const pick = (id: string) => { useApp.setState({ tool: id }); setFly(null); };
  const open = (fam: string, el: HTMLElement) => { const r = el.getBoundingClientRect(); setFly(fly?.fam === fam ? null : { fam, x: r.right + 4, y: r.top }); };
  return (
    <div className="t2-tools rail labelled fams">
      {fams.map((fam) => {
        const list = m.tools.filter((t) => famOf(t) === fam), shown = list.filter((t) => !t.hidden); if (!shown.length) return <span key={fam} className="rail-hidden">{list.map((t) => <button key={t.id} data-tool={t.id} tabIndex={-1} aria-hidden onClick={() => pick(t.id)} />)}</span>;
        const cur = shown.find((t) => t.id === tool) ?? shown.find((t) => t.id === famLast[mode + ":" + fam]) ?? shown[0], on = list.some((t) => t.id === tool), many = shown.length > 1;
        return (
          <div key={fam} className={"tgroup" + (on ? " hot" : "")} data-group={fam} data-fam={fam}>
            <button data-tool={cur.id} data-rail={fam} className={"rail-btn rail-tool tl-btn" + (on ? " on" : "") + (many ? " many" : "")} title={`${many ? fam + ": " : ""}${cur.label}${key(cur.id) ? " (" + key(cur.id) + ")" : ""} - ${cur.hint}${many ? "\nRight-click or ◢ = all " + fam + " tools" : ""}`}
              onClick={() => pick(cur.id)} onContextMenu={(e) => { if (many) { e.preventDefault(); open(fam, e.currentTarget); } }}>
              <span className="ic">{cur.icon ?? FAM_ICON[fam] ?? GROUP_ICONS[cur.group ?? ""] ?? "•"}</span><span className="tl-name">{many ? GROUP_LABEL[fam] ?? fam : cur.label}</span>
              {many ? <span className="tl-more" title={"All " + fam + " tools"} onClick={(e) => { e.stopPropagation(); open(fam, e.currentTarget.parentElement as HTMLElement); }}>◢</span> : null}
            </button>
            <span className="rail-hidden">{list.filter((t) => t.id !== cur.id).map((t) => <button key={t.id} data-tool={t.id} className={tool === t.id ? "on" : ""} tabIndex={-1} aria-hidden onClick={() => pick(t.id)} />)}</span>
            {fly?.fam === fam ? <div className="tl-fly" style={{ left: fly.x, top: fly.y }}><div className="mh">{fam}</div>{shown.map((t) => <button key={t.id} data-fly={t.id} className={tool === t.id ? "on" : ""} onClick={() => pick(t.id)}><span className="ic">{t.icon ?? FAM_ICON[fam] ?? "•"}</span>{t.label}<span className="key">{key(t.id)}</span></button>)}</div> : null}
          </div>);
      })}
    </div>
  );
}
const GROUP_ICONS: Record<string, string> = { Pose: "🦴", Points: "◇", Select: "➤", Shapes: "▭", Pens: "✒", Paint: "🖌", Generate: "🌲", World: "🌐", Transform: "⤧", Ground: "⛰", "Symbol tools": "✳", Animate: "⏺", Tools: "•", Light: "☀", Lights: "☀" };
// the panel header: the active tool's name + a help toggle (the long help texts are hidden unless "?" is on)
export function PanelHead() {
  const tool = useApp((s) => s.tool), ready = useApp((s) => s.modeReady), [help, setHelp] = useState(() => { try { return localStorage.getItem("t2.help") === "1"; } catch { return false; } });
  useEffect(() => { document.body.classList.toggle("t2-help", help); try { localStorage.setItem("t2.help", help ? "1" : "0"); } catch { /* fine */ } }, [help]);
  const t = ready ? activeMode()?.tools.find((q) => q.id === tool) : undefined, mode = useApp((s) => s.mode), cm = useCharMode((q) => q.mode), step = useStep((q) => q.step);
  const st = mode === "character" ? STEPS.find((q) => q.id === stepNow(step, cm)) : undefined;      // UI5: in Character mode the panel is the step's own
  return <div className="t2-panelhead"><b>{st ? st.label : t?.label ?? "Select"}</b><span className="grp dim">{st ? "" : t?.group ?? ""}</span><button className={"help-toggle" + (help ? " on" : "")} title="Show / hide the help texts" onClick={() => setHelp(!help)}>?</button></div>;
}
export function ModePanel() {
  const ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode);
  const m = ready ? activeMode() : null;
  return <div className="t2-modepanel" data-mode={mode}>{m ? <m.Panel /> : <div className="t2-loading"><i />Loading…</div>}</div>;
}

// UI3: a quiet status bar - the tool's hint and the zoom (+ the last message); the drawing numbers only with View > Performance numbers
export function StatusBar() {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 400); return () => clearInterval(t); }, []);
  const s = useApp.getState(), mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  const last = modeLog[modeLog.length - 1], t = s.modeReady ? activeMode()?.tools.find((q) => q.id === s.tool) : undefined;
  return (
    <div className="t2-status">
      <span className="st-hint" title={live.toolHint || t?.hint || ""}><b>{t?.label ?? "Select"}</b>{(live.toolHint || t?.hint) ? ": " + (live.toolHint || t?.hint) : ""}</span>
      <span className="st-zoom">zoom {Math.round(s.view.zoom * 100)}%</span>
      {focusStat.total ? <span className="focus-stat" title="Solo is on: hidden layers are not calculated while you play or scrub (export still uses everything)">◐ Focus: {focusStat.kept} of {focusStat.total} layers</span> : null}
      {perfOn() ? <>
        <span data-k="shapes">{live.items} shapes</span><span data-k="frame">frame {live.frameMs.toFixed(1)} ms · {live.fps} fps</span>
        <span>{live.calls} draw calls · {live.textures} bitmaps · {live.pages} atlas pages{live.queued ? ` · rasterising ${live.queued}` : ""}</span>
        {mem ? <span>JS {Math.round(mem.usedJSHeapSize / 1048576)} MB</span> : null}
        <span title={loadedModes().join(", ")}>modes {loadedModes().length}/7{last ? ` · ${last.ms.toFixed(0)} ms` : ""}</span><ScrubMult /></> : null}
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
        <h3><GuideButton id="shortcuts" />Keyboard shortcuts</h3>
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
        <div className="row"><button className="keys-cta" title="Cartoon Animator's keys where Tooner has the same thing. In Character and Animate mode: K = 2D Motion Key Editor, S = Sprite Editor (replace a drawing), L = Layer Editor (order), Ctrl+[ and Ctrl+] = mark in / out. Everywhere: Home / End = first / last frame. Space plays, Ctrl+K, Ctrl+U, Ctrl+B and F3 are the same already. Reset all brings Tooner's own keys back" onClick={() => { applyKeySet(CTA_KEYS); setNote("Cartoon Animator keys are on. In Character and Animate mode: K = Motion Key Editor, S = Sprite Editor, L = Layer Editor, Ctrl+[ / Ctrl+] = mark in / out. Home / End = first / last frame. In the other modes K, S and L stay as they were. Reset all = Tooner's own keys"); }}>Cartoon Animator keys</button><button onClick={() => { resetKeymap(); setNote("All shortcuts reset"); }}>Reset all</button><button onClick={() => useApp.setState({ dialog: null })}>Close</button></div>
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
