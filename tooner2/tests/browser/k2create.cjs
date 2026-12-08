// K2a (TOONER2_FEATURE_PLAN.md "K plan", mockup m15 B): ＋ New character opens the editor on step 1 Create with the REAL canvas inside
// it (one canvas only), the drawing tools on its left, Layers (the 10 body parts) on the right. The Curvature pen draws a half body into
// Body; Symmetry shows the other half (Make real adds it); the Curvature pen moves a point and adds one on an edge; Layers: drag = order,
// Alt+drag = a copy; Next = a rigged character (step Skeleton). SHOT = screenshot folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], anim: { fps: 24, frames: 100, tracks: {} } } }); }); await wait(200);
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport", { timeout: 10000 }); await wait(500);
  const info = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, d = Object.values(sc.nodes).find((n) => n.extra && n.extra.draft); if (!d) return null; return { id: d.id, axis: d.extra.draft.axis, sym: d.extra.draft.sym, root: sc.root.slice(), parts: d.children.map((c) => ({ name: sc.nodes[c].name, id: c, shapes: sc.nodes[c].children.slice() })) }; });
  let d = await info();
  ok((await p.$$(".t2-viewport")).length === 1 && !!(await p.$(".t2-vp-away")) && d && d.parts.length === 10, "(1) ＋ New character: step 1 Create, the real canvas inside the editor (one canvas), a draft with the 10 parts");
  ok((await p.$$(".cc-tools button")).length === 14 && (await p.$eval(".cc-row.on b", (e) => e.textContent)) === "Body" && (await S(() => window.__t2.useApp.getState().tool)) === "curve", "(1) the drawing tools on the left, Body picked, the Curvature pen on");
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]), A = d.axis;
  const click = async (x, y) => { const [cx, cy] = await W(x, y); await p.mouse.click(cx, cy); await wait(60); };
  for (const [x, y] of [[A, 300], [A - 120, 330], [A - 150, 650], [A, 680]]) await click(x, y);
  await click(A, 300); await wait(300); d = await info();
  const body = d.parts.find((q) => q.name === "Body");
  ok(body.shapes.length === 1 && d.root.length === 1, "(2) the Curvature pen: a closed half body, into Body (nothing loose on the canvas)");
  const sid = body.shapes[0], pts = () => S((id) => window.__t2.anchorsOf(id), sid);
  if (SHOT) await p.screenshot({ path: SHOT + "/k2a-create.png" });
  // the Curvature tool on the drawn shape: drag a point, drag an edge
  const p0 = await pts(), k = p0.findIndex((q) => Math.abs(q[0] - (A - 120)) < 2 && Math.abs(q[1] - 330) < 2);
  { const [x0, y0] = await W(A - 120, 330), [x1, y1] = await W(A - 170, 330); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); await wait(200); }
  const p1 = await pts(); ok(k >= 0 && p1.length === p0.length && Math.abs(p1[k][0] - (A - 170)) < 3 && Math.abs(p1[k][1] - 330) < 3, `(3) drag a point: it moves (${p0[k] && p0[k].map(Math.round)} -> ${p1[k] && p1[k].map(Math.round)})`);
  // an edge: the curve between point k and the next, at its middle (read from the shape as the tools read it)
  const mid = await p.evaluate(async ([id, k]) => { const dt = await import("/src/ui/directTool.ts"), sc = window.__t2.useApp.getState().doc.scene, r = dt.readTarget(sc, { kind: "shape", id }), N = r.sp[0].nodes, a = N[k], c = N[(k + 1) % N.length], P = [[a.x, a.y], [a.x + a.ox, a.y + a.oy], [c.x + c.ix, c.y + c.iy], [c.x, c.y]], t = 0.5, mt = 0.5; return [0, 1].map((j) => mt ** 3 * P[0][j] + 3 * mt * mt * t * P[1][j] + 3 * mt * t * t * P[2][j] + t ** 3 * P[3][j]); }, [sid, k]);
  { const [x0, y0] = await W(mid[0], mid[1]); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x0 - 20, y0, { steps: 5 }); await p.mouse.up(); await wait(200); }
  const p2 = await pts(); ok(p2.length === p1.length + 1, `(3) drag an edge: a new smooth point there (${p1.length} -> ${p2.length} points)`);
  // symmetry: on by default; Make real = the right half as its own shape
  ok(d.sym === true && !!(await p.$(".cc-sym-btn.on")), "(4) Symmetry on (the right half shows live, lighter)");
  await p.click(".cc-make-real"); await wait(200); d = await info();
  const bb = await S(([ids]) => ids.map((id) => window.__t2.anchorsOf(id).map((q) => q[0])).map((xs) => [Math.min(...xs), Math.max(...xs)]), [d.parts.find((q) => q.name === "Body").shapes]);
  ok(bb.length === 2 && bb[1][0] >= A - 2 && bb[0][1] <= A + 2, "(4) Make real: the mirrored half is its own shape on the right: " + JSON.stringify(bb.map((q) => q.map(Math.round))));
  // a head: pick Head, draw an ellipse
  await p.click('.cc-row.part[data-layer="Head"]'); await p.click('.cc-tools [data-ctool="ellipse"]');
  { const [x0, y0] = await W(A - 60, 160), [x1, y1] = await W(A + 60, 290); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 6 }); await p.mouse.up(); await wait(250); }
  d = await info(); ok(d.parts.find((q) => q.name === "Head").shapes.length === 1 && d.root.length === 1, "(5) Head picked + Ellipse: the head goes into Head");
  // layers: drag = order, Alt+drag = a copy (HTML drag and drop)
  const dnd = (src, tgt, alt) => S(([src, tgt, alt]) => { const a = document.querySelector(`.cc-row.part[data-layer="${src}"]`), c = document.querySelector(`.cc-row.part[data-layer="${tgt}"]`), dt = new DataTransfer(); a.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); c.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt })); c.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, altKey: alt })); }, [src, tgt, alt]);
  await dnd("leg_R", "Head", false); await wait(150); d = await info(); const names = d.parts.map((q) => q.name);
  ok(names.indexOf("leg_R") === names.indexOf("Head") + 1, "(6) drag leg_R onto Head: it goes in front of Head: " + names.join(","));
  await dnd("Head", "arm_L", true); await wait(150); d = await info();
  ok(d.parts.length === 11 && d.parts.some((q) => q.name === "Head copy" && q.shapes.length === 1), "(6) Alt+drag Head: a copy (with its drawing) - " + d.parts.length + " parts");
  await p.click(".cc-next"); await wait(500);
  const after = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return ch ? { parts: ch.children.map((c) => sc.nodes[c].name), draft: Object.values(sc.nodes).some((n) => n.extra && n.extra.draft), root: sc.root.length } : null; });
  ok(after && !after.draft && after.root === 1 && after.parts.includes("Body") && after.parts.includes("Head") && !after.parts.includes("foot_L"), "(7) Next: a rigged character from the drawn parts (empty parts dropped): " + (after && after.parts.join(",")));
  ok(!!(await p.$('.ced-step[data-step="views"].on')) && !!(await p.$(".cv-stage .t2-viewport")), "(7) the editor goes on to 360 views (K3: the View Studio has the canvas)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
