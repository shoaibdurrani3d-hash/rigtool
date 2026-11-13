// Phase 10E end-to-end: ragdoll, cloth, elastic joints and a snappier throw, true fracture of a 3D model, rules that
// start physics, throwers hit by what comes back, picking up again after a flight, per-pixel occlusion.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase10e");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 300000 });
const build = (name, script) => { run(["--script", script, "--save", path.join(out, name + ".tooner"), "--report", path.join(out, name + ".json")]); return [JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8")), JSON.parse(fs.readFileSync(path.join(out, name + ".json"), "utf8"))]; };
const ev = (keys, t, d = 0) => { if (!keys || !keys.length) return d; let i = -1; for (let j = 0; j < keys.length; j++) if (keys[j].t <= t + 1e-6) i = j; if (i < 0) return keys[0].v; const a = keys[i], b = keys[i + 1]; if (!b || a.ease === "hold") return a.v; return a.v + (b.v - a.v) * ((t - a.t) / (b.t - a.t)); };
const ex = (f) => path.join(root, "examples", f), fx = (f) => path.join(root, "tests", "fixtures", f);
const named = (P, n) => P.layers.find((l) => l.name === n);

// ---- crash: ragdoll limb by limb, cloth on both
const [CR] = build("crash", ex("crash.story.txt"));
for (const n of ["Rusty", "Bo"]) {
  const L = named(CR, n), arms = ["a0", "a1", "a2", "a3", "l0", "l1"].filter((k) => (L.tracks[k] || []).filter((q) => q.t > 3 && q.t < 5).length > 20);
  ok(arms.length >= 5, n + " goes limp limb by limb (ragdoll keys on " + arms.join(", ") + ")");
  ok(Math.abs(ev(L.tracks.b, 5.8)) > 50, n + " ends lying down (" + Math.round(ev(L.tracks.b, 5.8)) + "°)");
}
const scarf = named(CR, "Scarf"), cape = named(CR, "Cape");
ok(scarf?.cloth && cape?.cloth && scarf.cloth.frames.length > 100, "the scarf and the cape are simulated cloth (" + (scarf?.cloth?.frames.length || 0) + " frames)");
const tip = (C, i) => { const f = C.frames[i]; return [f[f.length - 3], f[f.length - 2]]; };
const sw = Math.max(...[60, 90, 100, 110].map((i) => Math.hypot(tip(cape.cloth, i)[0] - tip(cape.cloth, 10)[0], tip(cape.cloth, i)[1] - tip(cape.cloth, 10)[1])));
ok(sw > 40, "the cape swings with Bo when he is hit (" + Math.round(sw) + " px)");
ok(cape.attach?.order === "back", "the cape hangs behind him, the scarf in front");
// ---- elastic joints + the throw
const [PK] = build("park", ex("park.story.txt"));
const r = named(PK, "Rusty");
ok((r.tracks.a3 || []).length > 60, "elastic joints: the forearm follows through (" + (r.tracks.a3 || []).length + " keys)");
const sp = Math.max(...[2.42, 2.46, 2.5].map((t) => Math.abs(ev(r.tracks.a2, t + 0.04) - ev(r.tracks.a2, t)) / 0.04));
ok(sp > 400, "the throw snaps through the release (" + Math.round(sp) + "°/s at the shoulder)");
// ---- barrel: true fracture
const [BR, BRR] = build("barrel", ex("barrel.story.txt"));
const pieces = BR.layers.filter((l) => /Barrel piece/.test(l.name));
ok(pieces.length >= 8 && pieces.every((l) => l.model?.piece), "the 3D barrel breaks into " + pieces.length + " pieces of its own mesh");
ok(new Set(pieces.map((l) => l.model.piece.i)).size === pieces.length, "each piece is a different part of it");
ok(pieces.filter((l) => Math.hypot(ev(l.tracks.x, 3) - ev(l.tracks.x, 1.4), ev(l.tracks.y, 3) - ev(l.tracks.y, 1.4)) > 30).length >= pieces.length / 2, "the pieces fly with physics");
ok((BRR.rules || []).some((q) => /Barrel breaks.*Bo: stumbles/.test(q)), "a rule reacts to it breaking (Bo stumbles)");
ok((named(BR, "Ball").tracks.x || []).length > 5, "the thrown ball's flight is kept (after the physics re-run)");
// ---- rules start physics
const [RP, RPR] = build("rulephys", fx("rulephys.story.txt"));
ok(RPR.notes.some((n) => /rules move things: .*Crate push/.test(n)) && RPR.notes.some((n) => /Bo knocked back/.test(n)), "rules push the crate, and the crate hitting Bo knocks him back (a chain)");
ok(Math.abs(ev(named(RP, "Bo").tracks.b, 4)) > 40, "Bo goes down");
ok(RPR.notes.some((n) => /broke: Vase/.test(n)), "a rule breaks the vase");
// ---- thrower hit, picked up again
const [RB, RBR] = build("rebound", ex("rebound.story.txt"));
ok((RBR.contacts || []).some((c) => /Ball → Bo/.test(c)), "Bo is hit by the ball he threw, coming back off Rusty");
const ball = named(RB, "Ball"), bo = named(RB, "Bo");
ok((ball.parents || []).some((q) => q.to && q.to.layer === bo.id && Math.abs(q.t - 3.6) < 0.01), "Bo picks the ball up again where it ended up");
ok(Math.abs(ev(bo.tracks.a0, 3.55) - ev(bo.tracks.a0, 2.0)) > 10, "…reaching for it");
// ---- body-part hits: the head snaps away and comes back, the knee buckles, no ragdoll for a ball
const [HT, HTR] = build("hits", ex("hits.story.txt"));
const hb = named(HT, "Bo"), hitT = Number(/([\d.]+) s: Ball → Bo/.exec((HTR.contacts || []).join("|"))?.[1] || 0);
ok(hitT > 0 && Math.abs(ev(hb.tracks.h, hitT + 0.12)) > 15 && Math.abs(ev(hb.tracks.h, hitT + 1.6)) < 6, "a ball on the head snaps Bo's head away, and it comes back (" + Math.round(ev(hb.tracks.h, hitT + 0.12)) + "°)");
ok(Math.abs(ev(hb.tracks.b, hitT + 0.12)) < 25, "…only the part that was hit (and a little of what is near it), not the whole body thrown");
const shin = Math.max(Math.abs(ev(hb.tracks.l1, 4.68) - ev(hb.tracks.l1, 4.4)), Math.abs(ev(hb.tracks.l3, 4.68) - ev(hb.tracks.l3, 4.4)));
ok(shin > 10, "a rock on the shin buckles the knee (" + Math.round(shin) + "°)");
// ---- per-pixel occlusion (the rock covers Bo)
run(["--script", fx("occlusion.story.txt"), "--still", "1", "--out", path.join(out, "occlusion.png")]);
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
const px = await page.evaluate(async (src) => {
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0);
  const count = (x0, y0, w, h, f) => { const d = x.getImageData(x0, y0, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d[i], d[i + 1], d[i + 2])) n++; return n; };
  return { blue: count(1120, 610, 160, 160, (r, g, b) => b > r + 45 && b > g + 15 && b < 210), helmet: count(1120, 380, 160, 140, (r, g, b) => r > 150 && g < 110 && b < 90) };
}, "data:image/png;base64," + fs.readFileSync(path.join(out, "occlusion.png")).toString("base64"));
ok(px.blue < 300 && px.helmet > 200, "per pixel: Bo's body is behind the rock, his helmet above it (" + JSON.stringify(px) + ")");
// ---- gizmo: size and Local / World (keys), Shift slows dragging
await page.locator(".viewport canvas").click({ position: { x: 20, y: 20 } });
const gz0 = await page.evaluate(() => window.__tooner.getState().gizmoSize);
await page.keyboard.press("BracketRight"); await page.keyboard.press("q"); await page.waitForTimeout(100);
const gz1 = await page.evaluate(() => ({ s: window.__tooner.getState().gizmoSize, sp: window.__tooner.getState().gizmoSpace }));
ok(gz1.s > gz0 && gz0 >= 1.5, "the gizmo is bigger and grows with ] (" + gz0 + " -> " + gz1.s + ")");
ok(gz1.sp === "world", "Q switches the gizmo to World");
await page.keyboard.press("q");
// ---- the map: the 3D set from above, a ring on its surface, right-click to put things there
await page.evaluate((s) => { const S = window.__tooner; S.setState({ project: JSON.parse(s) }); S.getState().setShowMap(true); }, fs.readFileSync(path.join(out, "park.tooner"), "utf8"));
await page.waitForSelector(".world-map canvas"); await page.evaluate(() => { const m = document.querySelector(".world-map"); m.style.width = "700px"; m.style.height = "560px"; });
await page.waitForTimeout(3500);
const mb = await page.locator(".world-map canvas").boundingBox();
const green = await page.evaluate(() => { const c = document.querySelector(".world-map canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2] + 30) n++; return n / (d.length / 16); });
ok(green > 0.3, "the map shows the park from above (" + Math.round(green * 100) + "% grass)");
let slope = 0, onSet = 0;
for (let i = 0; i < 49; i++) { await page.mouse.move(mb.x + mb.width * (0.08 + 0.84 * (i % 7) / 6), mb.y + mb.height * (0.08 + 0.84 * Math.floor(i / 7) / 6)); const h = await page.evaluate(() => window.__toonerMapHover); if (h?.onSet) { onSet++; slope = Math.max(slope, Math.acos(Math.min(1, Math.abs(h.n[1]))) * 180 / Math.PI); } }
ok(onSet > 30, "the hover ring sits on the set's surface (" + onSet + "/49 points)");
ok(slope > 3, "…tilted with the ground's slope (up to " + Math.round(slope) + "°)");
await page.locator(".world-map").screenshot({ path: path.join(out, "map.png") });
const nl = await page.evaluate(() => window.__tooner.getState().project.layers.length);
await page.mouse.click(mb.x + mb.width * 0.5, mb.y + mb.height * 0.5, { button: "right" }); await page.waitForSelector(".wm-menu");
await page.locator(".wm-menu div", { hasText: "Lamp" }).click();
await page.mouse.click(mb.x + mb.width * 0.6, mb.y + mb.height * 0.5, { button: "right" }); await page.locator(".wm-menu div", { hasText: "Object" }).first().click();
const added = await page.evaluate(() => window.__tooner.getState().project.layers.slice(-2).map((l) => l.kind));
ok(added.join() === "light,prop" && (await page.evaluate(() => window.__tooner.getState().project.layers.length)) === nl + 2, "right-click on the map puts a lamp and an object there (" + added.join() + ")");
await page.evaluate(() => window.__tooner.getState().setShowMap(false));
// ---- the node editor knows cloth
await page.evaluate(() => localStorage.removeItem("tooner.nodes"));
await page.locator(".nodes-btn").click(); await page.waitForSelector(".gnode");
await page.dblclick(".nodes-canvas", { position: { x: 700, y: 800 } }); await page.waitForSelector(".nodes-search");
await page.keyboard.type("cloth"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
ok(await page.locator(".gnode[data-type=cloth]").count() === 1, "the node editor adds a Cloth node");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
