// Build notes PDF (owner 2026-12-12: "make a pdf with each build you create that include what you did on this build").
// usage: node scripts/build-notes-pdf.cjs <notes.json> <out.pdf>
// notes.json: { "title": "...", "build": "Tooner2-Setup-x64-<date>-<name>.zip", "commit": "abc1234", "date": "2026-12-12",
//   "sections": [ { "h": "What changed", "items": ["...", "..."] }, { "h": "How to test", "steps": ["...", "..."] } ],
//   "images": [ { "src": "/abs/path.png", "caption": "..." } ] }
// items = bullet list, steps = numbered list; images are embedded (data URIs), one per block, full page width.
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
(async () => {
  const [inp, out] = process.argv.slice(2); if (!inp || !out) { console.log("usage: node scripts/build-notes-pdf.cjs <notes.json> <out.pdf>"); process.exit(1); }
  const n = JSON.parse(fs.readFileSync(inp, "utf8"));
  const img = (i) => { const ext = path.extname(i.src).slice(1).toLowerCase(), b = fs.readFileSync(i.src).toString("base64"); return `<figure><img src="data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b}"/><figcaption>${esc(i.caption || "")}</figcaption></figure>`; };
  // the heading stays with the text, or with the FIRST picture (a whole section of tall pictures could not fit one page)
  const body = (s) => (s.text ? `<p>${esc(s.text)}</p>` : "") + (s.items ? `<ul>${s.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "") + (s.steps ? `<ol>${s.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : "");
  const sec = (s) => { const im = s.images || [], txt = body(s); return txt ? `<h2>${esc(s.h)}</h2>${txt}${im.map(img).join("")}` : `<section class="keep"><h2>${esc(s.h)}</h2>${im.length ? img(im[0]) : ""}</section>${im.slice(1).map(img).join("")}`; };
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font: 11pt/1.45 "Segoe UI", Arial, sans-serif; color: #222; margin: 0; }
    header { border-bottom: 3px solid #5b3a8c; padding-bottom: 8px; margin-bottom: 14px; }
    h1 { font-size: 20pt; margin: 0 0 4px; color: #3d2463; } .meta { color: #666; font-size: 9.5pt; }
    h2 { font-size: 13pt; color: #3d2463; margin: 18px 0 6px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
    li { margin: 3px 0; } figure { margin: 10px 0; page-break-inside: avoid; } img { display: block; max-width: 100%; max-height: 200mm; width: auto; height: auto; margin: 0 auto; border: 1px solid #ccc; }
    .keep { break-inside: avoid; page-break-inside: avoid; } h2 { break-after: avoid; }
    figcaption { font-size: 9pt; color: #555; margin-top: 3px; }
  </style></head><body><header><h1>${esc(n.title)}</h1><div class="meta">${esc(n.date || "")}${n.build ? " · installer " + esc(n.build) : ""}${n.commit ? " · commit " + esc(n.commit) : ""}</div></header>
  ${(n.sections || []).map(sec).join("")}${(n.images || []).map(img).join("")}</body></html>`;
  const b = await chromium.launch(), p = await b.newPage(); await p.setContent(html, { waitUntil: "load" });
  await p.pdf({ path: out, format: "A4", margin: { top: "16mm", bottom: "16mm", left: "14mm", right: "14mm" }, printBackground: true });
  await b.close(); console.log("wrote " + out);
})();
