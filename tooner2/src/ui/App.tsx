// Layout + mode loading + the global key handler + test hooks.
import { focusMode, focusStat } from "../core/anim";
import { rightSlot } from "./rightSlot";
import { affInv, camView, worldAff } from "../core/geom";
import { useEffect, useState } from "react";
import { MODES, enterMode, loadedModes, modeLog, type ModeModule } from "../modes/registry";
import { registerGlobalActions, fitFrame, confirmQuit } from "./actions";
import { isDesktop, onWindowClose } from "../platform";
import { comboOf, findAction, register } from "./shortcuts";
import { ExprMakerWindow } from "./exprMaker";
import { AskDialog, FileTabs, ModePanel, PanelHead, ShortcutsDialog, StatusBar, Toolbar, TopBar } from "./Chrome";
import { RightTabs } from "./Panels";
import { pickIds, usePick } from "./pick";
import { hitTest } from "./hit";
import { DepthView, layout as depthLayout } from "./DepthView";
import { Timeline } from "./Timeline";
import { installScrub } from "./scrub";
import { RecolorDialog } from "./RecolorDialog";
import { installAudioSync } from "./audioPlayer";
import { StoryPanel } from "./StoryPanel";
import { FloatingWindows, LeftPanel, RightDock } from "./editorWindows";
import { StudioBar } from "./viewStudio";
import { useCreate } from "./createState";
import Viewport, { clientToWorld, probe, probeOverlay, renderer, worldToClient } from "./Viewport";
import { live, useApp } from "./store";
import { drawOrder } from "../core/doc";
import { readTarget } from "./directTool";
import { snapAt } from "./snap";
import { physicsAt } from "../core/physics";
import { svgToParts } from "../gen/svg";
import { addFfdLayer, applyClip, setFfdP, writeFfdKey } from "../core/ffdScene";
import { ffdParts } from "../core/deform";
import { CLIPS } from "../core/ffdLib";
import { addStickPerson } from "../core/stickPerson";
import { applyLibAnim } from "../core/motionLib";
import { MapPainter, openPainter } from "./MapPainter";
import { BrushSettingsHost, toggleBrushWin } from "./brushSettings";
import { BrushBar } from "./brushPanel";
import { GuideHost } from "./guideView";
import { StepBar } from "./stepBar";
import { Orbit3D } from "./orbit3d";
import { XfHud } from "./xfHud";
import { PartBar } from "./partPanel";
import { Guard } from "./guard";
import { TraceWindow } from "./traceWindow";
import { installRecover, keepWork } from "./recover";
import "./transformKeys";

registerGlobalActions();
const registered = new Set<string>();
function registerTools(m: ModeModule) {
  if (registered.has(m.id)) return;
  registered.add(m.id);
  for (const t of m.tools) register({ id: `tool.${m.id}.${t.id}`, label: `${t.label} tool`, scope: m.id, defaults: t.key ? [t.key] : [], run: () => useApp.setState({ tool: t.id }) });
}

// drag handle between a side panel and the viewport (width remembered; double-click = default)
const W0 = { left: 344, right: 280 }, WLIM = { left: [250, 600], right: [220, 520] };
const loadW = (k: "left" | "right") => { try { const v = +(localStorage.getItem("t2.w." + k) || 0); return v ? Math.min(WLIM[k][1], Math.max(WLIM[k][0], v)) : W0[k]; } catch { return W0[k]; } };
function Splitter({ side, width, onWidth }: { side: "left" | "right"; width: number; onWidth: (w: number) => void }) {
  const set = (w: number) => { const v = Math.round(Math.min(WLIM[side][1], Math.max(WLIM[side][0], w))); onWidth(v); try { localStorage.setItem("t2.w." + side, String(v)); } catch { /* fine */ } };
  return <div className={"t2-split " + side} title="Drag to resize (double-click = default)" onDoubleClick={() => set(W0[side])}
    onPointerDown={(e) => { const x0 = e.clientX, w0 = width, el = e.currentTarget; el.setPointerCapture(e.pointerId);
      const mv = (ev: PointerEvent) => set(w0 + (side === "left" ? ev.clientX - x0 : x0 - ev.clientX));
      const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); };
      el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); }} />;
}

const lastTool = new Map<string, string>();      // the tool each mode had when you left it
export default function App() {
  const mode = useApp((s) => s.mode), depth = useApp((s) => s.depthView), timeline = useApp((s) => s.timeline), story = useApp((s) => s.story);
  const [lw, setLw] = useState(() => loadW("left")), [rw, setRw] = useState(() => loadW("right")), createOn = useCreate((q) => q.on || q.views), tool = useApp((s) => s.tool);      // K2a: the canvas is inside the Character Editor (Create step)
  useEffect(() => { installScrub(); installRecover(); }, []);
  useEffect(() => {      // every button / checkbox / option clicked flashes, so a click always shows it happened (on / off states stay as their own style)
    const on = (e: Event) => { const el = (e.target as HTMLElement | null)?.closest?.("button, label.chk, .seg button, select") as HTMLElement | null; if (!el) return; el.classList.remove("t2-clicked"); void el.offsetWidth; el.classList.add("t2-clicked"); window.setTimeout(() => el.classList.remove("t2-clicked"), 450); };
    document.addEventListener("click", on, true); return () => document.removeEventListener("click", on, true);
  }, []);
  useEffect(() => useApp.subscribe((s, p) => { if (s.modeReady && (s.tool !== p.tool || s.modeReady !== p.modeReady)) lastTool.set(s.mode, s.tool); }), []);
  useEffect(() => installAudioSync(), []);      // sounds play with the timeline      // every number field is also a drag slider
  useEffect(() => {
    let alive = true;
    useApp.setState({ modeReady: false });
    enterMode(mode).then((m) => {
      if (!alive) return;
      registerTools(m);
      const tool = useApp.getState().tool, last = lastTool.get(mode);      // owner 2026-12-09: back in a mode = its last tool (Animate stays on the FFD Editor)
      useApp.setState({ modeReady: true, tool: last && m.tools.some((t) => t.id === last) ? last : m.start ? m.start : m.tools.some((t) => t.id === tool) ? tool : m.tools[0]?.id ?? "select" });
    }).catch((e) => useApp.getState().say("Could not load the mode: " + e));
    return () => { alive = false; };
  }, [mode]);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (useApp.getState().ask) { if (e.key === "Escape") useApp.getState().ask!.resolve("Cancel"); return; }      // the save question is open
      if (useApp.getState().dialog && e.key !== "Escape") return;
      if (e.key === "Escape" && useApp.getState().dialog) { useApp.setState({ dialog: null }); return; }
      const c = comboOf(e);
      if (!c) return;
      const t = e.target as HTMLElement;
      const typing = t && ((t.tagName === "INPUT" && !["range", "checkbox", "color", "button", "radio"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);      // sliders / checkboxes do not swallow shortcuts
      if (typing && !/^Ctrl\+(S|O)$/.test(c) && c !== "Escape") return;      // fields keep their own keys (typing, their own undo)
      const a = findAction(c, useApp.getState().mode);
      if (!a) return;
      if (a.id !== "paste") e.preventDefault();      // (Ctrl+V: the browser's own paste event brings pictures from outside, ui/actions.ts)
      a.run();
    };
    const noReload = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); if (k === "f5" && !e.repeat) toggleBrushWin();      /* BR1: F5 = Brush Settings (as in Photoshop) */ if (k === "f5" || ((e.ctrlKey || e.metaKey) && (k === "r" || k === "p" || k === "u" || (e.shiftKey && (k === "i" || k === "j" || k === "c")))) || (e.altKey && (k === "arrowleft" || k === "arrowright")) || k === "browserback" || k === "browserforward" || k === "browserrefresh" || k === "f12") { e.preventDefault(); if (!((e.ctrlKey || e.metaKey) && !e.shiftKey && k === "u")) e.stopPropagation(); } };      // (Ctrl+U goes on to the shortcuts: Face Puppet, as in Cartoon Animator)      // + print, view source, dev tools, back / forward      // F5 / Ctrl+R would reload the page and lose the open work
    window.addEventListener("keydown", noReload, true);
    // no browser right-click menu anywhere (Reload / Back / Inspect / Save page...): it lost the open work. Text boxes keep copy / paste
    const noMenu = (e: MouseEvent) => { const t = e.target as HTMLElement | null; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && (t as HTMLInputElement).type !== "range") return; e.preventDefault(); };
    window.addEventListener("contextmenu", noMenu, true);
    const noBack = (e: MouseEvent) => { if (e.button === 3 || e.button === 4) e.preventDefault(); };      // mouse back / forward buttons
    window.addEventListener("mouseup", noBack, true); window.addEventListener("auxclick", noBack, true);
    const unload = (e: BeforeUnloadEvent) => { if (useApp.getState().snapTabs().some((t) => t.dirty)) { e.preventDefault(); e.returnValue = ""; } };      // browser: warn before leaving with unsaved files
    if (!isDesktop()) window.addEventListener("beforeunload", unload);
    void onWindowClose(confirmQuit);      // desktop: the close button asks to save
    window.addEventListener("keydown", kd);
    requestAnimationFrame(() => requestAnimationFrame(fitFrame));
    return () => { window.removeEventListener("keydown", kd); window.removeEventListener("keydown", noReload, true); window.removeEventListener("contextmenu", noMenu, true); window.removeEventListener("mouseup", noBack, true); window.removeEventListener("auxclick", noBack, true); window.removeEventListener("beforeunload", unload); };
  }, []);

  return (
    <div className="t2-app">
      <Guard name="The top bar"><TopBar />
      <FileTabs />
      <StepBar /></Guard>
      <div className="t2-main">
        <div className="t2-left" style={{ width: lw }}><Guard name="The tool bar"><Toolbar /></Guard><div className="t2-leftpanel"><Guard name="This panel"><LeftPanel fallback={<><PanelHead /><ModePanel /></>} /></Guard></div></div>
        <Splitter side="left" width={lw} onWidth={setLw} />
        <div className="t2-center"><Guard name="The view bar"><StudioBar />{(tool === "paintbrush" || tool === "eraser") && !createOn ? <BrushBar /> : null}</Guard><div className="t2-vpwrap">{createOn ? <div className="t2-vp-away" /> : <Guard name="The canvas"><Viewport /></Guard>}<Guard name="The 3D view"><Orbit3D /></Guard><Guard name="The part bar"><XfHud /><PartBar /></Guard></div><Guard name="The map painter"><MapPainter /></Guard>{depth ? <Guard name="The depth view"><DepthView /></Guard> : null}{story ? <Guard name="Story"><StoryPanel /></Guard> : null}{timeline ? <Guard name="The timeline"><Timeline /></Guard> : null}</div>
        <Splitter side="right" width={rw} onWidth={setRw} />
        <div className="t2-right" style={{ width: rw }}><Guard name="This panel"><RightSide /></Guard></div>
      </div>
      <StatusBar />
      <Guard name="This window"><ShortcutsDialog /><ExprMakerWindow />
      <RecolorDialog />
      <BrushSettingsHost />
      <GuideHost /><TraceWindow /></Guard>
      <AskDialog />
      <Guard name="An editor window"><FloatingWindows /></Guard>
    </div>
  );
}

// test / debugging hooks (tiny; also handy in the desktop app's dev tools)
Object.assign(window as unknown as Record<string, unknown>, {
  __t2: { pickState: () => usePick.getState().hover, pickAtClient: (cx: number, cy: number) => { const s = useApp.getState(), [wx, wy] = clientToWorld(cx, cy), h = hitTest(s.doc.scene, wx, wy, 4 / s.view.zoom); return h ? pickIds(s.doc.scene, h, {}) : []; }, useApp, worldAff, affInv, camView, probe, probeOverlay, modeLog, loadedModes, MODES, live, clientToWorld, worldToClient, renderer: () => renderer, svgObjects: (src: string) => svgToParts(src).parts.map((q) => q.obj), openPainter, keepWork, physicsAt: (f: number) => Object.fromEntries(physicsAt(useApp.getState().doc.scene, f) ?? []), depthLayout, snapAt: (x: number, y: number) => snapAt(useApp.getState().doc.scene, x, y, useApp.getState().view.zoom), anchorsOf: (id: string) => readTarget(useApp.getState().doc.scene, { kind: "shape", id })?.sp.flatMap((q) => q.nodes.map((v) => [v.x, v.y])) ?? [], drawOrderNames: () => drawOrder(useApp.getState().doc.scene).map((n) => n.name), idle: () => renderer?.idle() ?? Promise.resolve(), focusMode, focusStat, boot: performance.now(),
    ffd: { applyClip, addFfdLayer, writeFfdKey, setFfdP, ffdParts, clips: () => CLIPS.map((c) => c.id), svgParts: (src: string) => svgToParts(src).parts, svgDoc: (src: string) => { const r = svgToParts(src); return { parts: r.parts, box: r.box }; }, addStickPerson, applyLibAnim, lib: async () => (await import("../data/stickrigLib.json")).default } },
});
// the right sidebar: the scene list + properties, unless the mode's own tool takes it (rightSlot; V5.1 3D Motion). Re-rendered when a
// mode has loaded, so a slot its module sets is seen
function RightSide() {
  useApp((s) => s.mode); useApp((s) => s.modeReady);
  const C = rightSlot.C, base = <RightTabs />;
  return C ? <C fallback={base} /> : <RightDock base={base} />;      // P1: editors docked on the right are tabs next to Scene
}
