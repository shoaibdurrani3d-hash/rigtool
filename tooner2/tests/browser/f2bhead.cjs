// F2b (face mockup F2): the 360 Head Creator's Deform (lattice handles on the canvas, 2×2 / Perspective), Sprite (elements per point)
// and Weight (zone on the pad, earlier switch). SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="hair_back"><rect x="58" y="2" width="84" height="70" fill="#5a3a22"/></g><g id="face"><circle cx="100" cy="52" r="42" fill="#f4d5be" stroke="#222" stroke-width="2"/></g>
    <g id="eye_l"><circle cx="84" cy="46" r="7" fill="#fff" stroke="#222"/><circle cx="84" cy="46" r="3" fill="#222"/></g><g id="eye_r"><circle cx="116" cy="46" r="7" fill="#fff" stroke="#222"/><circle cx="116" cy="46" r="3" fill="#222"/></g>
    <g id="nose"><g id="nose_front"><circle cx="100" cy="58" r="4" fill="#e0a890"/></g><g id="nose_side"><path d="M100 50 L111 61 L100 63 Z" fill="#e0a890" stroke="#a66"/></g></g>
    <g id="mouth"><rect x="88" y="72" width="24" height="5" rx="2" fill="#a33"/></g></g>
  <g id="torso"><rect x="68" y="100" width="64" height="120" fill="#4a7"/></g><g id="leg_l"><rect x="72" y="220" width="22" height="170" fill="#335"/></g><g id="leg_r"><rect x="106" y="220" width="22" height="170" fill="#335"/></g></svg>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async (svg) => {
    const [doc, anim, ci, ch] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/charImport.ts", "/src/modes/character.tsx"].map((u) => import(u)));
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 48 } };
    const r = ch.importCharacter(s, svg, "biped"); s = ci.autoAttachByNames(r.scene, r.id).scene;
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: s }); window.__t2.useApp.getState().select([r.id]); return r.id;
  }, SVG);
  await wait(300);
  const id = (nm) => S((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);
  const h3 = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.h360, cid);
  const node = (i) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], i);
  const eyeR = await id("eye_r"), nose = await id("nose"), nf = await id("nose_front"), ns = await id("nose_side");
  const eyeShape = async () => JSON.stringify((await S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[i].children.map((c) => sc.nodes[c].geom); }, eyeR)));
  const g0 = await eyeShape();
  await p.click(".h3-open"); await p.waitForSelector('[data-editor="h360"] .h3-start9'); await p.click('[data-editor="h360"] .h3-start9'); await wait(150);
  // (1) Deform: Right, eye R, 2×2, drag a handle on the canvas
  await p.click('[data-editor="h360"] [data-pt="1:0"]'); await S((i) => window.__t2.useApp.getState().select([i]), eyeR); await p.click('[data-h3tab="deform"]'); await p.click('[data-grid="2"]'); await wait(150);
  ok((await h3()).grid[eyeR] === 2, "(1) Deform tab: the eye's lattice is 2×2");
  const hp = await S(async ([c, l]) => { const m = await import("/src/ui/head360.tsx"), T = window.__t2, r = m.handlesNow(T.useApp.getState().doc.scene, c, l); return r.pts.map(([x, y]) => T.worldToClient(x, y)); }, [cid, eyeR]);
  ok(hp.length === 4, "(1) 4 handles on the canvas");
  await p.mouse.move(hp[1][0], hp[1][1]); await p.mouse.down(); await p.mouse.move(hp[1][0] + 14, hp[1][1] - 6, { steps: 6 }); await p.mouse.up(); await wait(150);
  let h = await h3(); const dv = h.pts["1:0"].dv && h.pts["1:0"].dv[eyeR];
  ok(dv && dv[2] > 0.1 && Math.abs(dv[0]) < 1e-9, `(1) dragging the top-right handle stores its move at Right (dx ${dv ? dv[2].toFixed(2) : "-"})`);
  ok((await eyeShape()) !== g0, "(1) the eye is bent at Right");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('[data-editor="h360"] [data-pt="0:0"]'); await wait(150); ok((await eyeShape()) === g0, "(1) at the front the eye is exactly as drawn");
  await p.click('[data-editor="h360"] [data-pt="1:0"]'); await p.click('[data-grid="p"]'); await wait(120); h = await h3();
  ok(h.grid[eyeR] === "p" && h.pts["1:0"].dv[eyeR].length === 16 && h.pts["1:0"].dv[eyeR][2] > 0.1, "(1) Perspective: the bend is kept (re-sampled onto the 8 handles)");
  // (2) Sprite: the nose's elements; nose_side at Right
  await S((i) => window.__t2.useApp.getState().select([i]), nose); await p.click('[data-h3tab="sprite"]'); await wait(100);
  ok((await p.$$('[data-editor="h360"] .h3-el')).length === 2, "(2) Sprite tab lists the nose's 2 elements");
  await p.click('[data-editor="h360"] .h3-el[data-el="1"]'); await wait(150);
  ok((await node(ns)).visible === true && (await node(nf)).visible === false, "(2) at Right the nose shows nose_side");
  const vis = async (x) => { await S(([c, x]) => import("/src/core/head360Edit.ts").then((m) => { const a = window.__t2.useApp.getState(); a.setScene(m.setHeadTurn(a.doc.scene, c, x, 0), "t"); }), [cid, x]); await wait(80); return [(await node(nf)).visible, (await node(ns)).visible]; };
  let v = await vis(0); ok(v[0] === true && v[1] === false, "(2) at the front: nose_front");
  v = await vis(0.3); ok(v[0] === true, "(2) at 0.3 (nearer the front) still nose_front");
  // (3) Weight: Right's zone 300 % -> 0.3 already shows the side nose; the pad shows the zone
  await p.click('[data-editor="h360"] [data-pt="1:0"]'); await wait(80);
  await p.$eval('[data-h3="weight"]', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "300"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(120);
  ok((await h3()).pts["1:0"].w === 3 && (await p.$$('[data-editor="h360"] .h3-zone')).length > 100, "(3) ⚖ Weight 300 % stored, the pad shades Right's zone");
  v = await vis(0.3); ok(v[1] === true && v[0] === false, "(3) with the bigger zone the side nose shows already at 0.3");
  // (4) Mirror all R -> L carries the sprite; the guide
  await p.click('[data-h3b="mirror-r"]'); await wait(100); h = await h3(); ok(h.pts["-1:0"].spr[nose] === 1 && h.pts["-1:0"].w === 3, "(4) ◫ All R→L: Left gets the side nose and the Weight");
  await p.click('[data-editor="h360"] .guide-btn'); await wait(200); const body = await p.textContent("body");
  ok(/Deform \(per point\)/.test(body) && /Sprite \(per point\)/.test(body) && /Weight/.test(body), "(4) the 📖 guide explains Deform, Sprite and Weight");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
