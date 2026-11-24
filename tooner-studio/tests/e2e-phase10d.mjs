// Phase 10D end-to-end: throw / catch arm gestures, objects riding on objects (fire trailing a fireball), physics
// (thrown objects fly and hit, a car knocks characters down, a crate shatters), weight, modifiers, 2D characters
// inside a 3D set (the rock covers Bo), and the live world map in the node editor.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase10d");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 300000 });
const build = (name, script) => { run(["--script", script, "--save", path.join(out, name + ".tooner"), "--report", path.join(out, name + ".json")]); return [JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8")), JSON.parse(fs.readFileSync(path.join(out, name + ".json"), "utf8"))]; };
const ev = (keys, t, d = 0) => { if (!keys || !keys.length) return d; let i = -1; for (let j = 0; j < keys.length; j++) if (keys[j].t <= t + 1e-6) i = j; if (i < 0) return keys[0].v; const a = keys[i], b = keys[i + 1]; if (!b || a.ease === "hold") return a.v; return a.v + (b.v - a.v) * ((t - a.t) / (b.t - a.t)); };
const ex = (f) => path.join(root, "examples", f);

// ---- the throw has an arm: wind-up, release, follow-through
const [PK] = build("park", ex("park.story.txt"));
const rusty = PK.layers.find((l) => l.name === "Rusty");
const swing = Math.max(...[2.0, 2.2, 2.38, 2.5].map((t) => Math.abs(ev(rusty.tracks.a2, t) - ev(rusty.tracks.a2, 1.0))));
ok(swing > 40, "Rusty's throwing arm winds up and swings through (" + swing.toFixed(0) + "°)");

// ---- fireball: fire trailing, a real flight, it hits Bo, Bo flinches
const [FB, FR] = build("fireball", ex("fireball.story.txt"));
const fire = FB.layers.find((l) => l.name === "Flames"), ball = FB.layers.find((l) => l.name === "Fireball"), glow = FB.layers.find((l) => l.name === "Glow");
ok(fire && fire.fx && fire.fxMode === "trail" && fire.attach?.layer === ball.id, "the fire rides on the fireball, trailing (its own physics)");
ok(glow && glow.fxMode !== "trail" && glow.attach?.layer === ball.id, "the glow rides on it locked (moves with it)");
ok((FR.contacts || []).some((c) => /Fireball → Bo/.test(c)), "the fireball flies with physics and hits Bo (" + (FR.contacts || []).slice(0, 2).join("; ") + ")");
const bo = FB.layers.find((l) => l.name === "Bo"), hitT = Number(/([\d.]+) s: Fireball → Bo/.exec((FR.contacts || []).join("|"))?.[1] || 0);
ok(["h", "s", "b", "a0", "a1", "a2", "a3", "l0", "l1", "l2", "l3"].some((k) => Math.abs(ev(bo.tracks?.[k], hitT + 0.1) - ev(bo.tracks?.[k], hitT - 0.05)) > 3), "the part of Bo it hits reacts");

// ---- crash: the car knocks them down, the crate shatters
const [CR, CRR] = build("crash", ex("crash.story.txt"));
ok(CRR.notes.some((n) => /broke: Crate/.test(n)), "the ball breaks the crate (" + CRR.notes.join("; ").slice(0, 80) + ")");
const shards = CR.layers.filter((l) => /Crate piece/.test(l.name));
ok(shards.length >= 6 && shards.every((l) => l.clip && l.clip.length >= 3), "the crate is " + shards.length + " pieces of its own picture");
ok(shards.some((l) => Math.abs(ev(l.tracks.x, 5) - ev(l.tracks.x, 1.4)) > 50), "the pieces fly off with physics");
const car = CR.layers.find((l) => l.name === "Car");
ok(ev(car.tracks.x, 3.6) - ev(car.tracks.x, 2.6) > 3000, "the car drives across");
for (const n of ["Rusty", "Bo"]) { const L = CR.layers.find((l) => l.name === n); ok(Math.abs(ev(L.tracks?.b, 5.5)) >= 60 && Math.abs(ev(L.x, 5.5) - ev(L.x, 2.5)) > 200, n + " is knocked down by the car (lying, thrown " + Math.round(Math.abs(ev(L.x, 5.5) - ev(L.x, 2.5))) + " px)"); }
ok((CR.storyEvents || []).some((e) => e.kind === "hit" && /Car/.test(e.label)), "the collisions are on the world map");

// ---- heavy: the anvil weighs on Rusty; the ball squashes when it lands
const [HV] = build("heavy", ex("heavy.story.txt"));
const r2 = HV.layers.find((l) => l.name === "Rusty"), anvil = HV.layers.find((l) => l.name === "Anvil"), hb = HV.layers.find((l) => l.name === "Ball");
ok(Math.abs(ev(r2.tracks.l1, 3.0)) > 5 || Math.abs(ev(r2.tracks.l0, 3.0)) > 5, "carrying 30 kg bends Rusty's knees");
ok((anvil.parents || []).some((q) => q.to && q.to.keepSize), "held in both hands, the anvil keeps its size");
ok(Math.abs(ev(anvil.tracks.y, 5.5) - HV.groundY) < 120, "dropped, it falls to the ground");
ok(hb.tracks.sy && Math.min(...hb.tracks.sy.map((k) => k.v)) < 0.95, "the ball squashes when it lands (modifier)");

// ---- 2D inside 3D: the rock covers Bo (blue overalls hidden behind it)
run(["--script", path.join(root, "tests", "fixtures", "occlusion.story.txt"), "--still", "1", "--out", path.join(out, "occlusion.png")]);
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
const blue = await page.evaluate(async (src) => {
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0);
  const d = x.getImageData(1120, 610, 160, 160).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > d[i] + 45 && d[i + 2] > d[i + 1] + 15 && d[i + 2] < 210) n++;
  return n;
}, "data:image/png;base64," + fs.readFileSync(path.join(out, "occlusion.png")).toString("base64"));
ok(blue < 300, "Bo's body is behind the rock (" + blue + " blue px where he stands)");
// ---- the node editor: a live map, the real project untouched
const before = await page.evaluate(() => JSON.stringify(window.__tooner.getState().project).length);
await page.evaluate(() => localStorage.removeItem("tooner.nodes"));
await page.locator(".nodes-btn").click(); await page.waitForSelector(".gnode"); await page.waitForTimeout(5000);
ok(await page.locator(".nodes-map .world-map canvas").count() === 1, "the node editor shows the world map");
ok(/preview/.test(await page.textContent(".nodes-map .wm-head")), "it previews the graph");
const after = await page.evaluate(() => JSON.stringify(window.__tooner.getState().project).length);
ok(before === after, "the preview leaves the real project as it was");
await page.locator(".world-map input[type=range]").fill("3.2"); await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, "nodes-map.png") });
await page.locator(".nodes-dlg header button", { hasText: "Close" }).click();
await page.locator(".story-btn").click(); await page.waitForSelector(".story-map .world-map");
ok(true, "the Story editor shows the world map too");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
