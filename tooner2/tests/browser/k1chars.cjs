// K1 (TOONER2_FEATURE_PLAN.md "K plan", mockup m15): Character mode > Object > Characters: ready-made (stick person, base character,
// + SVG...) and My characters; the editor's Finish step saves the character (100 x 100 front picture) and it lists under New character;
// clicking it puts a new copy on the stage; rename / delete; it is still there after a reload; the editor shows only the character.
// SHOT = screenshot folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { if (!sessionStorage.getItem("k1")) { for (const k of Object.keys(localStorage)) if (k.startsWith("t2.myChar")) localStorage.setItem(k, k === "t2.myChars" ? "[]" : ""); sessionStorage.setItem("k1", "1"); } localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  const boot = async () => { await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 }); await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-lib", { timeout: 15000 }); };
  const chars = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene; return sc.root.map((r) => sc.nodes[r]).filter((n) => n && n.extra && n.extra.rig).map((n) => ({ id: n.id, name: n.name, parts: n.extra.rig.parts.length, own: n.extra.rig.parts.every((q) => { let x = sc.nodes[q.node]; while (x && x.parent) { if (x.parent === n.id) return true; x = sc.nodes[x.parent]; } return false; }) })); });
  await p.goto(URL); await boot();
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], anim: { fps: 24, frames: 100, tracks: {} } } }); }); await wait(200);
  ok((await p.$$(".char-lib-item[data-ready]")).length === 3 && !!(await p.$(".char-lib-empty")), "(1) Ready-made: Stick person, Base character, + SVG…; My characters empty (a hint)");
  await p.click('.char-lib-item[data-ready="base"]'); await wait(300); await p.click('.char-lib-item[data-ready="stick"]'); await wait(300);
  let cs = await chars(); ok(cs.length === 2 && cs[0].name === "Base character" && cs[0].parts >= 10 && cs[0].own, "(1) clicking them adds the base character (rigged, " + (cs[0] && cs[0].parts) + " parts) and the stick person");
  // a scene object + a light: the editor must not show them
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene; a.setScene({ ...sc, lights: [{ id: "L1", kind: "point", x: 300, y: 300, color: "#ff0000", intensity: 1, radius: 400 }], nodes: { ...sc.nodes, envrect: { id: "envrect", kind: "shape", name: "Rect", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 900, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1600, h: 900 }, fill: { type: "solid", color: "#3355ff" }, stroke: null } }, root: [...sc.root, "envrect"] }, "env"); });
  await S((c) => window.__t2openCharEditor(c), cs[0].id); await p.waitForSelector(".ced-win"); await wait(300);
  const bgc = await p.$eval(".ced-bg", (e) => getComputedStyle(e).backgroundColor); ok(bgc === "rgb(20, 21, 25)", "(2) the editor covers the app (nothing of the scene shows around it): " + bgc);
  const blue = await p.$eval(".ced-stage canvas", (cv) => { const g = cv.getContext("webgl2") || cv.getContext("webgl"); if (!g) return -1; const w = g.drawingBufferWidth, h = g.drawingBufferHeight, px = new Uint8Array(4); let n = 0; for (let i = 1; i < 10; i++) { g.readPixels(Math.round(w * i / 10), Math.round(h * 0.08), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); if (px[2] > 200 && px[0] < 90) n++; } return n; }).catch(() => -2);
  ok(blue <= 0, "(2) the editor's stage shows only the character (no scene rectangle): " + blue);
  await p.click('.ced-step[data-step="finish"]'); await wait(300);
  ok(!!(await p.$(".ced-finish .ced-fin-pic img")) && (await p.$$(".ced-step")).length === 6, "(3) Finish: the last step (6), with the front-view picture");
  await p.fill(".ced-fin-name", "Hoodie guy"); if (SHOT) await p.screenshot({ path: SHOT + "/k1-finish.png" });
  await p.click(".ced-done"); await wait(600);
  ok(!(await p.$(".ced-win")), "(3) Done closes the editor");
  const mine = await p.$$eval(".char-lib-item.mine", (es) => es.map((e) => e.querySelector("span").textContent)); ok(mine.length === 1 && mine[0] === "Hoodie guy", "(3) saved: listed under My characters: " + JSON.stringify(mine));
  ok(await p.$eval(".char-lib-item.mine img", (e) => e.naturalWidth === 100 || e.width === 100), "(3) a 100 x 100 picture");
  await p.click(".char-lib-item.mine"); await wait(400); cs = await chars();
  ok(cs.length === 3 && cs[2].name === "Hoodie guy" && cs[2].own && cs[2].parts === cs[0].parts, "(4) click it: a new copy on the stage, its rig on its own parts");
  if (SHOT) await p.screenshot({ path: SHOT + "/k1-list.png" });
  await p.reload(); await boot(); await wait(300);
  ok((await p.$$(".char-lib-item.mine")).length === 1, "(5) still in My characters after a reload");
  await p.click(".char-lib-item.mine .char-lib-more"); await p.click('.char-lib-menu [data-act="rename"]'); await p.fill(".char-lib-name", "Renamed guy"); await p.press(".char-lib-name", "Enter"); await wait(300);
  ok((await p.$eval(".char-lib-item.mine span", (e) => e.textContent)) === "Renamed guy", "(6) Rename");
  await p.click(".char-lib-item.mine .char-lib-more"); await p.click('.char-lib-menu [data-act="delete"]'); ok(!!(await p.$(".char-lib-item.mine")), "(6) Delete asks first (Sure?)");
  await p.click('.char-lib-menu [data-act="delete"]'); await wait(300); ok(!(await p.$(".char-lib-item.mine")), "(6) Delete twice: gone");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
