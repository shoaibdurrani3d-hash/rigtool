// Tutorial 16 pictures: node docs/tutorials/t16/shots.cjs (from tooner2, dev server on :5200)
// Flocks: example 35's five butterflies (leader + 4 followers), then three Bens (Character › Ready-made › Ben three times) walking as a loose flock.
const T = require("../lib.cjs"), fs = require("fs"), path = require("path");
(async () => {
  for (const f of fs.readdirSync(__dirname)) if (f.endsWith(".png")) fs.unlinkSync(path.join(__dirname, f));
  if (fs.existsSync(path.join(__dirname, "shots.json"))) fs.unlinkSync(path.join(__dirname, "shots.json"));
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const screenOf = (name, dy = 0) => S(([nm, d]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, n = Object.values(s.nodes).find((q) => q.name === nm), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [Math.round(r.left + r.width / 2 + (n.t.x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (n.t.y + d - v.cy) * v.zoom)]; }, [name, dy]);
  const bodyAt = (name) => S(async (nm) => { const H = await import("/src/ui/hit.ts"), D = await import("/src/core/doc.ts"); const st = window.__t2.useApp.getState(), s = st.doc.scene, c = Object.values(s.nodes).find((q) => q.name === nm), sub = D.subtree(s, c.id, []);
    const cand = D.drawOrder(s).filter((q) => sub.includes(q.id)).map((q) => ({ q, b: H.worldBox(s, q) })).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0));
    const r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view;
    for (const { b } of cand) { const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, h = H.hitTest(s, x, y, 2); if (h && sub.includes(h)) return [Math.round(r.left + r.width / 2 + (x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (y - v.cy) * v.zoom)]; } return null; }, name);
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const into = async (sel) => { await p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(150); };
  const btn = async (k) => { await into(`.mp [data-mpb="${k}"]`); await p.locator(`.mp [data-mpb="${k}"]`).first().click(); await p.waitForTimeout(200); };
  const sel = async (k, v) => { await into(`.mp select[data-mp="${k}"]`); await p.locator(`.mp select[data-mp="${k}"]`).first().selectOption(v); await p.waitForTimeout(150); };
  const setNum = async (k, v) => { await into(`.mp input[type=number][data-mp="${k}"]`); await p.locator(`.mp input[type=number][data-mp="${k}"]`).first().fill(String(v)); await p.waitForTimeout(100); };
  const check = async (k, on = true) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await into(`.mp input[data-mp="${k}"]`); if ((await l.isChecked()) !== on) await l.click(); await p.waitForTimeout(100); };
  const radio = async (k) => { await into(`.mp input[data-mp="${k}"]`); await p.locator(`.mp input[data-mp="${k}"]`).first().click(); await p.waitForTimeout(100); };
  const hover = async () => { await p.mouse.move(1240, 600); await p.mouse.move(1250, 610, { steps: 3 }); await p.waitForTimeout(300); };      // the flock boxes are drawn when the mouse is over the canvas
  const record = async (pts, f0 = 0, mid = null) => { await F(f0); await btn("record"); await p.mouse.move(pts[0][0], pts[0][1]); await p.waitForTimeout(200); await p.keyboard.press("Space"); await p.waitForTimeout(150);
    for (let i = 0; i < pts.length; i++) { await p.mouse.move(pts[i][0], pts[i][1]); await p.waitForTimeout(42); if (mid && i === mid.at) await mid.fn(); }
    await p.keyboard.press("Space"); await p.waitForTimeout(1500); };
  const winCol = async () => { await p.locator(".ew-tb", { hasText: "Motion Pilot" }).locator(".ew-col").click(); await p.waitForTimeout(400); };      // — collapses the window to its title bar
  const twist = async (n) => { await p.locator(".tl-row.layer", { hasText: n }).first().locator("button.tw").click(); await p.waitForTimeout(300); };
  const rowY = async (txt) => { const bb = await p.locator(".tl-row", { hasText: txt }).first().boundingBox(); return bb ? Math.round(bb.y + bb.height / 2) : -1; };
  const names = [1, 2, 3, 4, 5].map((i) => "Butterfly " + i);
  const info = () => S(async () => { const MC = await import("/src/core/motionClips.ts"), D = await import("/src/core/deform.ts"); const s = window.__t2.useApp.getState().doc.scene;
    return Object.values(s.nodes).filter((n) => !n.parent && n.kind === "group").map((n) => { const tr = s.anim?.tracks[n.id] ?? {}; return [n.name, Object.entries(tr).map(([k, v]) => k + ":" + v.length + "@" + v[0]?.f).join(" "), MC.mclipsOf(s, n.id).map((c) => c.name + "@" + c.at + "-" + MC.mend(c)).join(","), D.ffdLayersOf(s, n.id).map((m) => m.name).join(",")]; }); });
  const strip = async (file, frames, clip, cols = frames.length) => { const pics = []; for (const f of frames) { await F(f); await p.waitForTimeout(900); pics.push((await p.screenshot({ clip })).toString("base64")); }
    const q = await b.newPage(); const rows = Math.ceil(frames.length / cols); await q.setViewportSize({ width: clip.width * cols + 6 * (cols - 1), height: clip.height * rows + 6 * (rows - 1) });
    await q.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(${cols},${clip.width}px);gap:6px">${pics.map((d, i) => `<div style="position:relative"><img src="data:image/png;base64,${d}" style="display:block"><span style="position:absolute;left:8px;top:6px;font:700 20px Arial;color:#3d2463;background:#fff;padding:1px 6px;border-radius:4px">frame ${frames[i]}</span></div>`).join("")}</body>`);
    await q.waitForTimeout(300); await q.screenshot({ path: path.join(__dirname, file + ".png") }); await q.close(); console.log("strip", file); };

  // 1: example 35 in the Animate tab, the Motion Pilot open (Ctrl+M)
  await T.example(p, "pilot"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await S(() => { const s = window.__t2.useApp.getState(); s.select([]); s.setFrame(0); }); await p.waitForTimeout(800);
  await S(() => { const st = window.__t2.useApp.getState(), bs = Object.values(st.doc.scene.nodes).filter((n) => /^Butterfly/.test(n.name)), x0 = Math.min(...bs.map((n) => n.t.x)), y0 = bs.reduce((a, n) => a + n.t.y, 0) / bs.length;
    st.setView({ cx: x0 + (810 - 490) / 1.0, cy: y0 + 110, zoom: 1.0 }); });      // zoomed in on the butterflies (mouse wheel), all of them right of the window
  await p.mouse.move(1250, 600); await p.keyboard.press("Control+m"); await p.waitForTimeout(7000); await p.mouse.move(1260, 560); await p.waitForTimeout(500);
  const B = []; for (const n of names) B.push(await screenOf(n)); console.log("butterflies", JSON.stringify(B));
  await shot("01_open", [['button[data-mode="animate"]', "1"], [".ew-tb >> text=Motion Pilot", "2"], [".mp-who", "3"]]);

  // 2: click the leader, Shift+click the followers
  for (let i = 0; i < 5; i++) { if (i) await p.keyboard.down("Shift"); await p.mouse.click(B[i][0], B[i][1]); if (i) await p.keyboard.up("Shift"); await p.waitForTimeout(250); }
  await p.mouse.move(1250, 600); await shot("02_select", [[B[0][0], B[0][1], "1"], [B[2][0], B[2][1], "2"], [B[4][0], B[4][1], "2"], [".mp-who", "3"]]);

  // 3: Flock Settings › Apply to Selected Objects
  await btn("applyFlock"); await hover(); await into('.mp [data-mpb="applyFlock"]');
  await shot("03_apply", [['.mp [data-mpb="applyFlock"]', "1"], ['.mp [data-mp="leader"]', "2"], [".mp .mp-mem", "3"]]);
  await p.mouse.click(1240, 600); await p.waitForTimeout(300); await hover(); await shot("03b_boxes", [[B[0][0], B[0][1], "1"], [B[3][0], B[3][1], "2"]]);      // nothing selected: the boxes alone
  // 4: Leader Object 🖉: click Butterfly 3 on the canvas
  await p.mouse.click(B[0][0], B[0][1]); await p.waitForTimeout(300);
  await btn("pick"); await p.mouse.click(B[2][0], B[2][1]); await p.waitForTimeout(300); await p.mouse.click(1240, 600); await p.waitForTimeout(300); await hover(); await into('.mp [data-mpb="applyFlock"]');
  await shot("04_leader", [['.mp [data-mpb="pick"]', "1"], [B[2][0], B[2][1], "2"], ['.mp [data-mp="leader"]', "3"]]);
  await p.mouse.click(B[2][0], B[2][1]); await p.waitForTimeout(300); await btn("pick"); await p.mouse.click(B[0][0], B[0][1]); await p.waitForTimeout(300);      // Butterfly 1 leads again
  await p.mouse.click(B[0][0], B[0][1]); await p.waitForTimeout(300);      // and is the one selected
  console.log("leader back", await p.locator('.mp [data-mp="leader"]').innerText());
  // 5: Follow delay type: Random min ~ max, the ✕ on a follower, No flock
  await sel("delay", "random"); await setNum("delayMin", 4); await setNum("delayMax", 12); await hover(); await into('.mp [data-mpb="applyFlock"]');
  await shot("05_delay", [['.mp select[data-mp="delay"]', "1"], ['.mp input[data-mp="delayMin"]', "2"], ['.mp input[data-mp="delayMax"]', "3"], [".mp .mp-mem button", "4"], ['.mp [data-mpb="clearFlock"]', "5"]]);
  await sel("delay", "uniform"); await setNum("delayF", 6);
  // 6: fly like a butterfly: Face Cursor Turn + Smoothness 4, Blend Motion Flap Fast by mouse movement
  await btn("resetTr"); await check("faceOn", true); await radio("faceTurn"); await setNum("smooth", 4);
  await into('.mp input[data-mp="faceTurn"]'); await shot("06a_turn", [['.mp input[data-mp="faceOn"]', "1"], ['.mp input[data-mp="faceTurn"]', "2"], ['.mp input[type=number][data-mp="smooth"]', "3"]]);
  await check("motion", true); await sel("mId", "ffd:flapFast"); await radio("trigMove"); await into('.mp [data-mp="mId"]');
  await shot("06b_flap", [['.mp input[data-mp="motion"]', "4"], ['.mp select[data-mp="mId"]', "5"], ['.mp input[data-mp="trigMove"]', "6"]]);
  { const q = await b.newPage(); await q.setViewportSize({ width: 344, height: 286 }); const A = fs.readFileSync(path.join(__dirname, "06a_turn.png")).toString("base64"), Bf = fs.readFileSync(path.join(__dirname, "06b_flap.png")).toString("base64");      // the two parts of the window in one picture
    await q.setContent(`<body style="margin:0;background:#fff"><div style="width:344px;height:140px;overflow:hidden;position:relative"><img src="data:image/png;base64,${A}" style="position:absolute;left:-76px;top:-430px"></div><div style="width:344px;height:140px;overflow:hidden;position:relative;margin-top:6px"><img src="data:image/png;base64,${Bf}" style="position:absolute;left:-76px;top:-460px"></div></body>`);
    await q.waitForTimeout(300); await q.screenshot({ path: path.join(__dirname, "06_fly.png") }); await q.close(); }
  // 7: a wave on the flock: Move Amplitude Y -1.5 .. 1.5, loop 24
  await check("wm", true); await setNum("wy1", 1.5); await setNum("wy0", -1.5); await setNum("wmLen", 24); await into('.mp input[data-mp="wm"]');
  await shot("07_wave", [['.mp input[data-mp="wm"]', "1"], ['.mp input[data-mp="wy0"]', "2"], ['.mp input[data-mp="wy1"]', "2"], ['.mp input[data-mp="wmLen"]', "3"]]);
  // 8: record the leader
  await p.mouse.click(B[0][0], B[0][1]); await p.waitForTimeout(300);      // only the leader selected: the one you pilot
  const [lx, ly] = B[0], curve = Array.from({ length: 64 }, (_, i) => [lx + i * 5, ly + 20 - Math.sin(i / 8) * 90]);
  await record(curve, 0, { at: 44, fn: async () => { const L = await screenOf("Butterfly 1"), f2 = await screenOf("Butterfly 4"); await shot("08_rec", [[L[0], L[1], "1"], [f2[0], f2[1], "2"], [".mp [data-mp='status']", "3"]], 0); } });
  const tk = await info(); console.log("after take", JSON.stringify(tk));
  // 9: the timeline (window collapsed): the butterflies' key rows + their Puppet Clip rows
  await S(() => { const s = window.__t2.useApp.getState(); window.__t2.useApp.setState({ timeline: true, playing: false }); }); await F(30); await winCol();
  if (await p.locator(".tl-row.layer", { hasText: "Ben" }).first().locator("button.tw").innerText().catch(() => "") === "▾") await twist("Ben");
  const scrollRow = (txt, end) => p.locator(".tl-row", { hasText: txt }).first().evaluate((r, end) => { let e = r.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
    const top = e.getBoundingClientRect().top + 21, rb = r.getBoundingClientRect(); e.scrollTop += end ? rb.bottom - e.getBoundingClientRect().bottom + 2 : rb.top - top; }, end);      // the mouse wheel on the rows
  const body = await p.locator(".t2-timeline .tl-body").boundingBox(), head = await p.screenshot({ clip: { x: 305, y: body.y, width: 1010, height: 20 } });
  await scrollRow("Butterfly 1"); await p.waitForTimeout(400); const a1 = await p.locator(".tl-row.layer", { hasText: "Butterfly 1" }).first().boundingBox();
  const partA = await p.screenshot({ clip: { x: 305, y: a1.y, width: 1010, height: a1.height * 5 } });
  await scrollRow("Sound", true); await p.waitForTimeout(400); const c1 = await p.locator(".tl-row", { hasText: "Puppet Clip · Flap Fast · Butterfly 1" }).first().boundingBox();
  const partB = await p.screenshot({ clip: { x: 305, y: c1.y, width: 1010, height: c1.height * 5 } });
  const rh = Math.round(a1.height), q9 = await b.newPage(); await q9.setViewportSize({ width: 1010, height: 20 + rh * 10 + 8 });
  await q9.setContent(`<body style="margin:0;background:#16191f">${[head, partA, partB].map((d, i) => `<img src="data:image/png;base64,${d.toString("base64")}" style="display:block;${i === 2 ? "margin-top:8px" : ""}">`).join("")}</body>`); await q9.waitForTimeout(300);
  await q9.screenshot({ path: path.join(__dirname, "09_timeline.png") }); await q9.close();
  console.log("09 rows h", rh, "rows B", JSON.stringify((await p.locator(".tl-row").allInnerTexts()).map((r) => r.replace(/\s+/g, " ").slice(0, 50)).slice(-7)));
  // 10: play: frames of the flight
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); window.__t2.useApp.setState({ timeline: false }); }); await p.waitForTimeout(600);      // Select tool: no flock boxes
  const vr = await S(() => { const r = document.querySelector(".t2-viewport").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); console.log("viewport", vr);
  await strip("10_frames", [0, 25, 50, 75, 100, 125], { x: 440, y: 235, width: 860, height: 380 }, 2);

  // 11: three Bens: New, Character › Ready-made › Ben three times, smaller, side by side
  await p.getByRole("button", { name: "New", exact: true }).click(); await p.waitForTimeout(1500);
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(1500); await p.click('[data-cmode="object"]').catch(() => {}); await p.waitForTimeout(500);
  for (let i = 0; i < 3; i++) { await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000); }
  const bens = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return Object.values(s.nodes).filter((n) => !n.parent).map((n) => [n.name, n.id, Math.round(n.t.x), Math.round(n.t.y), n.t.sx]); }); console.log("bens", JSON.stringify(bens));
  await S(() => { const st = window.__t2.useApp.getState(); let s = st.doc.scene; const top = Object.values(s.nodes).filter((n) => !n.parent && n.kind === "group");      // dragged apart and made smaller (the corner handles), as a user would
    top.forEach((n, i) => { s = { ...s, nodes: { ...s.nodes, [n.id]: { ...n, name: i ? "Ben " + (i + 1) : "Ben", t: { ...n.t, x: 380 + i * 300, y: n.t.y + 60, sx: n.t.sx * 0.62, sy: n.t.sy * 0.62 } } } }; }); st.setScene(s, "Move the Bens"); st.select([]); st.setView({ cx: 960, cy: 700, zoom: 0.5 }); });
  await p.waitForTimeout(800);
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1500); await S(() => { window.__t2.useApp.setState({ timeline: true }); window.__t2.useApp.getState().setFrame(0); });
  await p.mouse.move(1250, 600); await p.keyboard.press("Control+m"); await p.waitForTimeout(1500);
  if (!(await p.locator('.mp [data-mpb="resetTr"]').count())) await winCol();      // ▢ expands the window again
  for (const [i, n] of ["Ben", "Ben 2", "Ben 3"].entries()) { const xy = await bodyAt(n); if (i) await p.keyboard.down("Shift"); await p.mouse.click(xy[0], xy[1]); if (i) await p.keyboard.up("Shift"); await p.waitForTimeout(300); }
  console.log("picked", await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }));
  await btn("resetTr"); await btn("resetWave"); await setNum("my", 0); await check("faceOn", true); await radio("faceFlip");
  await sel("mId", "lib:walk"); await check("motion", true); await radio("trigMove");
  await btn("applyFlock"); await sel("delay", "random"); await setNum("delayMin", 4); await setNum("delayMax", 12);
  await p.mouse.click(1250, 250); await p.waitForTimeout(300); await hover(); await into('.mp [data-mpb="applyFlock"]');
  const BB = []; for (const n of ["Ben", "Ben 2", "Ben 3"]) BB.push(await bodyAt(n));
  await shot("11_bens", [[BB[0][0], BB[0][1], "1"], [BB[1][0], BB[1][1], "2"], [BB[2][0], BB[2][1], "2"], ['.mp select[data-mp="delay"]', "3"], ['.mp input[data-mp="delayMax"]', "4"]]);
  // 12: record Ben walking right; the others follow, each starting a little later
  await p.mouse.click(BB[0][0], BB[0][1]); await p.waitForTimeout(300);
  const [gx, gy] = BB[0]; await record(Array.from({ length: 70 }, (_, i) => [gx + i * 6, gy]), 0);
  console.log("bens take", JSON.stringify(await info()));
  await winCol(); await S(() => window.__t2.useApp.getState().select([])); await F(60); await p.waitForTimeout(1000);
  for (const n of ["Ben", "Ben 2", "Ben 3"]) { const t = await p.locator(".tl-row.layer", { hasText: n }).first().locator("button.tw").innerText().catch(() => ""); if (t === "▾") await twist(n); }
  console.log("rows", JSON.stringify((await p.locator(".tl-row").allInnerTexts()).map((r) => r.replace(/\s+/g, " ").slice(0, 50))));
  await shot("12_walk", [[440, await rowY("Ben"), "1"], [440, await rowY("Ben 2"), "2"], [440, await rowY("Ben 3"), "3"]]);
  await done();
})();
