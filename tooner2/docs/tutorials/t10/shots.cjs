// Tutorial 10 "Motion clips: edit, join, save and reuse" - the pictures. Run from tooner2: node docs/tutorials/t10/shots.cjs
const T = require("../lib.cjs"), { execSync } = require("child_process"), path = require("path");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  // a mark next to an element (r / l = right / left of it, t = above it, c = its centre) so the mark does not hide its label
  const M = async (sel, lab, side = "c", d = 10) => { const b = await p.locator(sel).first().boundingBox(); if (!b) { console.log("  mark not found: " + sel); return [0, 0, lab]; }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, xy = side === "r" ? [b.x + b.width + d, cy] : side === "l" ? [b.x - d, cy] : side === "t" ? [cx, b.y - d] : [cx, cy]; return [Math.round(xy[0]), Math.round(xy[1]), lab]; };
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const clips = () => S(() => JSON.stringify((window.__t2.useApp.getState().doc.scene.anim.mclips || []).map((q) => [q.name, q.char.slice(-4), q.at, q.len, +(q.loop || 1).toFixed(2), q.blendIn, q.align, q.speed])));
  const winAt = (id, x, y, h) => S(async ([id, x, y, h]) => { const m = await import("/src/ui/editorWindows.tsx"); m.wm.open(id, false); const mode = window.__t2.useApp.getState().mode, L = m.layoutOf(mode);
    m.useWM.setState((s) => ({ layouts: { ...s.layouts, [mode]: { ...L, wins: { ...L.wins, [id]: { ...L.wins[id], open: true, dock: null, x, y, h } } } } })); }, [id, x, y, h]);
  const closeWin = (id) => S(async (id) => { const m = await import("/src/ui/editorWindows.tsx"); m.wm.close(id); }, id);
  // the end of Tutorial 9: Ben, Walk at 45° (2 loops), Wave at 45° from frame 30
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(600); await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(1500);
  await p.fill(".m3-search", "walk"); await p.waitForTimeout(400); await p.click('.m3-tile[data-m3="walk"]'); await p.waitForTimeout(2500);
  await p.click('[data-proj="45"]'); await p.waitForTimeout(1200); await p.click(".m3-apply"); await p.waitForTimeout(2000);
  await S(() => window.__t2.useApp.setState({ timeline: true, playing: false })); await frame(30);
  await p.fill(".m3-search", "wave"); await p.waitForTimeout(400); await p.click('.m3-tile[data-m3="wave"]'); await p.waitForTimeout(2500);
  await p.click('[data-proj="45"]'); await p.waitForTimeout(1200); await p.click(".m3-apply"); await p.waitForTimeout(2000);
  await S(() => window.__t2.useApp.setState({ playing: false })); await frame(0); await p.waitForTimeout(500);
  console.log(await clips());
  await closeWin("m3d"); await p.waitForTimeout(400);
  await shot("01_row", [[".mclip-lane", "1"], [".mfix-lane", "2"], await M('[data-mc="bar"]', "3", "t", 4), await M('[data-mcb="win"]', "4", "t", 4)]);
  // drag on the 🎥 Motion row: frames -> pixels
  const ids = await S(() => Object.fromEntries(window.__t2.useApp.getState().doc.scene.anim.mclips.map((q) => [q.name, q.id])));
  const pxF = await S(() => { const r = document.querySelector(".mclip-lane").getBoundingClientRect(); return (r.width - 16) / window.__t2.useApp.getState().doc.scene.anim.frames; });
  const drag = async (sel, df, dx0 = 0) => { const b = await p.locator(sel).first().boundingBox(); const x = b.x + b.width / 2 + dx0, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + df * pxF / 2, y, { steps: 4 }); await p.mouse.move(x + df * pxF, y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(600); };
  await drag(`[data-mcbar="${ids.Wave}"]`, 42, 40);           // the Wave from 30 to 72
  await drag(`[data-mcedge="${ids.Walk}"]`, 24);              // the Walk 48 -> 72 = 3 loops
  await drag(`[data-mcedge="${ids.Wave}"]`, -24);             // the Wave: one pass
  console.log(await clips());
  await frame(60);
  await shot("02_move", [[`[data-mcbar="${ids.Wave}"]`, "1"], [`[data-mcedge="${ids.Walk}"]`, "2"], [`[data-mcedge="${ids.Wave}"]`, "3"], await M('[data-mcb="loop"]', "4", "t", 4)]);
  // the 🎞 Motion clip window of the Wave
  await S((id) => import("/src/ui/motionClipUI.tsx").then((m) => m.useMC.setState({ sel: id })), ids.Wave); await p.waitForTimeout(300); await p.click('[data-mcb="win"]'); await p.waitForTimeout(600);
  await winAt("mclip", 1268, 58, 935); await p.waitForTimeout(500);
  await p.focus(".mc-blend"); for (let i = 0; i < 4; i++) { await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); }
  await frame(74); await p.waitForTimeout(500);
  console.log(await clips());
  await shot("03_win", [await M(".mc-speed", "1", "l"), await M(".mc-loops", "2", "r"), await M(".mc-blend", "3", "l"), await M(".mc-curve", "4", "l")]);
  await shot("04_align", [await M(".mc-alignseg", "1", "l"), await M(".mc-footseg", "2", "l"), [`[data-mcbin="${ids.Wave}"]`, "3"]]);
  // a fix on top: at 84 his left hand goes to the hip (drag the hand on the canvas, Pose mode)
  await frame(84); await p.waitForTimeout(500);
  await S(() => { const a = window.__t2.useApp.getState(), ben = Object.values(a.doc.scene.nodes).find((n) => n.name === "Ben"); a.setView({ cx: ben.t.x - 40, cy: 540, zoom: 0.6 }); }); await p.waitForTimeout(500);
  const bones = () => S(async () => { const R = await import("/src/core/rig.ts"), G = await import("/src/core/geom.ts"); const a = window.__t2.useApp.getState(), s = a.doc.scene, ben = Object.values(s.nodes).find((n) => n.name === "Ben"), rig = R.rigOf(ben);
    const W = window.__t2.worldAff(s, ben), M = R.poseBones(rig, rig.view ?? 0), out = {}; for (const b of rig.bones) { const m = M.get(b.id); if (!m) continue; const L = b.rest?.[0]?.len ?? b.len ?? 0; const [x, y] = G.affApply(W, ...G.affApply(m, L, 0)); out[b.id] = window.__t2.worldToClient(x, y).map(Math.round); } return out; });
  const B = await bones(), hand = B.faL, tgt = [B.uaL[0] + 70, B.chest[1] - 40];
  console.log(JSON.stringify(B));
  console.log("hand", hand);
  await p.mouse.move(hand[0], hand[1]); await p.mouse.down(); await p.mouse.move((hand[0] + tgt[0]) / 2, (hand[1] + tgt[1]) / 2, { steps: 6 }); await p.mouse.move(tgt[0], tgt[1], { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(800);
  console.log(await S(() => { const s = window.__t2.useApp.getState().doc.scene, ben = Object.values(s.nodes).find((n) => n.name === "Ben"); return Object.keys(s.anim.tracks[ben.id] ?? {}).filter((k) => k.startsWith("mfix")).join(","); }));
  await p.mouse.move(420, 200); await p.waitForTimeout(300);
  await shot("05_fix", [[".mfix-lane .kf", "1"], [tgt[0], tgt[1], "2"], await M('[data-mcw="back"]', "3", "r")]);
  // ◆ projection keys in the Wave: 45° at 72, 0° at 86 (he turns to the camera to wave)
  await frame(72); await p.waitForTimeout(400); await p.click('[data-mcw="pkey"]'); await p.waitForTimeout(1500);
  await frame(86); await p.waitForTimeout(400); await p.focus(".mc-projr"); for (let i = 0; i < 45; i++) await p.keyboard.down("ArrowLeft"); await p.keyboard.up("ArrowLeft"); await p.waitForTimeout(1500);
  await p.click('[data-mcw="pkey"]'); await p.waitForTimeout(1500);
  console.log(await S(() => JSON.stringify(window.__t2.useApp.getState().doc.scene.anim.mclips.map((q) => [q.name, q.o && q.o.pk]))));
  await S(() => { const a = window.__t2.useApp.getState(), ben = Object.values(a.doc.scene.nodes).find((n) => n.name === "Ben"); a.setView({ cx: ben.t.x - 40, cy: 540, zoom: 0.6 }); }); await p.mouse.move(420, 200); await p.waitForTimeout(500);
  await shot("06_proj", [await M(".mc-projr", "1", "l"), await M('[data-mcw="pkey"]', "2", "l", 2), [`[data-mcbar="${ids.Wave}"] .mc-pk >> nth=1`, "3"], await M(".mc-pklist", "4", "l", 2)]);
  // the right-click menu of a clip
  await frame(40); await p.waitForTimeout(400);
  let bb = await p.locator(`[data-mcbar="${ids.Walk}"]`).boundingBox();
  await p.mouse.click(bb.x + 120, bb.y + bb.height / 2, { button: "right" }); await p.waitForTimeout(500);
  await shot("07_menu", [await M('[data-mcm="break"]', "1", "r"), await M('[data-mcm="flatten"]', "2", "r"), await M('[data-mcm="multi"]', "3", "r"), await M('[data-mcm="save"]', "4", "r")]);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  // collect: Mark in 0, Mark out 95, ⧉ Collect
  await frame(0); await p.click('[data-mcb="in"]'); await frame(95); await p.click('[data-mcb="out"]'); await p.waitForTimeout(300);
  await p.click('[data-mcb="collect"]'); await p.waitForTimeout(2500);
  console.log(await clips());
  await frame(40); await p.waitForTimeout(400);
  await shot("08_collect", [await M('[data-mcb="in"]', "1", "t", 4), await M('[data-mcb="out"]', "2", "t", 4), await M('[data-mcb="collect"]', "3", "t", 4), [".mc-bar", "4"]]);
  // ★ Save to My 3D motions
  bb = await p.locator(".mc-bar").first().boundingBox();
  await p.mouse.click(bb.x + 120, bb.y + bb.height / 2, { button: "right" }); await p.waitForTimeout(400); await p.click('[data-mcm="save"]'); await p.waitForTimeout(800);
  await winAt("mclip", 1268, 58, 935); await p.waitForTimeout(300);
  await p.fill(".mc-savename", "Ben walks and waves"); await p.waitForTimeout(300);
  await S(() => { const e = document.querySelector(".mc-save"); e && e.scrollIntoView({ block: "end" }); }); await p.waitForTimeout(400);
  await shot("09_save", [await M(".mc-savename", "1", "l"), await M(".mc-inc-body", "2"), await M('[data-mcw="save"]', "3", "t", 2), await M('[data-mcw="export"]', "4", "t", 2)]);
  await p.click('[data-mcw="save"]'); await p.waitForTimeout(1200);
  await closeWin("mclip");
  // on another character: the stick person (Character › Object › READY-MADE), Pose › Animation 3D › ★ My 3D motions
  await frame(0); await p.click('[data-cmode="object"]'); await p.waitForTimeout(500); await p.click('[data-ready="stick"]'); await p.waitForTimeout(1500);
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(600); await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(1000);
  await p.click('[data-src="my"]'); await p.waitForTimeout(800);
  await p.click(".m3-mygrid .m3-tile"); await p.waitForTimeout(2500);
  await closeWin("m3d"); await S(() => window.__t2.useApp.setState({ playing: false })); await frame(84);
  await S(() => window.__t2.useApp.getState().setView({ cx: 1450, cy: 560, zoom: 0.5 }));
  await S(() => { const a = window.__t2.useApp.getState(), id = Object.values(a.doc.scene.nodes).find((n) => n.name === "Stick person").id; document.querySelector(`.tl-layer[data-layer="${id}"]`).scrollIntoView({ block: "start" }); }); await p.waitForTimeout(600);
  console.log(await clips());
  const stickLane = await S(() => { const a = window.__t2.useApp.getState(), id = Object.values(a.doc.scene.nodes).find((n) => n.name === "Stick person").id; return `[data-mclane="${id}"]`; });
  await shot("10_other", [await M('[data-src="my"]', "1", "t", 2), [".m3-mygrid .m3-tile", "2"], [stickLane + " .mc-bar", "3"], [1450, 981, "4"]]);
  // FBX: Pose › Animation 3D › Imported (BVH / FBX) › 📂 FBX / BVH file
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(600); await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(800); await p.click('[data-src="mine"]'); await p.waitForTimeout(600);
  await shot("11_fbx", [await M('[data-src="mine"]', "1", "t", 2), await M(".m3-import", "2", "r", 4)]);
  // 🧊 3D View: ▶ Examples › 6 · In the 3D world (characters on a street), the 🧊 button on the rail (Alt+V)
  const fixesNow = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return JSON.stringify(Object.fromEntries(Object.entries(s.anim.tracks).map(([k, t]) => [s.nodes[k]?.name, Object.keys(t).filter((q) => q.startsWith("mfix")).map((q) => q + ":" + t[q].map((x) => x.f))]))); });
  console.log("fixes", await fixesNow());
  await T.example(p, "stage"); await S(() => window.__t2.useApp.setState({ timeline: false })); await p.waitForTimeout(500);
  await winAt("v3d", 990, 70, 520); await p.waitForTimeout(800);
  await shot("12_v3d", [[1170, 252, "1"], [".v3d-z", "2"], [".v3d-cam", "3"]]);
  await done();
})();
