import Outliner from "./Outliner";
import { useEffect, useRef, useState } from "react";
import WorldMap from "./WorldMap";
import { demoProject, useStore, type KeyRef } from "./store";
import { playAudio, stopAudio } from "./audio";
import Toolbar from "./Toolbar";
import Library from "./Library";
import Viewport from "./Viewport";
import Inspector from "./Inspector";
import Timeline from "./Timeline";
import ToolStrip, { TOOL_KEYS } from "./ToolStrip";
import { saveProjectFlow } from "./Toolbar";
import { deleteNodes, shapeOf } from "./vectorTools";
import { rigPartPaths } from "./Viewport";
import type { RigLayer } from "../engine/types";

export default function App() {
  const showMap = useStore((q) => q.showMap);
  const playing = useStore((s) => s.playing);
  const raf = useRef(0);

  // first run: open the demo scene
  useEffect(() => { useStore.getState().load(demoProject()); }, []);

  // playback clock (loops over the project length)
  useEffect(() => {
    if (!playing) { stopAudio(); return; }
    void playAudio(useStore.getState().project, useStore.getState().time);
    let last = performance.now();
    const tick = (now: number) => {
      const s = useStore.getState();
      const dur = s.totalDuration(), wa = s.project.workArea;
      let t = s.time + (now - last) / 1000;
      last = now;
      let wrapped = false;
      if (wa && wa.out > wa.in) { if (t > wa.out || t < wa.in - 0.05) { t = wa.in; wrapped = true; } }
      else if (t > dur) { t = 0; wrapped = true; }
      if (wrapped) void playAudio(s.project, t);
      s.setTime(t);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf.current); stopAudio(); };
  }, [playing]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+S saves even while typing in a field
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveProjectFlow(e.shiftKey); return; }
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
        // Esc leaves the field, so the next key works on the canvas again
        if (e.key === "Escape" || (e.key === "Enter" && tag !== "TEXTAREA")) (e.target as HTMLElement).blur();
        return;
      }
      const s = useStore.getState();
      const fd = 1 / s.project.fps;
      if (e.code === "Space") { e.preventDefault(); s.setPlaying(!s.playing); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "g") { e.preventDefault(); if (e.shiftKey) s.ungroupSelected(); else s.groupSelected(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); s.redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && s.selKeys.length) { e.preventDefault(); s.copySel(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") { e.preventDefault(); s.pasteKeys(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        // Ctrl+A: over the timeline = every key of the selected layer (or the camera); elsewhere = every object and character
        e.preventDefault();
        const tl = document.querySelector(".timeline:hover");
        if (tl) {
          const owner = s.selection || "camera", refs: KeyRef[] = [];
          tl.querySelectorAll<HTMLElement>("[data-kref]").forEach((el) => { for (const r of JSON.parse(el.dataset.kref!) as KeyRef[]) if (r.owner === owner && !refs.some((q) => q.owner === r.owner && q.track === r.track && Math.abs(q.t - r.t) < 1e-3)) refs.push(r); });
          s.setSelKeys(refs);
        } else {
          const ids = s.project.layers.filter((l) => l.visible && ["character", "rig", "prop", "shape", "facekit", "face", "facerig"].includes(l.kind) && !(l.kind === "facekit" || l.kind === "face" || l.kind === "facerig" ? l.attach : false)).map((l) => l.id);
          if (ids.length) { s.select(ids[0]); useStore.setState({ multi: ids.slice(1) }); }
        }
      }
      else if (e.key === "Delete" || e.key === "Backspace") {
        const L = shapeOf(s.project, s.selection);
        if (s.tool === "direct" && s.rigEdit && s.rigPart && s.nodeSel.length) {
          const keys = s.nodeSel, rid = s.rigEdit, part = s.rigPart;
          s.commit((p) => {
            const R = p.layers.find((l) => l.id === rid) as RigLayer | undefined;
            if (!R) return;
            rigPartPaths(R, part).forEach((path, pi) => { if (path.nodes.length > 2) path.nodes = path.nodes.filter((_, ni) => !keys.includes(pi + ":" + ni)); });
          });
          s.setNodeSel([]);
        } else if (s.tool === "direct" && L && s.nodeSel.length) { const keys = s.nodeSel; s.commit((p) => { const T = shapeOf(p, L.id); if (T) deleteNodes(T, keys); }); s.setNodeSel([]); }
        else s.deleteSelected();
      }
      else if (e.shiftKey && e.key.toLowerCase() === "w") { s.setTool("width"); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey && TOOL_KEYS[e.key.toLowerCase()] && !s.cameraMode) { s.setTool(TOOL_KEYS[e.key.toLowerCase()]); }
      else if (e.key === "ArrowRight") { s.setTime(s.time + (e.shiftKey ? 10 * fd : fd)); }
      else if (e.key === "ArrowLeft") { s.setTime(s.time - (e.shiftKey ? 10 * fd : fd)); }
      else if (e.key === "Home") { s.setTime(0); }
      else if (e.key.toLowerCase() === "b" && !e.ctrlKey) { const wa = s.project.workArea; const out = wa ? wa.out : s.totalDuration(); s.commit((q) => { q.workArea = { in: Math.min(s.time, out - 1 / q.fps), out }; }); }
      else if (e.key.toLowerCase() === "n" && !e.ctrlKey) { const wa = s.project.workArea; const inn = wa ? wa.in : 0; s.commit((q) => { q.workArea = { in: inn, out: Math.max(s.time, inn + 1 / q.fps) }; }); }
      else if (e.key === "Escape") { if (s.cameraMode) s.setCameraMode(false); else if (s.kitEdit) s.setKitEdit(null); else if (s.kitScope) { s.setKitScope(null); if (s.kitSel?.role) s.setKitSel({ layer: s.kitSel.layer, part: s.kitSel.part }); } else if (s.kitSel) s.setKitSel(null); else if (s.selPart) s.setSelPart(null); else if (s.selKeys.length) s.selectKey(null); else s.select(null); }
      else if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey) { s.setCameraMode(!s.cameraMode); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // resizable panels (sizes remembered)
  const [sizes, setSizes] = useState<{ lib: number; insp: number; tl: number }>(() => {
    try { return { lib: 300, insp: 320, tl: 260, ...JSON.parse(localStorage.getItem("tooner.panels") || "{}") }; } catch { return { lib: 300, insp: 320, tl: 260 }; }
  });
  useEffect(() => { try { localStorage.setItem("tooner.panels", JSON.stringify(sizes)); } catch { /* private mode */ } }, [sizes]);
  function splitter(kind: "lib" | "insp" | "tl") {
    return (e: React.MouseEvent) => {
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY, s0 = { ...sizes };
      const mv = (ev: MouseEvent) => {
        if (kind === "lib") setSizes({ ...s0, lib: Math.max(180, Math.min(600, s0.lib + ev.clientX - x0)) });
        if (kind === "insp") setSizes({ ...s0, insp: Math.max(240, Math.min(760, s0.insp - (ev.clientX - x0))) });
        if (kind === "tl") setSizes({ ...s0, tl: Math.max(120, Math.min(window.innerHeight - 260, s0.tl - (ev.clientY - y0))) });
      };
      const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
      window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
    };
  }
  return (
    <div className="app" style={{ "--lib-w": sizes.lib + "px", "--insp-w": sizes.insp + "px", "--tl-h": sizes.tl + "px" } as React.CSSProperties}>
      <Toolbar />
      <div className="main">
        <Library />
        <div className="splitter v" onMouseDown={splitter("lib")} title="Drag to resize" />
        <ToolStrip />
        <Viewport />
        <div className="splitter v" onMouseDown={splitter("insp")} title="Drag to resize" />
        <div className="right-col">
          <Outliner />
          <Inspector />
        </div>
        {showMap && <WorldMap onClose={() => useStore.getState().setShowMap(false)} />}
      </div>
      <div className="splitter h" onMouseDown={splitter("tl")} title="Drag to resize" />
      <Timeline />
    </div>
  );
}
