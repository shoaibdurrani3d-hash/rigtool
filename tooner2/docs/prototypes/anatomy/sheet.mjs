import { build, draw, MAN, WOMAN, SLIDERS } from "./anat.mjs";
import { drawView, SB2 } from "./eng.mjs";
import fs from "fs";
const V = [0, 45, 90, 135, 180];
const MC = { top: "#3f8f6a", sleeve: 0.3, hem: 0.8, bottom: "#2a2a30", shorts: 0.42, waist: 0.76, socks: "#f4f2ee" };
const WC = { top: "#c0503c", hem: 0.62, bottom: "#c0503c", skirt: 0.36, waist: 0.6, flare: 0.3, shoeL: 0.62, shoeW: 0.11, shoeH: 8, shoeTop: 1, shoe: "#f2efe9" };
const BASE = { bottom: "#5b6170", shorts: 0.2, waist: 0.86, shoe: "#e9e6df" };
const BASEW = { top: "#5b6170", hem: 0.42, bottom: "#5b6170", shorts: 0.2, waist: 0.86, shoe: "#e9e6df", neckline: false };
// a figure in a box: feet on the bottom, scaled to the tallest body of its row (sizes stay comparable)
const fig = (S, v, w, h, look, Hmax = 340) => { const s = (h - 16) / (Hmax * 1.04); return `<svg width="${w}" height="${h}"><ellipse cx="${w / 2}" cy="${h - 8}" rx="${w * 0.3}" ry="4" fill="#0000001c"/><g transform="translate(${w / 2} ${h - 8}) scale(${s})">${draw(S, v, look)}</g></svg>`; };
const oldFig = (P, v, w, h) => { const r = drawView(P, v), s = (h - 16) / (340 * 1.04); return `<svg width="${w}" height="${h}"><ellipse cx="${w / 2}" cy="${h - 8}" rx="${w * 0.3}" ry="4" fill="#0000001c"/><g transform="translate(${w / 2} ${h - 8}) scale(${s})">${r.svg}</g></svg>`; };
const sb = (n) => SB2.find((b) => b.n === n).p;
const slider = (l, v, a, b) => { const p = Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100)); return `<div class="row"><div class="lab"><span>${l}</span><span>${+(+v).toFixed(2)}</span></div><div class="trk"><i style="width:${p}%"></i><b style="left:calc(${p}% - 6px)"></b></div></div>`; };
const panel = (B, sex) => {
  const L = SLIDERS[sex], groups = sex === "m" ? [["Age & size", [0, 1, 2, 3]], ["Build", [4, 5]], ["Torso", [6, 7, 8, 9, 14]], ["Arms & legs", [10, 11, 12, 13, 15]]] : [["Age & size", [0, 1, 2, 3]], ["Build", [4, 5]], ["Torso", [6, 7, 8, 9, 10, 15]], ["Arms & legs", [11, 12, 13, 14, 16]]];
  return groups.map(([g, ix]) => `<div class="card"><h4><span>${g}</span><span>🎲 ↺ 📖</span></h4>${ix.map((i) => { const [l, k, a, b] = L[i]; return slider(l, B[k], a, b); }).join("")}</div>`).join("") +
    `<div class="card"><h4><span>Creature</span><span>×2 ×5 ×10</span></h4>${slider("Arm length", 1, 0.6, 1.6)}${slider("Hunch", 0, 0, 1)}${slider("Head size", 1, 0.5, 2)}<div class="note">Ranges grow with ×2 / ×5 / ×10 (as now): far past human.</div></div>` +
    `<div class="card"><h4><span>Fine shape</span><span></span></h4><div class="seg"><span>✎ Sculpt a region</span><span>▦ FFD per view</span><span>Inner lines ✓</span><span>Line thick / thin</span></div></div>`;
};
const css = `*{box-sizing:border-box}body{margin:0;background:#0e0f12;font:13px/1.4 system-ui,Segoe UI,sans-serif;color:#e6e7ea}.sheet{width:1700px;padding:22px}
.h1{font-size:26px;font-weight:700}.sub{color:#9095a0;margin:2px 0 14px}.box{background:#15161a;border:1px solid #30343d;border-radius:10px;padding:12px;margin-bottom:16px}
.box h3{margin:0 0 3px;font-size:16px}.d{color:#9095a0;margin-bottom:8px}.stage{display:flex;justify-content:space-around;align-items:flex-end;background:radial-gradient(#f1efe9,#d9d6cf);border-radius:8px;padding:6px 4px 0}
.stage .c{text-align:center;color:#555;font-size:11.5px;padding-bottom:4px}.g2{display:grid;grid-template-columns:1fr 330px;gap:12px}.g3{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.card{background:#1d1f25;border:1px solid #30343d;border-radius:8px;padding:7px 10px;margin-bottom:7px}.card h4{margin:0 0 4px;font-size:12.5px;display:flex;justify-content:space-between;color:#e6e7ea}.card h4 span:last-child{color:#9095a0;font-weight:400}
.row{margin:3px 0}.lab{display:flex;justify-content:space-between;color:#c9ccd3;font-size:11.5px}.trk{height:4px;background:#30343d;border-radius:3px;margin-top:3px;position:relative}.trk i{position:absolute;left:0;top:0;bottom:0;background:#3b82f6;border-radius:3px}
.trk b{position:absolute;top:-4px;width:11px;height:11px;border-radius:6px;background:#e6e7ea}.seg{display:flex;flex-wrap:wrap;gap:4px}.seg span{background:#24272f;border:1px solid #30343d;border-radius:5px;padding:2px 7px;font-size:11.5px}
.note{color:#9095a0;font-size:11.5px}.tag{display:inline-block;background:#3b82f6;border-radius:4px;padding:1px 7px;font-size:12px;margin-right:6px}ol,ul{margin:4px 0 0 18px;padding:0}li{margin:3px 0}.q{color:#ffd27a}.lbl{color:#333;font-weight:600}`;
const row = (items, h) => `<div class="stage">${items.map(([svg, l]) => `<div class="c">${svg}<div>${l}</div></div>`).join("")}</div>`;
const M = build({ ...MAN }), W = build({ ...WOMAN });
// before / after
const ba = row([[oldFig(sb("Theo"), 45, 170, 330), "before: Theo (C1-C4)"], [oldFig(sb("Lena"), 45, 170, 330), "before: Lena"], [fig(M, 45, 180, 330, { clothes: MC }), "<b class=lbl>after: Man base</b>"], [fig(W, 45, 180, 330, { clothes: WC }), "<b class=lbl>after: Woman base</b>"], [fig(M, 45, 180, 330, { clothes: BASE }), "Man, body only"], [fig(W, 45, 180, 330, { clothes: BASEW }), "Woman, body only"]]);
const manRow = row(V.map((v) => [fig(M, v, 200, 520, { clothes: MC }), v + "°"]));
const manBody = row(V.map((v) => [fig(M, v, 200, 400, { clothes: BASE }), v + "°"]));
const womRow = row(V.map((v) => [fig(W, v, 200, 520, { clothes: WC }), v + "°"]));
const womBody = row(V.map((v) => [fig(W, v, 200, 400, { clothes: BASEW }), v + "°"]));
const ages = [7, 12, 16, 25, 50, 78];
const ageM = row(ages.map((a) => [fig(build({ ...MAN, age: a }), 30, 150, 300, { clothes: MC }), `age ${a}`]));
const ageW = row(ages.map((a) => [fig(build({ ...WOMAN, age: a }), 30, 150, 300, { clothes: WC }), `age ${a}`]));
const R = [["very thin", { ...MAN, muscle: 0, fat: 0, shoulders: 0.85, thigh: 0.75, calf: 0.7, biceps: 0.6, forearm: 0.7, neck: 0.85 }, BASE, 0],
  ["athlete", { ...MAN, muscle: 0.9, fat: 0.05 }, BASE, 0], ["bodybuilder", { ...MAN, muscle: 1, fat: 0.1, shoulders: 1.18, chest: 1.25, vtaper: 1.25, biceps: 1.8, forearm: 1.5, thigh: 1.35, calf: 1.5, neck: 1.4 }, BASE, 0],
  ["heavy", { ...MAN, muscle: 0.2, fat: 1, belly: 1, thigh: 1.2 }, BASE, 0], ["curvy", { ...WOMAN, fat: 0.45, hips: 1.3, bust: 1.6, glutes: 1.6, thigh: 1.3, waist: 0.9 }, BASEW, 0],
  ["strong woman", { ...WOMAN, muscle: 0.9, fat: 0.1, shoulders: 1.15, arms: 1.25, calf: 1.3 }, BASEW, 0],
  ["ogre (creature)", { ...MAN, heads: 4.4, height: 1.15, legs: 0.38, muscle: 1, fat: 0.7, belly: 1.2, shoulders: 1.35, chest: 1.1, biceps: 2.2, forearm: 2.3, neck: 2, thigh: 1.5, calf: 1.4, armLen: 1.35, hunch: 0.45, stance: 2 }, { bottom: "#6b4a2e", shorts: 0.34, waist: 0.82, shoe: "#5a3a24" }, "#8fa66a"],
  ["goblin (creature)", { ...MAN, age: 22, heads: 3.2, height: 0.55, legs: 0.4, muscle: 0.3, fat: 0, shoulders: 0.85, armLen: 1.3, hunch: 0.35, biceps: 0.7, calf: 0.7, neck: 0.8, stance: 1.5 }, { bottom: "#6b4a2e", shorts: 0.3, waist: 0.82, shoe: "#5a3a24" }, "#9ab06a"]];
const range = row(R.map(([n, B, c, sk]) => [fig(build(B), 30, n.startsWith("ogre") ? 300 : 165, 380, { clothes: c, ...(sk ? { skin: sk } : {}) }, 400), n]));
const html = `<html><head><meta charset="utf-8"><style>${css}</style></head><body><div class="sheet">
<div class="h1">🧍 Anatomy bodies: mockup (waiting for your OK)</div><div class="sub">Every figure is drawn from sliders by a prototype of the new body engine (own art). Man and Woman are two bases with their own sliders; Age goes from child to elder; the ranges reach very thin, very muscular, heavy and creature bodies.</div>
<div class="box"><h3>Before → after (45°)</h3><div class="d">Before: rounded slices and straight tubes. After: muscles on the body (chest / bust, shoulder caps, glutes), limbs with a different front / back / outer / inner shape (calf at the back, knee, quads, biceps, forearm), a V-taper or hourglass torso, collarbone / knee / elbow lines.</div>${ba}</div>
<div class="box"><h3><span class="tag">Man</span>base: 5 key views, then body only</h3><div class="g2"><div>${manRow}<div style="height:8px"></div>${manBody}</div><div>${panel(MAN, "m")}</div></div></div>
<div class="box"><h3><span class="tag">Woman</span>base: 5 key views, then body only</h3><div class="g2"><div>${womRow}<div style="height:8px"></div>${womBody}</div><div>${panel(WOMAN, "f")}</div></div></div>
<div class="box"><h3>Age (one slider)</h3><div class="d">Age changes heads tall, height, shoulder / hip shape (puberty), muscle, fat and posture (an elder stoops a little). Same Man and Woman, only Age moved.</div>${ageM}<div style="height:8px"></div>${ageW}</div>
<div class="box"><h3>From very thin to creatures (same engine, only sliders)</h3><div class="d">Muscle, Body fat, Belly, region sliders and the Creature card (arm length, hunch, head size; ranges ×2 / ×5 / ×10). Horns, tails, ears, extra parts come with the head / parts steps.</div>${range}</div>
<div class="g3"><div class="box"><h3>How the new body is made</h3><ul>
<li><b>Torso</b>: ~35 ring levels from the neck to the crotch; each ring has a side width, front depth and back depth, and <b>muscle bumps</b> placed on it (chest / bust, shoulder blades, belly, glutes) that grow with Muscle, Fat and the region sliders. Each view draws the outline of the rings: the bust and belly show in the side view, the glutes in the back and side views.</li>
<li><b>Arms / legs</b>: stations along the bone, each a cross-section with 4 radii (front, back, outer, inner): calf at the back of the shin, knee narrow, quads in front of the thigh, deltoid on the outside of the shoulder, biceps in front, forearm bulge outside.</li>
<li><b>Inner lines</b> (collarbones, knees, elbows, chest line, navel) drawn only where they face the viewer.</li>
<li>Same points per view as now, so turning morphs; same bones and rig parts (C3), clothes (C4) follow the new shape.</li></ul></div>
<div class="box"><h3>Build order (after your OK)</h3><ol>
<li><b>A1</b> engine: ring levels with muscle bumps, 4-radius limbs, Man / Woman bases, Age; old bodies keep working (Shape mode stays for the retro style).</li>
<li><b>A2</b> sliders: the Man and Woman cards (as shown), Creature card, presets (athlete, heavy, curvy, child, elder, ogre, goblin...).</li>
<li><b>A3</b> inner lines + line thick / thin; better hands and feet shapes (with C5).</li>
<li><b>A4</b> rig + clothes on the new body (5 views, library walk, 360 Turn), then ✎ sculpt a region / FFD per view.</li>
</ol><div class="q" style="margin-top:8px"><b>Questions for you</b><ol><li>Are these Man / Woman shapes the right direction (compared with your boy / girl sheets), or more stylised (longer legs, smaller waist, bigger hands)?</li><li>Should the old Shape mode bodies (Big Mo...) stay as a third "Cartoon shapes" base?</li><li>Creatures: are ogre / goblin types enough here, or do you want animal legs (digitigrade), extra arms, tails in this step?</li></ol></div></div></div>
</div></body></html>`;
fs.writeFileSync(new URL("./mockup.html", import.meta.url), html);
console.log("ok");
