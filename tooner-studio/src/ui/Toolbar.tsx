import { useState } from "react";
import { SR } from "../core/sr";
import { newProject } from "../engine/project";
import type { Project } from "../engine/types";
import { bridge, download, imageSize, pickFile, readAsDataURL } from "./bridge";
import ExportDialog from "./ExportDialog";
import { useStore } from "./store";
import { importArtFlow } from "./RigPanel";

export async function openProjectFlow() {
  let text: string | null = null, path: string | null = null;
  if (bridge) { const r = await bridge.openProject(); if (!r) return; text = r.text; path = r.path; }
  else { const f = await pickFile(".tooner,application/json"); if (!f) return; text = await f.text(); }
  try {
    const p = JSON.parse(text) as Project;
    if (p.app !== "tooner-studio") throw new Error("not a Tooner Studio project");
    useStore.getState().load(p, path);
  } catch (e) { alert("Could not open project: " + (e as Error).message); }
}

export async function saveProjectFlow(saveAs = false) {
  const s = useStore.getState();
  const text = JSON.stringify(s.project);
  if (bridge) {
    const path = await bridge.saveProject(text, s.filePath, saveAs, s.project.name);
    if (path) s.markSaved(path);
  } else {
    download((s.project.name || "project") + ".tooner", new Blob([text], { type: "application/json" }));
    s.markSaved("download");
  }
}

export async function importBackgroundFlow() {
  let name = "Background", src: string | null = null;
  if (bridge) { const r = await bridge.importImage(); if (!r) return; name = r.name; src = r.dataUrl; }
  else { const f = await pickFile("image/*"); if (!f) return; name = f.name; src = await readAsDataURL(f); }
  const { w, h } = await imageSize(src);
  useStore.getState().addImage(src, w, h, name.replace(/\.[^.]+$/, ""));
}

export default function Toolbar() {
  const s = useStore();
  const [showExport, setShowExport] = useState(false);
  const title = (s.project.name || "Untitled") + (s.dirty ? " •" : "");
  return (
    <div className="toolbar">
      <div className="brand">Tooner<span>Studio</span></div>
      <div className="group">
        <button onClick={() => { if (!s.dirty || confirm("Discard unsaved changes?")) s.load(newProject()); }} title="New project">New</button>
        <button onClick={openProjectFlow} title="Open project">Open</button>
        <button onClick={() => saveProjectFlow(false)} title="Save (Ctrl+S)">Save</button>
        <button onClick={() => saveProjectFlow(true)}>Save As</button>
      </div>
      <div className="group">
        <select value="" onChange={(e) => { if (e.target.value) s.addCharacter(e.target.value); }} title="Add a character">
          <option value="">+ Character</option>
          {SR.CHAR_ORDER.map((k) => <option key={k} value={k}>{SR.CHAR_TYPES[k].label}</option>)}
        </select>
        <button onClick={() => importArtFlow()} title="Import your own character art (SVG from Illustrator, layered PSD or PNG) and rig it">+ Rig my art</button>
        <button onClick={importBackgroundFlow} title="Import a background image">+ Background</button>
        <button onClick={() => s.deleteSelected()} disabled={!s.selection && !s.selectedClip}>Delete</button>
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.past.length} title="Undo (Ctrl+Z)">Undo</button>
        <button onClick={s.redo} disabled={!s.future.length} title="Redo (Ctrl+Y)">Redo</button>
      </div>
      <div className="group">
        <button className={s.cameraMode ? "on" : ""} onClick={() => s.setCameraMode(!s.cameraMode)} title="Camera mode (C): drag to orbit, Shift+drag to pan, wheel to dolly">🎥 Camera</button>
      </div>
      <div className="title">{title}</div>
      <button className="primary" onClick={() => setShowExport(true)}>Export</button>
      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
    </div>
  );
}
