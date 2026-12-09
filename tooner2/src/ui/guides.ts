// Owner 2026-12-08: "in the settings panel of each feature add a little icon on top left of the section title; clicking it opens a detail
// guide: what each option does, which looks / effects / animations they make". One entry per section id (aliases below); GuideView shows
// it (and prints it as a PDF). Add a guide with every new feature.
// Visual guides (owner 2026-12-09): an option / look / animation idea can carry an example (Ex) - pictures drawn by the app's own engines
// (ui/guideEx.tsx). vary = the same example drawn with several values of one setting (p = a dotted path in the example).
export type Vary = { p: string; v: unknown[]; l?: string[] };
export type ExBrush = { k: "brush"; b?: string; s?: Record<string, unknown>; d?: Record<string, unknown>; vary?: Vary; line?: "wave" | "flat" | "arc" | "zig"; pen?: "even" | "taper"; col?: string; big?: boolean };
export type ExPaint = { k: "paint"; mode: string; lock?: boolean; vary?: Vary };
export type ExFfd = { k: "ffd"; p?: Record<string, unknown>; sh?: string; amt?: number; clip?: string; move?: boolean; to?: string; c?: string; len?: number; fall?: { sel: number[]; r: number; c: string; d: [number, number] }; vary?: Vary; lattice?: boolean; frame?: number };
export type Ex = ExBrush | ExPaint | ExFfd;
type Row = [string, string] | [string, string, Ex];
export interface Guide { title: string; intro: string; options: Row[]; looks?: Row[]; anim?: Row[]; tips?: string[] }

const G: Record<string, Guide> = {
  brush: {
    title: "Brush tool (Shift+B)",
    intro: "Paints strokes with a real brush engine: the tip is stamped along your stroke many times (dabs). A stroke is VECTOR by default - it keeps its path and the brush, so you can reshape it, bend it, animate it and repaint it with another brush later. Switch Output to Raster to paint pixels into a Paint layer instead (like Photoshop).",
    options: [
      ["Brush Settings (F5)", "Every setting of the brush, laid out like Photoshop's Brush Settings panel: tip, dynamics, scattering, texture, dual brush, colour, transfer, pose, smoothing..."],
      ["Brushes list", "40 built-in brushes in 4 sets + your own (User Created and your sets). Each row shows the brush's tip and a stroke painted by the brush itself."],
      ["Size", "The brush diameter in canvas units ([ and ] change it while you work).", { k: "brush", d: { spacing: 0.06, dyn: { on: true, sizeC: "off" } }, vary: { p: "s.size", v: [4, 12, 26], l: ["4", "12", "26"] } }],
      ["Opacity", "How solid the whole stroke can get (1..0 keys = 10..100%).", { k: "brush", d: { spacing: 0.06, dyn: { on: true, sizeC: "off" } }, s: { size: 16 }, vary: { p: "s.opacity", v: [0.25, 0.6, 1], l: ["25%", "60%", "100%"] } }],
      ["Join into one shape", "Off (default): a brush stroke (path + brush). On: the stroke becomes one filled outline shape - the older 'ribbon' brush, edited point by point."],
      ["Rasterize / Expand", "With brush strokes selected: Rasterize paints them into a Paint layer (pixels); Expand turns each into a filled shape."],
      ["Make a brush from your art", "Select shapes (a leaf, a chain link) and make an Art (stretched), Scatter (copies) or Pattern (repeated) brush from them."],
    ],
    looks: [
      ["Clean ink lines", "Inking brush or Ink pen, Smoothing 40-60%, Shape Dynamics > Size Control = Pen Pressure, Minimum Diameter 5-10%.", { k: "brush", b: "Inking brush", big: true }],
      ["Pencil sketch", "Pencil or Soft pencil 6B, Texture = Paper (depth 50%), Opacity 80%, small size; build up tone with several strokes.", { k: "brush", b: "Soft pencil 6B", big: true }],
      ["Painterly", "Oil bristle or Gouache, Angle Control = Direction (the bristles follow the stroke), Texture = Canvas, Color Dynamics brightness jitter 5%.", { k: "brush", b: "Oil bristle", col: "#8a4b2a", big: true }],
      ["Watercolour", "Watercolour or Watercolour wash, low Flow (15-25%) and Wet Edges on; overlap strokes to darken.", { k: "brush", b: "Watercolour", col: "#2f6fd0", big: true }],
      ["Foliage / grass", "Leaves, Autumn leaves or Grass: scattering and colour jitter make each dab different.", { k: "brush", b: "Autumn leaves", col: "#c0392b", big: true }],
    ],
    anim: [
      ["Draw-on lines", "Vector strokes keep their path: use the stroke's 'Draw on' option (Properties > Stroke) to make a line grow over time."],
      ["Wobbly, alive lines", "Key the stroke's path (Edit points / Curvature pen at different frames) or put a Liquify / FFD on it - the brush repaints along the new path every frame."],
      ["Boiling texture", "Duplicate a stroke 2-3 times with different seeds (draw it again) and show one per frame for a hand-drawn 'boil'."],
    ],
    tips: ["Vector strokes are crisp at any zoom and export sharp; Raster is best for soft painting, smudgy textures and erasing.", "Strokes pick up the Shapes colour (left panel).", "Save a brush you like with ＋ New brush - it is a JSON preset under User Created (backed up, importable)."],
  },
  "brush-settings": {
    title: "Brush Settings (F5)",
    intro: "Photoshop's Brush Settings: the brushes on top, the sections on the left (tick = on), the selected section's settings on the right and a live preview painted by the engine at the bottom. Changes apply to the next strokes; 'Apply to N selected' repaints strokes you have selected (their paths and pen samples stay).",
    options: [
      ["Brush Tip Shape", "The tip picture, its size, angle, roundness, hardness and spacing - the base of every brush."],
      ["Shape Dynamics", "Random or pen-driven changes of size, angle and roundness per dab."],
      ["Scattering", "Dabs thrown away from the path, several per step."],
      ["Texture", "A grain (paper, canvas...) pressed into the paint."],
      ["Dual Brush", "A second tip masks the first: paint only where both tips land."],
      ["Color Dynamics", "Each dab (or stroke) gets its own colour: foreground/background mix, hue / saturation / brightness jitter."],
      ["Transfer", "Opacity and flow per dab, with jitter and pen control."],
      ["Brush Pose", "Pen tilt / rotation / pressure for mouse strokes."],
      ["Noise, Wet Edges, Build-up, Protect Texture", "Grain in soft edges, watercolour rims, airbrush flow, one shared grain for all brushes."],
      ["Smoothing", "How much the stroke is evened out while you draw (plus Photoshop's 4 smoothing options)."],
      ["Taper ends / Join into one shape", "Vector only: thin ends; one filled outline instead of a brush stroke."],
      ["Brush from your art", "Your shapes as a Scatter / Art / Pattern brush."],
    ],
    tips: ["Drag the window by its title bar.", "Every section has its own 📖 guide."],
  },
  "bs-tip": {
    title: "Brush Tip Shape",
    intro: "What one dab looks like and how close the dabs are.",
    options: [
      ["Tips", "16 built-in tips (round, chalk, charcoal, spatter, leaf, star, grass, bristles...) + picture tips (from .abr files or Tip from selection).", { k: "brush", s: { size: 18 }, d: { spacing: 0.45, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.tip", v: ["round", "chalk", "spatter", "leaf", "star", "bristle"], l: ["Round", "Chalk", "Spatter", "Leaf", "Star", "Bristles"] } }],
      ["Size", "Diameter of the tip.", { k: "brush", d: { spacing: 0.06, dyn: { on: true, sizeC: "off" } }, vary: { p: "s.size", v: [4, 12, 26], l: ["4", "12", "26"] } }],
      ["Flip X / Flip Y", "Mirror the tip."],
      ["Angle", "Turns the tip (the dial: drag the arrow). Matters for flat / non-round tips.", { k: "brush", s: { size: 22 }, d: { roundness: 0.22, spacing: 0.03, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.angle", v: [0, 45, 90], l: ["0°", "45°", "90°"] } }],
      ["Roundness", "Squashes the tip: 100% = round, low = a flat nib (calligraphy). Shift+drag on the dial.", { k: "brush", s: { size: 22 }, d: { angle: 45, spacing: 0.03, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.roundness", v: [1, 0.5, 0.15], l: ["100%", "50%", "15%"] } }],
      ["Hardness", "Round tips only: 100% = a crisp edge, 0% = soft airbrush falloff.", { k: "brush", s: { size: 28 }, d: { spacing: 0.08, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.hardness", v: [0, 0.5, 1], l: ["0%", "50%", "100%"] } }],
      ["Spacing", "Distance between dabs as a part of the size: 1-10% = a smooth line, 25% = default, 100%+ = separate stamps (dots, stars, leaves).", { k: "brush", s: { size: 14 }, d: { dyn: { on: true, sizeC: "off" } }, vary: { p: "d.spacing", v: [0.05, 0.5, 1.5], l: ["5%", "50%", "150%"] } }],
    ],
    looks: [["Calligraphy pen", "Round tip, Roundness 15-20%, Angle 40°, Spacing 2%.", { k: "brush", b: "Calligraphy", big: true }], ["Dotted line", "Hard round, Spacing 150%.", { k: "brush", s: { size: 10 }, d: { spacing: 1.5, dyn: { on: true, sizeC: "off" } }, big: true }], ["Stamp trail", "Star / leaf tip, Spacing 100-150%, add Shape Dynamics angle jitter.", { k: "brush", s: { size: 22 }, d: { tip: "star", spacing: 1.2, dyn: { on: true, sizeC: "off", angJ: 1 } }, big: true }]],
    anim: [["Growing stamps", "Animate the brush Size of a stroke by drawing it again at different sizes and swapping per frame, or use Scale keys on the stroke."]],
  },
  "bs-dyn": {
    title: "Shape Dynamics",
    intro: "Makes every dab a little different, by chance (jitter) or driven by the pen (Control).",
    options: [
      ["Size Jitter + Control", "Random size variation; Control = Pen Pressure (light = thin), Pen Tilt, Stylus Wheel, Fade (thins out over the Fade steps).", { k: "brush", s: { size: 20 }, d: { spacing: 0.05, dyn: { on: true, minD: 0.05 }, fade: 30 }, vary: { p: "d.dyn.sizeC", v: ["off", "pressure", "fade"], l: ["Off", "Pen Pressure", "Fade"] } }],
      ["Minimum Diameter", "The smallest a dab can get when jitter / control shrink it.", { k: "brush", s: { size: 20 }, d: { spacing: 0.05, dyn: { on: true, sizeC: "pressure" } }, vary: { p: "d.dyn.minD", v: [0, 0.4, 0.8], l: ["0%", "40%", "80%"] } }],
      ["Tilt Scale", "Tilting the pen makes the tip bigger."],
      ["Angle Jitter + Control", "Random turning; Control = Direction (the tip follows the stroke - bristles, ribbons), Initial Direction, Rotation (pen barrel), Pressure...", { k: "brush", s: { size: 22 }, d: { tip: "leaf", spacing: 0.9, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.dyn.angJ", v: [0, 0.25, 1], l: ["0%", "25%", "100%"] } }],
      ["Roundness Jitter + Control, Minimum Roundness", "Random squashing of the tip.", { k: "brush", s: { size: 22 }, d: { tip: "leaf", spacing: 0.9, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.dyn.roundJ", v: [0, 0.5, 1], l: ["0%", "50%", "100%"] } }],
      ["Flip X / Y Jitter", "Each dab may be mirrored - natural for leaves and spatter.", { k: "brush", s: { size: 22 }, d: { tip: "leaf", spacing: 0.9, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.dyn.flipXJ", v: [false, true], l: ["Off", "Flip X Jitter"] } }],
      ["Fade steps", "How many dabs a Fade control takes to go from full to minimum.", { k: "brush", s: { size: 18 }, d: { spacing: 0.05, dyn: { on: true, sizeC: "fade", minD: 0 } }, pen: "even", vary: { p: "d.fade", v: [10, 30, 90], l: ["10", "30", "90"] } }],
    ],
    looks: [["Pressure ink", "Size Control = Pen Pressure, Minimum 5%.", { k: "brush", s: { size: 14 }, d: { spacing: 0.05, dyn: { on: true, sizeC: "pressure", minD: 0.05 } }, big: true }], ["Ribbon / bristle", "Angle Control = Direction with a flat or bristle tip.", { k: "brush", s: { size: 26 }, d: { tip: "bristle", spacing: 0.05, dyn: { on: true, sizeC: "off", angC: "direction" } }, big: true }], ["Tapering flick", "Size Control = Fade, 30-60 steps.", { k: "brush", s: { size: 16 }, d: { spacing: 0.05, fade: 40, dyn: { on: true, sizeC: "fade", minD: 0 } }, pen: "even", big: true }]],
  },
  "bs-scat": {
    title: "Scattering",
    intro: "Throws dabs away from the path and stamps several at each step.",
    options: [["Scatter", "How far dabs land from the path (100% = one size).", { k: "brush", s: { size: 8 }, d: { spacing: 0.8, dyn: { on: true, sizeC: "off" }, scat: { on: true } }, vary: { p: "d.scat.scatter", v: [0, 1, 2.5], l: ["0%", "100%", "250%"] } }], ["Both Axes", "Scatter along the path too, not only across.", { k: "brush", s: { size: 8 }, d: { spacing: 0.8, dyn: { on: true, sizeC: "off" }, scat: { on: true, scatter: 1.5 } }, vary: { p: "d.scat.both", v: [false, true], l: ["Across only", "Both Axes"] } }], ["Control", "Pressure / Tilt / Fade drive the scatter."], ["Count", "Dabs per step.", { k: "brush", s: { size: 8 }, d: { spacing: 0.8, dyn: { on: true, sizeC: "off" }, scat: { on: true, scatter: 1.5 } }, vary: { p: "d.scat.count", v: [1, 3, 6], l: ["1", "3", "6"] } }], ["Count Jitter + Control", "Random number of dabs per step."]],
    looks: [["Spray / spatter", "Spatter tip, Scatter 100-200%, Both Axes, Count 2-3.", { k: "brush", b: "Spatter", big: true }], ["Starry sky", "Star tip, Scatter 250%, Count Jitter 50%, Size Jitter 70%.", { k: "brush", b: "Stars", col: "#d8a020", big: true }], ["Leaves along a branch", "Leaf tip, Scatter 120%, Angle Control Direction.", { k: "brush", b: "Leaves", col: "#3d7a3d", big: true }]],
    anim: [["Sparkle trail", "Paint a scattered star stroke, then key its Opacity or reveal it with Draw on.", { k: "brush", b: "Sparkle", col: "#d8a020", big: true }]],
  },
  "bs-texture": {
    title: "Texture",
    intro: "Presses a grain into the paint, so strokes look like they are on paper or canvas.",
    options: [
      ["Grain", "Canvas, Paper, Burlap, Concrete, Noise, Wood grain.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8 } }, vary: { p: "d.tex.grain", v: ["canvas", "paper", "burlap", "wood"], l: ["Canvas", "Paper", "Burlap", "Wood"] } }], ["Invert", "Swap the high and low parts of the grain.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8 } }, vary: { p: "d.tex.invert", v: [false, true], l: ["Off", "Invert"] } }], ["Scale", "Size of the grain.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8 } }, vary: { p: "d.tex.scale", v: [0.4, 1, 2], l: ["40%", "100%", "200%"] } }],
      ["Brightness / Contrast", "Make the grain take away less / more paint, softer / harder."], ["Texture Each Tip", "Every dab gets its own depth (with Minimum Depth, Depth Jitter, Control) - rougher, more varied.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8, depthJ: 0.5 } }, vary: { p: "d.tex.each", v: [false, true], l: ["Off", "Each tip (jitter 50%)"] } }],
      ["Mode", "How the grain mixes: Multiply (soft), Subtract / Linear Burn (strong), Height / Hard Mix (only the peaks keep paint - crayon), Color Dodge (light)...", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8 } }, vary: { p: "d.tex.mode", v: ["multiply", "subtract", "height", "colorDodge"], l: ["Multiply", "Subtract", "Height", "Color Dodge"] } }],
      ["Depth", "How strongly the grain shows.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.9, spacing: 0.05, dyn: { on: true, sizeC: "off" }, tex: { on: true, depth: 0.8, scale: 0.8 } }, vary: { p: "d.tex.depth", v: [0.2, 0.6, 1], l: ["20%", "60%", "100%"] } }],
    ],
    looks: [["Crayon", "Hard round, Paper grain, Mode Height, Depth 85%.", { k: "brush", b: "Crayon", col: "#c0392b", big: true }], ["Dry pastel on canvas", "Chalk tip, Canvas grain, Each Tip with Depth Jitter 30%.", { k: "brush", b: "Pastel", col: "#2f6fd0", big: true }], ["Wood-grain stain", "Soft round, Wood grain, Multiply, Depth 60%.", { k: "brush", s: { size: 34 }, d: { hardness: 0.3, spacing: 0.1, dyn: { on: true, sizeC: "off" }, tex: { on: true, grain: "wood", depth: 0.6 } }, col: "#8a4b2a", big: true }]],
  },
  "bs-dual": {
    title: "Dual Brush",
    intro: "A second tip is stamped along the same stroke and the paint only stays where both tips land - broken, natural edges.",
    options: [["Mode", "How the two tips combine (Multiply / Linear Burn = only overlaps; Color Dodge / Overlay = keep some paint everywhere).", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.6, spacing: 0.08, dyn: { on: true, sizeC: "off" }, dual: { on: true, tip: "spatter", size: 0.8, spacing: 0.3, scatter: 0.6 } }, vary: { p: "d.dual.mode", v: ["multiply", "overlay", "colorDodge"], l: ["Multiply", "Overlay", "Color Dodge"] } }], ["Flip", "Random flips of the second tip."], ["Tip", "The second tip.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.6, spacing: 0.08, dyn: { on: true, sizeC: "off" }, dual: { on: true, tip: "spatter", size: 0.8, spacing: 0.3, scatter: 0.6 } }, vary: { p: "d.dual.tip", v: ["spatter", "bristle", "chalk"], l: ["Spatter", "Bristles", "Chalk"] } }], ["Size", "Second tip size (part of the main size).", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.6, spacing: 0.08, dyn: { on: true, sizeC: "off" }, dual: { on: true, tip: "spatter", size: 0.8, spacing: 0.3, scatter: 0.6 } }, vary: { p: "d.dual.size", v: [0.3, 0.8, 1.5], l: ["30%", "80%", "150%"] } }], ["Spacing, Scatter, Both Axes, Count", "Like Brush Tip Shape / Scattering, for the second tip.", { k: "brush", s: { size: 30 }, line: "flat", d: { hardness: 0.6, spacing: 0.08, dyn: { on: true, sizeC: "off" }, dual: { on: true, tip: "spatter", size: 0.8, spacing: 0.3, scatter: 0.6 } }, vary: { p: "d.dual.scatter", v: [0, 1, 2], l: ["Scatter 0", "100%", "200%"] } }]],
    looks: [["Dry brush", "Main: soft round. Dual: Bristles, Scatter 50%.", { k: "brush", s: { size: 32 }, d: { hardness: 0.4, spacing: 0.06, dyn: { on: true, sizeC: "off" }, dual: { on: true, tip: "bristle", scatter: 0.5, size: 1 } }, col: "#8a4b2a", big: true }], ["Splatter wash", "Main: soft round low flow. Dual: Spatter, Scatter 120%, Count 2.", { k: "brush", b: "Splatter wash", col: "#2f6fd0", big: true }]],
  },
  "bs-color": {
    title: "Color Dynamics",
    intro: "Each dab - or each stroke - gets its own colour.",
    options: [["Apply Per Tip", "On: every dab differs. Off: one colour per stroke.", { k: "brush", s: { size: 14 }, col: "#d04040", d: { spacing: 0.7, dyn: { on: true, sizeC: "off" }, color: { on: true, perTip: true, hueJ: 0.5 } }, vary: { p: "d.color.perTip", v: [true, false], l: ["Per tip", "Per stroke"] } }], ["Foreground/Background Jitter + Control", "Mix between the Shapes colour and the background colour; Fade / Pen Pressure move toward the background colour.", { k: "brush", s: { size: 14 }, col: "#d04040", d: { bg: "#e0a020", spacing: 0.7, dyn: { on: true, sizeC: "off" }, color: { on: true, perTip: true } }, vary: { p: "d.color.fgbgJ", v: [0, 0.5, 1], l: ["0%", "50%", "100%"] } }], ["Background colour", "The second colour."], ["Hue / Saturation / Brightness Jitter", "Random colour changes.", { k: "brush", s: { size: 14 }, col: "#d04040", d: { spacing: 0.7, dyn: { on: true, sizeC: "off" }, color: { on: true, perTip: true } }, vary: { p: "d.color.hueJ", v: [0, 0.2, 1], l: ["Hue 0%", "20%", "100%"] } }], ["Purity", "More (or less) saturated overall."]],
    looks: [["Autumn leaves", "Leaf tip + scatter, fg/bg jitter 80% between red and gold.", { k: "brush", b: "Autumn leaves", col: "#c0392b", big: true }], ["Confetti", "Dots or Star tip, Hue Jitter 100%.", { k: "brush", s: { size: 18 }, col: "#d04040", d: { tip: "star", spacing: 1, dyn: { on: true, sizeC: "off", angJ: 1 }, scat: { on: true, scatter: 1.5, both: true }, color: { on: true, hueJ: 1 } }, big: true }], ["Natural foliage", "Grass tip, Hue 8%, Brightness 15%.", { k: "brush", b: "Grass", col: "#3d7a3d", d: { color: { on: true, hueJ: 0.08, briJ: 0.15 } }, big: true }]],
  },
  "bs-xfer": {
    title: "Transfer",
    intro: "How much paint each dab puts down.",
    options: [["Opacity", "The most the whole stroke can reach.", { k: "brush", s: { size: 22 }, d: { spacing: 0.06, dyn: { on: true, sizeC: "off" } }, vary: { p: "s.opacity", v: [0.25, 0.6, 1], l: ["25%", "60%", "100%"] } }], ["Flow", "Paint per dab - overlapping dabs build up toward Opacity. Low flow = soft, buildable strokes.", { k: "brush", s: { size: 26 }, d: { hardness: 0.4, spacing: 0.1, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.flow", v: [0.1, 0.4, 1], l: ["10%", "40%", "100%"] } }], ["Opacity Jitter + Control + Minimum", "Per-dab transparency; Pen Pressure = light touch, lighter paint.", { k: "brush", s: { size: 22 }, d: { spacing: 0.06, dyn: { on: true, sizeC: "off" }, xfer: { on: true, minOp: 0 } }, vary: { p: "d.xfer.opC", v: ["off", "pressure", "fade"], l: ["Off", "Pen Pressure", "Fade"] } }], ["Flow Jitter + Control + Minimum", "Per-dab flow.", { k: "brush", s: { size: 22 }, d: { hardness: 0.5, spacing: 0.15, dyn: { on: true, sizeC: "off" }, xfer: { on: true } }, vary: { p: "d.xfer.flowJ", v: [0, 0.5, 1], l: ["0%", "50%", "100%"] } }]],
    looks: [["Glazing", "Flow 10-15%, many strokes.", { k: "brush", b: "Glaze", col: "#2f6fd0", big: true }], ["Pressure shading", "Opacity Control = Pen Pressure, Minimum 20%.", { k: "brush", s: { size: 28 }, d: { hardness: 0.4, spacing: 0.08, dyn: { on: true, sizeC: "off" }, xfer: { on: true, opC: "pressure", minOp: 0.2 } }, big: true }]],
  },
  "bs-pose": {
    title: "Brush Pose",
    intro: "Gives mouse strokes the pen's tilt, rotation and pressure, so pen-controlled settings still do something. Override uses these values for a real pen too.",
    options: [["Tilt (+ Override)", "As if the pen leaned over."], ["Rotation (+ Override)", "As if the pen barrel turned."], ["Pressure (+ Override)", "A fixed pressure - e.g. 50% makes pressure-sized strokes half width with a mouse.", { k: "brush", s: { size: 22 }, pen: "even", d: { spacing: 0.05, dyn: { on: true, sizeC: "pressure", minD: 0 }, pose: { on: true, prOn: true } }, vary: { p: "d.pose.pressure", v: [0.2, 0.6, 1], l: ["20%", "60%", "100%"] } }]],
  },
  "bs-noise": { title: "Noise", intro: "Adds grain to the soft edges of the tip (no effect on a hard edge).", options: [["Noise", "Tick it on the left. Best with soft tips.", { k: "brush", s: { size: 34 }, line: "flat", d: { hardness: 0, spacing: 0.1, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.noise", v: [false, true], l: ["Off", "Noise"] } }]], looks: [["Grainy airbrush", "Soft round + Noise.", { k: "brush", s: { size: 40 }, d: { hardness: 0, spacing: 0.1, flow: 0.6, noise: true, dyn: { on: true, sizeC: "off" } }, big: true }]] },
  "bs-wet": { title: "Wet Edges", intro: "The paint gathers at the rim of each dab and the middle is about half as strong - a watercolour look.", options: [["Wet Edges", "Tick it on the left.", { k: "brush", s: { size: 34 }, line: "flat", col: "#2f6fd0", d: { hardness: 0.8, spacing: 0.25, flow: 0.5, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.wet", v: [false, true], l: ["Off", "Wet Edges"] } }]], looks: [["Watercolour", "Round tip, Hardness 70-90%, Flow 40%, Wet Edges on.", { k: "brush", b: "Wet round", col: "#2f6fd0", big: true }]] },
  "bs-build": { title: "Build-up (airbrush)", intro: "Where the pen slows down or rests, paint keeps flowing - darker / denser spots, like an airbrush.", options: [["Build-up", "Tick it on the left (or ✈ in the options bar)."]], looks: [["Airbrushed shading", "Soft round, Flow 10%, Build-up: pause where it should be darker."]] },
  "bs-protect": { title: "Protect Texture", intro: "Every brush with Texture on uses the same grain and scale, so a paper look stays even when you switch brushes.", options: [["Protect Texture", "Tick it: this brush takes the shared grain (or gives its own the first time). Editing the texture of a protected brush changes the shared grain."]] },
  "bs-smooth": {
    title: "Smoothing",
    intro: "Evens out shaky hands while you draw.",
    options: [["Smoothing", "0% = raw, 100% = very smooth (the line trails behind the cursor)."], ["Pulled String Mode", "The brush only moves when a string (yellow on the canvas) is pulled tight - corners stay sharp."], ["Stroke Catch-up", "When you pause, the brush keeps going to the cursor."], ["Catch-up on Stroke End", "The stroke always reaches where you let go."], ["Adjust for Zoom", "Less smoothing when zoomed in."], ["Fewer points (path)", "Vector only: how simple the stroke's path becomes."]],
  },
  "bs-taper": { title: "Taper ends", intro: "Vector strokes get thin ends (part of the length).", options: [["Taper ends", "0 = none, higher = longer thin ends.", { k: "brush", s: { size: 16 }, pen: "even", d: { spacing: 0.05, dyn: { on: true, sizeC: "off" } }, vary: { p: "d.taper", v: [0, 0.2, 0.45], l: ["0", "0.2", "0.45"] } }]] },
  "bs-join": { title: "Join into one shape", intro: "A stroke becomes one filled outline shape (the older brush) instead of a brush stroke. Good when you want to edit the outline point by point or use it as a mask.", options: [["On / Off", "Off = brush stroke (default)."]] },
  "bs-art": { title: "Brush from your art", intro: "Your own shapes become a brush.", options: [["Scatter", "Copies of your art along the stroke (size / angle / scatter jitter)."], ["Art", "Your art stretched along the whole stroke (ribbons, ropes, banners)."], ["Pattern", "Your art repeated end to end (chains, stitches, fences)."]] },
  "brush-bar": {
    title: "Brush options bar",
    intro: "The quick settings over the canvas while the Brush or Eraser is on - like Photoshop's options bar.",
    options: [
      ["Brush picker", "The current tip + size; click for the Brushes list."], ["▦", "Brush Settings (F5)."], ["Vector / Raster", "Vector = editable brush strokes; Raster = pixels in a Paint layer."], ["⌫ Eraser", "Erase Paint layer pixels with the same brush (Shift+E)."],
      ["Mode", "Vector: the stroke's blend mode (Multiply, Screen, Overlay, Add, Color). Raster: Photoshop's paint modes - Behind paints under existing pixels, Clear erases, Multiply / Screen / Overlay / Soft Light / Color...", { k: "paint", mode: "multiply", vary: { p: "mode", v: ["source-over", "multiply", "screen", "overlay", "destination-over"], l: ["Normal", "Multiply", "Screen", "Overlay", "Behind"] } }],
      ["🔒 Lock transparency", "Raster: paint only where the layer already has pixels (shading inside a shape).", { k: "paint", mode: "source-over", vary: { p: "lock", v: [false, true], l: ["Off", "Locked: only on the blob"] } }], ["Opacity + ✎", "Stroke opacity; ✎ = pen pressure controls opacity."], ["Flow + ✈", "Paint per dab; ✈ = airbrush build-up."],
      ["Smoothing + ⚙", "Smoothing amount and its options."], ["Angle", "Tip angle."], ["⊙", "Pen pressure controls size."], ["Save preset", "Keep this brush under User Created."],
    ],
    tips: ["Keys: 1..0 opacity, Shift+1..0 flow, [ ] size, Shift+[ ] hardness, F5 Brush Settings, Shift+E Eraser."],
  },
  brushes: {
    title: "Brushes panel",
    intro: "All brushes in sets, like Photoshop's Brushes panel.",
    options: [["Sets", "General, Dry media, Wet media, Special effects (built in) + User Created and your own sets. Click a set name to fold it."], ["Search", "Filter by name."], ["Size", "The current brush size."], ["📂 Import .abr", "Photoshop brush files: their sampled tips and settings come in as a new set named after the file."], ["＋ New brush", "Save the current brush (every setting) as a preset."], ["📁 New set", "A set of yours; drag your brushes onto it."], ["★ Tip from selection", "The selected shapes' silhouette becomes a picture tip (like Photoshop's Define Brush Preset)."], ["Your brushes", "Double-click = rename; ⬇ = export JSON; ✕ twice = delete."]],
    tips: ["Patterns inside .abr files are not imported: a brush that uses one gets one of our grains."],
  },
  "paint-layers": {
    title: "Paint layers + Eraser (raster)",
    intro: "Output: Raster paints pixels instead of vector strokes. They go into a Paint layer - a picture at 2x resolution, only as big as what is painted (it grows when you paint past its edge). The first raster stroke makes one; later strokes go into the selected Paint layer or the top one.",
    options: [["Paint layer", "A normal layer in the list: move it, order it, hide it, bend it (FFD / bones / Bend & mesh) like a picture; in the Character Editor it can be a part."], ["Eraser (Shift+E)", "Clears pixels with the current brush - any tip, texture or scatter gives a textured eraser.", { k: "paint", mode: "destination-out" }], ["Paint modes", "Behind, Clear, Darken, Multiply, Color Burn, Lighten, Screen, Color Dodge, Add, Overlay, Soft / Hard Light, Difference, Exclusion, Hue, Saturation, Color, Luminosity.", { k: "paint", mode: "multiply", vary: { p: "mode", v: ["source-over", "destination-over", "destination-out", "multiply", "screen", "overlay", "color-dodge", "difference", "color", "luminosity"], l: ["Normal", "Behind", "Clear", "Multiply", "Screen", "Overlay", "Color Dodge", "Difference", "Color", "Luminosity"] } }], ["Lock transparency", "Paint only over existing pixels.", { k: "paint", mode: "source-over", vary: { p: "lock", v: [false, true], l: ["Off", "On"] } }], ["Rasterize / Expand", "Brush panel, with vector strokes selected."], ["Undo", "Every stroke is one undo step."]],
    looks: [["Soft shading", "Paint a base with Hard round, then Lock transparency + Soft round low flow in Multiply for shadows.", { k: "paint", mode: "multiply", lock: true }], ["Textured erasing", "Eraser with Chalk or Spatter: broken, worn edges."], ["Glow", "Raster + Soft round in Linear Dodge (Add) with a light colour.", { k: "paint", mode: "lighter" }]],
    anim: [["Animated paint", "Paint on different Paint layers and show them on different frames (layer in / out on the timeline) for frame-by-frame animation."]],
    tips: ["Raster strokes cannot be reshaped afterwards; keep line art vector and paint colour / shading raster."],
  },
  "tool-curve": {
    title: "Curvature pen",
    intro: "Illustrator's Curvature tool: click to place points and the curve stays smooth through them.",
    options: [["Click", "A smooth point."], ["Alt+click", "A corner point."], ["Double-click", "End the line; click the first point to close it."], ["On a shape", "Hover a point = it lights up (ring), drag it = it moves and the curve stays smooth; hover an edge = it lights up, drag = a new smooth point there; double-click a point = corner / smooth. Works on unselected shapes too."]],
    tips: ["Edits brush strokes too: the brush repaints along the new path."],
  },
  "tool-pen": {
    title: "Pen (P)",
    intro: "Illustrator's Pen: draw paths point by point, and edit any shape or brush stroke with the same hover states as the Curvature pen.",
    options: [["Click / drag (drawing)", "Click = a corner point, drag = a smooth point with handles; click the first point to close, double-click / Enter to finish."], ["Near a point", "It lights up with a −: a click deletes it, a drag moves it (nothing is deleted)."], ["Alt+click a point", "Makes it a straight corner (no handles)."], ["Alt+drag a point", "Pulls out its bezier handles (smooth)."], ["Near an edge", "It lights up with a +: a click adds a point there."], ["Unselected shapes", "Hovering lights them up; you can edit them straight away."], ["Shift", "Start a new path even over a shape."]],
    tips: ["Brush strokes are paths too: the brush repaints along the edited path."],
  },
  "tool-width": { title: "Width tool", intro: "Changes a line's thickness along its length.", options: [["Drag away from a line", "Thicker there (blends along the line)."], ["Drag toward it", "Thinner."], ["Spread", "How far along the line one change blends."], ["Line weight profiles", "Even, Taper, Start thin, End thin."]], looks: [["Comic ink", "Taper profile on outlines, then widen the dark side of shapes."]] },
  liquify: {
    title: "Liquify",
    intro: "Push and pull shapes with a brush, like Photoshop's Liquify.",
    options: [["Push", "Drags the outline along."], ["Twirl", "Swirls (Alt = the other way)."], ["Pucker / Bloat", "Pulls in / pushes out."], ["Smooth", "Evens bumps."], ["Crystallize / Wrinkle", "Spiky / crinkly edges."], ["Size / Strength", "Brush size ([ ]) and how strong."]],
    looks: [["Squash & stretch faces", "Bloat cheeks, Pucker mouth."], ["Hand-made wobble", "Wrinkle at low strength on stiff shapes."]],
    anim: [["Shape keys", "Motion record (Animate) or 'Key shape at playhead' to animate liquify changes."]],
    tips: ["Gradients and freeform fills bend with the shape."],
  },
  transform: {
    title: "Free transform / Warp",
    intro: "Scale, rotate, skew, distort, perspective and warp the selection.",
    options: [["Box handles", "Drag corners / edges = scale; just outside a corner = rotate."], ["Ctrl+corner", "Distort."], ["Ctrl+Shift+corner", "Perspective."], ["Ctrl+edge", "Skew."], ["Warp", "Bend the selection with a warp style (Arc, Bulge, Flag, Wave, Fish...) and a bend amount; Apply."]],
    looks: [["Flag / banner", "Warp Flag on text or a rectangle."], ["3D-ish sign", "Perspective on a flat shape."]],
  },
  "tool-viewffd": { title: "Reshape (FFD)", intro: "A lattice over the selected shapes (or the picked part): drag lattice points to bend them softly; presets bend in one click.", options: [["Drag a point", "Bends around it (soft falloff)."], ["Inside", "Move it; Alt = turn, Ctrl = scale."], ["Presets", "Bulge, pinch, lean, squash..."]], tips: ["Gradients and freeform fills follow the bend."] },
  "ffd-sets": {
    title: "FFD part sets",
    intro: "One FFD lattice over several body parts of a character - a whole left arm, a leg, the face - without grouping them, so the bones, Attach and layer order keep working.",
    options: [["Shift+click parts", "On the canvas (Select or FFD Editor): pick upper arm, forearm, hand..."], ["Make part set", "Name it (Left arm, Leg, Face) and make it: one lattice round all of them."], ["Rides on", "The part whose bone carries the lattice: pick the top of the chain (upper arm for an arm, head for the face). When that bone turns, the lattice turns with it."], ["Split the set", "Only the part it rides on keeps the FFD."], ["Ungroup into a part set", "For an older FFD made on a group inside a character: the group goes, its parts go back into the character (bones find them again), the FFD and its keys become a part set."], ["Set buttons", "Every set on the character - click one to edit it."]],
    looks: [["Rubber-hose arm", "Set: upper arm + forearm + hand, rides on upper arm. Bend preset on the middle columns = a smooth noodle arm."], ["Squash the face", "Set: head + eyes + mouth + brows, rides on head. Squash preset: the features squash with the head."], ["Leg anticipation", "Set: thigh + shin + foot. Pull the bottom row in before a jump."]],
    anim: [["Arm wave follow-through", "Key the set straight at frame 0, bent back at 6, bent forward at 12; the bones swing the arm while the lattice adds the overlap."], ["Breathing chest", "Set: body + neck; a Bulge key every 24 frames."]],
    tips: ["Every FFD layer you add on a set covers the whole set.", "The timeline row of a set opens it again (click its name)."],
  },
  "ffd-presets": {
    title: "FFD Editor · presets (shape tabs)",
    intro: "The FFD Editor (Animate mode, F) puts a lattice round the selected object; every edit is a key at the playhead. The 6 tabs hold one-click shapes - each picture below is the real FFD bending a test object.",
    options: [
      ["Basic tab", "Grow, shrink, round, pinch, each side curving in.", { k: "ffd", vary: { p: "sh", v: ["growAll", "round", "pinch", "inT"], l: ["Grow", "Round", "Pinch", "Top curves in"] } }],
      ["Edges tab", "One edge (or two) moves or slides.", { k: "ffd", vary: { p: "sh", v: ["topUp", "lrOut", "topSlideR", "leftIn"], l: ["Top edge up", "Left + right out", "Top slides right", "Left edge in"] } }],
      ["Inner tab", "Moves the inner lattice lines: bigger head, thinner waist, longer legs - proportions.", { k: "ffd", vary: { p: "sh", v: ["headBig", "waistThin", "lowerUp", "chestWide"], l: ["Head bigger", "Waist thinner", "Legs longer", "Chest wider"] } }],
      ["Curve tab", "Sides bulge out or curve in.", { k: "ffd", vary: { p: "sh", v: ["topBulge", "barrel", "hourglass", "tbDent"], l: ["Top bulges", "Barrel", "Hourglass", "Top + bottom in"] } }],
      ["Taper tab", "Narrower / wider ends, perspective-like tilts, pointed shapes.", { k: "ffd", vary: { p: "sh", v: ["topNarrow", "cone", "diamond", "tiltBack"], l: ["Top narrower", "Cone", "Diamond", "Tilt back"] } }],
      ["Bend tab", "C bends, curls, S curves, twists, leans.", { k: "ffd", vary: { p: "sh", v: ["bendL", "sCurve", "twistCW", "leanR"], l: ["Bend left", "S curve", "Twist", "Lean right"] } }],
      ["Additive", "On: a preset is ADDED to the shape at the playhead, so several stack. Off: it replaces it."],
      ["⚙ Columns / Rows", "More lattice points = finer control (3 x 3 = broad bends, 9 x 9 = local detail).", { k: "ffd", sh: "sCurve", vary: { p: "p", v: [{ nx: 3, ny: 3 }, { nx: 5, ny: 5 }, { nx: 9, ny: 9 }], l: ["3 x 3", "5 x 5", "9 x 9"] } }],
      ["⚙ Mode", "Smooth = the lattice bends in curves; Straight = flat cells (sharp folds); Perspective = a 2 x 2 projective box.", { k: "ffd", sh: "sCurve", vary: { p: "p.mode", v: ["smooth", "straight"], l: ["Smooth", "Straight"] } }],
      ["⚙ Softness", "Rounds off sharp corners of the bend.", { k: "ffd", sh: "bendL", p: { mode: "straight" }, vary: { p: "p.soft", v: [0, 0.5, 1], l: ["0", "0.5", "1"] } }],
      ["⚙ In-betweens", "A part that turns between two keys keeps its size (arc), instead of shrinking through the middle."],
    ],
    looks: [["Big-head cartoon", "Inner tab: Head bigger.", { k: "ffd", sh: "headBig" }], ["Hero chest", "Inner tab: Upper body wider.", { k: "ffd", sh: "chestWide" }], ["Leaning listener", "Bend tab: Lean left.", { k: "ffd", sh: "leanL" }], ["Melting", "Taper tab: Pear.", { k: "ffd", sh: "pear" }]],
    tips: ["Select an object first; ▶ Try it puts the shape on it as a new FFD layer at the playhead.", "Shift+click lattice points or drag a box to pick several; W / E / T = move / rotate / scale them."],
  },
  "ffd-modify": {
    title: "FFD Editor · Modify",
    intro: "Edit the lattice points you picked (click, Shift+click, or drag a box round them).",
    options: [
      ["Move / Rotate / Scale (W / E / T)", "What a drag does to the picked points; Alt+drag always rotates.", { k: "ffd", fall: { sel: [12], r: 0, c: "smooth", d: [0, -30] }, vary: { p: "fall.d", v: [[0, -30], [25, 0], [-20, 20]], l: ["Move up", "Move right", "Move down-left"] } }],
      ["X / Y / W / H / R", "Type exact moves (W and H can stay linked)."],
      ["Mirror (M)", "The twin points on the other side move mirrored with yours (Horizontal = left/right, Vertical = top/bottom). Copy to twins copies them now."],
      ["Stronger / Weaker", "All moves x 1.15 or x 0.85.", { k: "ffd", sh: "round", vary: { p: "amt", v: [0.6, 1, 1.4], l: ["Weaker", "As made", "Stronger"] } }],
      ["Flip", "Mirror the whole bend horizontally / vertically."],
      ["Align", "Line the picked points up (top, bottom, left, right, centres)."],
      ["Average (A)", "Evens the lattice out from its 4 corners - a quick tidy-up."],
      ["Align to Root", "Keeps the shape but moves it back to where it rests."],
      ["Reset Selected / Reset All (R)", "Back to the rest lattice."],
    ],
  },
  "ffd-falloff": {
    title: "FFD Editor · Falloff (soft selection)",
    intro: "Points round the ones you drag follow too, less the farther away they are - one smooth curve instead of a stretched spot. Below: the middle point pulled up.",
    options: [
      ["Radius %", "How far the falloff reaches (part of the lattice size). 0 = only the picked points move.", { k: "ffd", fall: { sel: [12], r: 0, c: "smooth", d: [0, -30] }, vary: { p: "fall.r", v: [0, 30, 70], l: ["0%", "30%", "70%"] } }],
      ["Curve", "How the pull fades: Linear (even), Smooth (soft start and end), Sharp (only near points), Round (wide dome).", { k: "ffd", fall: { sel: [12], r: 60, c: "smooth", d: [0, -30] }, vary: { p: "fall.c", v: ["linear", "smooth", "sharp", "sphere"], l: ["Linear", "Smooth", "Sharp", "Round"] } }],
    ],
    tips: ["The orange dashed circle on the canvas shows the reach."],
  },
  "ffd-keys": {
    title: "FFD Editor · Keys and curves",
    intro: "Every edit is a key at the playhead; between keys the lattice moves along the key's curve. Below: the same key pair (rest -> Round) with different curves, playing.",
    options: [
      ["Keys list", "Every key of the layer; click = go to it, ✕ = delete."],
      ["Curve", "How the move from this key to the next one goes.", { k: "ffd", to: "round", vary: { p: "c", v: ["linear", "ease", "overshoot", "bounce", "elastic"], l: ["Linear", "Ease", "Overshoot", "Bounce", "Elastic"] } }],
      ["Set key", "Keys the lattice as it is now at the playhead."],
    ],
    anim: [["Bouncy pop-in", "Rest at frame 0, Grow at 18, curve Overshoot.", { k: "ffd", to: "growAll", c: "overshoot" }], ["Elastic squash", "Rest -> Pinch with the Elastic curve.", { k: "ffd", to: "pinch", c: "elastic" }]],
  },
  "ffd-layers": {
    title: "FFD Editor · Layers",
    intro: "An object can carry several FFD layers; they add up (a breathing clip + a lean + a squash). Each layer is a row on the timeline.",
    options: [
      ["Pick a layer (radio)", "The one you edit."], ["Name", "Rename it."], ["Shown", "Hide a layer without deleting it."], ["S (solo)", "Only this layer bends the object."], ["✕", "Delete the layer."],
      ["+ New layer", "A new empty layer on the object."],
      ["Strength", "How much of the layer is applied (0 - 200 %, keyable).", { k: "ffd", sh: "round", vary: { p: "p.intensity", v: [0.5, 1, 2], l: ["50%", "100%", "200%"] } }],
    ],
    tips: ["Click a layer's row name on the timeline to come back to it from any tab."],
  },
  "ffd-clips": {
    title: "FFD Editor · Motion clips",
    intro: "Ready-made FFD motions: a click puts the clip on the selected object as a new layer at the playhead (some also move / turn / scale the object). Each card plays the real clip.",
    options: [["Categories", "Special Effects (entrance, exit, effect), Perform & Interact (move, perform, interactive), Combination, Transform."], ["Search", "Find a clip by name."], ["Clip bar", "On the timeline a clip is one bar: drag it to move it, drag its end to change its speed."]],
    anim: [["Breathe", "A calm idle loop.", { k: "ffd", clip: "breathe" }], ["Wiggle", "A happy jiggle.", { k: "ffd", clip: "wiggle" }], ["Jellyfish", "Squash and stretch swimming.", { k: "ffd", clip: "jellyfish" }], ["Scared", "Shrinks and shivers.", { k: "ffd", clip: "scared" }], ["Melt", "Sinks into a puddle.", { k: "ffd", clip: "melt" }], ["Pulse", "Beats like a heart.", { k: "ffd", clip: "pulse" }]],
  },
  "ffd-mine": {
    title: "FFD Editor · User Created",
    intro: "Your own lattice shapes and clips, kept as presets (JSON files) under User Created.",
    options: [["Save shape", "The lattice at the playhead as a one-click shape."], ["Save clip", "All the layer's keys as a clip you can put on anything."], ["📂 / 💾", "Load / save .t2ffd files (share them, back them up)."]],
  },
  "ffd-spring": {
    title: "FFD Editor · Spring (jelly follow-through)",
    intro: "The lattice lags behind and wobbles when the object moves - jelly, ears, bellies, hair. Below: the object slides right and back; the spring makes it wobble.",
    options: [
      ["Spring on", "Tick it on the layer."],
      ["Bounciness", "How long it keeps wobbling.", { k: "ffd", move: true, p: { sprOn: true, sprS: 35, sprG: 0, sprAnchor: "bottom" }, vary: { p: "p.sprB", v: [20, 60, 95], l: ["20", "60", "95"] } }],
      ["Speed", "How fast it wobbles (stiff = fast, loose = slow).", { k: "ffd", move: true, p: { sprOn: true, sprB: 80, sprG: 0, sprAnchor: "bottom" }, vary: { p: "p.sprS", v: [15, 50, 90], l: ["15", "50", "90"] } }],
      ["Gravity", "Sags (or lifts) while it moves."],
      ["Still side", "The side that stays put: Bottom (a jelly on a plate), Top (a hanging thing), None (all of it lags).", { k: "ffd", move: true, p: { sprOn: true, sprB: 80, sprS: 35, sprG: 0 }, vary: { p: "p.sprAnchor", v: ["bottom", "top", "none"], l: ["Bottom", "Top", "None"] } }],
      ["Preset", "Stiff, Firm, Default, Loose, Jelly..."],
    ],
    anim: [["Jelly slide", "Spring on, Bounciness 90, Still side Bottom, then key the object's position.", { k: "ffd", move: true, p: { sprOn: true, sprB: 90, sprS: 35, sprG: 5, sprAnchor: "bottom" } }]],
  },
  "char-modes": {
    title: "Character modes & selecting parts",
    intro: "Object, Edit and Pose modes for the characters on the canvas, and how to pick several body parts at once.",
    options: [["Object (Tab)", "A click selects the whole character: move, size, turn."], ["Edit (Tab)", "One part at a time: points, colours, details; the other parts fade."], ["Pose (Ctrl+Tab)", "Bones, IK, keys, the pose & animation library."], ["Shift+click a part", "Adds that body part (head, arm, leg...) to the selection instead of the whole character. Shift+click a selected part removes it."], ["Alt+click a selected part", "Takes it out of the selection."], ["Shift+click a part of the selected character", "Swaps the whole character for just that part."], ["Double-click", "Opens the Character Editor."]],
    tips: ["Parts picked this way stay in the character: bones and Attach keep working."],
  },
  "create-layers": { title: "Layers (Create step)", intro: "The named body parts of the new character - what you draw goes into the picked part.", options: [["Pick a part", "New shapes go into it."], ["Drag", "Order (top of the list = in front)."], ["Alt+drag", "A copy with its drawing."], ["Double-click", "Rename."], ["+ Part / 🗑 Part", "Add / remove parts."]] },
  "create-symmetry": { title: "Symmetry", intro: "Draw the left half: the right half follows live (lighter); arm_L shapes mirror into arm_R.", options: [["Symmetry on / off", "The live mirror."], ["Make real", "The mirrored half becomes its own shapes."], ["Line here", "Move the mirror axis."]] },
};
const ALIAS: Record<string, string> = { brushset: "brush", "ch-toolopt-brush": "brush", "dt-brush": "brush", "tool-paintbrush": "brush", "tool-eraser": "paint-layers", "ch-toolopt-liq": "liquify", "dt-liq": "liquify", "tool-liquify": "liquify", "ch-toolopt-xform": "transform", "dt-xform": "transform", "tool-xform": "transform", pens: "tool-pen" };
export const guideFor = (id: string): Guide | undefined => G[ALIAS[id] ?? id];
export const guideIds = () => Object.keys(G);
