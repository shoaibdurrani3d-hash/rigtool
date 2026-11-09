import { lazy, Suspense, useState } from "react";
import { SR } from "../core/sr";
import { newProject } from "../engine/project";
import type { Project } from "../engine/types";
import { bridge, download, imageSize, pickFile, readAsDataURL } from "./bridge";
const ExportDialog = lazy(() => import("./ExportDialog"));
import { usePanelStore, useStore } from "./store";
import { STARTER_SETS, TEMPLATE_SVG } from "../facerig/sets";
import { importArtFlow, pickArt } from "./RigPanel";
import { artFromFile } from "../rig/importArt";
import { bufferOf, peaksOf } from "./audio";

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

// objects / props: PNG, JPG or SVG
export async function importPropFlow() {
  const f = await pickArt();
  if (!f) return;
  try {
    const art = await artFromFile(f.name, f.data);
    const items = art.parts.flatMap((q) => q.items);
    if (!items.length) throw new Error("nothing to draw");
    useStore.getState().addProp(items, art.width, art.height, f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "Object"));
  } catch (e) { alert("Could not import the object: " + (e as Error).message); }
}
export async function importAudioFlow() {
  let name = "Audio", src: string | null = null;
  if (bridge) { const r = await bridge.importAudio(); if (!r) return; name = r.name; src = r.dataUrl; }
  else { const f = await pickFile("audio/*"); if (!f) return; name = f.name; src = await readAsDataURL(f); }
  const buf = await bufferOf(src);
  if (!buf) { alert("Could not read this audio file (try WAV or MP3)."); return; }
  useStore.getState().addAudio(src, name.replace(/\.[^.]+$/, ""), buf.duration, peaksOf(buf));
}
export async function importBackgroundFlow() {
  let name = "Background", src: string | null = null;
  if (bridge) { const r = await bridge.importImage(); if (!r) return; name = r.name; src = r.dataUrl; }
  else { const f = await pickFile("image/*"); if (!f) return; name = f.name; src = await readAsDataURL(f); }
  const { w, h } = await imageSize(src);
  useStore.getState().addImage(src, w, h, name.replace(/\.[^.]+$/, ""));
}

async function addFace(v: string) {
  const st = useStore.getState();
  const sel = st.project.layers.find((l) => l.id === st.selection);
  const host = sel && (sel.kind === "character" || sel.kind === "rig") ? sel.id : null;
  if (v === "legacy") { st.addFace(host ? "" : "Man", host); return; }
  if (v === "kit") { await st.addFaceKit(null, null, host); return; }
  if (v === "kit-template") { const { KIT_TEMPLATE } = await import("../facekit/kitTemplate"); download("tooner-face-kit.svg", new Blob([KIT_TEMPLATE], { type: "image/svg+xml" })); return; }
  if (v === "kit-svg") {
    const f = await pickArt();
    if (!f) return;
    await st.addFaceKit(new TextDecoder().decode(new Uint8Array(f.data)), f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "My face kit"), host);
    return;
  }
  if (v === "template") { download("tooner-face-template.svg", new Blob([TEMPLATE_SVG], { type: "image/svg+xml" })); return; }
  if (v === "svg") {
    const f = await pickArt();
    if (!f) return;
    await st.addFaceRig({ svg: new TextDecoder().decode(new Uint8Array(f.data)), name: f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "My face") }, host);
    return;
  }
  await st.addFaceRig({ set: v }, host);
}
export default function Toolbar() {
  const s = usePanelStore();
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
        <select className="facesel" value="" title="Add a face rig (expressions, emotions, lip sync). With a character selected, the face sits on its head" onChange={(e) => { const v = e.target.value; e.target.value = ""; if (v) addFace(v); }}>
          <option value="">+ Face</option>
          <option value="kit">Face kit (premade: your eyes + mouth set)</option>
          <option value="kit-svg">Your face kit SVG…</option>
          <option value="kit-template">Download the face kit template (SVG)</option>
          <option disabled>──────────</option>
          {STARTER_SETS.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
          <option value="svg">Your SVG face…</option>
          <option value="template">Download the template SVG</option>
          <option value="legacy">Character pack (classic faces)</option>
        </select>
        <button onClick={() => importArtFlow()} title="Import your own character art (SVG from Illustrator, layered PSD or PNG) and rig it">+ Rig my art</button>
        <button onClick={importBackgroundFlow} title="Import a background image">+ Background</button>
        <button onClick={importPropFlow} title="Import an object (PNG, JPG or SVG) to animate or attach to a character's hand / head">+ Object</button>
        <button onClick={importAudioFlow} title="Import audio (MP3, WAV, OGG, M4A): dialogue, music, effects">+ Audio</button>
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
      {showExport && <Suspense fallback={null}><ExportDialog onClose={() => setShowExport(false)} /></Suspense>}
    </div>
  );
}
