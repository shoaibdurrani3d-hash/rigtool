// Layout + mode loading + the global key handler + test hooks.
import { useEffect } from "react";
import { MODES, enterMode, loadedModes, modeLog, type ModeModule } from "../modes/registry";
import { registerGlobalActions, fitFrame } from "./actions";
import { comboOf, findAction, register } from "./shortcuts";
import { ModePanel, ShortcutsDialog, StatusBar, Toolbar, TopBar } from "./Chrome";
import { Inspector, Outliner } from "./Panels";
import Viewport, { clientToWorld, probe, probeOverlay, renderer, worldToClient } from "./Viewport";
import { live, useApp } from "./store";

registerGlobalActions();
const registered = new Set<string>();
function registerTools(m: ModeModule) {
  if (registered.has(m.id)) return;
  registered.add(m.id);
  for (const t of m.tools) register({ id: `tool.${m.id}.${t.id}`, label: `${t.label} tool`, scope: m.id, defaults: t.key ? [t.key] : [], run: () => useApp.setState({ tool: t.id }) });
}

export default function App() {
  const mode = useApp((s) => s.mode);
  useEffect(() => {
    let alive = true;
    useApp.setState({ modeReady: false });
    enterMode(mode).then((m) => {
      if (!alive) return;
      registerTools(m);
      const tool = useApp.getState().tool;
      useApp.setState({ modeReady: true, tool: m.tools.some((t) => t.id === tool) ? tool : m.tools[0]?.id ?? "select" });
    }).catch((e) => useApp.getState().say("Could not load the mode: " + e));
    return () => { alive = false; };
  }, [mode]);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (useApp.getState().dialog && e.key !== "Escape") return;
      if (e.key === "Escape" && useApp.getState().dialog) { useApp.setState({ dialog: null }); return; }
      const c = comboOf(e);
      if (!c) return;
      const t = e.target as HTMLElement;
      const typing = t && ((t.tagName === "INPUT" && !["range", "checkbox", "color", "button", "radio"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);      // sliders / checkboxes do not swallow shortcuts
      if (typing && !/^Ctrl\+(S|O)$/.test(c) && c !== "Escape") return;      // fields keep their own keys (typing, their own undo)
      const a = findAction(c, useApp.getState().mode);
      if (!a) return;
      e.preventDefault();
      a.run();
    };
    window.addEventListener("keydown", kd);
    requestAnimationFrame(() => requestAnimationFrame(fitFrame));
    return () => window.removeEventListener("keydown", kd);
  }, []);

  return (
    <div className="t2-app">
      <TopBar />
      <div className="t2-main">
        <div className="t2-left"><Toolbar /><ModePanel /></div>
        <Viewport />
        <div className="t2-right"><Outliner /><Inspector /></div>
      </div>
      <StatusBar />
      <ShortcutsDialog />
    </div>
  );
}

// test / debugging hooks (tiny; also handy in the desktop app's dev tools)
Object.assign(window as unknown as Record<string, unknown>, {
  __t2: { useApp, probe, probeOverlay, modeLog, loadedModes, MODES, live, clientToWorld, worldToClient, renderer: () => renderer, idle: () => renderer?.idle() ?? Promise.resolve(), boot: performance.now() },
});
