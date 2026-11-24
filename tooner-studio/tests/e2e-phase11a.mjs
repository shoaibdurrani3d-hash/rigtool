// Phase 11A end-to-end: editor speed with a 3D set, characters on the set's terrain, the catch with the near hand,
// objects on bones that do not flip or squash (follow options in the panel)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase11a");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 300000 });
const build = (name, script, extra = []) => { run(["--script", script, "--save", path.join(out, name + ".tooner"), "--report", path.join(out, name + ".json"), ...extra]); return [JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8")), JSON.parse(fs.readFileSync(path.join(out, name + ".json"), "utf8"))]; };
const named = (P, n) => P.layers.find((l) => l.name === n);

// ---- terrain: Bo stands on the hill, the set is drawn around a camera beside it
const [H, HR] = build("hill", path.join(root, "tests/fixtures/hill.story.txt"), ["--still", "1", "--out", path.join(out, "hill.png")]);
const bo = named(H, "Bo"), U = 250;
ok(bo.gy && (H.groundY - bo.gy[0].v) / U > 1.5, "Bo stands on the hill, " + (bo.gy ? ((H.groundY - bo.gy[0].v) / U).toFixed(2) : 0) + " m above the ground line");
ok(HR.notes.some((n) => /set's terrain/.test(n)), "the build reads the set's terrain");
// ---- the catch: the hand on the thrower's side
const [PK, PKR] = build("park", path.join(root, "examples/park.story.txt"));
const ball = named(PK, "Ball"), boP = named(PK, "Bo");
const sw = (ball.parents || []).find((q) => q.to && q.to.layer === boP.id);
ok(sw && sw.to.joint === "handR", "Bo catches with the hand on Rusty's side (" + (sw ? sw.to.joint : "none") + ")");
ok(PKR.notes.some((n) => /catches Ball with the right hand/.test(n)), "…and the build says so");

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
const px = await page.evaluate(async (src) => {
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let g = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] > d[i] + 25 && d[i + 1] > d[i + 2]) g++; return g / (d.length / 16);
}, "data:image/png;base64," + fs.readFileSync(path.join(out, "hill.png")).toString("base64"));
ok(px > 0.3, "the set is drawn with the camera right beside it (" + Math.round(px * 100) + "% green)");
// ---- editor speed: posing in front of the park
await page.evaluate((s) => window.__tooner.setState({ project: JSON.parse(s) }), fs.readFileSync(path.join(out, "park.tooner"), "utf8"));
await page.waitForTimeout(6000);
const ms = await page.evaluate(async () => {
  const S = window.__tooner, fr = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  S.getState().setTime(1); await fr(); await fr();
  const id = S.getState().project.layers.find((l) => l.name === "Rusty").id, out = [];
  for (let i = 0; i < 15; i++) { const a = performance.now(); S.setState({ project: { ...S.getState().project, layers: S.getState().project.layers.map((l) => l.id === id ? { ...l, tracks: { ...l.tracks, a0: [{ t: 0, v: -40 + i * 4 }] } } : l) } }); await fr(); out.push(performance.now() - a); }
  return out.sort((a, b) => a - b)[7];
});
ok(ms < 300, "posing in front of the 3D park redraws in " + Math.round(ms) + " ms (was ~1000 ms; software GL here)");
// ---- attach panel: follow options
await page.evaluate(() => { const S = window.__tooner; const P = S.getState().project; S.getState().select(P.layers.find((l) => l.name === "Ball").id); });
await page.waitForTimeout(300);
const hasRot = await page.locator("select:has(option[value='2d'])").count();
ok(hasRot >= 1, "the object panel has the rotation follow choice (3D / flat 2D / position only)");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
