// Video quality presets for the export (the encoder side of "render quality").
const PRESETS = { standard: { mp4: ["20", "medium"], webm: "32" }, high: { mp4: ["16", "slow"], webm: "26" }, max: { mp4: ["10", "slow"], webm: "18" } };
function qualityArgs(o, format) {
  const q = PRESETS[o.quality] || PRESETS.high;
  if (format === "mp4") return ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", q.mp4[0], "-preset", q.mp4[1], "-tune", "animation", "-movflags", "+faststart"];     // -tune animation: made for flat-colour cartoons
  if (format === "webm") return ["-c:v", "libvpx-vp9", "-pix_fmt", o.transparent ? "yuva420p" : "yuv420p", "-b:v", "0", "-crf", q.webm, "-row-mt", "1"];
  return null;
}
module.exports = { PRESETS, qualityArgs };
