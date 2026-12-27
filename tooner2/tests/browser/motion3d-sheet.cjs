// V5 check for the owner (2026-12-06): one library motion through 3D Motion -> 2D (src/core/motion3d.ts, the same code the window runs)
// at 7 projections (Front, 3/4 R, Side R, 3/4 back R, Back, 3/4 back L, Side L) on the 3 kinds of characters (imported SVG with bending
// limbs, the stick person, a person skeleton on your own shapes). Root motion off (on the spot), foot contact on. Writes
// OUT/sheet-<motion>.png (rows = characters, columns = projections, one frame) and OUT/loop-<n>.png frames of the whole sheet playing
// (make a video: ffmpeg -framerate 24 -i OUT/loop-%04d.png ...). MOTION=walk FRAME=9 OUT=dir node motion3d-sheet.cjs
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.env.URL || "http://localhost:5200/", OUT = process.env.OUT || "motion3d-sheet", MOTION = process.env.MOTION || "walk", FRAME = Number(process.env.FRAME || 9);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2400, height: 1100 }, deviceScaleFactor: 1 }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.turnWidget", "0"); localStorage.setItem("t2.bendMesh", "1"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 }); await p.addStyleTag({ content: ".tool-badge{display:none!important}" });
  const projs = process.env.PROJS ? process.env.PROJS.split(",").map(Number) : [0, 45, 90, 135, 180, -135, -90], kinds = process.env.KINDS ? process.env.KINDS.split(",") : ["svg", "stick", "own"];
  const items = []; kinds.forEach((k, r) => projs.forEach((pr, c) => items.push({ kind: k, proj: pr, x: 210 + c * 250, y: 350 + r * 345 })));
  const box = await p.locator(".t2-viewport").boundingBox();
  const spec = { items, motion: MOTION, frames: 76, cx: 210 + 3 * 250, cy: 545, zoom: Math.min(box.width / 1820, box.height / 1080) };
  const len = await p.evaluate(async (spec) => {
    const [doc, anim, rig, ci, sp, ch, sample, libm, geom, ed, m3] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/rig.ts", "/src/core/charImport.ts", "/src/core/stickPerson.ts", "/src/modes/character.tsx", "/tests/fixtures/baseCharacter.ts", "/src/data/stickrigLib.json?import", "/src/core/geom.ts", "/src/ui/charEditor.tsx", "/src/core/motion3d.ts"].map((u) => import(u)));
    const lib = libm.default ?? libm, A = lib.anims.find((q) => q.id === spec.motion);
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: spec.frames } };
    const mk = (id, x, y, rx, ry, c) => ({ id, kind: "shape", name: id.replace(/\d+$/, ""), parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx, ry }, fill: { type: "solid", color: c }, stroke: { color: "#2a2a30", width: 3 } });
    let n = 0;
    for (const it of spec.items) {
      let id;
      if (it.kind === "svg") { const r = ch.importCharacter(s, sample.BASE_CHARACTER_SVG, "biped"); id = r.id; s = ci.attachRest(ed.autoFitPerson(r.scene, id), id).scene; }
      else if (it.kind === "stick") { const r = sp.addStickPerson(s, 0, 0, 300); s = r.scene; id = r.id; }
      else { n++; const c = ["#e2a35a", "#5a8fe2", "#e25a6a"], ns = [mk("head" + n, 400, 260, 36, 40, "#f2c9a0"), mk("body" + n, 400, 400, 48, 90, c[0]), mk("arm_r" + n, 340, 400, 12, 70, c[2]), mk("arm_l" + n, 460, 400, 12, 70, c[1]), mk("leg_r" + n, 380, 570, 15, 80, c[2]), mk("leg_l" + n, 420, 570, 15, 80, c[1]), mk("foot_r" + n, 375, 660, 22, 9, "#333"), mk("foot_l" + n, 425, 660, 22, 9, "#333")];
        const o = { ...s.nodes }; for (const q of ns) o[q.id] = q; const r = ch.rigSelection({ ...s, nodes: o, root: [...s.root, ...ns.map((q) => q.id)] }, ns.map((q) => q.id), "biped"); s = r.scene; id = r.id; }
      // size 300 tall, feet on the row's ground line, at its column
      const bx0 = () => { const sc = anim.applyPose(s, 0); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of doc.subtree(sc, id, [])) { const nd = sc.nodes[q]; if (!nd || nd.kind !== "shape" || !nd.visible) continue; const W = window.__t2.worldAff(sc, nd, false), bb = geom.geomBox(nd.geom), pts = [[bb.x0, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1], [bb.x1, bb.y0]]; for (const [u, v] of pts) { const X = W[0] * u + W[2] * v + W[4], Y = W[1] * u + W[3] * v + W[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } } return { x0, y0, x1, y1 }; };
      const rr = rig.rigOf(s.nodes[id]), H = rig.rigHeight(rr), k = 300 / H, nd = s.nodes[id];
      s = { ...s, nodes: { ...s.nodes, [id]: { ...nd, t: { ...nd.t, sx: k, sy: k } } } };
      const bx = bx0(), cx = (bx.x0 + bx.x1) / 2; s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.nodes[id].t.x + it.x - cx, y: s.nodes[id].t.y + it.y - bx.y1 } } } };
      s = m3.applyMotion3D(s, id, { kind: "lib", anim: A }, { ...m3.M3_DEFAULT, proj: it.proj, root: false, loops: 3 }).scene;
    }
    if (s.anim.frames < spec.frames) s = { ...s, anim: { ...s.anim, frames: spec.frames } };
    const app = window.__t2.useApp.getState(); app.loadDoc({ ...app.doc, scene: s }); window.__t2.useApp.setState({ timeline: false });
    app.setView({ cx: spec.cx, cy: spec.cy, zoom: spec.zoom }); return A.len;
  }, spec);
  const clip = { x: box.x + box.width / 2 - 900, y: box.y + 4, width: 1800, height: box.height - 8 };
  const frameShot = async (f, file) => { await p.evaluate((f) => window.__t2.useApp.getState().setFrame(f), f); await p.waitForTimeout(60); await p.evaluate(() => window.__t2.idle()); await p.screenshot({ path: file, clip }); };
  await frameShot(FRAME, path.join(OUT, `sheet-${MOTION}.png`));
  let i = 0; if (!process.env.NOLOOP) for (let f = 4; f < 4 + 2 * len; f++) await frameShot(f, path.join(OUT, `loop-${String(i++).padStart(4, "0")}.png`));
  console.log(errs.length ? "page errors: " + errs.join(" | ") : "ok", i, "frames");
  await b.close();
})();
