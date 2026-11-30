// Tooner 2 round 8f: asset templates. Open the Road / Mountains / Trees templates (new tabs with named layers + locked guides), draw into
// a layer, ⤓ Save as SVG (a real download), import the SVG into the library (real file input) and place it: the generator shows the
// drawing's layers with On / Off / Mix, hidden template layers start Off, switching a layer on / off changes the items.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5w.cjs   (SHOTS=1 saves docs/shots/ui/asset-template-*.png)
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const idle = async () => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); };
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  await p.keyboard.press("Escape");
  const tabs0 = await S(() => window.__t2.useApp.getState().tabs.length);
  ok(await p.locator("[data-asset-template]").count() === 8, "(1) 8 asset templates in Quick scenes");
  await p.click('[data-asset-template="tpl-road"]'); await idle();
  let st = await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; return { tabs: s.tabs.length, name: s.doc.meta.name, layers: sc.root.map((id) => [sc.nodes[id].name, sc.nodes[id].visible, sc.nodes[id].locked]) }; });
  ok(st.tabs === Math.max(tabs0, 1) + 1 || st.tabs === tabs0 + 1, `(1) the Road template opens in a new tab (${st.name})`);
  ok(JSON.stringify(st.layers.map((l) => l[0])) === JSON.stringify(["plain road", "dirt", "debris", "Guides (not exported)"]) && st.layers[3][2] === true, "(1) layers plain road -> dirt -> debris, guides locked on top");
  if (process.env.SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/asset-template-road.png" }); }
  // drawing in the template: a new rectangle becomes part of the document (and of the saved SVG)
  await p.keyboard.press("r"); let [x0, y0] = await w2c(700, 450), [x1, y1] = await w2c(760, 480);
  await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); await p.keyboard.press("Escape");
  const drawn = await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; return sc.root.length; });
  ok(drawn === 5, "(2) a drawn shape lands in the document (it saves too)");
  // ⤓ Save as SVG -> a download
  await p.keyboard.press("v"); await p.keyboard.press("Escape");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click(".svg-save")]);
  const file = path.join(os.tmpdir(), "t2-road-" + Date.now() + ".svg"); await dl.saveAs(file); const svg = fs.readFileSync(file, "utf8");
  ok(dl.suggestedFilename() === "Road.svg", `(3) ⤓ Save as SVG downloads ${dl.suggestedFilename()}`);
  ok(/data-name="plain road"/.test(svg) && /data-name="dirt"/.test(svg) && /data-name="debris"/.test(svg) && !/Base line/.test(svg) && /data-t2-cat="roads"/.test(svg), "(3) the SVG has a group per layer, no guides, the category");
  // the Trees template: hidden variant layers
  await p.click('[data-asset-template="tpl-trees"]'); await idle();
  const [dl2] = await Promise.all([p.waitForEvent("download"), p.click(".svg-save")]);
  const file2 = path.join(os.tmpdir(), "Trees-" + Date.now() + ".svg"); await dl2.saveAs(file2);
  ok((fs.readFileSync(file2, "utf8").match(/data-t2-hidden="1"/g) || []).length === 3, "(4) Trees: autumn leaves, snow and blossoms saved as hidden layers");
  if (process.env.SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: "docs/shots/ui/asset-template-trees.png" }); }
  // import into the library (any open category: the template's own category wins) and place it
  await p.click('[data-asset-template="tpl-mountains"]'); await idle();
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, nodes: {}, root: [] }, "clear"); });
  if (!(await p.locator("[data-cat]").first().isVisible())) await p.keyboard.press("v");
  await p.click('[data-cat="rocks"]'); await p.setInputFiles(".lib-file", [file2]); await p.waitForTimeout(400);
  const ua = await S(() => { const l = JSON.parse(localStorage.getItem("t2.lib") || localStorage.getItem("t2.mylib") || "[]"); const a = (Array.isArray(l) ? l : l.assets || []).slice(-1)[0]; return a ? { id: a.id, cat: a.cat, off: a.offLayers } : null; });
  ok(ua && ua.cat === "trees" && JSON.stringify(ua.off) === JSON.stringify(["autumn leaves", "snow", "blossoms"]), `(5) imported into Trees (the template's category), hidden layers off (${JSON.stringify(ua)})`);
  await p.click('[data-cat="trees"]'); await p.click(`[data-asset="${ua.id}"]`);
  const [px, py] = await w2c(800, 700); await p.mouse.click(px, py); await idle();
  const gid = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return sc.root.find((id) => sc.nodes[id].gen); });
  ok(!!gid, "(5) placed as a generator");
  await S((g) => window.__t2.useApp.getState().select([g]), gid); await p.keyboard.press("v"); await p.waitForTimeout(200);
  const rows = await p.locator(".gen-layer").evaluateAll((els) => els.map((e) => [e.getAttribute("data-layer"), e.querySelector(".on")?.getAttribute("data-v")]));
  ok(rows.length === 5 && rows[2][1] === "off" && rows[0][1] === "on", `(6) the generator lists the 5 layers, hidden ones Off (${rows.map((r) => r.join(":")).join(", ")})`);
  const layersNow = () => S((g) => { const sc = window.__t2.useApp.getState().doc.scene; return [...new Set(sc.nodes[g].children.map((c) => sc.nodes[c].name))]; }, gid);
  const n0 = (await layersNow()).length;
  await p.click('.gen-layer[data-layer="snow"] [data-v="on"]'); await idle();
  const opts = await S((g) => window.__t2.useApp.getState().doc.scene.nodes[g].gen.opts, gid);
  const n1 = (await layersNow()).length;
  ok(opts["lay:snow"] === "on" && n1 > n0, `(6) Snow On: the items get the snow caps (${n0} -> ${n1} part names)`);
  await p.click('.gen-layer[data-layer="summer leaves"] [data-v="off"]'); await p.click('.gen-layer[data-layer="autumn leaves"] [data-v="on"]'); await idle();
  ok((await S((g) => window.__t2.useApp.getState().doc.scene.nodes[g].gen.opts["lay:autumn leaves"], gid)) === "on", "(6) autumn leaves instead of summer ones");
  if (process.env.SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/asset-template-imported.png" }); }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
