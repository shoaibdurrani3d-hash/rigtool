// Tutorial 18 pictures: node docs/tutorials/t18/shots.cjs (from tooner2, dev server on :5200)
// Puppet Profiles: the list + its note, the 📚 tiles, three tiles dragged onto example 37's car, a take, 💾 "My car", picked again, 🗑;
// then examples 35 and 36 for "which profile suits which object".
const T = require("../lib.cjs"), fs = require("fs"), path = require("path");
(async () => {
  for (const f of fs.readdirSync(__dirname)) if (f.endsWith(".png") || f === "shots.json") fs.unlinkSync(path.join(__dirname, f));
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const screenOf = (name, dy = 0) => S(([nm, d]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, n = Object.values(s.nodes).find((q) => q.name === nm), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [Math.round(r.left + r.width / 2 + (n.t.x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (n.t.y + d - v.cy) * v.zoom)]; }, [name, dy]);
  const bodyAt = (name) => S(async (nm) => { const H = await import("/src/ui/hit.ts"), D = await import("/src/core/doc.ts"); const st = window.__t2.useApp.getState(), s = st.doc.scene, c = Object.values(s.nodes).find((q) => q.name === nm), sub = D.subtree(s, c.id, []);
    const cand = D.drawOrder(s).filter((q) => sub.includes(q.id)).map((q) => ({ q, b: H.worldBox(s, q) })).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0));
    const r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view;
    for (const { b } of cand) { const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, h = H.hitTest(s, x, y, 2); if (h && sub.includes(h)) return [Math.round(r.left + r.width / 2 + (x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (y - v.cy) * v.zoom)]; } return null; }, name);
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const into = async (sel) => { await p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(150); };
  const btn = async (k) => { await into(`.mp [data-mpb="${k}"]`); await p.locator(`.mp [data-mpb="${k}"]`).first().click(); await p.waitForTimeout(250); };
  const sel = async (k, v) => { await into(`.mp select[data-mp="${k}"]`); await p.locator(`.mp select[data-mp="${k}"]`).first().selectOption(v); await p.waitForTimeout(250); };
  const setNum = async (k, v) => { await into(`.mp input[type=number][data-mp="${k}"]`); await p.locator(`.mp input[type=number][data-mp="${k}"]`).first().fill(String(v)); await p.waitForTimeout(150); };
  const winCol = async () => { await p.locator(".ew-tb", { hasText: "Motion Pilot" }).locator(".ew-col").click(); await p.waitForTimeout(400); };
  const O = () => S(async () => (await import("/src/ui/motionPilot.tsx")).useMP.getState().o);
  const tileBox = async (id) => { const t = p.locator(`.mp-tile[data-mpprof="${id}"]`); await t.evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(200); return t.boundingBox(); };
  const dragTile = async (id, to, midShot) => { const bb = await tileBox(id); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 40, bb.y + 30, { steps: 4 }); await p.mouse.move(to[0], to[1], { steps: 12 }); await p.waitForTimeout(300);
    if (midShot) await midShot(bb); const ghost = await p.locator(".t2-dragghost").innerText().catch(() => ""); await p.mouse.up(); await p.waitForTimeout(500); return ghost; };
  const comp = async (file, parts, gap = 6) => { const W = Math.max(...parts.map((q) => q.c[2] - q.c[0])), H = parts.reduce((a, q) => a + q.c[3] - q.c[1], 0) + gap * (parts.length - 1); const pg = await b.newPage(); await pg.setViewportSize({ width: W, height: H });
    await pg.setContent(`<body style="margin:0;background:#fff">${parts.map((q, i) => `<div style="width:${q.c[2] - q.c[0]}px;height:${q.c[3] - q.c[1]}px;overflow:hidden;position:relative;${i ? `margin-top:${gap}px` : ""}"><img src="data:image/png;base64,${fs.readFileSync(path.join(__dirname, q.f + ".png")).toString("base64")}" style="position:absolute;left:${-q.c[0]}px;top:${-q.c[1]}px"></div>`).join("")}</body>`);
    await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(__dirname, file + ".png") }); await pg.close(); console.log("comp", file, W, H); };

  // 1: example 37, the car selected, Motion Pilot open: the Puppet Profile row
  await T.example(p, "pilot3"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200); await F(0);
  await S(() => { const st = window.__t2.useApp.getState(); st.setView({ cx: 599, cy: 760, zoom: 0.62 }); }); await p.waitForTimeout(500);
  let car = await screenOf("Car", -150); console.log("car", car);
  await p.mouse.click(car[0], car[1]); await p.waitForTimeout(300); console.log("sel", await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }));
  await p.keyboard.press("Control+m"); await p.waitForTimeout(6000); await p.mouse.move(1250, 250); await p.waitForTimeout(300);
  await btn("resetTr"); await btn("resetWave"); await btn("mclear"); await into(".mp-who");
  await shot("01_open", [[".mp-who", "1"], ['.mp select[data-mp="prof"]', "2"], ['.mp [data-mpb="lib"]', "3"], ['.mp [data-mpb="save"]', "4"]]);
  // 2: pick a profile from the list: its note under the list
  await sel("prof", "follow_flip"); await into(".mp-who");
  await shot("02_note", [['.mp select[data-mp="prof"]', "1"], ['.mp [data-mp="profnote"]', "2"], ['.mp input[data-mp="faceFlip"]', "3"]]);
  const groups = await p.locator('.mp select[data-mp="prof"] optgroup').evaluateAll((els) => els.map((e) => e.label + ": " + [...e.children].map((o) => o.textContent).join(", ")));
  console.log("groups\n" + groups.join("\n"));
  await sel("prof", ""); await btn("resetTr");
  // 3: 📚 the library of tiles
  await btn("lib"); await p.waitForTimeout(500); await p.locator(".mp-lib .mp-ph").evaluate((e) => e.scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  const libBox = await p.locator(".mp-lib").boundingBox(); console.log("lib", JSON.stringify(libBox));
  await shot("03_lib", [[".mp-lib .mp-sub >> text=1. Transform", "1"], [".mp-lib .mp-sub >> text=2. Wave", "2"], ['.mp-tile[data-mpprof="follow_flip"]', "3"]]);
  await p.locator(".mp-lib .mp-sub", { hasText: "3. Motion" }).evaluate((e) => e.scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  await shot("03b_lib", [[".mp-lib .mp-sub >> text=3. Motion", "1"], [".mp-lib .mp-sub >> text=4. Flock", "2"], ['.mp-tile[data-mpprof="m_tires"]', "3"]]);
  // 4: drag Y-axis Vibration onto the car
  car = await screenOf("Car", -150);
  const g1 = await dragTile("y_vibration", car, async (bb) => { await shot("04_drag", [[bb.x + bb.width / 2, bb.y + bb.height / 2, "1"], [car[0] + 40, car[1] - 40, "2"]], 0); }); console.log("ghost", g1.replace(/\s+/g, " "));
  // 5: Rotating tires and Follow_Flip too: three sections set
  await dragTile("m_tires", car); await dragTile("follow_flip", car); await btn("libclose"); await setNum("my", 0);
  const o = await O(); console.log("o", JSON.stringify({ face: o.face, faceOn: o.faceOn, wm: o.wm, wy0: o.wy0, wy1: o.wy1, wmLen: o.wmLen, motion: o.motion, mId: o.mId, my: o.my }));
  await into('.mp input[data-mp="faceOn"]'); await shot("05a"); const f1 = await S(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); return [q('.mp input[data-mp="my"]').y, q('.mp input[data-mp="faceOn"]').y, q('.mp input[data-mp="faceFlip"]').y]; });
  await into('.mp input[data-mp="wm"]'); await shot("05b"); const f2 = await S(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); return [q('.mp input[data-mp="wm"]').y, q('.mp input[data-mp="wy0"]').y, q('.mp input[data-mp="wmLen"]').y]; });
  await into('.mp select[data-mp="mId"]'); await shot("05c"); const f3 = await S(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); return [q('.mp input[data-mp="motion"]').y, q('.mp select[data-mp="mId"]').y, q('.mp input[data-mp="trigMove"]').y]; });
  console.log("ys", JSON.stringify([f1, f2, f3]));
  const P1 = [76, Math.round(f1[1] - 14), 420, Math.round(f1[2] + 16)], P2 = [76, Math.round(f2[0] - 14), 420, Math.round(f2[2] + 16)], P3 = [76, Math.round(f3[0] - 14), 420, Math.round(f3[2] + 16)];
  await comp("05_three", [{ f: "05a", c: P1 }, { f: "05b", c: P2 }, { f: "05c", c: P3 }]);
  const h1 = P1[3] - P1[1], h2 = P2[3] - P2[1]; console.log("05 marks", JSON.stringify([[104 - 76, f1[1] - P1[1] + 7], [124 - 76, f1[2] - P1[1] + 7], [104 - 76, h1 + 6 + f2[0] - P2[1] + 7], [188 - 76, h1 + 6 + f2[1] - P2[1] + 10], [281 - 76, h1 + 6 + f2[2] - P2[1] + 10], [104 - 76, h1 + h2 + 12 + f3[0] - P3[1] + 7], [223 - 76, h1 + h2 + 12 + f3[1] - P3[1] + 10], [104 - 76, h1 + h2 + 12 + f3[2] - P3[1] + 7]]));
  // 6: record: drive right, stop, drive back (Follow_Flip turns it round)
  car = await screenOf("Car", -150); await F(0); await btn("record"); await p.mouse.move(car[0], car[1]); await p.waitForTimeout(200); await p.keyboard.press("Space"); await p.waitForTimeout(150);
  const drive = [...Array.from({ length: 40 }, (_, i) => [car[0] + i * 10, car[1]]), ...Array.from({ length: 12 }, () => [car[0] + 390, car[1]]), ...Array.from({ length: 30 }, (_, i) => [car[0] + 390 - i * 10, car[1]])];
  for (let i = 0; i < drive.length; i++) { await p.mouse.move(drive[i][0], drive[i][1]); await p.waitForTimeout(42); }
  const cr = await screenOf("Car", -150); await shot("06_rec", [[cr[0], cr[1] - 110, "1"], [".mp [data-mp='status']", "2"]], 0);
  await p.keyboard.press("Space"); await p.waitForTimeout(1500);
  const take = await S(async () => { const MC = await import("/src/core/motionClips.ts"); const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === "Car"); return { keys: Object.entries(s.anim.tracks[n.id] ?? {}).map(([k, v]) => k + ":" + v.length), clips: MC.mclipsOf(s, n.id).map((c) => c.name + "@" + c.at + "-" + MC.mend(c)) }; }); console.log("take", JSON.stringify(take));
  // 7: the timeline
  await winCol(); await S(() => window.__t2.useApp.setState({ timeline: true, playing: false })); await F(30); await p.waitForTimeout(400);
  const crow = p.locator(".tl-row.layer", { hasText: "Car" }).first(); if ((await crow.locator("button.tw").innerText()) !== "▾") await crow.locator("button.tw").click(); await p.waitForTimeout(500);
  await crow.evaluate((r) => { let e = r.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; if (e) e.scrollTop += r.getBoundingClientRect().top - e.getBoundingClientRect().top - 22; }); await p.waitForTimeout(400);
  console.log("rows", JSON.stringify((await p.locator(".tl-row").allInnerTexts()).map((r) => r.replace(/\s+/g, " ").slice(0, 40))));
  const ry = async (t) => { const bb = await p.locator(".tl-row", { hasText: t }).first().boundingBox().catch(() => null); return bb ? Math.round(bb.y + bb.height / 2) : 0; };
  await shot("07_timeline", [[490, await ry("🎥 Motion"), "1"], [490, await ry("Position X"), "2"], [490, await ry("Position Y"), "3"], [490, await ry("Scale X"), "4"]]);
  await winCol();
  // 8: 💾 save the whole panel as "My car"
  await btn("save"); await p.locator(".mp .mp-name").fill("My car"); await p.waitForTimeout(200); await into(".mp-who");
  await shot("08_save", [['.mp [data-mpb="save"]', "1"], [".mp .mp-name", "2"]]);
  await p.locator(".mp .mp-name").press("Enter"); await p.waitForTimeout(700);
  // 9: reuse: clear the panel, then 📚 › User Created › ★ My car brings it all back
  await sel("prof", ""); await btn("resetTr"); await btn("resetWave"); await btn("mclear");
  await btn("lib"); await p.waitForTimeout(400); const ut = p.locator(".mp-lib .mp-tile", { hasText: "My car" }).first(); await ut.evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot("09a_mine", [[".mp-lib .mp-sub >> text=User Created", "1"], [".mp-lib .mp-tile >> text=My car", "2"]]);
  await ut.click(); await p.waitForTimeout(500); await btn("libclose"); await into(".mp-who");
  const o2 = await O(); console.log("restored", JSON.stringify({ face: o2.face, faceOn: o2.faceOn, wm: o2.wm, wy1: o2.wy1, motion: o2.motion, mId: o2.mId }));
  await shot("09b_back", [['.mp select[data-mp="prof"]', "3"], ['.mp [data-mpb="delprof"]', "4"], ['.mp input[data-mp="faceFlip"]', "5"]]);
  { const a = await p.locator(".mp-lib").count(); console.log("lib open?", a); }
  // 10: frames of the drive (Select tool, nothing selected)
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); window.__t2.useApp.setState({ timeline: false }); }); await p.waitForTimeout(600);
  const pics = [], frames = [0, 30, 60, 90, 120, 150], c0 = await screenOf("Car", -150), clip = { x: 420, y: Math.round(c0[1] - 140), width: 890, height: 300 };
  for (const f of frames) { await F(f); await p.waitForTimeout(800); pics.push((await p.screenshot({ clip })).toString("base64")); }
  { const q = await b.newPage(); await q.setViewportSize({ width: clip.width * 2 + 6, height: clip.height * 3 + 12 });
    await q.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(2,${clip.width}px);gap:6px">${pics.map((d, i) => `<div style="position:relative"><img src="data:image/png;base64,${d}" style="display:block"><span style="position:absolute;left:8px;top:6px;font:700 22px Arial;color:#3d2463;background:#fff;padding:1px 6px;border-radius:4px">frame ${frames[i]}</span></div>`).join("")}</body>`);
    await q.waitForTimeout(300); await q.screenshot({ path: path.join(__dirname, "10_frames.png") }); await q.close(); }
  // 11: which profile for which object: examples 35 and 36
  await T.example(p, "pilot"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200); await F(60); await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setView({ cx: 780, cy: 520, zoom: 0.62 }); }); await p.waitForTimeout(1500);
  await shot("11a_ex35"); const e35 = { ben: await bodyAt("Ben"), bf: await screenOf("Butterfly 2") };
  await T.example(p, "pilot2"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200); await F(60); await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setView({ cx: 960, cy: 640, zoom: 0.7 }); }); await p.waitForTimeout(1500);
  await shot("11b_ex36"); const e36 = { bub: await screenOf("Bubble 3"), jel: await bodyAt("Jellyfish"), fl: await bodyAt("Flame (4 pictures)") };
  console.log("e35", JSON.stringify(e35), "e36", JSON.stringify(e36));
  await comp("11_where", [{ f: "11a_ex35", c: [420, 190, 1310, 655] }, { f: "11b_ex36", c: [420, 190, 1310, 655] }]);
  console.log("11 marks", JSON.stringify([[e35.ben[0] - 420, e35.ben[1] - 190], [e35.bf[0] - 420, e35.bf[1] - 190], [e36.bub[0] - 420, e36.bub[1] - 190 + 471], [e36.jel[0] - 420, e36.jel[1] - 190 + 471], [e36.fl[0] - 420, e36.fl[1] - 190 + 471]]));
  await done();
})();
