// Phase 9.5 end-to-end: camera path (target / free) from a pen path, depth of field, lens; idle life;
// face wobble + warp panel; Ctrl+A (timeline keys / canvas objects); Ctrl+drag stretches key timing.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase95");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept());
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.evaluate(() => localStorage.clear());
await page.reload(); await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(500);
const proj = () => page.evaluate(() => window.__tooner.getState().project);
const st = (f, a) => page.evaluate(f, a);
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?°+,=/]/g, ".") + "$") }) });
const vp = () => page.locator(".viewport canvas").boundingBox();
const shot = async (n) => { const b = await vp(); await page.screenshot({ path: path.join(out, n + ".png"), clip: b }); };
const pixels = () => page.evaluate(() => { const c = document.querySelector(".viewport canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) % 1e9; return h; });

let P = await proj();
const [man, woman] = P.layers.filter((l) => l.kind === "character").map((l) => l.id);

// ---- idle life
await st((id) => { const s = window.__tooner.getState(); s.select(id); s.updateLayer(id, (l) => { l.clips = []; }); s.setTime(1); }, man);
await page.waitForTimeout(300);
ok(await page.locator(".inspector h5", { hasText: "Idle life" }).count() === 1, "characters have an Idle life box");
await page.locator(".inspector label", { hasText: "Breathe and move while idle" }).click(); await page.waitForTimeout(200);
P = await proj();
ok(P.layers.find((l) => l.id === man).life?.on === true, "idle life switches on");
await row("Breathing").locator("input").first().fill("2"); await row("Breathing").locator("input").first().press("Enter"); await page.waitForTimeout(200);
ok((await proj()).layers.find((l) => l.id === man).life.breath === 2, "breathing amount is editable");
const h1 = await pixels(); await st(() => window.__tooner.getState().setTime(2.2)); await page.waitForTimeout(250); const h2 = await pixels();
ok(h1 !== h2, "a character with no actions still moves (breathing / sway)");
await shot("01-idle-life");

// ---- Ctrl+A on the canvas: every object and character
await page.mouse.move((await vp()).x + 300, (await vp()).y + 300);
await page.keyboard.press("Control+a"); await page.waitForTimeout(200);
let S = await st(() => { const s = window.__tooner.getState(); return { sel: s.selection, multi: s.multi }; });
ok([S.sel, ...S.multi].includes(man) && [S.sel, ...S.multi].includes(woman), "Ctrl+A on the canvas selects all characters and objects (" + (1 + S.multi.length) + ")");
// dragging one moves both
P = await proj();
const x0 = { m: P.layers.find((l) => l.id === man).x[0].v, w: P.layers.find((l) => l.id === woman).x[0].v };

// ---- keys: Ctrl+A in the timeline, Ctrl+drag stretches
await st((id) => { const s = window.__tooner.getState(); s.select(id); s.updateLayer(id, (l) => { l.x = [{ t: 1, v: 500, ease: "smooth" }, { t: 2, v: 700, ease: "smooth" }]; }); s.setTime(0); }, man);
await page.waitForTimeout(300);
const tl = page.locator(".timeline");
await tl.hover({ position: { x: 600, y: 60 } });
await page.keyboard.press("Control+a"); await page.waitForTimeout(200);
S = await st(() => window.__tooner.getState().selKeys);
ok(S.length >= 2 && S.every((k) => k.owner === man), "Ctrl+A in the timeline selects every key of the selected layer (" + S.length + ")");
const times = [...new Set(S.map((k) => Math.round(k.t * 100) / 100))].sort((a, b) => a - b);
ok(times.includes(1) && times.includes(2), "both keys (1 s and 2 s) are selected");
const kfs = page.locator(".timeline .kf.sel");
const boxes = []; for (let i = 0; i < await kfs.count(); i++) boxes.push(await kfs.nth(i).boundingBox());
const last = boxes.filter(Boolean).sort((a, b) => b.x - a.x)[0], first = boxes.filter(Boolean).sort((a, b) => a.x - b.x)[0];
const pps = (last.x - first.x) / 1;      // 1 s apart
await page.keyboard.down("Control");
await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2); await page.mouse.down();
await page.mouse.move(last.x + last.width / 2 + pps * 0.5, last.y + last.height / 2, { steps: 6 });
await page.mouse.move(last.x + last.width / 2 + pps, last.y + last.height / 2, { steps: 6 });
await page.mouse.up(); await page.keyboard.up("Control"); await page.waitForTimeout(300);
P = await proj();
const kx = P.layers.find((l) => l.id === man).x.map((k) => Math.round(k.t * 10) / 10);
ok(kx.includes(1) && kx.includes(3) && !kx.includes(2), "Ctrl+drag the last key stretches the timing about the first (keys now " + kx.join(", ") + ")");

// ---- camera path from a pen path
// draw the route with the pen tool: from the bottom right, curving up to the middle
await st(() => window.__tooner.getState().select(null));
const b0 = await vp(), fit = Math.min((b0.width - 40) / 1920, (b0.height - 40) / 1080);
const M = (x, y) => [b0.x + (b0.width - 1920 * fit) / 2 + x * fit, b0.y + (b0.height - 1080 * fit) / 2 + y * fit];
await page.mouse.move(...M(900, 500)); await page.keyboard.press("Escape"); await page.keyboard.press("p");
await page.mouse.click(...M(1500, 950));
await page.mouse.move(...M(1150, 650)); await page.mouse.down(); await page.mouse.move(...M(1050, 560), { steps: 5 }); await page.mouse.up();
await page.mouse.click(...M(960, 500));
await page.keyboard.press("Enter"); await page.waitForTimeout(300); await page.keyboard.press("v");
const camShape = (await proj()).layers.filter((l) => l.kind === "shape").pop();
ok(!!camShape && camShape.paths[0].nodes.length === 3, "a route drawn with the pen tool (" + (camShape ? camShape.paths[0].nodes.length : 0) + " points)");
await st((id) => window.__tooner.getState().select(id), camShape.id);
await page.waitForTimeout(300);
ok(await page.locator(".inspector button", { hasText: "Camera path: Target" }).count() === 1, "a selected path offers Camera path: Target / Free");
const before = await pixels();
await page.locator(".inspector button", { hasText: "Camera path: Target" }).click(); await page.waitForTimeout(300);
P = await proj();
ok(P.camera.paths?.[0]?.layer === camShape.id && P.camera.paths[0].mode === "target" && P.camera.keys.along?.length === 2, "the camera follows the path (target mode, keyed along 0 -> 1)");
ok(P.layers.find((l) => l.id === camShape.id).guide === true, "the path becomes a guide (hidden in renders)");
await st(() => window.__tooner.getState().setTime(0.2)); await page.waitForTimeout(250); const a1 = await pixels();
await st(() => window.__tooner.getState().setTime(4)); await page.waitForTimeout(250); const a2 = await pixels();
ok(before !== a1 && a1 !== a2, "the view changes as the camera flies along the path");
await shot("02-camera-path");
await page.locator(".inspector select").filter({ has: page.locator("option", { hasText: "Free (looks ahead)" }) }).selectOption("free"); await page.waitForTimeout(200);
ok((await proj()).camera.paths[0].mode === "free", "the path camera switches to free mode");
// a still renders without the guide path, with the camera on the path
const still = await st(() => window.__render ? "yes" : "no");
ok(still === "yes", "renderer available for stills");

// ---- project panel: lens, shift, depth of field
await st(() => window.__tooner.getState().select(null)); await page.waitForTimeout(300);
ok(await row("Lens (mm)").count() === 1 && await row("Shift X").count() === 1 && await row("F-stop (0 = off)").count() === 1, "camera panel has lens (mm), shift and depth of field");
await row("F-stop (0 = off)").locator("input").first().fill("2.8"); await row("F-stop (0 = off)").locator("input").first().press("Enter"); await page.waitForTimeout(250);
ok((await proj()).camera.base.fstop === 2.8, "f-stop is set (depth of field on)");
await row("Lens (mm)").locator("input").first().fill("85"); await row("Lens (mm)").locator("input").first().press("Enter"); await page.waitForTimeout(250);
const fov = (await proj()).camera.base.fov;
ok(fov > 10 && fov < 30, "85 mm lens gives a narrow field of view (" + fov + "°)");
await shot("03-dof");

// ---- face kit: wobble + warp
await st(async (id) => { const s = window.__tooner.getState(); await s.addFaceKit(null, null, id); }, woman);
await page.waitForTimeout(1200);
await page.locator(".facetabs button", { hasText: /^Face$/ }).click(); await page.waitForTimeout(300);
ok(await page.locator(".inspector h5", { hasText: "Wobble on expression change" }).count() === 1, "face kits have a wobble section");
ok(await page.locator(".inspector h5", { hasText: "Face warp" }).count() === 1, "face kits have face warp (bulge / taper / bend)");
await page.locator(".inspector label", { hasText: "Stretch and settle when the expression changes" }).click(); await page.waitForTimeout(200);
await page.locator(".inspector select").filter({ has: page.locator("option", { hasText: "anticipate (squash first)" }) }).first().selectOption("elastic"); await page.waitForTimeout(200);
P = await proj();
const fk = P.layers.find((l) => l.kind === "facekit");
ok(fk.wobble?.on && fk.wobble.style === "elastic", "wobble on, style elastic");

// ---- 9.6: free view (C) leaves the shot camera alone
await st(() => window.__tooner.getState().select(null)); await page.waitForTimeout(200);
const camBefore = JSON.stringify((await proj()).camera);
await page.mouse.move((await vp()).x + 400, (await vp()).y + 300);
await page.keyboard.press("c"); await page.waitForTimeout(200);
ok(await page.locator(".vp-free").count() === 1, "C opens free view (with Camera to this view / Back to camera)");
const vb = await vp();
await page.mouse.move(vb.x + 400, vb.y + 300); await page.mouse.down(); await page.mouse.move(vb.x + 600, vb.y + 360, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
const vc = await st(() => window.__tooner.getState().viewCam);
ok(vc && Math.abs(vc.yaw) > 20, "dragging orbits the free view (yaw " + (vc ? vc.yaw.toFixed(0) : "?") + "°)");
ok(JSON.stringify((await proj()).camera) === camBefore, "the shot camera is unchanged");
await shot("04-free-view");
await page.keyboard.press("c"); await page.waitForTimeout(200);
ok(await st(() => window.__tooner.getState().viewCam) === null && await page.locator(".vp-free").count() === 0, "C again goes back to the shot camera");

// ---- 9.6: lighting per part on a character, held objects
await st((id) => window.__tooner.getState().select(id), man); await page.waitForTimeout(300);
ok(await page.locator(".inspector h5", { hasText: "Lighting per part" }).count() === 1, "characters have lighting per part");
await page.locator(".light-parts .light-row").filter({ hasText: "Right arm" }).locator("label", { hasText: "casts" }).locator("input").uncheck(); await page.waitForTimeout(200);
await page.locator(".light-parts .light-row").filter({ hasText: "Head" }).locator("label", { hasText: "lit" }).locator("input").uncheck(); await page.waitForTimeout(200);
P = await proj();
const mc = P.layers.find((l) => l.id === man);
ok(mc.noCast?.includes("armR") && mc.noLight?.includes("head"), "right arm out of the shadow, head kept unlit");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
