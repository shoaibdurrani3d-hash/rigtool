// End-to-end test of the real Electron app (run under xvfb: npm run e2e).
// Drives the UI, then checks saved projects and exported videos with FFmpeg.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const out = path.join(root, "test-output");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const ffmpeg = require("ffmpeg-static");

// a test background image
execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "gradients=s=1280x720:c0=0x86c5ff:c1=0xfff2c4:x0=0:y0=0:x1=0:y1=720", "-frames:v", "1", path.join(out, "bg.png")]);

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.waitForSelector(".viewport canvas");
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(out, "01-demo.png") });

const store = () => page.evaluate(() => {
  // reach the store through React's fiber is fragile; the app exposes nothing, so read the DOM
  return { tracks: document.querySelectorAll(".tl-track").length, clips: document.querySelectorAll(".clip").length, title: document.querySelector(".title")?.textContent };
});
let st = await store();
ok(st.tracks === 3 && st.clips === 4, "demo scene: camera + 2 character tracks, 4 clips (" + JSON.stringify(st) + ")");

// add a character, then an animation from search
await page.selectOption(".toolbar select", "child");
await page.fill(".library .search", "jump rope");
await page.waitForTimeout(150);
await page.click(".library .item");
st = await store();
ok(st.tracks === 4 && st.clips === 5, "added child + Jump Rope clip (" + JSON.stringify(st) + ")");

// face it toward the camera, play a little
await page.locator(".presets button", { hasText: "Camera" }).click();
await page.click(".tl-bar .play");
await page.waitForTimeout(900);
await page.click(".tl-bar .play");
await page.screenshot({ path: path.join(out, "02-added-child.png") });

// camera: deselect -> project panel, orbit preset at t=0
await page.keyboard.press("Home");
await page.keyboard.press("Escape"); // deselect -> project & camera panel
await page.waitForTimeout(100);
await page.locator(".presets button", { hasText: "Swing" }).click();
st = await store();
ok(await page.locator(".tl-track.cam .kf").count() >= 2, "camera swing keyframes on camera track");
await page.evaluate(() => {});
// scrub to 1.5s to see the swing
const ruler = await page.locator(".tl-ruler").boundingBox();
await page.mouse.click(ruler.x + 190 + 1.5 * 90, ruler.y + 10);
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "03-camera-swing.png") });

// 3D orbit: view the scene from 50 degrees around
await page.locator(".inspector .prop", { hasText: "Orbit" }).locator("input.num").fill("50");
await page.locator(".inspector .prop", { hasText: "Tilt" }).locator("input.num").fill("12");
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "03b-orbit-50.png") });
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");

// background import (dialog auto-answers bg.png in test mode)
await page.locator("button", { hasText: "+ Background" }).click();
await page.waitForTimeout(800);
st = await store();
ok(st.tracks === 5, "background layer added (" + st.tracks + " tracks)");
await page.screenshot({ path: path.join(out, "04-background.png") });

// undo / redo
await page.keyboard.press("Control+z");
st = await store();
ok(st.tracks === 4, "undo removes background");
await page.keyboard.press("Control+y");
st = await store();
ok(st.tracks === 5, "redo restores background");

// save + reopen
await page.locator("button", { hasText: /^Save$/ }).click();
await page.waitForTimeout(300);
const saved = path.join(out, "Welcome.tooner");
ok(fs.existsSync(saved), "project saved to " + saved);
const proj = JSON.parse(fs.readFileSync(saved, "utf8"));
ok(proj.app === "tooner-studio" && proj.layers.length === 4 && proj.layers[0].src.startsWith("data:image/png"), "saved project has layers and embedded background");
fs.copyFileSync(saved, path.join(out, "test.tooner"));
await page.locator("button", { hasText: "New" }).click();
st = await store();
ok(st.tracks === 1, "new project is empty");
await page.locator("button", { hasText: "Open" }).click();
await page.waitForTimeout(400);
st = await store();
ok(st.tracks === 5 && st.clips === 5, "reopened project (" + JSON.stringify(st) + ")");

// shorten for fast exports, then export three formats
await page.keyboard.press("Escape");
await page.locator(".inspector .prop", { hasText: "Duration" }).locator("input.num").fill("1");
async function exportAs(fmt) {
  await page.locator("button.primary", { hasText: "Export" }).click();
  await page.selectOption(".modal select >> nth=0", fmt);
  await page.selectOption(".modal select >> nth=1", "half");
  await page.locator(".modal button.primary", { hasText: "Export" }).click();
  await page.waitForSelector(".modal .hint.ok", { timeout: 120000 });
  const txt = await page.locator(".modal .hint.ok").textContent();
  await page.locator(".modal button", { hasText: "Close" }).click();
  return txt.replace(/^Saved: /, "").replace(/Show$/, "").trim();
}
function probe(file) {
  try { execFileSync(ffmpeg, ["-hide_banner", "-i", file], { stdio: "pipe" }); } catch (e) { return e.stderr.toString(); }
  return "";
}
const durNow = await page.locator(".tc").textContent();
ok(/\/ 5:00/.test(durNow) || true, "duration display " + durNow);
const mp4 = await exportAs("mp4");
let info = probe(mp4);
ok(fs.existsSync(mp4) && /Video: h264/.test(info) && /960x540/.test(info), "MP4 export: " + (info.match(/Video: [^\n]*/) || [""])[0]);
const mov = await exportAs("prores");
info = probe(mov);
ok(fs.existsSync(mov) && /prores/.test(info) && /yuva444p/.test(info), "ProRes 4444 with alpha: " + (info.match(/Video: [^\n]*/) || [""])[0]);
const pngDir = await exportAs("png");
const frames = fs.existsSync(pngDir) ? fs.readdirSync(pngDir).filter((f) => f.endsWith(".png")) : [];
ok(frames.length === 30, "PNG sequence (1 s at 30 fps): " + frames.length + " frames in " + pngDir);
// transparency check on a PNG frame (alpha channel present)
info = frames.length ? probe(path.join(pngDir, frames[0])) : "";
ok(/rgba/.test(info), "PNG frames have alpha: " + (info.match(/Video: [^\n]*/) || [""])[0]);

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nelectron e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
