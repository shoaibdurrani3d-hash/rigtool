// Tutorial 3 pictures: animate free bones with the 🤸 Motion Key Editor (P), layer order keys, a recorded drag, bone keys copy / paste,
// a prop linked to a bone. Ben = the layered Ben drawing as a bone character with named bones (Bone Editor › 🧍 Human bones from layer names).
// Run from tooner2: node docs/tutorials/t3/shots.cjs   (dev server on http://localhost:5200)
const T = require("../lib.cjs");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "animate" });
  await p.addStyleTag({ content: ".tool-badge{display:none!important}" });      // the tool's hint badge fades by itself after 5 s
  const RB = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width - 13), Math.round(b.y + b.height / 2)]; };
  const C = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
  const drag = async (a, b, steps = 12) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(b[0], b[1], { steps }); await p.mouse.up(); await p.waitForTimeout(250); };
  const frame = async (f) => { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await p.waitForTimeout(250); };
  // a bone (by name) on the page, posed now: head H, tip T, middle M, id
  const bone = (n) => S(async (n) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), BE = await import("/src/ui/boneEditor.tsx"), r = BE.posedWorld(sc, m);
    const b = r.def.bones.find((q) => q.n === n), w = r.w(b), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect();
    const s = (q) => [Math.round(R.left + R.width / 2 + (q[0] - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (q[1] - v.cy) * v.zoom)];
    return { id: b.id, H: s(w.H), T: s(w.T), M: s([(w.H[0] + w.T[0]) / 2, (w.H[1] + w.T[1]) / 2]) }; }, n);
  const lerp = (b, k) => [b.H[0] + (b.T[0] - b.H[0]) * k, b.H[1] + (b.T[1] - b.H[1]) * k].map(Math.round);      // a point along a bone

  // Ben: the layered drawing dropped in Animate (a bone character) with named bones joined into one body
  await S(async () => {
    const { LAYERED_CHARACTER_SVG } = await import("/src/data/layeredCharacter.ts"), { importFiles } = await import("/src/ui/importArt.ts"), H = await import("/src/core/fbHuman.ts");
    const d = new DOMParser().parseFromString(LAYERED_CHARACTER_SVG, "image/svg+xml"), svg = d.documentElement;
    for (const g of [...svg.children]) if (g.tagName === "g" && !g.id) { while (g.firstChild) svg.insertBefore(g.firstChild, g); g.remove(); }
    const a = window.__t2.useApp.getState(), sc0 = a.doc.scene; await importFiles([new File([new XMLSerializer().serializeToString(d)], "Ben.svg", { type: "image/svg+xml" })], [sc0.frame.w / 2, sc0.frame.h / 2]);
    const st = window.__t2.useApp.getState(), id = st.selection[0], r = H.humanBones(st.doc.scene, id), m = r.scene.mods.find((q) => q.type === "bones");
    st.setScene(H.setEE(r.scene, m.id, []), "Human bones"); st.select([id]);
    (await import("/src/ui/editorWindows.tsx")).wm.close("lmgr"); (await import("/src/ui/editorWindows.tsx")).wm.close("fbones");
  });
  await p.waitForTimeout(500);
  await S(() => window.__t2.useApp.getState().setTool("fpose")); await p.waitForTimeout(800);
  await S(() => window.__t2.useApp.getState().setView({ cx: 1120, cy: 600, zoom: 0.95 })); await p.waitForTimeout(300);
  { const r = await p.locator(".ew-win[data-editor=fpose] .ew-rz-se").boundingBox(); await drag([r.x + r.width / 2, r.y + r.height / 2], [r.x + 20, 965], 6); }
  await shot("01_mke", [[...(await RB("[data-mktab=pose]")), "1"], [...(await C("[data-mk=fk]")), "2"], [...(await C(".mk-drag")), "3"], [...(await C(".mk-tree")), "4"]]);
  console.log(await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return JSON.parse(m.p.bones).map((b) => b.n).join(", "); }));


  const row = async (n) => `.mk-bone[data-mkbone="${(await bone(n)).id}"]`;
  // ② FK: the rest pose keyed at 0 (◆ Key all), then at frame 12 the right arm turned out and the forearm up
  await p.click(".mk-keyall"); await p.waitForTimeout(200);
  await frame(12); await p.click("[data-mk=fk]"); await p.waitForTimeout(150);
  { const b = await bone("Upper arm R"); await drag(lerp(b, 0.7), [b.H[0] + 110, b.H[1] - 35]); }
  { const b = await bone("Forearm R"); await drag(lerp(b, 0.7), [b.H[0] + 15, b.H[1] - 100]); }
  { const b = await bone("Upper arm R");
    await shot("02_fk", [[...(await C("[data-mk=fk]")), "1"], [...b.M, "2"], [...(await C(`${await row("Upper arm R")} .mk-k`)), "3"], [...(await RB(".mk-keyall")), "4"]]); }

  // ③ exact values: Hand R selected in the tree, Turn typed
  await p.click(`${await row("Hand R")} .mk-bn`); await p.waitForTimeout(150);
  await p.fill(".mk-r", "35"); await p.press(".mk-r", "Tab"); await p.waitForTimeout(300);
  await shot("03_values", [[...(await C(`${await row("Hand R")} .mk-bn`)), "1"], [...(await RB(".mk-r")), "2"], [...(await RB(".mk-s")), "3"], [...(await C(".mk-x")).map((v, i) => (i ? v : v - 70)), "4"]]);

  // ④ IK: frame 24, Chain 3, the left hand dragged by its tip: the arm reaches out and up
  await frame(24); await p.click("[data-mk=ik]"); await p.click("[data-mkchain='3']"); await p.waitForTimeout(150);
  { const h = await bone("Hand L"), u = await bone("Upper arm L"); await drag(h.T, [u.H[0] - 125, u.H[1] - 85], 25); }
  { const h = await bone("Hand L"), u = await bone("Upper arm L");
    await shot("04_ik", [[...(await C("[data-mk=ik]")), "1"], [...(await C("[data-mkchain='3']")), "2"], [...h.T, "3"], [u.H[0] - 14, u.H[1] - 6, "4"]]); }

  // ⑤ Stretch to reach: frame 36, the left hand pulled far away - the arm stretches
  await frame(36); await p.check(".mk-stretch"); await p.waitForTimeout(100);
  await S(() => window.__t2.useApp.getState().setView({ cx: 1000, cy: 600, zoom: 0.95 })); await p.waitForTimeout(300);      // Ben a little to the right: room for the long arm
  { const h = await bone("Hand L"), u = await bone("Upper arm L"); await drag(h.T, [u.H[0] - 330, u.H[1] - 40], 25); }
  { const f = await bone("Forearm L");
    await shot("05_stretch", [[...(await C(".mk-stretch")), "1"], [...f.M, "2"], [...(await RB("label:has(.mk-keep)")), "3"]]); }
  await p.uncheck(".mk-stretch"); await S(() => window.__t2.useApp.getState().setView({ cx: 1120, cy: 600, zoom: 0.95 })); await p.waitForTimeout(300);

  // ⑥ lock both feet, then Move the hip down: the knees bend, the feet stay planted
  await frame(48);
  for (const n of ["Foot R", "Foot L"]) { await p.click(`${await row(n)} .mk-lk`); await p.waitForTimeout(120); }
  await p.check(".mk-keep"); await p.click("[data-mkdrag=move]"); await p.waitForTimeout(100);
  { const h = await bone("Hip"); await p.click(`${await row("Hip")} .mk-bn`); await drag(h.M, [h.M[0] - 6, h.M[1] + 70], 25); }
  await S(() => { const t = document.querySelector(".mk-tree"); t.scrollTop = t.scrollHeight; }); await p.waitForTimeout(150);
  { const h = await bone("Hip"), f = await bone("Foot L");
    await shot("06_lock", [[...(await C(`${await row("Foot L")} .mk-lk`)), "1"], [...(await RB(".mk-lockbtn")), "2"], [...(await C("[data-mkdrag=move]")), "3"], [...h.M, "4"], [...f.H, "5"]]); }
  await p.click("[data-mkdrag=turn]");

  // ⑦ Reset / Reset All, ◆ Key bone / Key all: frame 60 back to the rest pose
  await frame(60); await p.click(".mk-resetall"); await p.waitForTimeout(300);
  await S(() => { const t = document.querySelector(".mk-tree"); t.scrollTop = 0; });
  await shot("07_reset", [[...(await RB(".mk-reset")), "1"], [...(await RB(".mk-resetall")), "2"], [...(await C(".mk-key")), "3"], [...(await C(`${await row("Chest")} .mk-k`)), "4"]]);


  // ⑧ Layer tab: at frame 72 the left forearm swings in across the belly, and the left arm + hand go behind the body (layer order key)
  await frame(72); await p.click(`${await row("Forearm L")} .mk-bn`); await p.fill(".mk-r", "-75"); await p.press(".mk-r", "Tab"); await p.waitForTimeout(200);
  await p.click(`${await row("Upper arm L")} .mk-bn`); await p.fill(".mk-r", "-12"); await p.press(".mk-r", "Tab"); await p.waitForTimeout(200);
  await p.click("[data-mktab=layer]"); await p.waitForTimeout(300);
  const lay = (n) => S((n) => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((q) => q.name === n && q.parent && sc.nodes[q.parent]?.name === "Ben")?.id; }, n);
  const hR = await lay("hand_L"), aR = await lay("arm_L");
  for (let i = 0; i < 5; i++) { await p.click(`[data-mkdown="${hR}"]`); await p.waitForTimeout(150); }
  for (let i = 0; i < 3; i++) { await p.click(`[data-mkdown="${aR}"]`); await p.waitForTimeout(150); }
  { const f = await bone("Forearm L");
    await shot("08_layer", [[...(await C("[data-mktab=layer]")), "1"], [...(await C(`[data-mkdown="${aR}"]`)), "2"], [...(await C(".mk-okeys")), "3"], [...(await RB(".mk-okey")), "4"], [...lerp(f, 0.6), "5"]]); }
  await p.click("[data-mktab=pose]");

  // ⑨ a live drag recorded: 🦴 Bone Editor › Preview › ● Record my drag, at frame 84 the right forearm waved by hand (the timeline open below)
  await frame(84); await S(() => window.__t2.useApp.getState().setTool("fbones")); await p.waitForTimeout(600);
  await S(async () => { const W = (await import("/src/ui/editorWindows.tsx")).wm; W.close("lmgr"); W.close("fpose"); window.__t2.useApp.setState({ timeline: true }); }); await p.waitForTimeout(800);
  await S(() => window.__t2.useApp.getState().setView({ cx: 1210, cy: 545, zoom: 0.72 })); await p.waitForTimeout(300);
  const modRow = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return "mod:" + m.id; });
  await p.click(`.tl-layer[data-layer="${modRow}"] .tw`); await p.waitForTimeout(300);
  const fL = await bone("Forearm L"), fR = await bone("Forearm R"), rowL = `.tl-row.tlprop[data-prop="${modRow}|p.r_${fL.id}"]`, rowR = `.tl-row.tlprop[data-prop="${modRow}|p.r_${fR.id}"]`;
  await p.click(".be-preview"); await p.waitForTimeout(200); await p.click(".be-pvmode button:has-text('FK')"); await p.check(".be-rec"); await p.waitForTimeout(150);
  { const b = await bone("Forearm R"), a = lerp(b, 0.8); await p.mouse.move(a[0], a[1]); await p.mouse.down();
    for (const dx of [-40, 30, -40, 30, -40, 0]) { await p.mouse.move(b.T[0] + dx, b.T[1] - Math.abs(dx) * 0.3, { steps: 5 }); await p.waitForTimeout(140); }
    await p.mouse.up(); await p.waitForTimeout(400); }
  console.log("Forearm L turn keys", await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"), b = JSON.parse(m.p.bones).find((q) => q.n === "Forearm L"); return (sc.anim.tracks["mod:" + m.id]["p.r_" + b.id] || []).map((k) => k.f).join(","); }));
  await p.locator(rowR).scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const keyAt = (rowSel) => S((rowSel) => { const row = document.querySelector(rowSel); const y = row.getBoundingClientRect(), cy = y.top + y.height / 2;
    return [...document.querySelectorAll(".tl-lane .kf")].map((e) => e.getBoundingClientRect()).filter((b) => Math.abs(b.top + b.height / 2 - cy) < 6).map((b) => [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]); }, rowSel);
  { const ks = await keyAt(rowR);
    await shot("09_record", [[...(await RB(".be-preview")), "1"], [...(await C(".be-recwrap")), "2"], [...(await C(`${rowR} .sw`)), "3"], [...ks[ks.length - 3], "4"]]); }
  await p.mouse.click(1000, 300, { button: "right" }); await p.waitForTimeout(300);      // Preview off (the recorded keys stay)

  // ⑩ copy the right forearm's keys onto the left forearm (the bone rows' right-click menu)
  await frame(0);
  await p.click(`${rowR} .pl`, { button: "right" }); await p.waitForTimeout(250); await p.click("[data-tbm=copy]"); await p.waitForTimeout(200);
  await p.locator(rowL).scrollIntoViewIfNeeded(); await p.click(`${rowL} .pl`, { button: "right" }); await p.waitForTimeout(300);
  await shot("10_copy", [[...(await C(`${rowR} .sw`)), "1"], [...(await C(`${rowL} .sw`)), "2"], [...(await RB("[data-tbm=paste]")), "3"]]);
  await p.click("[data-tbm=paste]"); await p.waitForTimeout(300);
  console.log("Forearm L turn keys", await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"), b = JSON.parse(m.p.bones).find((q) => q.n === "Forearm L"); return (sc.anim.tracks["mod:" + m.id]["p.r_" + b.id] || []).map((k) => k.f).join(","); }));


  // ⑪ parent / child: Ben rides a cloud (the app's own Cloud drawing, no bones) that is keyed to drift right - 🔗 Link to › Cloud
  await S(() => { const a = window.__t2.useApp.getState(); a.setTool("select"); window.__t2.useApp.setState({ timeline: false }); a.setFrame(0); }); await p.waitForTimeout(500);
  await S(() => window.__t2.useApp.getState().setView({ cx: 1260, cy: 600, zoom: 0.8 })); await p.waitForTimeout(300);
  const cloud = await S(async () => { const a = window.__t2.useApp.getState(), A = await import("/src/gen/assets.ts"), Rr = await import("/src/gen/rand.ts"), D = await import("/src/core/doc.ts"), K = await import("/src/core/anim.ts");
    const M = A.ASSETS.cloud, it = M.build(Rr.rng(11), { size: 230, w: 1920, h: 1080, colors: M.colors, opts: {}, layer: 0, layers: 1 }), gid = D.uid("g");
    const G = { id: gid, kind: "group", name: "Cloud", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 960, rot: 0, sx: 1, sy: 1 }, children: [] };
    const shapes = it.parts.map((pt) => ({ id: D.uid("s"), kind: "shape", name: pt.name, parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: pt.geom ?? { type: "path", d: pt.d }, fill: pt.fill ?? null, stroke: pt.stroke ?? null }));
    let s2 = D.addNodes(a.doc.scene, [G]); s2 = D.addNodes(s2, shapes, gid); s2 = { ...s2, root: [gid, ...s2.root.filter((q) => q !== gid)] };      // behind Ben
    s2 = K.setKey(s2, gid, "t.x", 0, 960); s2 = K.setKey(s2, gid, "t.x", 48, 1500); a.setScene(s2, "Cloud");
    const ben = Object.values(s2.nodes).find((q) => q.name === "Ben" && !q.parent); a.select([ben.id]); return { gid, ben: ben.id }; });
  await p.waitForTimeout(500);
  await p.selectOption(".link-sel", cloud.gid); await p.waitForTimeout(400);      // 🔗 Link to › Cloud (Ben selected)
  await frame(40);
  { const ch = await bone("Chest");
    await shot("11_link", [[...ch.M, "1"], [...(await C(".link-box span")), "2"], [...(await C(".link-un")), "3"], [...(await C(".t2-right >> text=🔗 Cloud")), "4"]]); }
  console.log(await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"), bs = JSON.parse(m.p.bones), tr = sc.anim.tracks["mod:" + m.id];
    return ["Upper arm R", "Forearm R", "Hand R", "Upper arm L", "Forearm L"].map((n) => n + ": " + (tr["p.r_" + bs.find((b) => b.n === n).id] || []).slice(0, 4).map((k) => k.f + "=" + Math.round(k.v)).join(" ")).join(" | "); }));

  await done();
})();
