// Tutorial 15 pictures: node docs/tutorials/t15/shots.cjs (from tooner2, dev server on :5200)
// Objects brought to life with Motion Pilot: the car of example 37 (Wave = engine vibration, Prop motions › Rotating tires), a butterfly of
// example 35 (Face Cursor › Turn + Forward Angle, Wave Scale flap, Rotate / Scale by a mouse direction), the bubbles and flame of example 36
// (Move Z = depth + 🧊 3D View, Elastic Pop In on a click, Picture sequence, This object's own animation + 💾).
const T = require("../lib.cjs"), path = require("path");
(async () => {
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const setNum = async (k, v) => { const l = p.locator(`.mp input[type=number][data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.fill(String(v)); await p.waitForTimeout(120); };
  const check = async (k, on = true) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); if ((await l.isChecked()) !== on) await l.click(); await p.waitForTimeout(120); };
  const btn = async (k) => { const l = p.locator(`.mp [data-mpb="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.click(); await p.waitForTimeout(200); };
  const sel = async (k, v) => { const l = p.locator(`.mp select[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.selectOption(v); await p.waitForTimeout(150); };
  const rad = async (k) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.click(); await p.waitForTimeout(120); };
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const top = (sel) => p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "start" }));
  const scrN = (name, dy = 0) => S(([nm, d]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, n = Object.values(s.nodes).find((q) => q.name === nm), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [r.left + r.width / 2 + (n.t.x - v.cx) * v.zoom, r.top + r.height / 2 + (n.t.y + d - v.cy) * v.zoom]; }, [name, dy]);
  const info = (name) => S(async (nm) => { const MC = await import("/src/core/motionClips.ts"); const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === nm), tr = s.anim?.tracks[n.id] ?? {};
    return { id: n.id, x: n.t.x, y: n.t.y, z: n.t.z ?? 0, rot: n.t.rot, sx: n.t.sx, keys: Object.fromEntries(Object.entries(tr).map(([k, v]) => [k, v.length])), clips: MC.mclipsOf(s, n.id).map((c) => ({ name: c.name, at: c.at, end: MC.mend(c) })) }; }, name);
  const selName = (nm) => S((n) => { const s = window.__t2.useApp.getState(); s.select([Object.values(s.doc.scene.nodes).find((q) => q.name === n).id]); }, nm);
  const clickOn = async (nm, dy = 0) => { const [x, y] = await scrN(nm, dy); await p.mouse.click(x, y); await p.waitForTimeout(400); };      // the 🕹 tool on: a click selects
  const record = async (pts, f0, opt = {}) => { await F(f0); await p.waitForTimeout(300); await btn("record"); await p.mouse.move(pts[0][0], pts[0][1]); await p.waitForTimeout(300); await p.keyboard.press("Space"); await p.waitForTimeout(200);
    for (let i = 0; i < pts.length; i++) { await p.mouse.move(pts[i][0], pts[i][1]); if (i === opt.click) { await p.mouse.down(); await p.mouse.up(); } await p.waitForTimeout(42); if (opt.at === i) await opt.fn(); }
    await p.keyboard.press("Space"); await p.waitForTimeout(1200); };
  const dock = async () => { if (!(await p.locator(".ew-win:has(.mp) .ew-tb").count())) return; const tb = await p.locator(".ew-win:has(.mp) .ew-tb").first().boundingBox(); if (!tb || tb.x > 1000) return; await p.mouse.move(tb.x + 90, tb.y + tb.height / 2); await p.mouse.down(); await p.mouse.move(700, tb.y + 10, { steps: 6 }); await p.mouse.move(1380, 119, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(700); };
  const openPilot = async () => { await p.mouse.move(900, 400); await p.keyboard.press("Control+m"); await p.waitForTimeout(1200); await dock(); await p.mouse.move(800, 990); await p.waitForTimeout(2500); };
  const strip = async (file, clip, list, cols = list.length) => { const pics = []; for (const f of list) { await F(f); await p.waitForTimeout(900); pics.push((await p.screenshot({ clip })).toString("base64")); }
    const q = await b.newPage(); const rows = Math.ceil(list.length / cols); await q.setViewportSize({ width: clip.width * cols + 10 * (cols - 1), height: clip.height * rows + 10 * (rows - 1) });
    await q.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(${cols},${clip.width}px);gap:10px">${pics.map((x) => `<img src="data:image/png;base64,${x}" style="width:${clip.width}px;height:${clip.height}px">`).join("")}</body>`); await q.waitForTimeout(300);
    await q.screenshot({ path: path.join(__dirname, file) }); await q.close(); };

  // ================= A · the car (example 37) =================
  await T.example(p, "pilot3"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  if (!(await S(() => window.__t2.useApp.getState().timeline))) { await p.click('button:has-text("Timeline")'); await p.waitForTimeout(800); }
  await F(0); await selName("Car"); await openPilot();
  await sel("prof", ""); await btn("resetTr"); await btn("resetWave"); await btn("mclear");
  await setNum("mx", 1); await setNum("my", 0); await check("faceOn", true); await rad("faceFlip");
  // 1: Wave › Move Amplitude Y -0.4 … 0.4 (🔒), Tween Linear, Loop 3 = the engine
  await check("wm", true); await setNum("wy1", 0.4); await sel("wmTween", "linear"); await setNum("wmLen", 3);
  await top('.mp [data-mpsec="wave"]');
  await shot("01_wave", [['.mp input[data-mp="wm"]', "1"], ['.mp input[type=number][data-mp="wy0"]', "2"], ['.mp input[type=number][data-mp="wy1"]', "3"], ['.mp [data-mp="wyL"]', "4"], ['.mp select[data-mp="wmTween"]', "5"], ['.mp input[type=number][data-mp="wmLen"]', "6"], ['.mp input[data-mp="wr"]', "7"], ['.mp input[data-mp="ws"]', "8"]]);
  // 2: Motion › Prop motions › Rotating tires, Use Mouse Movement, Speed 3
  await check("motion", true); await sel("mId", "anim:pm_tires"); await rad("trigMove"); await setNum("mSpeed", 3);
  await top('.mp [data-mpsec="motion"]');
  console.log("motion groups", JSON.stringify(await p.locator('.mp select[data-mp="mId"] optgroup').evaluateAll((els) => els.map((e) => e.label + ": " + [...e.children].map((o) => o.textContent).slice(0, 4).join(" / ")))));
  await shot("02_tires", [['.mp input[data-mp="motion"]', "1"], ['.mp select[data-mp="mId"]', "2"], ['.mp input[data-mp="trigMove"]', "3"]]);
  // 3: record the car driving in from the left, a stop, a little back (played back: car_frames.png)
  const [cx, cy] = await scrN("Car", -150), path1 = [...Array.from({ length: 50 }, (_, i) => [cx + i * 9, cy]), ...Array.from({ length: 22 }, () => [cx + 49 * 9, cy]), ...Array.from({ length: 45 }, (_, i) => [cx + 49 * 9 - i * 5, cy])];
  await record(path1, 0);
  const car = await info("Car"); console.log("car take", JSON.stringify(car));
  // 4: the timeline: the Car's rows + its Puppet Clip
  const endC = car.clips[0]?.end ?? 100; await F(Math.round(endC * 0.35)); await p.waitForTimeout(800);
  await p.locator(".tl-row.layer", { hasText: "Car" }).first().locator("button.tw").click(); await p.waitForTimeout(800);
  console.log("rows", JSON.stringify(await p.locator(".tl-row").allInnerTexts()));
  await shot("04_car_tl", [['.mc-bar.pilot', "1"], ['.tl-row:has-text("Position X")', "2"], ['.tl-row:has-text("Position Y")', "3"], ['.tl-row:has-text("Scale X")', "4"]]);
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); }); await strip("car_frames.png", { x: 376, y: 400, width: 868, height: 200 }, [4, Math.round(endC * 0.3), Math.round(endC * 0.55), endC - 2], 2);

  // ================= B · a butterfly (example 35) =================
  await T.example(p, "pilot"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await F(0); await selName("Butterfly 1"); await openPilot();
  await sel("prof", ""); await btn("resetTr"); await btn("resetWave"); await btn("mclear"); if (await p.locator('.mp [data-mpb="clearFlock"]').count()) await btn("clearFlock");
  // 5: Face Cursor › Turn + Smoothness + Set Forward Angle (drawn pointing up = 0°)
  await setNum("mx", 1); await setNum("my", 1); await check("faceOn", true); await rad("faceTurn"); await setNum("smooth", 4);
  await btn("fwd"); await p.locator('.mp [data-mpfwd="0"]').click(); await p.waitForTimeout(300);
  await top('.mp [data-mpsec="tr"]'); await p.locator('.mp [data-mppop="fwd"]').scrollIntoViewIfNeeded();
  await shot("05_turn", [['.mp input[data-mp="faceTurn"]', "1"], ['.mp input[type=number][data-mp="smooth"]', "2"], ['.mp [data-mpb="fwd"]', "3"], ['.mp [data-mp="fwdDial"]', "4"], ['.mp [data-mpfwd="0"]', "5"]]);
  await btn("fwdclose");
  // 6: Wave › Scale Amplitude W 100 … 55 (Lock Ratio off) = wings flapping, Use Mouse Movement; record loops
  await check("ws", true); await check("wsLock", false); await setNum("wsw0", 100); await setNum("wsw1", 55); await setNum("wsh0", 100); await setNum("wsh1", 100); await sel("wsTween", "linear"); await setNum("wsLen", 4);
  await check("wMouse", true); await setNum("wSpeed", 5);
  const [bx, by] = await scrN("Butterfly 1"); const loop = Array.from({ length: 64 }, (_, i) => { const a = (i / 64) * Math.PI * 4; return [bx + 40 + i * 4 + Math.sin(a) * 90, by + 90 - Math.cos(a) * 90]; });
  await record(loop, 0);
  const bf = await info("Butterfly 1"); console.log("butterfly take", JSON.stringify(bf));
  const bfEnd = await S((id) => Math.max(...Object.values(window.__t2.useApp.getState().doc.scene.anim.tracks[id]).map((k) => k[k.length - 1].f)), bf.id); console.log("bf end", bfEnd);
  await F(Math.round(bfEnd * 0.4)); await p.waitForTimeout(900);
  { const [x, y] = await scrN("Butterfly 1"); await shot("07_fly", [[x, y, "1"], [bx + 40, by + 5, "2"]]); }
  await F(0); await selName("Butterfly 1");
  // 7: Rotate R on X + Scale W on -Y (Uniform) on Butterfly 4, seen in Preview
  await clickOn("Butterfly 4"); await btn("resetTr"); await btn("resetWave"); await check("move", false); await check("rot", true); await setNum("rr", 3); await sel("rrAx", "x");
  await check("scale", true); await setNum("sw", 2); await sel("swAx", "-y"); await check("uni", true);
  await top('.mp [data-mpsec="tr"]');
  const [b4x, b4y] = await scrN("Butterfly 4"); await btn("preview"); await p.mouse.move(b4x, b4y); await p.waitForTimeout(300); await p.keyboard.press("Space"); await p.waitForTimeout(200);
  for (let i = 0; i < 30; i++) { await p.mouse.move(b4x + i * 5, b4y - i * 4); await p.waitForTimeout(42); }
  { const [x, y] = await scrN("Butterfly 4"); await shot("08_rotscale", [['.mp input[type=number][data-mp="rr"]', "1"], ['.mp select[data-mp="rrAx"]', "2"], ['.mp input[type=number][data-mp="sw"]', "3"], ['.mp select[data-mp="swAx"]', "4"], [x, y, "5"]], 200); }
  await p.keyboard.press("Space"); await p.waitForTimeout(900);
  // ================= C · bubbles and a flame (example 36) =================
  await T.example(p, "pilot2"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await F(0); await selName("Bubble 1"); await openPilot();
  await sel("prof", ""); await btn("resetTr"); await btn("resetWave"); await btn("mclear"); if (await p.locator('.mp [data-mpb="clearFlock"]').count()) await btn("clearFlock");
  // 9: Move Z = depth on Bubble 2 (drawn behind Bubbles 1 and 3): mouse down = nearer -> in front of them and bigger; 🧊 3D View › Objects (Z)
  await F(110); await selName("Bubble 2"); await p.waitForTimeout(400); await btn("resetTr"); await btn("resetWave"); await btn("mclear");
  await setNum("mx", 0); await setNum("my", 0); await setNum("mz", 1.5); await sel("mzAx", "-y"); await top('.mp [data-mpsec="tr"]');
  const [d0x, d0y] = await scrN("Bubble 2"); await record(Array.from({ length: 36 }, (_, i) => [d0x, d0y + i * 6]), 110);
  const b2 = await info("Bubble 2"); console.log("bubble 2 Z take", JSON.stringify(b2));
  const b2End = await S((id) => { const tr = window.__t2.useApp.getState().doc.scene.anim.tracks[id]["t.z"]; return tr[tr.length - 1].f; }, b2.id); console.log("b2 end", b2End);
  await F(b2End); await p.waitForTimeout(600); await p.keyboard.press("Alt+v"); await p.waitForTimeout(1200);
  const b1id = (await info("Bubble 1")).id, b3id = (await info("Bubble 3")).id;
  { const [x, y] = await scrN("Bubble 2"); await shot("09_depth", [['.mp input[type=number][data-mp="mz"]', "1"], ['.mp select[data-mp="mzAx"]', "2"], [x, y, "3"], ["[data-v3zview]", "4"], [`[data-v3zdot="${b2.id}"]`, "5"], [`[data-v3zdot="${b1id}"]`, "6"]], 400); }
  await S(async () => (await import("/src/ui/editorWindows.tsx")).wm.close("v3d")); await p.waitForTimeout(300);
  await F(0); await selName("Bubble 1"); await p.waitForTimeout(400); await btn("resetTr"); await setNum("mz", 0);
  // 10: Elastic motions › Pop In on Use Mouse Click › Click to play
  await check("motion", true); await sel("mId", "anim:el_pop"); await rad("trigClick"); await rad("clickPlay");
  await top('.mp [data-mpsec="motion"]');
  const [u1x, u1y] = await scrN("Bubble 1");
  await record(Array.from({ length: 40 }, (_, i) => [u1x + i * 3, u1y - i * 2]), 90, { click: 6 });
  const u1 = await info("Bubble 1"); console.log("bubble take", JSON.stringify(u1));
  { const pop = u1.clips.find((c) => /Pop In/.test(c.name)); let fm = pop.at, sm = 9;
    for (let f = pop.at; f < pop.end; f++) { await F(f); const q = await info("Bubble 1"); if (q.sx < sm) { sm = q.sx; fm = f; } } console.log("pop smallest at", fm, sm);
    let f0 = fm; for (let f = fm; f > pop.at; f--) { await F(f); if ((await info("Bubble 1")).sx >= u1.sx * 0.999 || f === pop.at + 1) { f0 = f; break; } } console.log("pop starts", f0);
    await F(fm); await p.waitForTimeout(700); const [x, y] = await scrN("Bubble 1");
    await S(() => window.__t2.useApp.getState().select([])); await strip("pop_frames.png", { x: Math.round(x) - 90, y: Math.round(y) - 60, width: 180, height: 160 }, [f0, fm, fm + 3, fm + 6, fm + 10, fm + 16]); }
  // 11: the flame: Picture sequence by mouse movement
  await F(0); await selName("Flame (4 pictures)"); await p.waitForTimeout(400); await btn("resetTr"); await btn("mclear"); await setNum("mx", 1); await setNum("my", 0);
  await check("motion", true); await sel("mId", "seq:seq"); await rad("trigMove"); await setNum("mSpeed", 3);
  await top('.mp [data-mpsec="motion"]');
  const [fx, fy] = await scrN("Flame (4 pictures)", 0); const fr = await S(() => { const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === "Flame (4 pictures)"); return n.t; }); console.log("flame t", JSON.stringify(fr), fx, fy);
  const flameAt = await S(async () => { const H = await import("/src/ui/hit.ts"), D = await import("/src/core/doc.ts"); const st = window.__t2.useApp.getState(), s = st.doc.scene, g = Object.values(s.nodes).find((q) => q.name === "Flame (4 pictures)"), sub = D.subtree(s, g.id, []);
    const bs = D.drawOrder(s).filter((q) => sub.includes(q.id) && q.kind === "shape").map((q) => H.worldBox(s, q)); const x0 = Math.min(...bs.map((q) => q.x0)), x1 = Math.max(...bs.map((q) => q.x1)), y0 = Math.min(...bs.map((q) => q.y0)), y1 = Math.max(...bs.map((q) => q.y1)), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view;
    return [r.left + r.width / 2 + ((x0 + x1) / 2 - v.cx) * v.zoom, r.top + r.height / 2 + ((y0 + y1) / 2 - v.cy) * v.zoom]; });
  console.log("flame screen", JSON.stringify(flameAt));
  await record(Array.from({ length: 50 }, (_, i) => [flameAt[0] + Math.sin(i / 8) * 120, flameAt[1]]), 0, { at: 30, fn: async () => { await shot("11_flame", [['.mp select[data-mp="mId"]', "1"], ['.mp input[data-mp="trigMove"]', "2"], [flameAt[0], flameAt[1], "3"]], 0); } });
  const fl = await info("Flame (4 pictures)"); console.log("flame take", JSON.stringify(fl));
  // 12: This object's own animation + 💾 (Bubble 4 has keys of its own from the example's take)
  await selName("Bubble 4"); await p.waitForTimeout(500); await btn("mclear"); await check("motion", true);
  console.log("bubble 2 list", JSON.stringify(await p.locator('.mp select[data-mp="mId"] optgroup').evaluateAll((els) => els.map((e) => e.label))));
  await sel("mId", "own:own"); await top('.mp [data-mpsec="motion"]');
  await btn("msave"); await p.waitForTimeout(800);
  console.log("after save", JSON.stringify(await p.locator('.mp select[data-mp="mId"] option:checked').innerText()), JSON.stringify(await p.locator('.mp select[data-mp="mId"] optgroup').evaluateAll((els) => els.map((e) => e.label))));
  await shot("12b_saved", [['.mp select[data-mp="mId"]', "1"], ['.mp [data-mpb="msave"]', "2"], [1290, 966, "3"]]);
  await S(async () => { const PS = await import("/src/ui/presetStore.ts"); for (const q of PS.presetsOf("oanim")) await PS.deletePreset("oanim", q.id); });      // leave no saved animation behind
  await done(); })();
