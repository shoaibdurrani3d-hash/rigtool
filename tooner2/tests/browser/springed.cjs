// CTA Bone Editor + Spring Editor (owner 2026-12-09): two tools. Spring templates (14), a Null holding the template, Preview = drag it and
// the springs react live (nothing changes after), ● Record = the drag keyed, Bone Editor tools (Insert, Mirror, Density, Wireframe,
// Preview FK), Use my art. OUT=dir -> screenshots.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "springed-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#fbf8f2" }, nodes: {}, root: [], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 72, tracks: {} } } });
    const r = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.98 }); });
  const tool = async (id) => { const l = p.locator(`button[data-tool="${id}"]:visible`); if (await l.count()) await l.first().click(); else await S((id) => window.__t2.useApp.setState({ tool: id }), id); await p.waitForFunction((id) => window.__t2.useApp.getState().tool === id, id); };
  const shot = async (n) => { await S(() => window.__t2.idle()); await wait(60); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  const sc = () => S(() => window.__t2.useApp.getState().doc.scene);
  const range = (sel, v) => S(([sel, v]) => { const el = document.querySelector(sel), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  const center = (id) => S((id) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[id], false); return T.worldToClient(m[4], m[5]); }, id);

  // ---- the Spring Editor: its own tool + panel; templates ----
  await tool("spring"); await p.waitForSelector(".spring-panel");
  ok(await p.locator(".spr-tpl button[data-tpl]").count() === 14, "Spring Editor: 14 templates (01_Arrow ... 14_Hanging)");
  await p.click('.spr-tpl button[data-tpl="arrow"]'); await p.click('.spr-tpl button[data-tpl="hanging"]');
  let s = await sc(); const tpls = Object.values(s.nodes).filter((n) => n.extra && n.extra.springTemplate);
  const arrow = tpls.find((n) => n.extra.springTemplate === "arrow"), am = s.mods.find((m) => m.targets[0] === arrow.id), ag = JSON.parse(am.p.spr);
  ok(tpls.length === 2 && JSON.parse(am.p.bones).length === 4 && ag.length === 1 && ag[0].bones.length === 4 && ag[0].preset === "default", "Template 01_Arrow: 4 bones in a red Default spring group");
  ok(await p.locator(".spr-group").count() === 1 && await p.locator(".spr-bone").count() === 4, "the group is listed with its 4 bones");
  await shot("01-templates");

  // ---- ＋ Null: the template held by a Null at its middle (nothing moves on the page) ----
  await S((id) => window.__t2.useApp.getState().select([id]), arrow.id);
  const before = await center(arrow.id); await p.click(".spr-null"); s = await sc();
  const nul = Object.values(s.nodes).find((n) => n.extra && n.extra.null), after = await center(arrow.id);
  ok(nul && nul.children[0] === arrow.id && Math.hypot(before[0] - after[0], before[1] - after[1]) < 0.5, "＋ Null: a Null holds the template, the template stays where it was");
  ok((await S(() => window.__t2.useApp.getState().selection[0])) === nul.id && await p.locator(".spring-panel h4", { hasText: "01_Arrow" }).count() === 1, "the Null is selected; the Spring Editor works on what it holds");

  // ---- Preview: drag it, the springs react live; turning Preview off puts it back ----
  await p.click(".spr-preview"); await wait(200);
  const n0 = await S((id) => ({ ...window.__t2.useApp.getState().doc.scene.nodes[id].t }), nul.id), c0 = await center(nul.id);
  const live = () => S(() => import("/src/core/freeBones.ts").then((F) => { let a = 0; for (const off of F.LIVE_SPRING.values()) for (const v of off.values()) a = Math.max(a, Math.abs(v[0])); return a; }));
  await p.mouse.move(c0[0], c0[1]); await p.mouse.down(); let maxA = 0;
  for (let i = 1; i <= 16; i++) { await p.mouse.move(c0[0] + i * 14, c0[1]); await wait(25); maxA = Math.max(maxA, await live()); }
  await shot("02-preview-drag"); await p.mouse.up();
  const n1 = await S((id) => ({ ...window.__t2.useApp.getState().doc.scene.nodes[id].t }), nul.id);
  ok(n1.x - n0.x > 100 && maxA > 0.05, `Preview: dragging moves the Null (${(n1.x - n0.x).toFixed(0)}) and the spring bones lag (${maxA.toFixed(2)} rad)`);
  const clip = { x: c0[0] - 60, y: c0[1] - 220, width: 520, height: 300 }, a1 = await p.screenshot({ clip }); await wait(120); const a2 = await p.screenshot({ clip });
  ok(!a1.equals(a2), "after the drag the template keeps wobbling on the canvas (live)");
  await p.click(".spr-preview"); await wait(100);
  const n2 = await S((id) => ({ ...window.__t2.useApp.getState().doc.scene.nodes[id].t }), nul.id), lv = await S(() => import("/src/core/freeBones.ts").then((F) => F.LIVE_SPRING.size));
  ok(Math.abs(n2.x - n0.x) < 1e-6 && lv === 0, "Preview off: the Null is back where it was, the live springs cleared");

  // ---- ● Record: the drag becomes keys of the Null from the playhead ----
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.click(".spr-preview"); await p.click(".spr-rec");
  await p.mouse.move(c0[0], c0[1]); await p.mouse.down(); for (let i = 1; i <= 20; i++) { await p.mouse.move(c0[0] + i * 10, c0[1] - Math.sin(i / 3) * 40); await wait(35); } await p.mouse.up(); await wait(100);
  await p.click(".spr-preview"); s = await sc(); const kx = (s.anim.tracks[nul.id] || {})["t.x"] || [];
  ok(kx.length >= 8 && kx[kx.length - 1].v > kx[0].v + 100, `● Record: ${kx.length} position keys of the Null (frames ${kx[0]?.f}-${kx[kx.length - 1]?.f}), kept after Preview`);
  await S(() => window.__t2.useApp.getState().setFrame(12)); await shot("03-recorded-frame12");

  // ---- the Bone Editor (its own tool): Insert, Mirror, Density, Wireframe, Preview ----
  await tool("fbones"); await p.waitForSelector(".bone-panel .cta-grid");
  const nb = async () => JSON.parse((await sc()).mods.find((m) => m.targets[0] === arrow.id).p.bones).length;
  await p.click(".lm-row.bone >> nth=1"); await p.click(".cta-grid button:has-text('Insert')"); await p.click(".cta-opt .be-ok");
  ok(await nb() === 5, "Bone Editor › Insert… 1: the selected bone cut in two (5 bones)");
  await p.click(".lm-row.bone >> nth=3"); await p.click(".cta-grid button:has-text('Mirror')"); await p.click(".cta-opt .be-ok");
  ok(await nb() > 5, `Bone Editor › Mirror… Horizontal: the bone and its children copied (${await nb()} bones)`);
  await p.click(".be-wire"); await range(".be-density", 3);
  ok(Number((await sc()).mods.find((m) => m.targets[0] === arrow.id).p.density) === 3, "Subdivision: Show Wireframe + Density High");
  await shot("04-bone-editor");
  const pb = JSON.stringify((await sc()).mods.find((m) => m.targets[0] === arrow.id).p);
  await p.click(".be-preview"); const bc = await center(arrow.id); await p.mouse.move(bc[0], bc[1] - 70); await p.mouse.down(); await p.mouse.move(bc[0] + 60, bc[1] - 70, { steps: 6 }); await p.mouse.up(); await p.click(".be-preview");
  ok(JSON.stringify((await sc()).mods.find((m) => m.targets[0] === arrow.id).p) === pb, "Bone Editor › Preview: dragging a bone keys nothing; the rig is back after");

  // ---- Use my art: a drawing in the Hanging template ----
  await S(() => { const T = window.__t2, st = T.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, nodes: { ...s.nodes, art: { id: "art", kind: "shape", name: "My art", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 300, y: 300, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 60, ry: 120 }, fill: { type: "solid", color: "#e8602c" }, stroke: null } }, root: [...s.root, "art"] }, "art"); });
  const hang = tpls.find((n) => n.extra.springTemplate === "hanging");
  await tool("spring"); await S((id) => window.__t2.useApp.getState().select([id, "art"]), hang.id); await p.click('button[data-railwin="slib"]'); await p.click(".spr-useart");      // P3: the Spring Library to the front (the Layer Manager opened over it)
  s = await sc(); const spriteHidden = s.nodes[hang.id].children.map((c) => s.nodes[c]).find((n) => n.extra && n.extra.springSprite).visible === false;
  ok(s.nodes.art.parent === hang.id && spriteHidden, "Use my art: the drawing goes in the template, its white sprite is hidden");
  await shot("05-use-my-art");
  ok(!errs.length, errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "no page errors");
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
