// Tooner 2 round 7 phase 7a: Text Motion - the X tool adds a block, the editor changes text / looks / style / animation, built-in fonts
// load in the page and the raster workers, letters animate in over frames (hidden before the start, settled after), count-up numbers.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5o.cjs   (SHOTS=1 saves docs/shots/ui/text-motion*.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const bg = { id: "Bg", kind: "shape", name: "Bg", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1920, h: 1080 }, fill: { type: "solid", color: "#2a3048" }, stroke: null };
  await S((bg) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { Bg: bg }, root: ["Bg"], lights: [], anim: { fps: 24, frames: 120, tracks: {} }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select" }); }, bg);
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  ok(await S(() => document.fonts.check("700 40px 'T2 Luckiest Guy'") && document.fonts.check("400 40px 'T2 UnifrakturMaguntia'")), "(0) the built-in fonts are loaded");
  // (1) X + click = a block at the click, selected, editor shown
  await p.keyboard.press("Alt+t"); const [cx, cy] = await S(() => window.__t2.worldToClient(960, 540)); await p.mouse.click(cx, cy);
  const gid = await S(() => window.__t2.useApp.getState().selection[0]);
  ok(!!gid && (await S((id) => !!window.__t2.useApp.getState().doc.scene.nodes[id].extra?.tm, gid)) && (await p.locator(".tm-editor").isVisible()), "(1) X then click adds a Text motion block, selected, with its editor");
  const faces = () => S((id) => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[id].children.map((c) => s.nodes[c]).filter((n) => n.extra.tmu.layer === "face").map((n) => n.geom.text); }, gid);
  await p.fill(".tm-text", "Gods {can't} fight"); ok((await faces()).join("") === "GODSCAN'TFIGHT", `(2) typing the text rebuilds one shape per letter, CAPS on (${(await faces()).join("")})`);
  const accent = await S((id) => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[id].children.map((c) => s.nodes[c]).filter((n) => n.extra.tmu.layer === "face" && n.geom.text === "C")[0].fill.color; }, gid);
  ok(accent === "#e8433a", `(2) {braced} words get the accent colour (${accent})`);
  // (3) animation over frames: start at 10, pop letters
  await p.click('.tm-tabs [data-v="anim"]'); await p.fill(".tm-at", "10"); await p.fill(".tm-hold", "200");
  const row = Array.from({ length: 50 }, (_, k) => [560 + k * 16, 540]), bright = (q) => q.filter((c) => c[0] + c[1] + c[2] > 600).length;
  await S(() => window.__t2.useApp.getState().setFrame(5)); const f5 = bright(await probe(row));
  await S(() => window.__t2.useApp.getState().setFrame(60)); const f60 = bright(await probe(row));
  await S(() => window.__t2.useApp.getState().setFrame(16)); const f16 = bright(await probe(row));
  ok(f5 === 0 && f60 > 8, `(3) hidden before its start frame, shown after (${f5} -> ${f60} bright samples)`);
  ok(f16 > 0 && f16 < f60, `(3) part-way: only the first letters are in (${f16})`);
  // (4) a look: retro (extrude layers, font), then words + slide up
  await p.click('.tm-tabs [data-v="text"]'); await p.click('[data-look="retro"]');
  const sp = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.tm, gid);
  const ext = await S((id) => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[id].children.filter((c) => s.nodes[c].extra.tmu.layer === "extrude").length; }, gid);
  ok(sp.style.font === "anton" && sp.text === "Gods {can't} fight" && ext > 0, `(4) a look restyles the block and keeps the text (font ${sp.style.font}, ${ext} extrude shapes)`);
  ok((await S((id) => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[s.nodes[id].children.find((c) => s.nodes[c].extra.tmu.layer === "face")].geom.font; }, gid)).includes("T2 Anton"), "(4) the letters use the built-in font");
  await p.click('.tm-tabs [data-v="anim"]'); await p.click('.tm-unit [data-v="word"]'); ok((await faces()).length === 3, "(5) Words: one unit per word");
  await p.click('.tm-in [data-p="slideUp"]'); ok((await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.tm.anim.inP, gid)) === "slideUp", "(5) In preset: Slide up");
  // (6) count up
  await p.click('.tm-tabs [data-v="text"]'); await p.click('[data-look="counter"]', { modifiers: ["Shift"] });
  const cs = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.tm, gid); ok(cs.text === "4,200" && cs.anim.inP === "count", "(6) Shift+click a look takes its sample too (Counter: 4,200)");
  await S(() => window.__t2.useApp.getState().setFrame(100)); const end = await probe(row); await S(() => window.__t2.useApp.getState().setFrame(22)); const midc = await probe(row);
  ok(JSON.stringify(end) !== JSON.stringify(midc), "(6) the number is drawn differently while counting");
  // (7) undo is one step per edit; preview plays
  await p.click(".tm-preview"); ok(await S(() => window.__t2.useApp.getState().playing && window.__t2.useApp.getState().timeline), "(7) ▶ Preview opens the timeline and plays"); await S(() => window.__t2.useApp.setState({ playing: false }));
  if (process.env.SHOTS) {
    // a sheet of looks, settled, and the same mid-animation
    await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; const keep = { Bg: sc.nodes.Bg }; s.loadDoc({ ...s.doc, scene: { ...sc, nodes: keep, root: ["Bg"], anim: { fps: 24, frames: 200, tracks: {} } } }); });
    const looks = [["headline", 420, 170], ["retro", 1420, 230], ["chapter", 960, 470], ["comic", 380, 520], ["neon", 1500, 560], ["stamp", 420, 820], ["typewriter", 1000, 760], ["classic", 1000, 930], ["glitch", 1500, 860]];
    await S(() => window.__t2.useApp.getState().setFrame(0));
    for (const [id, x, y] of looks) { await p.keyboard.press("Alt+t"); const [px, py] = await S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]); await p.mouse.click(px, py); await p.click(`[data-look="${id}"]`, { modifiers: ["Shift"] }); await p.click('.tm-tabs [data-v="style"]'); await p.fill(".tm-size", id === "chapter" ? "110" : "76"); await p.click('.tm-tabs [data-v="anim"]'); await p.fill(".tm-at", "0"); if (await p.locator(".tm-hold").count()) await p.fill(".tm-hold", "5000"); await p.click('.tm-tabs [data-v="text"]'); }
    await S(() => window.__t2.useApp.getState().select([])); await S(() => window.__t2.useApp.getState().setFrame(120)); await probe([[0, 0]]); await p.waitForTimeout(500); await p.screenshot({ path: "docs/shots/ui/text-motion.png" });
    await S(() => window.__t2.useApp.getState().setFrame(12)); await probe([[0, 0]]); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/text-motion-mid.png" });
  }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
