// Phase 14I: build one animated Tooner project (.tooner) per shot of a "shot pack".
//   npx vite-node scripts/shots-to-projects.ts <packDir> <outDir> [shotId...]      (or: npm run shots -- <packDir> <outDir> [shotId...])
// packDir: shotdata/<id>.json, shots/<id>_scene.svg, shots/<id>.mp3, characters/bodies/<rig>_rig.svg, characters/faces/<face>_face.svg
// outDir gets <id>.tooner for every shot and report.csv (one row per shot).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildShotProject, csvLine, reportRow, REPORT_HEADER, type ShotInput, type ShotJson } from "../src/engine/shotProject";

const [packDir, outDir, ...ids0] = process.argv.slice(2).filter((a) => a !== "--");
if (!packDir || !outDir) { console.error("usage: shots-to-projects <packDir> <outDir> [shotId...]"); process.exit(2); }

const readIf = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);

// ---- audio: data URL + length + waveform peaks (max |sample| per 1/50 s, like the app's own) ----
// length: from the MP3 frames (no tools needed); peaks: decoded with ffmpeg when it is installed, else an empty waveform (the sound still plays)
function mp3Seconds(b: Buffer): number {
  let i = 0;
  if (b.slice(0, 3).toString() === "ID3") i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  const BR: Record<string, number[]> = { "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
  const SR: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let sec = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, bri = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) { i++; continue; }
    const kbps = BR[(ver === 3 ? "1" : "2") + "-3"][bri], sr = SR[ver][sri], spf = ver === 3 ? 1152 : 576;
    const len = Math.floor(((ver === 3 ? 144 : 72) * kbps * 1000) / sr) + pad;
    sec += spf / sr; i += Math.max(4, len);
  }
  return sec;
}
function audioOf(file: string, name: string) {
  const buf = fs.readFileSync(file);
  let dur = mp3Seconds(buf), peaks: number[] = [];
  try {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "s16le", "-ac", "1", "-ar", "8000", "-"], { maxBuffer: 1 << 28 });
    const n = Math.floor(raw.length / 2), per = 160;
    for (let a = 0; a < n; a += per) { let m = 0; for (let j = a; j < Math.min(n, a + per); j++) m = Math.max(m, Math.abs(raw.readInt16LE(j * 2)) / 32768); peaks.push(Math.round(m * 1000) / 1000); }
    dur = n / 8000;
  } catch { peaks = []; }
  return { src: "data:audio/mpeg;base64," + buf.toString("base64"), name, dur: Math.round(dur * 1000) / 1000, peaks };
}

const ids = ids0.length ? ids0 : fs.readdirSync(path.join(packDir, "shotdata")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
fs.mkdirSync(outDir, { recursive: true });
const rows: string[][] = [];
let failed = 0;
for (const id of ids) {
  try {
    const shot = JSON.parse(fs.readFileSync(path.join(packDir, "shotdata", id + ".json"), "utf8")) as ShotJson;
    const sceneSvg = readIf(path.join(packDir, "shots", id + "_scene.svg")) ?? (shot.scene_svg ? readIf(path.join(packDir, "shots", shot.scene_svg)) : null);
    if (!sceneSvg) throw new Error("no scene SVG (shots/" + id + "_scene.svg)");
    const mp3 = [path.join(packDir, "shots", id + ".mp3"), shot.audio ? path.join(packDir, "shots", shot.audio) : ""].find((f) => f && fs.existsSync(f));
    const bodies: Record<string, string> = {}, faces: Record<string, string> = {};
    for (const ch of Object.values(shot.chars || {})) {
      const b = readIf(path.join(packDir, "characters", "bodies", ch.rig + "_rig.svg")); if (b) bodies[ch.rig] = b;
      const fk = ch.face || ch.rig, f = readIf(path.join(packDir, "characters", "faces", fk + "_face.svg")); if (f) faces[fk] = f;
    }
    const inp: ShotInput = { shot, sceneSvg, audio: mp3 ? audioOf(mp3, id) : null, bodies, faces };
    const { project, report } = buildShotProject(inp);
    for (const ch of Object.values(shot.chars || {})) if (!faces[ch.face || ch.rig] && bodies[ch.rig]) report.warnings.push(`face "${ch.face || ch.rig}" not found: premade kit used`);
    const out = path.join(outDir, id + ".tooner");
    fs.writeFileSync(out, JSON.stringify(project));
    rows.push(reportRow(report));
    console.log(`${id}: ${report.layers} layers (${report.groups} groups, ${report.sceneLayers} scene, ${report.rigged} rigged), ${report.keys} keys, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB` + (report.warnings.length ? `, ${report.warnings.length} warning(s)` : ""));
  } catch (e) {
    failed++; rows.push([id, "", "", "", "", "", "", "", "", "", "", "FAILED: " + (e as Error).message]);
    console.error(`${id}: FAILED ${(e as Error).message}`);
  }
}
fs.writeFileSync(path.join(outDir, "report.csv"), [REPORT_HEADER, ...rows].map(csvLine).join("\n") + "\n");
console.log(`${ids.length - failed}/${ids.length} shots written to ${outDir} (report.csv)`);
process.exit(failed ? 1 : 0);
