// V4 check for the owner (2026-12-05): library motions at every turn on the 3 kinds of characters (imported SVG with bending limbs, the
// stick person, a person skeleton on your own shapes), each holding a sword in the right hand. Writes OUT/sheet-<motion>.png (rows =
// characters, columns = the 8 turns, one frame) and OUT/turn-<n>.png frames of the three walking / running / jumping while they turn
// (make a video: ffmpeg -framerate 24 -i OUT/turn-%04d.png ...). Uses the app's own modules and renderer. OUT=dir node motion-sheet.cjs
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.env.URL || "http://localhost:5200/", OUT = process.env.OUT || "motion-sheet";
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2400, height: 1100 }, deviceScaleFactor: 1 }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((mesh) => { try { localStorage.setItem("t2.turnWidget", "0"); localStorage.setItem("t2.bendMesh", mesh); } catch {} }, process.env.BEND === "outline" ? "0" : "1");      // BEND=outline: bending parts reshaped on the CPU
  await p.addStyleTag({ content: ".tool-badge{display:none!important}" }).catch(() => {});
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 }); await p.addStyleTag({ content: ".tool-badge{display:none!important}" });
  // build a scene: rows of characters (kind x view), each with a motion; travel off (they walk on the spot)
  const build = (spec) => p.evaluate(async (spec) => {
    const [doc, anim, rig, ci, sp, ch, sample, ml, props, libm, geom, ed] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/rig.ts", "/src/core/charImport.ts", "/src/core/stickPerson.ts", "/src/modes/character.tsx", "/src/data/sampleCharacter.ts", "/src/core/motionLib.ts", "/src/core/props.ts", "/src/data/stickrigLib.json?import", "/src/core/geom.ts", "/src/ui/charEditor.tsx"].map((u) => import(u)));
    const lib = libm.default ?? libm, A = (id) => lib.anims.find((q) => q.id === id);
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: spec.frames } };
    const mk = (id, x, y, rx, ry, c) => ({ id, kind: "shape", name: id.replace(/\d+$/, ""), parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx, ry }, fill: { type: "solid", color: c }, stroke: { color: "#2a2a30", width: 3 } });
    let n = 0; const made = [];
    for (const it of spec.items) {
      let id;
      if (it.kind === "svg") { const r = ch.importCharacter(s, sample.SAMPLE_CHARACTER_SVG, "biped"); id = r.id; s = ci.attachRest(ed.autoFitPerson(r.scene, id), id).scene; }
      else if (it.kind === "stick") { const r = sp.addStickPerson(s, 0, 0, 300); s = r.scene; id = r.id; }
      else { n++; const c = ["#e2a35a", "#5a8fe2", "#e25a6a", "#6ac27a"], ns = [mk("head" + n, 400, 260, 36, 40, "#f2c9a0"), mk("body" + n, 400, 400, 48, 90, c[0]), mk("arm_r" + n, 340, 400, 12, 70, c[2]), mk("arm_l" + n, 460, 400, 12, 70, c[1]), mk("leg_r" + n, 380, 570, 15, 80, c[2]), mk("leg_l" + n, 420, 570, 15, 80, c[1]), mk("foot_r" + n, 375, 660, 22, 9, "#333"), mk("foot_l" + n, 425, 660, 22, 9, "#333")];
        const o = { ...s.nodes }; for (const q of ns) o[q.id] = q; const r = ch.rigSelection({ ...s, nodes: o, root: [...s.root, ...ns.map((q) => q.id)] }, ns.map((q) => q.id), "biped"); s = r.scene; id = r.id; }
      s = props.addProp(s, id, "sword", "haR").scene;
      // size 300 tall, feet on the row's ground line, at its column
      const box = () => { const sc = anim.applyPose(s, 0); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of doc.subtree(sc, id, [])) { const nd = sc.nodes[q]; if (!nd || nd.kind !== "shape" || !nd.visible) continue; const W = window.__t2.worldAff(sc, nd, false), bb = geom.geomBox(nd.geom), pts = [[bb.x0, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1], [bb.x1, bb.y0]]; for (const [u, v] of pts) { const X = W[0] * u + W[2] * v + W[4], Y = W[1] * u + W[3] * v + W[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } } return { x0, y0, x1, y1 }; };
      const rr = rig.rigOf(s.nodes[id]), H = rig.rigHeight(rr), k = 300 / H, nd = s.nodes[id];
      s = { ...s, nodes: { ...s.nodes, [id]: { ...nd, t: { ...nd.t, sx: k, sy: k } } } };
      const bx = box(), cx = (bx.x0 + bx.x1) / 2; s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.nodes[id].t.x + it.x - cx, y: s.nodes[id].t.y + it.y - bx.y1 } } } };
      s = rig.setRig(s, id, (q) => ({ ...q, view: it.view }));
      const a = A(it.motion); s = ml.applyLibAnim(s, id, a, { start: 0, loops: Math.ceil(spec.frames / a.len), travel: false }).scene;
      if (it.turn) { s = anim.setKey(anim.setKey(s, id, "rig.view", 0, 0), id, "rig.view", spec.frames, it.turn); }
      made.push(id);
    }
    if (s.anim.frames < spec.frames) s = { ...s, anim: { ...s.anim, frames: spec.frames } };
    const app = window.__t2.useApp.getState(); app.loadDoc({ ...app.doc, scene: s }); window.__t2.useApp.setState({ timeline: false });
    app.setView({ cx: spec.cx, cy: spec.cy, zoom: spec.zoom }); return made.length;
  }, spec);
  const vp = async () => (await p.locator(".t2-viewport").boundingBox());
  const frameShot = async (f, file, clip) => { await p.evaluate((f) => window.__t2.useApp.getState().setFrame(f), f); await p.waitForTimeout(60); await p.evaluate(() => window.__t2.idle()); await p.screenshot({ path: file, clip }); };
  const kinds = [["svg", "Imported SVG (bending arms / legs)"], ["stick", "Stick person"], ["own", "Your own shapes (person skeleton)"]], views = [0, 45, 90, 135, 180, 225, 270, 315];
  // 1) sheets: one per motion, rows = kinds, columns = views
  for (const [motion, f] of (process.env.ONLY ? [[process.env.ONLY, Number(process.env.FRAME || 4)]] : [["walk", 3], ["run", 4], ["jump", 12]])) {
    const items = []; kinds.forEach(([k], r) => views.forEach((v, c) => items.push({ kind: k, view: v, motion, x: 210 + c * 215, y: 350 + r * 345 })));
    const box = await vp(); await build({ items, frames: 48, cx: 210 + 3.5 * 215, cy: 545, zoom: Math.min(box.width / 1820, box.height / 1080) });
    await frameShot(f, path.join(OUT, `sheet-${motion}.png`), { x: box.x + box.width / 2 - 900, y: box.y + 4, width: 1800, height: box.height - 8 });
  }
  // 2) the turn: the three walk (then run, jump) on the spot while turning twice round
  let i = 0;
  if (!process.env.ONLY) for (const [motion, frames] of [["walk", 96], ["run", 72], ["jump", 48]]) {
    await build({ items: kinds.map(([k], c) => ({ kind: k, view: 0, motion, x: 620 + c * 340, y: 820, turn: motion === "jump" ? 360 : 720 })), frames, cx: 960, cy: 650, zoom: 1.3 });
    const box = await vp(), clip = { x: box.x + box.width / 2 - 640, y: box.y + box.height / 2 - 330, width: 1280, height: 660 };
    for (let f = 0; f < frames; f++) await frameShot(f, path.join(OUT, `turn-${String(i++).padStart(4, "0")}.png`), clip);
  }
  console.log(errs.length ? "page errors: " + errs.join(" | ") : "ok", i, "frames");
  await b.close();
})();
