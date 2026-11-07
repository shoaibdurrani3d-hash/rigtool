import { useEffect, useRef } from "react";
import { demoProject, useStore } from "./store";
import Toolbar from "./Toolbar";
import Library from "./Library";
import Viewport from "./Viewport";
import Inspector from "./Inspector";
import Timeline from "./Timeline";

export default function App() {
  const playing = useStore((s) => s.playing);
  const raf = useRef(0);

  // first run: open the demo scene
  useEffect(() => { useStore.getState().load(demoProject()); }, []);

  // playback clock (loops over the project length)
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const s = useStore.getState();
      const dur = s.totalDuration();
      let t = s.time + (now - last) / 1000;
      last = now;
      if (t > dur) t = 0;
      s.setTime(t);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const s = useStore.getState();
      const fd = 1 / s.project.fps;
      if (e.code === "Space") { e.preventDefault(); s.setPlaying(!s.playing); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); s.redo(); }
      else if (e.key === "Delete" || e.key === "Backspace") { s.deleteSelected(); }
      else if (e.key === "ArrowRight") { s.setTime(s.time + (e.shiftKey ? 10 * fd : fd)); }
      else if (e.key === "ArrowLeft") { s.setTime(s.time - (e.shiftKey ? 10 * fd : fd)); }
      else if (e.key === "Home") { s.setTime(0); }
      else if (e.key === "Escape") { if (s.cameraMode) s.setCameraMode(false); else s.select(null); }
      else if (e.key.toLowerCase() === "c" && !e.ctrlKey) { s.setCameraMode(!s.cameraMode); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <Toolbar />
      <div className="main">
        <Library />
        <Viewport />
        <Inspector />
      </div>
      <Timeline />
    </div>
  );
}
