// owner 2026-12-10: "object child parent options so I can easily connect the bone animated objects or image to some object or image that
// has no bones but some manual animation to move from one point to another" (Cartoon Animator's Link)
//  - Inspector › 🔗 Link to: the child follows the parent's keyed moves from where it is; its springs react to the parent's motion
//  - a click on the parent selects its 🔗 group (moves both), a click on the child selects the child; Unlink = stays where it is now
//  - a child with keys of its own keeps them (offset holder); a plain drawing onto a bone character's bone (a prop in a hand)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "r4link-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a cart keyed from left to right (no bones) and a flag with spring bones standing beside it (not keyed)
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts"), F = await import("/src/core/freeBones.ts");
    const shape = (id, name, x, y, w, h, color) => ({ id, name, kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "solid", color }, stroke: null });
    const bones = [0, 1, 2].map((i) => ({ id: "f" + i, n: "Bone_" + (i + 1), par: i ? "f" + (i - 1) : null, h: [0, 90 - i * 60], t: [0, 30 - i * 60] }));
    const m = M.newMod("bones", ["flag"]); m.id = "fm"; m.p = { ...m.p, bones: JSON.stringify(bones), pins: "[]", spr: JSON.stringify([{ id: "g1", name: "Default", bones: bones.map((q) => q.id), preset: "rubbery", color: "#ff3b30", ...F.springOf("rubbery") }]) };
    const nodes = { cart: shape("cart", "Cart", 400, 700, 300, 120, "#c0392b"), flag: shape("flag", "Flag", 400, 520, 30, 200, "#f1c40f"), box: shape("box", "Box", 1400, 300, 80, 80, "#27ae60") };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes, root: ["cart", "flag", "box"], mods: [m], anim: { fps: 24, frames: 48, tracks: { cart: { "t.x": [{ f: 0, v: 400 }, { f: 24, v: 1500 }] }, box: { "t.y": [{ f: 0, v: 300 }, { f: 24, v: 500 }] } } } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
  });
  const W = (id, f) => S(([id, f]) => import("/src/core/freeBones.ts").then((F) => F.worldAt(window.__t2.useApp.getState().doc.scene, id, f)), [id, f]);
  const lag = (f) => S((f) => import("/src/core/freeBones.ts").then((F) => { const s = window.__t2.useApp.getState().doc.scene, m = s.mods.find((q) => q.id === "fm"), o = F.springAt(s, m, f, 24); return o ? Math.max(...[...o.values()].map((v) => Math.abs(v[0]) * 100 + Math.hypot(v[2], v[3]))) : 0; }), f);
  ok((await lag(10)) < 1e-4, "before: the flag stands still (nothing moves it, its springs are quiet)");
  const w0 = await W("flag", 0);
  // ---- Inspector › 🔗 Link to: Cart ----
  await S(() => { window.__t2.useApp.getState().setTool("select"); window.__t2.useApp.getState().select(["flag"]); }); await p.waitForSelector(".link-sel");
  await p.selectOption(".link-sel", "cart"); await wait(150);
  let sc = await S(() => window.__t2.useApp.getState().doc.scene); const wrap = sc.nodes.cart.parent ? sc.nodes[sc.nodes.cart.parent] : null;
  ok(wrap && wrap.extra.link === "cart" && wrap.children.includes("flag") && sc.root.includes(wrap.id) && !sc.root.includes("flag"), `linked: a "${wrap && wrap.name}" group holds the cart and the flag`);
  ok(sc.anim.tracks[wrap.id]["t.x"].length === 2 && !(sc.anim.tracks.cart || {})["t.x"], "the cart's move keys now drive its link group");
  const w0b = await W("flag", 0), w24 = await W("flag", 24);
  ok(Math.abs(w0b[4] - w0[4]) < 0.01 && Math.abs(w0b[5] - w0[5]) < 0.01, "the flag did not jump (same place at the frame it was linked)");
  ok(Math.abs(w24[4] - w0[4] - 1100) < 0.5, `the flag follows the cart: +${Math.round(w24[4] - w0[4])} at frame 24 (the cart moves +1100)`);
  ok((await lag(10)) > 2, `its springs react to the cart's motion (the bones lag / sway: ${(await lag(10)).toFixed(1)} at frame 10)`);
  ok(await p.locator('.link-box[data-link="child"]', { hasText: "Cart" }).count() === 1, "the inspector says: Follows Cart (+ Unlink)");
  await S(() => window.__t2.useApp.getState().setFrame(12)); await shot("1-flag-follows-cart");
  // ---- clicks: the cart = its link group, the flag = the flag ----
  const at = (id) => S((id) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[id]); return T.worldToClient(m[4], m[5]); }, id);
  let c = await at("cart"); await p.mouse.click(c[0] + 30, c[1] + 20); await wait(80);
  ok((await S(() => window.__t2.useApp.getState().selection[0])) === wrap.id, "a click on the cart selects its 🔗 group (moving it moves both)");
  c = await at("flag"); await p.mouse.click(c[0], c[1]); await wait(80);
  ok((await S(() => window.__t2.useApp.getState().selection[0])) === "flag", "a click on the flag selects the flag alone");
  // ---- Unlink at frame 12: the flag stays where it is now; the link group goes, the cart gets its keys back ----
  const w12 = await W("flag", 12); await p.click('.link-box[data-link="child"] .link-un'); await wait(100);
  sc = await S(() => window.__t2.useApp.getState().doc.scene); const w12b = await W("flag", 12), w30 = await W("flag", 30);
  ok(Math.abs(w12b[4] - w12[4]) < 0.5 && Math.abs(w30[4] - w12[4]) < 0.5, "Unlink: the flag stays where it was at frame 12 and stops following");
  ok(!sc.nodes[wrap.id] && sc.root.includes("cart") && sc.anim.tracks.cart["t.x"].length >= 2 && sc.anim.tracks.cart["t.x"].some((k) => k.f === 24 && k.v === 1500), "the link group is gone; the cart has its move keys back");
  // ---- a child with keys of its own: the Box (keyed up / down) linked to the cart keeps its own motion on top ----
  await S(() => window.__t2.useApp.getState().select(["box"])); await p.selectOption(".link-sel", "cart"); await wait(120);
  sc = await S(() => window.__t2.useApp.getState().doc.scene); const holder = sc.nodes[sc.nodes.box.parent];
  const b0 = await W("box", 0), b24 = await W("box", 24);
  ok(holder && holder.extra.linkOff && sc.anim.tracks.box["t.y"].length === 2, "a keyed child keeps its keys (an offset holder carries the link)");
  ok(Math.abs(b24[4] - b0[4] - 1100) < 0.5 && Math.abs(b24[5] - b0[5] - 200) < 0.5, `the Box moves with the cart (+${Math.round(b24[4] - b0[4])}) AND with its own keys (+${Math.round(b24[5] - b0[5])})`);
  // ---- a plain drawing onto a bone character's bone: Make the flag a character first? use the flag's bones: Box -> Flag › Bone_3 ----
  await S(() => import("/src/core/link.ts").then((L) => { const st = window.__t2.useApp.getState(); st.setScene(L.unlink(st.doc.scene, "box", 0), "unlink"); st.select(["box"]); })); await wait(100);
  await S(async () => { const st = window.__t2.useApp.getState(), BC = await import("/src/core/layerMask.ts"); const r = BC.toCharGroup(st.doc.scene, "flag"); st.setScene(r.scene, "char"); st.select(["box"]); }); await wait(100);
  const opts = await p.locator('.link-sel option').allTextContents();
  ok(opts.some((t) => /Flag › Bone_3/.test(t)), "a bone character in the list offers its bones (Flag › Bone_3)");
  await p.selectOption(".link-sel", { label: "Flag › Bone_3" }); await wait(120); sc = await S(() => window.__t2.useApp.getState().doc.scene);
  const fm = sc.mods.find((q) => q.id === "fm"), b3 = JSON.parse(fm.p.bones).find((q) => q.n === "Bone_3");
  ok(sc.nodes.box.parent === "flag" && b3.l === "box", "Box › Flag › Bone_3: the box is a layer of the flag character on Bone_3 (it turns with that bone)");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
