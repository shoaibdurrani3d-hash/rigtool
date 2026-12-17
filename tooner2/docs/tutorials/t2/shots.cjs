// Tutorial 2 pictures: springs (Animate › 🌀 Spring Editor, 📚 Spring Library) on the library's Plant sample.
// Run from tooner2: node docs/tutorials/t2/shots.cjs   (dev server on http://localhost:5200)
const T = require("../lib.cjs");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "animate" });
  await p.addStyleTag({ content: ".tool-badge{display:none!important}" });      // the tool's hint badge fades by itself after 5 s
  const RB = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width - 13), Math.round(b.y + b.height / 2)]; };
  const C = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
  const drag = async (a, b, steps = 12) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(b[0], b[1], { steps }); await p.mouse.up(); await p.waitForTimeout(250); };
  // a bone's head / tip / middle on the page (posed now)
  const bone = (n) => S(async (n) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), BE = await import("/src/ui/boneEditor.tsx"), r = BE.posedWorld(sc, m);
    const b = r.def.bones.find((q) => q.n === n), w = r.w(b), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect();
    const s = (q) => [Math.round(R.left + R.width / 2 + (q[0] - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (q[1] - v.cy) * v.zoom)];
    return { id: b.id, H: s(w.H), T: s(w.T), M: s([(w.H[0] + w.T[0]) / 2, (w.H[1] + w.T[1]) / 2]) }; }, n);
  const VIEW = { cx: 1060, cy: 560, zoom: 1.0 };

  // ① the Spring Editor + the 📚 Spring Library (Samples tab)
  await S(() => window.__t2.useApp.getState().setTool("spring")); await p.waitForTimeout(800);
  { const r = await p.locator(".ew-win[data-editor=spring] .ew-rz-se").boundingBox(); await drag([r.x + r.width / 2, r.y + r.height / 2], [r.x + 10, 965], 6); }      // a taller window: every section shows
  await p.click("[data-slibtab=smp]"); await p.waitForTimeout(300);
  await shot("01_library", [[...(await RB(".spr-lib")), "1"], [...(await C("[data-slibtab=tpl]")), "2"], [...(await C("[data-slibtab=smp]")), "3"], [...(await C("[data-smp=plant]")), "4"]]);

  // ② drag the Plant sample onto the canvas
  await S((v) => window.__t2.useApp.getState().setView(v), VIEW); await p.waitForTimeout(300);
  { const a = await C("[data-smp=plant]"); const to = await S(() => { const a = window.__t2.useApp.getState(), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect(); return [Math.round(R.left + R.width / 2 + (960 - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (520 - v.cy) * v.zoom)]; });
    await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(a[0] - 20, a[1] + 10, { steps: 4 }); await p.mouse.move(to[0], to[1], { steps: 20 }); await p.waitForTimeout(300); await p.mouse.up(); await p.waitForTimeout(800); }
  console.log(await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return JSON.stringify(sc.nodes[m.targets[0]].t); }));
  const st = await bone("Bone 1-3");
  await shot("02_plant", [[st.M[0] + 30, st.M[1], "1"], [...(await C(".spr-group")), "2"], [...(await C("[data-spr=smooth]")), "3"]]);


  // ③ a preset for the group + its Property: the stem Stiff, its swing limited to 15°
  await p.fill(".spr-name", "Stem"); await p.click("[data-spr=stiff]"); await p.waitForTimeout(200);
  await p.locator(".spr-cw").fill("15"); await p.locator(".spr-ccw").fill("15"); await p.waitForTimeout(300);
  await shot("03_presets", [[...(await C(".spr-name")), "1"], [...(await C("[data-spr=stiff]")), "2"], [...(await C(".spr-bounce")), "3"], [...(await C(".spr-cw")), "4"]]);

  // ④ drag a preset onto a bone: Weighted onto the left leaf's first bone = its own group
  { const a = await C("[data-spr=weighted]"), b = await bone("Bone 2-1");
    await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(a[0] + 15, a[1], { steps: 3 }); await p.mouse.move(b.M[0], b.M[1], { steps: 20 }); await p.waitForTimeout(250);
    await shot("04_dragpreset", [[...a, "1"], [...b.M, "2"]], 200);
    await p.mouse.up(); await p.waitForTimeout(400); }

  // ⑤ groups by hand: the right leaf dragged onto the Weighted group, renamed Leaves, limited to 35°; the root bone out of every group
  { const b = await bone("Bone 3-1"), gid = await S(async () => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"), F = await import("/src/core/freeBones.ts"); return F.springGroups(m.p).find((g) => g.preset === "weighted").id; });
    const to = await C(`.spr-group[data-gid="${gid}"] .row`);
    await p.mouse.move(b.M[0], b.M[1]); await p.mouse.down(); await p.mouse.move(b.M[0] - 15, b.M[1], { steps: 3 }); await p.mouse.move(to[0], to[1], { steps: 20 }); await p.waitForTimeout(250); await p.mouse.up(); await p.waitForTimeout(400);
    await p.fill(`.spr-group[data-gid="${gid}"] .spr-name`, "Leaves"); await p.waitForTimeout(200);
    await p.locator(".spr-cw").fill("35"); await p.locator(".spr-ccw").fill("35"); await p.waitForTimeout(200); }
  { const r = await bone("Bone 1-1"); await p.mouse.click(r.M[0], r.M[1]); await p.waitForTimeout(250); }
  await p.uncheck(".spr-child"); await p.click(".spr-unassign"); await p.waitForTimeout(300);
  { const r = await bone("Bone 1-1");
    await shot("05_groups", [[...(await RB(".spr-group:nth-child(3) .spr-name")), "1"], [...(await RB(".spr-assign")), "2"], [...(await RB(".spr-unassign")), "3"], [...(await C(".spr-child")), "4"], [r.M[0] + 18, r.M[1], "5"]]); }
  await p.check(".spr-child");

  // ⑥ Preview: drag the pot - the whole plant moves, the stem sways a little, the leaves swing behind
  await p.locator(".spr-preview").scrollIntoViewIfNeeded(); await p.click(".spr-preview"); await p.waitForTimeout(300);
  const pot = await S(() => { const a = window.__t2.useApp.getState(), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), t = sc.nodes[m.targets[0]].t;
    return [Math.round(R.left + R.width / 2 + (t.x + 22 * t.sx - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (t.y + 112 * t.sy - v.cy) * v.zoom)]; });
  { await p.mouse.move(pot[0], pot[1]); await p.mouse.down(); await p.mouse.move(pot[0] - 70, pot[1], { steps: 8 }); await p.waitForTimeout(300);
    await p.mouse.move(pot[0] + 50, pot[1], { steps: 5 }); await p.waitForTimeout(150);
    const lf = await bone("Bone 2-3");
    await shot("06_preview", [[...(await C(".spr-preview")), "1"], [pot[0] + 50, pot[1], "2"], [...lf.M, "3"]], 60);
    await p.mouse.move(pot[0], pot[1], { steps: 6 }); await p.mouse.up(); }
  await p.mouse.click(1000, 800, { button: "right" }); await p.waitForTimeout(400);      // right-click = Preview off, the plant back


  // ⑦ ● Record: Preview + Record, then drag the pot left and right = the plant's position keys
  await p.click(".spr-preview"); await p.waitForTimeout(250); await p.check(".spr-rec"); await p.waitForTimeout(150);
  { await p.mouse.move(pot[0], pot[1]); await p.mouse.down();
    for (const dx of [-60, 60, -45, 40, 0]) { await p.mouse.move(pot[0] + dx, pot[1], { steps: 6 }); await p.waitForTimeout(220); }
    await p.mouse.up(); await p.waitForTimeout(400); }
  // the timeline open under the canvas; the Library closed and the Spring Editor made shorter so neither covers it
  await S(async () => { (await import("/src/ui/editorWindows.tsx")).wm.close("slib"); window.__t2.useApp.setState({ timeline: true }); }); await p.waitForTimeout(800);
  { const r = await p.locator(".ew-win[data-editor=spring] .ew-rz-se").boundingBox(); await drag([r.x + r.width / 2, r.y + r.height / 2], [r.x + 40, 628], 6); }
  const VIEW2 = { cx: 1035, cy: 545, zoom: 0.78 }; await S((v) => window.__t2.useApp.getState().setView(v), VIEW2); await p.waitForTimeout(400);
  const plantRow = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return m.targets[0]; });
  // a key diamond on the timeline row of a layer / setting (row = a selector of the row's name cell), near frame f
  const keyAt = (rowSel, f) => S(([rowSel, f]) => { const row = document.querySelector(rowSel); if (!row) return null; const y = row.getBoundingClientRect(), cy = y.top + y.height / 2;
    const ks = [...document.querySelectorAll(".tl-lane .kf")].map((e) => e.getBoundingClientRect()).filter((b) => Math.abs(b.top + b.height / 2 - cy) < 6);
    const ruler = [...document.querySelectorAll(".tl-ruler span, .tl-ruler i, .tl-tick")]; return ks.length ? ks.map((b) => [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]) : null; }, [rowSel, f]);
  await p.locator(".spr-rec").scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  { const ks = await keyAt(`.tl-layer[data-layer="${plantRow}"] .tl-row`, 30);
    await shot("07_record", [[...(await RB(".spr-preview")), "1"], [...(await C(".spr-rec")), "2"], [...ks[Math.floor(ks.length / 2)], "3"]]); }
  await p.mouse.click(1000, 300, { button: "right" }); await p.waitForTimeout(400);      // Preview off

  // ⑧ spring on / off keys on the timeline row 🌀 Spring on / off: animate it at 0 (on), untick it at 48 (off)
  const modRow = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return "mod:" + m.id; });
  await p.click(`.tl-layer[data-layer="${modRow}"] .tw`); await p.waitForTimeout(300);
  const sprRow = `.tl-row.tlprop[data-prop="${modRow}|p.sprOn"]`;
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.click(`${sprRow} .sw`); await p.waitForTimeout(200);
  await S(() => window.__t2.useApp.getState().setFrame(48)); await p.waitForTimeout(200); await p.click(`${sprRow} .pvb`); await p.waitForTimeout(400);
  await p.locator(".spr-keys").scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  { const ks = await keyAt(`${sprRow}`, 48);
    await shot("08_onoff", [[...(await C(`${sprRow} .sw`)), "1"], [...(await C(`${sprRow} .pvb`)), "2"], [...ks[ks.length - 1], "3"], [...(await C(".spr-keys")), "4"]]); }

  // ⑨ 🔥 Bake to keys (then ↩ Unbake)
  await S(() => window.__t2.useApp.getState().setFrame(0));
  await p.locator(".spr-bakebtn").scrollIntoViewIfNeeded(); await p.click(".spr-bakebtn"); await p.waitForTimeout(800);
  await p.locator(".spr-unbake").scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  { const b21 = await bone("Bone 2-1"), ks = await keyAt(`.tl-row.tlprop[data-prop="${modRow}|p.r_${b21.id}"]`, 30);
    await shot("09_bake", [[...(await p.locator(".spr-baked").boundingBox().then((b) => [Math.round(b.x + 8), Math.round(b.y + b.height / 2)])), "1"], [...(await C(".spr-unbake")), "2"], [...(ks ? ks[Math.floor(ks.length / 2)] : [900, 760]), "3"]]); }
  await p.click(".spr-unbake"); await p.waitForTimeout(500);

  // ⑩ ＋ Null: a handle that holds the plant - drag it in Preview
  await p.locator(".spr-null").scrollIntoViewIfNeeded(); await p.click(".spr-null"); await p.waitForTimeout(500);
  const nul = await S(async () => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, G = await import("/src/core/geom.ts"), n = Object.values(sc.nodes).find((q) => q.extra?.null), w = G.affApply(G.worldAff(sc, n, false), 0, 0), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect();
    return [Math.round(R.left + R.width / 2 + (w[0] - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (w[1] - v.cy) * v.zoom)]; });
  await p.locator(".spr-preview").scrollIntoViewIfNeeded(); await p.click(".spr-preview"); await p.waitForTimeout(300);
  { await p.mouse.move(nul[0], nul[1]); await p.mouse.down(); await p.mouse.move(nul[0] + 60, nul[1] - 10, { steps: 8 }); await p.waitForTimeout(300); await p.mouse.move(nul[0] - 40, nul[1], { steps: 5 }); await p.waitForTimeout(150);
    await shot("10_null", [[...(await C(".spr-null")), "1"], [nul[0] - 40, nul[1], "2"], [...(await C(".spr-preview")), "3"]], 60);
    await p.mouse.move(nul[0], nul[1], { steps: 5 }); await p.mouse.up(); }
  await p.mouse.click(1000, 300, { button: "right" }); await p.waitForTimeout(300);

  await done();
})();