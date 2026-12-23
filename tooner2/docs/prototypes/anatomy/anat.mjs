// Anatomy body prototype (own art) for the mockup. Body = hidden 3D stand-in, drawn per view:
//  - torso = many ring levels with 3 radii (side, front, back) + MUSCLE BUMPS on the ring (pecs / bust, glutes, belly, shoulder blades)
//  - limbs = stations along the bone with 4 radii (front, back, outer, inner): calf at the back, knee, quads, biceps, deltoid...
//  - inner lines (collarbone, knee, elbow, calf, sternum) drawn where they face the viewer; line thick / thin
// Man / Woman bases each have their own sliders; Age (6 - 80) changes proportions, muscle, fat and posture.
import { handShape, shoeHull, makeBody, buildStandin, silhouettePts, smooth } from "./eng.mjs";
const R = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, cl = (v, a, b) => Math.max(a, Math.min(b, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (v) => { const m = Math.hypot(...v) || 1; return v.map((x) => x / m); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const prj = (p, th) => { const c = Math.cos(th * R), s = Math.sin(th * R); return { x: p[0] * c + p[2] * s, y: p[1], d: -p[0] * s + p[2] * c }; };
const f1 = (n) => (Math.round(n * 10) / 10).toString();
const sm = (v) => v * v * (3 - 2 * v), win = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)) ** 2);
const gaussA = (ph, c, w) => { const d = (((ph - c) % 360) + 540) % 360 - 180; return Math.exp(-(d * d) / (2 * w * w)); };
/** Catmull-Rom sample of a table (rows [t, ...vals]) at t */
function tab(T, t) {
  if (t <= T[0][0]) return T[0].slice(1); if (t >= T[T.length - 1][0]) return T[T.length - 1].slice(1);
  let i = 0; while (t > T[i + 1][0]) i++;
  const p0 = T[Math.max(0, i - 1)], p1 = T[i], p2 = T[i + 1], p3 = T[Math.min(T.length - 1, i + 2)], u = (t - p1[0]) / (p2[0] - p1[0]);
  return p1.slice(1).map((_, k) => { const a = p0[k + 1], b = p1[k + 1], c = p2[k + 1], d = p3[k + 1]; return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u); });
}

// ---------------- the two bases: their own slider sets ----------------
export const MAN = { sex: "m", name: "Man", age: 22, height: 1, heads: 6.7, legs: 0.49, muscle: 0.55, fat: 0.1, shoulders: 1, chest: 1, vtaper: 1, neck: 1, arms: 1, biceps: 1, forearm: 1, thigh: 1, calf: 1, stance: 1, belly: 0 };
export const WOMAN = { sex: "f", name: "Woman", age: 22, height: 0.95, heads: 6.5, legs: 0.51, muscle: 0.25, fat: 0.2, shoulders: 1, bust: 1, waist: 1, hips: 1, glutes: 1, neck: 1, arms: 1, thigh: 1, calf: 1, stance: 1, belly: 0 };
export const SLIDERS = {
  m: [["Age", "age", 6, 80], ["Height", "height", 0.8, 1.2], ["Heads tall", "heads", 5, 8], ["Leg length", "legs", 0.42, 0.56], ["Muscle", "muscle", 0, 1], ["Body fat", "fat", 0, 1],
    ["Shoulder width", "shoulders", 0.8, 1.25], ["Chest / pecs", "chest", 0.5, 1.6], ["V-taper (waist)", "vtaper", 0.7, 1.3], ["Neck thickness", "neck", 0.8, 1.4], ["Biceps", "biceps", 0.5, 1.8], ["Forearms", "forearm", 0.6, 1.5], ["Thighs", "thigh", 0.7, 1.4], ["Calves", "calf", 0.6, 1.6], ["Belly", "belly", 0, 1], ["Stance", "stance", 0, 2]],
  f: [["Age", "age", 6, 80], ["Height", "height", 0.8, 1.2], ["Heads tall", "heads", 5, 8], ["Leg length", "legs", 0.42, 0.56], ["Muscle", "muscle", 0, 1], ["Body fat", "fat", 0, 1],
    ["Shoulder width", "shoulders", 0.8, 1.2], ["Bust", "bust", 0, 2], ["Waist", "waist", 0.7, 1.4], ["Hips", "hips", 0.8, 1.4], ["Glutes", "glutes", 0.5, 1.8], ["Neck", "neck", 0.8, 1.2], ["Arms", "arms", 0.7, 1.4], ["Thighs", "thigh", 0.7, 1.5], ["Calves", "calf", 0.6, 1.5], ["Belly", "belly", 0, 1], ["Stance", "stance", 0, 2]],
};

// ---------------- sliders -> stand-in ----------------
export function build(B) {
  const f = B.sex === "f", age = B.age;
  // age: child (6) -> teen (14) -> adult (22) -> middle age (45) -> elder (80)
  const grow = sm(cl((age - 6) / 16, 0, 1)), old = sm(cl((age - 40) / 40, 0, 1)), puberty = sm(cl((age - 11) / 8, 0, 1));
  const heads = mix(4.6, B.heads, grow) - old * 0.25, H = 330 * B.height * mix(0.48, 1, Math.pow(grow, 0.8)) * (1 - old * 0.05), hh = H / heads;
  const mus = B.muscle * mix(0.25, 1, puberty) * (1 - old * 0.6), fat = cl(B.fat + old * 0.25 + (1 - grow) * 0.15, 0, 1.2);
  const fatK = 1 + fat * 0.35, belly = cl(B.belly + old * 0.35 + fat * 0.4, 0, 1.6);
  const top = -H, chin = top + hh, shY = chin + 0.3 * hh * B.neck ** 0.2, crY = -mix(0.43, B.legs, grow) * H, T = crY - shY, stoop = Math.max(old * 0.18, B.hunch ?? 0);
  // torso table: [t along shY->crY, half width, front depth, back depth] in head heights (sex + age blend)
  const man = [[-0.08, .27, .24, .24], [-0.035, .56, .3, .32], [0.02, .9, .36, .36], [0.14, .95, .5, .42], [0.3, .88, .56, .42], [0.46, .7, .5, .4], [0.6, .55, .42, .37], [0.72, .58, .41, .4], [0.8, .64, .42, .45], [0.9, .65, .41, .46], [0.98, .5, .35, .4], [1.05, .14, .2, .2]];
  const wom = [[-0.08, .2, .18, .18], [-0.035, .42, .24, .25], [0.02, .68, .3, .3], [0.14, .7, .4, .36], [0.3, .66, .46, .38], [0.44, .56, .42, .34], [0.56, .5, .38, .33], [0.68, .6, .4, .4], [0.8, .7, .43, .41], [0.9, .71, .42, .41], [0.98, .58, .36, .4], [1.05, .14, .2, .2]];
  const kid = [[-0.08, .22, .2, .2], [-0.035, .42, .27, .27], [0.02, .62, .36, .34], [0.14, .64, .42, .38], [0.3, .62, .46, .38], [0.46, .6, .46, .37], [0.6, .58, .46, .37], [0.72, .59, .44, .4], [0.8, .6, .42, .44], [0.9, .58, .4, .45], [0.98, .45, .34, .4], [1.05, .14, .2, .2]];
  const ad = f ? wom : man, sexK = puberty;
  const torsoT = ad.map((r, i) => [r[0], ...r.slice(1).map((v, k) => mix(kid[i][k + 1], v, sexK))]);
  // sex-specific sliders on the table
  const sw = B.shoulders, vt = f ? 1 : B.vtaper, wa = f ? B.waist : 1, hp = f ? B.hips : 1;
  for (const r of torsoT) {
    const t = r[0], shoulderZone = win(t, -0.1, 0.5), waistZone = win(t, 0.35, 0.85), hipZone = win(t, 0.65, 1.1);
    r[1] *= (1 + (sw - 1) * shoulderZone) * (1 + (1 / vt - 1) * waistZone * 0.8) * (1 + (wa - 1) * waistZone) * (1 + (hp - 1) * hipZone) * mix(1, fatK, win(t, 0.2, 1.1));
    r[1] *= 1 + mus * 0.08 * shoulderZone; r[2] *= mix(1, fatK, win(t, 0.3, 1)); r[3] *= mix(1, fatK * 0.9 + 0.1, win(t, 0.3, 1.05));
  }
  const bustA = f ? (0.03 + 0.14 * B.bust) * puberty : (0.04 + 0.12 * mus) * B.chest * puberty, glA = (f ? 0.02 + 0.045 * B.glutes : 0.02 + 0.04 * mus) * mix(0.4, 1, puberty);
  const bump = (ph, t) => {
    let k = 0;
    k += bustA * (gaussA(ph, 32, f ? 34 : 30) + gaussA(ph, -32, f ? 34 : 30)) * win(t, f ? 0.08 : 0.06, f ? 0.48 : 0.36);
    k += glA * (gaussA(ph, 150, 38) + gaussA(ph, -150, 38)) * win(t, 0.74, 1.08);
    k += belly * 0.22 * gaussA(ph, 0, 50) * win(t, 0.4, 0.95);
    k += mus * 0.05 * (gaussA(ph, 150, 25) + gaussA(ph, -150, 25)) * win(t, 0.05, 0.4);        // shoulder blades / lats
    return k;
  };
  const torso = { T: torsoT, bump, n: 2.25, shY, T_: T, hh, stoop };
  // limbs (4 radii in head heights: front, back, outer, inner), sex / age / muscle / fat
  const lm = (a, b) => mix(a, b, sexK);
  const legT = [[0, .38, .44, .3, .28], [0.08, .36, .38, .3, .27], [0.17, .32, .3, .3, .25], [0.3, .27, .25, .27, .22], [0.42, .22, .21, .22, .19], [0.5, .17, .16, .17, .16], [0.55, .155, .17, .16, .155], [0.63, .155, .24, .175, .19], [0.71, .14, .22, .16, .165], [0.83, .115, .13, .115, .105], [0.94, .09, .085, .09, .085], [1, .09, .09, .1, .09]];
  const armT = [[0, .2, .2, .24, .16], [0.1, .2, .2, .23, .16], [0.22, .18, .18, .18, .16], [0.34, .19, .17, .17, .15], [0.48, .13, .14, .14, .125], [0.58, .16, .15, .165, .14], [0.76, .12, .11, .125, .105], [1, .085, .08, .095, .085]];
  const limbScale = (Tb, kind) => Tb.map(([t, a, b, c, d]) => {
    let s = (f ? (kind === "leg" ? 0.95 : 0.76) : (kind === "leg" ? 1.12 : 1.05)) * fatK ** 0.7 * mix(0.82, 1, puberty) * (1 - old * 0.08) * (kind === "arm" ? (f ? B.arms : 1) : 1);
    const bul = mus - 0.4;   // muscle bulges
    if (kind === "leg") { s *= t < 0.45 ? B.thigh : 1; const calf = win(t, 0.55, 0.85) * (bul * 0.35 + (B.calf - 1)); b *= 1 + calf * 1.2; d *= 1 + calf * 0.6;
      if (t < 0.4) { a *= 1 + bul * 0.15; c *= 1 + bul * 0.12; } if (f) { d *= t < 0.3 ? 1.08 : 1; c *= t < 0.25 ? 1.06 : 1; } }
    else { const bi = win(t, 0.22, 0.48) * (bul * 0.4 + (f ? 0 : B.biceps - 1)); a *= 1 + bi; b *= 1 + bi * 0.6; const del = win(t, -0.1, 0.2) * bul * 0.3; c *= 1 + del; a *= 1 + del * 0.5; b *= 1 + del * 0.5;
      const fo = win(t, 0.5, 0.8) * (bul * 0.3 + (f ? 0 : B.forearm - 1)); c *= 1 + fo; a *= 1 + fo * 0.6; }
    return [t, a * s, b * s, c * s, d * s];
  });
  const L = limbScale(legT, "leg"), A = limbScale(armT, "arm"), lvl = (t) => tab(torsoT, t);
  const shX = lvl(0.06)[0] * hh * 0.93, shPY = shY + 0.07 * T, hipX = (f ? 0.37 : 0.35) * hh * mix(0.9, 1, grow) * (f ? B.hips ** 0.5 : 1), hipY = shY + 0.8 * T;
  const stance = B.stance * (f ? 0.05 : 0.18) * hh;
  const arm = (sd) => { const sh = [sd * shX, shPY, -stoop * hh * 0.4], len = (crY - shPY) * 1.16 * (B.armLen ?? 1), u = nrm([sd * Math.sin((7 + mus * 6 + fat * 6) * R), 1, -0.03]), l = nrm([sd * Math.sin(4 * R), Math.cos(14 * R), Math.sin(14 * R)]);
    const el = add(sh, u, len * 0.5), wr = add(el, l, len * 0.47); return { pts: [sh, el, wr], T: A, sd, dir: l }; };
  const leg = (sd) => { const hip = [sd * hipX, hipY, 0], ank = [sd * (hipX + stance) - sd * (f ? 0.12 * hh : 0), -0.3 * hh, 0], kn = add(add(hip, sub(ank, hip), 0.5), [0, 0, 0.05 * hh]);
    return { pts: [hip, kn, ank], T: L, sd, dir: nrm(sub(ank, kn)) }; };
  const P = makeBody("stylised", { H, heads, head: { shape: "egg", w: f ? 0.74 : 0.76, df: 0.98, chin: f ? 0.3 : 0.4 } }), head = buildStandin(P).head;
  for (const l of head.lv) l.z0 = stoop * hh * 0.9;
  return { B, f, H, hh, top, chin, shY, crY, T, torso, arms: { R: arm(-1), L: arm(1) }, legs: { R: leg(-1), L: leg(1) }, head, mus, fat, age, stoop, grow, puberty };
}

// ---------------- geometry in a view ----------------
function torsoRing(S, t, th) {
  const r = tab(S.torso.T, t), hh = S.hh, y = S.shY + t * S.T, hw = r[0] * hh, df = r[1] * hh, db = r[2] * hh, n = S.torso.n, e = 2 / n, out = [];
  const z0 = S.stoop * hh * 0.5 * cl(1 - t, 0, 1);
  for (let ph = 0; ph < 360; ph += 4) { const s = Math.sin(ph * R), c = Math.cos(ph * R), k = 1 + S.torso.bump(ph, t);
    out.push({ p: [hw * Math.sign(s) * Math.abs(s) ** e * k, y, z0 + (c > 0 ? df : db) * Math.sign(c) * Math.abs(c) ** e * k], ph }); }
  return out;
}
export function torsoOutline(S, th) {
  const L = [], Rr = [];
  for (let t = -0.15; t <= 1.051; t += 0.035) { let a = 1e9, b = -1e9; for (const q of torsoRing(S, t, th)) { const x = prj(q.p, th).x; a = Math.min(a, x); b = Math.max(b, x); } const y = S.shY + t * S.T; L.push([a, y]); Rr.push([b, y]); }
  return Rr.concat(L.reverse());
}
/** a point on the torso surface (t down the torso, ph round it) and how much it faces the viewer */
function torsoAt(S, t, ph, th) { const ring = torsoRing(S, t, th), q = ring.reduce((m, x) => (Math.abs(((x.ph - ph + 540) % 360) - 180) < Math.abs(((m.ph - ph + 540) % 360) - 180) ? x : m)); const p = prj(q.p, th);
  return { x: p.x, y: p.y, fac: -Math.sin(ph * R) * Math.sin(th * R) + Math.cos(ph * R) * Math.cos(th * R) }; }
function limbAt(Lb, t) { const [a, b, c] = Lb.pts, u = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5; return t < 0.5 ? add(a, sub(b, a), u) : add(b, sub(c, b), u); }
/** limb outline between t0 and t1: per station the cross-section (4 radii) projected; its extremes across the limb's screen direction */
export function limbOutline(Lb, th, t0 = 0, t1 = 1, k = 1, N = 26) {
  const st = []; for (let i = 0; i <= N; i++) st.push(t0 + ((t1 - t0) * i) / N);
  const C = st.map((t) => limbAt(Lb, t)), C2 = C.map((p) => prj(p, th)), left = [], right = [];
  for (let i = 0; i < st.length; i++) {
    const t = st[i], [rf, rb, rl, rm] = tab(Lb.T, t).map((v) => v * k * (S_hh)), d = nrm(sub(limbAt(Lb, Math.min(1, t + 0.02)), limbAt(Lb, Math.max(0, t - 0.02))));
    let fw = [0, 0, 1]; fw = nrm(sub(fw, d.map((x) => x * dot(fw, d)))); const lat = cross(d, fw).map((x) => x * Lb.sd);
    const a2 = C2[Math.min(st.length - 1, i + 1)], b2 = C2[Math.max(0, i - 1)]; let ux = a2.x - b2.x, uy = a2.y - b2.y; const um = Math.hypot(ux, uy) || 1; ux /= um; uy /= um; const nx = -uy, ny = ux;
    let mn = 1e9, mx = -1e9, pm = null, pM = null;
    for (let a = 0; a < 360; a += 10) { const c = Math.cos(a * R), s = Math.sin(a * R), off = add(fw.map((x) => x * c * (c > 0 ? rf : rb)), lat.map((x) => x * s * (s > 0 ? rl : rm))), p = prj(add(C[i], off), th), dd = (p.x - C2[i].x) * nx + (p.y - C2[i].y) * ny;
      if (dd < mn) { mn = dd; pm = [p.x, p.y]; } if (dd > mx) { mx = dd; pM = [p.x, p.y]; } }
    left.push(pm); right.push(pM);
  }
  const cap = (a, b, c0, back) => { const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, r = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, a0 = Math.atan2(a[1] - cy, a[0] - cx), o = [];
    for (let j = 1; j < 5; j++) { const an = a0 + (back ? -1 : 1) * Math.PI * (j / 5); o.push([cx + r * Math.cos(an), cy + r * Math.sin(an)]); }
    // pick the arc direction that bulges away from the limb
    const mid = o[2], away = (mid[0] - c0[0]) ** 2 + (mid[1] - c0[1]) ** 2; return { o, away }; };
  const n2 = st.length - 1, inner = C2[Math.max(0, n2 - 3)], innerS = C2[Math.min(n2, 3)];
  let e1 = cap(right[n2], left[n2], [inner.x, inner.y], false), e2 = cap(right[n2], left[n2], [inner.x, inner.y], true); const endCap = (e1.away > e2.away ? e1 : e2).o;
  let s1 = cap(left[0], right[0], [innerS.x, innerS.y], false), s2 = cap(left[0], right[0], [innerS.x, innerS.y], true); const stCap = (s1.away > s2.away ? s1 : s2).o;
  return [...right, ...endCap, ...left.reverse(), ...stCap];
}
let S_hh = 1;
const path = (P) => smooth(P);
function limbLine(Lb, th, t, side, len = 0.5) {    // a short line on the limb's front (knee / elbow), only when it faces the viewer
  const c = limbAt(Lb, t), d = nrm(sub(limbAt(Lb, t + 0.02), limbAt(Lb, t - 0.02))); let fw = nrm(sub([0, 0, 1], d.map((x) => x * d[2])));
  const fac = prj(fw, th).d; if (fac < 0.35) return "";
  const [rf] = tab(Lb.T, t).map((v) => v * S_hh), lat = cross(d, fw).map((x) => x * Lb.sd), pts = [-len, 0, len].map((k) => prj(add(add(c, fw, rf * 0.95), add(lat.map((x) => x * k * rf), d, Math.abs(k) * rf * side * 0.5)), th));
  return `M${f1(pts[0].x)} ${f1(pts[0].y)}Q${f1(pts[1].x)} ${f1(pts[1].y)} ${f1(pts[2].x)} ${f1(pts[2].y)}`;
}

// ---------------- draw one view ----------------
export function draw(S, th, look = {}) {
  S_hh = S.hh;
  const ow = look.ow ?? 2, ink = look.ink ?? "#241a24", skin = look.skin ?? "#e5a683", lw = look.lines === false ? 0 : ow * 0.6, items = [];
  const stroke = `stroke="${ink}" stroke-width="${f1(ow)}" stroke-linejoin="round"`;
  const shape = (P, fill) => `<path d="${path(P)}" fill="${fill}" ${stroke}/>`;
  const cl2 = look.clothes ?? {};
  // legs (+ shorts / skirt underneath handled by the torso) + shoes
  for (const s of ["R", "L"]) {
    const Lb = S.legs[s], d = prj(Lb.pts[0], th).d, sd = Lb.sd; let g = shape(limbOutline(Lb, th), skin);
    if (look.lines !== false) { const kn = limbLine(Lb, th, 0.51, 1, 0.45); if (kn) g += `<path d="${kn}" fill="none" stroke="${ink}" stroke-width="${f1(lw)}"/>`; }
    if (cl2.shorts) items.push({ k: "shorts", d, g: shape(limbOutline(Lb, th, 0, cl2.shorts, 1.14), cl2.bottom) });
    if (cl2.socks) g += shape(limbOutline(Lb, th, 0.86, 0.98, 1.02), cl2.socks);
    const a = Lb.pts[2], Ps = { shoe: { L: cl2.shoeL ?? 0.85, w: cl2.shoeW ?? 0.18, h: cl2.shoeH ?? 17, top: cl2.shoeTop ?? 1.9, sole: 5 } }, hull = shoeHull([a[0], 0, a[2]], sd, th, Ps, S.hh), sp = path(hull), cid = "c" + Math.random().toString(36).slice(2, 8);
    g += `<path d="${sp}" fill="${cl2.shoe ?? "#f4f2ee"}"/><clipPath id="${cid}"><path d="${sp}"/></clipPath><g clip-path="url(#${cid})"><rect x="-999" y="-5" width="2000" height="20" fill="${cl2.sole ?? "#d8d3ca"}"/><path d="M-999 -5H999" stroke="${ink}" stroke-width="${f1(ow * 0.7)}"/></g><path d="${sp}" fill="none" ${stroke}/>`;
    items.push({ k: "leg", d, g });
  }
  // arms (+ sleeve) + hands
  for (const s of ["R", "L"]) {
    const Lb = S.arms[s], d = prj(Lb.pts[0], th).d; let g = shape(limbOutline(Lb, th), skin);
    if (look.lines !== false) { const el = limbLine(Lb, th, 0.49, -1, 0.3); if (el) g += `<path d="${el}" fill="none" stroke="${ink}" stroke-width="${f1(lw * 0.8)}"/>`; }
    if (cl2.sleeve) g += shape(limbOutline(Lb, th, 0, cl2.sleeve, 1.12), cl2.top);
    const Hs = handShape(Lb.pts[2], Lb.dir, Lb.sd, th, S.hh * (S.f ? 0.56 : 0.64), 5); let hf = `<path d="${smooth(Hs.palm)}" fill="${skin}" ${stroke}/>`;
    for (const fi of Hs.fingers) { const dd = `M${fi.pts.map((p) => f1(p.x) + " " + f1(p.y)).join("L")}`; hf = `<path d="${dd}" stroke="${ink}" stroke-width="${f1(fi.w[0] + 2 * ow)}" stroke-linecap="round" fill="none"/>` + hf + `<path d="${dd}" stroke="${skin}" stroke-width="${f1(fi.w[0])}" stroke-linecap="round" fill="none"/>`; }
    items.push({ k: "arm", d, g: g + hf });
  }
  // neck
  const nk = { pts: [[0, S.chin - S.hh * 0.25, S.stoop * S.hh * 0.6], [0, S.shY - 0.05 * S.hh, S.stoop * S.hh * 0.3], [0, S.shY + 0.15 * S.hh, 0]], sd: 1, T: [[0, .2, .2, .21, .21], [0.5, .21, .22, .22, .22], [1, .24, .25, .28, .28]].map((r) => [r[0], ...r.slice(1).map((v) => v * (S.f ? 0.82 : 1) * (S.B.neck ?? 1) * mix(0.85, 1, S.puberty))]) };
  const neck = shape(limbOutline(nk, th, 0, 1, 1, 10), skin);
  // torso (+ top / shorts / skirt painted on it) + inner lines
  const To = torsoOutline(S, th), tp = path(To), tc = "t" + Math.random().toString(36).slice(2, 8);
  let tor = `<path d="${tp}" fill="${skin}"/><clipPath id="${tc}"><path d="${tp}"/></clipPath><g clip-path="url(#${tc})">`;
  if (cl2.bottom) tor += `<rect x="-999" y="${f1(S.shY + (cl2.waist ?? 0.62) * S.T)}" width="2000" height="999" fill="${cl2.bottom}"/>`;
  if (cl2.top) tor += `<rect x="-999" y="-999" width="2000" height="${f1(999 + S.shY + (cl2.hem ?? 0.7) * S.T)}" fill="${cl2.top}"/>`;
  tor += `</g>`;
  if (look.lines !== false && !cl2.top) {     // collarbones, sternum / chest line, navel
    for (const sg of [-1, 1]) { const P2 = [0.04, 0.035, 0.04].map((t, i) => torsoAt(S, t, sg * [8, 30, 52][i], th)); if (P2[1].fac > 0.2) tor += `<path d="M${f1(P2[0].x)} ${f1(P2[0].y)}Q${f1(P2[1].x)} ${f1(P2[1].y - 2)} ${f1(P2[2].x)} ${f1(P2[2].y)}" fill="none" stroke="${ink}" stroke-width="${f1(lw)}"/>`; }
    if (!S.f && S.mus > 0.25) { const a = torsoAt(S, 0.33, 34, th), b = torsoAt(S, 0.36, 0, th), c = torsoAt(S, 0.33, -34, th); if (b.fac > 0.3) tor += `<path d="M${f1(c.x)} ${f1(c.y)}Q${f1(b.x)} ${f1(b.y + 6)} ${f1(a.x)} ${f1(a.y)}" fill="none" stroke="${ink}" stroke-width="${f1(lw)}" opacity=".7"/>`; }
    const nv = torsoAt(S, 0.7, 0, th); if (nv.fac > 0.4 && !cl2.bottom) tor += `<path d="M${f1(nv.x)} ${f1(nv.y - 2)}v4" stroke="${ink}" stroke-width="${f1(lw)}"/>`;
  }
  if (cl2.top && cl2.neckline !== false) { const P3 = [-38, -20, 0, 20, 38].map((ph) => torsoAt(S, 0.03 + 0.05 * (1 - (ph / 38) ** 2), ph, th)).filter((p) => p.fac > 0.1); if (P3.length > 2) tor += `<path d="M${P3.map((p) => f1(p.x) + " " + f1(p.y)).join("L")}" fill="none" stroke="${ink}" stroke-width="${f1(lw)}"/>`; }
  if (cl2.hem && cl2.top) { const y = S.shY + cl2.hem * S.T; tor += `<g clip-path="url(#${tc})"><path d="M-999 ${f1(y)}H999" stroke="${ink}" stroke-width="${f1(ow)}"/></g>`; }
  const wY = S.shY + (cl2.waist ?? 0.62) * S.T, oc = tc + "o";
  tor += cl2.shorts ? `<clipPath id="${oc}"><rect x="-999" y="-999" width="2000" height="${f1(999 + wY)}"/></clipPath><path d="${tp}" fill="none" ${stroke} clip-path="url(#${oc})"/>` : `<path d="${tp}" fill="none" ${stroke}/>`;
  let skirtG = "";
  if (cl2.skirt) {     // a flared skirt from the waist: its own ring levels
    const y0 = S.shY + (cl2.waist ?? 0.6) * S.T, y1 = S.crY - S.crY * cl2.skirt, L2 = [], R2 = [];
    let wm = 0, dm = 0;
    for (let i = 0; i <= 10; i++) { const u = i / 10, y = mix(y0, y1, u), r = tab(S.torso.T, Math.min(0.92, (y - S.shY) / S.T)); wm = Math.max(wm, r[0] * S.hh * 1.03); dm = Math.max(dm, Math.max(r[1], r[2]) * S.hh * 1.03);
      const w = wm * (1 + (cl2.flare ?? 0.4) * u * u), dd = dm * (1 + (cl2.flare ?? 0.4) * u * u);
      let a = 1e9, b = -1e9; for (let ph = 0; ph < 360; ph += 6) { const p = prj([w * Math.sin(ph * R), y, dd * Math.cos(ph * R)], th); a = Math.min(a, p.x); b = Math.max(b, p.x); } L2.push([a, y]); R2.push([b, y]); }
    skirtG = `<path d="${path(R2.concat(L2.reverse()))}" fill="${cl2.bottom}" ${stroke}/>`;
  }
  // head
  const hd = `<path d="${smooth(silhouettePts(S.head, th))}" fill="${skin}" ${stroke}/>`;
  const arms = items.filter((i) => i.k === "arm"), legs = items.filter((i) => i.k === "leg").sort((a, b) => a.d - b.d);
  const far = arms.filter((a) => a.d < -2), near = arms.filter((a) => a.d >= -2);
  const sc = tc + "s", shorts = items.filter((i) => i.k === "shorts").sort((a, b) => a.d - b.d).map((i) => i.g).join("");
  const shortsG = shorts ? `<clipPath id="${sc}"><rect x="-999" y="${f1(S.shY + (cl2.waist ?? 0.62) * S.T)}" width="2000" height="999"/></clipPath><g clip-path="url(#${sc})">${shorts}</g><g clip-path="url(#${sc})"><path d="M-999 ${f1(S.shY + (cl2.waist ?? 0.62) * S.T)}H999" stroke="none"/></g>` : "";
  const hc = tc + "h", legsG = `<clipPath id="${hc}"><rect x="-999" y="${f1(S.shY + (cl2.shorts ? Math.max(0.8, cl2.waist ?? 0.8) : 0.8) * S.T)}" width="2000" height="999"/></clipPath><g clip-path="url(#${hc})">${legs.map((i) => i.g).join("")}</g>`;
  return [...far.map((i) => i.g), legsG, neck, tor, shortsG, skirtG, ...near.map((i) => i.g), hd].join("");
}
