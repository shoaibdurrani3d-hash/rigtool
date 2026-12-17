// Shared helpers for the tutorial screenshot scripts (docs/tutorials/tN/shots.cjs).
// const T = require("../lib.cjs"); const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
//   S(fn, arg)            = page.evaluate (window.__t2 = the app: useApp, ...; import("/src/...") works inside)
//   await shot("03_name", [["css selector", "1"], [x, y, "2"], ...])   -> <dir>/03_name.png + its marks (centre of each
//                           element, or raw page pixels) saved into <dir>/shots.json  { "03_name": [[x, y, "1"], ...] }
//   await T.example(p, "fbben")   = open Character › ▶ Examples › that example (a new tab), playback stopped
//   await done()          = close the browser, print page errors
// The dev server must run at http://localhost:5200 (cd tooner2 && npx vite --port 5200 --strictPort).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
async function open(dir, o = {}) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((cm) => { try { localStorage.setItem("t2.charMode", cm); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "2d"); } catch {} }, o.charMode ?? "object");
  await p.goto("http://localhost:5200/"); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 90000 });
  if (o.mode) { await p.click(`button[data-mode="${o.mode}"]`); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForTimeout(800); }
  const S = (f, a) => p.evaluate(f, a), file = path.join(dir, "shots.json"), all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const shot = async (name, marks = [], wait = 700) => {
    await p.waitForTimeout(wait); const m = [];
    for (const k of marks) { if (typeof k[0] === "number") { m.push([k[0], k[1], k[2]]); continue; }
      const bb = await p.locator(k[0]).first().boundingBox().catch(() => null); if (bb) m.push([Math.round(bb.x + bb.width / 2), Math.round(bb.y + bb.height / 2), k[1]]); else console.log(`  mark not found: ${k[0]} (${name})`); }
    await p.screenshot({ path: path.join(dir, name + ".png") }); all[name] = m; fs.writeFileSync(file, JSON.stringify(all, null, 1)); console.log("shot", name, JSON.stringify(m));
  };
  const done = async () => { console.log(errs.join("\n") || "no page errors"); await b.close(); };
  return { b, p, S, shot, done, errs };
}
async function example(p, id) {
  await p.click('button[data-mode="character"]').catch(() => {}); await p.waitForTimeout(500);
  await p.click('[data-cmode="object"]').catch(() => {}); await p.waitForTimeout(300);
  await p.click(".char-examples-menu summary"); await p.waitForTimeout(300); await p.click(`.char-example[data-ex="${id}"]`); await p.waitForTimeout(3000);
  await p.evaluate(() => window.__t2.useApp.setState({ playing: false })); await p.waitForTimeout(300);
}
module.exports = { open, example };
