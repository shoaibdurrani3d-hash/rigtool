// Phase C1 rig core in the app: Character mode, the stick person with every view, the turn widget (V4: dots + in between), draw order per view, face hidden
// from behind, Bones tool (real pointer drags: FK on the forearm, IK on the hand), a part's drawing hidden in one view.
// Run: cd tooner2 && npx vite build && (npx vite preview --port 5200 &) ; node tests/browser/c1rig.cjs   (SHOTS=dir writes a view sheet)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  await p.keyboard.press("Escape");
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-new");
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(300);
  const st = () => S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), by = (nm) => Object.values(sc.nodes).find((n) => n.name === nm);
    return { id: ch.id, view: ch.extra.rig.view, pose: ch.extra.rig.pose, kids: ch.children.map((c) => sc.nodes[c].name), face: by("Face").visible, hand: by("Hand R").visible, handT: by("Hand R").t, tool: s.tool, ct: ch.t, bones: ch.extra.rig.bones }; });
  let s0 = await st();
  ok(s0.kids.length === 15 && s0.tool === "bones", `(1) stick person added: ${s0.kids.length} parts, Bones tool on`);
  const vbtn = async (v) => { if (!(await p.$(`.char-turn-grid .char-view-btn[data-v="${v}"]`))) await p.click(".char-turn-grid .tg-back"); await p.click(`.char-turn-grid .char-view-btn[data-v="${v}"]`); };      // V4: 135 / 180 are in the back half
  const sheet = [];
  for (const v of [0, 45, 90, 135, 180, 270]) {
    await vbtn(v); await p.waitForTimeout(250);
    if (process.env.SHOTS) { const [x0, y0] = await w2c(s0.ct.x - 140, s0.ct.y - 330), [x1, y1] = await w2c(s0.ct.x + 140, s0.ct.y + 20); sheet.push(await p.screenshot({ clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } })); }
  }
  await vbtn(90); await p.waitForTimeout(150); let s = await st();
  ok(s.view === 90 && s.kids.indexOf("Upper arm L") < s.kids.indexOf("Torso") && s.kids.indexOf("Upper arm R") > s.kids.indexOf("Torso"), "(2) side view: the far arm behind the torso, the near arm in front");
  await vbtn(180); await p.waitForTimeout(150); s = await st();
  ok(!s.face, "(3) back view: the face is hidden");
  await vbtn(0); await p.waitForTimeout(150); s = await st();
  ok(s.face && s.kids.indexOf("Upper arm R") > s.kids.indexOf("Torso"), "(3) front view: face back, arms in front");
  // the turn widget: between two dots = a view in between
  { const a = await p.locator('.char-turn-grid .char-view-btn[data-v="45"]').boundingBox(), c = await p.locator('.char-turn-grid .char-view-btn[data-v="90"]').boundingBox(); await p.mouse.click((a.x + c.x) / 2 + a.width / 2, a.y + a.height / 2); await p.waitForTimeout(150); s = await st(); }
  ok(s.view > 60 && s.view < 75, `(4) turn widget: between ¾ R and Side R -> ${Math.round(s.view)}°`);
  await vbtn(0); await p.waitForTimeout(150);
  // Bones tool: drag the forearm's end (= the hand's joint) -> FK; drag the hand's tip -> IK
  s = await st(); const fa = s.bones.find((q) => q.id === "faR").rest[0], tipF = [s.ct.x + fa.x + Math.cos(fa.ang * Math.PI / 180) * fa.len, s.ct.y + fa.y + Math.sin(fa.ang * Math.PI / 180) * fa.len];
  let [cx, cy] = await w2c(tipF[0], tipF[1]), [tx, ty] = await w2c(tipF[0] - 60, tipF[1] - 40);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); s = await st();
  ok(Math.abs(s.pose.faR || 0) > 10 && !s.pose.uaR, `(5) FK drag turns the forearm only (${Math.round(s.pose.faR || 0)}°)`);
  await S(() => { const a = window.__t2.useApp.getState(); a.undo(); }); await p.waitForTimeout(100);
  s = await st(); const ha = s.bones.find((q) => q.id === "haR").rest[0], tipH = [s.ct.x + ha.x + Math.cos(ha.ang * Math.PI / 180) * ha.len, s.ct.y + ha.y + Math.sin(ha.ang * Math.PI / 180) * ha.len];
  const goal = [s.ct.x + ha.x + 30, s.ct.y + ha.y - 70];
  [cx, cy] = await w2c(tipH[0], tipH[1]); [tx, ty] = await w2c(goal[0], goal[1]);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(150); s = await st();
  const hw = [s.ct.x + s.handT.x, s.ct.y + s.handT.y];
  ok(Math.abs(s.pose.uaR || 0) > 5 && Math.abs(s.pose.faR || 0) > 5 && Math.hypot(hw[0] - goal[0], hw[1] - goal[1]) < 25, `(6) IK drag: upper arm + forearm turn, the hand reaches (${Math.round(Math.hypot(hw[0] - goal[0], hw[1] - goal[1]))} px off)`);
  // a part's drawing per view: hide the right hand in the side view
  await S(() => { const a = window.__t2.useApp.getState(), n = Object.values(a.doc.scene.nodes).find((q) => q.name === "Hand R"); a.select([n.id]); }); await p.waitForTimeout(150);
  await p.click('[data-cmode="edit"]').catch(() => {}); await p.click(".char-views-open"); await p.waitForSelector(".step-views");      // V4: the drawing per view is in the Character Editor's step 6
  await p.click('.ced-vdraw .char-slot[data-slot="90"]'); await p.waitForTimeout(150); await p.click(".char-hide-view"); await p.waitForTimeout(150); s = await st();
  const hid90 = !s.hand; await p.click('.ced-vdraw .char-slot[data-slot="0"]'); await p.waitForTimeout(150); s = await st();
  await p.click(".ced-done"); await p.waitForTimeout(150);
  ok(hid90 && s.hand, "(7) a part hidden in one view only (side), shown again in the front view (Character Editor ⑥ › Drawing in this view)");
  await p.click(".char-spin"); await p.waitForTimeout(800);
  // rig your own art: shapes named head / body / arm_l / leg_r -> a person template, each bound to its bone by name
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, mk = (id, x, y, w, h) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: w, ry: h }, fill: { type: "solid", color: "#c08060" }, stroke: null });
    const ns = [mk("head", 400, 300, 40, 40), mk("body", 400, 420, 50, 80), mk("arm_l", 460, 420, 12, 60), mk("leg_r", 380, 560, 14, 70)], o = { ...sc.nodes }; for (const n of ns) o[n.id] = n;
    a.setScene({ ...sc, nodes: o, root: [...sc.root, ...ns.map((n) => n.id)] }, "art"); a.select(ns.map((n) => n.id)); });
  await p.click(".char-new"); await p.click(".ced-use-sel"); await p.click('.ced-tab[data-tab="skeleton"]'); await p.click('.ced-tpl[data-tpl="biped"]'); await p.click('.ced-tab[data-tab="attach"]'); await p.click(".ced-nearest"); await p.click(".ced-done"); await p.waitForTimeout(200);
  const rg = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).filter((n) => n.extra && n.extra.rig).find((n) => n.name !== "Stick person"); if (!ch) return null; const r = ch.extra.rig, b = (nm) => r.parts.find((q) => sc.nodes[q.node].name === nm)?.bone; return { n: r.parts.length, head: b("head"), body: b("body"), arm: b("arm_l"), leg: b("leg_r") }; });
  ok(rg && rg.n === 4 && rg.head === "head" && rg.body === "chest" && rg.arm === "uaL" && rg.leg === "thR", "(8) rig the selected art: 4 parts bound by name " + JSON.stringify(rg));
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  if (process.env.SHOTS && sheet.length) { require("fs").mkdirSync(process.env.SHOTS, { recursive: true }); sheet.forEach((buf, i) => require("fs").writeFileSync(`${process.env.SHOTS}/view-${i}.png`, buf)); }
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
