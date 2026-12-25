// 3D-L: our own 3D motion library on any biped skeleton - example 25 (the same art on a person, a stickman and a full-body skeleton),
// Import 3D Motion › Bones (automatic mapping, change a slot, ↺ Auto map, the bands made again), our motions in Pose › Animation 3D
// (categories, a motion made for a camera brings its projection + Z, Turn Around turns the view), the 2D library on a skeleton it cannot
// read (the mapping card right there), the guide.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "3d"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), W = '[data-editor="m3d"]';
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  // (1) example 25: three characters, the same bands, three skeletons
  await S(async () => { const m = await import("/tests/fixtures/charExamples.ts"), ex = m.CHAR_EXAMPLES.find((q) => q.id === "m3skel"), r = m.exampleDoc(ex), a = window.__t2.useApp.getState(); a.newTab(r.doc); a.select([r.select]); });
  await wait(600);
  const chars = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).filter((n) => n.extra && n.extra.rig).map((n) => ({ id: n.id, name: n.name, nb: n.extra.rig.bones.length, bands: (n.extra.rig.m3 && n.extra.rig.m3.bands || []).map((q) => q.name) })); });
  const by = (re) => chars.find((c) => re.test(c.name));
  ok(chars.length === 3 && by(/Person/).nb === 16 && by(/Stickman/).nb === 10 && by(/Full/).nb === 22 && chars.every((c) => c.bands.join() === "Turn Around (180°),Polite Bow,Hug,Dance Bounce"), `(1) example 25: ${chars.map((c) => c.name + " " + c.nb + " bones").join(", ")}; each: ${chars[0].bands.join(", ")}`);
  const fid = by(/Full/).id, sid = by(/Stickman/).id;
  const tr = (id, prop) => S(({ id, prop }) => (window.__t2.useApp.getState().doc.scene.anim.tracks[id][prop] || []).map((k) => [k.f, k.v]), { id, prop });
  const sp = await tr(fid, "rig.r.Spine1"), sp2 = await tr(fid, "rig.f.Spine2"), sh = await tr(fid, "rig.r.RightShoulder");
  ok(sp.some(([, v]) => Math.abs(v) > 1e-3) || (await tr(fid, "rig.f.Spine1")).some(([, v]) => Math.abs(v) > 3), "(1) the full body's middle spine bone is keyed with its share of the bow");
  ok(sh.every(([, v]) => v === 0) && sp2.length > 0, "(1) its shoulders stay at rest; the top spine bone keyed too");
  // (2) Import 3D Motion › Bones on the stickman: found automatically
  await S(async (id) => { window.__t2.useApp.getState().select([id]); (await import("/src/ui/motion3dPanel.tsx")).open3DMotion([id]); }, sid); await p.waitForSelector(W, { timeout: 8000 });
  await p.click(`${W} .m3-tabs3 [data-tab="bones"]`); await p.waitForSelector(`${W} .m3-bones`);
  let txt = await p.textContent(`${W} .m3-bones`);
  ok(/Simple \(stickman\) skeleton/.test(txt) && /10 of 16/.test(txt) && (await p.inputValue(`${W} select[data-slot="hips"]`)) === "body" && (await p.inputValue(`${W} select[data-slot="chest"]`)) === "", `(2) Bones tab on the stickman: "${txt.slice(0, 70)}…", hips = body, chest = none`);
  ok(/No bone: Chest, Neck, Hand R, Hand L, Foot R, Foot L/.test(txt), "(2) it says which joints have no bone (their turn goes to the next bone down)");
  // (3) the full body: 16 of 16, the spine chain + shoulders explained; change the chest slot -> the bands are made again; ↺ Auto map
  await S(async (id) => { window.__t2.useApp.getState().select([id]); (await import("/src/ui/motion3dPanel.tsx")).open3DMotion([id]); }, fid); await wait(400);
  if (!(await p.$(`${W} .m3-bones`))) await p.click(`${W} .m3-tabs3 [data-tab="bones"]`); await wait(200);
  txt = await p.textContent(`${W} .m3-bones`);
  ok(/16 of 16/.test(txt) && /Spine, Spine1 share the spine's bend with Spine2/.test(txt) && /RightShoulder, LeftShoulder stay at rest/.test(txt) && (await p.inputValue(`${W} select[data-slot="toeR"]`)) === "RightToeBase", "(3) full body: 16 of 16; Spine + Spine1 share the bend with Spine2, the shoulders stay at rest, its toes found as Toe R / Toe L (3D-2)");
  const h0 = await S(() => window.__t2.useApp.getState().history.past.length);
  await p.selectOption(`${W} select[data-slot="chest"]`, "Spine1"); await wait(500);
  const lm = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig.libMap, fid), sp2b = await tr(fid, "rig.f.Spine2");
  ok(lm && lm.chest === "Spine1" && (await p.getAttribute(`${W} select[data-slot="chest"]`, "class")) === "own" && (await S(() => window.__t2.useApp.getState().history.past.length)) === h0 + 1, `(3) chest = Spine1: kept on the rig (${JSON.stringify(lm)}), marked as yours, one undo step`);
  ok(JSON.stringify(sp2b) !== JSON.stringify(sp2), "(3) the character's 🎥 bands were made again with the new mapping (Spine2's keys changed)");
  await p.click(`${W} [data-m3b="automap"]`); await wait(400);
  ok(!(await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig.libMap, fid)) && (await p.inputValue(`${W} select[data-slot="chest"]`)) === "Spine2", "(3) ↺ Auto map: back to what was found (chest = Spine2)");
  // (4) the guide
  await p.click(`${W} .m3-bones [data-guide="m3-bones"]`); await p.waitForSelector('[data-guide-open="m3-bones"]', { timeout: 5000 });
  ok(/Bone mapping/.test(await p.textContent('[data-guide-open="m3-bones"]')), "(4) 📖 opens the Bone mapping guide"); await S(async () => (await import("/src/ui/guideView.tsx")).useGuide.setState({ id: null })); await wait(200);
  // (5) our motions in Pose › Animation 3D: the 5 categories; Walk Toward Camera brings camera 0 + Z; Turn Around turns the view 180
  await S(async () => (await import("/src/ui/motion3dPanel.tsx")).close3DMotion()); await wait(200);
  await S((id) => window.__t2.useApp.getState().select([id]), by(/Person/).id);
  await p.click('[data-cmode="pose"]'); await p.waitForSelector('[data-ptab2="3d"]'); await p.click('[data-ptab2="3d"]'); await p.waitForSelector(".m3-tile", { timeout: 15000 });
  const cats = await p.$$eval(".m3-catmore option", (os) => os.map((o) => o.value));
  ok(["3D Turns", "3D Walks", "3D Sit & Kneel", "3D Dance", "3D Gestures"].every((c) => cats.includes(c)), `(5) our 5 categories are in the list (${cats.filter((c) => /^3D /.test(c)).join(", ")})`);
  await p.click('.m3-chips [data-cat="__own"]'); await wait(200); const nOwn = (await p.$$(".m3-tile")).length, thumbOk = await p.$$eval(".m3-tile img", (is) => is.length > 0 && is.every((i) => i.src.startsWith("data:image/svg")));
  ok(nOwn === 24 && thumbOk, `(5) ★ Ours: ${nOwn} motions, each with its own stick-figure picture`);
  await p.selectOption(".m3-catmore", "3D Walks"); await wait(200);
  const tiles = await p.$$eval(".m3-tile", (ts) => ts.map((t) => t.getAttribute("data-m3")));
  ok(tiles.join() === "t3_walkto,t3_walkaway,t3_walkdiag,t3_walkcircle", `(5) 3D Walks: ${tiles.join(", ")}`);
  await S(() => window.__t2.useApp.getState().setFrame(0));
  await p.click('.m3-tile[data-m3="t3_walkto"]'); await p.waitForSelector(`${W} .m3-link.on`, { timeout: 8000 }); await wait(400);
  let m = await S(async () => { const q = (await import("/src/ui/motion3dPanel.tsx")).useM3.getState(); return { proj: q.o.proj, z: q.o.zOn, src: q.src && q.src.anim && q.src.anim.id }; });
  ok(m.src === "t3_walkto" && m.proj === 0 && m.z === true, `(5) Walk Toward Camera: projection ${m.proj}°, Z axis ${m.z} (set for you)`);
  await p.click(`${W} .m3-cancel`); await wait(300);
  await p.selectOption(".m3-catmore", "3D Turns"); await wait(200); await p.click('.m3-tile[data-m3="t3_turn180"]'); await wait(500); await p.click(`${W} .m3-tabs3 [data-tab="proj"]`); await p.click(`${W} .m3-presets [data-proj="0"]`); await wait(300); await p.click(`${W} .m3-apply`); await wait(400);
  const vw = await tr(by(/Person/).id, "rig.view"), d = vw.filter(([f]) => f <= 28);
  ok(d.length > 2 && Math.abs((d[d.length - 1][1] - d[0][1]) - 180) < 1, `(5) Turn Around applied at frame 0: the view goes ${d[0][1]}° -> ${d[d.length - 1][1]}°`);
  // (6) the 2D library on a skeleton it cannot read: the mapping card is right there; mapping an arm + a leg opens the library
  const bid = await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => /Person/.test(n.name)), r = ch.extra.rig, map = Object.fromEntries(r.bones.map((q, i) => [q.id, "j" + i]));
    const r2 = { ...r, m3: undefined, pose: {}, fw: {}, bones: r.bones.map((q, i) => ({ ...q, id: map[q.id], parent: q.parent && map[q.parent], name: "Bone " + (i + 1), role: "extra", side: "C" })), parts: r.parts.map((q) => ({ ...q, bone: map[q.bone] })) };
    a.setScene({ ...sc, nodes: { ...sc.nodes, [ch.id]: { ...ch, extra: { ...ch.extra, rig: r2 } } } }, "test: odd skeleton"); a.select([ch.id]); return ch.id; });
  await S(async () => (await import("/src/ui/motion3dPanel.tsx")).close3DMotion()); await p.click('[data-ptab2="2d"]'); await wait(400);
  ok(!!(await p.$(".lib-notice")) && !!(await p.$(".m3-bones select[data-slot='uaR']")), "(6) Animation 2D on a skeleton with no roles / names: a notice + the bone mapping card");
  await p.selectOption(".m3-bones select[data-slot='uaR']", "j4"); await wait(200); await p.selectOption(".m3-bones select[data-slot='thR']", "j10"); await wait(400);
  ok(!(await p.$(".m3-bones")) || (await S((id) => !!window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig.libMap, bid)), "(6) an arm + a leg mapped: kept on the rig, the library opens");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 2).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
