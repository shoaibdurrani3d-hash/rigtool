// 14O: with every new bone channel at 0 the 24 real frames (P2-02 + P2-08, plain / Walk / Dash / pose, 3 times) hash like the saved baseline (tests/browser/baseline14o.json, made BEFORE the 3D change).
//  MODE=baseline saves it. Exports check(p).
const { mods } = require("./h.cjs");
const { loadReal, P2_02, P2_08 } = require("./real.cjs");
const fs = require("fs"), path = require("path"), BASE = path.join(__dirname, "baseline14o.json");
const frames = (p) => mods(p, async (M, st, a) => {
  const R = await import("/src/engine/render.ts"), SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default;
  const AL = Object.values(SR.ANIMS), PL = Object.values(SR.POSES), id = (n) => AL.find((q) => q.n === n).id;
  const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d", { willReadFrequently: true });
  const hash = (d) => { let h = 2166136261; for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619) >>> 0; return h; };
  const out = {};
  for (const [nm, mk] of [["plain", null], ["walk", ["anim", "Walk"]], ["dash", ["anim", "Dash / Chase"]], ["pose", ["pose", PL[40].id]]]) {
    const P = JSON.parse(JSON.stringify(st.getState().project));
    if (mk) for (const L of P.layers) if (L.kind === "rig") { L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [M.project.makeClip(mk[0], mk[0] === "anim" ? id(mk[1]) : mk[1], 0)]; }
    for (const t of [0.2, 0.5, 1.0]) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, P, t, { transparent: false, noLights: true }); out[nm + "@" + t] = hash(ctx.getImageData(0, 0, 1920, 1080).data); }
  }
  return out;
}, {});
async function all(p) { const res = {}; for (const f of [P2_02, P2_08]) { await loadReal(p, f, 0); await p.waitForTimeout(2200); res[f] = await frames(p); } return res; }
async function check(p, ok) {
  const res = await all(p), base = JSON.parse(fs.readFileSync(BASE, "utf8")); let same = 0, tot = 0, bad = [];
  for (const f of Object.keys(base)) for (const k of Object.keys(base[f])) { tot++; if (base[f][k] === res[f][k]) same++; else bad.push(f.slice(0, 5) + k); }
  ok(same === tot, `all new channels at 0: ${same}/${tot} real frames (P2-02 + P2-08, plain / Walk / Dash / pose, 3 times) pixel-identical to before the 3D change` + (bad.length ? " differ: " + bad.join(",") : ""));
}
module.exports = { check };
if (require.main === module && process.env.MODE === "baseline") (async () => { const { open } = require("./h.cjs"); const { b, p } = await open(1500, 900); fs.writeFileSync(BASE, JSON.stringify(await all(p))); console.log("baseline saved"); await b.close(); })();
