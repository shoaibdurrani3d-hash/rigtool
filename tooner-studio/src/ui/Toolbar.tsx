import { LIGHT_PRESETS } from "../engine/lighting";
import { importSvgLayersFlow } from "./svgLayersFlow";
import { lazy, Suspense, useState } from "react";
import { SR } from "../core/sr";
import { newProject } from "../engine/project";
import type { Project } from "../engine/types";
import { bridge, download, imageSize, pickFile, readAsDataURL } from "./bridge";
const ExportDialog = lazy(() => import("./ExportDialog"));
const StoryDialog = lazy(() => import("./StoryDialog"));
const StoryNodes = lazy(() => import("./StoryNodes"));
import { usePanelStore, useStore } from "./store";
import { importArtFlow, pickArt } from "./RigPanel";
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
// objects go to the library (the Objects tab), not straight into the scene
export async function importPropFlow() {
  const f = await pickArt();
  if (!f) return;
  try {
    const { assetFromFile, saveAsset } = await import("./assetLib");
    await saveAsset(await assetFromFile(f.name, f.data));
    useStore.getState().setLibTab("obj");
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
  const heads = st.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  // a rig selected (or a kit dropped with one rig in the scene): the kit goes on that rig's head
  const host = sel && (sel.kind === "character" || sel.kind === "rig") ? sel.id : v !== "legacy" && heads.length === 1 && heads[0].kind === "rig" ? heads[0].id : null;
  if (v === "legacy") { st.addFace(host ? "" : "Man", host); return; }
  if (v === "kit") { await st.addFaceKit(null, null, host); return; }
  if (v === "kit-template") { const { KIT_TEMPLATE } = await import("../facekit/kitTemplate"); download("tooner-face-kit.svg", new Blob([KIT_TEMPLATE], { type: "image/svg+xml" })); return; }
  if (v === "kit-svg") {
    const f = await pickArt();
    if (!f) return;
    await st.addFaceKit(new TextDecoder().decode(new Uint8Array(f.data)), f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "My face kit"), host);
    return;
  }
}
export default function Toolbar() {
  const s = usePanelStore();
  const [showExport, setShowExport] = useState(false);
  const [showStory, setShowStory] = useState(false);
  const [showNodes, setShowNodes] = useState(false);
  const gizmoSpace = useStore((s) => s.gizmoSpace), gizmoSize = useStore((s) => s.gizmoSize);
  const showMap = useStore((q) => q.showMap);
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
          <option value="legacy">Legacy: character pack faces</option>
        </select>
        <button onClick={() => importArtFlow()} title="Import your own character art (SVG from Illustrator, layered PSD or PNG) and rig it">+ Rig my art</button>
        <button onClick={importBackgroundFlow} title="Import a background image">+ Background</button>
        <button onClick={importSvgLayersFlow} title="SVG as vector layers: each top-level group (Illustrator layer: sky, hills, house…) becomes an editable, animatable vector layer that keeps its colours and gradients">+ SVG layers</button>
        <button onClick={importPropFlow} title="Import an object, sprite sheet or SVG into your library (the Objects tab); click or drag it from there into the scene. Old: animate or attach to a character's hand / head">+ Object</button>
        <select className="lightsel" value="" title="Add a light: a sun with shadows, a lamp / fire glow, or an overall level. Pick a time of day" onChange={(e) => { const v = e.target.value; e.target.value = ""; if (v) s.addLight(v); }}>
          <option value="">+ Light</option>
          {LIGHT_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.type === "point" ? "💡 " : p.type === "ambient" ? "◐ " : "☀ "}{p.name}</option>)}
        </select>
        <button onClick={importAudioFlow} title="Import audio (MP3, WAV, OGG, M4A): dialogue, music, effects">+ Audio</button>
        <button onClick={() => s.deleteSelected()} disabled={!s.selection && !s.selectedClip}>Delete</button>
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.past.length} title="Undo (Ctrl+Z)">Undo</button>
        <button onClick={s.redo} disabled={!s.future.length} title="Redo (Ctrl+Y)">Redo</button>
      </div>
      <div className="group">
        <button className={s.cameraMode ? "on" : ""} onClick={() => s.setCameraMode(!s.cameraMode)} title="Camera mode (C): drag to orbit, Shift+drag to pan, wheel to dolly">🎥 Camera</button>
        <button className={s.autoKey ? "on rec" : ""} onClick={() => s.setAutoKey(!s.autoKey)} title="Auto-key: any change to the camera is recorded as a keyframe at the playhead (move the playhead, move the camera: it animates)">⏺ Auto-key</button>
        <select value={s.viewName === "Free" ? "free" : s.viewName.toLowerCase()} title="Viewport view (Blender's numpad: 1 front · Ctrl+1 back · 3 right · Ctrl+3 left · 7 top · Ctrl+7 bottom · 0 camera). The shot camera is not changed." onChange={(e) => { if (e.target.value !== "free") s.setViewPreset(e.target.value as Parameters<typeof s.setViewPreset>[0]); }}>
          <option value="camera">View: through the camera</option><option value="front">Front</option><option value="back">Back</option><option value="left">Left</option><option value="right">Right</option><option value="top">Top</option><option value="bottom">Bottom</option><option value="free" disabled>Free (orbiting)</option>
        </select>
      </div>
      <div className="group gizmo-ctl" title="Gizmo: Local (along the bone) / World (scene axes) — Q · size — [ and ] · hold Shift while dragging to move / turn slowly"><button className={"giz-space" + (gizmoSpace === "local" ? " on" : "")} onClick={() => useStore.getState().setGizmoSpace("local")}>Local</button><button className={"giz-space" + (gizmoSpace === "world" ? " on" : "")} onClick={() => useStore.getState().setGizmoSpace("world")}>World</button><input className="giz-size" type="range" min={0.8} max={3.5} step={0.1} value={gizmoSize} onChange={(e) => useStore.getState().setGizmoSize(Number(e.target.value))} /></div><div className="group"><button className={"map-btn" + (showMap ? " on" : "")} onClick={() => useStore.getState().setShowMap(!showMap)} title="World map: the scene from above (or a small 3D view): characters, objects, lights, the camera and where it goes">🗺 Map</button><button className="story-btn" onClick={() => setShowStory(true)} title="Story: a script (and your voice audio) becomes a whole scene: cast, lip sync, expressions, actions, captions, shots and cuts">📜 Story</button><button className="nodes-btn" onClick={() => setShowNodes(true)} title="Story Nodes: build the story from nodes (characters, camera, light, shots, actions, When / If / Then logic), like ComfyUI">🧩 Nodes</button></div>
      <div className="title">{title}</div>
      <button className="primary" onClick={() => setShowExport(true)}>Export</button>
      {showStory && <Suspense fallback={null}><StoryDialog onClose={() => setShowStory(false)} /></Suspense>}
      {showNodes && <Suspense fallback={null}><StoryNodes onClose={() => setShowNodes(false)} /></Suspense>}
      {showExport && <Suspense fallback={null}><ExportDialog onClose={() => setShowExport(false)} /></Suspense>}
    </div>
  );
}
