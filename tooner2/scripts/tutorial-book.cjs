// Tutorial book PDF (owner 2026-12-17: "create complete tutorials on all the features you have added").
// usage: node scripts/tutorial-book.cjs <book.json> <out.pdf>
// book.json: { "title", "sub", "date", "chapterFiles": ["chapters/t1.json", ...] (optional), "contents": [ { "n", "t", "d", "covers", "status" } ],
//   "chapters": [ { "n", "t", "intro", "make", "uses": [..], "time", "before": [..],
//     "steps": [ { "t", "text", "img": { "src", "crop": [x0,y0,x1,y1], "marks": [[x, y, "1"], ...], "w": 100 }, "tip" } ],
//     "try": [..], "fix": [[problem, fix], ..], "more": [..] } ] }
// marks / crop are in the picture's own pixels; a mark is a red numbered circle (the step text says what it is).
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");      // **bold** in texts
const size = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };      // PNG width / height
function fig(i) {
  const [W, H] = size(i.src), [x0, y0, x1, y1] = i.crop ?? [0, 0, W, H], cw = x1 - x0, ch = y1 - y0, data = "data:image/png;base64," + fs.readFileSync(i.src).toString("base64");
  const marks = (i.marks ?? []).map(([x, y, l]) => `<span class="mk" style="left:${((x - x0) / cw) * 100}%;top:${((y - y0) / ch) * 100}%">${esc(l)}</span>`).join("");
  return `<figure style="width:${i.w ?? 100}%"><div class="crop" style="aspect-ratio:${cw}/${ch}"><img src="${data}" style="width:${(W / cw) * 100}%;left:${(-x0 / cw) * 100}%;top:${(-y0 / ch) * 100}%">${marks}</div>${i.cap ? `<figcaption>${md(i.cap)}</figcaption>` : ""}</figure>`;
}
(async () => {
  const [inp, out] = process.argv.slice(2); if (!inp || !out) { console.log("usage: node scripts/tutorial-book.cjs <book.json> <out.pdf>"); process.exit(1); }
  const B = JSON.parse(fs.readFileSync(inp, "utf8")), base = path.dirname(path.resolve(inp)), abs = (s) => (path.isAbsolute(s) ? s : path.join(base, s));
  if (B.chapterFiles) B.chapters = [...(B.chapters ?? []), ...B.chapterFiles.filter((f) => fs.existsSync(abs(f))).map((f) => JSON.parse(fs.readFileSync(abs(f), "utf8")))].sort((x, y) => Number(x.n) - Number(y.n));      // one file per tutorial (chapters/tN.json), image paths relative to book.json
  const chap = (c) => `<section class="chap"><div class="chead"><span class="cn">Tutorial ${esc(c.n)}</span><h1>${md(c.t)}</h1></div>
    <p class="intro">${md(c.intro)}</p>
    <div class="facts">${c.make ? `<div><b>You will make</b>${md(c.make)}</div>` : ""}${c.uses ? `<div><b>You will use</b>${c.uses.map(md).join(" · ")}</div>` : ""}${c.time ? `<div><b>Time</b>${md(c.time)}</div>` : ""}</div>
    ${c.before ? `<div class="box"><b>Before you start</b><ul>${c.before.map((x) => `<li>${md(x)}</li>`).join("")}</ul></div>` : ""}
    ${(c.steps ?? []).map((s, k) => `<div class="step"><div class="sh"><span class="sn">${k + 1}</span><h3>${md(s.t)}</h3></div>${s.text ? `<p>${md(s.text)}</p>` : ""}${s.list ? `<ul>${s.list.map((x) => `<li>${md(x)}</li>`).join("")}</ul>` : ""}${s.img ? fig({ ...s.img, src: abs(s.img.src) }) : ""}${s.tip ? `<div class="tip">💡 ${md(s.tip)}</div>` : ""}</div>`).join("")}
    ${c.try ? `<div class="box try"><b>Try this next</b><ul>${c.try.map((x) => `<li>${md(x)}</li>`).join("")}</ul></div>` : ""}
    ${c.fix ? `<div class="box"><b>If something looks wrong</b><table>${c.fix.map(([a, b]) => `<tr><td>${md(a)}</td><td>${md(b)}</td></tr>`).join("")}</table></div>` : ""}
    ${c.more ? `<div class="box more"><b>Learn more</b><ul>${c.more.map((x) => `<li>${md(x)}</li>`).join("")}</ul></div>` : ""}</section>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 15mm 14mm; }
    body { font: 10.5pt/1.45 "Segoe UI", Arial, sans-serif; color: #222; margin: 0; }
    .cover { height: 255mm; display: flex; flex-direction: column; justify-content: center; border-left: 10px solid #5b3a8c; padding-left: 14mm; page-break-after: always; }
    .cover h1 { font-size: 30pt; color: #3d2463; margin: 0 0 8px; } .cover .sub { font-size: 13pt; color: #555; max-width: 150mm; } .cover .meta { color: #888; margin-top: 18px; }
    .cover img { max-height: 90mm; align-self: flex-start; margin-bottom: 10mm; }
    .toc { page-break-after: always; } .toc h1 { color: #3d2463; font-size: 20pt; }
    .toc table { width: 100%; border-collapse: collapse; } .toc td { border-bottom: 1px solid #e3e3e3; padding: 6px 4px; vertical-align: top; font-size: 9.5pt; }
    .toc td.n { width: 9mm; font-weight: 700; color: #5b3a8c; font-size: 12pt; } .toc td.t b { font-size: 10.5pt; } .toc .cv { color: #777; font-size: 8.5pt; display: block; margin-top: 2px; }
    .st { display: inline-block; font-size: 8pt; padding: 1px 6px; border-radius: 8px; background: #eee; color: #666; white-space: nowrap; } .st.done { background: #e2f6e9; color: #1d7a42; }
    .chap { page-break-before: always; }
    .chead { border-bottom: 3px solid #5b3a8c; margin-bottom: 8px; } .cn { color: #8a6cc0; font-weight: 700; font-size: 10pt; text-transform: uppercase; letter-spacing: .05em; }
    .chead h1 { font-size: 19pt; color: #3d2463; margin: 2px 0 6px; } .intro { font-size: 11pt; }
    .facts { display: flex; gap: 10px; margin: 8px 0; } .facts div { flex: 1; background: #f6f3fb; border-radius: 6px; padding: 6px 8px; font-size: 9.5pt; } .facts b { display: block; color: #5b3a8c; }
    .box { background: #f7f7f7; border-left: 4px solid #bbb; padding: 6px 10px; margin: 10px 0; break-inside: avoid; } .box b { color: #333; } .box ul { margin: 4px 0; padding-left: 18px; }
    .box.try { border-color: #3d9b62; background: #f0faf4; } .box.more { border-color: #4d7fd0; background: #f1f5fc; }
    .box table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } .box td { border-top: 1px solid #ddd; padding: 4px; vertical-align: top; } .box td:first-child { width: 42%; color: #a33; }
    .step { margin: 12px 0 6px; break-inside: avoid; page-break-inside: avoid; } .sh { display: flex; align-items: center; gap: 8px; break-after: avoid; } .sn { background: #5b3a8c; color: #fff; border-radius: 50%; width: 22px; height: 22px; text-align: center; line-height: 22px; font-weight: 700; flex: none; }
    .step h3 { margin: 0; font-size: 12pt; color: #3d2463; } .step p { margin: 4px 0 4px 30px; } .step ul { margin: 2px 0 4px 30px; }
    figure { margin: 6px 0 4px 30px; max-width: calc(100% - 30px); break-inside: avoid; } .crop { position: relative; overflow: hidden; border: 1px solid #ccc; border-radius: 4px; max-height: 150mm; }
    .crop img { position: absolute; display: block; max-width: none; }
    .mk { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; background: #e0302a; color: #fff; font: 700 11px/20px Arial; text-align: center; box-shadow: 0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.5); }
    figcaption { font-size: 8.5pt; color: #666; margin-top: 2px; }
    .tip { margin: 4px 0 4px 30px; background: #fff8e1; border-radius: 4px; padding: 4px 8px; font-size: 9.5pt; }
  </style></head><body>
  <div class="cover">${B.cover ? `<img src="data:image/png;base64,${fs.readFileSync(abs(B.cover)).toString("base64")}">` : ""}<h1>${md(B.title)}</h1><div class="sub">${md(B.sub)}</div><div class="meta">${esc(B.date)}</div></div>
  ${B.contents ? `<div class="toc"><h1>Contents</h1><table>${B.contents.map((c) => `<tr><td class="n">${esc(c.n)}</td><td class="t"><b>${md(c.t)}</b> <span class="st${c.status === "done" ? " done" : ""}">${esc(c.status ?? "")}</span><br>${md(c.d)}<span class="cv">Covers: ${md(c.covers)}</span></td></tr>`).join("")}</table></div>` : ""}
  ${(B.chapters ?? []).map(chap).join("")}</body></html>`;
  const b = await chromium.launch(), p = await b.newPage(); await p.setContent(html, { waitUntil: "load" });
  await p.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true }); await b.close(); console.log("wrote " + out);
})();
