// 🎭 Character Mask (CTA Mask Editor, owner 2026-12-09): a picture (body + red arm) with 2 bones; the colour threshold picks the arm,
// the part is bound to the arm bone, Apply cuts the picture into the rest + the arm (the picture's id stays, now a group); the arm
// follows only its bone; Brush / Eraser / Ctrl+Z / Lasso on a 2nd part; Remove Background; Layer Manager order / visibility.
// OUT=dir -> screenshots.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "cmask-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // the picture: 400 x 400, a light backdrop, a grey body, a head, a red arm; bones: body (up) + arm (its child)
  await S(async () => {
    const T = window.__t2, st = T.useApp.getState(), cv = document.createElement("canvas"); cv.width = 400; cv.height = 400; const x = cv.getContext("2d");
    x.fillStyle = "#f4efe2"; x.fillRect(0, 0, 400, 400); x.fillStyle = "#6c7486"; x.fillRect(150, 100, 100, 250); x.fillStyle = "#e9c39b"; x.beginPath(); x.arc(200, 70, 38, 0, 7); x.fill();
    x.fillStyle = "#d8352a"; x.fillRect(250, 140, 110, 30);
    const tex = { id: "txpic", name: "Mummy", kind: "image", data: cv.toDataURL("image/png"), w: 400, h: 400 };
    const A = await import("/src/ui/importArt.ts"), M = await import("/src/core/mods.ts");
    let s = { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#2a3346" }, nodes: {}, root: [], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 48, tracks: {} } };
    const r = A.artFromImage(s, tex); s = r.scene; window.__pic = r.id;
    const m = M.newMod("bones", [r.id]); m.p = { ...m.p, bones: JSON.stringify([{ id: "body", n: "Body", par: null, h: [0, 150], t: [0, -100] }, { id: "arm", n: "Arm", par: "body", h: [50, -45], t: [160, -45] }]), pins: "[]" };
    s = { ...s, mods: [m] }; st.loadDoc({ ...st.doc, scene: s }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); T.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 });
    T.useApp.getState().select([r.id]);
  });
  const pic = await S(() => window.__pic);
  const scr = (px, py) => S(([px, py]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[window.__pic]); const k = 1, x = -200 + px * k, y = -200 + py * k; return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [px, py]);
  const sess = (f) => S(async (f) => { const C = await import("/src/ui/charMask.tsx"), T = window.__t2, s = T.useApp.getState().doc.scene, se = C.sessOf(s, window.__pic); return se ? new Function("se", "return (" + f + ")(se)")(se) : null; }, String(f));
  const maskPx = (lid) => sess(`(se) => { const m = se.masks.get("${lid}"); if (!m) return -1; const d = m.getContext("2d").getImageData(0, 0, m.width, m.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; return n; }`);

  // ---- the tool + panel ----
  await p.click('button[data-tool="cmask"]').catch(() => S(() => window.__t2.useApp.setState({ tool: "cmask" })));
  await p.waitForSelector(".cmask-panel .cm-layer", { timeout: 8000 });
  ok(await p.locator(".cm-layer").count() === 2, "Character Mask: the Layer Manager shows the rest of the picture + Part 1");
  // ---- Colour threshold on the arm ----
  await p.click('.cm-modes button[data-cm="wand"]'); const a = await scr(300, 155); await p.mouse.click(a[0], a[1]); await wait(100);
  const n1 = await maskPx("p1"); ok(Math.abs(n1 - 110 * 30) < 200, `Colour threshold: one click picks the red arm (${n1} px of 3300)`);
  await p.selectOption('.cm-layer[data-layer="p1"] .cm-bone', "arm");
  await S(() => window.__t2.idle()); await p.screenshot({ path: path.join(OUT, "01-mask-arm.png") });
  // ---- Apply ----
  await p.click(".cm-apply"); await p.waitForFunction((id) => window.__t2.useApp.getState().doc.scene.nodes[id].kind === "group", pic, { timeout: 8000 });
  let s = await S(() => window.__t2.useApp.getState().doc.scene);
  const g = s.nodes[pic], kids = g.children.map((c) => s.nodes[c]), part = kids.find((n) => n.extra.cpart === "p1"), base = kids.find((n) => n.extra.cpart === "base");
  ok(g.kind === "group" && kids.length === 2 && s.mods[0].targets[0] === pic, "Apply: the picture (same id, its bones kept) is now the rest + the arm part");
  ok(part && Math.abs(part.geom.w - 110) < 12 && Math.abs(part.geom.h - 30) < 12 && Math.abs(part.t.x - 105) < 3 && Math.abs(part.t.y - -45) < 3, `the arm part is cut to its own size (${part?.geom.w}x${part?.geom.h}) where it was (${part?.t.x}, ${part?.t.y})`);
  ok(JSON.stringify(part.extra.fbBind) === '{"only":["arm"]}' && JSON.stringify(base.extra.fbBind) === '{"not":["arm"]}', "the arm follows only its bone; the rest follows the bones no part uses");
  const hole = await S(async ([tid]) => { const t = window.__t2.useApp.getState().doc.scene.textures[tid], bm = await createImageBitmap(await (await fetch(t.data)).blob()), c = new OffscreenCanvas(t.w, t.h), x = c.getContext("2d"); x.drawImage(bm, 0, 0); return [x.getImageData(300, 155, 1, 1).data[3], x.getImageData(200, 200, 1, 1).data[3]]; }, [base.fill.tex]);
  ok(hole[0] === 0 && hole[1] === 255, `the arm is cut out of the rest of the picture (alpha there ${hole[0]}, body ${hole[1]})`);
  // ---- the arm turns on its own bone ----
  const skins = await S(async (id) => { const T = window.__t2, s = T.useApp.getState().doc.scene, D = await import("/src/core/deform.ts"), F = await import("/src/core/freeBones.ts"), P = D.ffdParts(s, id, 0), g = s.nodes[id];
    return g.children.map((c) => { const r = F.restrictSkin(P.fb, s.nodes[c].extra.fbBind); return s.nodes[c].extra.cpart + ":" + (r ? r.ids.join(",") : "none"); }); }, pic);
  ok(skins.includes("p1:arm") && skins.includes("base:body"), `per-part skins: ${skins.join(" | ")}`);
  await S((id) => { const T = window.__t2, st = T.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, mods: s.mods.map((m) => ({ ...m, p: { ...m.p, r_arm: 75, r_body: -8 } })) }, "pose"); }, pic);
  await S(() => window.__t2.idle()); await wait(150); await p.screenshot({ path: path.join(OUT, "02-arm-posed.png") });
  await S((id) => { const T = window.__t2, st = T.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, mods: s.mods.map((m) => ({ ...m, p: { ...m.p, r_arm: 0, r_body: 0 } })) }, "rest"); }, pic);

  // ---- a 2nd part: Brush, Eraser, Ctrl+Z, Lasso ----
  await p.click(".cm-add"); const lid = await sess("(se) => se.cur");
  await p.click('.cm-modes button[data-cm="brush"]'); const h0 = await scr(170, 70), h1 = await scr(230, 70);
  await p.mouse.move(h0[0], h0[1]); await p.mouse.down(); await p.mouse.move(h1[0], h1[1], { steps: 8 }); await p.mouse.up(); await wait(50);
  const b1 = await maskPx(lid); ok(b1 > 1500, `Brush: a stroke paints the 2nd part's mask (${b1} px)`);
  await p.click('.cm-modes button[data-cm="eraser"]'); await p.mouse.move(h0[0], h0[1]); await p.mouse.down(); await p.mouse.move((h0[0] + h1[0]) / 2, h0[1], { steps: 5 }); await p.mouse.up(); await wait(50);
  const b2 = await maskPx(lid); ok(b2 < b1 - 300, `Eraser takes part of it away (${b1} -> ${b2})`);
  await p.keyboard.press("Control+z"); await wait(50); const b3 = await maskPx(lid); ok(b3 === b1, `Ctrl+Z undoes the eraser stroke (${b3})`);
  await p.click('.cm-modes button[data-cm="lasso"]'); const l = [await scr(160, 30), await scr(240, 30), await scr(240, 110), await scr(160, 110)];
  await p.mouse.move(l[0][0], l[0][1]); await p.mouse.down(); for (const q of [...l.slice(1), l[0]]) await p.mouse.move(q[0], q[1], { steps: 6 }); await p.mouse.up(); await wait(50);
  const b4 = await maskPx(lid); ok(b4 > 6000, `Lasso fills the drawn area (${b4} px)`);
  await p.click(".cm-view"); await S(() => window.__t2.idle()); await p.screenshot({ path: path.join(OUT, "03-switch-view.png") }); await p.click(".cm-view");
  // ---- Remove Background + Apply again: the parts keep their ids ----
  await p.click(".cm-bg"); await p.click(".cm-apply"); await p.waitForFunction((id) => window.__t2.useApp.getState().doc.scene.nodes[id].children.length === 3, pic, { timeout: 8000 });
  s = await S(() => window.__t2.useApp.getState().doc.scene);
  const kids2 = s.nodes[pic].children.map((c) => s.nodes[c]), base2 = kids2.find((n) => n.extra.cpart === "base"), part2 = kids2.find((n) => n.extra.cpart === "p1");
  const corner = await S(async (tid) => { const t = window.__t2.useApp.getState().doc.scene.textures[tid], bm = await createImageBitmap(await (await fetch(t.data)).blob()), c = new OffscreenCanvas(t.w, t.h), x = c.getContext("2d"); x.drawImage(bm, 0, 0); return x.getImageData(5, 5, 1, 1).data[3]; }, base2.fill.tex);
  ok(part2.id === part.id && kids2.length === 3 && corner === 0, `Apply again: 3 layers, the arm keeps its id, Remove Background clears the backdrop (corner alpha ${corner})`);
  // ---- Layer Manager: order + visibility ----
  const before = s.nodes[pic].children.join(); await p.click('.cm-layer[data-layer="base"] button[title="Up (in front)"]');
  s = await S(() => window.__t2.useApp.getState().doc.scene); ok(s.nodes[pic].children.join() !== before && s.nodes[pic].children[1] === base2.id, "Layer Manager ▲: the rest of the picture moves in front of the arm");
  await p.click(`.cm-layer[data-layer="p1"] .cm-eye`); s = await S(() => window.__t2.useApp.getState().doc.scene); ok(s.nodes[part.id].visible === false, "Layer Manager 👁: hides the arm part");
  await p.click(`.cm-layer[data-layer="p1"] .cm-eye`);
  await S(() => { window.__t2.useApp.getState().select([]); }); await S(() => window.__t2.idle()); await wait(100); await p.screenshot({ path: path.join(OUT, "04-applied.png") });
  // ---- the Bone Editor opens it ----
  await S((id) => window.__t2.useApp.getState().select([id]), pic); await S(() => window.__t2.useApp.setState({ tool: "fbones" })); await p.waitForSelector(".be-mask"); await p.click(".be-mask");
  ok((await S(() => window.__t2.useApp.getState().tool)) === "cmask", "Bone Editor › Mask Editor… opens the Character Mask");
  // ---- the guide: 📖 on the panel, pictures cut by the mask code ----
  ok(await p.locator('.cmask-panel .guide-btn[data-guide="char-mask"]').count() === 1, "📖 on the Character Mask title");
  await S(() => import("/src/ui/guideView.tsx").then((m) => m.openGuide("char-mask"))); await wait(500);
  const pics = (row) => S((row) => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent.startsWith(row)); return r ? [...r.querySelectorAll("canvas.gx-mask")].map((c) => c.toDataURL()) : []; }, row);
  const tol = await pics("🪄 Colour"), bone = await pics("Bone (per part)"), ord = await pics("▲ ▼ order");
  ok(tol.length === 3 && new Set(tol).size === 3 && bone.length === 3 && new Set(bone).size === 3 && ord.length === 2 && ord[0] !== ord[1], "guide pictures: Tolerance 10 / 60 / 130, the arm on its bone, arm behind / in front all differ");
  await p.screenshot({ path: path.join(OUT, "05-guide.png") });
  ok(!errs.length, errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "no page errors");
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
