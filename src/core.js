// ============================================================================
// StickRig core — shared by After Effects (ExtendScript, ES3) and Node tools.
// Keep this file ES3: no let/const, no arrow functions, no trailing commas,
// no Array.prototype.map/forEach/indexOf, no JSON.
// ============================================================================
var SR = {};
SR.VERSION = "1.3.0";
SR.FPS_BASE = 24; // animation data is authored in frames at 24 fps

// ---------------------------------------------------------------- math ------
SR.D2R = Math.PI / 180;
SR.rot = function (v, deg) {
    var r = deg * SR.D2R, c = Math.cos(r), s = Math.sin(r);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
};
SR.add = function (a, b) { return [a[0] + b[0], a[1] + b[1]]; };
SR.mul = function (a, k) { return [a[0] * k, a[1] * k]; };
SR.clone = function (o) {
    if (o === null || typeof o !== "object") { return o; }
    var r = (o instanceof Array) ? [] : {}, k;
    for (k in o) { if (o.hasOwnProperty(k)) { r[k] = SR.clone(o[k]); } }
    return r;
};
SR.merge = function (a, b) {
    var r = SR.clone(a), k;
    if (b) { for (k in b) { if (b.hasOwnProperty(k)) { r[k] = SR.clone(b[k]); } } }
    return r;
};

// ---------------------------------------------------------- characters ------
// Units are pixels at 100% character scale (about 400px tall for the man).
SR.CHAR_TYPES = {
    man: {
        label: "Man", headR: 42, neck: 12, spine: 110, ua: 62, la: 60, ul: 76, ll: 74,
        foot: 14, stroke: 8, headW: 100, round: 100, hunch: 0,
        acc: { hair: 0, tuft: 0, glasses: 0, mustache: 0, dress: 0, cane: 0, brows: 0 }
    },
    woman: {
        label: "Woman", headR: 40, neck: 12, spine: 102, ua: 58, la: 56, ul: 72, ll: 70,
        foot: 12, stroke: 7, headW: 100, round: 100, hunch: 0,
        acc: { hair: 1, tuft: 0, glasses: 0, mustache: 0, dress: 1, cane: 0, brows: 0 }
    },
    oldman: {
        label: "Old Man", headR: 40, neck: 10, spine: 100, ua: 58, la: 58, ul: 68, ll: 68,
        foot: 14, stroke: 7, headW: 100, round: 100, hunch: 14,
        acc: { hair: 0, tuft: 0, glasses: 1, mustache: 1, dress: 0, cane: 1, brows: 1 }
    },
    child: {
        label: "Child", headR: 50, neck: 8, spine: 68, ua: 40, la: 38, ul: 46, ll: 46,
        foot: 10, stroke: 7, headW: 100, round: 100, hunch: 0,
        acc: { hair: 0, tuft: 1, glasses: 0, mustache: 0, dress: 0, cane: 0, brows: 0 }
    }
};
SR.CHAR_ORDER = ["man", "woman", "oldman", "child"];

// --------------------------------------------------------------- poses ------
// Pose fields (all optional):
//  v  : "s" side view (faces +x) | "f" front view (R limbs on screen-left)
//  b  : whole-body rotation around hips      s : spine     h : neck
//  a  : [armR1, armR2, armL1, armL2]          l : [legR1, legR2, legL1, legL2]
//  f  : foot offsets [R, L] added to auto-flat feet
//  fe : "flat" (feet stay level) | "rel" (perpendicular to shin) | "abs" (f is raw)
//  x  : hips x offset, lift : raise above ground (both in man-scale px)
//  sq : hips scale [x, y] (squash & stretch)   ng : true = don't auto-ground
//  face: t head turn, m mood, o mouth open, br brow, e eyelids (sliders)
// Angles are AE rotation values (clockwise +). Side view: limbs forward = -,
// knees bend +, elbows bend -, spine lean forward +.
SR.norm = function (p) {
    p = p || {};
    var q = {
        v: p.v || "s", b: p.b || 0, s: p.s || 0, h: p.h || 0,
        a: (p.a || [0, 0, 0, 0]).slice(0), l: (p.l || [0, 0, 0, 0]).slice(0),
        f: (p.f || [0, 0]).slice(0), x: p.x || 0, lift: p.lift || 0,
        sq: (p.sq || [100, 100]).slice(0), fe: p.fe || "flat", ng: !!p.ng
    };
    q.t = (p.t !== undefined) ? p.t : (q.v === "f" ? 0 : 60);
    q.m = (p.m !== undefined) ? p.m : 25;
    q.o = p.o || 0;
    q.br = p.br || 0;
    q.e = p.e || 0;
    return q;
};

// side-view mirror: swap near/far limbs
SR.swap = function (p) {
    var q = SR.clone(p);
    if (p.a) { q.a = [p.a[2], p.a[3], p.a[0], p.a[1]]; }
    if (p.l) { q.l = [p.l[2], p.l[3], p.l[0], p.l[1]]; }
    if (p.f) { q.f = [p.f[1], p.f[0]]; }
    if (p.hg) { q.hg = [p.hg[1], p.hg[0]]; }
    return q;
};
// full horizontal flip (front view poses)
SR.flip = function (p) {
    var q = SR.swap(p), i;
    if (q.a) { for (i = 0; i < 4; i++) { q.a[i] = -q.a[i]; } }
    if (q.l) { for (i = 0; i < 4; i++) { q.l[i] = -q.l[i]; } }
    if (q.f) {
        if (q.fe === "abs") { q.f = [180 - q.f[0], 180 - q.f[1]]; }
        else { q.f = [-q.f[0], -q.f[1]]; }
    }
    if (q.b) { q.b = -q.b; }
    if (q.s) { q.s = -q.s; }
    if (q.h) { q.h = -q.h; }
    if (q.x) { q.x = -q.x; }
    if (q.t !== undefined) { q.t = -q.t; }
    return q;
};

// Solve a pose for a character's proportions.
// P: proportions (SR.CHAR_TYPES entry), opt: {headScale, stroke, footScale, hunch}
// Returns AE-ready values: hip position (CTRL space), rotations, feet, face, points.
SR.solve = function (pose, P, opt) {
    opt = opt || {};
    var q = SR.norm(pose);
    var ls = (P.ul + P.ll) / 150;
    var hs = opt.headScale || 1;
    var st = (opt.stroke !== undefined) ? opt.stroke : P.stroke;
    var fl = P.foot * ((opt.footScale !== undefined) ? opt.footScale : 1);
    var up = [0, -1], dn = [0, 1];
    var a = q.a, l = q.l;

    var sp = q.s + (opt.hunch || 0); // Hunch slider is added on top of the keyed spine
    var chest = SR.mul(SR.rot(up, sp), P.spine);
    var hd = SR.rot(up, sp + q.h);
    var neckTop = SR.add(chest, SR.mul(hd, P.neck));
    var headC = SR.add(chest, SR.mul(hd, P.neck + P.headR * hs));
    var eR = SR.add(chest, SR.mul(SR.rot(dn, sp + a[0]), P.ua));
    var hR = SR.add(eR, SR.mul(SR.rot(dn, sp + a[0] + a[1]), P.la));
    var eL = SR.add(chest, SR.mul(SR.rot(dn, sp + a[2]), P.ua));
    var hL = SR.add(eL, SR.mul(SR.rot(dn, sp + a[2] + a[3]), P.la));
    var kR = SR.mul(SR.rot(dn, l[0]), P.ul);
    var anR = SR.add(kR, SR.mul(SR.rot(dn, l[0] + l[1]), P.ll));
    var kL = SR.mul(SR.rot(dn, l[2]), P.ul);
    var anL = SR.add(kL, SR.mul(SR.rot(dn, l[2] + l[3]), P.ll));

    var baseR = (q.v === "f") ? 180 : 0, baseL = 0, fR, fL;
    if (q.fe === "abs") { fR = q.f[0]; fL = q.f[1]; }
    else if (q.fe === "rel") { fR = baseR + q.f[0]; fL = baseL + q.f[1]; }
    else {
        fR = baseR - (q.b + l[0] + l[1]) + q.f[0];
        fL = baseL - (q.b + l[2] + l[3]) + q.f[1];
    }
    var toeR = SR.add(anR, SR.mul(SR.rot([1, 0], l[0] + l[1] + fR), fl));
    var toeL = SR.add(anL, SR.mul(SR.rot([1, 0], l[2] + l[3] + fL), fl));

    var sx = q.sq[0] / 100, sy = q.sq[1] / 100;
    function W(p) { return SR.rot([p[0] * sx, p[1] * sy], q.b); }
    var pts = {
        hip: [0, 0], chest: W(chest), neckTop: W(neckTop), headC: W(headC),
        elbowR: W(eR), handR: W(hR), elbowL: W(eL), handL: W(hL),
        kneeR: W(kR), ankleR: W(anR), toeR: W(toeR),
        kneeL: W(kL), ankleL: W(anL), toeL: W(toeL)
    };
    var maxY = 0, k;
    for (k in pts) { if (pts.hasOwnProperty(k) && k !== "headC" && pts[k][1] > maxY) { maxY = pts[k][1]; } }
    var headBottom = pts.headC[1] + P.headR * hs * sy;
    if (headBottom > maxY) { maxY = headBottom; }

    var hipY = q.ng ? -(P.ul + P.ll) : -(maxY + st / 2);
    hipY -= q.lift * ls;
    var hip = [q.x * ls, hipY];
    for (k in pts) { if (pts.hasOwnProperty(k)) { pts[k] = SR.add(pts[k], hip); } }

    return {
        hip: hip, b: q.b, s: q.s, h: q.h, a: a, l: l, foot: [fR, fL], sq: q.sq,
        face: { t: q.t, m: q.m, o: q.o, br: q.br, e: q.e }, pts: pts, v: q.v,
        hg: pose.hg ? pose.hg.slice(0) : undefined
    };
};

// Turn raw rig values (as read from AE) back into a portable pose:
// grounding is re-solved per character, the difference is stored as lift.
SR.rawToPose = function (raw, P, opt) {
    var ls = (P.ul + P.ll) / 150;
    var pose = {
        v: raw.v || "s", b: raw.b, s: raw.s, h: raw.h, a: raw.a.slice(0), l: raw.l.slice(0),
        f: raw.foot.slice(0), fe: "abs", x: raw.hip[0] / ls, sq: raw.sq.slice(0),
        t: raw.face.t, m: raw.face.m, o: raw.face.o, br: raw.face.br, e: raw.face.e
    };
    if (raw.hg) { pose.hg = raw.hg.slice(0); }
    var g = SR.solve(pose, P, opt);
    pose.lift = (g.hip[1] - raw.hip[1]) / ls;
    return pose;
};

// ------------------------------------------------------------- tracks -------
// Every animated property of a rig. layer: suffix after "Name | ".
SR.TRACKS = [
    { layer: "Hips", prop: "position", get: function (s) { return s.hip; } },
    { layer: "Hips", prop: "rotation", get: function (s) { return s.b; } },
    { layer: "Hips", prop: "scale", get: function (s) { return s.sq; } },
    { layer: "Spine", prop: "rotation", get: function (s) { return s.s; } },
    { layer: "Neck", prop: "rotation", get: function (s) { return s.h; } },
    { layer: "Arm R1", prop: "rotation", get: function (s) { return s.a[0]; } },
    { layer: "Arm R2", prop: "rotation", get: function (s) { return s.a[1]; } },
    { layer: "Arm L1", prop: "rotation", get: function (s) { return s.a[2]; } },
    { layer: "Arm L2", prop: "rotation", get: function (s) { return s.a[3]; } },
    { layer: "Leg R1", prop: "rotation", get: function (s) { return s.l[0]; } },
    { layer: "Leg R2", prop: "rotation", get: function (s) { return s.l[1]; } },
    { layer: "Leg L1", prop: "rotation", get: function (s) { return s.l[2]; } },
    { layer: "Leg L2", prop: "rotation", get: function (s) { return s.l[3]; } },
    { layer: "Foot R", prop: "rotation", get: function (s) { return s.foot[0]; } },
    { layer: "Foot L", prop: "rotation", get: function (s) { return s.foot[1]; } },
    { layer: "CTRL", fx: "Head Turn", face: true, get: function (s) { return s.face.t; } },
    { layer: "CTRL", fx: "Mood", face: true, get: function (s) { return s.face.m; } },
    { layer: "CTRL", fx: "Mouth Open", face: true, get: function (s) { return s.face.o; } },
    { layer: "CTRL", fx: "Brow", face: true, get: function (s) { return s.face.br; } },
    { layer: "CTRL", fx: "Eyelids", face: true, get: function (s) { return s.face.e; } },
    { layer: "CTRL", fx: "Hand Pose R", hold: true, opt: true, get: function (s) { return s.hg ? s.hg[0] : undefined; } },
    { layer: "CTRL", fx: "Hand Pose L", hold: true, opt: true, get: function (s) { return s.hg ? s.hg[1] : undefined; } }
];


// ------------------------------------------------------- animation ops ------
// All operate on plain anim objects {n, len, loop, keys:[[frame, pose]], mouth}
// and return new ones, so mixes can be applied, previewed and saved.
SR.POSE_NUM = ["b", "s", "h", "x", "lift", "t", "m", "o", "br", "e"];
SR.POSE_ARR = ["a", "l", "f", "sq"];

// linear blend of two poses (w = 0 -> a, 1 -> b)
SR.lerpPose = function (a, b, w) {
    var p = SR.norm(a), q = SR.norm(b), r = SR.clone(p), i, j, k;
    for (i = 0; i < SR.POSE_NUM.length; i++) { k = SR.POSE_NUM[i]; r[k] = p[k] + (q[k] - p[k]) * w; }
    for (i = 0; i < SR.POSE_ARR.length; i++) {
        k = SR.POSE_ARR[i];
        for (j = 0; j < p[k].length; j++) { r[k][j] = p[k][j] + (q[k][j] - p[k][j]) * w; }
    }
    if (w >= 0.5) { r.v = q.v; r.fe = q.fe; r.ng = q.ng; }
    var ha = a.hg || null, hb = b.hg || null;
    if (ha || hb) { r.hg = (w < 0.5 ? (ha || hb) : (hb || ha)).slice(0); }
    return r;
};

// pose of an animation at frame f (linear between authored keys; loops wrap)
SR.samplePose = function (an, f) {
    var k = an.keys, i;
    if (an.loop && an.len > 0) { f = f - Math.floor(f / an.len) * an.len; }
    if (f <= k[0][0]) { return SR.norm(k[0][1]); }
    if (f >= k[k.length - 1][0]) { return SR.norm(k[k.length - 1][1]); }
    for (i = 0; i < k.length - 1; i++) {
        if (f >= k[i][0] && f <= k[i + 1][0]) {
            var span = k[i + 1][0] - k[i][0];
            return SR.lerpPose(k[i][1], k[i + 1][1], span > 0 ? (f - k[i][0]) / span : 0);
        }
    }
    return SR.norm(k[k.length - 1][1]);
};
SR.sampleMouth = function (an, f) {
    if (!an.mouth || !an.mouth.length) { return null; }
    var m = an.mouth, i;
    if (an.loop && an.len > 0) { f = f - Math.floor(f / an.len) * an.len; }
    if (f <= m[0][0]) { return m[0][1]; }
    for (i = 0; i < m.length - 1; i++) {
        if (f >= m[i][0] && f <= m[i + 1][0]) { return m[i][1] + (m[i + 1][1] - m[i][1]) * (f - m[i][0]) / Math.max(0.0001, m[i + 1][0] - m[i][0]); }
    }
    return m[m.length - 1][1];
};

// sorted unique frames in [0, len]
function srFrames(list, len) {
    var out = [], seen = {}, i, f;
    for (i = 0; i < list.length; i++) {
        f = Math.round(list[i] * 100) / 100;
        if (f >= 0 && f <= len && !seen[f]) { seen[f] = true; out.push(f); }
    }
    out.sort(function (a, b) { return a - b; });
    return out;
}
function srKeyFrames(an, len, scale) {
    var r = [], i, rep, period = an.len * (scale || 1);
    for (rep = 0; rep * period <= len + 0.001 && period > 0; rep++) {
        for (i = 0; i < an.keys.length; i++) { r.push(rep * period + an.keys[i][0] * (scale || 1)); }
        if (!an.loop) { break; }
    }
    return r;
}

// Body-part masks for layering
SR.PARTS = {
    "Upper Body": { s: 1, h: 1, a: [0, 1, 2, 3], face: 1 },
    "Arms": { a: [0, 1, 2, 3] },
    "Right Arm": { a: [0, 1] },
    "Left Arm": { a: [2, 3] },
    "Head & Face": { h: 1, face: 1 },
    "Face Only": { face: 1 },
    "Legs": { l: [0, 1, 2, 3], f: [0, 1] },
    "Lower Body": { l: [0, 1, 2, 3], f: [0, 1], b: 1, x: 1, lift: 1, sq: 1 }
};
SR.PART_NAMES = ["Upper Body", "Arms", "Right Arm", "Left Arm", "Head & Face", "Face Only", "Legs", "Lower Body"];

function srApplyPart(base, over, part, w) {
    var r = SR.clone(base), i, k, j;
    var mix = function (a, b) { return a + (b - a) * w; };
    var simple = ["s", "h", "b", "x", "lift"];
    for (i = 0; i < simple.length; i++) { k = simple[i]; if (part[k]) { r[k] = mix(base[k], over[k]); } }
    if (part.face) { r.t = mix(base.t, over.t); r.m = mix(base.m, over.m); r.o = mix(base.o, over.o); r.br = mix(base.br, over.br); r.e = mix(base.e, over.e); }
    if (part.sq) { r.sq = [mix(base.sq[0], over.sq[0]), mix(base.sq[1], over.sq[1])]; }
    var arrs = ["a", "l", "f"];
    for (i = 0; i < arrs.length; i++) {
        k = arrs[i];
        if (part[k]) { for (j = 0; j < part[k].length; j++) { r[k][part[k][j]] = mix(base[k][part[k][j]], over[k][part[k][j]]); } }
    }
    if (part.a && over.hg) { r.hg = r.hg || [0, 0]; if (part.a[0] === 0) { r.hg[0] = over.hg[0]; } if (part.a[part.a.length - 1] === 3) { r.hg[1] = over.hg[1]; } }
    return r;
}

// Layer `over` onto `base` for a body part (over loops on its own period).
SR.layerAnims = function (base, over, partName, weight) {
    var part = SR.PARTS[partName] || SR.PARTS.Arms, w = (weight === undefined) ? 1 : weight;
    var len = base.len;
    var fr = srFrames(srKeyFrames(base, len).concat(srKeyFrames(over, len)), len), keys = [], i;
    for (i = 0; i < fr.length; i++) {
        keys.push([fr[i], srApplyPart(SR.samplePose(base, fr[i]), SR.samplePose(over, fr[i]), part, w)]);
    }
    var mouth = null;
    if ((part.face) && over.mouth) { mouth = srResampleMouth(over, len); } else if (base.mouth) { mouth = SR.clone(base.mouth); }
    return { n: base.n + " + " + over.n + " (" + partName + ")", len: len, loop: base.loop, keys: keys, mouth: mouth, travel: base.travel ? SR.clone(base.travel) : undefined };
};
function srResampleMouth(an, len) {
    var out = [], f;
    for (f = 0; f <= len; f += 3) { out.push([f, SR.sampleMouth(an, f)]); }
    return out;
}

// Crossfade-mix two animations; b is time-scaled to a's length so cycles stay in sync.
SR.mixAnims = function (a, b, w) {
    var len = a.len, sc = len / b.len;
    var fr = srFrames(srKeyFrames(a, len).concat(srKeyFrames(b, len, sc)), len), keys = [], i;
    for (i = 0; i < fr.length; i++) { keys.push([fr[i], SR.lerpPose(SR.samplePose(a, fr[i]), SR.samplePose(b, fr[i] / sc), w)]); }
    var mouth = (w < 0.5 ? a : b).mouth ? srResampleMouth(w < 0.5 ? a : { len: len, loop: true, mouth: b.mouth, keys: b.keys }, len) : null;
    var tr = a.travel || b.travel;
    if (tr) { tr = SR.clone(tr); tr.factor = ((a.travel && a.travel.factor) || 1) * (1 - w) + ((b.travel && b.travel.factor) || 1) * w; }
    return { n: a.n + " / " + b.n + " " + Math.round(w * 100) + "%", len: len, loop: a.loop && b.loop, keys: keys, mouth: mouth, travel: tr };
};

// Modifiers relative to the animation's average pose.
// mods: {energy %, lean deg, stride %, armSwing %, tilt deg, mood +/-, bounce %}
SR.modifyAnim = function (an, mods) {
    mods = mods || {};
    var en = (mods.energy === undefined ? 100 : mods.energy) / 100;
    var st = (mods.stride === undefined ? 100 : mods.stride) / 100;
    var sw = (mods.armSwing === undefined ? 100 : mods.armSwing) / 100;
    var bo = (mods.bounce === undefined ? 100 : mods.bounce) / 100;
    var n = an.keys.length, avg = SR.norm(an.keys[0][1]), i, j, k, p;
    // average pose
    var acc = SR.norm(an.keys[0][1]);
    for (i = 1; i < n; i++) { acc = SR.lerpPose(acc, an.keys[i][1], 1 / (i + 1)); }
    avg = acc;
    var keys = [];
    for (i = 0; i < n; i++) {
        p = SR.norm(an.keys[i][1]);
        var q = SR.clone(p);
        for (j = 0; j < SR.POSE_NUM.length; j++) {
            k = SR.POSE_NUM[j];
            if (k === "t" || k === "m" || k === "o" || k === "br" || k === "e") { continue; }
            q[k] = avg[k] + (p[k] - avg[k]) * en;
        }
        for (j = 0; j < 4; j++) {
            q.a[j] = avg.a[j] + (p.a[j] - avg.a[j]) * en * (j % 2 === 0 ? sw : 1);
            q.l[j] = avg.l[j] + (p.l[j] - avg.l[j]) * en * (j % 2 === 0 ? st : 1);
        }
        q.lift = avg.lift + (p.lift - avg.lift) * en * bo;
        q.sq = [100 + (p.sq[0] - 100) * en * bo, 100 + (p.sq[1] - 100) * en * bo];
        q.s += mods.lean || 0;
        q.h += mods.tilt || 0;
        q.m = Math.max(-100, Math.min(100, q.m + (mods.mood || 0)));
        if (p.hg) { q.hg = p.hg.slice(0); }
        keys.push([an.keys[i][0], q]);
    }
    var r = SR.clone(an);
    r.keys = keys;
    if (r.travel) { r.travel.factor = (r.travel.factor || 1) * (en * st > 0 ? en * st : 0.01); }
    return r;
};

// Sorted flat list of every animation (+ custom list)
SR.allAnims = function (custom) {
    var out = [], i, j;
    for (i = 0; i < SR.ANIM_CATS.length; i++) { for (j = 0; j < SR.ANIM_CATS[i].anims.length; j++) { out.push(SR.ANIM_CATS[i].anims[j]); } }
    if (custom) { for (i = 0; i < custom.length; i++) { out.push(custom[i]); } }
    return out;
};

// Transition curves (mirrors the expression code in rig.js; used for tests/preview)
SR.TRANSITIONS = ["Keyframes (AE easing)", "Smooth", "Snappy", "Overshoot", "Bouncy", "Elastic", "Anticipate", "Anticipate + Overshoot"];
SR.EASE_SRC = 'function ez(u,st,s,f){\n' +
    'if(u<=0){return 0;}if(u>=1){return 1;}\n' +
    'if(st==1){return 0.5-0.5*Math.cos(Math.PI*u);}\n' +
    'if(st==2){var p=2+7*s;return u<0.5?0.5*Math.pow(2*u,p):1-0.5*Math.pow(2-2*u,p);}\n' +
    'if(st==3){var cb=0.5+3*s,x=u-1;return 1+(cb+1)*x*x*x+cb*x*x;}\n' +
    'if(st==4){var n=7.5625,d=2.75,y=u,b;if(y<1/d){b=n*y*y;}else if(y<2/d){y-=1.5/d;b=n*y*y+0.75;}else if(y<2.5/d){y-=2.25/d;b=n*y*y+0.9375;}else{y-=2.625/d;b=n*y*y+0.984375;}var q=1-(1-u)*(1-u);var k=0.3+0.7*s;return q+(b-q)*k;}\n' +
    'if(st==5){var dm=2.5+6*(1-s),fq=Math.max(0.5,f);var am=0.2+0.8*s;var e=1-Math.exp(-dm*u)*((1-am)+am*Math.cos(2*Math.PI*fq*u));var w=u<0.85?0:(u-0.85)/0.15;w=w*w*(3-2*w);return e*(1-w)+w;}\n' +
    'if(st==6){var ca=0.5+3*s;return (ca+1)*u*u*u-ca*u*u;}\n' +
    'if(st==7){var c2=(0.5+3*s)*1.525;return u<0.5?(Math.pow(2*u,2)*((c2+1)*2*u-c2))/2:(Math.pow(2*u-2,2)*((c2+1)*(2*u-2)+c2)+2)/2;}\n' +
    'return u;}\n';
SR.ease = (function () { var ez; eval(SR.EASE_SRC); return ez; })();

// ------------------------------------------------------- build features -----
// Which optional parts/code a character needs. Read from CTRL effect values
// (get(name) -> value or undefined), so the rig only contains what is used.
SR.featuresFromFx = function (get, P) {
    var A = (P && P.acc) || {};
    function g(n, d) { var v = get(n); return (v === undefined || v === null) ? d : v; }
    return {
        hand: Math.round(g("Hand Style", 0)), foot: Math.round(g("Foot Style", 0)),
        torso: g("Body Style", 0) > 0.02, face: g("Show Face", 1) > 0.5,
        dress: g("Dress", A.dress ? 1 : 0) > 0.5, cane: g("Cane", A.cane ? 1 : 0) > 0.5,
        hair: g("Hair", A.hair ? 1 : 0) > 0.5, tuft: g("Hair Tuft", A.tuft ? 1 : 0) > 0.5,
        glasses: g("Glasses", A.glasses ? 1 : 0) > 0.5, mustache: g("Mustache", A.mustache ? 1 : 0) > 0.5,
        trans: g("Transition Style", 0) >= 0.5, path: g("Path Follow", 0) > 0.5,
        tilt: Math.abs(g("Path Tilt", 0)) > 0.001, autoFace: g("Path Auto Face", 1) > 0.5,
        ctrlSize: g("Control Size", 26), ctrlOp: g("Control Opacity", 100),
        joints: g("Show Joints", 1) > 0.5, bones: g("Show Bones", 0) > 0.5, ik: g("Show IK Controls", 1) > 0.5,
        // baked into hands/feet (static shapes are much lighter than expressions)
        lw: g("Line Width", P ? P.stroke : 8), lineColor: g("Line Color", [0.08, 0.08, 0.08, 1]), handFill: g("Hand Fill", [1, 1, 1, 1]),
        shoeColor: g("Shoe Color", [0.08, 0.08, 0.08, 1]), headFill: g("Head Fill", [1, 1, 1, 1]),
        handSize: g("Hand Size", 100), footSize: g("Foot Size", 100)
    };
};
// Effects whose change alters the rig's structure (panel re-syncs after these)
SR.STRUCT_FX = ["Hand Style", "Foot Style", "Body Style", "Show Face", "Dress", "Cane", "Hair", "Hair Tuft", "Glasses", "Mustache",
    "Transition Style", "Path Follow", "Path Tilt", "Path Auto Face", "Control Size", "Control Opacity", "Show Joints", "Show Bones", "Show IK Controls",
    "Line Width", "Line Color", "Hand Fill", "Hand Size", "Shoe Color", "Head Fill", "Foot Size"];
SR.isStructFx = function (n) { for (var i = 0; i < SR.STRUCT_FX.length; i++) { if (SR.STRUCT_FX[i] === n) { return true; } } return false; };
// Layers that exist only when their feature is on (sync may add/remove them)
SR.OPTIONAL_LAYERS = ["Cane", "Palm L", "Palm R", "Shoe L", "Shoe R", "Dress", "Torso", "Face"];

// deterministic serializer + hash (to detect when a layer's contents must be rebuilt)
SR.ser = function (o) {
    var t = typeof o, i, k, r;
    if (o === null || o === undefined) { return "null"; }
    if (t === "number" || t === "boolean") { return String(o); }
    if (t === "string") { return '"' + o.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"'; }
    if (o instanceof Array) { r = []; for (i = 0; i < o.length; i++) { r.push(SR.ser(o[i])); } return "[" + r.join(",") + "]"; }
    r = [];
    for (k in o) { if (o.hasOwnProperty(k)) { r.push(k + ":" + SR.ser(o[k])); } }
    return "{" + r.join(",") + "}";
};
SR.hash = function (s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) { h = ((h * 33) ^ s.charCodeAt(i)) % 2147483647; }
    return String(h);
};

// Key reduction for recordings: keep only samples that linear interpolation
// can't reproduce within tol. vecs: array of number arrays (one per sample).
SR.reduceSamples = function (times, vecs, tol, mustKeep) {
    var keep = [0], a = 0, n = times.length, b, j, d, u, ok;
    while (a < n - 1) {
        b = a + 2;
        while (b < n) {
            ok = !(mustKeep && mustKeep[b - 1]);
            for (j = a + 1; j < b && ok; j++) {
                u = (times[j] - times[a]) / (times[b] - times[a]);
                for (d = 0; d < vecs[a].length; d++) {
                    if (Math.abs(vecs[a][d] + (vecs[b][d] - vecs[a][d]) * u - vecs[j][d]) > tol) { ok = false; break; }
                }
            }
            if (!ok) { break; }
            b++;
        }
        a = b - 1;
        keep.push(a);
    }
    return keep;
};
