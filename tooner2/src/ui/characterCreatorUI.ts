// @ts-nocheck
// Character Creator window (Character › Body), step C2: the approved v2 mockup's creator window, in the Face Creator's layout and look
// (top bar, rail of sections, centre stage, right panel of slider cards, find box, notes bar). Plain DOM like the Face Creator; its CSS
// is the Face Creator's, re-scoped to .ccx / #cc-*. The body is only slider values (BodyParams); the 5 key views are drawn live with
// drawView(). C3: ✔ Apply / ➕ New character put the body on the stick person rig (opts.onApply / opts.onNew, core/bodyCreator/toRig.ts).
import { FC_CSS } from "./faceCreatorUI";
import { CC_BY, CC_ICON, CC_LATER, CC_LOCKS, CC_SECTIONS, CC_SLIDERS, KEY_VIEWS, PRESETS, PRESET_NAMES, START_BODIES, bodyPicture, bodyPictures, buildStandin, clone, fullFace, pictureBox, setFace, FACES, getVal, loadBody, lookAlike, randomBody, saveBody, setVal, viewOf } from "../core/bodyCreator";
import { engine, HUMAN_STARTS, randomHuman } from "../core/faceCreator";

export const CC_CSS = FC_CSS.replace(/\.fcx/g, '.ccx').replace(/#fc-/g, '#cc-') +
  '.ccx #cc-stage{background:radial-gradient(ellipse at 50% 45%,#ecebe8,#d6d3cd 80%);padding:8px 12px}' +
  '.ccx #cc-views{display:flex;gap:0;width:100%;height:100%;align-items:stretch}' +
  '.ccx .vw{flex:1;display:flex;flex-direction:column;align-items:center;min-width:0;border-radius:8px}' +
  '.ccx .vw svg{flex:1;width:100%;min-height:0;display:block}' +
  '.ccx .vw span{color:#4a4d55;font-size:12px;padding:2px 0}' +
  '.ccx .vw:hover{background:#0000000a}' +
  '.ccx #cc-turn{display:none;align-items:center;gap:4px}.ccx #cc-turn b{min-width:92px;text-align:center;font-weight:500}' +
  '.ccx #cc-top button.dis,.ccx #cc-tools button.dis{opacity:.4;cursor:not-allowed}' +
  '.ccx .sec.off{opacity:.38;cursor:default}.ccx .sec.off:hover{border-color:transparent}' +
  '.ccx .later{color:var(--mut);font-size:11px;margin:10px 4px 2px;text-transform:uppercase;letter-spacing:.5px}' +
  '.ccx .pres{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}' +
  '.ccx .pre{padding:3px;background:#dedbd5;color:#222;border:2px solid transparent;display:flex;flex-direction:column;align-items:center;font-size:11px;line-height:1.15}' +
  '.ccx .pre.on{border-color:var(--acc)}.ccx .pre svg{width:100%;height:auto;display:block}' +
  '.ccx #cc-openface{width:100%;padding:11px;font-size:14px;background:var(--acc);border-color:var(--acc);color:#fff;margin-top:6px}.ccx .ccfaces{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-top:6px}.ccx .fcs{padding:2px;background:#dedbd5;color:#222;display:flex;flex-direction:column;align-items:center;font-size:9.5px;overflow:hidden}.ccx .fcs svg{width:100%;height:auto}.ccx .ccmode{display:inline-flex;gap:0;margin-right:8px}.ccx .ccmode button{border-radius:0}.ccx .ccmode button.on{background:var(--acc);border-color:var(--acc);color:#fff}' +
  '.ccx .hint{color:var(--mut);font-size:12px;margin:6px 0 2px}' +
  '.ccx #cc-starts .st{min-width:74px}.ccx #cc-starts .st small{font-size:9.5px;color:#666}' +
  '.ccx #cc-starts .st.on{background:#d9d3c8;border-color:var(--acc)}.ccx .famR{grid-template-columns:repeat(6,1fr)}.ccx .fv{background:#dedbd5}';

export const CC_HTML = `
<div id="cc-top">
  <h1>🎚 Character Creator</h1><span class="ccmode"><button class="on" title="Sliders make the body in 5 views">🎚 Slider mode</button><button id="cc-mode" title="Cartoon Animator way: drawn parts, swapped and recoloured">🧩 Cartoon Animator mode</button></span>
  <button class="tab" data-preset="retro" title="Retro shape-based: one graphic body shape (Shape mode)">Retro</button><button class="tab" data-preset="tvflat" title="Modern TV flat: simple anatomy (Anatomy mode)">TV flat</button><button class="tab" data-preset="stylised" title="Stylised teen / adult: anatomy, longer proportions">Stylised</button>
  <span class="sp"></span>
  <button id="cc-load" title="Open a body (.json)">📂 Open</button><button id="cc-save" title="Save this body: its slider values as JSON">💾 Save</button><span class="sep2"></span>
  <button id="cc-new" title="A new character with this body: the stick person rig (same bones, library motions, 360 Turn) built from it">➕ New character</button><button id="cc-apply" title="Pick a character first, then open the Character Creator">✔ Apply</button><button id="cc-close" title="Close (Esc)">✕</button>
</div>
<div id="cc-main">
  <nav id="cc-rail"></nav>
  <section id="cc-centre">
    <div id="cc-tools">
      <button id="cc-undo" title="Undo (Ctrl+Z)">↶</button><button id="cc-redo" title="Redo (Ctrl+Y)">↷</button><span class="sep"></span>
      <button id="cc-rnd" title="A random body inside this style preset's ranges">🎲 Random</button><button id="cc-rst" title="Back to the style preset">↺ Reset</button><button id="cc-cmp" title="Hold to see the style preset's own body">◐ Compare</button><button id="cc-fambtn" title="Lock sections and make 12 look-alike bodies">👪 Look-alikes</button><span class="sep"></span>
      <span style="color:var(--mut)">Views</span><button id="cc-v5" class="on" title="All 5 key views: 0 / 45 / 90 / 135 / 180">All 5</button><button id="cc-v1" title="One bigger view: ◀ ▶ to turn">One</button>
      <span id="cc-turn"><button id="cc-prev" title="Turn left (←)">◀</button><b id="cc-ang">0°</b><button id="cc-next" title="Turn right (→)">▶</button></span><span class="sep"></span>
      <label class="mulsel" title="Make every slider reach further">Slider range <select id="cc-mulAll"><option value="1">×1</option><option value="2">×2</option><option value="5">×5</option><option value="10">×10</option></select></label>
    </div>
    <div id="cc-stage"><div id="cc-views"></div><div id="cc-tip"></div></div>
    <div id="cc-strip"><div class="t"><b>Start bodies</b> — each one is only slider values; pick one, then change anything.</div><div id="cc-starts"></div></div>
  </section>
  <aside id="cc-side"><div id="cc-findbox"><input id="cc-find" type="text" placeholder="🔍 Find a setting (e.g. waist, sleeve, sole)…"></div><div id="cc-panel"></div></aside>
</div>
<div id="cc-notes">
  <div><b>1</b>Pick a style preset (Retro / TV flat / Stylised), then a start body; every slider: drag, double-click = preset value, type any value, ×1/×2/×5/×10 range.</div>
  <div><b>2</b>The 5 key views are made from one hidden 3D stand-in, so they always match; turned left is the right side mirrored. One = a bigger view to turn with ◀ ▶.</div>
  <div><b>3</b>🙂 Face & hair opens the Face Creator; the body takes its skin colour. 🎲 stays inside the preset's ranges; 👪 Look-alikes keep the sections you lock. ➕ New character = a rigged character from this body; ✔ Apply = this body on the picked character.</div>
</div>
<input id="cc-loadFile" type="file" accept=".json,application/json" hidden><div id="cc-fam"><div id="cc-famIn"></div></div>
`;

/** the box a body needs (same for all its views, so turning does not jump) */
export function bodyBox(P) {
  const S = buildStandin(P), xs = Object.values(S.joints).map(j => Math.abs(j[0]));
  const ext = Math.max(Math.max(...xs) + Math.max(...P.arm.w) * 0.5 + P.hand.size * S.hh * 0.45 + 6, Math.max(...S.torso.lv.map(l => l.hw)) + 8, P.shoe.L * S.hh * 0.8 + 8, P.H * 0.2);
  const B = pictureBox(P), e = Math.max(ext, B.side); return [-e, -P.H - 14 - B.up, e * 2, P.H + 30 + B.up];
}
const ground = P => `<ellipse cx="0" cy="2" rx="${Math.max(40, P.H * 0.18)}" ry="${Math.max(5, P.H * 0.02)}" fill="#0000001c"/>`;
export function bodySVG(P, angle, vb, w = '100%', h = '100%', pic = '') {
  const V = vb || bodyBox(P);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${V.join(' ')}" width="${w}"${h === 'auto' ? '' : ` height="${h}"`} preserveAspectRatio="xMidYMax meet" fill="none">${ground(P)}${pic || bodyPicture(P, angle)}</svg>`;
}

export function mountCharacterCreator(root, opts) {
const $ = s => root.querySelector(s);
const MULS = [1, 2, 5, 10];
let P = opts.P ? clone(opts.P) : clone(PRESETS.tvflat), cur = 'Face & hair', hist = [], fut = [], query = '', mulAll = 1, mulRow = {}, startIdx = -1, views = 'all', ang = 0, cmp = false, raf = 0;
let famLocks = new Set(['Top', 'Bottom', 'Line']), famAmt = 0.45, famRes = [], famBase = null;
const snap = () => JSON.stringify(P);
function push() { hist.push(snap()); if (hist.length > 200) hist.shift(); fut = []; }
function undo() { if (!hist.length) return; fut.push(snap()); P = JSON.parse(hist.pop()); all(); }
function redo() { if (!fut.length) return; hist.push(snap()); P = JSON.parse(fut.pop()); all(); }
const def = s => getVal(PRESETS[P.preset], s.k);
function rangeOf(s) {
  const d = Number(def(s)), m = mulRow[s.k] || mulAll; let a = s.a, b = s.b;
  if (m !== 1) { a = Math.max(0, d - (d - s.a) * m); b = d + (s.b - d) * m; }
  return { a, b, m };
}
const fmt = (s, v) => (s.step >= 1 ? String(Math.round(v)) : Math.abs(v) >= 10 ? (+v).toFixed(1) : (+v).toFixed(2));
const isMod = s => String(getVal(P, s.k)) !== String(def(s));
const visible = s => !s.vis || s.vis(P);
const OPT_NAME = { cartoon: 'Cartoon', realistic: 'Realistic', mitten: 'Mitten', claw: 'Claw', toon3: 'Toon 3+1', shape: 'Shape mode', anat: 'Anatomy mode', vshape: 'V-shape', vstripes: 'V-stripes', hemband: 'Hem band', v: 'V-neck', tee: 'T-shirt', off: 'Off', on: 'On', flat: 'Flat', cel: 'Cel', rim: 'Cel + rim' };
function tip(t) { const el = $('#cc-tip'); el.textContent = t; el.style.opacity = 1; clearTimeout(tip.t); tip.t = setTimeout(() => (el.style.opacity = 0), 2200); }

function rail() {
  $('#cc-rail').innerHTML = CC_SECTIONS.map(g => { const c = CC_SLIDERS.filter(s => s.sec === g && isMod(s)).length; return `<button class="sec${g === cur && !query ? ' on' : ''}" data-g="${g}"><span class="ic">${CC_ICON[g]}</span><span class="nm">${g}</span>${c ? `<span class="ct">${c}</span>` : ''}</button>`; }).join('') +
    `<div class="later">Later steps</div>` + CC_LATER.map(([ic, n]) => `<button class="sec off" title="Not in this build yet"><span class="ic">${ic}</span><span class="nm">${n} (later)</span></button>`).join('');
  root.querySelectorAll('#cc-rail .sec[data-g]').forEach(b => (b.onclick = () => { cur = b.dataset.g; query = ''; $('#cc-find').value = ''; rail(); panel(); $('#cc-panel').scrollTop = 0; }));
}
function ctl(s) {
  const v = getVal(P, s.k), mod = isMod(s) ? ' mod' : '';
  if (s.t === 'r') {
    const Rg = rangeOf(s), pct = Math.max(0, Math.min(100, (v - Rg.a) / (Rg.b - Rg.a) * 100)), dpct = Math.max(0, Math.min(100, (def(s) - Rg.a) / (Rg.b - Rg.a) * 100));
    return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span><span class="vr"><button class="mul${Rg.m > 1 ? ' on' : ''}" title="Range multiplier: click for ×1 / ×2 / ×5 / ×10">×${Rg.m}</button><input class="val num" type="number" step="any" value="${fmt(s, v)}" title="Type any value"></span></div><div class="trk"><i class="def" style="left:${dpct}%" title="Preset value"></i><input type="range" min="${Rg.a}" max="${Rg.b}" step="${s.step}" value="${v}" style="--p:${pct}%"></div><div class="ends"><span>${s.lo}</span><span>${s.hi}</span></div></div>`;
  }
  if (s.t === 's') return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span></div><div class="${s.o.length <= 4 ? 'seg' : 'grid'}">${s.o.map(o => `<button class="${o === String(v) ? 'on' : ''}" data-v="${o}">${OPT_NAME[o] || o}</button>`).join('')}</div></div>`;
  if (s.t === 'c') return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span><input type="color" value="${v}"></div><div class="sw">${s.sw.map(c => `<button class="${c === v ? 'on' : ''}" data-v="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div></div>`;
  return '';
}
const head = (t, first) => `<div class="ch"><span>${t}</span>${first ? `<button class="mini" id="cc-rndSec" title="Random values for this section (inside the preset's ranges)">🎲</button><button class="mini" id="cc-rstSec" title="This section back to the preset">↺</button>` : ''}<button class="gd" title="Guide: ${cur}">📖</button></div>`;
function cards(list, first = true) {
  const byC = []; list.filter(visible).forEach(s => { let c = byC.find(x => x.n === s.card); if (!c) byC.push((c = { n: s.card, l: [] })); c.l.push(s); });
  return byC.map((c, i) => `<div class="card">${head(c.n, first && i === 0)}${c.l.map(ctl).join('')}</div>`).join('');
}
function presetCard() {
  return `<div class="card">${head('🎨 Style preset', false)}<div class="hint">A style preset is a full set of slider values for one style group. Pick one: every slider goes to its values (Undo brings yours back).</div><div class="pres">${Object.keys(PRESETS).map(id => `<button class="pre${P.preset === id ? ' on' : ''}" data-p="${id}" title="${PRESET_NAMES[id]}">${bodySVG(PRESETS[id], 45, [-160, -400, 320, 414], '100%', 'auto')}<b>${PRESET_NAMES[id]}</b><small>${PRESETS[id].name} · ${PRESETS[id].mode === 'shape' ? 'Shape mode' : 'Anatomy mode'}</small></button>`).join('')}</div><div class="hint">Now: <b>${PRESET_NAMES[P.preset]}</b> · body “${P.name}”. 🎲 Random, ↺ Reset and the slider marks use this preset.</div></div>`;
}
const facePics = {};
const facePic = (id, F) => (facePics[id] = facePics[id] || engine().render(F, { id: 'ccf' + id, w: 80, h: 88, vb: '-165 -250 330 360' }).svg);
const FACE_LIST = [...Object.entries(FACES).map(([n, p]) => ({ n, p })), ...HUMAN_STARTS.map(q => ({ n: q.n, p: q.p }))];
const faceOfStart = q => Object.assign(engine().defaults(), JSON.parse(JSON.stringify(q.p)), { kind: 'human' });
function faceCard() {
  return `<div class="card">${head('🙂 Face & hair', false)}<button id="cc-openface">🙂 Open the Face Creator</button><div class="hint">Every face, hair, beard and hat comes from the Face Creator. The body takes the face's skin colour.</div>
    <button id="cc-faceRnd">🎲 Random face</button><div class="hint">Or start from one:</div><div class="ccfaces">${FACE_LIST.map((q, i) => `<button class="fcs" data-i="${i}" title="${q.n}">${facePic(i, { ...faceOfStart(q), ...(i < 12 ? { skin: (START_BODIES.find(b => b.n === q.n) || START_BODIES[0]).p.skin } : {}) })}<span>${q.n}</span></button>`).join('')}</div></div>`;
}
function panel() {
  const sc = $('#cc-panel').scrollTop;
  let body;
  if (query) {
    const q = query.toLowerCase(), hits = CC_SLIDERS.filter(s => visible(s) && (s.l.toLowerCase().includes(q) || s.card.toLowerCase().includes(q) || s.sec.toLowerCase().includes(q)));
    const secs = [...new Set(hits.map(s => s.sec))];
    body = secs.length ? secs.map(g => `<div class="card"><div class="ch"><span>${CC_ICON[g]} ${g}</span></div>${hits.filter(s => s.sec === g).map(ctl).join('')}</div>`).join('') : `<div class="card empty">No setting matches “${query}”.</div>`;
  } else if (cur === 'Style preset') body = presetCard();
  else if (cur === 'Face & hair') body = faceCard() + cards(CC_SLIDERS.filter(s => s.sec === cur), false);
  else body = cards(CC_SLIDERS.filter(s => s.sec === cur));
  $('#cc-panel').innerHTML = body;
  bind($('#cc-panel'));
  if ($('#cc-rndSec')) {
    $('#cc-rndSec').onclick = () => { push(); const R = randomBody(P.preset, Math.random, cur); CC_SLIDERS.filter(s => s.sec === cur && s.k !== 'mode').forEach(s => setVal(P, s.k, getVal(R, s.k))); all(); };
    $('#cc-rstSec').onclick = () => { push(); CC_SLIDERS.filter(s => s.sec === cur).forEach(s => setVal(P, s.k, def(s))); all(); };
  }
  if ($("#cc-openface")) {
    $("#cc-openface").onclick = () => opts.openFace && opts.openFace(fullFace(P), F => { push(); setFace(P, F); all(); });
    $('#cc-faceRnd').onclick = () => { push(); setFace(P, randomHuman()); all(); };
    root.querySelectorAll('#cc-panel .fcs').forEach(b => (b.onclick = () => { const q = FACE_LIST[+b.dataset.i], F = faceOfStart(q); if (!q.p.skin) F.skin = P.skin; push(); setFace(P, F); all(); }));
  }
  root.querySelectorAll('#cc-panel .pre').forEach(b => (b.onclick = () => usePreset(b.dataset.p)));
  root.querySelectorAll('#cc-panel .gd').forEach(b => (b.onclick = () => opts.guide && opts.guide(cur)));
  $('#cc-panel').scrollTop = sc;
}
function bind(el) {
  el.querySelectorAll('.row').forEach(row => {
    const s = CC_BY[row.dataset.k]; if (!s) return;
    const inp = row.querySelector('input[type=range]');
    if (inp) {
      inp.onpointerdown = () => push();
      inp.oninput = () => { const Rg = rangeOf(s); setVal(P, s.k, +inp.value); inp.style.setProperty('--p', ((+inp.value - Rg.a) / (Rg.b - Rg.a) * 100) + '%'); row.querySelector('.val').value = fmt(s, +inp.value); row.classList.toggle('mod', isMod(s)); draw(); };
      inp.onchange = () => rail();
      const num = row.querySelector('.num');
      num.onchange = () => { const v = parseFloat(num.value); if (isNaN(v)) return; push(); setVal(P, s.k, Math.max(0, v)); const Rg = rangeOf(s); if (v > Rg.b || v < Rg.a) { const d = Number(def(s)), need = Math.max((v - d) / ((s.b - d) || 1), (d - v) / ((d - s.a) || 1)); mulRow[s.k] = MULS.find(m => m >= need) || 10; } all(); };
      num.onpointerdown = e => e.stopPropagation();
      row.querySelector('.mul').onclick = () => { const Rg = rangeOf(s); mulRow[s.k] = MULS[(MULS.indexOf(Rg.m) + 1) % MULS.length] || 1; panel(); };
      row.querySelector('.trk').ondblclick = () => { push(); setVal(P, s.k, def(s)); all(); };
    }
    row.querySelectorAll('.seg button[data-v],.grid button[data-v],.sw button[data-v]').forEach(b => (b.onclick = () => { push(); setVal(P, s.k, b.dataset.v); all(); }));
    const col = row.querySelector('input[type=color]');
    if (col) { col.onpointerdown = () => push(); col.oninput = () => { setVal(P, s.k, col.value); draw(); }; col.onchange = () => { rail(); panel(); }; }
  });
}
// ---- stage: all 5 key views, or one big view to turn ----
function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawNow(); }); }
function drawNow() {
  const B = cmp ? PRESETS[P.preset] : P, vb = bodyBox(B);
  if (views === 'all') { const pics = bodyPictures(B, KEY_VIEWS); $('#cc-views').innerHTML = KEY_VIEWS.map((a, i) => `<div class="vw" data-a="${a}" title="Click = this view big">${bodySVG(B, a, vb, '100%', '100%', pics[i])}<span>${['Front', '3/4', 'Side', '3/4 back', 'Back'][i]}</span></div>`).join(''); }
  else { const v = viewOf(ang); $('#cc-views').innerHTML = `<div class="vw" data-a="${ang}">${bodySVG(B, ang, vb)}<span>${ang}°${v.flip ? ` (mirror of ${v.view}°)` : ''}</span></div>`; $('#cc-ang').textContent = ang + '°'; }
  root.querySelectorAll('#cc-views .vw').forEach(d => (d.onclick = () => { if (views === 'all') { ang = +d.dataset.a; setViews('one'); } }));
}
function setViews(v) { views = v; $('#cc-v5').classList.toggle('on', v === 'all'); $('#cc-v1').classList.toggle('on', v === 'one'); $('#cc-turn').style.display = v === 'one' ? 'flex' : 'none'; drawNow(); }
function turn(d) { if (views !== 'one') setViews('one'); ang = (ang + d * 45 + 360) % 360; drawNow(); }
function starts() {
  $('#cc-starts').innerHTML = START_BODIES.map((st, i) => `<button class="st${i === startIdx ? ' on' : ''}" data-i="${i}" title="Start from ${st.n} (just slider values)">${bodySVG(st.p, 0, [-160, -400, 320, 414], 68, 86)}<span>${st.n}</span><small>${{ retro: 'Retro', tvflat: 'TV flat', stylised: 'Stylised' }[st.p.preset]}</small></button>`).join('');
  root.querySelectorAll('#cc-starts .st').forEach(b => (b.onclick = () => { push(); startIdx = +b.dataset.i; P = clone(START_BODIES[startIdx].p); all(); starts(); }));
}
function usePreset(id) { push(); P = clone(PRESETS[id]); startIdx = START_BODIES.findIndex(s => s.p === PRESETS[id]); all(); starts(); tip(PRESET_NAMES[id] + ': every slider on the preset'); }
function top() { root.querySelectorAll('#cc-top [data-preset]').forEach(b => b.classList.toggle('on', b.dataset.preset === P.preset)); }
// ---- 👪 look-alikes ----
function famOpen() { famBase = clone(P); famGen(); $('#cc-fam').style.display = 'flex'; }
function famGen() { famRes = []; for (let i = 0; i < 12; i++) famRes.push(lookAlike(famBase, famLocks, Math.floor(Math.random() * 1e9), famAmt)); famDraw(); }
function famDraw() {
  const vb = [-170, -410, 340, 424];
  $('#cc-famIn').innerHTML = `<div class="famL"><div class="ft">👪 Look-alikes from this body</div><div class="fbase">${bodySVG(famBase, 0, vb, 150, 180)}<small>Base body (locked sections stay the same)</small></div>
    <div class="lk"><b>Keep the same (lock):</b>${CC_LOCKS.map(L => `<label><input type="checkbox" data-l="${L}"${famLocks.has(L) ? ' checked' : ''}> ${L}</label>`).join('')}</div>
    <div class="row"><div class="lab"><span>How different</span><b class="val">${famAmt.toFixed(2)}</b></div><div class="trk"><input id="cc-famAmt" type="range" min="0.05" max="1" step="0.01" value="${famAmt}" style="--p:${(famAmt - 0.05) / 0.95 * 100}%"></div></div>
    <div class="seg"><button id="cc-famGo" class="on">🎲 Generate 12 more</button><button id="cc-famX">Close</button></div></div>
    <div class="famR">${famRes.map((v, i) => `<button class="fv" data-i="${i}" title="Use this body">${bodySVG(v, 0, vb, '100%', 'auto')}</button>`).join('')}<div class="fhint">Click a body to use it. The base stays in Undo.</div></div>`;
  root.querySelectorAll('#cc-famIn [data-l]').forEach(c => (c.onchange = () => { c.checked ? famLocks.add(c.dataset.l) : famLocks.delete(c.dataset.l); }));
  const a = $('#cc-famAmt'); a.oninput = () => { famAmt = +a.value; a.style.setProperty('--p', (famAmt - 0.05) / 0.95 * 100 + '%'); a.closest('.row').querySelector('.val').textContent = famAmt.toFixed(2); };
  $('#cc-famGo').onclick = famGen;
  $('#cc-famX').onclick = () => ($('#cc-fam').style.display = 'none');
  root.querySelectorAll('#cc-famIn .fv').forEach(b => (b.onclick = () => { push(); P = clone(famRes[+b.dataset.i]); all(); root.querySelectorAll('#cc-famIn .fv').forEach(x => x.classList.toggle('on', x === b)); }));
}
function all() { rail(); panel(); drawNow(); top(); }
function keys(e) {
  const t = (e.composedPath && e.composedPath()[0]) || e.target, typing = t && t.tagName === 'INPUT' && (t.type === 'text' || t.type === 'number');
  if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) return;
  if (document.querySelector('[data-fc-window]')) return;      // the Face Creator is open over the window
  if (document.querySelector('.guide-bg')) return;      // the guide is open over the window
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { if ($('#cc-fam').style.display === 'flex') { $('#cc-fam').style.display = 'none'; return; } opts.onClose && opts.onClose(); return; }
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.key === 'ArrowLeft' && t.type !== 'range') turn(-1);
  else if (e.key === 'ArrowRight' && t.type !== 'range') turn(1);
}
$('#cc-undo').onclick = undo; $('#cc-redo').onclick = redo;
$('#cc-rnd').onclick = () => { push(); P = randomBody(P.preset); startIdx = -1; all(); starts(); };
$('#cc-rst').onclick = () => { push(); P = clone(PRESETS[P.preset]); startIdx = -1; all(); starts(); };
$('#cc-cmp').onpointerdown = () => { cmp = true; drawNow(); };
$('#cc-cmp').onpointerup = $('#cc-cmp').onpointerleave = () => { if (cmp) { cmp = false; drawNow(); } };
$('#cc-fambtn').onclick = famOpen;
$('#cc-v5').onclick = () => setViews('all'); $('#cc-v1').onclick = () => setViews('one');
$('#cc-prev').onclick = () => turn(-1); $('#cc-next').onclick = () => turn(1);
$('#cc-mulAll').onchange = e => { mulAll = +e.target.value; panel(); };
$('#cc-find').oninput = e => { query = e.target.value.trim(); rail(); panel(); };
root.querySelectorAll('#cc-top [data-preset]').forEach(b => (b.onclick = () => usePreset(b.dataset.preset)));
$('#cc-new').onclick = () => opts.onNew && opts.onNew(clone(P));
{ const ap = $('#cc-apply'); if (opts.applyLabel) { ap.textContent = opts.applyLabel; ap.title = 'Put this body on ' + (opts.applyName || 'the picked character') + ': new bones per view from the body, new body parts, with this face'; }
  else ap.classList.add('dis');
  ap.onclick = () => (opts.onApply && opts.applyLabel ? opts.onApply(clone(P)) : tip('Pick a character first (close, select it, open the Character Creator again); ➕ New character makes one'));
}
$('#cc-mode').onclick = () => opts.onMode && opts.onMode();
$('#cc-close').onclick = () => opts.onClose && opts.onClose();
$('#cc-save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([saveBody(P)], { type: 'application/json' })); a.download = (P.name || 'body').replace(/[^\w-]+/g, '_') + '.json'; a.click(); tip('Saved ' + a.download); };
$('#cc-load').onclick = () => $('#cc-loadFile').click();
$('#cc-loadFile').onchange = e => { const fl = e.target.files[0]; if (!fl) return; fl.text().then(t => { try { const Q = loadBody(t); push(); P = Q; startIdx = -1; all(); starts(); tip('Opened ' + fl.name); } catch (err) { tip('Not a body file: ' + fl.name); } }); e.target.value = ''; };
addEventListener('keydown', keys, true);
starts(); all();
window.__cc = { get: () => P, set: p => { P = clone(p); all(); }, sec: g => { cur = g; query = ''; all(); }, pick: i => $(`#cc-starts .st[data-i="${i}"]`).click(), views: v => setViews(v), turn, fam: famOpen, load: t => { P = loadBody(t); all(); }, save: () => saveBody(P) };
return () => { removeEventListener('keydown', keys, true); if (raf) cancelAnimationFrame(raf); delete window.__cc; };
}
