// Tooner 2 phase 4: FX layers from the Depth view (a point light between two layers lights the far one, the near one covers it; a gradient
// layer), masks (Make mask from the selection, alpha / invert / brightness), bump (surface detail).
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5f.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(100); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const sum = (q) => q[0] + q[1] + q[2];
  const sh = (id, x, y, geom, fill, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill, stroke: null });
  const load = (n) => S((n) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: Object.fromEntries(n.map((q) => [q.id, q])), root: n.map((q) => q.id), anim: undefined, mods: undefined, sun: undefined } }); }, n);
  // (1) a point light between a far wall and a near box
  await load([sh("Far", 960, 540, { type: "rect", w: 1920, h: 1080 }, { type: "solid", color: "#203040" }, 0.5), sh("Near", 960, 540, { type: "rect", w: 300, h: 300 }, { type: "solid", color: "#606060" }, 1)]);
  await p.keyboard.press("Home");
  await p.click(".depth-toggle"); await p.waitForSelector(".t2-depth");
  const far0 = (await probe([[960 + 250, 540]]))[0], near0 = (await probe([[960, 540]]))[0];
  await S(() => window.__t2.useApp.setState({ selection: ["Far"] })); await p.waitForTimeout(50);
  await p.click(".depth-add-point");
  let sc = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return { root: s.root, sel: window.__t2.useApp.getState().selection }; });
  ok(sc.root.length === 3 && sc.root[0] === "Far" && sc.root[2] === "Near" && sc.sel[0] === sc.root[1], "(1) + Point in front of “Far” goes between Far and Near (and is selected)");
  const far1 = (await probe([[960 + 250, 540]]))[0], near1 = (await probe([[960, 540]]))[0];
  ok(sum(far1) > sum(far0) + 60, `(1) the far wall is lit around the light (${far0.slice(0, 3)} -> ${far1.slice(0, 3)})`);
  ok(Math.abs(sum(near1) - sum(near0)) < 6, "(1) the near box in front of the light covers it (unchanged)");
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes[window.__t2.useApp.getState().selection[0]].depth)) === 0.75, "(1) its depth is half way between the two layers (0.75)");
  // edit it in the inspector: radius bigger -> farther pixels lit
  const edge0 = (await probe([[960 + 600, 540]]))[0];
  await p.fill('.fx-editor .prop:has-text("Radius") input', "900"); await p.keyboard.press("Tab");
  const edge1 = (await probe([[960 + 600, 540]]))[0];
  ok(sum(edge1) > sum(edge0) + 20, `(1) a bigger radius in the light's settings lights farther (${sum(edge0)} -> ${sum(edge1)})`);
  // gradient layer behind Near: darkens the far wall at its end colour
  await S(() => window.__t2.useApp.setState({ selection: ["Near"] })); await p.selectOption(".depth-fx-side", "behind"); await p.click(".depth-add-gradient");
  sc = await S(() => window.__t2.useApp.getState().doc.scene.root); ok(sc[sc.length - 1] === "Near" && sc.length === 4, "(1) + Gradient behind “Near” sits just behind it");
  await p.click(".depth-close");
  // (2) masks
  await load([sh("Pic", 960, 540, { type: "rect", w: 600, h: 400 }, { type: "solid", color: "#e03030" }), sh("Hole", 960, 540, { type: "ellipse", rx: 120, ry: 120 }, { type: "linear", x0: -120, y0: 0, x1: 120, y1: 0, stops: [{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }] })]);
  await S(() => window.__t2.useApp.setState({ selection: ["Pic", "Hole"] }));
  await p.click(".mask-make");
  const ex = await S(() => { const n = window.__t2.useApp.getState().doc.scene.nodes; return [n.Pic.extra, n.Hole.extra]; });
  ok(ex[0] && ex[0].mask && ex[0].mask.id === "Hole" && ex[1].isMask, "(2) ✂ Make mask: the top object (Hole) masks Pic and is hidden");
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  let px = await probe([[960, 540], [1200, 540]]); ok(px[0][0] > 180 && px[0][1] < 90 && px[1][0] < 120, "(2) only the part of Pic inside the circle shows");
  await S(() => window.__t2.useApp.setState({ selection: ["Pic"] })); await p.check(".mask-invert");
  px = await probe([[960, 540], [1200, 540]]); ok(px[0][0] < 120 && px[1][0] > 180, "(2) Invert cuts a hole instead");
  await p.uncheck(".mask-invert"); await p.selectOption(".mask-mode", "luma");
  px = await probe([[860, 540], [1060, 540]]); ok(px[1][0] > px[0][0] + 60, `(2) by brightness: the white side of the gradient mask shows more (${px[0][0]} < ${px[1][0]})`);
  await p.click(".mask-release"); px = await probe([[1200, 540]]); ok(px[0][0] > 180, "(2) Release: the whole object shows again");
  ok(!(await S(() => window.__t2.useApp.getState().doc.scene.nodes.Hole.extra?.isMask)), "(2) ...and the mask object is a normal object again");
  // (3) bump
  await load([sh("Wall", 960, 540, { type: "rect", w: 600, h: 400 }, { type: "solid", color: "#a07050" })]);
  const row = Array.from({ length: 40 }, (_, i) => [760 + i * 10, 540]);
  const spread = (a) => { const v = a.map(sum); return Math.max(...v) - Math.min(...v); };
  const flat = spread(await probe(row));
  await S(() => window.__t2.useApp.setState({ selection: ["Wall"] })); await p.check(".bump-on");
  const bumpy = spread(await probe(row));
  ok(flat < 4 && bumpy > 40, `(3) Bump adds surface detail (spread ${flat} -> ${bumpy})`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
