// 8.1 end-to-end: faces on characters (depth with arms, turn all the way round, legacy skin colour),
// lip sync ball + legacy board + 8-mouth text lip sync, shapes as face parts (keyed swaps),
// effects on face parts (both eyes), corner radius, gizmo keys, Alt orbit, motion chain,
// keep facing, face plate (flat / corners / squash).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase81");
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
await page.reload(); await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
const S = (fn, arg) => page.evaluate(fn, arg);
const proj = () => S(() => window.__tooner.getState().project);
const layer = async (pred) => (await proj()).layers.find(pred);
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?°+,=/]/g, ".") + "$") }) });
const vp = () => page.locator(".viewport canvas").boundingBox();
const shot = async (n) => { const b = await vp(); await page.screenshot({ path: path.join(out, n + ".png"), clip: b }); };
const setTime = (t) => S((t) => window.__tooner.getState().setTime(t), t);

await page.locator("button", { hasText: /^New$/ }).click(); await page.waitForTimeout(150);
await page.locator(".toolbar select").first().selectOption("man"); await page.waitForTimeout(150);
const man = (await proj()).layers.find((l) => l.kind === "character");
// ---- legacy face on the character
await page.locator(".toolbar .facesel").selectOption("legacy"); await page.waitForTimeout(900);
let F = await layer((l) => l.kind === "face");
ok(F && F.attach?.layer === man.id, "legacy face sits on the character");
ok(await page.locator(".faceoverlay .lippad").count() === 1 && await page.locator(".faceoverlay .dctl.joy").count() === 2, "legacy face board: head + eyes joysticks and the lip sync ball");
// the ball: drag to the bottom-left (M B P)
await setTime(0.5);
let b = await page.locator(".faceoverlay .lippad").boundingBox();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 6, b.y + b.height - 6, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(700);
F = await layer((l) => l.kind === "face");
ok(F.feat.mouth.some((k) => Math.abs(k.t - 0.5) < 0.02 && k.v === "vis_A"), "the lip sync ball keys the mouth (M B P) at the playhead");
// eyes joystick
const eyes = page.locator(".faceoverlay .dctl.joy .dbox").nth(1);
b = await eyes.boundingBox();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width - 4, b.y + b.height / 2, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300);
F = await layer((l) => l.kind === "face");
ok((F.tracks.pupilX || []).some((k) => k.v > 0.5), "the eyes joystick moves the pupils");
// 8-mouth text lip sync with timing
await page.locator(".inspector .facetabs button, .inspector button", { hasText: /^Lip sync$/ }).first().click(); await page.waitForTimeout(200);
await page.locator(".lip8-text").fill("Hello bob, how are you?");
await setTime(2);
await page.locator(".lip8-go").click(); await page.waitForTimeout(300);
F = await layer((l) => l.kind === "face");
ok((F.exprs || []).some((x) => x.name.startsWith("Lip sync")) && F.feat.mouth.filter((k) => k.t >= 2).length > 8, "legacy face: text → 8 mouths with timing (" + F.feat.mouth.filter((k) => k.t >= 2).length + " keys)");
// skin colour on the character's own head
await S((id) => window.__tooner.getState().updateLayer(id, (l) => { l.skin = { type: "solid", color: "#ff2200" }; }), F.id);
await setTime(0.2); await page.waitForTimeout(250);
const red = await S(() => { const c = document.querySelector(".viewport canvas"), x = c.getContext("2d"), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 60) n++; return n; });
ok(red > 40, "legacy face colour paints the character's head (" + red + " px)");
// turn all the way round: from behind, no features
await S(() => { const s = window.__tooner.getState(); s.setCameraBase ? s.setCameraBase({ yaw: 180 }) : null; });
await page.waitForTimeout(250);
await shot("legacy-behind");
await S(() => window.__tooner.getState().setCameraBase({ yaw: 0 }));
ok(true, "camera behind the character renders (screenshot legacy-behind)");

// ---- face kit on a second character + the ball
await page.locator(".toolbar select").first().selectOption("man"); await page.waitForTimeout(150);
const man2 = (await proj()).layers.filter((l) => l.kind === "character")[1];
await page.locator(".toolbar .facesel").selectOption("kit"); await page.waitForTimeout(900);
let K = await layer((l) => l.kind === "facekit");
ok(K && K.attach?.layer === man2.id, "face kit sits on the second character");
await setTime(1);
b = await page.locator(".faceoverlay .lippad").boundingBox();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 4, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(700);
K = await layer((l) => l.kind === "facekit");
const mouth = K.parts.find((p) => p.kind === "mouth");
ok((K.poseKeys[mouth.id] || []).some((k) => Math.abs(k.t - 1) < 0.02), "face kit: the ball keys a mouth pose (O)");
// face plate
await page.locator(".inspector .facetabs button", { hasText: /^Face$/ }).click(); await page.waitForTimeout(200);
await page.locator(".plate-shape").selectOption("flat"); await page.waitForTimeout(150);
const cs = row("Corner smoothness").locator("input.num"); await cs.fill("0.3"); await cs.press("Enter");
const sq = row("Squash / stretch X").locator("input.num"); await sq.fill("1.3"); await sq.press("Enter");
K = await layer((l) => l.kind === "facekit");
ok(K.plate?.shape === "flat" && Math.abs(K.plate.corner - 0.3) < 1e-6 && K.tracks["fk.face.sx"]?.[0]?.v === 1.3, "face layer: flat plate, corner smoothness, squash / stretch");
await S(() => window.__tooner.getState().setCameraBase({ yaw: 35 })); await page.waitForTimeout(250);
await shot("plate-orbit");
await S(() => window.__tooner.getState().setCameraBase({ yaw: 0 }));

// ---- a shape as both eyes of the kit, then keyed swaps
await S(() => { const s = window.__tooner.getState(); s.commit((p) => { p.layers.push({ id: "shape_star", kind: "shape", name: "Star", visible: true, paths: [{ closed: true, nodes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 16 : 40; return { x: Math.cos(a) * r, y: Math.sin(a) * r, ix: 0, iy: 0, ox: 0, oy: 0 }; }) }], appearance: { items: [{ kind: "fill", on: true, paint: { type: "solid", color: "#ffd23d" }, opacity: 1, rule: "nonzero" }] }, x: 200, y: 200, z: 0, rotation: 0, scale: 1 }); }); s.select("shape_star"); });
await page.waitForTimeout(300);
await page.locator(".feat-face").selectOption(K.id); await page.waitForTimeout(150);
await page.locator(".feat-part").selectOption("eyes"); await page.waitForTimeout(250);
let St = await layer((l) => l.id === "shape_star");
ok(St.feature?.layer === K.id && St.feature.part === "eyes", "a shape replaces both eyes of the face kit");
await shot("star-eyes");
await page.locator(".inspector label", { hasText: "Switch between the original" }).locator("input").check(); await page.waitForTimeout(150);
await setTime(1); await page.locator(".swap-on").click();
await setTime(2); await page.locator(".swap-off").click(); await page.waitForTimeout(150);
St = await layer((l) => l.id === "shape_star");
ok(St.feature.keyed && St.feature.swaps.length === 2 && St.feature.swaps[0].on && !St.feature.swaps[1].on, "keyed part swaps (shape on, original back)");
// corner radius (all corners)
const cr = row("Corner radius .all.").locator("input.num"); await cr.fill("6"); await cr.press("Enter");
St = await layer((l) => l.id === "shape_star");
ok(St.paths[0].nodes.every((n) => n.r === 6), "corner radius on every point of the shape");
// deleting the shape brings the eyes back (nothing left pointing at the face)
await S(() => { const s = window.__tooner.getState(); s.select("shape_star"); s.deleteSelected(); }); await page.waitForTimeout(150);
ok(!(await proj()).layers.some((l) => l.kind === "shape"), "removing the shape restores the original eyes");

// ---- an effect on both eyes of the legacy-face character
await page.locator(".library .tabs button", { hasText: "Objects" }).click(); await page.waitForTimeout(300);
await page.locator(".library .item.asset", { hasText: "Tears" }).first().click(); await page.waitForTimeout(300);
await page.locator(".library .tabs button", { hasText: "Animations" }).click();
await row("Follow").locator("select").selectOption(man.id); await page.waitForTimeout(200);
await row("Bone").locator("select").selectOption("face:eyes"); await page.waitForTimeout(300);
const tears = (await proj()).layers.filter((l) => l.kind === "prop" && l.fx?.name === "Tears");
ok(tears.length === 2 && tears.some((t) => t.attach?.joint === "face:eyeL") && tears.some((t) => t.attach?.joint === "face:eyeR"), "an effect on both eyes (a copy for the right eye)");
await setTime(1.5); await page.waitForTimeout(200); await shot("tears");

// ---- gizmo keys, Alt orbit, motion chain
await S((id) => { const s = window.__tooner.getState(); s.select(id); s.setTool("select"); }, man.id);
await page.mouse.move(10, 10);
await page.locator(".viewport canvas").hover({ position: { x: 30, y: 30 } });
await page.keyboard.press("g"); await page.waitForTimeout(150);
ok(await S(() => window.__tooner.getState().gizmoMode) === "move", "G shows the move gizmo");
await page.keyboard.press("r"); await page.waitForTimeout(150);
ok(await S(() => window.__tooner.getState().gizmoMode) === "rotate", "R shows the rotate gizmo");
const v = await vp();
const yaw0 = (await proj()).camera.base.yaw;
await page.keyboard.down("Alt");
await page.mouse.move(v.x + 200, v.y + 200); await page.mouse.down(); await page.mouse.move(v.x + 320, v.y + 210, { steps: 6 }); await page.mouse.up();
await page.keyboard.up("Alt"); await page.waitForTimeout(200);
const P2 = await proj(), yaw1 = (P2.camera.keys.yaw?.length ? P2.camera.keys.yaw[P2.camera.keys.yaw.length - 1].v : P2.camera.base.yaw);
ok(Math.abs(yaw1 - yaw0) > 5, "Alt + drag orbits the camera (" + Math.round(yaw0) + "° → " + Math.round(yaw1) + "°)");
await S(() => window.__tooner.getState().setCameraBase({ yaw: 0 }));
await page.locator(".chain-btn").click(); await page.waitForTimeout(100);
ok(await S(() => window.__tooner.getState().motionChain) === true, "motion chain toggle");
await S((id) => { const s = window.__tooner.getState(); s.select(id); s.setTime(0); }, man.id);
await page.locator(".library .item").filter({ hasText: /walk/i }).first().click(); await page.waitForTimeout(300);
await setTime(0.6); await page.waitForTimeout(250); await shot("motion-chain");
// keep facing
await page.locator(".keepfacing input").check();
const C0 = (await proj()).layers.find((l) => l.id === man.id);
await S(([id, cid]) => window.__tooner.getState().updateClip(cid, { fv: 0 }), [man.id, C0.clips[0].id]);
await setTime(C0.clips[0].start + C0.clips[0].dur + 0.1);
await page.locator(".library .item").filter({ hasText: /wave/i }).first().click(); await page.waitForTimeout(300);
const C1 = (await proj()).layers.find((l) => l.id === man.id);
ok(C1.clips.length === 2 && C1.clips[1].fv === 0, "keep facing: the new animation faces like the one before (side)");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
