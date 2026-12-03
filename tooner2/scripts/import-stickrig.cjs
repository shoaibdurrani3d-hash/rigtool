// Imports the Tooner Studio / StickRig pose + animation library (repo root src/: 665 poses, 164 animations, PNG thumbnails) into
// Tooner 2 data files (src/data/stickrigLib.json + stickrigThumbs.json). Reads the old files, never changes them.
// Run: cd tooner2 && node scripts/import-stickrig.cjs
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = path.join(__dirname, "..", "..", "src"), OUT = path.join(__dirname, "..", "src", "data");
const ctx = { console };
vm.createContext(ctx);
for (const f of ["core.js", "rig.js", "poses.js", "anims.js", "library.js", "thumbs.js"]) vm.runInContext(fs.readFileSync(path.join(SRC, f), "utf8"), ctx, { filename: f });
const SR = ctx.SR;
// keep only what the Tooner 2 rig uses (body, spine, neck, arms, legs, feet, hips offset / lift / squash, no auto-ground)
const KEEP = ["v", "b", "s", "h", "a", "l", "f", "fe", "x", "lift", "sq", "ng", "e", "o"];
const slim = (p) => { const q = {}; for (const k of KEEP) if (p[k] !== undefined && !(Array.isArray(p[k]) && p[k].every((x) => x === 0))) q[k] = p[k]; return q; };
const poses = SR.allPoses().map((p) => ({ id: p.id, n: p.n, cat: p.cat, ...slim(p) }));
const anims = SR.allAnims().map((a) => ({ id: a.id, n: a.n, cat: a.cat, len: a.len, loop: !!a.loop, ...(a.travel ? { travel: a.travel } : {}), keys: a.keys.map(([f, p]) => [f, slim(SR.merge({ v: "s" }, p))]) }));
const thumbs = {};
for (const [k, v] of Object.entries(SR.THUMBS || {})) thumbs[k] = Buffer.from(v, "latin1").toString("base64");
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "stickrigLib.json"), JSON.stringify({ source: "Tooner Studio StickRig library " + SR.VERSION, poses, anims }));
fs.writeFileSync(path.join(OUT, "stickrigThumbs.json"), JSON.stringify(thumbs));
console.log(`poses ${poses.length}, animations ${anims.length}, thumbnails ${Object.keys(thumbs).length}`);
