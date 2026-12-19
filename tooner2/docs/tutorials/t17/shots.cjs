// Tutorial 17 pictures: node docs/tutorials/t17/shots.cjs (from tooner2, dev server on :5200)
// Paths: example 36's jellyfish - a take with Move on, its Position keys › Convert to Path, the path reshaped with ◇ Edit points / the Pen,
// Path Properties (Progression, Drag mode, Follow Path, Offset), then a second take on the path (Path Offset keys).
const T = require("../lib.cjs"), fs = require("fs"), path = require("path");
(async () => {
  for (const f of fs.readdirSync(__dirname)) if (f.endsWith(".png") || f === "shots.json") fs.unlinkSync(path.join(__dirname, f));
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const screenOf = (name, dy = 0) => S(([nm, d]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, n = Object.values(s.nodes).find((q) => q.name === nm), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [Math.round(r.left + r.width / 2 + (n.t.x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (n.t.y + d - v.cy) * v.zoom)]; }, [name, dy]);
  const w2s = (x, y) => S(([x, y]) => { const st = window.__t2.useApp.getState(), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [Math.round(r.left + r.width / 2 + (x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (y - v.cy) * v.zoom)]; }, [x, y]);
  const bodyAt = (name) => S(async (nm) => { const H = await import("/src/ui/hit.ts"), D = await import("/src/core/doc.ts"); const st = window.__t2.useApp.getState(), s = st.doc.scene, c = Object.values(s.nodes).find((q) => q.name === nm), sub = D.subtree(s, c.id, []);
    const cand = D.drawOrder(s).filter((q) => sub.includes(q.id)).map((q) => ({ q, b: H.worldBox(s, q) })).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0));
    const r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view;
    for (const { b } of cand) { const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, h = H.hitTest(s, x, y, 2); if (h && sub.includes(h)) return [Math.round(r.left + r.width / 2 + (x - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (y - v.cy) * v.zoom)]; } return null; }, name);
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const into = async (sel) => { await p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(150); };
  const btn = async (k) => { await into(`.mp [data-mpb="${k}"]`); await p.locator(`.mp [data-mpb="${k}"]`).first().click(); await p.waitForTimeout(250); };
  const sel = async (k, v) => { await into(`.mp select[data-mp="${k}"]`); await p.locator(`.mp select[data-mp="${k}"]`).first().selectOption(v); await p.waitForTimeout(200); };
  const setNum = async (k, v) => { await into(`.mp input[type=number][data-mp="${k}"]`); await p.locator(`.mp input[type=number][data-mp="${k}"]`).first().fill(String(v)); await p.waitForTimeout(150); };
  const check = async (k, on = true) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await into(`.mp input[data-mp="${k}"]`); if ((await l.isChecked()) !== on) await l.click(); await p.waitForTimeout(150); };
  const record = async (pts, f0 = 0) => { await F(f0); await btn("record"); await p.mouse.move(pts[0][0], pts[0][1]); await p.waitForTimeout(200); await p.keyboard.press("Space"); await p.waitForTimeout(150);
    for (const q of pts) { await p.mouse.move(q[0], q[1]); await p.waitForTimeout(42); } await p.keyboard.press("Space"); await p.waitForTimeout(1500); };
  const winCol = async () => { await p.locator(".ew-tb", { hasText: "Motion Pilot" }).locator(".ew-col").click(); await p.waitForTimeout(400); };
  const J = () => S(async () => { const TP = await import("/src/core/takePath.ts"); const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === "Jellyfish"), m = TP.pathModOf(s, n.id);
    return { x: Math.round(n.t.x), y: Math.round(n.t.y), rot: Math.round(n.t.rot), keys: Object.keys(s.anim?.tracks[n.id] ?? {}), path: m ? s.nodes[m.p.path]?.name : null, mp: m ? m.p : null, mkeys: m ? Object.entries(s.anim?.tracks["mod:" + m.id] ?? {}).map(([k, v]) => k + ":" + v.length) : null }; });
  const pathPts = () => S(() => { const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => /^Jellyfish path/.test(q.name)); return n ? { name: n.name, t: n.t, shape: JSON.stringify(n.shape ?? n.path ?? n.d ?? null).slice(0, 600) } : null; });

  // 1: example 36, the jellyfish selected, Motion Pilot: it already rides a path -> Detach From Path, delete the old path
  await T.example(p, "pilot2"); await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await F(0); await p.waitForTimeout(400);
  await S(() => { const st = window.__t2.useApp.getState(), n = Object.values(st.doc.scene.nodes).find((q) => q.name === "Jellyfish"); st.setView({ cx: n.t.x - (1150 - 810) / 0.75, cy: n.t.y - (570 - 383) / 0.75, zoom: 0.75 }); });      // zoomed in (mouse wheel)
  let jx = await bodyAt("Jellyfish"); await p.mouse.click(jx[0], jx[1]); await p.waitForTimeout(300);
  console.log("jx", jx, await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }));
  await p.keyboard.press("Control+m"); await p.waitForTimeout(6000); await p.mouse.move(1250, 300); await p.waitForTimeout(300); await p.screenshot({ path: __dirname + "/dbg.png" });
  await into('.mp [data-mpb="detach"]');
  await shot("01_start", [[jx[0], jx[1] - 70, "1"], ['.mp [data-mp="path"]', "2"], ['.mp [data-mpb="detach"]', "3"]]);
  await btn("detach"); await p.waitForTimeout(400);
  await p.locator(".t2-outliner .row .nm", { hasText: /^Jellyfish path$/ }).first().click();      // the Scene list on the right
  await p.waitForTimeout(300); console.log("selected", await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }));
  const selNow = await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }); if (selNow !== "Jellyfish path") throw new Error("not the path: " + selNow);
  await shot("01b_pathrow", [[".t2-outliner .row.sel .nm, .t2-outliner .row .nm >> text=Jellyfish path", "1"]]);
  await p.mouse.move(1250, 300); await p.keyboard.press("Delete"); await p.waitForTimeout(400);
  console.log("after delete", JSON.stringify(await J()), JSON.stringify(await pathPts()));
  // 2: record a drift with Move on
  jx = await bodyAt("Jellyfish"); await p.mouse.click(jx[0], jx[1]); await p.waitForTimeout(300);
  await btn("resetTr"); await btn("resetWave"); await check("motion", false); await check("faceOn", false);
  const drift = Array.from({ length: 42 }, (_, i) => [jx[0] - i * 12, jx[1] - i * 6.5 + Math.sin(i / 6) * 40 + (i % 3) * 2]);
  await F(0); await btn("record"); await p.mouse.move(drift[0][0], drift[0][1]); await p.waitForTimeout(200); await p.keyboard.press("Space"); await p.waitForTimeout(150);
  for (const q of drift) { await p.mouse.move(q[0], q[1]); await p.waitForTimeout(42); }
  const jr = await bodyAt("Jellyfish"); await shot("02_rec", [[jr[0], jr[1] - 60, "1"], [".mp [data-mp='status']", "2"]], 0);
  await p.keyboard.press("Space"); await p.waitForTimeout(1500);
  console.log("take", JSON.stringify(await J()));
  // 3: the timeline: Jellyfish rows, box-select its Position keys, right-click › Convert to Path
  await S(() => window.__t2.useApp.setState({ timeline: true, playing: false })); await winCol();
  await p.locator(".tl-row.layer", { hasText: "Jellyfish" }).first().locator("button.tw").click(); await p.waitForTimeout(400);
  const rx = await p.locator(".tl-row", { hasText: "Position X" }).first().boundingBox(), ry = await p.locator(".tl-row", { hasText: "Position Y" }).first().boundingBox();
  await p.locator(".tl-row", { hasText: "Position X" }).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  const bx = await p.locator(".tl-row", { hasText: "Position X" }).first().boundingBox(), by = await p.locator(".tl-row", { hasText: "Position Y" }).first().boundingBox();
  const kx = p.locator('.kf[data-kf*="|t.x|"]'); const nk = await kx.count(); const k0 = await kx.first().boundingBox(), kL = await kx.nth(nk - 1).boundingBox(); console.log("x keys", nk, JSON.stringify(k0), JSON.stringify(kL));
  await p.mouse.move(k0.x + 2, bx.y + 3); await p.mouse.down(); await p.mouse.move((k0.x + kL.x) / 2, by.y + by.height - 4, { steps: 6 }); await p.mouse.move(kL.x + 14, by.y + by.height - 3, { steps: 6 }); await p.waitForTimeout(200);
  await shot("03a_box"); await p.mouse.up(); await p.waitForTimeout(300);
  const k5 = await kx.nth(Math.min(4, nk - 1)).boundingBox(); await p.mouse.click(k5.x + k5.width / 2, k5.y + k5.height / 2, { button: "right" }); await p.waitForTimeout(400);
  await shot("03_menu", [[k0.x + 30, bx.y + bx.height / 2, "1"], ['[data-tpm="topath"]', "2"]]);
  await p.locator('[data-tpm="topath"]').click(); await p.waitForTimeout(900);
  console.log("converted", JSON.stringify(await J()), JSON.stringify(await pathPts()));
  // 4: on the path: the green path, Path Properties
  await p.locator(".ew-tb", { hasText: "Motion Pilot" }).locator(".ew-col").click(); await p.waitForTimeout(400);      // ▢ the window back
  await F(60); await p.mouse.move(1250, 200); await p.waitForTimeout(500); await into('.mp [data-mpsec="path"]');
  const dpts = async () => { const d = await S(() => { const s = window.__t2.useApp.getState().doc.scene, n = Object.values(s.nodes).find((q) => q.name === "Jellyfish path"); return n.geom.d; }); const nums = d.match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number), pr = []; for (let i = 0; i < nums.length; i += 2) pr.push([nums[i], nums[i + 1]]); return [pr[0], ...pr.slice(1).filter((_, i) => i % 3 === 2)]; };
  let A = await dpts(); console.log("anchors", A.length, JSON.stringify(A.map((q) => q.map(Math.round))));
  const mid = A[Math.floor(A.length / 2)], ms = await w2s(mid[0], mid[1]), jb = await bodyAt("Jellyfish");
  await shot("04_onpath", [[ms[0], ms[1], "1"], [jb[0], jb[1] - 60, "2"], ['.mp [data-mpsec="path"] .mp-sh', "3"]]);
  // 5: reshape: ◇ Edit points (D), drag the middle point out
  const segs = async () => { const d = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return Object.values(s.nodes).find((q) => q.name === "Jellyfish path").geom.d; }); const nums = d.match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number), pr = []; for (let i = 0; i < nums.length; i += 2) pr.push([nums[i], nums[i + 1]]); const out = []; for (let i = 1; i + 2 < pr.length + 0; i += 3) out.push([i === 1 ? pr[0] : pr[i - 1], pr[i], pr[i + 1], pr[i + 2]]); return out; };
  const bez = (g, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * g[0][k] + 3 * u * u * t * g[1][k] + 3 * u * t * t * g[2][k] + t * t * t * g[3][k]); };
  await p.click('button[data-tool="direct"]'); await p.waitForTimeout(300); console.log("tool", await S(() => window.__t2.useApp.getState().tool));
  await p.mouse.click(ms[0], ms[1]); await p.waitForTimeout(400); console.log("sel after click", await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join(); }));
  await shot("05a_points", [['button[data-tool="direct"]', "1"], [ms[0], ms[1], "2"]]);
  const dragPt = async (a, dx, dy) => { const w = await w2s(a[0], a[1]); await p.mouse.move(w[0], w[1]); await p.mouse.down(); await p.mouse.move(w[0] + dx / 2, w[1] + dy / 2, { steps: 6 }); await p.mouse.move(w[0] + dx, w[1] + dy, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400); return [w[0] + dx, w[1] + dy]; };
  const im = Math.floor(A.length / 2), d1 = await dragPt(A[im], 30, -95); A = await dpts(); const d2 = await dragPt(A[im + 1], 10, -80);
  A = await dpts(); console.log("anchors after", JSON.stringify(A.map((q) => q.map(Math.round))));
  await shot("05_reshaped", [['button[data-tool="direct"]', "1"], [d1[0] + 22, d1[1] - 16, "2"], [d2[0] - 22, d2[1] - 16, "2"]]);
  // 6: the Pen: click the outline of the selected path = a new point
  await p.click('button[data-tool="pen"]'); await p.waitForTimeout(300); console.log("tool", await S(() => window.__t2.useApp.getState().tool));
  let G = await segs(); const gi = Math.max(0, Math.floor(G.length / 2) - 2), on = bez(G[gi], 0.5), os = await w2s(on[0], on[1]); const n0 = (await dpts()).length;
  await p.mouse.click(os[0], os[1]); await p.waitForTimeout(500); const n1 = (await dpts()).length; console.log("pen points", n0, "->", n1);
  await p.click('button[data-tool="direct"]'); await p.waitForTimeout(300);
  await shot("06_pen", [['button[data-tool="pen"]', "1"], [os[0], os[1], "2"]]);
  // 7: it follows the new shape (frame 60)
  await p.click('button[data-tool="select"]').catch(() => p.keyboard.press("v")); await p.waitForTimeout(200);
  jx = await bodyAt("Jellyfish"); await p.mouse.click(jx[0], jx[1]); await p.waitForTimeout(300);
  console.log("sel7", await S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((id) => st.doc.scene.nodes[id].name).join() + " tool " + st.tool; }), await p.locator(".mp").count());
  await p.keyboard.press("Control+m"); await p.waitForTimeout(800); console.log("mp", await p.locator(".mp").count(), await p.locator('.mp [data-mpsec="path"]').count(), await p.locator(".mp-who").innerText().catch(() => "-"));
  for (const f of [0, 40, 80, 120, 160, 200]) { await F(f); await p.waitForTimeout(150); console.log("f", f, JSON.stringify((await J()).x), (await J()).y); }
  await F(100); await p.waitForTimeout(500); await into('.mp [data-mpsec="path"]');
  const pp = (k) => `.mp [data-mpsec="path"] [data-mp="${k}"]`;
  await shot("07_props", [[pp("path"), "1"], ['.mp [data-mpb="detach"]', "2"], [pp("keysOn"), "3"], [pp("drag"), "4"], [pp("progress"), "5"], [pp("orient"), "6"], [pp("oax"), "6"], [pp("ox"), "7"], [pp("orot"), "7"], [pp("osw"), "7"], ['.mp [data-mpb="resetOff"]', "8"]]);
  // 8: Drag mode Progression: drag the jellyfish along its path on the canvas
  await sel("drag", "prog"); jx = await bodyAt("Jellyfish"); const pr0 = await p.locator(pp("progress")).inputValue();
  await p.mouse.move(jx[0], jx[1]); await p.mouse.down(); await p.mouse.move(jx[0] - 60, jx[1] - 40, { steps: 6 }); await p.mouse.move(jx[0] - 130, jx[1] - 70, { steps: 6 }); await p.waitForTimeout(400);
  await shot("08_drag", [[jx[0] - 130, jx[1] - 130, "1"], [pp("progress"), "2"]], 200); await p.mouse.up(); await p.waitForTimeout(400);
  console.log("PROG", pr0, "->", await p.locator(pp("progress")).inputValue(), JSON.stringify(await J()));
  await p.mouse.move(1250, 300); await p.keyboard.press("Control+z"); await p.waitForTimeout(500);      // Ctrl+Z: back to the take's timing
  // 9: Follow Path: the jellyfish leans along the path (its dome points the way: forward axis Y)
  await F(150); await check("orient", true); await sel("oax", "y"); await p.waitForTimeout(400); jx = await bodyAt("Jellyfish");
  console.log("ORIENT", JSON.stringify({ ...(await J()), mp: 0 }));
  await shot("09_follow", [[pp("orient"), "1"], [pp("oax"), "2"], [jx[0] + 70, jx[1] - 60, "3"]]);
  // 10: Offset at the playhead: frame 100, Offset Y -80; then Reset offset
  await check("orient", false); await F(100); await setNum("oy", -80); await p.waitForTimeout(400); jx = await bodyAt("Jellyfish");
  console.log("OFFSET", JSON.stringify({ ...(await J()), mp: 0 }));
  await shot("10_offset", [[pp("oy"), "1"], [jx[0], jx[1] - 70, "2"], ['.mp [data-mpb="resetOff"]', "3"]]);
  await btn("resetOff"); await p.waitForTimeout(300);
  // 11: pilot it again while it rides the path: Move X 0 / Y 1 = it bobs off the path; the take = Path Offset keys
  await setNum("mx", 0); await setNum("my", 1); jx = await bodyAt("Jellyfish"); const t0 = await S(() => window.__t2.useApp.getState().frame);
  await record(Array.from({ length: 40 }, (_, i) => [jx[0], jx[1] - Math.sin(i / 4) * 40]), 0);
  console.log("ONPATH", JSON.stringify({ ...(await J()), mp: 0 }));
  await winCol(); await F(60); await p.waitForTimeout(400);
  const trow = p.locator(".tl-row", { hasText: "Path: Jellyfish path" }).first(); if (await trow.count()) { await trow.locator("button.tw").click().catch(() => {}); await p.waitForTimeout(400); await trow.evaluate((r) => { let e = r.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; e.scrollTop += r.getBoundingClientRect().top - e.getBoundingClientRect().top - 22; }); await p.waitForTimeout(300); }
  console.log("rows", JSON.stringify((await p.locator(".tl-row").allInnerTexts()).map((r) => r.replace(/\s+/g, " ").slice(0, 50))));
  const ry1 = async (t) => { const bb = await p.locator(".tl-row", { hasText: t }).first().boundingBox().catch(() => null); return bb ? Math.round(bb.y + bb.height / 2) : 0; };
  await shot("11_onpath_take", [[470, await ry1("Path: Jellyfish path"), "1"], [470, await ry1("Progress %"), "2"], [470, await ry1("Offset Y"), "3"]]);
  // 12: play: frames
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); window.__t2.useApp.setState({ timeline: false }); }); await p.waitForTimeout(600);
  A = await dpts(); const SP = []; for (const a of A) SP.push(await w2s(a[0], a[1]));
  const cx0 = Math.min(...SP.map((q) => q[0])) - 90, cx1 = Math.max(...SP.map((q) => q[0])) + 90, cy0 = Math.min(...SP.map((q) => q[1])) - 130, cy1 = Math.max(...SP.map((q) => q[1])) + 110;
  const pics = [], frames = [0, 40, 80, 120, 160, 200], clip = { x: Math.round(Math.max(310, cx0)), y: Math.round(Math.max(110, cy0)), width: Math.round(Math.min(1310, cx1) - Math.max(310, cx0)), height: Math.round(cy1 - Math.max(110, cy0)) }; console.log("clip", JSON.stringify(clip));
  for (const f of frames) { await F(f); await p.waitForTimeout(900); pics.push((await p.screenshot({ clip })).toString("base64")); }
  const q = await b.newPage(); await q.setViewportSize({ width: clip.width * 3 + 12, height: clip.height * 2 + 6 });
  await q.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(3,${clip.width}px);gap:6px">${pics.map((d, i) => `<div style="position:relative"><img src="data:image/png;base64,${d}" style="display:block"><span style="position:absolute;left:10px;top:8px;font:700 28px Arial;color:#3d2463;background:#fff;padding:2px 8px;border-radius:4px">frame ${frames[i]}</span></div>`).join("")}</body>`);
  await q.waitForTimeout(300); await q.screenshot({ path: path.join(__dirname, "12_frames.png") }); await q.close();
  await done();
})();
