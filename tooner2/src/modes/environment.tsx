// Environment mode: shape tools, a palette, samples (Stages 0-1) + the nature library: Place / Area fill / Scatter brush, generators,
// scene wind and quick scenes (Stage 2). Water, buildings, templates (Stage 3) and image to vector (Stage 4) come later.
import { AIViews } from "../ui/aiViews";
import { calloutTool, cardTool, textMotionTool } from "../ui/textMotionTool";
import { useState } from "react";
import { addNodes, makeShape, DEFAULT_PALETTE } from "../core/doc";
import { penOptions } from "../ui/tools";
import { campfireForest } from "./samples";
import { deformTools, drawTools } from "./drawTools";
import type { ShapeNode } from "../core/types";
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";
import { GenEditor, Library, QuickScenes, WindPanel } from "../gen/panel";
import { Section } from "../ui/Section";
import { GroundPanel, groundTool } from "../gen/ground";
import { TransformPanel } from "../ui/TransformPanel";
import { TurntablePanel, WorldPanel } from "../world/WorldPanel";
import { worldCameraTool, worldPlaceTool } from "../world/tools";
import { LiquifyPanel } from "../ui/liquifyTool";
import { BrushPanel } from "../ui/brushTool";
import { MotionRecordPanel, motionRecordTool } from "../ui/motionRecord";
import { cageTool } from "../ui/cageTool";
import { modHandlesTool } from "../ui/modHandles";
import { areaTool, brushTool, pathTool, placeTool } from "../gen/tools";
import { genOf } from "../gen/generate";
import { symbolTool } from "../gen/symbols";

export const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const PALETTE = DEFAULT_PALETTE;


function sampleScene(): ShapeNode[] {
  const r = rng(7), out: ShapeNode[] = [];
  const add = (n: ShapeNode, depth: number, name: string) => { n.depth = depth; n.name = name; out.push(n); };
  add(makeShape({ type: "rect", w: 1920, h: 640 }, 960, 320, "#14244f"), 0.02, "Sky high");
  add(makeShape({ type: "rect", w: 1920, h: 300 }, 960, 590, "#1f3a73"), 0.03, "Sky low");
  const halo = makeShape({ type: "ellipse", rx: 150, ry: 150 }, 1430, 230, "#8fb4e8"); halo.opacity = 0.18; add(halo, 0.05, "Moon halo");
  add(makeShape({ type: "ellipse", rx: 62, ry: 62 }, 1430, 230, "#e9f0ff"), 0.05, "Moon");
  for (let i = 0; i < 60; i++) { const s = makeShape({ type: "ellipse", rx: 1 + r() * 2.2, ry: 1 + r() * 2.2 }, r() * 1920, r() * 520, "#e9f0ff"); s.opacity = 0.5 + r() * 0.5; add(s, 0.02, "Star " + (i + 1)); }
  const ridge = (y: number, amp: number, n: number, color: string, depth: number, name: string, seed: number, bottom = 1100) => {
    const q = rng(seed), pts: string[] = [`M -20 ${bottom}`, `L -20 ${y}`];
    for (let i = 0; i <= n; i++) pts.push(`L ${(1960 * i) / n - 20} ${y - q() * amp}`);
    pts.push(`L 1960 ${bottom} Z`);
    add(makeShape({ type: "path", d: pts.join(" ") }, 0, 0, color), depth, name);
  };
  ridge(640, 260, 9, "#2c5596", 0.2, "Far mountains", 3);
  ridge(760, 180, 14, "#1f3a73", 0.45, "Mid hills", 5);
  add(makeShape({ type: "rect", w: 1920, h: 360 }, 960, 900, "#1a3166"), 0.7, "Lake");
  for (let i = 0; i < 5; i++) { const g = makeShape({ type: "rect", w: 300 - i * 50, h: 5, r: 2.5 }, 1430 + (i % 2 ? 18 : -12), 900 + i * 26, "#e9f0ff"); g.opacity = 0.42 - i * 0.06; add(g, 0.7, "Moon glint " + (i + 1)); }
  ridge(840, 60, 20, "#0b1430", 1, "Near shore", 9, 870);
  add(makeShape({ type: "rect", w: 1960, h: 120 }, 960, 1030, "#0b1430"), 1.2, "Foreground bank");
  for (let i = 0; i < 26; i++) {
    const x = r() * 1920, h = 90 + r() * 170, t = makeShape({ type: "polygon", sides: 3, radius: h / 2 }, x, 850 - h * 0.25, i % 3 ? "#0d1a12" : "#0b1430");
    t.t.sy = 1.25; t.t.sx = 0.55 + r() * 0.2; add(t, 1.1, "Pine " + (i + 1));
  }
  return out;
}

function Panel() {
  const palette = useApp((s) => s.doc.scene.palette), cur = useApp((s) => s.fillColor), tool = useApp((s) => s.tool), setScene = useApp((s) => s.setScene);
  const [, tick] = useState(0);
  const addAll = (list: ShapeNode[], label: string) => { const s = useApp.getState(); setScene(addNodes(s.doc.scene, list), label); };
  const stress = () => {
    const r = rng(42), list: ShapeNode[] = [], kinds = ["rect", "ellipse", "polygon"] as const;
    for (let i = 0; i < 1000; i++) {
      const k = kinds[i % 3], sz = 12 + r() * 60, x = r() * 1920, y = r() * 1080, c = PALETTE[Math.floor(r() * PALETTE.length)];
      const g = k === "rect" ? { type: "rect" as const, w: sz, h: sz * (0.5 + r()), r: r() * 8 } : k === "ellipse" ? { type: "ellipse" as const, rx: sz / 2, ry: sz / 2 * (0.5 + r()) } : { type: "polygon" as const, sides: 3 + Math.floor(r() * 5), radius: sz / 2, star: r() < 0.3 ? 0.5 : undefined };
      const n = makeShape(g, x, y, c, "Test " + (i + 1)); n.t.rot = r() * 360; list.push(n);
    }
    addAll(list, "Stress test");
  };
  const opt = (k: keyof typeof penOptions, v: never) => { (penOptions as Record<string, unknown>)[k] = v; tick((x) => x + 1); };
  const grp = mode.tools.find((t) => t.id === tool)?.group ?? "Select";
  const sections: { id: string; title: string; groups: string[]; tools?: string[]; body: JSX.Element }[] = [
    { id: "library", title: "Generators · nature library", groups: ["Generate", "Symbol tools", "World"], body: <Library /> },
    { id: "quick", title: "Generators · quick scenes", groups: [], body: <QuickScenes /> },
    { id: "ground", title: "Ground · 3/4 view", groups: ["Ground"], body: <GroundPanel /> },
    { id: "transform", title: "Transform · free transform, warp", groups: ["Deform"], tools: ["xform", "direct"], body: <TransformPanel /> },
    { id: "world", title: "3D world · camera views", groups: ["World"], body: <WorldPanel /> },
    { id: "liquify", title: "Liquify · reshape with a brush", groups: ["Deform"], tools: ["liquify"], body: <LiquifyPanel /> },
    { id: "record", title: "Motion record · drag to animate", groups: ["Animate"], tools: ["record"], body: <MotionRecordPanel /> },
    { id: "turntable", title: "Turntable · views of your art", groups: ["Deform"], tools: ["xform", "direct"], body: <TurntablePanel /> },
    { id: "aiviews", title: "AI views · picture out and back", groups: [], body: <AIViews /> },
    { id: "wind", title: "Scene wind", groups: [], body: <WindPanel /> },
    { id: "shapes", title: "Shapes · colour", groups: ["Draw", "Paint"], body: <>
      <div className="dim">Colour for new shapes and pens (scene palette)</div>
      <div className="swatches">{palette.map((c, i) => <button key={c + i} className={"sw" + (c === cur ? " on" : "")} style={{ background: c, outline: c === cur ? "2px solid #fff" : "none" }} title={c} onClick={() => useApp.setState({ fillColor: c })} />)}
        <input type="color" className="sw-pick" value={cur} title="Any colour" onChange={(e) => useApp.setState({ fillColor: e.target.value })} /></div>
      <p className="dim">Rectangle R, Ellipse E, Polygon Y, Star S. Outlines / rounded corners come from the style kit (Look & Light).</p></> },
    { id: "brushset", title: "Brush · settings & presets", groups: ["Paint"], tools: ["paintbrush", "eraser"], body: <BrushPanel /> },
    { id: "pens", title: "Pens · options", groups: [], tools: ["pen", "curve", "freehand", "addpt", "delpt"], body: <div className="penopts">
        <label className="prop"><span>Width</span><input type="number" min={0.5} max={200} step={0.5} value={penOptions.width} onChange={(e) => opt("width", Math.max(0.5, +e.target.value) as never)} /></label>
        <div className="dim">Freehand (N)</div>
        <label className="prop"><span>Smoothing</span><input type="range" min={0} max={1} step={0.05} value={penOptions.smooth} onChange={(e) => opt("smooth", +e.target.value as never)} /></label>
        <label className="prop"><span>Makes</span><select value={penOptions.brush} onChange={(e) => opt("brush", e.target.value as never)}><option value="ribbon">Brush stroke (filled)</option><option value="line">Line (stroke)</option></select></label>
        <label className="prop"><span>Pen pressure</span><input type="checkbox" checked={penOptions.pressure} onChange={(e) => opt("pressure", e.target.checked as never)} /></label>
        <label className="prop"><span>Taper ends</span><input type="checkbox" checked={penOptions.taper} onChange={(e) => opt("taper", e.target.checked as never)} /></label>
        <label className="prop"><span>Close shapes</span><input type="checkbox" checked={penOptions.closeShapes} onChange={(e) => opt("closeShapes", e.target.checked as never)} /></label>
        <p className="dim">{tool === "pen" ? "Pen: click = corner, drag = smooth curve (Alt = cusp). Click the first point to close; Enter / double-click finishes; Backspace removes the last point." : tool === "curve" ? "Curve pen: click points, the curve stays smooth through them. Alt+click = corner. Click the first point to close; Enter finishes." : "Freehand: draw with the mouse or a tablet pen (pressure = width). End near the start = a filled shape."}</p>
      </div> },
    { id: "samples", title: "Samples & tests", groups: [], body: <>
      <button className="sample" onClick={() => addAll(sampleScene(), "Sample scene")}>Add sample: moonlit lake</button>
      <button className="sample2" onClick={() => { const s = useApp.getState(), r = campfireForest(s.doc.scene); setScene(r, "Sample: campfire forest"); }}>Sample: blue campfire forest (Stage 1 look)</button>
      <button className="stress" onClick={stress}>Stress test: add 1000 shapes</button></> },
  ];
  // only the active tool's panels (Blender-like); the Select tool shows the library + quick scenes (the start); scene-wide parts (wind,
  // samples) are in the right-hand Scene tab, the selected generator's settings in its Generator tab
  const hot = sections.filter((x) => (x.tools ? x.tools.includes(tool) : x.groups.includes(grp)) && !SCENE_IDS.includes(x.id)), shown = hot.length ? hot : sections.filter((x) => x.id === "library" || x.id === "quick" || x.id === "aiviews");
  return (
    <>
      {shown.map((x) => <Section key={x.id} id={x.id} title={x.title} force={x.id !== "aiviews"} defaultOpen={x.id !== "aiviews"}>{x.body}</Section>)}
    </>
  );
}
const SCENE_IDS = ["wind", "samples"];
// right-hand Scene tab: scene wind + samples & tests
function ScenePanel() {
  const setScene = useApp((s) => s.setScene);
  const addAll = (list: ShapeNode[], label: string) => { const s = useApp.getState(); setScene(addNodes(s.doc.scene, list), label); };
  const stress = () => {
    const r = rng(42), list: ShapeNode[] = [], kinds = ["rect", "ellipse", "polygon"] as const;
    for (let i = 0; i < 1000; i++) {
      const k = kinds[i % 3], sz = 12 + r() * 60, x = r() * 1920, y = r() * 1080, c = PALETTE[Math.floor(r() * PALETTE.length)];
      const g = k === "rect" ? { type: "rect" as const, w: sz, h: sz * (0.5 + r()), r: r() * 8 } : k === "ellipse" ? { type: "ellipse" as const, rx: sz / 2, ry: sz / 2 * (0.5 + r()) } : { type: "polygon" as const, sides: 3 + Math.floor(r() * 5), radius: sz / 2 };
      const n = makeShape(g, x, y, c, "Test " + (i + 1)); n.t.rot = r() * 360; list.push(n);
    }
    addAll(list, "Stress test");
  };
  return <>
    <Section id="wind" title="Scene wind" defaultOpen><WindPanel /></Section>
    <Section id="samples" title="Samples & tests" defaultOpen={false}>
      <button className="sample" onClick={() => addAll(sampleScene(), "Sample scene")}>Add sample: moonlit lake</button>
      <button className="sample2" onClick={() => { const s = useApp.getState(), r = campfireForest(s.doc.scene); setScene(r, "Sample: campfire forest"); }}>Sample: blue campfire forest (Stage 1 look)</button>
      <button className="stress" onClick={stress}>Stress test: add 1000 shapes</button>
    </Section>
  </>;
}

const mode: ModeModule = {
  id: "environment",
  tools: [
    { id: "select", group: "Select", label: "Select", key: "V", hint: "Click to select, drag to move, drag on empty space for a box" },
    ...drawTools(),      // K4: Draw · Paint · Deform, the same in every mode
    ...deformTools(),
    { id: "place", group: "Generate", label: "Place", key: "T", hint: "Click to place the library item (drag up = size)", handler: placeTool },
    { id: "area", group: "Generate", label: "Area fill", key: "F", hint: "Drag a box: filled with the library item (blue noise, far = smaller)", handler: areaTool },
    { id: "brush", group: "Generate", label: "Symbol sprayer", key: "B", hint: "Paint library items (tablet pressure = size); Alt + drag erases items", handler: brushTool },
    { id: "wcam", group: "World", label: "World camera", key: "C", hint: "Drag to orbit / tilt the 3D world camera; Shift = pan, Alt = forward / back, Ctrl = height", handler: worldCameraTool },
    { id: "wplace", group: "World", label: "World place", key: "W", hint: "Click the ground to place the library item (drag = facing); water = drag a lake; roads = drag the line; Alt+click removes", handler: worldPlaceTool },
    { id: "textmotion", group: "Animate", label: "Text motion", key: "Alt+T", hint: "Click to add an animated text block (titles, labels, counters...); style and animate it in Properties", handler: textMotionTool },
    { id: "callout", group: "Animate", label: "Callout / map pin", key: "Shift+X", hint: "Press on an object (or a spot) and drag to place the label: a drawn-on arrow points at it and the label follows it. Click an empty spot = a map pin", handler: calloutTool },
    { id: "card", group: "Animate", label: "Card / board / meter", key: "Shift+C", hint: "Click to place a card: parchment, checklist, numbered points, poll board, corkboard, comment, chapter, meters, portrait chain, speech bubbles... (kind and contents in Properties)", handler: cardTool },
    { id: "record", group: "Animate", label: "Motion record", key: "Shift+R", hint: "Press on an object and drag it: the playhead runs and the motion becomes keyframes (options in the panel)", handler: motionRecordTool },
    { id: "modhandles", icon: "⊕", group: "Deform", label: "Modifier handles", hint: "Drag the anchors of modifiers on the canvas: attractor / vortex centre + radius, floor + its angle (Shift = 15° steps), water line, liquify spot. Animated settings get a key", handler: modHandlesTool },
    { id: "cage", icon: "▦", group: "Deform", label: "Cage warp (lattice)", hint: "Drag the points of a Lattice modifier's cage to bend the artwork (add Lattice in the Modifiers tab)", handler: cageTool },
    { id: "ground", group: "Ground", label: "Ground (3/4 view)", key: "H", hint: "Drag to move the horizon of the 3/4 ground plane (items shrink toward it)", handler: groundTool },
    { id: "path", group: "Generate", label: "Path scatter", key: "M", hint: "Draw a path: items on it, under / above it, or filling it (mode in the panel)", handler: pathTool },
    { id: "shift", group: "Symbol tools", label: "Symbol shifter", key: "J", hint: "Brush over items to push them along", handler: symbolTool("shift") },
    { id: "scrunch", group: "Symbol tools", label: "Symbol scruncher", key: "U", hint: "Brush to pull items together (Alt = push apart)", handler: symbolTool("scrunch") },
    { id: "size", group: "Symbol tools", label: "Symbol sizer", key: "I", hint: "Brush to make items bigger (Alt = smaller)", handler: symbolTool("size") },
    { id: "spin", group: "Symbol tools", label: "Symbol spinner", key: "O", hint: "Brush to turn items (Alt = the other way)", handler: symbolTool("spin") },
    { id: "screen", group: "Symbol tools", label: "Symbol screener", key: "L", hint: "Brush to fade items (Alt = back to opaque)", handler: symbolTool("screen") },
  ],
  Panel,
  ScenePanel,
  tabs: [{ id: "generator", icon: "🌲", title: "Generator settings", show: (sc, sel) => !!sel.length && !!genOf(sc, sel[0])?.gen, Body: GenEditor }],
};
export default mode;
