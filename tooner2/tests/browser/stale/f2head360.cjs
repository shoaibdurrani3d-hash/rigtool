// F2 (face mockup F2): the 🔄 360 Head Creator - Quick Head Turn Setup (live sliders, Apply), the pad (pick a point = the head turns
// there), Transform numbers + dragging a layer with the 🔄 tool, layer order per point from the 🗂 Layer Manager, Mirror, ◆ key the
// head turn, Preview drag in the pad, the guide. SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async () => {      // the owner's base character with its head as named face layers (charExamples.addLayeredCharacter)
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 48 } }, r = ex.addLayeredCharacter(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]);
    window.__t2.useApp.getState().setView({ zoom: 3 }); return r.id;
  });
  await wait(200); await S(async () => {      // the face in the middle of the canvas
    const G = await import("/src/core/geom.ts"), T = window.__t2, a = T.useApp.getState(), s = a.doc.scene, f = Object.values(s.nodes).find((n) => n.name === "face"), sh = s.nodes[f.children[0]], m = T.worldAff(s, sh), b = G.geomBox(sh.geom);
    const c = T.worldToClient(m[0] * (b.x0 + b.x1) / 2 + m[2] * (b.y0 + b.y1) / 2 + m[4], m[1] * (b.x0 + b.x1) / 2 + m[3] * (b.y0 + b.y1) / 2 + m[5]), R = document.querySelector("canvas").getBoundingClientRect();
    a.setView({ cx: a.view.cx + (c[0] - (R.left + R.width / 2)) / a.view.zoom, cy: a.view.cy + (c[1] - (R.top + R.height / 2)) / a.view.zoom }); });
  await wait(200);
  await wait(300);
  const id = (nm) => S((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const node = (i) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], i);
  const eyeR = await id("eye_r"), eyeL = await id("eye_l"), head = await id("head"), mouth = await id("mouth"), earR = await id("ear_r");
  const t0 = (await node(eyeR)).t;
  // (1) open from the Face card: the window + the 🔄 tool
  await p.click(".h3-open"); await p.waitForSelector('[data-editor="h360"] .h3-start', { timeout: 8000 });
  ok(await S(() => window.__t2.useApp.getState().tool) === "h360", "(1) 🔄 360 Head Creator opens with its tool");
  // (2) Quick setup: a slider shows the direction live
  await p.click('[data-editor="h360"] .h3-start'); await p.waitForSelector('[data-q="r"]');
  await p.$eval('[data-q="r"]', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "60"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(150);
  let r = await rig(); ok(r.hx === 1 && (await node(eyeR)).t.x > t0.x + 3, "(2) Quick: Right 60 shows the head turned right live");
  await p.click('[data-q="apply"]'); await wait(150); r = await rig();
  ok(["1:0", "-1:0", "0:1", "0:-1"].every((k) => r.h360.pts[k]) && r.h360.quick.r === 60 && r.clip[0][eyeR] && (r.hx ?? 0) === 0, "(2) Apply: the 4 directions set, Right 60 kept, eyes masked, the head back to the front");
  const tb = (await node(eyeR)).t; ok(Math.abs(tb.x - t0.x) < 1e-6 && Math.abs(tb.sx - t0.sx) < 1e-6, "(2) at the front the drawing is exactly as drawn");
  // (3) pick Right on the pad
  await p.click('[data-editor="h360"] [data-pt="1:0"]'); await wait(150); r = await rig();
  const face = await id("face"), ch = await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children, head);
  ok(r.hx === 1 && (await node(eyeR)).t.x > t0.x + 3 && ch.indexOf(earR) < ch.indexOf(face), "(3) pad Right: the head turns right, the ears are under the face (Auto Layering)");
  { const hr = await S(async () => { const G = await import("/src/core/geom.ts"), s = window.__t2.useApp.getState().doc.scene, shapes = (nm) => { const out = [], w = (q) => { if (q.kind === "shape") out.push(q); else if (q.kind === "group") q.children.forEach((c) => w(s.nodes[c])); }; w(Object.values(s.nodes).find((q) => q.name === nm)); return out; };
      const f = shapes("hair_front"), b = shapes("hair_back"), now = G.geomBox(f[0].geom), was = f[0].extra && f[0].extra.h3g ? G.geomBox(f[0].extra.h3g.geom) : null;
      return { bent: !!was, inside: !!was && now.x0 >= was.x0 - 0.5 && now.x1 <= was.x1 + 0.5 && now.y0 >= was.y0 - 0.5, back: b.every((q) => !(q.extra && q.extra.h3g)), wrap: (Object.values(s.nodes).find((q) => q.extra && q.extra.rig).extra.rig.h360.wrap || {}).layers }; });
    ok(hr.bent && hr.inside && hr.back && hr.wrap && hr.wrap.length === 1, "(3) Wrap hair: at Right the front hair bends round the head inside its own outline, the back hair stays " + JSON.stringify(hr)); }
  ok(/Right/.test(await p.textContent('[data-h3="pt"]')), "(3) the point's name shows: " + (await p.textContent('[data-h3="pt"]')));
  // (4) Transform numbers on the picked layer
  await S((i) => window.__t2.useApp.getState().select([i]), eyeR); await wait(100);
  const w = p.locator('[data-editor="h360"] .h3-num', { hasText: "Width" }).locator("input"); await w.fill("50"); await w.press("Enter"); await wait(120);
  r = await rig(); ok(Math.abs(r.h360.pts["1:0"].xf[eyeR].sx - 0.5) < 1e-6, "(4) Width 50 % stored for Eye R at Right");
  // (5) drag Eye L on the canvas with the 🔄 tool
  const x0 = r.h360.pts["1:0"].xf[eyeL].x;
  const box = await S(async (i) => { const G = await import("/src/core/geom.ts"), T = window.__t2, s = T.useApp.getState().doc.scene; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const walk = (q) => { const n = s.nodes[q]; if (n.kind === "group") return n.children.forEach(walk); const m = T.worldAff(s, n), bb = G.geomBox(n.geom); for (const [x, y] of [[bb.x0, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1], [bb.x1, bb.y0]]) { const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } };
    walk(i); return T.worldToClient(x0 + (x1 - x0) * 0.14, (y0 + y1) / 2); }, eyeL);      // on the white, beside the iris (a click on the iris picks the iris)
  await p.mouse.move(box[0], box[1]); await p.mouse.down(); await p.mouse.move(box[0] + 12, box[1] + 2, { steps: 6 }); await p.mouse.up(); await wait(150);
  r = await rig(); ok((await S(() => window.__t2.useApp.getState().selection[0])) === eyeL && r.h360.pts["1:0"].xf[eyeL].x > x0 + 1, `(5) 🔄 drag on the canvas moves Eye L at Right (x ${x0.toFixed(1)} -> ${r.h360.pts["1:0"].xf[eyeL].x.toFixed(1)})`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (6) the Layer Manager drag sets this point's order
  await p.click('.rail-win[data-railwin="lmgr"]'); await p.waitForSelector('[data-editor="lmgr"] .hl-row'); ok(!!(await p.$('[data-editor="lmgr"] .hl-pt')), "(6) the Layer Manager says the order is this point's");
  const nose = await id("nose"), bm = await (await p.$(`[data-hl="${nose}"]`)).boundingBox(), first = await (await p.$(`[data-editor="lmgr"] .hl-row.d1`)).boundingBox();
  await p.mouse.move(bm.x + 60, bm.y + bm.height / 2); await p.mouse.down(); await p.mouse.move(bm.x + 60, bm.y - 10, { steps: 4 }); await p.mouse.move(first.x + 60, first.y + 4, { steps: 6 }); await p.mouse.up(); await wait(150);
  r = await rig(); const ord = r.h360.pts["1:0"].order && r.h360.pts["1:0"].order[head];
  ok(ord && ord.at(-1) === nose && (await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children.at(-1), head)) === nose, "(6) the nose dragged to the top = in front of the mouth at Right only");
  await p.click('[data-editor="h360"] [data-pt="0:0"]'); await wait(120); { const k = await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children, head); ok(k.indexOf(nose) < k.indexOf(mouth), "(6) at the front the drawing's order is back (the nose under the mouth)"); }
  await p.click('[data-editor="h360"] [data-pt="1:0"]'); await wait(100);
  // (7) Mirror all right -> left
  await p.click('[data-h3b="mirror-r"]'); await wait(100); r = await rig();
  ok(Math.abs(r.h360.pts["-1:0"].xf[eyeL].sx - 0.5) < 1e-6, "(7) ◫ All R→L: Eye L at Left = Eye R at Right (Width 50 %)");
  // (8) key the head turn: front at 0, Right at 12
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.click('[data-h3b="front"]'); await p.click('[data-h3b="key"]');
  await S(() => window.__t2.useApp.getState().setFrame(12)); await p.click('[data-editor="h360"] [data-pt="1:0"]'); await p.click('[data-h3b="key"]'); await wait(100);
  const tr = await S((c) => window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.hx"], cid);
  await S(() => window.__t2.useApp.getState().setFrame(6)); await wait(100); r = await rig();
  ok(tr && tr.length === 2 && r.hx > 0.2 && r.hx < 0.8, `(8) ◆ head turn keyed at 0 and 12; frame 6 is half turned (hx ${r.hx.toFixed(2)})`);
  // (9) Preview: drag in the pad
  const pad = await (await p.$('[data-editor="h360"] .h3-pad')).boundingBox();
  await p.mouse.move(pad.x + pad.width * 0.25, pad.y + pad.height * 0.3); await p.mouse.down(); await p.mouse.move(pad.x + pad.width * 0.2, pad.y + pad.height * 0.25, { steps: 3 }); await p.mouse.up(); await wait(100); r = await rig();
  ok(r.hx < -0.2 && r.hy > 0.2, `(9) ▶ Preview drag in the pad turns the head (${r.hx.toFixed(2)}, ${r.hy.toFixed(2)})`);
  // (10) guide
  await p.click('[data-editor="h360"] .guide-btn'); await wait(200); ok(/360 Head Creator/.test(await p.textContent("body")) && /Quick Head Turn Setup/.test(await p.textContent("body")), "(10) the 📖 guide opens on 360 Head Creator");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
