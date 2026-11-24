// Phase 12A end-to-end: the GPU stage. One three.js scene for frames with 3D models: a character's depth is decided
// per pixel against the set (in front of the glass before it breaks), 3D objects are picked with a click, outlined
// and moved / turned / scaled with a world-axis gizmo, picking still works after zooming the view (3D follows the
// 2D zoom), and a flat rig is a paper cut-out in the world: orbiting the view narrows it instead of turning it.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase12a");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
spawnSync(require("electron"), ["--no-sandbox", root, "--script", path.join(root, "examples/window.story.txt"), "--save", path.join(out, "window.tooner")], { cwd: root, encoding: "utf8", timeout: 600000 });

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
await page.evaluate((s) => window.__tooner.setState({ project: JSON.parse(s) }), fs.readFileSync(path.join(out, "window.tooner"), "utf8"));
const setT = async (t) => { await page.evaluate((t) => window.__tooner.getState().setTime(t), t); await page.waitForTimeout(900); };
await setT(3.6); await page.waitForTimeout(1500);
const canvas = page.locator(".viewport canvas"), box = await canvas.boundingBox();
const client = (q) => page.evaluate(([x, y]) => { const v = window.__toonerView; return { x: v.ox + x * v.sc, y: v.oy + y * v.sc }; }, [q.x, q.y]).then((c) => ({ x: box.x + c.x, y: box.y + c.y }));
const greenish = () => page.evaluate(() => { const c = document.querySelector(".viewport canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2] + 20) n++; return n; });
ok(await greenish() > 20000, "the set draws through the GPU stage");
await canvas.screenshot({ path: path.join(out, "stage.png") });

// ---- depth per pixel: before the glass breaks, Rusty is in front of it (not behind it like the old cover passes)
await setT(1.85);
const H = await page.evaluate(() => window.__toonerHits.find((h) => h.kind === "rig"));
ok(!!H && Object.keys(H.joints).length > 5, "Rusty is drawn as a card in the 3D scene, with his joints for picking");
await canvas.screenshot({ path: path.join(out, "through_window.png") });
const helmet = await page.evaluate((H) => {
  // his head on screen: helmet red shows (not washed out behind the glass)
  const c = document.querySelector(".viewport canvas"), v = window.__toonerView, dpr = window.devicePixelRatio || 1, x = c.getContext("2d");
  const hx = (v.ox + H.head.x * v.sc) * dpr, hy = (v.oy + H.head.y * v.sc) * dpr, r = 60 * v.sc * dpr;
  const d = x.getImageData(Math.max(0, hx - r), Math.max(0, hy - r * 1.6), r * 2, r * 2).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 80) n++; return n;
}, H);
ok(helmet > 30, "…and his red helmet shows in full colour in front of the glass (" + helmet + " px)");

// ---- pick a 3D object, outline, gizmo
await setT(3.6);
const glassPt = await page.evaluate(() => { const v = window.__toonerView; return null; });
await page.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.45);
await page.waitForTimeout(700);
const selName = () => page.evaluate(() => { const s = window.__tooner.getState(); return s.project.layers.find((l) => l.id === s.selection)?.name; });
const picked = await selName();
ok(picked === "Glass" || picked === "Wall", "a click on the window picks the 3D object under it (" + picked + ")");
await page.keyboard.press("g"); await page.waitForTimeout(600);
const G = await page.evaluate(() => window.__toonerGiz3);
ok(G && G.mode === "move" && G.ends.x && G.ends.y && G.ends.z, "G shows the move gizmo with X / Y / Z arrows along the world axes");
await canvas.screenshot({ path: path.join(out, "gizmo_move.png") });
const track = (k) => page.evaluate(([n, k]) => { const s = window.__tooner.getState(), L = s.project.layers.find((l) => l.name === n); const tr = L.tracks[k]; return tr?.length ? tr[tr.length - 1].v : null; }, [picked, k]);
const x0 = await track("x");
{
  const a = await client(G.o), e = await client(G.ends.x), mid = { x: (a.x + e.x) / 2, y: (a.y + e.y) / 2 };
  await page.mouse.move(mid.x, mid.y); await page.mouse.down(); await page.mouse.move(mid.x + (e.x - a.x) * 0.5, mid.y + (e.y - a.y) * 0.5, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
}
const x1 = await track("x");
ok(x1 !== null && x1 > (x0 ?? -1e9) + 5, `dragging the X arrow moves it along world X (${x0} -> ${x1})`);
const undo = await page.evaluate(() => { window.__tooner.getState().undo(); return true; });
await page.keyboard.press("s"); await page.waitForTimeout(600);
const S = await page.evaluate(() => window.__toonerGiz3);
ok(S && S.mode === "scale", "S switches to the scale gizmo");
{
  const a = await client(S.o), e = await client(S.ends.y);
  await page.mouse.move(e.x, e.y); await page.mouse.down(); await page.mouse.move(e.x + (e.x - a.x) * 0.5, e.y + (e.y - a.y) * 0.5, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
}
const sc1 = await track("scale");
ok(sc1 !== null && sc1 > 1.2, "dragging a scale cube outward scales it up (" + sc1 + ")");
await page.keyboard.press("r"); await page.waitForTimeout(600);
const R = await page.evaluate(() => window.__toonerGiz3);
ok(R && R.mode === "rotate" && R.rings.y.length > 10, "R shows rings about each world axis");
await canvas.screenshot({ path: path.join(out, "gizmo_rotate.png") });

// ---- zoom the view: the 3D scene follows (picking at the same object still finds it)
await page.evaluate(() => window.__tooner.getState().select(null));
await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(250); }
await page.waitForTimeout(800);
await canvas.screenshot({ path: path.join(out, "zoomed.png") });
const zoomed = await page.evaluate(() => window.__toonerView.sc);
const Gz = await page.evaluate((n) => { const s = window.__tooner.getState(); return s.project.layers.find((l) => l.name === n)?.id; }, picked);
await page.evaluate((id) => window.__tooner.getState().select(id), Gz); await page.waitForTimeout(600);
const Go = await page.evaluate(() => window.__toonerGiz3);
if (Go) {
  // halfway up the Y arrow (a pane stands up from its base), kept inside the view
  const c0 = await client({ x: (Go.o.x + Go.ends.y.x) / 2, y: (Go.o.y + Go.ends.y.y) / 2 });
  const c = { x: Math.max(box.x + 4, Math.min(box.x + box.width - 4, c0.x)), y: Math.max(box.y + 4, Math.min(box.y + box.height - 4, c0.y)) };
  console.log("   zoom", zoomed.toFixed(2), "click at", Math.round(c.x - box.x), Math.round(c.y - box.y));
  await page.evaluate(() => window.__tooner.getState().select(null)); await page.waitForTimeout(300);
  await page.mouse.click(c.x, c.y); await page.waitForTimeout(600);
}
ok((await selName()) === picked, "after zooming the view, clicking the same object still picks it (3D follows the zoom)");

// ---- orbit: a flat rig is a cut-out standing in the world
await page.evaluate(() => { const s = window.__tooner.getState(); s.select(null); });
await setT(0.6);
await page.evaluate(() => window.__tooner.getState().setCameraMode(true)); await page.waitForTimeout(600);
const base = await page.evaluate(() => window.__tooner.getState().viewCam);
const widthAt = async (dy) => {
  await page.evaluate(([b, dy]) => window.__tooner.getState().setViewCam({ ...b, yaw: b.yaw + dy }), [base, dy]); await page.waitForTimeout(900);
  return page.evaluate(() => { const h = window.__toonerHits.find((q) => q.kind === "rig"); if (!h) return 0; const xs = Object.values(h.joints).map((q) => q.x); return Math.max(...xs) - Math.min(...xs); });
};
const w0 = await widthAt(0), w60 = await widthAt(60);
await canvas.screenshot({ path: path.join(out, "orbit_60.png") });
ok(w0 > 0 && w60 < w0 * 0.75, `orbiting 60° narrows the cut-out instead of turning it to the camera (${w0.toFixed(0)} -> ${w60.toFixed(0)} px)`);
const ms = await page.evaluate(() => window.__toonerFrameMs);
console.log("frame time (software GL in this test machine):", ms.toFixed(0), "ms");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors[0] : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
