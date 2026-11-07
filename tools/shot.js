// Screenshot an HTML file: node tools/shot.js in.html out.png [width]
var { chromium } = require("playwright");
(async function () {
    var b = await chromium.launch();
    var pg = await b.newPage({ viewport: { width: +(process.argv[4] || 1300), height: 900 }, deviceScaleFactor: 1 });
    await pg.goto("file://" + require("path").resolve(process.argv[2]));
    await pg.screenshot({ path: process.argv[3], fullPage: true });
    await b.close();
})();
