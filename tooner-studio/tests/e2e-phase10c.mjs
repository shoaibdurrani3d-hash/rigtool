// Phase 10C end-to-end: a 3D set (glTF park) rendered through the scene camera, hands keep the hand that holds
// the object (Rusty throws the ball from his left hand, Bo catches it in his left), and the Story Nodes editor
// (ComfyUI style) builds a scene from nodes, adds a node from the search and compiles rules.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase10c");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const story = path.join(root, "examples", "park.story.txt");
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 300000 });
run(["--script", story, "--save", path.join(out, "park.tooner"), "--report", path.join(out, "report.json")]);
run(["--script", story, "--still", "1", "--scale", "0.5", "--out", path.join(out, "park.png")]);
const P = JSON.parse(fs.readFileSync(path.join(out, "park.tooner"), "utf8")), R = JSON.parse(fs.readFileSync(path.join(out, "report.json"), "utf8"));
ok(R.errors.length === 0 && R.missing.length === 0, "the park story builds (" + R.missing.join(", ") + ")");
const park = P.layers.find((l) => l.name === "Park");
ok(park && park.model && park.model.env && /^data:model\/gltf-binary/.test(park.model.src) && park.model.size === 45 * 250, "the park is a 3D set layer (glb, 45 m)");
ok(park && park.model.anchor && park.model.anchor.x === 0 && park.model.anchor.z === 2.1, "its spot (0, 2.1) is under the stage");
ok(/^#a8d4ee$/i.test(P.background), "the sky colour fills behind it");
// the frame: sky on top, the model's grass below, the characters in front
const png = fs.readFileSync(path.join(out, "park.png"));
ok(png.length > 100000, "the frame renders (" + png.length + " bytes)");
const rusty = P.layers.find((l) => l.name === "Rusty"), bo = P.layers.find((l) => l.name === "Bo"), ball = P.layers.find((l) => l.kind === "prop" && /ball/i.test(l.name));
const att = (t) => { let a = ball.attach; for (const q of (ball.parents || [])) if (q.t <= t + 1e-6) a = q.to; return a; };
ok(att(1)?.layer === rusty.id && att(1)?.joint === "handL", "Rusty holds the ball in his left hand");
ok(att(2.49)?.layer === rusty.id && att(2.49)?.joint === "handL", "…and it is still his left hand just before the throw (no swap to the right)");
ok(att(2.7) === null, "the ball flies free");
ok(att(4.5)?.layer === bo.id && /^hand[LR]$/.test(att(4.5)?.joint || ""), "Bo catches it (with the hand on Rusty's side, 11A: " + att(4.5)?.joint + ")");
// ---- the app: the 3D set draws in the viewport, the node editor builds
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
await page.evaluate((t) => { const s = window.__tooner.getState(); s.load(JSON.parse(t)); s.setTime(1); }, fs.readFileSync(path.join(out, "park.tooner"), "utf8"));
await page.waitForTimeout(2500);
const green = await page.evaluate(() => { const c = document.querySelector(".viewport canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2] + 20) n++; return n; });
ok(green > 5000, "the park's green shows in the viewport (" + green + ")");
await page.screenshot({ path: path.join(out, "viewport.png") });
await page.evaluate(() => localStorage.removeItem("tooner.nodes"));
await page.locator(".nodes-btn").click(); await page.waitForSelector(".gnode"); await page.waitForTimeout(500);
const n0 = await page.locator(".gnode").count();
ok(n0 >= 15, "the node editor opens with the example graph (" + n0 + " nodes)");
ok(await page.locator(".gnode[data-type=when]").count() === 2 && await page.locator(".gnode[data-type=then]").count() === 2, "two When → Then rules are nodes");
await page.locator(".nodes-right .tabs button", { hasText: "Script" }).click(); await page.waitForSelector(".nodes-script");
ok(/when Bob turns_face to Ann: Ann: smiles/.test(await page.textContent(".nodes-script")), "the graph compiles to the script (rules included)");
await page.screenshot({ path: path.join(out, "nodes.png") });
// add a node from the search
await page.dblclick(".nodes-canvas", { position: { x: 1000, y: 820 } }); await page.waitForSelector(".nodes-search");
await page.keyboard.type("effect"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
ok(await page.locator(".gnode").count() === n0 + 1, "double-click → search → Enter adds a node");
// edit a widget: the script follows
const sh = page.locator(".gnode[data-type=shot] .gw input").nth(2);
await sh.fill("7"); await page.waitForTimeout(200);
ok(/DURATION: 7s/.test(await page.textContent(".nodes-script")), "editing a node's setting changes the script");
await page.locator(".nodes-build").click(); await page.waitForSelector(".nodes-report", { timeout: 60000 });
const rep = await page.textContent(".nodes-report");
ok(/7\.0 s/.test(rep) && /rule firings/.test(rep), "Build scene builds from the nodes (" + rep.slice(0, 80) + ")");
const st = await page.evaluate(() => { const p = window.__tooner.getState().project; return { n: p.layers.filter((l) => l.kind === "character").length, g: p.storyGraph?.nodes?.length || 0, d: p.duration }; });
ok(st.n === 2 && st.d === 7 && st.g === n0 + 1, "the scene has the cast, the length, and keeps the graph (" + JSON.stringify(st) + ")");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
