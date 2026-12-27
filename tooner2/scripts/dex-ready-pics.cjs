// node scripts/dex-ready-pics.cjs -> src/data/dexReady.json: the Dexter builder's ready people (name, sex, a small picture) for
// Character › Create › Ready-made. Run it after the builder's people, clothes or drawing change (it opens the built character-builder.html).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), R = path.join(__dirname, "..");
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await p.goto("file://" + path.join(R, "docs/prototypes/dexter/character-builder.html"));
  const out = await p.evaluate(async () => {
    const L = window.__tn.list(), W = 132, H = 190;      // shown at half this size
    for (const [i, q] of L.entries()) {
      window.__tn.ready(i); const S = window.__fb.S, a = window.__tn.shot(), svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${a.box.join(" ")}" width="${W * 2}" height="${H * 2}"><rect x="-9999" y="-9999" width="29999" height="29999" fill="${S.col.bg}"/>${a.svg}</svg>`;
      const im = new Image(); im.src = "data:image/svg+xml;utf8," + encodeURIComponent(svg); await im.decode();
      const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, W, H); q.pic = c.toDataURL("image/webp", 0.82);
    }
    return L;
  });
  await b.close(); fs.writeFileSync(path.join(R, "src/data/dexReady.json"), JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n{") + "\n");
  console.log(out.map((q) => q.n + " " + Math.round(q.pic.length / 1024) + "k").join(" · "));
})();
