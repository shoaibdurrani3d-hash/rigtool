// P3 step 4 (approved mockup p3_mock "Springs by drag & drop"):
//  - 📚 Spring Library (opens with the Spring Editor): 14 templates + 14 samples; drag one onto the canvas = a spring object there,
//    onto your drawing = the drawing on that structure (stays where it was)
//  - drag a preset onto a bone = that bone + the bones below it get their own group with the preset (again = that group changes)
//  - drag a bone (canvas / group list / Layer Manager row) onto a group = assign; onto "＋ new group" = a new group
//  - 🌀 on the bone toolbar = the chain springs in its own group
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p3springs-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], mods: [], anim: { fps: 24, frames: 48, tracks: {} } } }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 }); });
  const sc = () => S(() => window.__t2.useApp.getState().doc.scene);
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const groups = (id) => S((id) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.type === "bones" && q.targets[0] === id); return m ? JSON.parse(m.p.spr || "[]") : []; }, id);
  const bonesOf = (id) => S((id) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.type === "bones" && q.targets[0] === id); return m ? JSON.parse(m.p.bones || "[]") : []; }, id);
  // a bone's middle on the screen
  const boneMid = (id, n) => S(([id, n]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = s.mods.find((q) => q.type === "bones" && q.targets[0] === id), b = JSON.parse(m.p.bones).find((q) => q.n === n), W = T.worldAff(s, s.nodes[id]), x = (b.h[0] + b.t[0]) / 2, y = (b.h[1] + b.t[1]) / 2; return T.worldToClient(W[0] * x + W[2] * y + W[4], W[1] * x + W[3] * y + W[5]); }, [id, n]);
  const drag = async (from, to, mid) => { await p.mouse.move(from[0], from[1]); await p.mouse.down(); await p.mouse.move(from[0] + 12, from[1] + 8, { steps: 3 }); await p.mouse.move(to[0], to[1], { steps: 10 }); if (mid) await mid(); await p.mouse.up(); await wait(120); };
  const tool = async (id) => { const l = p.locator(`button[data-tool="${id}"]:visible`); if (await l.count()) await l.first().click(); else await S((id) => window.__t2.useApp.getState().setTool(id), id); await p.waitForFunction((id) => window.__t2.useApp.getState().tool === id, id); };
  const centre = async (sel) => { await p.locator(sel).first().scrollIntoViewIfNeeded(); const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };

  // ---- the Spring tool opens the Spring Editor and, beside it, the Spring Library ----
  await tool("spring"); await p.waitForSelector(".spring-panel"); await p.waitForSelector(".slib");
  ok(await p.locator('.slib .spr-tpl button[data-tpl]').count() === 14, "📚 Spring Library opens with the Spring Editor: 14 templates");
  await p.click('.slib-tabs button[data-slibtab="smp"]');
  ok(await p.locator('.slib button[data-smp]').count() === 14, "Samples tab: 14 samples (octopus ... feather)");

  // ---- drag the octopus sample onto the canvas ----
  const dropA = await w2c(1150, 330);
  await drag(await centre('.slib button[data-smp="octopus"]'), dropA, async () => { await wait(60); await shot("1-dragging-sample"); });
  let s = await sc(); const octo = Object.values(s.nodes).find((n) => n.extra && n.extra.springSample === "octopus");
  const wA = await S(([x, y]) => window.__t2.clientToWorld(x, y), dropA), B = await S(() => import("/src/core/springSamples.ts").then((M) => M.rigBox(M.SPRING_SAMPLES[0])));
  const og = octo ? await groups(octo.id) : [];
  ok(!!octo && Math.hypot(octo.t.x + 1.5 * (B.x0 + B.x1) / 2 - wA[0], octo.t.y + 1.5 * (B.y0 + B.y1) / 2 - wA[1]) < 2, "Octopus dropped: lands where it was let go");
  ok(og.length === 1 && og[0].preset === "rubbery" && og[0].bones.length === 18 && (await bonesOf(octo.id)).length === 18, "its rig: 6 tentacles x 3 bones in a Rubbery group");
  ok((await S(() => window.__t2.useApp.getState().selection[0])) === octo.id && await p.locator(".spring-panel h4", { hasText: "Octopus" }).count() === 1, "it is selected; the Spring Editor is on it");

  // ---- a template onto the canvas, and a template onto a drawing ----
  await p.click('.slib-tabs button[data-slibtab="tpl"]');
  const dropB = await w2c(1250, 720);
  await drag(await centre('.slib button[data-tpl="ttype"]'), dropB); s = await sc();
  const tt = Object.values(s.nodes).find((n) => n.extra && n.extra.springTemplate === "ttype");
  ok(!!tt && (await bonesOf(tt.id)).length === 8, "03_T Type dragged onto the canvas: an 8-bone spring object");
  await S(() => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, nodes: { ...s.nodes, tree: { id: "tree", kind: "shape", name: "Tree", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 1600, y: 600, rot: 10, sx: 1, sy: 1 }, geom: { type: "rect", w: 90, h: 320 }, fill: { type: "solid", color: "#3aa76d" }, stroke: null } }, root: [...s.root, "tree"] }, "add"); });
  const wTree0 = await S(() => { const T = window.__t2, s = T.useApp.getState().doc.scene; return T.worldAff(s, s.nodes.tree, false); });
  await drag(await centre('.slib button[data-tpl="arrow"]'), await w2c(1600, 600), async () => { await wait(60); ok(/Tree on this spring structure/.test(await p.locator(".t2-dragghost").innerText()), "over the drawing the ghost says: Tree on this spring structure"); });
  s = await sc(); const rig = s.nodes[s.nodes.tree.parent];
  const wTree1 = await S(() => { const T = window.__t2, s = T.useApp.getState().doc.scene; return T.worldAff(s, s.nodes.tree, false); });
  const sprite = rig ? rig.children.map((c) => s.nodes[c]).find((n) => n.extra && n.extra.springSprite) : null;
  ok(!!rig && rig.extra.springTemplate === "arrow" && rig.name === "Tree · Arrow" && sprite && sprite.visible === false, "01_Arrow dropped on the drawing: Tree on the Arrow rig, the template's picture hidden");
  ok(wTree0.every((v, i) => Math.abs(v - wTree1[i]) < 0.01), "the drawing did not move on the page");
  const rb = rig ? await bonesOf(rig.id) : [], rW = await S((id) => { const T = window.__t2, s = T.useApp.getState().doc.scene; return T.worldAff(s, s.nodes[id], false); }, rig?.id);
  const ps = rb.flatMap((q) => [q.h, q.t]).map(([x, y]) => [rW[0] * x + rW[2] * y + rW[4], rW[1] * x + rW[3] * y + rW[5]]), ln = Math.hypot(ps[ps.length - 1][0] - ps[0][0], ps[ps.length - 1][1] - ps[0][1]), ang = Math.atan2(ps[ps.length - 1][0] - ps[0][0], -(ps[ps.length - 1][1] - ps[0][1])) * 180 / Math.PI;
  ok(rb.length === 4 && ln > 250 && ln < 330 && Math.abs(Math.abs(ang) - 10) < 1, `the rig is fitted to the drawing: its bones run the tree's height, turned with it (${Math.round(ln)} long, ${Math.round(ang)}°)`);
  await shot("2-template-on-drawing");

  // ---- a preset dragged onto a bone: its chain gets its own group ----
  await S((id) => window.__t2.useApp.getState().select([id]), tt.id); await wait(80);
  const arm = await boneMid(tt.id, "Bone 2-1");
  await drag(await centre('.spr-presets button[data-spr="rubbery"]'), arm, async () => { await wait(60); await shot("3-dragging-preset"); ok(/Bone 2-1 \+ 2 below: its own Rubbery group/.test(await p.locator(".t2-dragghost").innerText()), "the ghost says: Bone 2-1 + 2 below: its own Rubbery group"); });
  let g = await groups(tt.id), tb = await bonesOf(tt.id); const nm = (ids) => ids.map((id) => tb.find((q) => q.id === id).n).sort().join(",");
  let rub = g.find((q) => q.name === "Rubbery");
  ok(g.length === 2 && rub && rub.preset === "rubbery" && nm(rub.bones) === "Bone 2-1,Bone 2-2,Bone 2-3" && g.find((q) => q !== rub).bones.length === 5, "Rubbery dropped on Bone 2-1: Bone 2-1..2-3 in a new Rubbery group, Default keeps the other 5");
  await drag(await centre('.spr-presets button[data-spr="slow"]'), arm); g = await groups(tt.id); const slow = g.find((q) => q.id === rub.id);
  ok(g.length === 2 && slow.preset === "slow" && slow.name === "Slow" && slow.bones.length === 3, "Slow dropped on the same bone: that group becomes Slow (no new group)");

  // ---- a bone dragged from the canvas onto a group ----
  await drag(await boneMid(tt.id, "Bone 3-1"), await centre(`.spr-group[data-gid="${slow.id}"]`), async () => { await wait(60); ok(/into "Slow"/.test(await p.locator(".t2-dragghost").innerText()), "dragging a bone over the Slow group: the ghost says into \"Slow\""); });
  g = await groups(tt.id);
  ok(nm(g.find((q) => q.id === slow.id).bones) === "Bone 2-1,Bone 2-2,Bone 2-3,Bone 3-1,Bone 3-2,Bone 3-3" && g.find((q) => q.id !== slow.id).bones.length === 2, "Bone 3-1 dragged from the canvas onto Slow: it and the bones below it join (Default keeps the stem)");
  // ---- a bone row dragged onto "＋ new group" ----
  await drag(await centre('.spr-bone:has-text("Bone 3-1")'), await centre(".spr-dropzone")); g = await groups(tt.id);
  ok(g.length === 3 && nm(g[2].bones) === "Bone 3-1,Bone 3-2,Bone 3-3" && g.find((q) => q.id === slow.id).bones.length === 3, "a bone row dragged onto ＋ new group: a third group with Bone 3-1..3-3");
  // ---- a bone row onto a preset = a new group with it ----
  await drag(await centre('.spr-bone:has-text("Bone 1-1")'), await centre('.spr-presets button[data-spr="stiff"]')); g = await groups(tt.id);
  const stiff = g.find((q) => q.preset === "stiff");
  ok(stiff && nm(stiff.bones).startsWith("Bone 1-1,Bone 1-2") && stiff.bones.length === 8 && g.length === 1, "Bone 1-1 (the root, with every bone below it) dropped on Stiff: one Stiff group, the emptied groups gone");
  await shot("4-groups");

  // ---- Layer Manager bone row onto a group (the octopus) ----
  await S((id) => window.__t2.useApp.getState().select([id]), octo.id); await wait(80);
  ok(await p.locator('button[data-railwin="slib"]').count() === 1, "📚 on the rail (beside 🗂)");
  await p.click('button[data-railwin="lmgr"]');
  await wait(150); const lmRows = await p.locator(".lm-row.bone").count();
  if (lmRows) {
    await drag(await centre(".spr-presets button[data-spr='light']"), await boneMid(octo.id, "Bone 1-1")); g = await groups(octo.id); const light = g.find((q) => q.preset === "light");
    const row = (await bonesOf(octo.id)).find((q) => q.n === "Bone 2-1");
    await drag(await centre(`.lm-row.bone[data-bone="${row.id}"]`), await centre(`.spr-group[data-gid="${light.id}"]`)); g = await groups(octo.id);
    ok(g.find((q) => q.id === light.id).bones.length === 6, "a Layer Manager bone row (Bone 2-1) dragged onto the Light group: it and its 2 children join");
  } else ok(false, "the Layer Manager lists the octopus' bones");

  // ---- 🌀 on the bone toolbar ----
  await tool("fbones"); await wait(100);
  const tbone = (await bonesOf(octo.id)).find((q) => q.n === "Bone 4-1");
  await S((id) => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().set({ sel: id, mode: "edit" })), tbone.id); await wait(120);
  const n0 = (await groups(octo.id)).length; await p.click('.bone-bar [data-ba="spring"]'); await wait(120); g = await groups(octo.id);
  ok(g.length === n0 + 1 && g[g.length - 1].bones.length === 3 && g[g.length - 1].bones.includes(tbone.id), "🌀 on the bone toolbar: Bone 4-1 and the 2 below it in their own group");
  ok(await S(() => window.__t2.useApp.getState().tool) === "fbones" && await p.locator(".spring-panel").count() === 1, "the Spring Editor opened beside (the Bone Editor stays the tool)");

  // ---- every sample (a sheet), then Ctrl+Z steps back one drop at a time ----
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, nodes: {}, root: [], mods: [] } }); });
  await S(() => import("/src/ui/springLibrary.tsx").then((M) => import("/src/core/springSamples.ts").then((Q) => Q.SPRING_SAMPLES.forEach((q, i) => M.placeItem("smp:" + q.id, 260 + (i % 5) * 350, 160 + Math.floor(i / 5) * 360, 1.05)))));
  s = await sc(); ok(Object.values(s.nodes).filter((n) => n.extra && n.extra.springSample).length === 14 && s.mods.length === 14, "all 14 samples build (art + rig + spring group)");
  ok(await p.locator('button[data-railwin="slib"]').getAttribute("title").then((t) => /front/.test(t)), "the Layer Manager covers the library: 📚 on the rail says 'bring it to the front'");
  await p.click('button[data-railwin="slib"]'); await p.click('.slib-tabs button[data-slibtab="smp"]'); await shot("5-samples");
  // ---- Preview on a sample: drag the octopus, its tentacles swing behind ----
  await tool("spring"); const oc = Object.values(await sc()).length && Object.values((await sc()).nodes).find((n) => n.extra && n.extra.springSample === "octopus");
  await S((id) => window.__t2.useApp.getState().select([id]), oc.id); await wait(80); await p.click(".spr-preview"); await wait(200);
  const h0 = await w2c(oc.t.x, oc.t.y - 40 * 1.05); await p.mouse.move(h0[0], h0[1]); await p.mouse.down(); await p.mouse.move(h0[0] + 120, h0[1] + 30, { steps: 5 }); await wait(90); await shot("6-preview-octopus");
  const moved = await S(() => import("/src/core/freeBones.ts").then((M) => M.LIVE_SPRING.size)); await p.mouse.up(); await wait(100); await p.click(".spr-preview");
  ok(moved > 0, "Preview: dragging the octopus runs its springs live");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
