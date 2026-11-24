// Phase 11B end-to-end: physics set up in the editor's panels and baked — a character runs at a window, jumps
// (physics takes over at a time, with a push), smashes the glass (breakable, in a zone: the corners stay in the frame),
// lands on a trampoline (bouncy only on its mat: a zone), bounces off and lands hard (ragdoll)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase11b");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 900000 });
const RENDER = process.argv.includes("--render");
run(["--script", path.join(root, "examples/window.story.txt"), "--save", path.join(out, "window_base.tooner")]);

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
await page.evaluate((s) => window.__tooner.setState({ project: JSON.parse(s) }), fs.readFileSync(path.join(out, "window_base.tooner"), "utf8"));
await page.waitForTimeout(1500);
// ---- the panels: select the trampoline, give it a body and a bouncy modifier from the UI
const id = (n) => page.evaluate((n) => window.__tooner.getState().project.layers.find((l) => l.name === n).id, n);
await page.evaluate((i) => window.__tooner.getState().select(i), await id("Trampoline"));
await page.waitForTimeout(300);
const fold = page.locator(".phys-panel h5.fold"); if (!(await page.locator(".phys-body").count())) await fold.click();
await page.locator(".phys-body").selectOption("static");
await page.locator(".phys-add-mod").selectOption("bouncy");
await page.locator(".phys-zone-add button", { hasText: "Rectangle" }).click();
await page.waitForTimeout(200);
const tr = await page.evaluate((i) => window.__tooner.getState().project.layers.find((l) => l.id === i).physics, await id("Trampoline"));
ok(tr && tr.body === "static" && tr.modifiers[0]?.kind === "bouncy" && tr.zones?.length === 1, "the Physics panel sets a static body, a bouncy modifier and a zone on the trampoline");
ok(await page.locator(".zone-ed canvas").count() === 1, "…with the zone editor on its front view");
await page.locator(".viewport canvas").screenshot({ path: path.join(out, "colliders.png") });
await page.locator(".inspector").screenshot({ path: path.join(out, "panel.png") });
// ---- the rest set up directly (the same settings the panels write), then baked with the panel's button
const T = await page.evaluate(() => {
  const S = window.__tooner, P = S.getState().project, U = P.units || 250, L = (n) => P.layers.find((l) => l.name === n);
  const R = L("Rusty"), fps = P.fps;
  // when the run has brought him 1.4 m from the wall: he jumps (physics from there, with a push up and forward)
  let tj = 1.5; for (let t = 0.2; t < 3; t += 1 / fps) { const x = (R.x[0]?.v ?? 0); void x; }
  return { U, fps, rid: R.id };
});
// the moment he is 1.45 m from the wall (running in from the far side, toward the camera) (where the run has brought him): he jumps there
const tj = await page.evaluate(() => {
  const S = window.__tooner, P = S.getState().project, R = P.layers.find((l) => l.name === "Rusty"), U = P.units || 250;
  for (let t = 0.2; t < 5; t += 1 / 60) { const q = window.__toonerPlace(R.id, t); if (q && (q.x - P.width / 2) / U < 1.45) return Math.round(t * 1000) / 1000; }
  return 1.6;
});
console.log("jump at", tj);
await page.evaluate((tj) => {
  const S = window.__tooner;
  S.getState().commit((p) => {
    const U = p.units || 250, L = (n) => p.layers.find((l) => l.name === n);
    const base = (o) => ({ body: "static", mass: 1, bounce: 0.3, friction: 0.5, drag: 0.05, start: "start", collider: { shape: "auto" }, modifiers: [], zones: [], ...o });
    const W = L("Wall"), G = L("Glass"), Tr = L("Trampoline"), R = L("Rusty");
    // the glass sits in the window (its base 0.52 m up)
    G.tracks.y = [{ t: 0, v: p.groundY - 0.52 * U }];
    W.physics = base({ collider: { shape: "mesh", show: true } });
    const zg = { id: "zglass", shape: "circle", x: 0.5, y: 0.5, w: 0.86, h: 0.92, strength: 1, falloff: 0.12 };
    G.physics = base({ zones: [zg], modifiers: [{ kind: "breakable", on: true, strength: 2, pieces: 26, keepSpeed: 0.75, zone: "zglass" }] });
    const zt = { id: "zmat", shape: "rect", x: 0.5, y: 0.05, w: 0.78, h: 0.5, strength: 1, falloff: 0.08 };
    Tr.physics = base({ zones: [zt], modifiers: [{ kind: "bouncy", on: true, rebound: 1.55, squash: 0.4, zone: "zmat" }] });
    R.physics = { body: "dynamic", mass: 60, bounce: 0.1, friction: 0.6, drag: 0.02, start: "time", t0: tj, vel0: [-1.6, 4.8, 0], collider: { shape: "capsule", size: [0.5, 1.5, 0.5] }, modifiers: [], breaks: true, land: "ragdoll" };   // tucked for the dive
  });
}, tj);
await page.evaluate((i) => window.__tooner.getState().select(i), await id("Glass"));
await page.waitForTimeout(300);
if (!(await page.locator(".bake-go").count())) await page.locator(".phys-panel h5.fold").click();
await page.locator(".bake-every").first().selectOption("2");
await page.locator(".bake-go").first().click();
await page.waitForFunction(() => !!window.__tooner.getState().project.bake?.last, null, { timeout: 120000 });
await page.waitForTimeout(500);
const res = await page.evaluate(() => {
  const P = window.__tooner.getState().project, L = (n) => P.layers.find((l) => l.name === n), R = L("Rusty"), U = P.units || 250;
  const ev = (k, t, d) => { if (!k || !k.length) return d; let i = -1; for (let j = 0; j < k.length; j++) if (k[j].t <= t + 1e-6) i = j; if (i < 0) return k[0].v; const a = k[i], b = k[i + 1]; if (!b || a.ease === "hold") return a.v; return a.v + (b.v - a.v) * ((t - a.t) / (b.t - a.t)); };
  const gy = (t) => (ev(R.gy, t, P.groundY) - window.__toonerLow(R.id, t)) / U;      // the lowest point of his body above the ground under him
  const hs = []; for (let t = 1.5; t < 6.5; t += 0.05) hs.push({ t: Math.round(t * 100) / 100, h: Math.round(gy(t) * 100) / 100, x: Math.round(((ev(R.x, t, 0) - P.width / 2) / U) * 100) / 100 });
  return { notes: P.bake.last.notes, pieces: P.layers.filter((l) => /Glass piece/.test(l.name)).length, flying: P.layers.filter((l) => /Glass piece/.test(l.name) && (l.tracks.x || []).length > 3).length, hs, every: (() => { const k = (R.gy || []).filter((q) => q.t > 1.7 && q.t < 2.4); return k.length > 2 ? Math.round((k[2].t - k[1].t) * P.fps) : 0; })(), sq: (L("Trampoline").tracks.sy || []).length, rag: (R.tracks.a0 || []).filter((q) => q.t > 3).length };
});
console.log(res.notes.join(" | "));
console.log(res.hs.filter((_, i) => i % 4 === 0).map((q) => q.t + ":" + q.x + "/" + q.h).join("  "));
ok(res.notes.some((n) => /Glass breaks/.test(n)), "Rusty smashes the glass");
ok(res.pieces >= 6 && res.flying >= 3 && res.flying < res.pieces, `it breaks into ${res.pieces} pieces: ${res.flying} fly (in the zone), the rest stay in the frame`);
const maxH = Math.max(...res.hs.filter((q) => q.t > 2.3).map((q) => q.h));
ok(maxH > 1.2, `the trampoline throws him back up (${maxH.toFixed(2)} m)`);
ok(res.sq > 2, "the trampoline squashes where he lands on it");
ok(res.rag > 10, "he lands hard and goes limp (ragdoll keys)");
ok(res.every === 2, "baked with a key every 2 frames, as asked");
fs.writeFileSync(path.join(out, "window.tooner"), await page.evaluate(() => JSON.stringify(window.__tooner.getState().project)));
// clear puts it back
await page.locator(".bake-clear").first().click(); await page.waitForTimeout(400);
const cleared = await page.evaluate(() => { const P = window.__tooner.getState().project; return { pieces: P.layers.filter((l) => /piece/.test(l.name)).length, bake: !!P.bake?.last }; });
ok(cleared.pieces === 0 && !cleared.bake, "Clear bake puts the scene back as it was");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
if (RENDER) { const r = run(["--render", path.join(out, "window.tooner"), "--out", path.join(root, "examples/render/window.mp4")]); console.log("render", r.status, (r.stdout || "").trim().split("\n").pop()); }
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
