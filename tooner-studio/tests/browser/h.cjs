// Shared helpers for the real-pointer browser checks (Playwright + Chromium, Vite dev server on :5199).
// Run: cd tooner-studio && (npx vite --port 5199 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/phase14m-input.cjs
const { chromium } = require("playwright");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
async function open(w = 1500, h = 900) {
  const b = await chromium.launch({ args: process.env.URL && /^file:/.test(process.env.URL) ? ["--allow-file-access-from-files"] : [] }); const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", (e) => { fails++; console.log("PAGEERROR", e.message); });
  await p.goto(process.env.URL || `http://localhost:${process.env.PORT || 5199}/`); await p.waitForFunction((hook) => window.__tooner && (!hook || window.__toonerVp), !process.env.NOHOOK, { timeout: 15000 }); await p.waitForTimeout(500);
  return { b, p };
}
const cvShot = async (p) => (await p.locator(".viewport canvas").first().screenshot()).toString("base64");
// run code in the page with the engine modules available
const fs = require("fs"), path = require("path");
const asset = (n) => fs.readFileSync(path.join(__dirname, "..", "..", "examples", "assets", n), "utf8");
const mods = (p, fn, arg) => p.evaluate(async ([src, a]) => {
  const M = window.__mods && !window.__DEV_IMPORTS ? await window.__mods() : {
    project: await import("/src/engine/project.ts"), svg: await import("/src/rig/svg.ts"), bones: await import("/src/rig/bones.ts"),
    vl: await import("/src/engine/vectorLayers.ts"), skel: await import("/src/rig/skeleton.ts"), tracks: await import("/src/engine/tracks.ts"),
    groups: await import("/src/engine/groups.ts"), split: await import("/src/engine/vectorSplit.ts"),
  };
  return await (0, eval)("(" + src + ")")(M, window.__tooner, a);
}, [fn.toString(), arg]);
const client = (p, x, y) => p.evaluate(([x, y]) => window.__toonerVp.client(x, y), [x, y]);
// a real pointer drag, comp px or client px; steps in between
async function drag(p, pts, o = {}) {
  const [a, ...rest] = pts;
  await p.mouse.move(a.x, a.y); await p.mouse.down({ button: o.button || "left" });
  for (const q of rest) await p.mouse.move(q.x, q.y, { steps: o.steps || 6 });
  await p.mouse.up({ button: o.button || "left" });
  await p.waitForTimeout(150);
}
const done = async (b) => { await b.close(); console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0); };
module.exports = { asset, ok, open, cvShot, mods, client, drag, done };
