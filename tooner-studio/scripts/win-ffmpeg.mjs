// Puts a Windows x64 FFmpeg at vendor/win-ffmpeg/ffmpeg.exe for the installer.
// On Windows (CI) it copies ffmpeg-static's binary; elsewhere it downloads the
// same build family's Windows binary.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const dest = path.join(here, "..", "vendor", "win-ffmpeg", "ffmpeg.exe");
fs.mkdirSync(path.dirname(dest), { recursive: true });
if (fs.existsSync(dest)) { console.log("win-ffmpeg: already present"); process.exit(0); }
if (process.platform === "win32") {
  fs.copyFileSync(require("ffmpeg-static"), dest);
  console.log("win-ffmpeg: copied from ffmpeg-static");
  process.exit(0);
}
const url = "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz";
console.log("win-ffmpeg: downloading " + url);
const res = await fetch(url);
if (!res.ok) { console.error("win-ffmpeg: download failed " + res.status); process.exit(1); }
fs.writeFileSync(dest, zlib.gunzipSync(Buffer.from(await res.arrayBuffer())));
console.log("win-ffmpeg: wrote " + dest);
