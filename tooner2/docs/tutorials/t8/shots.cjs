// Tutorial 8 "Facial clips" - the pictures. Run from tooner2: node docs/tutorials/t8/shots.cjs
const T = require("../lib.cjs"), { execSync } = require("child_process"), path = require("path");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  // a mark next to an element (r / l = right / left of it, t = above it, c = its centre) so the mark does not hide its label
  const M = async (sel, lab, side = "c", d = 10) => { const b = await p.locator(sel).first().boundingBox(); if (!b) { console.log("  mark not found: " + sel); return [0, 0, lab]; }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, xy = side === "r" ? [b.x + b.width + d, cy] : side === "l" ? [b.x - d, cy] : side === "t" ? [cx, b.y - d] : [cx, cy]; return [Math.round(xy[0]), Math.round(xy[1]), lab]; };
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const pick = (name) => S((name) => { const a = window.__t2.useApp.getState(); a.select([Object.values(a.doc.scene.nodes).find((n) => n.name === name).id]); }, name);
  const winAt = (id, x, y, h) => S(async ([id, x, y, h]) => { const m = await import("/src/ui/editorWindows.tsx"); m.wm.open(id, false); const mode = window.__t2.useApp.getState().mode, L = m.layoutOf(mode);
    m.useWM.setState((s) => ({ layouts: { ...s.layouts, [mode]: { ...L, wins: { ...L.wins, [id]: { ...L.wins[id], open: true, dock: null, x, y, h } } } } })); }, [id, x, y, h]);
  const closeWin = (id) => S(async (id) => { const m = await import("/src/ui/editorWindows.tsx"); m.wm.close(id); }, id);
  // the start = the end of Tutorial 7: Ben with his voice line (Text to speech at frame 10)
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  await S(() => { const a = window.__t2.useApp.getState(), s = a.doc.scene, b = Object.values(s.nodes).find((n) => n.name === "Ben"); a.setScene({ ...s, nodes: { ...s.nodes, [b.id]: { ...b, t: { ...b.t, x: 740 } } } }, "Move Ben"); });
  await p.click('[data-cmode="face"]'); await p.waitForTimeout(800);
  await p.click(".lips-open"); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "animate" && window.__t2.useApp.getState().modeReady); await p.waitForTimeout(1200);
  await frame(10); await p.click('[data-vtb="say"]'); await p.waitForTimeout(3000); await closeWin("lips");
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(800); await p.click('[data-cmode="face"]'); await p.waitForTimeout(800);
  await shot("01_open", [await M(".fp-open", "1", "r", 4)]);
  await p.click(".fp-open"); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "animate" && window.__t2.useApp.getState().modeReady); await p.waitForTimeout(1200);
  await winAt("fpup", 1268, 58, 935); await S(() => { window.__t2.useApp.setState({ timeline: true }); window.__t2.useApp.getState().setView({ cx: 760, cy: 330, zoom: 1.2 }); }); await frame(10); await p.waitForTimeout(500);
  await shot("02_window", [await M('[data-fp="profile"]', "1", "l"), await M('[data-preset="Talk"]', "2", "l", 2), await M('[data-fp="asclip"]', "3"), await M('[data-fpb="record"]', "4", "r")]);
  // record: Ctrl+Enter, move the mouse, Esc
  const record = async (from, to, ph) => {
    await frame(from); await p.mouse.move(800, 400); await p.waitForTimeout(200); await p.keyboard.press("Control+Enter");
    for (let i = 0; i < 400; i++) { const t = i / 8 + ph; await p.mouse.move(800 + 380 * Math.sin(t), 450 + 60 * Math.sin(t * 1.7), { steps: 3 }); await p.waitForTimeout(25);
      if ((await S(() => window.__t2.useApp.getState().frame)) >= to) break; }
    await p.keyboard.press("Escape"); await p.waitForTimeout(1200); };
  await record(10, 46, 0);
  await frame(30);
  await shot("03_take", [await M("[data-fcbar]", "1"), await M("[data-fclip]", "2", "l", 2)]);
  await shot("04_edit", [['[data-fc="speed"]', "1"], ['[data-fc="loop"]', "2"], await M('[data-fcb="move"]', "3", "r", 2), await M('[data-fcb="break"]', "4", "r", 2)]);
  // the second take: Look Around from 40 (over the end of take 1 = a crossfade)
  await p.click('[data-preset="Look Around"]'); await record(40, 64, 2);
  console.log(await S(() => JSON.stringify(window.__t2.useApp.getState().doc.scene.anim.fclips.map((c) => [c.id, c.name, c.at, c.len, c.blendIn, c.blendOut]))));
  await p.fill('[data-fclip] >> nth=1 >> [data-fc="bout"]', "6"); await p.waitForTimeout(300);
  await frame(44);
  await shot("05_blend", [["[data-fcbar] >> nth=1", "1"], ['[data-fclip] >> nth=1 >> [data-fc="bin"]', "2"], ['[data-fclip] >> nth=1 >> [data-fc="bout"]', "3"], await M('[data-fclip] >> nth=1 >> [data-fc="curve"]', "4", "r", 6)]);
  // a second Ben (Character › Object › READY-MADE › Ben · 360 rig again), renamed Sam in the Scene list
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(800); await p.click('[data-cmode="object"]'); await p.waitForTimeout(500);
  await S(() => window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: 0.47 }));
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  const sam = await S(() => window.__t2.useApp.getState().selection[0]);
  await p.dblclick(`.row[data-id="${sam}"]`); await p.waitForTimeout(300); await p.keyboard.press("Control+A"); await p.keyboard.type("Sam"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
  await shot("06_sam", [['[data-ready="ben"]', "1"], [`.row[data-id="${sam}"]`, "2"]]);
  console.log("renamed:", await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].name, sam));
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForTimeout(1000);
  await winAt("fpup", 1268, 58, 935); await p.waitForTimeout(500);
  // copy Ben's take 1, paste it on the Base character at 60
  await pick("Ben"); await p.waitForTimeout(400); await p.click('[data-fclip] >> nth=0 >> [data-fcb="copy"]'); await p.waitForTimeout(300);
  await pick("Sam"); await frame(60); await p.waitForTimeout(400); await p.click('[data-fcb="paste"]'); await p.waitForTimeout(800);
  await S(() => window.__t2.useApp.getState().setView({ cx: 980, cy: 330, zoom: 0.8 }));
  const showRows = (name) => S((name) => { const a = window.__t2.useApp.getState(), id = Object.values(a.doc.scene.nodes).find((n) => n.name === name).id; document.querySelector(`.tl-layer[data-layer="${id}"]`).scrollIntoView({ block: "start" }); }, name);
  await showRows("Sam"); await p.waitForTimeout(500);
  await shot("06_paste", [await M('[data-fcb="paste"]', "1", "l", 2), await M("[data-fclip]", "2", "l", 2), ["[data-fcbar] >> nth=-1", "3"]]);
  console.log(await S(() => JSON.stringify(window.__t2.useApp.getState().doc.scene.anim.fclips.map((c) => [c.char, c.name, c.at, c.len]))));
  // the 📚 Facial Clip Library: Nod yes on Ben at 66
  await p.click('[data-fcb="lib"]'); await p.waitForTimeout(800); await winAt("fclib", 1268, 58, 935); await p.waitForTimeout(500);
  await pick("Ben"); await frame(66); await p.waitForTimeout(500);
  await shot("07_lib", [await M(".fcl-h", "1", "r", -150), await M('[data-fcl="r:nod"] [data-fclb="pv"]', "2", "t", 2), await M('[data-fcl="r:nod"] [data-fclb="add"]', "3", "t", 2), await M(".fcl-q", "4", "r")]);
  await p.click('[data-fcl="r:nod"] [data-fclb="add"]'); await p.waitForTimeout(800);
  await S(() => { window.__t2.useApp.getState().select([]); window.__t2.useApp.getState().setView({ cx: 980, cy: 330, zoom: 0.8 }); }); await p.waitForTimeout(300);
  const fr = [16, 30, 46, 58, 72, 86];
  for (const f of fr) { await frame(f); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, `f_${f}.png`), clip: { x: 520, y: 195, width: 580, height: 175 } }); }
  execSync(`montage ${fr.map((f) => `f_${f}.png`).join(" ")} -tile 2x3 -geometry +4+4 -background "#ffffff" frames.png && rm ${fr.map((f) => `f_${f}.png`).join(" ")}`, { cwd: __dirname });
  await pick("Ben"); await frame(66); await showRows("Ben"); await p.waitForTimeout(400);
  // right-click Ben's take 1 on the timeline
  const bar = await p.locator("[data-fcbar]").first().boundingBox();
  await p.mouse.click(bar.x + 30, bar.y + bar.height / 2, { button: "right" }); await p.waitForTimeout(500);
  await shot("09_menu", [await M('[data-tcm="copy"]', "1", "r"), await M('[data-tcm="paste"]', "2", "r"), await M('[data-tcm="dup"]', "3", "r"), await M('[data-tcm="save"]', "4", "r")]);
  await p.click('[data-tcm="save"]'); await p.waitForTimeout(1000);
  await shot("10_user", [await M('[data-fcl-sec="user"] .fcl-item', "1", "l", 2)]);
  await done();
})();
