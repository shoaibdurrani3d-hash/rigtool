// Face sets (face rig v2): reads the owner's sheets in assets/face-sheets and writes src/data/faceSets.json.
// - LipSync.svg: 12 mouths (4 x 3 grid) with their letter labels below. Each mouth keeps its ORIGINAL path data (pixel exact); the
//   labels are dropped. Item = { name, paths: [{ d, fill }], box } in sheet units; the app centres / scales each item at run time.
// - traced sheets (scripts/trace-face-sheets.cjs output, assets/face-sheets/traced/*.json) are merged in when present.
// Run: node scripts/import-face-sets.cjs   (needs the pre-installed Playwright Chromium to measure the paths)
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, ".."), SHEETS = path.join(ROOT, "assets", "face-sheets"), OUT = path.join(ROOT, "src", "data", "faceSets.json");
const VISEMES = ["AEI", "L", "QW", "TH", "N", "CDGKNRSTXYZ", "BMP", "FV", "EE", "O", "U", "CHJSH"];
const LABELS = ["A, E, I", "L", "Q, W", "TH", "N", "C D G K N R S T X Y Z", "B, M, P", "F, V", "EE", "O", "U", "CH, J, SH"];
(async () => {
  const svg = fs.readFileSync(path.join(SHEETS, "LipSync.svg"), "utf8");
  const b = await chromium.launch(), p = await b.newPage();
  await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  const paths = await p.evaluate(() => [...document.querySelectorAll("path")].map((el) => { const bb = el.getBBox(); return { d: el.getAttribute("d"), fill: getComputedStyle(el).fill, box: [bb.x, bb.y, bb.x + bb.width, bb.y + bb.height] }; }));
  await b.close();
  const hex = (c) => { const m = c.match(/\d+/g); return m ? "#" + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, "0")).join("") : c; };
  // rows: mouths sit in these bands, the labels between them
  const bands = [[0, 255], [515, 775], [1025, 1285]], colW = 2333.14 / 4, items = VISEMES.map((v, i) => ({ name: v, label: LABELS[i], paths: [], box: [Infinity, Infinity, -Infinity, -Infinity] }));
  for (const q of paths) {
    const cy = (q.box[1] + q.box[3]) / 2, cx = (q.box[0] + q.box[2]) / 2, row = bands.findIndex(([a, z]) => cy >= a && cy <= z); if (row < 0) continue;      // a label letter
    const it = items[row * 4 + Math.min(3, Math.floor(cx / colW))];
    it.paths.push({ d: q.d, fill: hex(q.fill) }); it.box = [Math.min(it.box[0], q.box[0]), Math.min(it.box[1], q.box[1]), Math.max(it.box[2], q.box[2]), Math.max(it.box[3], q.box[3])];
  }
  // a path's fill draws under the next ones: keep the sheet's order (black first, then white teeth, pink tongue)
  const sets = [{ id: "lipsync", part: "mouth", label: "Lip-sync mouths (12)", source: "LipSync.svg", visemes: Object.fromEntries(VISEMES.map((v, i) => [v, i])), items }];
  const traced = path.join(SHEETS, "traced");
  if (fs.existsSync(traced)) for (const f of fs.readdirSync(traced).filter((x) => x.endsWith(".json")).sort()) sets.push(...JSON.parse(fs.readFileSync(path.join(traced, f), "utf8")));
  fs.writeFileSync(OUT, JSON.stringify({ sets }));
  console.log("wrote", OUT, sets.map((s) => `${s.id}: ${s.items.length}`).join(", "), (fs.statSync(OUT).size / 1024).toFixed(0) + " KB");
  for (const it of items) console.log(it.name, it.paths.length, "paths", it.box.map((v) => Math.round(v)).join(","));
})();
