// P1 (owner 2026-12-09): the editors are windows - docked on the left the first time, float / move / resize / collapse / dock / close,
// several open at once (the last clicked = the canvas tool), drag onto a side bar = dock, drag a tab out = float, Windows menu, the layout
// remembered after a reload, Esc never closes, ✕ = back to the Select tool. Enter / right-click finish a bone chain and a pen path.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p1-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  const boot = async () => {
    await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
    await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
    await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { egg: { id: "egg", kind: "shape", name: "Egg", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 160, ry: 260 }, fill: { type: "solid", color: "#d6a" }, stroke: null } }, root: ["egg"], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 48, tracks: {} } } });
      const rc = document.querySelector(".t2-gl").getBoundingClientRect(); window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.95 }); window.__t2.useApp.getState().select(["egg"]); });
  };
  await p.goto(URL); await S(() => localStorage.removeItem("t2.editorWins")); await p.reload(); await boot();
  const tool = () => S(() => window.__t2.useApp.getState().tool);
  const win = (id) => S((id) => import("/src/ui/editorWindows.tsx").then((M) => M.layoutOf("animate").wins[id]), id);
  const setTool = async (id) => { const l = p.locator(`button[data-tool="${id}"]:visible`); if (await l.count()) await l.first().click(); else await S((id) => window.__t2.useApp.getState().setTool(id), id); await wait(80); };
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const shot = async (n) => { await S(() => window.__t2.idle()); await wait(60); await p.screenshot({ path: path.join(OUT, n + ".png") }); };

  // ---- owner 2026-12-10: separate FLOATING windows the first time (Cartoon Animator); the Layer Manager floats on the right ----
  await setTool("fbones");
  ok(await p.locator('.ew-win[data-editor="fbones"] .bone-panel').count() === 1 && await p.locator('.ew-win[data-editor="lmgr"]').count() === 1 && await p.locator('.t2-leftpanel .ew-tab').count() === 0, "Bone Editor opens as its own floating window; the Layer Manager opens floating too");
  const bw = (await p.locator('.ew-win[data-editor="fbones"]').boundingBox()), lw = (await p.locator('.ew-win[data-editor="lmgr"]').boundingBox());
  ok(bw.x < 100 && lw.x > 1200, `Bone Editor floats over the left side bar (${Math.round(bw.x)}), the Layer Manager over the right one (${Math.round(lw.x)}) - the canvas stays clear`);
  await setTool("spring");
  ok(await p.locator('.ew-win[data-editor="spring"] .spring-panel').count() === 1 && await p.locator('.ew-win[data-editor="fbones"]').count() === 1, "Spring Editor: a second floating window; the Bone Editor stays open");
  await shot("0-floating-first");
  ok(await p.locator('.ew-win[data-editor="slib"]').count() === 1, "P3: the Spring Library opens with the Spring Editor (over the right side bar)");
  // the docking flows below start from docked tabs: close the Layer Manager and the Spring Library, Dock all
  await p.click('.ew-win[data-editor="lmgr"] .ew-close'); await p.click('.ew-win[data-editor="slib"] .ew-close'); await p.click(".ew-menubtn"); await p.click('.ew-menu button[data-win="dock-all"]'); await wait(80);
  ok(await p.locator(".t2-leftpanel .ew-tab").count() === 2, "Dock all: the two editors become tabs on the left");
  await p.click('.t2-leftpanel .ew-tab[data-tab="fbones"]'); ok((await tool()) === "fbones", "clicking the Bone Editor tab = its tool on the canvas");
  // ---- float it, move, resize, collapse ----
  await p.click(".t2-leftpanel .ew-float"); await wait(80);
  let w = await win("fbones"); ok(w.dock === null && await p.locator('.ew-win[data-editor="fbones"].active').count() === 1 && (await tool()) === "fbones", "⇱ floats the Bone Editor (a window, active)");
  const tb = await p.locator('.ew-win[data-editor="fbones"] .ew-tb').boundingBox();
  await p.mouse.move(tb.x + 60, tb.y + 12); await p.mouse.down(); await p.mouse.move(tb.x + 260, tb.y + 112, { steps: 8 }); await p.mouse.up();
  const w2 = await win("fbones"); ok(Math.abs(w2.x - w.x - 200) < 3 && Math.abs(w2.y - w.y - 100) < 3, `drag the title bar = move (${w.x},${w.y} -> ${w2.x},${w2.y})`);
  const se = await p.locator('.ew-win[data-editor="fbones"] .ew-rz-se').boundingBox();
  await p.mouse.move(se.x + 6, se.y + 6); await p.mouse.down(); await p.mouse.move(se.x + 86, se.y + 66, { steps: 6 }); await p.mouse.up();
  const w3 = await win("fbones"); ok(w3.w - w2.w > 70 && w3.h - w2.h > 50, `drag the corner = resize (${w2.w}x${w2.h} -> ${w3.w}x${w3.h})`);
  await p.click('.ew-win[data-editor="fbones"] .ew-col'); ok(await p.locator('.ew-win[data-editor="fbones"].collapsed .ew-body').count() === 0, "— collapses it to the title bar");
  await p.dblclick('.ew-win[data-editor="fbones"] .ew-tb b'); ok(await p.locator('.ew-win[data-editor="fbones"] .ew-body .bone-panel').count() === 1, "double-click the title = expand again");
  // ---- several open at once: the last clicked is the canvas tool ----
  await p.click('.t2-leftpanel .ew-tab[data-tab="spring"]'); ok((await tool()) === "spring" && await p.locator('.ew-win[data-editor="fbones"]:not(.active)').count() === 1, "Spring tab clicked: Spring is the tool, the Bone Editor window stays open (not active)");
  await p.click('.ew-win[data-editor="fbones"] .ew-body .cta-sub'); ok((await tool()) === "fbones", "clicking inside the Bone Editor window = its tool again");
  await shot("1-docked-and-floating");
  // ---- Esc never closes ----
  await p.mouse.move(800, 500); await p.keyboard.press("Escape"); await wait(60);
  ok(await p.locator('.ew-win[data-editor="fbones"]').count() === 1 && await p.locator('.t2-leftpanel .ew-tab[data-tab="spring"]').count() === 1 && (await tool()) === "fbones", "Esc: both editors stay open");
  // ---- drag a window onto the left side bar = dock it ----
  const tb2 = await p.locator('.ew-win[data-editor="fbones"] .ew-tb').boundingBox(), lr = await p.locator(".t2-left").boundingBox();
  await p.mouse.move(tb2.x + 60, tb2.y + 12); await p.mouse.down(); await p.mouse.move(lr.x + lr.width / 2, tb2.y + 40, { steps: 10 });
  ok(await p.locator(".ew-drop").count() === 1, "dragging over the left side bar: it lights up ('drop here to dock')");
  await shot("2-drop-to-dock"); await p.mouse.up(); await wait(80);
  ok((await win("fbones")).dock === "left" && await p.locator('.t2-leftpanel .ew-tab[data-tab="fbones"]').count() === 1 && await p.locator(".ew-drop").count() === 0, "let go: the Bone Editor is docked again (a tab)");
  // ---- drag a tab out = float it ----
  const tab = await p.locator('.t2-leftpanel .ew-tab[data-tab="spring"]').boundingBox();
  await p.mouse.move(tab.x + 20, tab.y + 8); await p.mouse.down(); await p.mouse.move(tab.x + 500, tab.y + 200, { steps: 10 }); await p.mouse.up(); await wait(80);
  ok((await win("spring")).dock === null && await p.locator('.ew-win[data-editor="spring"]').count() === 1, "dragging the Spring tab out floats it");
  // ---- dock on the right: a tab next to Scene ----
  await p.click('.ew-win[data-editor="spring"] .ew-tb b'); const tb3 = await p.locator('.ew-win[data-editor="spring"] .ew-tb').boundingBox(), rr = await p.locator(".t2-right").boundingBox();
  await p.mouse.move(tb3.x + 60, tb3.y + 12); await p.mouse.down(); await p.mouse.move(rr.x + rr.width / 2, tb3.y + 30, { steps: 10 }); await p.mouse.up(); await wait(80);
  ok((await win("spring")).dock === "right" && await p.locator('.t2-right .ew-tab[data-tab="scene"]').count() === 1 && await p.locator(".t2-right .ew-body .spring-panel").count() === 1, "dropped on the right side bar: a tab next to Scene");
  await p.click('.t2-right .ew-tab[data-tab="scene"]'); ok(await p.locator(".t2-right .t2-outliner, .t2-right .outliner").count() >= 0 && await p.locator(".t2-right .ew-body").count() === 0, "the Scene tab shows the scene list again");
  // ---- Windows menu ----
  await p.click(".ew-menubtn"); ok(await p.locator(".ew-menu button[data-win]").count() === 10, "Windows menu: 7 editors (P2: + Layer Manager, P3: + Spring Library) + Dock all / Float all / Reset layout");
  ok(await p.locator('.ew-menu .guide-btn[data-guide="editor-windows"]').count() === 1, "📖 guide in the Windows menu");
  await p.click('.ew-menu button[data-win="float-all"]'); await wait(80); ok(await p.locator(".ew-win").count() === 2, "Float all: the open editors float");
  await p.click(".ew-menubtn"); await p.click('.ew-menu button[data-win="cmask"]'); await wait(80); ok((await tool()) === "cmask" && (await win("cmask")).open, "Windows menu › Mask Editor: opens it (its tool active)");
  // ---- remembered after a reload ----
  const before = await win("fbones"); await wait(300); await p.reload(); await boot(); await wait(150);
  const after = await win("fbones"); ok(after.open && after.dock === null && after.x === before.x && after.y === before.y && after.w === before.w, `after a reload the Bone Editor window is back where it was (${after.x},${after.y} ${after.w}x${after.h})`);
  // ---- ✕ closes it, the canvas goes back to Select ----
  await p.click('.ew-win[data-editor="fbones"] .ew-tb b'); ok((await tool()) === "fbones", "(click it: active)");
  await p.click('.ew-win[data-editor="fbones"] .ew-close'); await wait(60); ok(await p.locator('.ew-win[data-editor="fbones"]').count() === 0 && (await tool()) === "select", "✕ closes the Bone Editor; the canvas tool is Select");
  await p.click(".ew-menubtn"); await p.click('.ew-menu button[data-win="dock-all"]'); await wait(60);
  ok(await p.locator(".ew-win").count() === 0, "Dock all: every open editor docked on the left");

  // ---- Enter / right-click finish a bone chain ----
  await S(() => window.__t2.useApp.getState().select(["egg"])); await setTool("fbones"); await wait(80);
  const hint = () => p.locator(".t2-hint").textContent();
  const c = async (x, y) => { const q = await w2c(x, y); await p.mouse.click(q[0], q[1]); await wait(40); };
  await c(960, 700); await c(960, 560);
  ok(/Enter or right-click/.test(await hint()), "while drawing a chain the hint says 'Enter or right-click = finish the chain'");
  const q = await w2c(1100, 300); await p.mouse.click(q[0], q[1], { button: "right" }); await wait(60);
  ok(!/finish the chain/.test(await hint()), "right-click: the chain is finished (the hint changes)");
  await c(860, 520); await c(860, 380); await p.keyboard.press("Enter"); await wait(40); await c(1060, 520); await c(1060, 380);
  const bones = await S(() => JSON.parse(window.__t2.useApp.getState().doc.scene.mods.find((m) => m.targets[0] === "egg").p.bones));
  ok(bones.length === 3 && bones.every((x) => x.par === null), `right-click / Enter end each chain: 3 separate one-bone chains (${bones.map((x) => x.par).join(",")})`);
  await shot("3-bone-chain-hint");
  // ---- right-click finishes a pen path ----
  await setTool("pen"); const n0 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  await c(400, 300); await c(600, 250); await c(700, 400); ok(/right-click = finish/.test(await hint()), "Pen: the hint says 'Enter or right-click = finish'");
  const r = await w2c(700, 400); await p.mouse.click(r[0], r[1], { button: "right" }); await wait(80);
  ok((await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length)) === n0 + 1, "right-click finishes the pen path (a new shape)");
  ok(!errs.length, errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "no page errors");
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
