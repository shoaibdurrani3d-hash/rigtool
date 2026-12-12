// F2 (face mockup F2): the 🔄 360 Head Creator - Quick Head Turn Setup (live sliders, Apply), the pad (pick a point = the head turns
// there), Transform numbers + dragging a layer with the 🔄 tool, layer order per point from the 🗂 Layer Manager, Mirror, ◆ key the
// head turn, Preview drag in the pad, the guide. SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="hair_back"><rect x="52" y="0" width="96" height="96" fill="#5a3a22"/></g><g id="face"><circle cx="100" cy="52" r="42" fill="#f4d5be" stroke="#222" stroke-width="2"/></g>
    <g id="eye_l"><circle cx="84" cy="46" r="7" fill="#fff" stroke="#222"/><circle cx="84" cy="46" r="3" fill="#222"/></g><g id="eye_r"><circle cx="116" cy="46" r="7" fill="#fff" stroke="#222"/><circle cx="116" cy="46" r="3" fill="#222"/></g>
    <g id="brow_l"><rect x="76" y="32" width="16" height="4" fill="#5a3a22"/></g><g id="brow_r"><rect x="108" y="32" width="16" height="4" fill="#5a3a22"/></g>
    <g id="nose"><circle cx="100" cy="58" r="4" fill="#e0a890"/></g><g id="mouth"><rect x="88" y="72" width="24" height="5" rx="2" fill="#a33"/></g></g>
  <g id="ear_l"><circle cx="56" cy="54" r="9" fill="#f4d5be" stroke="#222"/></g><g id="ear_r"><circle cx="144" cy="54" r="9" fill="#f4d5be" stroke="#222"/></g>
  <g id="torso"><rect x="68" y="100" width="64" height="120" fill="#4a7"/></g><g id="leg_l"><rect x="72" y="220" width="22" height="170" fill="#335"/></g><g id="leg_r"><rect x="106" y="220" width="22" height="170" fill="#335"/></g></svg>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async (svg) => {
    const [doc, anim, ci, ch, hl] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/charImport.ts", "/src/modes/character.tsx", "/src/core/headLayers.ts"].map((u) => import(u)));
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 48 } };
    const r = ch.importCharacter(s, svg, "biped"); s = ci.autoAttachByNames(r.scene, r.id).scene;
    for (const nm of ["ear_l", "ear_r"]) s = hl.bindToHead(s, r.id, Object.values(s.nodes).find((n) => n.name === nm).id);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: s }); window.__t2.useApp.getState().select([r.id]); return r.id;
  }, SVG);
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
  const ch = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].children, cid);
  ok(r.hx === 1 && (await node(eyeR)).t.x > t0.x + 3 && ch.indexOf(earR) < ch.indexOf(head), "(3) pad Right: the head turns right, the far ear goes under the head (Auto Layering)");
  ok(/Right/.test(await p.textContent('[data-h3="pt"]')), "(3) the point's name shows: " + (await p.textContent('[data-h3="pt"]')));
  // (4) Transform numbers on the picked layer
  await S((i) => window.__t2.useApp.getState().select([i]), eyeR); await wait(100);
  const w = p.locator('[data-editor="h360"] .h3-num', { hasText: "Width" }).locator("input"); await w.fill("50"); await w.press("Enter"); await wait(120);
  r = await rig(); ok(Math.abs(r.h360.pts["1:0"].xf[eyeR].sx - 0.5) < 1e-6, "(4) Width 50 % stored for Eye R at Right");
  // (5) drag Eye L on the canvas with the 🔄 tool
  const x0 = r.h360.pts["1:0"].xf[eyeL].x;
  const c = await S((i) => { const T = window.__t2, s = T.useApp.getState().doc.scene, n = s.nodes[i], kid = s.nodes[n.children[0]], m = T.worldAff(s, kid), g = kid.geom; const bx = g.type === "path" ? null : null; void bx; return T.worldToClient(m[4], m[5]); }, eyeL);
  const box = await S((i) => { const T = window.__t2, s = T.useApp.getState().doc.scene; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const walk = (q) => { const n = s.nodes[q]; if (n.kind === "group") return n.children.forEach(walk); const m = T.worldAff(s, n); const pts = n.geom.type === "path" ? n.geom.d.match(/-?\d+\.?\d*/g).map(Number) : []; for (let k = 0; k + 1 < pts.length; k += 2) { const X = m[0] * pts[k] + m[2] * pts[k + 1] + m[4], Y = m[1] * pts[k] + m[3] * pts[k + 1] + m[5]; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }; walk(i); return T.worldToClient((x0 + x1) / 2, (y0 + y1) / 2); }, eyeL);
  void c; await p.mouse.move(box[0], box[1]); await p.mouse.down(); await p.mouse.move(box[0] + 12, box[1] + 2, { steps: 6 }); await p.mouse.up(); await wait(150);
  r = await rig(); ok((await S(() => window.__t2.useApp.getState().selection[0])) === eyeL && r.h360.pts["1:0"].xf[eyeL].x > x0 + 1, `(5) 🔄 drag on the canvas moves Eye L at Right (x ${x0.toFixed(1)} -> ${r.h360.pts["1:0"].xf[eyeL].x.toFixed(1)})`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (6) the Layer Manager drag sets this point's order
  await p.click('.rail-win[data-railwin="lmgr"]'); await p.waitForSelector('[data-editor="lmgr"] .hl-row'); ok(!!(await p.$('[data-editor="lmgr"] .hl-pt')), "(6) the Layer Manager says the order is this point's");
  const nose = await id("nose"), bm = await (await p.$(`[data-hl="${nose}"]`)).boundingBox(), first = await (await p.$(`[data-editor="lmgr"] .hl-row.d1`)).boundingBox();
  await p.mouse.move(bm.x + 60, bm.y + bm.height / 2); await p.mouse.down(); await p.mouse.move(bm.x + 60, bm.y - 10, { steps: 4 }); await p.mouse.move(first.x + 60, first.y + 4, { steps: 6 }); await p.mouse.up(); await wait(150);
  r = await rig(); const ord = r.h360.pts["1:0"].order && r.h360.pts["1:0"].order[head];
  ok(ord && ord.at(-1) === nose && (await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children.at(-1), head)) === nose, "(6) the nose dragged to the top = in front of the mouth at Right only");
  await p.click('[data-editor="h360"] [data-pt="0:0"]'); await wait(120); ok((await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children.at(-1), head)) === mouth, "(6) at the front the drawing's order is back");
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
