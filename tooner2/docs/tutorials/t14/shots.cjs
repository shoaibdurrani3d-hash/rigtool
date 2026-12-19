// Tutorial 14 pictures: node docs/tutorials/t14/shots.cjs (from tooner2, dev server on :5200)
// Ben · 360 rig on a clean canvas, puppeted with the mouse: Transform Move X 1 / Y 0, Face Cursor Flip, Blend Motion Walk by mouse movement,
// Puppet Settings, Preview, Record (right, stop, back left), the take on the timeline, playback, undo, a second take later on.
const T = require("../lib.cjs"), path = require("path");
(async () => {
  const { b, p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const setNum = async (k, v) => { const l = p.locator(`.mp input[type=number][data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.fill(String(v)); await p.waitForTimeout(120); };
  const check = async (k, on = true) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); if ((await l.isChecked()) !== on) await l.click(); await p.waitForTimeout(120); };
  const btn = async (k) => { const l = p.locator(`.mp [data-mpb="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.click(); await p.waitForTimeout(200); };
  const sel = async (k, v) => { const l = p.locator(`.mp select[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.selectOption(v); await p.waitForTimeout(150); };
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const scrollMP = (sel) => p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "start" }));
  // where Ben is on the screen (his hips), and a world point -> screen
  const scr = (wx, wy) => S(([x, y]) => { const st = window.__t2.useApp.getState(), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [r.left + r.width / 2 + (x - v.cx) * v.zoom, r.top + r.height / 2 + (y - v.cy) * v.zoom]; }, [wx, wy]);
  const ben = () => S(async () => { const MC = await import("/src/core/motionClips.ts"); const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === "Ben"), tr = s.anim?.tracks[n.id] ?? {};
    return { id: n.id, x: n.t.x, y: n.t.y, keys: Object.fromEntries(Object.entries(tr).map(([k, v]) => [k, v.length])), clips: MC.mclipsOf(s, n.id).map((c) => ({ name: c.name, at: c.at, end: MC.mend(c) })) }; });

  // 1: Ben on a clean canvas
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  // 2: Animate tab; the 🕹 Motion Pilot tool is in the Bones tools (B) on the left, or Ctrl+M
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await p.click('button:has-text("Timeline")'); await p.waitForTimeout(800);      // the timeline (top bar), to watch the keys arrive
  await S(() => window.__t2.useApp.getState().setView({ cx: 1000, cy: 560, zoom: 0.4 })); await p.waitForTimeout(500);
  await p.click('[data-rail="Bones"]', { button: "right" }); await p.waitForTimeout(500);
  await shot("02_tool", [['button[data-mode="animate"]', "1"], ['[data-rail="Bones"]', "2"], ['.t2-fly [data-tool="pilot"]', "3"]]);
  await p.click('.t2-fly [data-tool="pilot"]'); await p.waitForTimeout(1200);
  // drag the window by its title bar to the right side, over the side panels (the canvas and the timeline names stay free)
  await p.mouse.move(200, 119); await p.mouse.down(); await p.mouse.move(700, 119, { steps: 6 }); await p.mouse.move(1380, 119, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(600);
  await p.mouse.move(800, 900); await p.waitForTimeout(2500);
  const B0 = await ben(); const [hx, hy] = await scr(B0.x, B0.y - 380);
  await shot("02_open", [['[data-mpb="modeObj"]', "1"], [".mp-who", "2"], ['.mp select[data-mp="prof"]', "3"], ['.mp [data-mpsec="tr"] .mp-sh', "4"]]);
  console.log("rows", JSON.stringify(await p.locator(".tl-row").allInnerTexts()));
  // 3: Transform: Move X 1 / Y 0, Face Cursor › Flip
  await setNum("mx", 1); await setNum("my", 0); await check("faceOn", true); await p.locator('.mp input[data-mp="faceFlip"]').click(); await p.waitForTimeout(200);
  await scrollMP('.mp [data-mpsec="tr"]');
  await shot("03_transform", [['.mp input[type=number][data-mp="mx"]', "1"], ['.mp input[type=number][data-mp="my"]', "2"], ['.mp input[data-mp="faceOn"]', "3"], ['.mp input[data-mp="faceFlip"]', "4"]]);
  // 4: Motion: Blend Motion = Character motions › Walk, Use Mouse Movement, Speed 3
  await check("motion", true); await sel("mId", "lib:walk"); await p.locator('.mp input[data-mp="trigMove"]').click(); await setNum("mSpeed", 3);
  await scrollMP('.mp [data-mpsec="motion"]');
  await shot("04_motion", [['.mp input[data-mp="motion"]', "1"], ['.mp select[data-mp="mId"]', "2"], ['.mp input[data-mp="trigMove"]', "3"], ['.mp input[type=number][data-mp="mSpeed"]', "4"]]);
  // 5: ⚙ Puppet Settings: Lazy Mouse 35, Object Pivot, Transform Key Optimization on
  await btn("settings"); await setNum("lazy", 35); await p.locator('.mp input[data-mp="startObject"]').click(); await check("blend", false); await check("opt", true);
  await shot("05_settings", [['.mp [data-mpb="settings"]', "1"], ['.mp input[type=number][data-mp="lazy"]', "2"], ['.mp input[data-mp="startObject"]', "3"], ['.mp input[data-mp="opt"]', "4"]]);
  await btn("setclose");
  // 6: 👁 Preview + Space: try the walk, nothing is kept
  await F(0); await btn("preview"); await p.mouse.move(hx, hy); await p.waitForTimeout(300);
  await p.keyboard.press("Space"); await p.waitForTimeout(200);
  for (let i = 0; i <= 30; i++) { await p.mouse.move(hx + i * 7, hy); await p.waitForTimeout(42); }
  const [px, py] = await scr((await ben()).x, B0.y - 450);
  await shot("06_preview", [['.mp [data-mp="status"]', "1"], [px, py, "2"]], 100);
  await p.keyboard.press("Space"); await p.waitForTimeout(900);
  console.log("after preview", JSON.stringify(await ben()));
  // 7: ● Record + Space: right, stop, back left, Space
  await F(0); await p.waitForTimeout(400); await btn("record"); await p.mouse.move(hx, hy); await p.waitForTimeout(300);
  await p.keyboard.press("Space"); await p.waitForTimeout(200);
  for (let i = 0; i <= 40; i++) { await p.mouse.move(hx + i * 9, hy); await p.waitForTimeout(42);
    if (i === 30) { const q = await ben(); const [x, y] = await scr(q.x, B0.y - 450); await shot("07_rec", [[810, 613, "1"], [x, y, "2"], ['.mp [data-mpb="record"]', "3"]], 0); } }
  for (let i = 0; i < 14; i++) { await p.mouse.move(hx + 360, hy); await p.waitForTimeout(42); }      // stop: he eases back to standing
  for (let i = 0; i <= 55; i++) { await p.mouse.move(hx + 360 - i * 9, hy); await p.waitForTimeout(42);
    if (i === 35) { const q = await ben(); const [x, y] = await scr(q.x, B0.y - 450); await shot("08_back", [[x, y, "1"]], 0); } }
  await p.keyboard.press("Space"); await p.waitForTimeout(1200);
  const B1 = await ben(); console.log("take", JSON.stringify(B1));
  // 9: what the take leaves: Ben's rows on the timeline (open while he is selected)
  const end = B1.clips[0]?.end ?? 120; await F(Math.round(end * 0.3)); await p.waitForTimeout(800);
  await p.mouse.move(450, 880); await p.mouse.wheel(0, 28); await p.waitForTimeout(500);      // scroll the timeline rows a little: 🎥 Motion ... Position X in view
  console.log("posX row", JSON.stringify(await p.locator('.tl-row:has-text("Position X")').first().boundingBox()), JSON.stringify(await p.locator('.tl-row:has-text("🎥 Motion")').first().boundingBox()));
  const [dx, dy] = await scr(860, B0.y);
  await shot("09_take", [['.tl-row:has-text("Position X")', "1"], ['.tl-row:has-text("View (turn)")', "2"], ['.mc-bar.pilot', "3"], [dx, dy, "4"]]);
  console.log("rows", JSON.stringify(await p.locator(".tl-row").allInnerTexts()));
  // 10: play it (frames picture, nothing selected = no box, Select tool)
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); }); const pics = [], fr = [0, Math.round(end * 0.2), Math.round(end * 0.4), Math.round(end * 0.55), Math.round(end * 0.75), end - 1];
  for (const f of fr) { await F(f); await p.waitForTimeout(900); pics.push((await p.screenshot({ clip: { x: 411, y: 150, width: 766, height: 400 } })).toString("base64")); }
  const q = await b.newPage(); await q.setViewportSize({ width: 766 * 3 + 20, height: 400 * 2 + 10 });
  await q.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:766px 766px 766px;gap:10px">${pics.map((x) => `<img src="data:image/png;base64,${x}" style="width:766px;height:400px">`).join("")}</body>`); await q.waitForTimeout(300);
  await q.screenshot({ path: path.join(__dirname, "frames.png") }); await q.close(); console.log("frames", fr.join(","));
  // 11: Ctrl+Z / redo
  await S((id) => { const a = window.__t2.useApp.getState(); a.select([id]); a.setTool("pilot"); }, B1.id); await F(0); await p.mouse.move(1200, 200);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(700); console.log("undo", JSON.stringify(await ben()));
  await p.mouse.move(800, 900); await p.waitForTimeout(3000);
  await shot("11_undo", [[1028, 16, "1"], [1060, 16, "2"], [794, 340, "3"]]);
  await p.keyboard.press("Control+Shift+z"); await p.waitForTimeout(700); let B2 = await ben(); if (!B2.clips.length) { await p.keyboard.press("Control+y"); await p.waitForTimeout(700); B2 = await ben(); } console.log("redo", JSON.stringify(B2));
  // 12: a second take later on the timeline: replaces only its own frames
  const at2 = Math.round(end * 0.7); await F(at2); await p.waitForTimeout(600); const q2 = await ben(); const [sx, sy] = await scr(q2.x, q2.y - 380);
  await btn("record"); await p.mouse.move(sx, sy); await p.waitForTimeout(300); await p.keyboard.press("Space"); await p.waitForTimeout(200);
  for (let i = 0; i <= 45; i++) { await p.mouse.move(sx + i * 8, sy); await p.waitForTimeout(42); }
  await p.keyboard.press("Space"); await p.waitForTimeout(1200);
  const B3 = await ben(); console.log("second", JSON.stringify(B3));
  await F(at2 + 20); await p.waitForTimeout(800);
  await shot("12_second", [['.mc-bar.pilot >> nth=0', "1"], ['.mc-bar.pilot >> nth=1', "2"]]);
  // 13: Esc cancels
  await btn("record"); await p.mouse.move(sx, sy); await p.keyboard.press("Space"); await p.waitForTimeout(200);
  for (let i = 0; i <= 15; i++) { await p.mouse.move(sx - i * 8, sy); await p.waitForTimeout(42); }
  await p.keyboard.press("Escape"); await p.waitForTimeout(900); const B4 = await ben(); console.log("esc kept nothing:", JSON.stringify(B4.keys) === JSON.stringify(B3.keys) && B4.clips.length === B3.clips.length);
  await done(); })();
