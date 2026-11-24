// Flicker check that works on any Tooner 2 version: drag out a rectangle with the real mouse and take a REAL screenshot of the viewport at every
// mouse move; prints the colour under the middle of the shape being drawn for each step (OUT=dir keeps the PNGs; the analysis is done in Python).
// Run: URL=http://localhost:5200/ OUT=/tmp/f NODE_PATH=/opt/node-tools/node_modules node tests/browser/flicker.cjs
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
(async () => {
  const OUT = process.env.OUT || "/tmp/flicker"; fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.goto(process.env.URL || "http://localhost:5200/"); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const w2c = (x, y) => p.evaluate(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  await p.keyboard.press("r");
  await p.mouse.move(...(await w2c(400, 300))); await p.mouse.down();
  for (let i = 1; i <= 16; i++) {
    const x = 400 + i * 30, y = 300 + i * 18;
    await p.mouse.move(...(await w2c(x, y)));
    const m = await w2c((400 + x) / 2, (300 + y) / 2);
    await p.screenshot({ path: path.join(OUT, `step${String(i).padStart(2, "0")}.png`), clip: { x: m[0] - 2, y: m[1] - 2, width: 5, height: 5 } });
  }
  await p.mouse.up();
  await b.close();
})();
