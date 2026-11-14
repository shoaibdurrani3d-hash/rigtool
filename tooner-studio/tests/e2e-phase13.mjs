// Phase 13 end-to-end: the Blender bridge. Tooner exports the story (cards, camera, lights, 3D objects, physics rules),
// then Blender (bpy, if installed) builds the scene and runs the rules: the barrel is pushed, hits Rusty, his body goes
// dynamic at the contact and flies as a cut-out; the camera follows; the card switches to the reaction drawings.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase13");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const ex = path.join(out, "barrel_day");
const r = spawnSync(require("electron"), ["--no-sandbox", root, "--script", path.join(root, "examples/blender.story.txt"), "--blender", ex, "--height", "640"], { cwd: root, encoding: "utf8", timeout: 600000 });
ok(r.status === 0, "the export command finishes" + (r.status ? ": " + (r.stdout + r.stderr).slice(-400) : ""));
const S = JSON.parse(fs.readFileSync(path.join(ex, "scene.json"), "utf8"));
ok(S.frames === 216 && S.fps === 24 && S.shots.length === 3, `scene: ${S.frames} frames at ${S.fps} fps, ${S.shots.length} shots`);
ok(S.camera.length === S.frames && S.lights.length === S.frames, "camera and lights for every frame");
const C = S.characters[0];
ok(C && C.name === "Rusty" && C.frames.length === S.frames && Object.keys(C.joints[0]).length > 10, "Rusty: card place and joints every frame");
const pngs = fs.readdirSync(path.join(ex, C.dir)).filter((f) => f.endsWith(".png"));
ok(pngs.length === S.frames, "one drawing per frame (" + pngs.length + ")");
ok(S.objects.length === 2 && S.objects.every((o) => fs.existsSync(path.join(ex, o.file))), "the set and the barrel are exported as glTF");
ok(S.rules.length === 3 && S.rules[2].args.when === "Barrel", "the BLENDER: rules come along");
// the card is sharp enough for 640-high video and not empty
const png = fs.readFileSync(path.join(ex, C.dir, "0001.png"));
ok(png.readUInt32BE(16) >= 512 && png.length > 20000, "the drawings are big enough and not blank (" + png.readUInt32BE(16) + " px)");
// Blender (pip bpy) if this machine has it
const py = spawnSync("python3", ["-c", "import bpy"], { encoding: "utf8" });
if (py.status === 0) {
  const run = path.join(out, "run.py");
  fs.writeFileSync(run, `import sys, runpy\nsys.argv = ["blender", "--"] + sys.argv[1:]\nruntpy = runpy.run_path(${JSON.stringify(path.join(root, "blender/tooner_render.py"))}, run_name="__main__")\n`);
  const b = spawnSync("python3", [run, ex, "--save", path.join(out, "scene.blend"), "--no-render"], { encoding: "utf8", timeout: 900000 });
  const log = b.stdout + b.stderr;
  ok(b.status === 0, "Blender builds the scene" + (b.status ? ": " + log.slice(-600) : ""));
  const m = /Barrel hits Rusty at frame (\d+)/.exec(log);
  ok(!!m && +m[1] > 130 && +m[1] < 170, "the rule finds the hit in Blender's physics (" + (m ? "frame " + m[1] : "none") + ")");
  const chk = path.join(out, "check.py");
  fs.writeFileSync(chk, `import bpy, json
bpy.ops.wm.open_mainfile(filepath=${JSON.stringify(path.join(out, "scene.blend"))})
sc = bpy.context.scene; b = bpy.data.objects["Rusty_body"]; cam = sc.camera
sc.frame_set(${m ? m[1] : 147}); p0 = b.matrix_world.translation.copy(); c0 = cam.matrix_world.translation.copy()
top = 0
for f in range(${m ? m[1] : 147}, sc.frame_end + 1):
    sc.frame_set(f); top = max(top, b.matrix_world.translation.z)
p1 = b.matrix_world.translation.copy(); c1 = cam.matrix_world.translation.copy()
print("RESULT", json.dumps({"dist": (p1 - p0).length, "top": top, "end_z": p1.z, "cam": (c1 - c0).length, "shadow": "Rusty_shadow" in bpy.data.objects, "rig": len(bpy.data.objects["Rusty_rig"].data.bones)}))
`);
  const c = spawnSync("python3", [chk], { encoding: "utf8" });
  const R = JSON.parse((/RESULT (.*)/.exec(c.stdout) || [0, "{}"])[1]);
  ok(R.dist > 3 && R.top > 1.2, `Rusty is thrown: ${R.dist?.toFixed(1)} m away, ${R.top?.toFixed(1)} m up`);
  ok(R.end_z > 0 && R.end_z < 0.6, "…and lands on the ground, not through it (" + R.end_z?.toFixed(2) + " m)");
  ok(R.cam > 1, "the camera follows him (" + R.cam?.toFixed(1) + " m)");
  ok(R.shadow && R.rig >= 10, `a sun-facing shadow card and an armature with ${R.rig} bones`);
  ok(fs.existsSync(path.join(ex, C.dir + "_final", "0216.png")), "the card switches to the reaction drawings from the hit");
} else console.log("(bpy not installed here: the Blender half is skipped)");
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
