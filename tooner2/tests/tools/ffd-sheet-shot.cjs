// screenshot an FFD sheet: node tests/tools/ffd-sheet-shot.cjs IN.html OUT.png
const { chromium } = require("playwright");
(async () => { const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1740, height: 600 } }); await p.goto("file://" + require("path").resolve(process.argv[2])); await p.screenshot({ path: process.argv[3], fullPage: true }); await b.close(); })();
