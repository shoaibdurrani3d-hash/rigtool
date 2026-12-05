// GPU vector raster (2026-12-05): changed shapes are drawn on the GPU straight into the atlas. Checks: the picture matches the CPU
// (Canvas2D) path; a face slider change shows in the very next frame (no stale bitmaps); timing of slider steps, GPU vs CPU.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
async function session(b, gpu) {
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((g) => { try { localStorage.setItem("t2.gpuRaster", g ? "on" : "off"); localStorage.setItem("t2.charTab", "all"); } catch {} }, gpu);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.click('.face-style[data-face="western"]'); await p.waitForSelector(".face-step");
  const fid = await p.$eval(".face-box", (e) => e.dataset.faceId);
  // a test shape set: holes (even-odd), a self-crossing star (non-zero), a see-through thick stroke over itself, an open curve
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, mk = (id, x, y, geom, fill, stroke) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill, stroke });
    const add = { ring: mk("ring", 1150, 450, { type: "path", d: "M -80 0 C -80 -44 -44 -80 0 -80 C 44 -80 80 -44 80 0 C 80 44 44 80 0 80 C -44 80 -80 44 -80 0 Z M -40 0 C -40 -22 -22 -40 0 -40 C 22 -40 40 -22 40 0 C 40 22 22 40 0 40 C -22 40 -40 22 -40 0 Z", evenodd: true }, { type: "solid", color: "#3a7bd5" }, { color: "#1c1c24", width: 4 }),
      star: mk("star", 1400, 450, { type: "path", d: "M 0 -90 L 53 73 L -86 -28 L 86 -28 L -53 73 Z" }, { type: "solid", color: "#f2c94c" }, { color: "#1c1c24", width: 3 }),
      loop: mk("loop", 1150, 700, { type: "path", d: "M -100 40 C -20 -120 60 140 100 -40 C 40 -100 -60 120 -100 40" }, null, { color: "#d0406088", width: 22 }),
      box: mk("box", 1400, 700, { type: "rect", w: 160, h: 110, r: 24 }, { type: "solid", color: "#5aa04a" }, { color: "#1c1c24", width: 6 }) };
    a.setScene({ ...sc, nodes: { ...sc.nodes, ...add }, root: [...sc.root, ...Object.keys(add)] }, "test shapes"); a.select([]); a.setTool("select"); a.setView({ cx: 1100, cy: 640, zoom: 0.9 }); });
  await p.waitForTimeout(400); await S(() => window.__t2.idle()); await p.waitForTimeout(300);
  const shot = await p.screenshot({ clip: { x: 340, y: 120, width: 960, height: 760 } });
  const prof = await S(() => ({ ...window.__t2.renderer().prof }));
  // heavy case: 6 characters with faces turning together (every part's drawing changes each step: many changed shapes per frame)
  for (let i = 0; i < 5; i++) { await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.click('.face-style[data-face="round"]'); }
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); a.setView({ cx: 960, cy: 700, zoom: 0.8 }); }); await p.waitForTimeout(300); await S(() => window.__t2.idle());
  const grab = () => S(() => { const c = document.querySelector("canvas.t2-gl"); const o = document.createElement("canvas"); o.width = 480; o.height = 300; o.getContext("2d").drawImage(c, 0, 0, c.width, c.height, 0, 0, 480, 300); return o.toDataURL(); });
  let stale = 0, ms = 0, rms = 0;
  for (let i = 1; i <= 8; i++) {
    const t = await S(async (v) => { const a = window.__t2.useApp, s = a.getState(), sc = s.doc.scene, nodes = { ...sc.nodes };
      for (const n of Object.values(sc.nodes)) if (n.extra && n.extra.rig) nodes[n.id] = { ...n, extra: { ...n.extra, rig: { ...n.extra.rig, view: v } } };
      const t0 = performance.now(); s.setScene({ ...sc, nodes }, "turn", "turn"); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); return [performance.now() - t0, window.__t2.renderer().stats.ms]; }, i * 22);
    const next = await grab(); await S(() => window.__t2.idle()); await p.waitForTimeout(80); const done = await grab();
    if (next !== done) stale++; ms += t[0]; rms += t[1];
  }
  ms /= 8; rms /= 8;
  // stress: 300 shapes whose outlines change every step (like liquify / morphs): time until the frame is complete, and late frames
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, nodes = { ...sc.nodes }, root = [...sc.root];
    for (let i = 0; i < 300; i++) { const id = "blob" + i; nodes[id] = { id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 200 + (i % 20) * 75, y: 150 + Math.floor(i / 20) * 55, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: "M -30 0 C -30 -20 30 -20 30 0 C 30 20 -30 20 -30 0 Z" }, fill: { type: "solid", color: "#4a9" }, stroke: { color: "#123", width: 2 } }; root.push(id); }
    a.setScene({ ...sc, nodes, root }, "blobs"); a.setView({ cx: 960, cy: 560, zoom: 0.9 }); });
  await S(() => window.__t2.idle()); await p.waitForTimeout(200);
  let late2 = 0, full = 0;
  for (let st = 1; st <= 6; st++) {
    const r = await S(async (st) => { const a = window.__t2.useApp, s = a.getState(), sc = s.doc.scene, nodes = { ...sc.nodes };
      for (let i = 0; i < 300; i++) { const id = "blob" + i, w = 30 + 10 * Math.sin(st + i), h = 20 + 8 * Math.cos(st * 1.3 + i); nodes[id] = { ...nodes[id], geom: { type: "path", d: `M ${-w} 0 C ${-w} ${-h} ${w} ${-h} ${w} 0 C ${w} ${h} ${-w} ${h} ${-w} 0 Z` } }; }
      const t0 = performance.now(); s.setScene({ ...sc, nodes }, "morph", "morph");
      await new Promise((r) => requestAnimationFrame(() => r())); const q = window.__t2.renderer().stats.queued; await window.__t2.idle(); await new Promise((r) => requestAnimationFrame(() => r()));
      return [q, performance.now() - t0]; }, st);
    if (r[0] > 0) late2++; full += r[1];
  }
  full /= 6;
  await p.close();
  return { shot, prof, stale, ms, rms, late2, full, errs };
}
(async () => {
  const b = await chromium.launch();
  const G = await session(b, true), C = await session(b, false);
  ok(G.prof.gpuJobs > 20 && !C.prof.gpuJobs, `(1) GPU path used: ${G.prof.gpuJobs} shapes on the GPU (${(G.prof.gpuMs ?? 0).toFixed(1)} ms in all); CPU run: ${C.prof.gpuJobs ?? 0}`);
  // compare the two pictures (in a page)
  const p = await b.newPage();
  const diff = await p.evaluate(async ([a, c]) => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [A, B] = await Promise.all([load(a), load(c)]), w = A.width, h = A.height, cv = document.createElement("canvas"); cv.width = w; cv.height = h; const x = cv.getContext("2d");
    x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, w, h).data; x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const db = x.getImageData(0, 0, w, h).data;
    let big = 0, any = 0; for (let i = 0; i < da.length; i += 4) { const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); if (d > 8) any++; if (d > 96) big++; }
    return { total: w * h, any, big };
  }, ["data:image/png;base64," + G.shot.toString("base64"), "data:image/png;base64," + C.shot.toString("base64")]);
  const fs = require("fs"); if (process.env.SHOTDIR) { fs.writeFileSync(process.env.SHOTDIR + "/gpu.png", G.shot); fs.writeFileSync(process.env.SHOTDIR + "/cpu.png", C.shot); }
  ok(diff.big / diff.total < 0.002 && diff.any / diff.total < 0.03, `(2) GPU picture = CPU picture: ${(100 * diff.any / diff.total).toFixed(2)}% pixels differ a little (edge smoothing), ${(100 * diff.big / diff.total).toFixed(3)}% differ a lot`);
  ok(G.stale === 0, `(3) 6 characters turning: GPU frames fully drawn at once (${G.stale} of 8 late; CPU path: ${C.stale} of 8 late)`);
  console.log(`     two frames after each turn step: GPU ${G.ms.toFixed(1)} ms, CPU ${C.ms.toFixed(1)} ms; renderer work per frame: GPU ${G.rms.toFixed(1)} ms, CPU ${C.rms.toFixed(1)} ms`);
  ok(G.late2 === 0, `(4) 300 shapes changing outline every step: GPU draws them in the same frame (${G.late2} of 6 steps waited for the CPU workers; CPU path: ${C.late2} of 6)`);
  console.log(`     time until each of those frames is complete: GPU ${G.full.toFixed(1)} ms, CPU ${C.full.toFixed(1)} ms (this test browser has no graphics card: the GPU runs in software here)`);
  ok(!G.errs.length && !C.errs.length, "no page errors " + [...G.errs, ...C.errs].join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
