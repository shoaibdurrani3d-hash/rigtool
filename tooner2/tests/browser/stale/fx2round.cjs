// Owner fix round 2026-12-08 (2): the Pen on a shape - hover states as the Curvature pen, click a point = delete, drag = move (no delete),
// Alt+click = corner, Alt+drag = handles, click an edge = a new point (also on brush strokes); FFD on a box bends smoothly; a raster
// stroke makes a Paint layer only as big as the stroke and shows in the Create step's mirror; leaving the Character Editor with changes
// asks Save / Don't save. Creation only. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const rect = { id: "R", kind: "shape", name: "R", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 200 }, fill: { type: "solid", color: "#e05050" }, stroke: null };
  await S((r) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { R: r }, root: ["R"], textures: {}, ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, rect);
  await p.keyboard.press("Home"); await wait(200);
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]), pts = (id = "R") => S((id) => window.__t2.anchorsOf(id), id);
  const hl = (wx, wy, r = 14) => p.evaluate(async ([wx, wy, r]) => { const c = document.querySelector(".t2-overlay"), x = c.getContext("2d"), q = c.getBoundingClientRect(), k = c.width / q.width, [cx, cy] = window.__t2.worldToClient(wx, wy), d = x.getImageData(Math.round((cx - q.x) * k - r * k), Math.round((cy - q.y) * k - r * k), Math.round(2 * r * k), Math.round(2 * r * k)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 150 && ((d[i] > 220 && d[i + 1] > 190 && d[i + 2] < 120) || (d[i] > 230 && d[i + 1] < 160 && d[i + 2] < 140))) n++; return n; }, [wx, wy, r]);
  await p.keyboard.press("p"); await wait(100);
  { const c = await W(811, 441); await p.mouse.move(c[0], c[1]); await wait(150); }
  ok((await hl(810, 440)) > 20, "(1) Pen near a point of an unselected shape: it lights up (remove-point state)");
  { const c = await W(960, 443); await p.mouse.move(c[0], c[1]); await wait(150); }
  ok((await hl(960, 440)) > 20, "(1) Pen near an edge: the edge lights up with + (add-point state)");
  await p.mouse.down(); await p.mouse.up(); await wait(200);
  ok((await pts()).length === 5, "(2) click the edge: a new point (5)");
  { const c = await W(810, 440), d = await W(780, 410); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(d[0], d[1], { steps: 6 }); await p.mouse.up(); await wait(200); }
  const a2 = await pts(); ok(a2.length === 5 && a2.some((q) => Math.abs(q[0] - 780) < 2 && Math.abs(q[1] - 410) < 2), "(3) drag a point: it moves, nothing deleted");
  { const c = await W(780, 410); await p.mouse.click(c[0], c[1]); await wait(200); }
  ok((await pts()).length === 4, "(4) click a point (no drag): it is deleted");
  { const q = (await pts())[0], c = await W(q[0], q[1]), d = await W(q[0] + 50, q[1] + 10); await p.keyboard.down("Alt"); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(d[0], d[1], { steps: 6 }); await p.mouse.up(); await p.keyboard.up("Alt"); await wait(200); }
  const hn = await S(async () => { const dt = await import("/src/ui/directTool.ts"), r = dt.readTarget(window.__t2.useApp.getState().doc.scene, { kind: "shape", id: "R" }); return r.sp[0].nodes.map((q) => Math.hypot(q.ox, q.oy)); });
  ok(hn.some((h) => h > 30), "(5) Alt+drag a point: it gets bezier handles");
  { const q = (await pts())[0], c = await W(q[0], q[1]); await p.keyboard.down("Alt"); await p.mouse.click(c[0], c[1]); await p.keyboard.up("Alt"); await wait(200); }
  const hn2 = await S(async () => { const dt = await import("/src/ui/directTool.ts"), r = dt.readTarget(window.__t2.useApp.getState().doc.scene, { kind: "shape", id: "R" }); const q = r.sp[0].nodes[0]; return Math.hypot(q.ox, q.oy) + Math.hypot(q.ix, q.iy); });
  ok(hn2 === 0 && (await pts()).length === 4, "(5) Alt+click a point: a straight corner (no handles, not deleted)");
  // a brush stroke: the Pen edits its path too
  await p.keyboard.press("Shift+B"); await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.raster = false; m.brush.stabilizer = 0; m.brushChanged(); });
  { const c = []; for (let i = 0; i < 8; i++) c.push(await W(500 + i * 60, 850 + Math.sin(i) * 20)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(300); }
  const bs = await S(() => window.__t2.useApp.getState().selection[0]), bp = await pts(bs);
  await p.keyboard.press("p"); { const q = bp[Math.floor(bp.length / 2)], c = await W(q[0], q[1]), d = await W(q[0], q[1] - 60); await p.mouse.move(c[0], c[1]); await wait(100); await p.mouse.down(); await p.mouse.move(d[0], d[1], { steps: 5 }); await p.mouse.up(); await wait(200); }
  const bp2 = await pts(bs), bn = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], bs);
  ok(bp2.length === bp.length && JSON.stringify(bp2) !== JSON.stringify(bp) && bn.stroke && bn.stroke.brush, "(6) the Pen drags a point of a brush stroke; it stays a brush stroke");
  // FFD on a box (Create step) + raster in Create: bound box + mirror
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], textures: {} } }); });
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport"); await wait(400);
  const A = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((n) => n.extra && n.extra.draft).extra.draft.axis; });
  await p.click('.cc-tools [data-ctool="rect"]'); { const a = await W(A - 300, 300), c = await W(A - 100, 500); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps: 5 }); await p.mouse.up(); await wait(200); }
  const box = await S(() => window.__t2.useApp.getState().selection[0]);
  await p.click('.cc-tools [data-ctool="viewffd"]'); await wait(150); await S((id) => window.__t2.useApp.getState().select([id]), box); await wait(100);
  await p.selectOption(".cc-opts select >> nth=-1", { index: 1 }).catch(() => {}); await p.click(".cc-opts .vffd-apply"); await wait(250);
  const bx = await pts(box); ok(bx.length > 12, `(7) FFD on a box: the edges are cut into pieces so the lattice bends it smoothly (${bx.length} points, was 4)`);
  await p.click('.cc-tools [data-ctool="paintbrush"]'); await p.click('.cc-canvas .brush-bar .bb-out [data-v="raster"]');
  { const c = []; for (let i = 0; i < 5; i++) c.push(await W(A - 300 + i * 40, 650 + i * 10)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(900); }
  const pl = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, n = Object.values(sc.nodes).find((q) => q.extra && q.extra.paint); return n && { w: n.extra.paint.w, h: n.extra.paint.h, fw: sc.frame.w, parent: sc.nodes[n.parent] && sc.nodes[n.parent].name }; });
  ok(pl && pl.w < 400 && pl.h < 200 && pl.parent === "Body", `(8) a small raster stroke: a Paint layer only as big as the stroke (${pl && Math.round(pl.w)} x ${pl && Math.round(pl.h)}, not ${pl && pl.fw} wide), in Body`);
  const mir = await S(async () => { const cs = await import("/src/ui/createState.ts"), d = cs.createDisplay(window.__t2.useApp.getState().doc.scene); return Object.values(d.nodes).some((n) => n.extra && n.extra.paint && n.extra.mirrorOf); });
  ok(mir, "(8) Symmetry: the Paint layer shows in the mirror half");
  if (SHOT) await p.screenshot({ path: SHOT + "/fx2-create.png" });
  // leaving with changes asks
  await p.click(".ced-cancel"); await wait(200);
  const btns = await p.$$eval(".t2-dialog.ask button", (e) => e.map((q) => q.textContent));
  ok(btns.join() === "Save,Don't save,Keep editing", "(9) Cancel with changes: " + btns.join(" / "));
  await p.click('.t2-dialog.ask [data-ask="Keep editing"]'); ok(!!(await p.$(".ced-win")), "(9) Keep editing: the editor stays");
  await p.click(".ced-x"); await p.click('.t2-dialog.ask [data-ask="Don\'t save"]'); await wait(300);
  ok(!(await p.$(".ced-win")) && (await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length)) === 0, "(9) Don't save: the scene is as before (nothing reaches the canvas)");
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport"); await p.click('.cc-tools [data-ctool="ellipse"]');
  { const a = await W(A - 100, 300), c = await W(A + 100, 500); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps: 5 }); await p.mouse.up(); await wait(200); }
  await p.click(".ced-x"); await p.click('.t2-dialog.ask [data-ask="Save"]'); await wait(400);
  ok(!(await p.$(".ced-win")) && (await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).some((n) => n.extra && n.extra.rig))), "(9) Save: the character is in the scene");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
