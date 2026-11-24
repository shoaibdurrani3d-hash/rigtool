// Phase 12B end-to-end: the Outliner (scene tree, eye, + Add), Shift+A in the viewport, colliders and force fields as
// scene objects with their own panel, a soft-body trampoline (Jolt), and the bake on the Jolt solver: Rusty runs at
// the wall, physics takes over, the glass breaks, turbulence pushes him in the air, the soft mat catches him and
// throws him back, he lands hard. Hiding the field in the Outliner and baking again changes the flight.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase12b");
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

const id = (n) => page.evaluate((n) => window.__tooner.getState().project.layers.find((l) => l.name === n).id, n);
// ---- the Outliner
ok(await page.locator(".outliner").count() === 1, "the Outliner is above the Inspector");
const cats = await page.locator(".outliner .ol-cat").evaluateAll((els) => els.map((e) => e.getAttribute("data-cat")));
ok(cats.includes("char") && cats.includes("model") && cats.includes("light"), "it groups the scene: " + cats.join(", "));
const nested = await page.evaluate(() => { const r = [...document.querySelectorAll(".outliner .ol-row")].find((e) => e.textContent.includes("Rusty face")); return r ? parseInt(r.style.paddingLeft) : 0; });
ok(nested > 20, "Rusty's face sits under Rusty");
await page.locator(".outliner .ol-row", { hasText: "Trampoline" }).click(); await page.waitForTimeout(300);
ok((await page.evaluate(() => { const s = window.__tooner.getState(); return s.project.layers.find((l) => l.id === s.selection)?.name; })) === "Trampoline", "clicking a row selects the object");
// ---- Shift+A in the viewport: a turbulence field
const box = await page.locator(".viewport canvas").boundingBox();
await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.35);
await page.keyboard.press("Shift+A"); await page.waitForTimeout(300);
ok(await page.locator(".viewport .add-menu").count() === 1, "Shift+A opens the Add menu at the mouse");
await page.screenshot({ path: path.join(out, "add_menu.png") });
await page.locator(".viewport .add-menu .add-item", { hasText: "Turbulence" }).click(); await page.waitForTimeout(500);
const fieldId = await page.evaluate(() => window.__tooner.getState().selection);
ok(await page.locator(".helper-field").count() === 1, "the new field is selected, with its own panel (type, strength, reach, falloff, timing)");
// ---- + Add in the Outliner: a box collider
await page.locator(".outliner .ol-add").click(); await page.locator(".outliner .add-menu .add-item", { hasText: "Box" }).click(); await page.waitForTimeout(500);
ok(await page.locator(".outliner .ol-cat[data-cat=collider] .ol-row").count() === 1 && await page.locator(".outliner .ol-cat[data-cat=field] .ol-row").count() === 1, "the Outliner lists the collider and the force field");
await page.keyboard.press("g"); await page.waitForTimeout(400);
ok(!!(await page.evaluate(() => window.__toonerGiz3)), "the collider gets the move gizmo (G)");
await page.locator(".viewport canvas").screenshot({ path: path.join(out, "helpers.png") });
await page.screenshot({ path: path.join(out, "outliner.png") });
// ---- the trampoline: a soft body (from the Physics panel)
await page.evaluate((i) => window.__tooner.getState().select(i), await id("Trampoline")); await page.waitForTimeout(300);
if (!(await page.locator(".phys-body").count())) await page.locator(".phys-panel h5.fold").click();
await page.locator(".phys-body").selectOption("static");
await page.locator(".phys-add-mod").selectOption("softbody"); await page.waitForTimeout(200);
const tm = await page.evaluate((i) => window.__tooner.getState().project.layers.find((l) => l.id === i).physics, await id("Trampoline"));
ok(tm?.modifiers?.[0]?.kind === "softbody", "the Physics panel gives the trampoline a soft-body modifier (stiffness, damping, mass, detail)");
const tj = await page.evaluate(() => {
  const S = window.__tooner, P = S.getState().project, R = P.layers.find((l) => l.name === "Rusty"), U = P.units || 250;
  for (let t = 0.2; t < 5; t += 1 / 60) { const q = window.__toonerPlace(R.id, t); if (q && (q.x - P.width / 2) / U < 1.45) return Math.round(t * 1000) / 1000; }
  return 1.6;
});
await page.evaluate(([tj, fieldId]) => {
  const S = window.__tooner;
  S.getState().commit((p) => {
    const U = p.units || 250, L = (n) => p.layers.find((l) => l.name === n);
    const base = (o) => ({ body: "static", mass: 1, bounce: 0.3, friction: 0.5, drag: 0.05, start: "start", collider: { shape: "auto" }, modifiers: [], zones: [], ...o });
    const W = L("Wall"), G = L("Glass"), Tr = L("Trampoline"), R = L("Rusty");
    G.tracks.y = [{ t: 0, v: p.groundY - 0.52 * U }];
    W.physics = base({ collider: { shape: "mesh" } });
    const zg = { id: "zglass", shape: "circle", x: 0.5, y: 0.5, w: 0.86, h: 0.92, strength: 1, falloff: 0.12 };
    G.physics = base({ zones: [zg], modifiers: [{ kind: "breakable", on: true, strength: 2, pieces: 20, keepSpeed: 0.75, zone: "zglass" }] });
    Tr.physics.modifiers[0] = { ...Tr.physics.modifiers[0], stiffness: 0.45, damping: 0.08, mass: 4 };
    Tr.physics.collider = { shape: "mesh" };
    R.physics = { body: "dynamic", mass: 60, bounce: 0.1, friction: 0.6, drag: 0.02, start: "time", t0: tj, vel0: [-1.6, 4.8, 0], collider: { shape: "capsule", size: [0.5, 1.5, 0.5] }, modifiers: [], breaks: true, land: "ragdoll" };
    // the field: everywhere, strong sideways gusts while he flies
    const F = p.layers.find((l) => l.id === fieldId);
    Object.assign(F.helper, { strength: 2.5, radius: 0, noise: 1.2, t0: tj, t1: tj + 0.9 });
    // the collider: out of the way (behind the camera's view), just to have one in the scene
    const C = p.layers.find((l) => l.helper?.kind === "collider"); C.tracks.x = [{ t: 0, v: p.width / 2 + 12 * U }];
  });
}, [tj, fieldId]);
const bake = async () => {
  await page.evaluate((i) => window.__tooner.getState().select(i), await id("Glass")); await page.waitForTimeout(300);
  if (!(await page.locator(".bake-go").count())) await page.locator(".phys-panel h5.fold").click();
  ok(await page.locator(".bake-solver").first().inputValue() === "jolt", "the Bake panel uses the Jolt solver by default");
  await page.locator(".bake-every").first().selectOption("2");
  await page.evaluate(() => window.__tooner.getState().commit((p) => { if (p.bake) p.bake.last = undefined; }));
  await page.locator(".bake-go").first().click();
  await page.waitForFunction(() => !!window.__tooner.getState().project.bake?.last, null, { timeout: 180000 });
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const P = window.__tooner.getState().project, L = (n) => P.layers.find((l) => l.name === n), R = L("Rusty"), U = P.units || 250;
    const ev = (k, t, d) => { if (!k || !k.length) return d; let i = -1; for (let j = 0; j < k.length; j++) if (k[j].t <= t + 1e-6) i = j; if (i < 0) return k[0].v; const a = k[i], b = k[i + 1]; if (!b || a.ease === "hold") return a.v; return a.v + (b.v - a.v) * ((t - a.t) / (b.t - a.t)); };
    const hs = []; for (let t = 1.5; t < 6.5; t += 0.05) hs.push({ t: Math.round(t * 100) / 100, h: Math.round(((ev(R.gy, t, P.groundY) - window.__toonerLow(R.id, t)) / U) * 100) / 100, x: Math.round(((ev(R.x, t, 0) - P.width / 2) / U) * 100) / 100, z: Math.round((ev(R.z, t, 0) / U) * 100) / 100 });
    return { notes: P.bake.last.notes, hs, sq: (L("Trampoline").tracks.sy || []).length, pieces: P.layers.filter((l) => /Glass piece/.test(l.name)).length };
  });
};
const A = await bake();
console.log(A.notes.join(" | "));
console.log(A.hs.filter((_, i) => i % 4 === 0).map((q) => q.t + ":" + q.x + "," + q.z + "/" + q.h).join("  "));
ok(A.notes.includes("solver: Jolt"), "baked with Jolt");
ok(A.notes.some((n) => /Glass breaks/.test(n)) && A.pieces > 5, `the glass breaks (${A.pieces} pieces)`);
ok(A.notes.some((n) => /soft mat dips/.test(n)) && A.sq > 2, "the soft mat dips under him (baked as its squash)");
// on the mat: his lowest point after going through the window, then how high the mat throws him
const onMat = A.hs.filter((q) => q.t > 2.0 && q.t < 2.8), low = onMat.reduce((m, q) => (q.h < m.h ? q : m), onMat[0]);
const peak = Math.max(...A.hs.filter((q) => q.t > low.t && q.t < low.t + 1).map((q) => q.h));
ok(peak > low.h + 0.3, `the soft mat throws him back up (from ${low.h.toFixed(2)} m at ${low.t} s to ${peak.toFixed(2)} m)`);
fs.writeFileSync(path.join(out, "window_12b.tooner"), await page.evaluate(() => JSON.stringify(window.__tooner.getState().project)));
await page.locator(".viewport canvas").screenshot({ path: path.join(out, "baked.png") });
// ---- hide the field in the Outliner, bake again: a different flight
await page.locator(".bake-clear").first().click(); await page.waitForTimeout(300);
await page.locator(".outliner .ol-cat[data-cat=field] .ol-eye").click(); await page.waitForTimeout(200);
const B = await bake();
const diff = Math.max(...A.hs.map((q, i) => Math.hypot(q.x - B.hs[i].x, q.z - B.hs[i].z)));
ok(diff > 0.2, `with the field hidden (Outliner eye) the flight is different (up to ${diff.toFixed(2)} m)`);
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
