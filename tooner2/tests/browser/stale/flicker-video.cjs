// The owner's flicker, reproduced like his screen recording: record a VIDEO of a fast real-mouse drag that creates a rectangle and count the frames
// in which the shape being drawn is missing. Run: URL=... OUT=dir NODE_PATH=/opt/node-tools/node_modules node tests/browser/flicker-video.cjs  (then analyse the .webm)
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const OUT = process.env.OUT || "/tmp/flv"; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: OUT, size: { width: 1600, height: 900 } } });
  const p = await ctx.newPage();
  await p.goto(process.env.URL || "http://localhost:5200/"); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady);
  await p.keyboard.press("Home"); await p.waitForTimeout(800);
  const w2c = (x, y) => p.evaluate(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probeAt = await w2c(420, 315);
  fs.writeFileSync(OUT + "/probe.json", JSON.stringify(probeAt));
  await p.keyboard.press("r");
  const a = await w2c(400, 300);
  await p.mouse.move(...a); await p.mouse.down();
  const start = Date.now();
  for (let i = 1; i <= 120; i++) { const q = await w2c(400 + i * 6, 300 + i * 4); await p.mouse.move(...q); }      // fast: no waits between moves
  fs.writeFileSync(OUT + "/drag-ms.txt", String(Date.now() - start));
  await p.mouse.up(); await p.waitForTimeout(500);
  await ctx.close(); await b.close();
})();
