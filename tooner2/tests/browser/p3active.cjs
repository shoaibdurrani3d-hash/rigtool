// P3 rest (CTA "Intro to Layer Manager"): ◉ active bones + ▾ Auto Active Bone, ◇ Stretch Bind.
//  - Auto Active Bone (on by default): a bone drawn off its layer's art turns inactive (gray, ○) by itself; the layer shows ◐ (half active)
//  - an inactive bone does not bend its layer, but the bones below it still follow it
//  - ◉ by hand: one click toggles the bone and turns Auto Active Bone off (no trip to the menu first); ▾ turns it back on = recomputed
//  - ◇ Stretch Bind on the hand layer (red ◈): moved away from the arm, the hand stretches back to the arm instead of floating off
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p3active-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a bone character "Kid": layer Arm (two bones a0 -> a1) and layer Hand (one bone h0 hanging from a1)
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts");
    const shape = (id, parent, x, w, color) => ({ id, name: id, kind: "shape", parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h: 50 }, fill: { type: "solid", color }, stroke: null });
    const group = (id, name, parent, children, t = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, extra) => ({ id, name, kind: "group", parent, visible: true, locked: false, opacity: 1, depth: 1, t, children, ...(extra ? { extra } : {}) });
    const nodes = { kid: group("kid", "Kid", null, ["arm", "hand"], { x: 700, y: 500, rot: 0, sx: 1.6, sy: 1.6 }, { bchar: true }), arm: group("arm", "Arm", "kid", ["armS"]), hand: group("hand", "Hand", "kid", ["handS"]), armS: shape("armS", "arm", 100, 200, "#d8352a"), handS: shape("handS", "hand", 250, 100, "#e9c39b") };
    const bones = [{ id: "a0", n: "Upper", par: null, h: [0, 0], t: [100, 0], l: "arm" }, { id: "a1", n: "Lower", par: "a0", h: [100, 0], t: [200, 0], l: "arm" }, { id: "h0", n: "Hand", par: "a1", h: [200, 0], t: [300, 0], l: "hand" }];
    const m = M.newMod("bones", ["kid"]); m.id = "km"; m.p = { ...m.p, bones: JSON.stringify(bones), pins: "[]" };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes, root: ["kid"], lights: [], autoLights: false, mods: [m], anim: { fps: 24, frames: 48, tracks: {} } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
    st.select(["kid"]); st.setTool("fbones");
  });
  await p.waitForSelector(".bone-panel .cta-grid"); await S(() => import("/src/ui/editorWindows.tsx").then((W) => W.wm.open("lmgr", false))); await p.waitForSelector(".lm-row.layer");
  const mod = () => S(() => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.id === "km"); return { p: m.p, bones: JSON.parse(m.p.bones) }; });
  const gcl = (q) => S((q) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes.kid); return T.worldToClient(m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5]); }, q);
  // where a point of a layer (Kid's space) lands with the current pose
  const bent = (shapeId, x, y) => S(([sid, x, y]) => Promise.all([import("/src/core/deform.ts"), import("/src/core/freeBones.ts")]).then(([D, F]) => { const s = window.__t2.useApp.getState().doc.scene, P = D.ffdParts(s, "kid", 0), fb = F.restrictSkin(P.fb, F.skinBindFor(s, "kid", sid, undefined, P.fb)); return F.skinPoint(fb, x, y); }), [shapeId, x, y]);
  const pose = (patch) => S((patch) => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, mods: s.mods.map((m) => (m.id === "km" ? { ...m, p: { ...m.p, ...patch } } : m)) }, "pose"); }, patch);
  const fold = async (layer) => { if (!(await p.locator(`.lm-layer:has(.lm-row.layer[data-layer="${layer}"]) .lm-row.bone`).count())) await p.click(`.lm-row.layer[data-layer="${layer}"] .lm-fold`); };
  await fold("arm"); await fold("hand");
  ok(await p.locator('.lm-row.layer[data-layer="arm"] button[data-act="lact"].on').count() === 1 && await p.locator('.lm-row.bone button[data-act="bact"].on').count() === 3, "start: every bone active (◉ green on the bones and on both layers)");
  // ---- Auto Active Bone (on by default): Add Bone in the Arm layer, drawn below the arm (off its art) ----
  await p.click('.lm-row.layer[data-layer="arm"]'); await S(() => import("/src/ui/boneEditor.tsx").then((B) => B.useBoneEd.getState().set({ sel: null, mode: "edit" }))); await p.click('button[data-bmode="add"]'); await wait(50);
  await p.mouse.click(...(await gcl([40, 140]))); await wait(60); await p.mouse.click(...(await gcl([160, 140]))); await wait(60); await p.keyboard.press("Enter"); await wait(80);
  let m = await mod(); const off = m.bones.find((q) => !["a0", "a1", "h0"].includes(q.id));
  ok(off && off.l === "arm" && off.ia === true, `a bone drawn off the arm's art turned inactive by itself (${off && off.n}: ia ${off && off.ia})`);
  ok(m.bones.filter((q) => q.ia).length === 1, "the bones on the art stay active");
  await S(() => import("/src/ui/boneEditor.tsx").then((B) => B.useBoneEd.getState().set({ mode: "edit" }))); await wait(50);
  ok(await p.locator(`.lm-row.bone.inactive[data-bone="${off.id}"] button[data-act="bact"]`).textContent() === "○" && await p.locator('.lm-row.layer[data-layer="arm"] button[data-act="lact"]').textContent() === "◐", "Layer Manager: the bone shows ○ (gray row), its layer ◐ half active (CTA)");
  await shot("1-auto-inactive");
  // ---- an inactive bone does not bend its layer, the bones below it still follow ----
  await pose({ r_a1: 45 }); const tipOn = await bent("armS", 190, 0), handOn = await bent("handS", 290, 0);
  await S(() => import("/src/ui/boneEditor.tsx").then((B) => B.boneOps.active(["a1"], false))); await wait(60);
  m = await mod(); const tipOff = await bent("armS", 190, 0), handOff = await bent("handS", 290, 0);
  ok(m.bones.find((q) => q.id === "a1").ia === true && m.p.autoAct === false, "◉ by hand: Lower is inactive and Auto Active Bone turned off in the same click");
  ok(Math.hypot(tipOn[0] - 190, tipOn[1]) > 15 && Math.hypot(tipOff[0] - 190, tipOff[1]) < 3, `inactive Lower no longer bends the arm: its end moved ${Math.hypot(tipOn[0] - 190, tipOn[1]).toFixed(0)} -> ${Math.hypot(tipOff[0] - 190, tipOff[1]).toFixed(1)}`);
  ok(Math.hypot(handOff[0] - handOn[0], handOff[1] - handOn[1]) < 0.5 && handOn[1] > 40, `the Hand (its child bone's layer) still follows Lower's turn (${handOff.map((v) => v.toFixed(0)).join(", ")})`);
  await p.click(".lm-menubtn"); ok((await p.locator('.lm-menu button[data-lm="autoact"]').textContent()).startsWith("☐"), "▾ menu shows Auto Active Bone off"); await shot("2-manual");
  // ---- ▾ Auto Active Bone back on: worked out again from the art (Lower is on the art = active, the one below stays off) ----
  await p.click('.lm-menu button[data-lm="autoact"]'); await wait(80); m = await mod();
  ok(m.p.autoAct === true && !m.bones.find((q) => q.id === "a1").ia && m.bones.find((q) => q.id === off.id).ia === true, "Auto Active Bone on again: Lower is active again (it is on the art), the bone below the arm stays inactive");
  await pose({ r_a1: 0 });
  // ---- ◇ Stretch Bind ----
  ok(await p.locator('.lm-row.layer[data-layer="arm"] button[data-act="sbind"]').isDisabled() && !(await p.locator('.lm-row.layer[data-layer="hand"] button[data-act="sbind"]').isDisabled()), "◇ is offered on Hand (its bone hangs from the arm) and not on Arm (nothing above it)");
  await pose({ x_h0: 120 }); const nearFree = await bent("handS", 210, 0), farFree = await bent("handS", 295, 0); await shot("3-hand-moved-out");
  await p.click('.lm-row.layer[data-layer="hand"] button[data-act="sbind"]'); await wait(60); m = await mod();
  ok(JSON.parse(m.p.sb).includes("hand") && await p.locator('.lm-row.layer[data-layer="hand"] button[data-act="sbind"].sb').textContent() === "◈", "Stretch Bind on: stored for the Hand layer, ◈ in red");
  const nearSb = await bent("handS", 210, 0), farSb = await bent("handS", 295, 0);
  ok(nearFree[0] - 210 > 100 && farFree[0] - 295 > 100, `off: the whole hand moves out with its bone (+${(nearFree[0] - 210).toFixed(0)} at the wrist, +${(farFree[0] - 295).toFixed(0)} at the end)`);
  const midSb = await bent("handS", 230, 0);
  ok(nearSb[0] - 210 < 40 && midSb[0] - 230 > nearSb[0] - 210 && farSb[0] - 295 > 110, `on: the wrist stays with the arm (+${(nearSb[0] - 210).toFixed(0)}), further in +${(midSb[0] - 230).toFixed(0)}, the end goes with the bone (+${(farSb[0] - 295).toFixed(0)}): the hand stretches between`);
  const armA = await bent("armS", 150, 0); ok(Math.abs(armA[0] - 150) < 0.5, "the arm itself is not pulled by the hand");
  await shot("4-stretch-bind");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
