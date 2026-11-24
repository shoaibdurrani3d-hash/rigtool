// Camera mode (Stage 1 part): the 2D scene camera with parallax by depth (depth 0 = fixed to the frame, 1 = main plane, > 1 = foreground).
// Moves / presets / keys on the timeline come in Stage 7.
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";

let wiggle = 0;
function Panel() {
  const cam = useApp((s) => s.doc.scene.camera);
  const set = (k: "x" | "y" | "zoom", v: number) => { const s = useApp.getState(); s.setScene({ ...s.doc.scene, camera: { ...s.doc.scene.camera, [k]: v } }, "Camera " + k, "cam:" + k); };
  // preview the parallax: the camera sways left / right for 2 s, then the scene is exactly as before (nothing is recorded)
  const preview = () => {
    const s = useApp.getState(), base = s.doc.scene, t0 = performance.now(), id = ++wiggle;
    const step = () => {
      if (id !== wiggle) return;
      const u = (performance.now() - t0) / 2000;
      if (u >= 1) { useApp.getState().preview(base); return; }
      useApp.getState().preview({ ...base, camera: { ...base.camera, x: base.camera.x + Math.sin(u * Math.PI * 2) * 160 } });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  return (
    <>
      <h4>Camera</h4>
      <label className="prop slider" data-k="camX"><span>Pan X</span><input type="range" min={-800} max={800} step={1} value={cam.x} onChange={(e) => set("x", +e.target.value)} /><code>{cam.x}</code></label>
      <label className="prop slider" data-k="camY"><span>Pan Y</span><input type="range" min={-500} max={500} step={1} value={cam.y} onChange={(e) => set("y", +e.target.value)} /><code>{cam.y}</code></label>
      <label className="prop slider" data-k="camZ"><span>Zoom</span><input type="range" min={0.5} max={3} step={0.01} value={cam.zoom} onChange={(e) => set("zoom", +e.target.value)} /><code>{cam.zoom.toFixed(2)}</code></label>
      <button className="cam-reset" onClick={() => { const s = useApp.getState(); s.setScene({ ...s.doc.scene, camera: { x: 0, y: 0, zoom: 1 } }, "Camera reset"); }}>Reset camera</button>
      <button className="cam-wiggle" onClick={preview}>Preview parallax (sway 2 s)</button>
      <p className="dim">Layers move with the camera by their Depth (inspector): 0 = sky / backdrop fixed to the frame, 1 = the main plane, above 1 = foreground that moves faster. Camera moves, presets and keys arrive in Stage 7.</p>
    </>
  );
}
const mode: ModeModule = { id: "camera", tools: [{ id: "select", label: "Select", key: "V", hint: "Select and move shapes" }], Panel };
export default mode;
