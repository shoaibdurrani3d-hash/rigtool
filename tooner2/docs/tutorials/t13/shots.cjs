// Tutorial 13 pictures: node docs/tutorials/t13/shots.cjs (from tooner2, dev server on :5200)
// The layered art = Ben's layers (src/data/layeredCharacter.ts) with every part a top-level group (leg_R, foot_R, ..., hand_L), written
// to a temporary Ben.svg and imported with the top bar's Import, as a user would.
const T = require("../lib.cjs"), fs = require("fs"), os = require("os"), path = require("path");
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../src/data/layeredCharacter.ts"), "utf8"), svg = /LAYERED_CHARACTER_SVG = `([\s\S]*?)`;/.exec(src)[1];
  const lines = svg.split("\n"), i0 = lines.findIndex((l) => l.trim() === "<g>"), i1 = lines.findIndex((l) => /id="hand_R"/.test(l)) - 1;      // unwrap the one group round the body parts
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "t13-")), file = path.join(tmp, "Ben.svg"); fs.writeFileSync(file, lines.filter((_, i) => i !== i0 && i !== i1).join("\n"));
  const { b, p, S, shot, done } = await T.open(__dirname, { mode: "animate" });
  const W = (id, x, y) => S(async ([id, x, y]) => { const { wm } = await import("/src/ui/editorWindows.tsx"); if (x == null) wm.close(id); else wm.float(id, x, y); }, [id, x, y]);
  const WIN = (id, x, y, w, h) => S(async ([id, x, y, w, h]) => { const { useWM, layoutOf } = await import("/src/ui/editorWindows.tsx"); const mode = window.__t2.useApp.getState().mode, L = layoutOf(mode);
    useWM.setState((s) => ({ layouts: { ...s.layouts, [mode]: { ...L, wins: { ...L.wins, [id]: { ...L.wins[id], dock: null, x, y, w, h } } } } })); }, [id, x, y, w, h]);
  await p.setInputFiles(".file-import input", file); await p.waitForTimeout(2500);
  await S(() => window.__t2.useApp.getState().setView({ cx: 900, cy: 560, zoom: 0.62 })); await WIN("fbones", 44, 64, 290, 900); await p.waitForTimeout(800);
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  await shot("01_import", [[".file-import", "1"], ['.lm-row:has-text("arm_L")', "2"], ["[data-be-info]", "3"], ["[data-fbh-sec]", "4"]]);
  // 2: Human bones from layer names
  await p.click('[data-fbh="bones"]'); await p.waitForTimeout(1500);
  await shot("02_human", [['[data-fbh="bones"]', "1"], [847, 450, "2"], [".fbh-state", "3"]]);
  // 3: end effectors
  await p.click('[data-fbh="ee"]'); await p.waitForTimeout(800);
  await shot("03_ee", [['[data-fbh="ee"]', "1"], ['[data-fbh="eeauto"]', "2"], [890, 700, "3"]]);
  await p.click('[data-fbh="ee"]'); await p.waitForTimeout(500);
  // 4: the 3D skeleton map
  await p.click('[data-fbh="map"]'); await p.waitForTimeout(700);
  await shot("04_map", [['[data-fbh="map"]', "1"], ['[data-fbslot="hips"]', "2"], ['.fbh-map', "3"]]);
  await p.click('[data-fbh="map"]'); await p.waitForTimeout(400);
  // 5: Custom Rig GUI (opens the Motion Key Editor)
  await p.click('[data-fbh="gui"]'); await p.waitForTimeout(1500);
  await shot("05_gui", [[184, 237, "1"], [205, 374, "2"], ['[data-mkgui="retake"]', "3"], [92, 518, "4"]]);
  await W("fpose");
  // 6: 3D Motion window
  await p.click('[data-fbh="m3"]'); await p.waitForTimeout(1500); await WIN("fb3d", 1060, 64, 340, 900);
  await S(() => window.__t2.useApp.setState({ timeline: true })); await p.waitForTimeout(500);
  await p.fill(".fb3-q", "walk"); await p.waitForTimeout(500);
  await shot("06_win", [['[data-fbh="m3"]', "1"], [1300, 171, "2"], [1100, 195, "3"], ['[data-fb3m="walk"]', "4"]]);
  await p.click('[data-fb3m="walk"]'); await p.waitForTimeout(2500); await W("fbones"); await F(12); await p.waitForTimeout(800);
  { const bb = await p.locator('.tl-row:has-text("Ben")').first().boundingBox(); if (bb) await p.mouse.click(315, bb.y + bb.height / 2); await p.waitForTimeout(800); }
  await shot("07_walk", [['[data-fb3m="walk"]', "1"], ['[data-fb3drawn="0"]', "2"], [847, 330, "3"], ['.tl-row:has-text("🎥 Motion")', "4"]]);
  await p.fill(".fb3-loops", "2"); await p.waitForTimeout(2500);
  await shot("08_opts", [[".fb3-flip", "1"], [".fb3-root", "2"], [".fb3-ground", "3"], [".fb3-loops", "4"]]);
  await p.click('[data-fb3="done"]'); await p.waitForTimeout(800);
  // 9: a second clip: Kneel Down after the walk
  const end = await S(async () => { const { mclipsOf, mend } = await import("/src/core/motionClips.ts"); const c = mclipsOf(window.__t2.useApp.getState().doc.scene); return Math.max(...c.map(mend)); });
  await F(end); await p.fill(".fb3-loops", "1"); await p.waitForTimeout(300); await p.fill(".fb3-q", "kneel"); await p.waitForTimeout(500); await p.click('[data-fb3m="t3_kneeldown"]'); await p.waitForTimeout(2500);
  await p.click('[data-fb3="done"]'); await p.waitForTimeout(800); await F(end + 20); await p.waitForTimeout(1200);
  await shot("09_kneel", [['[data-fb3m="t3_kneeldown"]', "1"], ['[data-fb3="apply"]', "2"], [847, 430, "3"], ['.tl-row:has-text("🎥 Motion")', "4"]]);
  console.log("end", end, await S(async () => { const { mclipsOf } = await import("/src/core/motionClips.ts"); return JSON.stringify(mclipsOf(window.__t2.useApp.getState().doc.scene).map((c) => [c.name, c.at, c.len, c.loop])); }));
  await W("fb3d");
  // the frames picture (no bones drawn: Select tool, nothing selected)
  const benId = await S(() => window.__t2.useApp.getState().selection[0]);
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); }); const pics = [];
  for (const f of [0, 6, 12, end + 8, end + 14, end + 20]) { await F(f); await p.waitForTimeout(900); pics.push((await p.screenshot({ clip: { x: 700, y: 90, width: 300, height: 480 } })).toString("base64")); }
  const q = await b.newPage(); await q.setViewportSize({ width: 1800, height: 480 });
  await q.setContent(`<body style="margin:0;display:flex">${pics.map((b) => `<img src="data:image/png;base64,${b}" style="width:300px;height:480px">`).join("")}</body>`); await q.waitForTimeout(300);
  await q.screenshot({ path: path.join(__dirname, "frames.png") }); await q.close();
  await S((id) => window.__t2.useApp.getState().select([id]), benId);
  // 10: dummies (Character › Ready-made) - a new document: Ben · 360 rig with a Walk clip, then All 5 dummies do it at their angles
  await p.getByRole("button", { name: "New", exact: true }).click(); await p.waitForTimeout(1500);
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(1500); await p.click('[data-cmode="object"]').catch(() => {}); await p.waitForTimeout(500);
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(600); await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(1500);
  await F(0); await p.fill(".m3-search", "walk"); await p.waitForTimeout(400); await p.click('.m3-tile[data-m3="walk"]'); await p.waitForTimeout(3000);
  await p.click(".m3-apply"); await p.waitForTimeout(2500); await W("m3d"); await S(() => window.__t2.useApp.setState({ playing: false }));
  await p.click('[data-cmode="object"]'); await p.waitForTimeout(600);
  await S(() => { const a = window.__t2.useApp.getState(), s = a.doc.scene, id = a.selection[0], n = s.nodes[id]; a.setScene({ ...s, nodes: { ...s.nodes, [id]: { ...n, t: { ...n.t, x: 100 } } } }, "Move Ben"); }); await p.waitForTimeout(600);      // Ben dragged to the left
  await p.click('[data-ready="dummy"]'); await p.waitForTimeout(600);
  await p.click('[data-dummy="all"]'); await p.waitForTimeout(5000); await S(() => window.__t2.useApp.getState().select([])); await F(10); await p.waitForTimeout(1000);
  console.log("clips", await S(async () => { const { mclipsOf } = await import("/src/core/motionClips.ts"); return JSON.stringify(mclipsOf(window.__t2.useApp.getState().doc.scene).map((c) => c.name)); }));
  await S(() => { const a = window.__t2.useApp.getState(); a.setView({ cx: 1060, cy: 600, zoom: 0.42 }); }); await p.waitForTimeout(1000);
  await shot("10_dummies", [['[data-ready="dummy"]', "1"], ['[data-dummy="all"]', "2"], [405, 350, "3"], [760, 350, "4"]]);
  await done(); })();
