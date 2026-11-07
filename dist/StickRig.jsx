// StickRig 1.3.0 — stick figure rigging & animation toolkit for After Effects
// Install: copy to <After Effects>/Scripts/ScriptUI Panels/ and restart AE,
// then open it from the Window menu. Or run it via File > Scripts > Run Script File.
// Built from src/ by tools/build.js — edit the sources, not this file.
(function (STICKRIG_THIS) {
// ---- core.js ----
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

// ---- rig.js ----
// ============================================================================
// StickRig rig spec: pure description of every layer, parent, transform,
// effect and expression of a character. ae.jsx instantiates it in After
// Effects; tools/aemock.js evaluates it for tests. ES3 only.
// ============================================================================
SR.LIMBS = {
    armR: { u: "Arm R1", lo: "Arm R2", e: "Hand R", g: "IK Hand R", w: "IK Arm R", fl: "IK Flip Arm R", sg: 1 },
    armL: { u: "Arm L1", lo: "Arm L2", e: "Hand L", g: "IK Hand L", w: "IK Arm L", fl: "IK Flip Arm L", sg: 1 },
    legR: { u: "Leg R1", lo: "Leg R2", e: "Foot R", g: "IK Foot R", w: "IK Leg R", fl: "IK Flip Leg R", sg: -1 },
    legL: { u: "Leg L1", lo: "Leg L2", e: "Foot L", g: "IK Foot L", w: "IK Leg L", fl: "IK Flip Leg L", sg: -1 }
};

// Style menus (index = slider value on CTRL)
SR.HAND_STYLES = ["None (line end)", "Dot", "Cartoon Glove", "Solid Hand"];
SR.HAND_POSES = ["Relaxed (Mitten)", "Open Hand", "Fist", "Point", "Thumbs Up", "Peace", "Grab"];
SR.FOOT_STYLES = ["Line", "Oval Shoe", "Sneaker", "Boot", "Bare Foot", "High Heel", "None"];
SR.BODY_STYLES = ["Stick", "Bean", "Box", "Muscular"];

// ---------------------------------------------------------- geometry -------
// Smooth closed/open outline from points; a point with a 3rd item "s" is sharp.
SR.smooth = function (pts, closed, scale) {
    var n = pts.length, v = [], ii = [], oo = [], k, pv, nx, t, sharp;
    for (k = 0; k < n; k++) {
        v.push([pts[k][0] * scale, pts[k][1] * scale]);
        sharp = pts[k][2] === "s" || (!closed && (k === 0 || k === n - 1));
        if (sharp) { ii.push([0, 0]); oo.push([0, 0]); continue; }
        pv = pts[(k - 1 + n) % n]; nx = pts[(k + 1) % n];
        t = [(nx[0] - pv[0]) * scale / 6, (nx[1] - pv[1]) * scale / 6];
        ii.push([-t[0], -t[1]]); oo.push(t);
    }
    return { v: v, i: ii, o: oo, closed: closed };
};
function srScalePts(list, s) {
    var r = [], i;
    for (i = 0; i < list.length; i++) { r.push([list[i][0] * s, list[i][1] * s]); }
    return r;
}

// Hand gestures in hand units: wrist at 0,0, fingers toward +y, thumb on +x.
SR.HAND_GEO = [
    { palm: [[0.66, 0.78], [0, 0.45]], fingers: [[[0.2, 0.32], [0.42, 0.44]]] },
    { palm: [[0.62, 0.56], [0, 0.34]], fingers: [[[-0.2, 0.45], [-0.38, 0.95]], [[-0.07, 0.5], [-0.12, 1.06]], [[0.07, 0.5], [0.1, 1.06]], [[0.18, 0.45], [0.32, 0.95]], [[0.2, 0.26], [0.56, 0.3]]] },
    { palm: [[0.66, 0.62], [0, 0.42]], fingers: [[[0.24, 0.3], [0.04, 0.5]]], creases: [[[-0.24, 0.56], [0.06, 0.56]], [[-0.22, 0.66], [0.04, 0.66]]] },
    { palm: [[0.66, 0.62], [0, 0.42]], fingers: [[[-0.14, 0.6], [-0.16, 1.28]], [[0.24, 0.3], [0.04, 0.5]]] },
    { palm: [[0.66, 0.62], [0, 0.42]], fingers: [[[0.22, 0.34], [0.66, 0.28]]], creases: [[[-0.24, 0.56], [0.06, 0.56]], [[-0.22, 0.66], [0.04, 0.66]]] },
    { palm: [[0.66, 0.62], [0, 0.42]], fingers: [[[-0.15, 0.6], [-0.3, 1.22]], [[0.02, 0.62], [0.1, 1.24]], [[0.24, 0.3], [0.06, 0.5]]] },
    { palm: [[0.62, 0.56], [0, 0.34]], fingers: [[[-0.2, 0.45], [-0.34, 0.82], [-0.16, 1.0]], [[-0.04, 0.5], [-0.08, 0.92], [0.08, 1.06]], [[0.12, 0.48], [0.22, 0.86], [0.34, 0.92]], [[0.22, 0.24], [0.52, 0.36], [0.5, 0.56]]] }
];
// Feet in foot units: ankle at 0,0, toe toward +x, ground toward +y.
SR.FOOT_GEO = [
    null,
    { ellipse: [[1.3, 0.56], [0.4, 0.06]] },
    { outline: [[-0.25, -0.12], [-0.32, 0.22, "s"], [1.05, 0.24, "s"], [1.12, 0.05], [0.86, -0.15], [0.36, -0.26], [0.04, -0.32]], lines: [[[-0.32, 0.12], [1.08, 0.14]], [[0.3, -0.18], [0.5, -0.06]]] },
    { outline: [[-0.24, -0.8, "s"], [-0.3, 0.24, "s"], [0.98, 0.24, "s"], [1.04, 0.02], [0.78, -0.18], [0.26, -0.26], [0.22, -0.8, "s"]], lines: [[[-0.3, 0.12], [1.0, 0.12]]] },
    { outline: [[-0.16, -0.18], [-0.22, 0.14], [0.2, 0.22], [0.7, 0.22], [0.98, 0.14], [1.04, 0.0], [0.94, -0.07], [0.82, -0.02], [0.76, -0.12], [0.6, -0.1], [0.3, -0.18]], skin: true },
    { outline: [[-0.22, -0.12], [-0.24, 0.06], [-0.2, 0.36, "s"], [-0.1, 0.36, "s"], [-0.05, 0.1], [0.66, 0.24, "s"], [1.02, 0.22], [0.98, 0.06], [0.32, -0.14]] }
];

SR.spec = function (N, P, look) {
    look = look || {};
    var layers = [];
    var withFace = look.face !== false;
    function nm(s) { return N + " | " + s; }
    function lref(s) { return 'thisComp.layer("' + nm(s) + '")'; }
    var HDR = 'var c=' + lref("CTRL") + ';\n';
    var SC = 'var sc=length(sub(c.toComp([0,100]),c.toComp([0,0])))/100;\n';
    // mirrored when CTRL has negative determinant (Face Left)
    var DIR = 'var o0=c.toComp([0,0]),ax=sub(c.toComp([1,0]),o0),ay=sub(c.toComp([0,1]),o0);var dir=(ax[0]*ay[1]-ax[1]*ay[0])<0?-1:1;\n';
    var BOIL = 'var bo=c.effect("Line Boil")(1)*sc;\n' +
        'function J(p,i){if(bo<=0){return p;}seedRandom(Math.floor(time*8)*17+i,true);return add(p,[random(-bo,bo),random(-bo,bo)]);}\n';
    var COL = HDR + 'c.effect("Line Color")(1)';
    var WIDTH = HDR + SC + 'c.effect("Line Width")(1)*sc';
    // shared limb builder: bowed segments, rubber-hose joints, optional dense
    // resampling with wobble. Points are in layer space.
    var LIMB = 'function chain(Jt,cv,hose,dense,wob,wf,ph){\n' +
        'var pts=[],ins=[],outs=[],i,j,n=Jt.length,bw=cv[0];\n' +
        'var ch=sub(Jt[n-1],Jt[0]),cl=length(ch),nn=cl>0.001?[-ch[1]/cl,ch[0]/cl]:[0,0];\n' +
        'var hs=Math.max(hose,Math.min(1,Math.abs(bw)*2.5));\n' +
        'var Q=[];for(i=0;i<n;i++){Q.push(add(Jt[i],mul(nn,bw*cl*0.5*Math.sin(Math.PI*i/(n-1)))));}\n' +
        'for(i=0;i<n;i++){\n' +
        ' var tin=[0,0],tout=[0,0];\n' +
        ' if(i>0&&i<n-1&&hs>0){tout=mul(sub(Q[i+1],Q[i-1]),0.3*hs/(n-1)*2);tin=mul(tout,-1);}\n' +
        ' pts.push(Q[i]);ins.push(tin);outs.push(tout);\n' +
        '}\n' +
        'if(wob>0&&dense<2){dense=6;}\n' +
        'if(dense<2){return {p:pts,i:ins,o:outs};}\n' +
        'function bz(p0,c0,c1,p1,t){var u=1-t;return add(add(mul(p0,u*u*u),mul(c0,3*u*u*t)),add(mul(c1,3*u*t*t),mul(p1,t*t*t)));}\n' +
        'var dp=[];for(i=0;i<pts.length-1;i++){for(j=0;j<dense;j++){dp.push(bz(pts[i],add(pts[i],outs[i]),add(pts[i+1],ins[i+1]),pts[i+1],j/dense));}}\n' +
        'dp.push(pts[pts.length-1]);\n' +
        'if(wob>0){var q=[dp[0]];for(i=1;i<dp.length-1;i++){var tg=normalize(sub(dp[i+1],dp[i-1]));var s=Math.sin(i/(dp.length-1)*Math.PI*2*wf-time*6+ph);q.push(add(dp[i],mul([-tg[1],tg[0]],wob*s)));}q.push(dp[dp.length-1]);dp=q;}\n' +
        'var zz=[];for(i=0;i<dp.length;i++){zz.push([0,0]);}\n' +
        'return {p:dp,i:zz,o:zz};}\n' +
        'function mk(r){return createPath(r.p,r.i,r.o,false);}\n';
    var LOOKVARS = 'var hose=c.effect("Rubber Hose")(1)/100,dense=Math.round(c.effect("Line Detail")(1)),wob=c.effect("Wobble")(1)*sc,wf=Math.max(0.1,c.effect("Wobble Waves")(1));\n' +
        'var arc=c.effect("Body Arc")(1)/100;\n';

    // ---- CTRL effects (state). Structure is derived from their values.
    var A = P.acc || {};
    var loopFx = wrap("thisLayer", 0) + 'fk;';
    var effects = [
        // behaviour
        { type: "checkbox", name: "Face Left", val: look.faceLeft ? 1 : 0 },
        { type: "checkbox", name: "Loop Cycle", val: 0 },
        { type: "slider", name: "Travel Speed", val: 0 },
        { type: "checkbox", name: "Path Follow", val: 0 },
        { type: "layer", name: "Path Layer" },
        { type: "slider", name: "Path Progress", val: 0 },
        { type: "slider", name: "Path Distance", val: 0 },
        { type: "slider", name: "Path Offset", val: 0 },
        { type: "checkbox", name: "Path Loop", val: 0 },
        { type: "checkbox", name: "Path Auto Face", val: 1 },
        { type: "slider", name: "Path Tilt", val: 0 },
        // controls display
        { type: "slider", name: "Control Size", val: 26 },
        { type: "slider", name: "Control Opacity", val: 100 },
        { type: "checkbox", name: "Show Joints", val: 1 },
        { type: "checkbox", name: "Show Bones", val: 0 },
        { type: "checkbox", name: "Show IK Controls", val: 1 },
        // line & colors
        { type: "slider", name: "Line Width", val: look.stroke || P.stroke },
        { type: "color", name: "Line Color", val: look.lineColor || [0.08, 0.08, 0.08, 1] },
        { type: "color", name: "Head Fill", val: look.headFill || [1, 1, 1, 1] },
        { type: "color", name: "Body Fill", val: look.bodyFill || [1, 1, 1, 1] },
        { type: "color", name: "Hand Fill", val: [1, 1, 1, 1] },
        { type: "color", name: "Shoe Color", val: look.shoeColor || [0.08, 0.08, 0.08, 1] },
        { type: "color", name: "Hair Color", val: look.hairColor || [0.18, 0.12, 0.08, 1] },
        { type: "color", name: "Dress Color", val: look.dressColor || [0.85, 0.25, 0.35, 1] },
        // shape & stroke quality
        { type: "slider", name: "Body Style", val: look.bodyStyle || 0 },
        { type: "slider", name: "Body Width", val: 100 },
        { type: "slider", name: "Rubber Hose", val: look.hose || 0 },
        { type: "slider", name: "Spine Curve", val: 0 },
        { type: "slider", name: "Arm Curve", val: 0 },
        { type: "slider", name: "Leg Curve", val: 0 },
        { type: "slider", name: "Body Arc", val: 0 },
        { type: "slider", name: "Squash Stretch", val: 0 },
        { type: "slider", name: "Arm Width", val: 100 },
        { type: "slider", name: "Leg Width", val: 100 },
        { type: "slider", name: "Spine Width", val: 100 },
        { type: "slider", name: "Line Detail", val: 0 },
        { type: "slider", name: "Wobble", val: 0 },
        { type: "slider", name: "Wobble Waves", val: 1.5 },
        { type: "slider", name: "Line Boil", val: 0 },
        // head
        { type: "slider", name: "Head Size", val: 100 },
        { type: "slider", name: "Head Width", val: look.headW || P.headW },
        { type: "slider", name: "Head Roundness", val: (look.round !== undefined) ? look.round : P.round },
        // hands & feet
        { type: "slider", name: "Hand Style", val: look.handStyle || 0 },
        { type: "slider", name: "Hand Pose R", val: 0, expr: loopFx },
        { type: "slider", name: "Hand Pose L", val: 0, expr: loopFx },
        { type: "slider", name: "Hand Size", val: 100 },
        { type: "slider", name: "Foot Style", val: look.footStyle || 0 },
        { type: "slider", name: "Foot Size", val: 100 },
        // face
        { type: "slider", name: "Head Turn", val: 0, expr: loopFx },
        { type: "slider", name: "Mood", val: 25, expr: loopFx },
        { type: "slider", name: "Mouth Open", val: 0, expr: loopFx },
        { type: "slider", name: "Brow", val: 0, expr: loopFx },
        { type: "slider", name: "Eyelids", val: 0, expr: loopFx },
        { type: "checkbox", name: "Auto Blink", val: 1 },
        { type: "checkbox", name: "Show Face", val: withFace ? 1 : 0 },
        { type: "checkbox", name: "Face Follows Turn", val: 1 },
        { type: "slider", name: "Hunch", val: P.hunch || 0 },
        // accessories
        { type: "checkbox", name: "Show Brows", val: A.brows ? 1 : 0 },
        { type: "checkbox", name: "Hair", val: A.hair ? 1 : 0 },
        { type: "checkbox", name: "Hair Tuft", val: A.tuft ? 1 : 0 },
        { type: "checkbox", name: "Glasses", val: A.glasses ? 1 : 0 },
        { type: "checkbox", name: "Mustache", val: A.mustache ? 1 : 0 },
        { type: "checkbox", name: "Dress", val: A.dress ? 1 : 0 },
        { type: "checkbox", name: "Cane", val: A.cane ? 1 : 0 },
        // IK
        { type: "slider", name: "IK Arm R", val: 0 },
        { type: "slider", name: "IK Arm L", val: 0 },
        { type: "slider", name: "IK Leg R", val: 0 },
        { type: "slider", name: "IK Leg L", val: 0 },
        { type: "checkbox", name: "IK Flip Arm R", val: 0 },
        { type: "checkbox", name: "IK Flip Arm L", val: 0 },
        { type: "checkbox", name: "IK Flip Leg R", val: 0 },
        { type: "checkbox", name: "IK Flip Leg L", val: 0 },
        // motion style
        { type: "slider", name: "Transition Style", val: 0 },
        { type: "slider", name: "Transition Strength", val: 50 },
        { type: "slider", name: "Transition Bounces", val: 2 },
        { type: "slider", name: "Trans Body %", val: 100 },
        { type: "slider", name: "Trans Arms %", val: 100 },
        { type: "slider", name: "Trans Legs %", val: 100 },
        { type: "slider", name: "Trans Head %", val: 100 },
        { type: "slider", name: "Overlap", val: 0 },
        { type: "slider", name: "Posterize FPS", val: 0 }
    ];
    var F = look.F;
    if (!F) {
        var init = {};
        for (var ei0 = 0; ei0 < effects.length; ei0++) { init[effects[ei0].name] = effects[ei0].val; }
        F = SR.featuresFromFx(function (n) { return init[n]; }, P);
    }

    // FK value with loop-cycle wrap, overlap delay, posterize time and the
    // transition engine (styled easing between keys, per body-part group).
    function wrap(ref, level, grp) {
        return 'var fps=' + ref + '.effect("Posterize FPS")(1);\n' +
            'var lp=' + ref + '.effect("Loop Cycle")(1)==1;\n' +
            'var tt=time-' + ref + '.effect("Overlap")(1)*thisComp.frameDuration*' + level + ';\n' +
            'if(fps>0){tt=Math.floor(tt*fps+0.0001)/fps;}\n' +
            'var fk=value;\n' +
            'if(numKeys>0){\n' +
            ' if(lp&&numKeys>1){var k1=key(1).time,kn=key(numKeys).time,du=kn-k1;\n' +
            '  if(du>0){if(tt>kn){tt=k1+((tt-k1)%du);}else if(tt<k1){tt=kn-((k1-tt)%du);}}}\n' +
            ' fk=valueAtTime(tt);\n' +
            (grp && F.trans ? TRANS(ref, grp) : '') +
            '}\n';
    }
    function TRANS(ref, grp) {
        return ' var tst=Math.round(' + ref + '.effect("Transition Style")(1)),tgp=' + ref + '.effect("Trans ' + grp + ' %")(1)/100;\n' +
            ' if(tst>=1&&tgp>0&&numKeys>1&&tt>key(1).time&&tt<key(numKeys).time){\n' +
            '  var nk=nearestKey(tt),ki=nk.index;if(nk.time>tt){ki--;}\n' +
            '  if(ki>=1&&ki<numKeys){\n' +
            '  var ka=key(ki),kb=key(ki+1),uu=(tt-ka.time)/Math.max(0.0001,kb.time-ka.time);\n' +
            '  var tsg=Math.max(0,Math.min(1,' + ref + '.effect("Transition Strength")(1)/100*tgp));\n' +
            '  ' + SR.EASE_SRC.replace(/\n/g, '\n  ') +
            '  var ee=ez(uu,tst,tsg,' + ref + '.effect("Transition Bounces")(1));\n' +
            '  var va=ka.value,vb=kb.value;\n' +
            '  if(typeof va=="number"){fk=va+(vb-va)*ee;}else{fk=[];for(var q=0;q<va.length;q++){fk.push(va[q]+(vb[q]-va[q])*ee);}}\n' +
            '  }\n' +
            ' }\n';
    }
    function fkExpr(level, tail, grp) { return HDR + wrap("c", level, grp) + (tail ? tail : 'fk;'); }
    function ikExpr(lim, isUpper, level, grp) {
        return HDR + wrap("c", level, grp) +
            'var w=c.effect("' + lim.w + '")(1)/100;\n' +
            'if(w>0){\n' +
            'var U=' + lref(lim.u) + ',O=' + lref(lim.lo) + ',E=' + lref(lim.e) + ',G=' + lref(lim.g) + ';\n' +
            'var L1=length(O.transform.position),L2=length(E.transform.position);\n' +
            'var A=U.transform.position;\n' +
            'var T=U.parent.fromComp(G.toComp(G.transform.anchorPoint));\n' +
            'var d=sub(T,A),D=Math.max(0.001,Math.min(length(d),L1+L2-0.001));\n' +
            'var cs=(L1*L1+D*D-L2*L2)/(2*L1*D);cs=Math.max(-1,Math.min(1,cs));\n' +
            'var sg=' + lim.sg + '*(c.effect("' + lim.fl + '")(1)==1?-1:1);\n' +
            'var u=Math.atan2(d[1],d[0])+sg*Math.acos(cs);\n' +
            (isUpper ? 'var ik=radiansToDegrees(u)-90;\n'
                : 'var Jt=add(A,[Math.cos(u)*L1,Math.sin(u)*L1]);\nvar ik=radiansToDegrees(Math.atan2(T[1]-Jt[1],T[0]-Jt[0])-u);\n') +
            'while(ik-fk>180){ik-=360;}while(ik-fk<-180){ik+=360;}\n' +
            'fk+(ik-fk)*w;\n}else{fk;}';
    }
    function footExpr(lim) {
        return HDR + wrap("c", 0, "Legs") +
            'var w=c.effect("' + lim.w + '")(1)/100;\n' +
            'if(w>0){\nvar G=' + lref(lim.g) + ';\n' +
            'function ang(L,v){var q=sub(c.fromComp(L.toComp(v)),c.fromComp(L.toComp([0,0])));return radiansToDegrees(Math.atan2(q[1],q[0]));}\n' +
            'var ik=ang(G,[1,0])-(ang(parent,[0,1])-90);\n' +
            'while(ik-fk>180){ik-=360;}while(ik-fk<-180){ik+=360;}\n' +
            'fk+(ik-fk)*w;\n}else{fk;}';
    }

    // ---- bones: invisible shape layers that double as clickable joint controls
    // (icon size/visibility are baked in; the panel re-syncs when you change them)
    var SIDE_COL = { R: [1, 0.55, 0.1, 1], L: [0.2, 0.6, 1, 1], C: [1, 0.85, 0.1, 1] };
    function bone(name, parent, pos, ex, icon) {
        var g = [];
        if (icon && F.joints) {
            var sz = F.ctrlSize * (icon.k || 1);
            g.push({ name: "Joint", opacity: F.ctrlOp, items: [
                icon.square ? { t: "rect", size: [sz, sz], pos: [0, 0], round: 0 } : { t: "ellipse", size: [sz, sz], pos: [0, 0] },
                { t: "stroke", color: SIDE_COL[icon.side || "C"], width: 2.5 }] });
        }
        if (icon && icon.child && F.bones) {
            g.push({ name: "Bone", opacity: F.ctrlOp * 0.6, items: [
                { t: "shape", v: [[0, 0], icon.child], closed: false },
                { t: "stroke", color: SIDE_COL[icon.side || "C"], width: 2 }] });
        }
        layers.push({ name: nm(name), kind: "bone", parent: nm(parent), pos: pos, shy: true, guide: true, label: 0, exprs: ex || {}, groups: g });
    }

    var L = SR.LIMBS;
    bone("Hips", "CTRL", [0, -(P.ul + P.ll)], { position: fkExpr(0, 0, "Body"), rotation: fkExpr(0, 0, "Body"), scale: fkExpr(0, 0, "Body") }, { square: true, k: 1.1, child: [0, -P.spine] });
    bone("Spine", "Hips", [0, 0], { rotation: fkExpr(0, 'fk+c.effect("Hunch")(1);', "Body") }, { k: 0.7, child: [0, -P.spine] });
    bone("Chest", "Spine", [0, -P.spine], {}, null);
    bone("Neck", "Chest", [0, 0], { rotation: fkExpr(1, 0, "Head") }, { k: 0.85, child: [0, -P.neck] });
    bone("Arm R1", "Chest", [0, 0], { rotation: ikExpr(L.armR, true, 1, "Arms") }, { side: "R", k: 0.6, child: [0, P.ua] });
    bone("Arm R2", "Arm R1", [0, P.ua], { rotation: ikExpr(L.armR, false, 2, "Arms") }, { side: "R", k: 0.6, child: [0, P.la] });
    bone("Hand R", "Arm R2", [0, P.la], {}, null);
    bone("Arm L1", "Chest", [0, 0], { rotation: ikExpr(L.armL, true, 1, "Arms") }, { side: "L", k: 0.5, child: [0, P.ua] });
    bone("Arm L2", "Arm L1", [0, P.ua], { rotation: ikExpr(L.armL, false, 2, "Arms") }, { side: "L", k: 0.6, child: [0, P.la] });
    bone("Hand L", "Arm L2", [0, P.la], {}, null);
    bone("Leg R1", "Hips", [0, 0], { rotation: ikExpr(L.legR, true, 0, "Legs") }, { side: "R", k: 0.5, child: [0, P.ul] });
    bone("Leg R2", "Leg R1", [0, P.ul], { rotation: ikExpr(L.legR, false, 0, "Legs") }, { side: "R", k: 0.6, child: [0, P.ll] });
    bone("Foot R", "Leg R2", [0, P.ll], { rotation: footExpr(L.legR) }, { side: "R", k: 0.45, child: [P.foot, 0] });
    bone("Leg L1", "Hips", [0, 0], { rotation: ikExpr(L.legL, true, 0, "Legs") }, { side: "L", k: 0.4, child: [0, P.ul] });
    bone("Leg L2", "Leg L1", [0, P.ul], { rotation: ikExpr(L.legL, false, 0, "Legs") }, { side: "L", k: 0.6, child: [0, P.ll] });
    bone("Foot L", "Leg L2", [0, P.ll], { rotation: footExpr(L.legL) }, { side: "L", k: 0.45, child: [P.foot, 0] });

    // ---- art
    function strokeItem(w) { return { t: "stroke", color: COL, width: w || WIDTH }; }
    function fillItem(colExpr) { return { t: "fill", color: colExpr || COL }; }
    // muscular body style thickens limbs
    function limbWidth(fxName) {
        return HDR + SC + 'var bs=c.effect("Body Style")(1);var mus=1+Math.max(0,Math.min(1,bs-2))*0.7;' +
            'c.effect("Line Width")(1)*sc*mus*c.effect("' + fxName + '")(1)/100';
    }
    function ptRef(layer, local) { return lref(layer) + '.toComp(' + (local || '[0,0]') + ')'; }

    function armArt(side) {
        var sgn = side === "R" ? 1 : -1;
        var path = HDR + SC + BOIL + DIR + LOOKVARS + LIMB +
            'var A=fromComp(J(' + ptRef("Arm " + side + "1") + ',1)),B=fromComp(J(' + ptRef("Arm " + side + "2") + ',2)),E=fromComp(J(' + ptRef("Hand " + side) + ',3));\n' +
            'var cu=c.effect("Arm Curve")(1)/100*' + sgn + '-arc;\n' +
            'mk(chain([A,B,E],[cu*dir,cu*dir],hose,dense,wob,wf,' + (sgn > 0 ? 0 : 2) + '));';
        return {
            name: nm("Arm " + side), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Limb", items: [{ t: "path", expr: path }, strokeItem(limbWidth("Arm Width"))] }]
        };
    }
    function legArt(side) {
        var sgn = side === "R" ? 1 : -1;
        var path = HDR + SC + BOIL + DIR + LOOKVARS + LIMB +
            (F.foot === 0 ? 'var fl=' + P.foot + '*c.effect("Foot Size")(1)/100;\n' : 'var fl=0;\n') +
            'var F=' + lref("Foot " + side) + ';\n' +
            'var A=fromComp(J(' + ptRef("Leg " + side + "1") + ',4)),B=fromComp(J(' + ptRef("Leg " + side + "2") + ',5)),E=fromComp(J(F.toComp([0,0]),6)),T=fromComp(F.toComp([fl,0]));\n' +
            'var cu=c.effect("Leg Curve")(1)/100*' + sgn + '-arc;\n' +
            'var r=chain([A,B,E],[cu*dir,cu*dir],hose,dense,wob,wf,' + (sgn > 0 ? 1 : 3) + ');\n' +
            'if(fl>0){r.p.push(T);r.i.push([0,0]);r.o.push([0,0]);}\n' +
            'mk(r);';
        return {
            name: nm("Leg " + side), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Limb", items: [{ t: "path", expr: path }, strokeItem(limbWidth("Leg Width"))] }]
        };
    }

    var bodyPath = HDR + SC + BOIL + DIR + LOOKVARS + LIMB +
        'var H=fromComp(J(' + ptRef("Hips") + ',7)),C=fromComp(J(' + ptRef("Chest") + ',8)),Nt=fromComp(' + ptRef("Neck", '[0,-' + P.neck + ']') + ');\n' +
        'var cu=(c.effect("Spine Curve")(1)/100+arc)*dir;\n' +
        'mk(chain([H,C,Nt],[cu,0],hose*0.6,dense,wob,wf,4));';

    // torso fill for bean / box / muscular styles (morphs continuously)
    var torsoPath = HDR + SC + DIR +
        'var bs=Math.max(0,Math.min(3,c.effect("Body Style")(1)));\n' +
        'var PR=[[0,0,0,0,0,0,0,0,0],[0.17,0.25,0.3,0.32,0.33,0.32,0.3,0.25,0.17],[0.25,0.27,0.27,0.27,0.27,0.27,0.27,0.27,0.25],[0.16,0.18,0.2,0.24,0.29,0.34,0.38,0.4,0.34]];\n' +
        'var CAP=[[0,0],[0.85,0.7],[0.12,0.12],[0.5,0.45]];\n' +
        'var i0=Math.min(2,Math.floor(bs)),fr=bs-i0;\n' +
        'var H=fromComp(' + ptRef("Hips") + '),C=fromComp(' + ptRef("Chest") + ');\n' +
        'var S=length(sub(C,H)),bw=c.effect("Body Width")(1)/100;\n' +
        'var cu=(c.effect("Spine Curve")(1)/100+c.effect("Body Arc")(1)/100)*dir;\n' +
        'var d=sub(C,H),M=add(mul(add(H,C),0.5),mul([-d[1],d[0]],cu*0.5));\n' +
        'function sp(t){var u=1-t;return add(add(mul(H,u*u),mul(M,2*u*t)),mul(C,t*t));}\n' +
        'function tg(t){return normalize(add(mul(sub(M,H),2*(1-t)),mul(sub(C,M),2*t)));}\n' +
        'var lf=[],rt=[],k;\n' +
        'for(k=0;k<9;k++){var t=k/8,w=(PR[i0][k]+(PR[i0+1][k]-PR[i0][k])*fr)*S*bw;var g=tg(t),n=[-g[1],g[0]],p=sp(t);lf.push(add(p,mul(n,w)));rt.push(sub(p,mul(n,w)));}\n' +
        'var cb=(CAP[i0][0]+(CAP[i0+1][0]-CAP[i0][0])*fr),ct=(CAP[i0][1]+(CAP[i0+1][1]-CAP[i0][1])*fr);\n' +
        'var w0=(PR[i0][0]+(PR[i0+1][0]-PR[i0][0])*fr)*S*bw,w8=(PR[i0][8]+(PR[i0+1][8]-PR[i0][8])*fr)*S*bw;\n' +
        'var bot=sub(sp(0),mul(tg(0),w0*cb)),top=add(sp(1),mul(tg(1),w8*ct));\n' +
        'var pts=[bot].concat(lf,[top],rt.reverse());\n' +
        'createPath(pts,[],[],true);';

    var dressPath = HDR + SC +
        'var H=' + ptRef("Hips") + ',C=' + ptRef("Chest") + ';\n' +
        'var KR=' + ptRef("Leg R2") + ',KL=' + ptRef("Leg L2") + ';\n' +
        'var d=normalize(sub(C,H)),p=[-d[1],d[0]],nd=mul(d,-1);\n' +
        'var T=add(H,mul(sub(C,H),0.72));\n' +
        'var mR=add(H,mul(sub(KR,H),0.9)),mL=add(H,mul(sub(KL,H),0.9));\n' +
        'var sR=dot(sub(mR,H),p),sL=dot(sub(mL,H),p);\n' +
        'var fl=' + (0.16 * P.ul) + '*sc,tw=' + (0.07 * P.spine) + '*sc;\n' +
        'var lo=Math.min(sR,sL)-fl,hi=Math.max(sR,sL)+fl;\n' +
        'var hd=Math.max((dot(sub(mR,H),nd)+dot(sub(mL,H),nd))/2,' + (0.4 * P.ul) + '*sc);\n' +
        'var Hc=add(H,mul(nd,hd));\n' +
        'var pts=[add(T,mul(p,-tw)),add(T,mul(p,tw)),add(Hc,mul(p,hi)),add(Hc,mul(p,lo))];\n' +
        'for(var i=0;i<4;i++){pts[i]=fromComp(pts[i]);}\n' +
        'createPath(pts,[],[],true);';

    var canePath = HDR + SC +
        'var h=' + ptRef("Hand R") + ',g=c.toComp([0,0]);\n' +
        'var dir=(c.toComp([1,0])[0]<g[0])?-1:1;\n' +
        'createPath([fromComp(add(h,[dir*14*sc,4*sc])),fromComp(add(h,[dir*8*sc,-9*sc])),fromComp(h),fromComp([h[0],g[1]])],[],[],false);';

    // ---- hands (parented to the hand bones; one group per gesture)
    var HU = P.headR * 0.8; // hand unit (px)
    function palmArt(side) {
        var groups = [], gi, G, f, fw = 0.2 * HU;
        var HWD = F.lw / (F.handSize / 100), LC = F.lineColor;
        var fillC = F.hand >= 3 ? F.lineColor : F.handFill;
        if (F.hand === 1) {
            groups.push({ name: "Dot", items: [{ t: "ellipse", size: [0.75 * HU, 0.75 * HU], pos: [0, 0.2 * HU] }, { t: "fill", color: LC }] });
        } else {
            for (gi = 0; gi < SR.HAND_GEO.length; gi++) {
                G = SR.HAND_GEO[gi];
                var sub = [];
                if (G.creases && F.hand === 2) {
                    var cit = [];
                    for (f = 0; f < G.creases.length; f++) { cit.push({ t: "shape", v: srScalePts(G.creases[f], HU), closed: false }); }
                    cit.push({ t: "stroke", color: LC, width: HWD * 0.5 });
                    sub.push({ t: "group", name: "Creases", items: cit });
                }
                sub.push({ t: "group", name: "Palm", items: [
                    { t: "ellipse", size: [G.palm[0][0] * HU, G.palm[0][1] * HU], pos: [G.palm[1][0] * HU, G.palm[1][1] * HU] },
                    { t: "stroke", color: LC, width: HWD }, { t: "fill", color: fillC }] });
                var fi = [], fo = [];
                for (f = 0; f < G.fingers.length; f++) {
                    fi.push({ t: "shape", v: srScalePts(G.fingers[f], HU), closed: false });
                    fo.push({ t: "shape", v: srScalePts(G.fingers[f], HU), closed: false });
                }
                // finger tubes: a fill-coloured stroke over a wider outline stroke
                sub.push({ t: "group", name: "Finger Fill", items: fi.concat([{ t: "stroke", color: fillC, width: fw }]) });
                sub.push({ t: "group", name: "Fingers", items: fo.concat([{ t: "stroke", color: LC, width: HWD * 2 + fw }]) });
                groups.push({ name: SR.HAND_POSES[gi], opacity: HDR + 'Math.round(c.effect("Hand Pose ' + side + '")(1))==' + gi + '?100:0', items: sub });
            }
        }
        return {
            name: nm("Palm " + side), kind: "shape", parent: nm("Hand " + side), pos: [0, 0], locked: true, shy: true,
            exprs: { scale: HDR + 'var s=c.effect("Hand Size")(1).value;[' + (side === "L" ? '-s' : 's') + ',s]' },
            groups: groups
        };
    }

    // ---- feet (parented to foot bones; sole kept toward the ground)
    var FU = P.foot * 1.7;
    function shoeArt(side) {
        var groups = [], G = SR.FOOT_GEO[F.foot], sw = F.lw / (F.footSize / 100);
        var items = [];
        if (G.lines) {
            var li = [];
            for (var j = 0; j < G.lines.length; j++) { li.push({ t: "shape", v: srScalePts(G.lines[j], FU), closed: false }); }
            li.push({ t: "stroke", color: F.headFill, width: sw * 0.5 });
            groups.push({ name: "Detail", items: li });
        }
        if (G.ellipse) { items.push({ t: "ellipse", size: [G.ellipse[0][0] * FU, G.ellipse[0][1] * FU], pos: [G.ellipse[1][0] * FU, G.ellipse[1][1] * FU] }); }
        if (G.outline) { var sm = SR.smooth(G.outline, true, FU); items.push({ t: "shape", v: sm.v, i: sm.i, o: sm.o, closed: true }); }
        items.push({ t: "stroke", color: F.lineColor, width: sw });
        items.push({ t: "fill", color: G.skin ? F.headFill : F.shoeColor });
        groups.push({ name: SR.FOOT_STYLES[F.foot], items: items });
        return {
            name: nm("Shoe " + side), kind: "shape", parent: nm("Foot " + side), pos: [0, 0], locked: true, shy: true,
            exprs: { scale: HDR + 'var s=c.effect("Foot Size")(1).value;var a=c.fromComp(parent.toComp([0,1])),b=c.fromComp(parent.toComp([0,0]));[s,(a[1]-b[1])<-0.0001?-s:s]' },
            groups: groups
        };
    }

    // ---- head (child of Neck, drawn in head space; scales with Head Size)
    var R = P.headR;
    var HV = HDR + 'var R=' + R + ';var w=c.effect("Head Width")(1)/100;var tn=c.effect("Head Turn")(1)/100;' +
        'var sp=0.34*R*w*(1-Math.abs(tn)*0.4);var cx=tn*R*w*0.42;\n';
    var HW = HDR + 'c.effect("Line Width")(1)/(c.effect("Head Size")(1)/100)';
    var HW2 = HDR + '0.6*c.effect("Line Width")(1)/(c.effect("Head Size")(1)/100)';
    function eyePos(sgn) { return HV + '[(' + sgn + ')*sp+cx,-0.08*R]'; }
    var eyeSize = HV + 'var e=c.effect("Eyelids")(1);\n' +
        'if(c.effect("Auto Blink")(1)==1){var bt=(time+1.3)%3.6;if(bt<0.1){e=100;}}\n' +
        'e=Math.max(0,Math.min(100,e));[0.17*R,Math.max(0.03*R,0.26*R*(1-e/100))]';
    function browPath(sgn) {
        return HV + 'var br=c.effect("Brow")(1)/100,md=c.effect("Mood")(1)/100;\n' +
            'var sg=' + sgn + ';var ex=sg*sp+cx,y=-0.4*R-Math.max(0,br)*0.12*R;\n' +
            'var ang=Math.max(0,-br)*0.14*R,sad=Math.max(0,-md)*0.1*R;\n' +
            'createPath([[ex+sg*0.14*R,y],[ex-sg*0.14*R,y+ang-sad]],[],[],false);';
    }
    var browOp = HDR + 'var br=c.effect("Brow")(1),md=c.effect("Mood")(1);(c.effect("Show Brows")(1)==1||Math.abs(br)>5||md<-30)?100:0';
    var mouthPath = HV + 'var m=c.effect("Mood")(1)/100;var mw=0.28*R*w*(1-Math.abs(tn)*0.3);var y=0.38*R;var k=m*0.3*R;\n' +
        'createPath([[cx-mw,y-k*0.3],[cx+mw,y-k*0.3]],[[0,0],[-mw*0.6,k]],[[mw*0.6,k],[0,0]],false);';
    var mouthOp = HDR + 'c.effect("Mouth Open")(1)<15?100:0';
    var openSize = HV + 'var o=Math.min(100,c.effect("Mouth Open")(1))/100;var mw=0.28*R*w*(1-Math.abs(tn)*0.3);[mw*1.3,0.5*R*o]';
    var openPos = HV + 'var m=c.effect("Mood")(1)/100;[cx,0.4*R+m*0.04*R]';
    var openOp = HDR + 'c.effect("Mouth Open")(1)>=15?100:0';
    var stachePath = HV + 'var y=0.24*R;var mw=0.32*R*w*(1-Math.abs(tn)*0.3);\n' +
        'createPath([[cx-mw,y+0.08*R],[cx,y-0.07*R],[cx+mw,y+0.08*R],[cx,y+0.05*R]],[[0,0],[-mw*0.5,0],[0,0],[mw*0.45,0]],[[0,0],[mw*0.5,0],[0,0],[-mw*0.45,0]],true);';
    var bridgePath = HV + 'var gx=0.21*R;createPath([[-sp+cx+gx,-0.1*R],[sp+cx-gx,-0.1*R]],[],[],false);';
    var headSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2*' + R + '*w,2*' + R + ']';
    var headRound = HDR + 'var w=c.effect("Head Width")(1)/100;' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var hairSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2.36*' + R + '*w,2.5*' + R + ']';
    var hairRound = HDR + 'var w=c.effect("Head Width")(1)/100;1.2*' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var tuftPath = 'var R=' + R + ';createPath([[-0.05*R,-0.98*R],[0.08*R,-1.38*R],[0.36*R,-1.26*R]],[[0,0],[-0.1*R,0.1*R],[0,0]],[[0.05*R,-0.2*R],[0.1*R,-0.12*R],[0,0]],false);';

    var faceGroups = [];
    if (F.glasses) { faceGroups.push({ name: "Glasses", items: [
            { t: "ellipse", size: 'var R=' + R + ';[0.44*R,0.4*R]', pos: eyePos(-1) },
            { t: "ellipse", size: 'var R=' + R + ';[0.44*R,0.4*R]', pos: eyePos(1) },
            { t: "path", expr: bridgePath },
            { t: "stroke", color: COL, width: HW2 }] }); }
    if (F.mustache) { faceGroups.push({ name: "Mustache", items: [{ t: "path", expr: stachePath }, fillItem()] }); }
    faceGroups = faceGroups.concat([
        { name: "Brows", opacity: browOp, items: [
            { t: "path", expr: browPath(-1) }, { t: "path", expr: browPath(1) },
            { t: "stroke", color: COL, width: HW2 }] },
        { name: "Mouth", opacity: mouthOp, items: [{ t: "path", expr: mouthPath }, { t: "stroke", color: COL, width: HW2 }] },
        { name: "Mouth Open", opacity: openOp, items: [{ t: "ellipse", size: openSize, pos: openPos }, fillItem()] },
        { name: "Eyes", items: [
            { t: "ellipse", size: eyeSize, pos: eyePos(-1) },
            { t: "ellipse", size: eyeSize, pos: eyePos(1) }, fillItem()] }
    ]);
    var headGroups = [
        { name: "Head", items: [
            { t: "rect", size: headSize, pos: [0, 0], round: headRound },
            { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Head Fill")(1)')] }];
    if (F.tuft) { headGroups.push({ name: "Tuft", items: [{ t: "path", expr: tuftPath }, { t: "stroke", color: COL, width: HW }] }); }
    if (F.hair) {
        headGroups.push({ name: "Hair", items: [
            { t: "rect", size: hairSize, pos: [0, 0.2 * R], round: hairRound },
            { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Hair Color")(1)')] });
    }
    var head = {
        name: nm("Head"), kind: "shape", parent: nm("Neck"), locked: true, shy: true,
        exprs: {
            position: HDR + 'var hs=c.effect("Head Size")(1)/100;[0,-(' + P.neck + '+' + R + '*hs)]',
            scale: HDR + 'var hs=c.effect("Head Size")(1).value;[hs,hs]'
        },
        groups: headGroups
    };
    // built-in face on its own layer (switch off with "Show Face" to use your own)
    var face = {
        name: nm("Face"), kind: "shape", parent: nm("Head"), pos: [0, 0], locked: true, shy: true,
        groups: faceGroups
    };
    // anchor for external faces: follows head turn, visible when built-in face is off
    var faceAnchor = {
        name: nm("Face Anchor"), kind: "shape", parent: nm("Head"), guide: true, label: 9,
        exprs: { position: HDR + 'var R=' + R + ';var w=c.effect("Head Width")(1)/100;(c.effect("Face Follows Turn")(1)==1)?[c.effect("Head Turn")(1)/100*R*w*0.42,0]:[0,0]' },
        groups: F.face ? [] : [{ name: "Anchor", opacity: F.ctrlOp, items: [
            { t: "path", expr: 'var R=' + R + ';createPath([[-0.5*R,0],[0.5*R,0]],[],[],false);' },
            { t: "path", expr: 'var R=' + R + ';createPath([[0,-0.5*R],[0,0.5*R]],[],[],false);' },
            { t: "ellipse", size: [R * 0.5, R * 0.5], pos: [0, 0] },
            { t: "stroke", color: [0.9, 0.2, 0.9, 1], width: 2 }] }]
    };

    // ---- stack order bottom -> top (bones were pushed first); optional parts only when on
    if (F.cane) {
        layers.push({ name: nm("Cane"), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Cane", items: [{ t: "path", expr: canePath }, strokeItem(WIDTH + '*0.8')] }] });
    }
    if (F.hand >= 1) { layers.push(palmArt("L")); }
    layers.push(armArt("L"));
    if (F.foot >= 1 && F.foot < SR.FOOT_GEO.length) { layers.push(shoeArt("L")); }
    layers.push(legArt("L"));
    if (F.dress) {
        layers.push({ name: nm("Dress"), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Dress", items: [{ t: "path", expr: dressPath }, strokeItem(), fillItem(HDR + 'c.effect("Dress Color")(1)')] }] });
    }
    layers.push({ name: nm("Body"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        groups: [{ name: "Body", items: [{ t: "path", expr: bodyPath }, strokeItem(limbWidth("Spine Width"))] }] });
    if (F.torso) {
        layers.push({ name: nm("Torso"), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Torso", items: [{ t: "path", expr: torsoPath }, strokeItem(), fillItem(HDR + 'c.effect("Body Fill")(1)')] }] });
    }
    layers.push(head);
    if (F.face) { layers.push(face); }
    layers.push(faceAnchor);
    if (F.foot >= 1 && F.foot < SR.FOOT_GEO.length) { layers.push(shoeArt("R")); }
    layers.push(legArt("R"));
    layers.push(armArt("R"));
    if (F.hand >= 1) { layers.push(palmArt("R")); }

    // ---- IK targets
    function ikTarget(name, col) {
        layers.push({
            name: nm(name), kind: "shape", parent: nm("CTRL"), guide: true, label: col === "R" ? 11 : 8,
            groups: F.ik ? [{ name: "Target", opacity: F.ctrlOp, items: [
                { t: "ellipse", size: [F.ctrlSize, F.ctrlSize], pos: [0, 0] },
                { t: "shape", v: [[0, 0], [F.ctrlSize * 0.7, 0]], closed: false },
                { t: "stroke", color: SIDE_COL[col], width: 3 }] }] : []
        });
    }
    ikTarget("IK Foot L", "L");
    ikTarget("IK Foot R", "R");
    ikTarget("IK Hand L", "L");
    ikTarget("IK Hand R", "R");

    // travel distance (integrates keyed Travel Speed) + optional path follow
    var TRAVEL = 'var fps=effect("Posterize FPS")(1);var tt=time;if(fps>0){tt=Math.floor(tt*fps+0.0001)/fps;}\n' +
        'var S=effect("Travel Speed")(1);var d=0;\n' +
        'if(S.numKeys>0){var st=thisComp.frameDuration*2;for(var x=0;x<tt;x+=st){d+=S.valueAtTime(x)*st;}}else{d=S.value*tt;}\n';
    var PATHFN = 'function pathAt(){\n' +
        'if(effect("Path Follow")(1)!=1){return null;}\n' +
        'var PL=null;try{PL=effect("Path Layer")(1);}catch(e0){PL=null;}\n' +
        'if(!PL){return null;}\n' +
        'var pth=null;try{pth=PL.mask(1).maskPath;}catch(e1){pth=null;}\n' +
        'if(!pth){try{pth=PL.content(1).content(1).path;}catch(e2){pth=null;}}\n' +
        'if(!pth){return null;}\n' +
        'var N=48,len=0,pp=PL.toComp(pth.pointOnPath(0)),i,q;\n' +
        'for(i=1;i<=N;i++){q=PL.toComp(pth.pointOnPath(i/N));len+=length(sub(q,pp));pp=q;}\n' +
        'var s=effect("Path Progress")(1)/100*len+effect("Path Distance")(1)+d;\n' +
        'var u=len>0?s/len:0;\n' +
        'if(effect("Path Loop")(1)==1){u=u-Math.floor(u);}else{u=Math.max(0,Math.min(1,u));}\n' +
        'var P0=pth.pointOnPath(u),T0=pth.tangentOnPath(u);\n' +
        'var cp=PL.toComp(P0),ct=sub(PL.toComp(add(P0,T0)),cp);\n' +
        'return {p:cp,t:ct};}\n';
    layers.push({
        name: nm("CTRL"), kind: "shape", guide: true, label: 1, ctrl: true, effects: effects,
        exprs: {
            position: F.path ? TRAVEL + PATHFN + 'var dir=(effect("Face Left")(1)==1)?-1:1;var pa=pathAt();\n' +
                'if(pa){add(pa.p,[0,-effect("Path Offset")(1)]);}else{add(value,[d*dir,0]);}'
                : TRAVEL + 'var dir=(effect("Face Left")(1)==1)?-1:1;add(value,[d*dir,0]);',
            scale: (F.path && F.autoFace ? TRAVEL + PATHFN + 'var pa=pathAt();' : 'var pa=null;') +
                'var f=(effect("Face Left")(1)==1)?-1:1;\n' +
                'if(pa&&Math.abs(pa.t[0])>0.0001){f=f*(pa.t[0]<0?-1:1);}\n' +
                'var stv=effect("Squash Stretch")(1)/100;var sy=Math.max(0.2,1+stv*0.5),sx=1/Math.sqrt(sy);\n' +
                '[Math.abs(value[0])*f*sx,value[1]*sy];',
            rotation: (F.path && F.tilt) ? TRAVEL + PATHFN + 'var pa=pathAt();var tl=effect("Path Tilt")(1)/100;\n' +
                'if(pa&&tl!=0){var v=pa.t;if(v[0]<0){v=[-v[0],-v[1]];}value+radiansToDegrees(Math.atan2(v[1],v[0]))*tl;}else{value;}' : undefined
        },
        groups: [{ name: "Ground", opacity: F.ctrlOp, items: [
            { t: "ellipse", size: [F.ctrlSize * 5.8, F.ctrlSize * 1.15], pos: [0, 0] },
            { t: "shape", v: [[F.ctrlSize * 2.3, 0], [F.ctrlSize * 3.65, 0], [F.ctrlSize * 3.25, -F.ctrlSize * 0.3]], closed: false },
            { t: "stroke", color: [1, 0.25, 0.3, 1], width: 3 }] }]
    });

    return { name: N, layers: layers, face: withFace, F: F };
};

// ---- poses.js ----
// ============================================================================
// StickRig pose library. See SR.norm in core.js for field meanings.
// Front view ("f"): R limbs sit on screen-left. armR1 + raises out to the left,
// armL1 - raises out to the right. Side view ("s"): figure faces right,
// limb forward = negative, knee bend = positive, elbow bend = negative.
// ============================================================================
SR.POSE_CATS = [
    { name: "Standing", poses: [
        { id: "anatomical", n: "Neutral / Anatomical", v: "f", a: [18, 0, -18, 0], l: [6, 0, -6, 0], m: 10 },
        { id: "relaxed", n: "Relaxed Standing", v: "f", a: [10, -6, -10, 6], l: [9, 0, -9, 0], h: 3 },
        { id: "attention", n: "Feet Together (Attention)", v: "f", a: [4, 0, -4, 0], l: [2, 0, -2, 0], h: -3, m: 0 },
        { id: "shoulderw", n: "Feet Shoulder-Width", v: "f", a: [12, -4, -12, 4], l: [12, 0, -12, 0] },
        { id: "wide", n: "Wide Stance", v: "f", a: [16, -6, -16, 6], l: [28, 0, -28, 0], m: 35 },
        { id: "crosslegstand", n: "Crossed Legs (Standing)", v: "f", a: [10, -6, -10, 6], l: [-11, 0, 9, 0], b: 2, h: 4 },
        { id: "contrapposto", n: "Contrapposto (Weight on One Leg)", v: "f", b: -3, s: 5, h: -4, a: [10, -5, -12, 8], l: [4, 0, -14, 12] },
        { id: "tiptoe", n: "Tiptoe", v: "s", a: [-8, -10, 6, -10], f: [60, 60], h: -5 },
        { id: "heelstand", n: "Heel Standing", v: "s", s: -5, a: [-25, -30, 15, -20], f: [-50, -50], m: 0, br: 40 },
        { id: "armscrossed", n: "Arms Crossed", v: "f", a: [15, -105, -15, 105], l: [10, 0, -10, 0], m: -20, br: -30 },
        { id: "akimbo", n: "Hands on Hips (Akimbo)", v: "f", a: [40, -57, -40, 57], l: [12, 0, -12, 0], m: 40 },
        { id: "behindback", n: "Hands Behind Back", v: "s", s: -3, h: -3, a: [22, 20, 18, 22] },
        { id: "pockets", n: "Hands in Pockets", v: "f", a: [8, -14, -8, 14], l: [8, 0, -8, 0], h: 4 },
        { id: "salute", n: "Salute", v: "f", a: [100, 116, -6, 4], l: [3, 0, -3, 0], h: -3, m: 10 },
        { id: "namaste", n: "Prayer / Namaste", v: "f", a: [60, -171, -60, 171], l: [5, 0, -5, 0], h: 6, m: 30, e: 70 },
        { id: "victory", n: "Arms Raised (Victory)", v: "f", a: [150, 10, -150, -10], l: [12, 0, -12, 0], m: 90, o: 45 },
        { id: "stretch", n: "Arms Raised (Stretch)", v: "f", a: [172, 0, -172, 0], l: [6, 0, -6, 0], h: -10, e: 80, o: 30, m: 0 },
        { id: "surrender", n: "Arms Raised (Surrender)", v: "f", a: [95, 85, -95, -85], l: [8, 0, -8, 0], m: -30, o: 30, br: 80 },
        { id: "point", n: "Pointing", v: "s", a: [-90, 0, 8, -10], m: 30 },
        { id: "wave", n: "Waving", v: "f", a: [120, 40, -10, 6], l: [9, 0, -9, 0], m: 80, o: 25 }
    ] },
    { name: "Sitting", poses: [
        { id: "chairsit", n: "Chair Sitting (Standard)", v: "s", l: [-90, 90, -90, 90], a: [-5, -55, 0, -60] },
        { id: "lotus", n: "Cross-Legged (Lotus / Easy)", v: "f", l: [80, -150, -80, 150], a: [35, -10, -35, 10], e: 100, m: 30 },
        { id: "kneecross", n: "Legs Crossed at Knees", v: "s", l: [-90, 90, -100, 70], s: -5, a: [-5, -55, 0, -60] },
        { id: "anklecross", n: "Legs Crossed at Ankles", v: "s", l: [-80, 70, -85, 75], a: [-5, -55, 0, -60] },
        { id: "legsforward", n: "Legs Stretched Forward", v: "s", s: -15, l: [-90, 0, -90, 0], a: [40, 0, 35, 0], fe: "rel" },
        { id: "hugknees", n: "Knees Pulled Up (Hugging)", v: "s", s: 20, h: 20, l: [-135, 135, -130, 135], a: [-60, -40, -55, -45], m: -10 },
        { id: "sidesit", n: "Side-Sitting", v: "f", s: -5, l: [70, 40, 55, 50], a: [25, 0, -15, -10], fe: "rel" },
        { id: "seiza", n: "Seiza (Formal Kneel-Sit)", v: "s", l: [-90, 175, -90, 175], a: [-15, -60, -12, -62], fe: "rel", f: [90, 90] },
        { id: "squat", n: "Deep Squat", v: "s", s: 35, l: [-105, 130, -100, 130], a: [-60, -30, -55, -30] },
        { id: "perch", n: "Perching on Edge of Seat", v: "s", s: 20, l: [-65, 85, -60, 80], a: [-30, -40, -25, -45], br: 30 },
        { id: "reclined", n: "Reclined Sitting", v: "s", s: -35, h: -10, l: [-80, 80, -75, 75], a: [20, -30, 15, -30], m: 40 },
        { id: "sideways", n: "Sideways on a Chair", v: "s", t: 0, l: [-90, 90, -90, 90], a: [30, -90, -5, -50] },
        { id: "onheels", n: "Sitting on Heels", v: "s", s: 5, l: [-80, 170, -80, 170], a: [-15, -60, -12, -62], fe: "rel", f: [90, 90] },
        { id: "tailor", n: "Tailor Sit (Soles Together)", v: "f", l: [70, -125, -70, 125], a: [25, -5, -25, 5] },
        { id: "floorlegsout", n: "Sitting on Floor, Legs Out", v: "s", s: -10, l: [-88, 0, -85, 5], a: [-20, -40, 30, 0], fe: "rel" },
        { id: "oneknee", n: "Sitting with One Knee Up", v: "s", s: -10, l: [-88, 0, -125, 135], a: [20, 0, -80, -30], fe: "rel" }
    ] },
    { name: "Kneeling & Crouching", poses: [
        { id: "fullkneel", n: "Full Kneel (Both Knees)", v: "s", s: 10, l: [-30, 120, -30, 120], a: [-10, -20, -5, -20], fe: "rel", f: [90, 90] },
        { id: "proposal", n: "One-Knee Kneel (Proposal)", v: "s", l: [-90, 90, 0, 90], a: [-70, -20, 10, -10], h: -5, m: 70, fe: "flat" },
        { id: "highkneel", n: "High Kneel (Torso Upright)", v: "s", s: -3, l: [0, 90, 0, 90], a: [0, -10, 5, -10], fe: "rel", f: [90, 90] },
        { id: "lowkneel", n: "Low Kneel", v: "s", s: 25, h: 10, l: [-50, 150, -50, 150], a: [-25, -20, -20, -20], fe: "rel", f: [90, 90] },
        { id: "crouchready", n: "Crouch (Ready)", v: "s", s: 30, h: -15, l: [-60, 100, -30, 90], a: [-40, -60, -30, -70], br: -30 },
        { id: "deepcrouch", n: "Deep Crouch", v: "s", s: 45, h: -20, l: [-110, 145, -105, 145], a: [-50, -20, -40, -20] },
        { id: "allfours", n: "Kneeling, Hands on Ground", v: "s", b: 70, h: -55, l: [-70, 90, -70, 90], a: [-70, 0, -75, 0], fe: "rel", f: [90, 90] }
    ] },
    { name: "Lying", poses: [
        { id: "supine", n: "Supine (On Back)", v: "s", b: -90, fe: "rel", a: [5, 0, 10, 0] },
        { id: "prone", n: "Prone (On Stomach)", v: "s", b: 90, h: -10, a: [-150, -30, -145, -35], fe: "rel" },
        { id: "sidelying", n: "Side-Lying", v: "s", b: -90, h: 10, l: [-20, 30, -30, 40], a: [-60, -40, -70, -30], fe: "rel" },
        { id: "fetal", n: "Fetal Position", v: "s", b: -90, s: 30, h: 30, l: [-120, 140, -115, 145], a: [-80, -110, -75, -115], fe: "rel", e: 100 },
        { id: "spreadeagle", n: "Spread-Eagle", v: "f", b: -90, a: [110, 0, -110, 0], l: [30, 0, -30, 0], fe: "rel", t: 0 },
        { id: "starfish", n: "Starfish", v: "f", b: -90, a: [150, 20, -150, -20], l: [22, 10, -22, -10], fe: "rel", e: 100 },
        { id: "legsup", n: "Legs Elevated", v: "s", b: -90, l: [-90, 0, -90, 0], fe: "rel" },
        { id: "elbowsprone", n: "Propped on Elbows (Prone)", v: "s", b: 90, s: -30, h: -40, a: [-60, -90, -60, -90], l: [0, 70, 0, 40], fe: "rel", m: 50 },
        { id: "elbowssupine", n: "Propped on Elbows (Supine)", v: "s", b: -90, s: 30, h: 30, a: [60, 90, 60, 90], fe: "rel" },
        { id: "sleepside", n: "Sleeping (On Side)", v: "s", b: -90, s: 10, h: 5, l: [-40, 60, -50, 70], a: [-90, -60, -100, -70], fe: "rel", e: 100, m: 10 },
        { id: "sleepstomach", n: "Sleeping (On Stomach)", v: "s", b: 90, a: [-150, -60, 30, 10], l: [0, 0, -15, 40], fe: "rel", e: 100, m: 0 },
        { id: "sleepback", n: "Sleeping (On Back)", v: "s", b: -90, a: [-150, -110, 10, 0], l: [0, 0, -10, 15], fe: "rel", e: 100, m: 10 }
    ] },
    { name: "Dynamic & Action", poses: [
        { id: "walkcontact", n: "Walk - Contact", v: "s", s: 4, a: [22, -12, -20, -28], l: [-26, 6, 22, 8], f: [-12, 10] },
        { id: "walkdown", n: "Walk - Down", v: "s", s: 5, a: [15, -15, -14, -25], l: [-15, 22, 15, 25], f: [0, 30] },
        { id: "walkpass", n: "Walk - Passing", v: "s", s: 4, a: [0, -15, 2, -18], l: [2, 4, -14, 55], f: [0, 15] },
        { id: "walkup", n: "Walk - Up", v: "s", s: 4, a: [-10, -20, 12, -12], l: [12, 2, -22, 35], f: [25, -5] },
        { id: "runcontact", n: "Run - Contact", v: "s", s: 15, h: -5, a: [45, -80, -50, -95], l: [-30, 25, 35, 70], f: [-5, 20], m: 40 },
        { id: "rundown", n: "Run - Down", v: "s", s: 18, h: -5, a: [30, -90, -35, -90], l: [-10, 45, 25, 95], m: 40 },
        { id: "runpass", n: "Run - Passing", v: "s", s: 15, h: -5, a: [0, -90, 0, -90], l: [10, 30, -30, 110], f: [20, 20], m: 40 },
        { id: "runup", n: "Run - Flight", v: "s", s: 14, h: -5, a: [-35, -95, 40, -80], l: [25, 20, -60, 80], f: [40, 0], lift: 22, m: 40 },
        { id: "jumptakeoff", n: "Jump - Take-off", v: "s", s: -5, l: [-10, 0, 25, 30], f: [60, 60], a: [-160, -10, -150, -15], sq: [92, 110], lift: 10, m: 60 },
        { id: "jumpair", n: "Jump - Mid-air", v: "s", s: 10, l: [-60, 80, -20, 100], a: [-150, -20, -130, -20], lift: 120, m: 80, o: 40 },
        { id: "jumpland", n: "Jump - Landing", v: "s", s: 35, h: -15, l: [-80, 120, -70, 115], a: [-60, -30, -50, -30], sq: [110, 90] },
        { id: "trip", n: "Tripping", v: "s", b: 35, h: -20, l: [-30, 10, 40, 70], a: [-120, -20, -90, -10], lift: 10, m: -50, o: 60, br: 100 },
        { id: "freefall", n: "Falling (Flailing)", v: "f", a: [130, 30, -130, -30], l: [30, 40, -30, -40], o: 80, m: -60, br: 100 },
        { id: "reachup", n: "Reaching Up", v: "s", a: [-170, -5, -150, -10], f: [50, 50], h: -15 },
        { id: "reachdown", n: "Reaching Down", v: "s", s: 70, h: -30, l: [-10, 10, -10, 10], a: [-70, 0, -75, 0] },
        { id: "reachside", n: "Reaching Sideways", v: "f", s: -10, a: [100, 0, -15, 10], l: [15, 0, -8, 0], t: -40 },
        { id: "toetouch", n: "Bending Forward (Toe Touch)", v: "s", s: 105, h: -10, a: [-105, 0, -100, 0] },
        { id: "bendback", n: "Bending Backward", v: "s", s: -45, h: -30, a: [175, 0, 170, 0], l: [-20, 30, -15, 25] },
        { id: "twist", n: "Twisting Torso", v: "s", t: 0, a: [-80, -40, 30, -20], l: [-8, 0, 8, 0] },
        { id: "lungefwd", n: "Lunge (Forward)", v: "s", l: [-75, 80, 40, 10], a: [10, -30, -10, -30], f: [0, 40] },
        { id: "lungeside", n: "Lunge (Side)", v: "f", l: [55, -50, -35, 0], a: [30, -120, -30, 120] },
        { id: "lungerev", n: "Lunge (Reverse)", v: "s", l: [-60, 60, 55, 40], a: [-20, -40, 20, -40], f: [0, 50] },
        { id: "highplank", n: "Push-up (High Plank)", v: "s", b: 62, h: -10, a: [-62, 0, -62, 0], fe: "rel", f: [90, 90] },
        { id: "lowplank", n: "Low Plank (Forearms)", v: "s", b: 76, h: -10, a: [-76, -90, -76, -90], fe: "rel", f: [90, 90] },
        { id: "crab", n: "Crab Walk", v: "s", b: -70, h: 20, l: [-10, 80, -15, 85], a: [70, 0, 65, 0] },
        { id: "bear", n: "Bear Crawl", v: "s", b: 100, h: -80, l: [-110, 30, -105, 30], a: [-100, 0, -95, 0], f: [0, 0] },
        { id: "cartprep", n: "Cartwheel Preparation", v: "f", b: -10, a: [160, 0, -160, 0], l: [30, 0, -30, 0], m: 50 },
        { id: "handstand", n: "Handstand", v: "f", b: 180, a: [155, 0, -155, 0], l: [10, 0, -10, 0], fe: "rel", m: 40 },
        { id: "frontkick", n: "Kick (Front)", v: "s", s: -15, h: 5, l: [-90, 0, 10, 10], a: [-40, -110, -50, -100], m: -40, br: -60 },
        { id: "sidekick", n: "Kick (Side)", v: "s", b: -35, h: 20, l: [-55, 0, 35, 10], a: [-30, -120, -60, -100], m: -40, br: -60 },
        { id: "roundhouse", n: "Kick (Roundhouse)", v: "s", b: -25, h: 10, l: [-80, 60, 25, 10], a: [30, -60, -80, -110], m: -40, br: -60 },
        { id: "punchstance", n: "Punching Stance", v: "s", s: 10, h: 5, l: [-25, 15, 25, 15], a: [-35, -125, -55, -115], m: -40, br: -60 }
    ] },
    { name: "Martial Arts & Combat", poses: [
        { id: "orthodox", n: "Fighting Stance (Orthodox)", v: "s", s: 10, h: 5, l: [-25, 15, 25, 15], a: [-35, -125, -55, -115], m: -40, br: -60 },
        { id: "southpaw", n: "Fighting Stance (Southpaw)", v: "s", s: 10, h: 5, l: [25, 15, -25, 15], a: [-55, -115, -35, -125], m: -40, br: -60 },
        { id: "horse", n: "Horse Stance", v: "f", l: [45, -45, -45, 45], a: [25, -60, -25, 60], m: -30, br: -50 },
        { id: "frontstance", n: "Front Stance", v: "s", l: [-45, 45, 40, 0], a: [-90, 0, 20, -120], s: 0, m: -30, br: -50 },
        { id: "catstance", n: "Cat Stance", v: "s", l: [-30, 40, 15, 40], f: [40, 0], a: [-50, -100, -30, -100], m: -20, br: -40 },
        { id: "crane", n: "Crane Stance", v: "s", l: [-90, 100, 0, 0], a: [-160, -40, -150, -40], f: [50, 0], m: 0, br: -40 },
        { id: "readystance", n: "Ready Stance", v: "f", l: [15, 0, -15, 0], a: [20, -60, -20, 60], m: -10, br: -30 },
        { id: "guard", n: "Guard (Hands Up)", v: "s", s: 10, h: 10, l: [-15, 10, 15, 10], a: [-30, -140, -45, -130], m: -30, br: -60 },
        { id: "mount", n: "Ground: Mount", v: "s", s: 20, l: [-30, 120, -30, 120], a: [-60, -90, -90, 0], fe: "rel", f: [90, 90], m: -50, br: -70 },
        { id: "groundguard", n: "Ground: Guard (On Back)", v: "s", b: -90, l: [-60, 90, -50, 80], a: [-100, -60, -90, -50], fe: "rel", m: -40, br: -60 },
        { id: "sidecontrol", n: "Ground: Side Control", v: "s", b: 80, h: -20, l: [-80, 90, -80, 90], a: [-80, -40, -70, -50], fe: "rel", f: [90, 90], m: -40, br: -60 }
    ] },
    { name: "Yoga & Exercise", poses: [
        { id: "mountain", n: "Mountain Pose (Tadasana)", v: "f", a: [5, 0, -5, 0], l: [2, 0, -2, 0], h: -3, m: 20 },
        { id: "downdog", n: "Downward-Facing Dog", v: "s", b: 125, h: 20, a: [178, 0, 175, 0], l: [-95, 0, -95, 0] },
        { id: "updog", n: "Upward-Facing Dog", v: "s", b: 90, s: -60, h: -30, a: [-30, 0, -30, 0], l: [10, 0, 10, 0], fe: "rel", f: [90, 90] },
        { id: "plank", n: "Plank", v: "s", b: 62, h: -10, a: [-62, 0, -62, 0], fe: "rel", f: [90, 90] },
        { id: "cobra", n: "Cobra", v: "s", b: 90, s: -45, h: -30, a: [-15, -60, -15, -60], fe: "rel", f: [90, 90] },
        { id: "child", n: "Child's Pose", v: "s", s: 100, h: 20, l: [-90, 175, -90, 175], a: [165, 0, 160, 0], fe: "rel", f: [90, 90], e: 100 },
        { id: "warrior1", n: "Warrior I", v: "s", s: -5, l: [-60, 60, 45, 0], a: [-175, 0, -170, 0], f: [0, 30] },
        { id: "warrior2", n: "Warrior II", v: "f", l: [55, -55, -40, 0], a: [90, 0, -90, 0], t: -60 },
        { id: "warrior3", n: "Warrior III", v: "s", b: 90, h: -10, l: [-90, 0, 0, 0], a: [180, 0, 180, 0] },
        { id: "tree", n: "Tree Pose", v: "f", l: [60, -120, -2, 0], a: [165, 25, -165, -25], e: 100, m: 30 },
        { id: "chairpose", n: "Chair Pose", v: "s", s: 30, l: [-60, 90, -60, 90], a: [-180, 0, -175, 0] },
        { id: "bridge", n: "Bridge Pose", v: "s", b: -150, h: 60, l: [80, 70, 80, 70], a: [60, 0, 60, 0] },
        { id: "shoulderstand", n: "Shoulder Stand", v: "s", b: 180, h: 90, a: [90, 0, 90, 0], fe: "rel" },
        { id: "headstand", n: "Headstand", v: "s", b: 180, a: [140, 130, 140, 130], fe: "rel" },
        { id: "pigeon", n: "Pigeon Pose", v: "s", s: -10, l: [-80, 130, 85, 0], a: [-10, 0, -5, 0], fe: "rel" },
        { id: "butterfly", n: "Butterfly Pose", v: "f", l: [70, -125, -70, 125], a: [25, -5, -25, 5], m: 30 },
        { id: "corpse", n: "Corpse Pose (Savasana)", v: "s", b: -90, a: [10, 0, 15, 0], l: [-3, 0, 3, 0], fe: "rel", e: 100, m: 20 },
        { id: "crow", n: "Crow Pose", v: "s", b: 60, h: -40, l: [-160, 160, -155, 160], a: [-55, -10, -60, -10], fe: "rel" },
        { id: "triangle", n: "Triangle Pose", v: "f", s: -50, l: [35, 0, -35, 0], a: [60, 0, -130, 0], t: -30 }
    ] },
    { name: "Everyday & Gestures", poses: [
        { id: "leanwall", n: "Leaning Against a Wall", v: "s", b: -12, l: [-5, 0, 10, 10], a: [-20, -110, -15, -115], t: 20 },
        { id: "hug", n: "Hugging Someone", v: "s", s: 5, a: [-75, -70, -70, -80], m: 70, e: 60 },
        { id: "carry", n: "Carrying an Object", v: "s", s: -10, a: [-40, -60, -35, -65], m: 0 },
        { id: "overshoulder", n: "Looking Over the Shoulder", v: "s", s: -5, h: -5, a: [5, -10, 10, -10], t: -60, br: 40 },
        { id: "thinking", n: "Thinking (Hand on Chin)", v: "f", a: [50, 170, -15, 105], l: [9, 0, -9, 0], h: 8, t: -20, m: -10, br: 30 },
        { id: "facepalm", n: "Facepalm", v: "f", a: [100, 141, -8, 5], l: [9, 0, -9, 0], h: 15, m: -60 },
        { id: "shrug", n: "Shrug", v: "f", a: [30, 70, -30, -70], l: [9, 0, -9, 0], h: -8, m: -10, br: 70 },
        { id: "coverface", n: "Hands Covering Face", v: "f", a: [100, 141, -100, -141], l: [9, 0, -9, 0], h: 20, m: -50 },
        { id: "footpoint", n: "Pointing with Foot", v: "s", l: [-40, 0, 5, 5], f: [30, 0], a: [-5, -30, -15, -30] },
        { id: "balance", n: "Balancing on One Leg", v: "f", l: [3, 0, -50, 70], a: [85, 0, -85, 0], br: 40 },
        { id: "holdsign", n: "Holding a Sign Up", v: "f", a: [160, 20, -160, -20], l: [9, 0, -9, 0], m: 50 },
        { id: "phone", n: "Looking at Phone", v: "s", h: 25, a: [-20, -110, 10, -10], m: 0 },
        { id: "typing", n: "Typing (Seated)", v: "s", l: [-90, 90, -90, 90], a: [-35, -55, -30, -60], h: 5 },
        { id: "reading", n: "Reading (Seated)", v: "s", l: [-90, 90, -90, 90], a: [-25, -100, -20, -105], h: 20 }
    ] },
    { name: "Medical / Clinical", poses: [
        { id: "medanatomical", n: "Standard Anatomical", v: "f", a: [18, 0, -18, 0], l: [6, 0, -6, 0], m: 0 },
        { id: "fowler", n: "Fowler's (Semi-Sitting)", v: "s", s: -45, l: [-90, 0, -90, 0], a: [-15, -30, -10, -30], fe: "rel" },
        { id: "trendelenburg", n: "Trendelenburg", v: "s", b: -105, fe: "rel", a: [5, 0, 10, 0], ng: false },
        { id: "lithotomy", n: "Lithotomy", v: "s", b: -90, l: [-90, 90, -80, 85], a: [10, 0, 15, 0], fe: "rel" },
        { id: "sims", n: "Sims' Position", v: "s", b: 85, l: [-50, 60, 10, 10], a: [30, 0, -60, -40], fe: "rel", e: 100 },
        { id: "clinsupine", n: "Clinical Supine", v: "s", b: -90, fe: "rel", a: [5, 0, 10, 0], m: 0 },
        { id: "clinprone", n: "Clinical Prone", v: "s", b: 90, fe: "rel", a: [5, 0, 10, 0], m: 0 },
        { id: "clinlateral", n: "Clinical Lateral", v: "s", b: -90, l: [-25, 30, -5, 5], a: [-50, -30, -60, -20], fe: "rel", m: 0 }
    ] },
    { name: "Expressive", poses: [
        { id: "confident", n: "Confident", v: "f", a: [40, -57, -40, 57], l: [14, 0, -14, 0], h: -8, m: 70 },
        { id: "shy", n: "Shy / Closed", v: "f", s: 5, h: 20, t: -30, a: [5, -30, -5, 30], l: [3, 0, -8, 10], m: 10, br: 30 },
        { id: "aggressive", n: "Aggressive", v: "s", s: 20, h: -10, a: [-20, -80, -10, -90], l: [-15, 10, 20, 10], m: -80, br: -100 },
        { id: "tired", n: "Tired / Exhausted", v: "s", s: 30, h: 35, a: [10, 0, 8, 0], l: [-5, 15, 5, 15], m: -40, e: 50 },
        { id: "excited", n: "Excited", v: "f", a: [140, 30, -140, -30], l: [10, 0, -10, 0], lift: 15, m: 100, o: 70 },
        { id: "defeated", n: "Defeated", v: "s", s: 35, h: 45, l: [0, 10, 5, 10], m: -70 },
        { id: "curious", n: "Curious", v: "s", s: 20, h: -15, a: [25, 10, 20, 15], br: 60, o: 15 },
        { id: "scared", n: "Scared", v: "f", h: 15, a: [40, 120, -40, -120], l: [12, 10, -12, -10], sq: [95, 95], m: -70, o: 50, br: 100 }
    ] }
];

// Index by id (SR.POSES[id]) and attach category names.
SR.POSES = {};
(function () {
    var i, j, c, p;
    for (i = 0; i < SR.POSE_CATS.length; i++) {
        c = SR.POSE_CATS[i];
        for (j = 0; j < c.poses.length; j++) {
            p = c.poses[j];
            p.cat = c.name;
            SR.POSES[p.id] = p;
        }
    }
})();

// P(id, overrides) — library pose merged with overrides (used by animations)
SR.P = function (id, ov) {
    var base = SR.POSES[id];
    if (!base) { throw new Error("StickRig: unknown pose '" + id + "'"); }
    var r = SR.merge(base, ov);
    delete r.id; delete r.n; delete r.cat;
    return r;
};

// ---- anims.js ----
// ============================================================================
// StickRig animation library. Keys are [frame @24fps, pose]. Loops end on a
// copy of the first key. travel: {steps, key, factor} lets the panel compute a
// forward speed from the stride of the character's own legs.
// ============================================================================
(function () {
    var P = SR.P, M = SR.merge, sw = SR.swap, fl = SR.flip;

    // mirrored cycle: first half as given, second half swapped (or flipped)
    function cyc(len, half, fn) {
        fn = fn || sw;
        var k = [], i;
        for (i = 0; i < half.length; i++) { k.push([half[i][0], half[i][1]]); }
        for (i = 0; i < half.length; i++) { k.push([half[i][0] + len / 2, fn(half[i][1])]); }
        k.push([len, SR.clone(half[0][1])]);
        return k;
    }
    function upd(pose, ov) { return M(pose, ov); }

    var STAND = { v: "s", a: [4, -8, 2, -10], l: [-3, 2, 3, 2] };
    var RELAX = P("relaxed");
    var GUARD = P("orthodox");
    var TYPE = P("typing");
    var CARRY = [-40, -60, -35, -65];

    // ---- walk family
    var walkHalf = [[0, P("walkcontact")], [3, P("walkdown")], [6, P("walkpass")], [9, P("walkup")]];
    function walkVariant(ov, armOv) {
        var h = [], i, p;
        for (i = 0; i < walkHalf.length; i++) {
            p = upd(walkHalf[i][1], ov);
            if (armOv) { p.a = armOv.slice(0); }
            h.push([walkHalf[i][0], p]);
        }
        return h;
    }
    var runHalf = [[0, P("runcontact")], [2, P("rundown")], [4, P("runpass")], [6, P("runup")]];

    var sneakHalf = [
        [0, { s: 25, h: -15, l: [-45, 50, 20, 60], a: [-40, -100, -30, -110], f: [10, 30], m: 10, br: 40 }],
        [8, { s: 22, h: -15, l: [-5, 55, -25, 100], a: [-50, -110, -25, -100], f: [0, 20], m: 10, br: 40 }]
    ];
    var tiredHalf = [
        [0, { s: 28, h: 22, a: [10, -5, -8, -5], l: [-15, 10, 12, 15], m: -40, e: 45 }],
        [8, { s: 30, h: 24, a: [2, -5, 0, -5], l: [3, 8, -8, 35], m: -40, e: 45 }]
    ];
    var caneHalf = [
        [0, { s: 10, h: 6, a: [-28, -32, 10, -10], l: [-18, 10, 14, 12], m: 10 }],
        [8, { s: 11, h: 7, a: [-30, -30, 2, -10], l: [3, 8, -8, 30], m: 10 }]
    ];
    var marchHalf = [
        [0, { s: -2, h: -4, a: [40, -10, -55, -20], l: [-55, 60, 10, 5], m: 40 }],
        [6, { s: -2, h: -4, a: [0, -10, 0, -10], l: [3, 3, -10, 20], m: 40 }]
    ];
    var crawlA = { b: 80, h: -60, a: [-95, 0, -65, 0], l: [-65, 75, -95, 105], fe: "rel", f: [90, 90] };
    var crawlB = { b: 80, h: -62, a: [-80, 0, -78, -25], l: [-80, 90, -80, 80], fe: "rel", f: [90, 90] };
    var climbA = { ng: true, a: [-165, -10, -115, -45], l: [-75, 95, -10, 10], f: [0, 0], h: -20 };

    // ---- talk mouth flap
    var talkMouth = [];
    (function () {
        var vals = [0, 55, 15, 65, 10, 45, 0, 60, 25, 50, 5, 55, 0, 40, 10, 60, 30];
        for (var i = 0; i < vals.length; i++) { talkMouth.push([i * 3, vals[i]]); }
    })();

    SR.ANIM_CATS = [
        { name: "Locomotion", anims: [
            { id: "walk", n: "Walk", len: 24, loop: true, travel: { steps: 2, key: 0 }, keys: cyc(24, walkHalf) },
            { id: "run", n: "Run", len: 16, loop: true, travel: { steps: 2, key: 0, factor: 1.25 }, keys: cyc(16, runHalf) },
            { id: "dash", n: "Dash / Chase", len: 12, loop: true, travel: { steps: 2, key: 0, factor: 1.4 },
                keys: cyc(12, [[0, upd(P("runcontact"), { s: 30, h: -15 })], [3, upd(P("runpass"), { s: 30, h: -15 })], [5, upd(P("runup"), { s: 28, h: -15 })]]) },
            { id: "sneak", n: "Sneak (Tiptoe)", len: 32, loop: true, travel: { steps: 2, key: 0, factor: 0.8 }, keys: cyc(32, sneakHalf) },
            { id: "tiredwalk", n: "Tired Walk", len: 32, loop: true, travel: { steps: 2, key: 0 }, keys: cyc(32, tiredHalf) },
            { id: "canewalk", n: "Old Man Walk (Cane)", len: 32, loop: true, travel: { steps: 2, key: 0 }, keys: cyc(32, caneHalf) },
            { id: "carrywalk", n: "Carry Walk", len: 24, loop: true, travel: { steps: 2, key: 0 }, keys: cyc(24, walkVariant({ s: -6 }, CARRY), function (p) { var q = sw(p); q.a = CARRY.slice(0); return q; }) },
            { id: "march", n: "March", len: 24, loop: true, travel: { steps: 2, key: 0, factor: 0.9 }, keys: cyc(24, marchHalf) },
            { id: "crawl", n: "Crawl (Hands & Knees)", len: 32, loop: true, travel: { steps: 2, key: 0, factor: 0.5 },
                keys: [[0, crawlA], [8, crawlB], [16, sw(crawlA)], [24, sw(crawlB)], [32, SR.clone(crawlA)]] },
            { id: "climb", n: "Climb Ladder", len: 32, loop: true, keys: cyc(32, [[0, climbA]]) }
        ] },
        { name: "Idle & Gestures", anims: [
            { id: "idle", n: "Idle (Breathing)", len: 48, loop: true,
                keys: [[0, RELAX], [24, upd(RELAX, { a: [13, -10, -13, 10], h: 5, sq: [100, 101.5] })], [48, RELAX]] },
            { id: "idleside", n: "Idle (Side)", len: 48, loop: true,
                keys: [[0, STAND], [24, upd(STAND, { s: 3, h: 3, a: [7, -12, 5, -14], sq: [100, 101.5] })], [48, STAND]] },
            { id: "weightshift", n: "Idle (Weight Shift)", len: 96, loop: true,
                keys: [[0, P("contrapposto")], [48, fl(P("contrapposto"))], [96, P("contrapposto")]] },
            { id: "talk", n: "Talk (Gesturing)", len: 48, loop: true, mouth: talkMouth,
                keys: [[0, RELAX], [12, upd(RELAX, { a: [35, -80, -10, 6], h: 4, m: 40 })], [24, upd(RELAX, { a: [12, -8, -35, 80], h: -3, m: 30 })],
                    [36, upd(RELAX, { a: [35, -65, -32, 65], h: 6, m: 45, br: 30 })], [48, RELAX]] },
            { id: "wave", n: "Wave", len: 24, loop: true,
                keys: [[0, P("wave", { a: [125, 25, -10, 6] })], [6, P("wave", { a: [125, 65, -10, 6], b: 1 })], [12, P("wave", { a: [125, 25, -10, 6] })],
                    [18, P("wave", { a: [125, 65, -10, 6], b: -1 })], [24, P("wave", { a: [125, 25, -10, 6] })]] },
            { id: "clap", n: "Clap", len: 12, loop: true,
                keys: [[0, { v: "f", a: [55, -95, -55, 95], l: [9, 0, -9, 0], m: 80, o: 40 }], [3, { v: "f", a: [60, -129, -60, 129], l: [9, 0, -9, 0], m: 80, o: 40 }],
                    [6, { v: "f", a: [55, -95, -55, 95], l: [9, 0, -9, 0], m: 80, o: 40 }], [9, { v: "f", a: [60, -129, -60, 129], l: [9, 0, -9, 0], m: 80, o: 40 }],
                    [12, { v: "f", a: [55, -95, -55, 95], l: [9, 0, -9, 0], m: 80, o: 40 }]] },
            { id: "nod", n: "Nod Yes", len: 24, loop: true,
                keys: [[0, RELAX], [6, upd(RELAX, { h: 18, m: 50 })], [12, RELAX], [18, upd(RELAX, { h: 18, m: 50 })], [24, RELAX]] },
            { id: "shakeno", n: "Shake Head No", len: 24, loop: true,
                keys: [[0, upd(RELAX, { t: 0, m: -30 })], [6, upd(RELAX, { t: -50, m: -30 })], [18, upd(RELAX, { t: 50, m: -30 })], [24, upd(RELAX, { t: 0, m: -30 })]] },
            { id: "lookaround", n: "Look Around", len: 96, loop: true,
                keys: [[0, RELAX], [20, upd(RELAX, { t: -70, h: -4, br: 40 })], [44, upd(RELAX, { t: -70, h: -4, br: 40 })], [60, upd(RELAX, { t: 70, h: -4, br: 40 })], [84, upd(RELAX, { t: 70, h: -4 })], [96, RELAX]] },
            { id: "think", n: "Thinking (Chin Tap)", len: 48, loop: true,
                keys: [[0, P("thinking")], [12, P("thinking", { a: [50, 160, -15, 105] })], [24, P("thinking", { t: -10, br: 50 })], [36, P("thinking", { a: [50, 160, -15, 105] })], [48, P("thinking")]] },
            { id: "scratch", n: "Scratch Head", len: 12, loop: true,
                keys: [[0, { v: "f", a: [120, 98, -10, 5], l: [9, 0, -9, 0], h: 10, t: -20, m: -20, br: 30 }], [3, { v: "f", a: [120, 114, -10, 5], l: [9, 0, -9, 0], h: 10, t: -20, m: -20, br: 30 }],
                    [6, { v: "f", a: [120, 98, -10, 5], l: [9, 0, -9, 0], h: 10, t: -20, m: -20, br: 30 }], [9, { v: "f", a: [120, 114, -10, 5], l: [9, 0, -9, 0], h: 10, t: -20, m: -20, br: 30 }],
                    [12, { v: "f", a: [120, 98, -10, 5], l: [9, 0, -9, 0], h: 10, t: -20, m: -20, br: 30 }]] },
            { id: "shrug", n: "Shrug", len: 24, loop: false, keys: [[0, RELAX], [8, P("shrug")], [16, P("shrug")], [24, RELAX]] },
            { id: "laugh", n: "Laugh", len: 12, loop: true,
                keys: [[0, { v: "f", a: [15, -60, -15, 60], l: [10, 0, -10, 0], m: 100, o: 75, e: 70 }], [6, { v: "f", s: 6, h: 12, a: [18, -70, -18, 70], l: [10, 0, -10, 0], sq: [100, 97], m: 100, o: 35, e: 80 }],
                    [12, { v: "f", a: [15, -60, -15, 60], l: [10, 0, -10, 0], m: 100, o: 75, e: 70 }]] },
            { id: "bow", n: "Bow", len: 36, loop: false, keys: [[0, STAND], [12, { s: 60, h: 10, a: [0, 0, 0, 0], l: [-3, 2, 3, 2], e: 80 }], [24, { s: 60, h: 10, a: [0, 0, 0, 0], l: [-3, 2, 3, 2], e: 80 }], [36, STAND]] }
        ] },
        { name: "Action & Fight", anims: [
            { id: "jump", n: "Jump (In Place)", len: 36, loop: false,
                keys: [[0, STAND], [6, { s: 35, h: -10, l: [-60, 100, -55, 95], a: [45, -10, 40, -10], sq: [108, 92] }], [10, P("jumptakeoff", { lift: 15 })],
                    [14, P("jumpair", { lift: 110 })], [18, P("jumpair", { lift: 125, l: [-50, 70, -15, 90] })], [22, { s: 10, l: [-20, 20, -15, 25], a: [-120, -10, -110, -10], lift: 60, m: 60 }],
                    [25, P("jumpland")], [32, upd(STAND, { s: 5 })], [36, STAND]] },
            { id: "trip", n: "Trip & Fall", len: 40, loop: false,
                keys: [[0, P("walkcontact")], [5, { b: 15, s: 10, l: [10, 10, -40, 40], a: [-60, -30, -40, -20], h: -10, o: 50, m: -50, br: 100 }],
                    [11, { b: 45, a: [-110, -10, -100, -10], l: [30, 20, -10, 40], h: -25, lift: 25, o: 70, m: -60, br: 100 }],
                    [17, { b: 80, a: [-150, -10, -140, -10], l: [10, 30, 0, 20], h: -20, lift: 10, fe: "rel", o: 70, m: -60, br: 100 }],
                    [21, { b: 90, a: [-160, -20, -150, -20], l: [0, 40, 0, 20], h: -5, sq: [104, 96], fe: "rel", e: 80, m: -70 }],
                    [26, { b: 90, a: [-150, -30, -140, -30], l: [0, 10, 0, 5], fe: "rel", e: 60, m: -70 }],
                    [40, { b: 90, a: [-150, -30, -140, -30], l: [0, 10, 0, 5], fe: "rel", e: 60, m: -70 }]] },
            { id: "fallback", n: "Knocked Down (Backward)", len: 36, loop: false,
                keys: [[0, STAND], [5, { b: -15, s: -10, a: [-100, -40, -90, -40], l: [-20, 10, 10, 5], h: -10, o: 60, br: 100, m: -60 }],
                    [12, { b: -50, a: [-130, -20, -120, -20], l: [-50, 40, -30, 30], h: 10, lift: 30, o: 60, br: 100, m: -60 }],
                    [18, { b: -85, a: [-120, -10, -110, -10], l: [-40, 30, -30, 20], lift: 8, fe: "rel", o: 40, m: -60 }],
                    [22, { b: -90, a: [-30, 0, -40, 0], l: [-60, 60, -40, 40], fe: "rel", h: -10, e: 60, m: -60 }],
                    [28, { b: -90, a: [5, 0, 10, 0], l: [-10, 10, -5, 5], fe: "rel", e: 70, m: -50 }],
                    [36, { b: -90, a: [5, 0, 10, 0], l: [-10, 10, -5, 5], fe: "rel", e: 70, m: -50 }]] },
            { id: "fightidle", n: "Fight Idle (Bounce)", len: 16, loop: true,
                keys: [[0, GUARD], [4, upd(GUARD, { lift: 8, f: [25, 25] })], [8, upd(GUARD, { sq: [103, 97] })], [12, upd(GUARD, { lift: 8, f: [25, 25] })], [16, GUARD]] },
            { id: "punch", n: "Punch Combo (Jab-Cross)", len: 24, loop: true,
                keys: [[0, GUARD], [3, upd(GUARD, { s: 14, a: [-88, -2, -55, -115], o: 30 })], [7, GUARD],
                    [12, upd(GUARD, { s: 22, b: 4, a: [-35, -125, -85, 0], l: [-25, 15, 30, 5], o: 30 })], [16, GUARD], [24, GUARD]] },
            { id: "kick", n: "Front Kick", len: 24, loop: true,
                keys: [[0, GUARD], [6, upd(GUARD, { l: [-100, 120, 25, 10], s: 0 })], [9, upd(GUARD, { l: [-95, 0, 30, 5], s: -20, b: -5, o: 40 })],
                    [13, upd(GUARD, { l: [-100, 120, 25, 10], s: 0 })], [18, GUARD], [24, GUARD]] },
            { id: "attack", n: "Overhead Strike (Attack)", len: 28, loop: false,
                keys: [[0, GUARD], [8, upd(GUARD, { s: -15, h: -5, a: [-175, -40, -170, -40] })],
                    [14, upd(GUARD, { s: 30, l: [-50, 50, 35, 10], a: [-80, -5, -75, -5], m: -60, br: -80, o: 40 })],
                    [20, upd(GUARD, { s: 40, l: [-55, 55, 35, 10], a: [-30, 0, -25, 0] })], [28, GUARD]] },
            { id: "block", n: "Block", len: 20, loop: false,
                keys: [[0, GUARD], [4, upd(GUARD, { a: [-70, -100, -80, -90], s: -8, b: -6, x: -8, h: 15, e: 50 })],
                    [12, upd(GUARD, { a: [-70, -100, -80, -90], s: -8, b: -6, x: -10, h: 15, e: 50 })], [20, GUARD]] },
            { id: "dodge", n: "Dodge (Lean Back)", len: 24, loop: false,
                keys: [[0, STAND], [4, { s: 20, l: [-50, 80, -40, 75], a: [-30, -60, -20, -60] }],
                    [8, { b: -35, l: [-50, 90, -25, 85], a: [60, -30, -120, -40], h: -10, x: -20, o: 50, br: 100, m: -30 }],
                    [16, { b: -32, l: [-50, 90, -25, 85], a: [65, -30, -115, -40], h: -10, x: -20, o: 50, br: 100, m: -30 }], [24, upd(STAND, { x: -20 })]] },
            { id: "hit", n: "Hit Reaction", len: 20, loop: false,
                keys: [[0, STAND], [3, { b: -20, s: -20, h: -25, a: [-60, -40, -80, -30], l: [-20, 10, 15, 10], x: -15, o: 60, br: 100, m: -60, e: 60 }],
                    [10, { b: -8, s: -5, h: -5, a: [-20, -30, -30, -30], x: -25, m: -50, br: 60 }], [20, upd(STAND, { x: -25, m: -30 })]] },
            { id: "superland", n: "Superhero Landing", len: 30, loop: false,
                keys: [[0, { s: 5, a: [-150, -20, -140, -20], l: [-30, 40, -20, 30], lift: 220, m: -30, br: -60 }],
                    [6, { s: 10, a: [-140, -20, -130, -20], l: [-50, 70, -40, 60], lift: 60, m: -30, br: -60 }],
                    [9, { s: 60, h: -45, l: [-95, 95, 10, 80], a: [-60, 0, 100, 0], sq: [110, 92], m: -60, br: -80 }],
                    [20, { s: 60, h: -45, l: [-95, 95, 10, 80], a: [-60, 0, 100, 0], m: -60, br: -80 }],
                    [30, upd(STAND, { m: -20, br: -40 })]] },
            { id: "leap", n: "Leap (Airborne)", len: 36, loop: false,
                keys: [[0, STAND], [6, { s: 30, l: [-60, 100, -50, 95], a: [50, -10, 45, -10], sq: [108, 92] }],
                    [10, { s: -5, l: [-60, 90, 30, 20], a: [-160, -10, -150, -10], x: 30, lift: 20, m: 60 }],
                    [18, { b: 20, a: [-170, 0, -160, 0], l: [-40, 60, 20, 50], x: 150, lift: 130, m: 80, o: 40 }],
                    [26, { s: 20, a: [-90, -20, -80, -20], l: [-80, 70, -70, 60], x: 260, lift: 40 }],
                    [30, { s: 40, l: [-90, 120, -85, 115], a: [-60, -20, -50, -20], x: 300, sq: [110, 90] }], [36, upd(STAND, { x: 300 })]] },
            { id: "freefall", n: "Falling (Flailing)", len: 16, loop: true,
                keys: [[0, P("freefall", { ng: true })], [8, P("freefall", { ng: true, a: [110, 60, -150, -10], l: [40, 60, -20, -20] })], [16, P("freefall", { ng: true })]] }
        ] },
        { name: "Everyday", anims: [
            { id: "pickup", n: "Pick Up Object", len: 40, loop: false,
                keys: [[0, STAND], [8, { s: 55, h: -15, l: [-25, 35, -10, 25], a: [-45, -5, -40, -5] }], [14, { s: 75, h: -25, l: [-45, 70, -30, 60], a: [-60, 0, -58, -5] }],
                    [22, { s: 75, h: -25, l: [-45, 70, -30, 60], a: [-60, 0, -58, -5], m: 40 }], [32, { s: -5, a: CARRY, l: [-3, 3, 3, 3], m: 40 }], [40, { s: -5, a: CARRY, l: [-3, 3, 3, 3], m: 40 }]] },
            { id: "liftheavy", n: "Lift Heavy Object", len: 48, loop: false,
                keys: [[0, RELAX], [8, { v: "f", l: [50, -60, -50, 60], a: [30, -30, -30, 30], h: 15 }], [16, { v: "f", l: [50, -60, -50, 60], a: [30, -30, -30, 30], h: 10, m: -70, br: -80, e: 40, sq: [102, 98] }],
                    [26, { v: "f", l: [15, 0, -15, 0], a: [60, -140, -60, 140], m: -60, br: -60 }], [36, { v: "f", l: [18, 0, -18, 0], a: [165, 15, -165, -15], m: -40, o: 40 }],
                    [48, { v: "f", l: [18, 0, -18, 0], a: [165, 15, -165, -15], m: 40 }]] },
            { id: "push", n: "Push (Walking)", len: 32, loop: true, travel: { steps: 2, key: 0, factor: 0.6 },
                keys: cyc(32, [[0, { s: 35, h: -15, a: [-110, -20, -105, -25], l: [-30, 30, 40, 10], f: [0, 40], m: -60, br: -60 }],
                    [8, { s: 36, h: -15, a: [-110, -20, -105, -25], l: [-5, 40, 20, 60], m: -60, br: -60 }]], function (p) { var q = sw(p); q.a = p.a.slice(0); return q; }) },
            { id: "sitdown", n: "Sit Down (on Chair)", len: 24, loop: false,
                keys: [[0, STAND], [8, { s: 35, h: -10, l: [-45, 70, -40, 65], a: [-50, -20, -45, -20], x: -20 }], [16, { s: 15, l: [-85, 90, -85, 90], a: [-20, -50, -15, -55], x: -60 }], [24, P("chairsit", { x: -76 })]] },
            { id: "standup", n: "Stand Up (from Chair)", len: 24, loop: false,
                keys: [[0, P("chairsit", { x: -76 })], [8, { s: 40, l: [-85, 90, -85, 90], a: [-40, -30, -35, -30], x: -60 }], [16, { s: 30, h: -10, l: [-45, 70, -40, 65], a: [-40, -20, -35, -20], x: -20 }], [24, STAND]] },
            { id: "typing", n: "Typing (Seated)", len: 12, loop: true,
                keys: [[0, TYPE], [3, upd(TYPE, { a: [-35, -62, -30, -55] })], [6, TYPE], [9, upd(TYPE, { a: [-35, -50, -30, -66] })], [12, TYPE]] },
            { id: "sleepside", n: "Sleep (On Side)", len: 96, loop: true,
                keys: [[0, P("sleepside")], [48, P("sleepside", { s: 14, sq: [100, 103], o: 15 })], [96, P("sleepside")]] },
            { id: "sleepback", n: "Sleep (On Back, Snoring)", len: 96, loop: true,
                keys: [[0, P("sleepback")], [48, P("sleepback", { s: 4, sq: [100, 104], o: 45 })], [96, P("sleepback")]] }
        ] },
        { name: "Exercise & Play", anims: [
            { id: "jacks", n: "Jumping Jacks", len: 16, loop: true,
                keys: [[0, { v: "f", a: [5, 0, -5, 0], l: [3, 0, -3, 0], m: 60 }], [4, { v: "f", a: [90, 0, -90, 0], l: [15, 0, -15, 0], lift: 18, m: 60 }],
                    [8, { v: "f", a: [165, 0, -165, 0], l: [28, 0, -28, 0], m: 70, o: 30 }], [12, { v: "f", a: [90, 0, -90, 0], l: [15, 0, -15, 0], lift: 18, m: 60 }],
                    [16, { v: "f", a: [5, 0, -5, 0], l: [3, 0, -3, 0], m: 60 }]] },
            { id: "celebrate", n: "Celebrate (Jumping Cheer)", len: 20, loop: true,
                keys: [[0, { v: "f", a: [150, 30, -150, -30], l: [25, -40, -25, 40], sq: [104, 96], m: 100, o: 70 }],
                    [8, { v: "f", a: [160, 10, -160, -10], l: [15, 20, -15, -20], lift: 50, m: 100, o: 80 }],
                    [14, { v: "f", a: [150, 30, -150, -30], l: [25, -40, -25, 40], sq: [104, 96], m: 100, o: 70 }],
                    [20, { v: "f", a: [150, 30, -150, -30], l: [25, -40, -25, 40], sq: [104, 96], m: 100, o: 70 }]] },
            { id: "dance", n: "Dance (Disco)", len: 32, loop: true,
                keys: [[0, { v: "f", b: -5, a: [150, 0, -30, -60], l: [18, 10, -10, 0], m: 90, o: 30 }], [8, { v: "f", a: [30, -60, -30, 60], l: [20, -30, -20, 30], m: 90 }],
                    [16, fl({ v: "f", b: -5, a: [150, 0, -30, -60], l: [18, 10, -10, 0], m: 90, o: 30 })], [24, { v: "f", a: [30, -60, -30, 60], l: [20, -30, -20, 30], m: 90 }],
                    [32, { v: "f", b: -5, a: [150, 0, -30, -60], l: [18, 10, -10, 0], m: 90, o: 30 }]] },
            { id: "pushups", n: "Push-ups", len: 32, loop: true,
                keys: [[0, P("highplank")], [16, { b: 80, h: -15, a: [20, -90, 20, -90], fe: "rel", f: [90, 90], m: -40 }], [32, P("highplank")]] },
            { id: "squats", n: "Squats", len: 32, loop: true,
                keys: [[0, { a: [-90, 0, -85, 0], l: [-2, 2, 2, 2] }], [16, { s: 40, h: -20, a: [-130, 0, -125, 0], l: [-90, 110, -85, 110], m: -20 }], [32, { a: [-90, 0, -85, 0], l: [-2, 2, 2, 2] }]] },
            { id: "kickball", n: "Kick a Ball", len: 24, loop: false,
                keys: [[0, STAND], [6, { s: -5, l: [40, 60, -10, 10], a: [-40, -20, 30, -20], h: 10 }], [10, { s: -15, l: [-80, 5, 5, 5], a: [40, -10, -60, -20], h: 15, m: 60 }],
                    [16, { s: -20, l: [-110, 10, 5, 5], a: [50, -10, -70, -20], m: 70 }], [24, STAND]] },
            { id: "stretch", n: "Stretch (Yawn)", len: 48, loop: false,
                keys: [[0, RELAX], [16, P("stretch")], [32, P("stretch")], [48, RELAX]] }
        ] }
    ];

    SR.ANIMS = {};
    var i, j, c, an;
    for (i = 0; i < SR.ANIM_CATS.length; i++) {
        c = SR.ANIM_CATS[i];
        for (j = 0; j < c.anims.length; j++) { an = c.anims[j]; an.cat = c.name; SR.ANIMS[an.id] = an; }
    }
})();

// ---- ae.jsx ----
// ============================================================================
// StickRig — After Effects side: builds rigs from SR.spec, applies poses and
// animations, rig tools, props and the dockable ScriptUI panel.
// ============================================================================
SR.AE = {};
(function (A) {

    // ------------------------------------------------------------ helpers --
    // The comp to work in. Clicking the StickRig panel can make AE report a
    // non-comp active item, so fall back to the last comp we saw. quiet = no alert
    // (background refreshes must never alert: an alert re-focuses the panel).
    A.lastComp = null;
    A.comp = function (quiet) {
        var c = null;
        try { c = app.project ? app.project.activeItem : null; } catch (e0) { c = null; }
        if (c && (c instanceof CompItem)) { A.lastComp = c; return c; }
        if (A.lastComp) {
            // a deleted comp throws "Object is invalid" on access
            try { if (A.lastComp.numLayers >= 0) { return A.lastComp; } } catch (e1) { A.lastComp = null; }
        }
        if (!quiet) { alert("StickRig: open a composition (click in its timeline or viewer) first."); }
        return null;
    };
    function sanitize(n) {
        n = String(n || "Stick").replace(/[^A-Za-z0-9 _\-]/g, "");
        n = n.replace(/^\s+|\s+$/g, "");
        return n.length ? n : "Stick";
    }
    function layerByName(comp, name) {
        for (var i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).name === name) { return comp.layer(i); } }
        return null;
    }
    A.uniqueName = function (comp, base) {
        base = sanitize(base);
        var n = base, k = 2;
        while (layerByName(comp, n + " | CTRL")) { n = base + " " + k; k++; }
        return n;
    };
    function setv(prop, t, v, forceKey) {
        if (forceKey || prop.numKeys > 0) { prop.setValueAtTime(t, v); } else { prop.setValue(v); }
    }
    function removeKeys(prop, t0, t1) {
        for (var k = prop.numKeys; k >= 1; k--) {
            var kt = prop.keyTime(k);
            if (t0 === undefined || (kt >= t0 - 0.0001 && kt <= t1 + 0.0001)) { prop.removeKey(k); }
        }
    }
    function root(layer) { return layer.property("ADBE Root Vectors Group"); }
    function setOrExpr(prop, v) {
        if (v === undefined || v === null) { return; }
        if (typeof v === "string") { prop.expression = v; } else { prop.setValue(v); }
    }

    // -------------------------------------------------- spec -> layers ----
    // Build a shape group (recursively for nested groups) into the contents
    // returned by getCont(). Properties are re-fetched by name after every add,
    // because adding a property invalidates references to its siblings.
    function buildGroup(getCont, g) {
        getCont().addProperty("ADBE Vector Group").name = g.name;
        var i, it, p;
        function grp() { return getCont().property(g.name); }
        function gc() { return grp().property("ADBE Vectors Group"); }
        for (i = 0; i < g.items.length; i++) {
            it = g.items[i];
            if (it.t === "group") {
                buildGroup(gc, it);
            } else if (it.t === "path") {
                p = gc().addProperty("ADBE Vector Shape - Group");
                p.property("ADBE Vector Shape").expression = it.expr;
            } else if (it.t === "shape") {
                p = gc().addProperty("ADBE Vector Shape - Group");
                var sh = new Shape();
                sh.vertices = it.v;
                if (it.i) { sh.inTangents = it.i; sh.outTangents = it.o; }
                sh.closed = !!it.closed;
                p.property("ADBE Vector Shape").setValue(sh);
            } else if (it.t === "ellipse") {
                p = gc().addProperty("ADBE Vector Shape - Ellipse");
                setOrExpr(p.property("ADBE Vector Ellipse Size"), it.size);
                setOrExpr(p.property("ADBE Vector Ellipse Position"), it.pos);
            } else if (it.t === "rect") {
                p = gc().addProperty("ADBE Vector Shape - Rect");
                setOrExpr(p.property("ADBE Vector Rect Size"), it.size);
                setOrExpr(p.property("ADBE Vector Rect Position"), it.pos);
                setOrExpr(p.property("ADBE Vector Rect Roundness"), it.round);
            } else if (it.t === "stroke") {
                p = gc().addProperty("ADBE Vector Graphic - Stroke");
                setOrExpr(p.property("ADBE Vector Stroke Color"), it.color);
                setOrExpr(p.property("ADBE Vector Stroke Width"), it.width);
                p.property("ADBE Vector Stroke Line Cap").setValue(2);
                p.property("ADBE Vector Stroke Line Join").setValue(2);
            } else if (it.t === "fill") {
                p = gc().addProperty("ADBE Vector Graphic - Fill");
                setOrExpr(p.property("ADBE Vector Fill Color"), it.color);
            }
        }
        if (g.opacity !== undefined && g.opacity !== null) {
            setOrExpr(grp().property("ADBE Vector Transform Group").property("ADBE Vector Group Opacity"), g.opacity);
        }
    }
    function buildContents(layer, groups) {
        for (var j = 0; j < groups.length; j++) { buildGroup(function () { return root(layer); }, groups[j]); }
        layer.comment = "SRH:" + SR.hash(SR.ser(groups));
    }
    function clearContents(layer) {
        var r = root(layer);
        for (var k = r.numProperties; k >= 1; k--) { r.property(k).remove(); }
    }
    var FX_TYPES = { slider: "ADBE Slider Control", checkbox: "ADBE Checkbox Control", color: "ADBE Color Control", layer: "ADBE Layer Control" };

    A.buildSpec = function (comp, spec) {
        var map = {}, i, s, ly, j, e, fxp;
        for (i = 0; i < spec.layers.length; i++) {
            s = spec.layers[i];
            ly = (s.kind === "null") ? comp.layers.addNull() : comp.layers.addShape();
            ly.name = s.name;
            map[s.name] = ly;
            if (s.kind !== "null" && s.groups && !s.ctrl) { buildContents(ly, s.groups); }
            else if (s.ctrl && s.groups) { for (j = 0; j < s.groups.length; j++) { buildGroup(function () { return root(ly); }, s.groups[j]); } }
            if (s.effects) {
                for (j = 0; j < s.effects.length; j++) {
                    e = s.effects[j];
                    ly.property("ADBE Effect Parade").addProperty(FX_TYPES[e.type]).name = e.name;
                    fxp = ly.property("ADBE Effect Parade").property(e.name).property(1);
                    if (e.val !== undefined) { fxp.setValue(e.val); }
                }
            }
        }
        // parenting first, then local transforms
        for (i = 0; i < spec.layers.length; i++) {
            s = spec.layers[i];
            if (s.parent && map[s.parent]) { map[s.name].parent = map[s.parent]; }
        }
        for (i = 0; i < spec.layers.length; i++) {
            s = spec.layers[i]; ly = map[s.name];
            ly.transform.anchorPoint.setValue([0, 0]);
            if (s.pos) { ly.transform.position.setValue(s.pos); }
            ly.transform.rotation.setValue(0);
            ly.transform.scale.setValue([100, 100]);
            if (s.label !== undefined) { try { ly.label = s.label; } catch (err) { } }
        }
        // expressions last (all referenced layers/effects now exist)
        for (i = 0; i < spec.layers.length; i++) {
            s = spec.layers[i]; ly = map[s.name];
            if (s.exprs) {
                if (s.exprs.position) { ly.transform.position.expression = s.exprs.position; }
                if (s.exprs.rotation) { ly.transform.rotation.expression = s.exprs.rotation; }
                if (s.exprs.scale) { ly.transform.scale.expression = s.exprs.scale; }
                if (s.exprs.opacity) { ly.transform.opacity.expression = s.exprs.opacity; }
            }
            if (s.effects) {
                for (j = 0; j < s.effects.length; j++) {
                    if (s.effects[j].expr) { ly.property("ADBE Effect Parade").property(s.effects[j].name).property(1).expression = s.effects[j].expr; }
                }
            }
        }
        return map;
    };

    // ------------------------------------------------------- character ----
    // opts: {type, name, size, faceLeft, hose, lineColor, stroke, round, headW, hand}
    A.createCharacter = function (opts) {
        var comp = A.comp(); if (!comp) { return null; }
        app.beginUndoGroup("StickRig: Create Character");
        var P = SR.clone(SR.CHAR_TYPES[opts.type || "man"]);
        P.type = opts.type || "man";
        var N = A.uniqueName(comp, opts.name || P.label);
        var spec = SR.spec(N, P, opts);
        var map = A.buildSpec(comp, spec);
        var ctrl = map[N + " | CTRL"];
        P.ringHash = SR.hash(SR.ser(spec.layers[spec.layers.length - 1].groups));
        ctrl.comment = "STICKRIG " + P.toSource();

        // default pose, static (no keys)
        var sol = SR.solve(SR.POSES.relaxed, P, { hunch: P.hunch || 0 });
        var ch = A.charFromCtrl(comp, ctrl);
        A.writeSolved(ch, sol, 0, false, false);
        var ik = { "IK Hand R": sol.pts.handR, "IK Hand L": sol.pts.handL, "IK Foot R": sol.pts.ankleR, "IK Foot L": sol.pts.ankleL };
        for (var k in ik) { if (ik.hasOwnProperty(k)) { map[N + " | " + k].transform.position.setValue(ik[k]); } }
        map[N + " | IK Foot R"].transform.rotation.setValue(sol.v === "f" ? 180 : 0);

        ctrl.transform.position.setValue([comp.width / 2, comp.height * 0.85]);
        if (opts.size && opts.size !== 100) { ctrl.transform.scale.setValue([opts.size, opts.size]); }

        // flags last (locked layers can't be edited)
        for (var i = 0; i < spec.layers.length; i++) {
            var s = spec.layers[i], ly = map[s.name];
            if (s.guide) { ly.guideLayer = true; }
            if (s.shy) { ly.shy = true; }
            if (s.locked) { ly.locked = true; }
        }
        for (i = 0; i < comp.numLayers; i++) { comp.layer(i + 1).selected = false; }
        ctrl.selected = true;
        A.activeName = N;
        app.endUndoGroup();
        return ch;
    };

    A.charFromCtrl = function (comp, ctrl) {
        var c = ctrl.comment || "";
        if (c.indexOf("STICKRIG ") !== 0) { return null; }
        var P;
        try { P = eval(c.substring(9)); } catch (e) { return null; }
        var N = ctrl.name.substring(0, ctrl.name.length - " | CTRL".length);
        return {
            comp: comp, name: N, ctrl: ctrl, P: P,
            L: function (suffix) { return layerByName(comp, N + " | " + suffix); },
            fx: function (name) { var e = ctrl.property("ADBE Effect Parade").property(name); return e ? e.property(1) : null; }
        };
    };

    // ---- sync: bring a character's layers in line with its settings.
    // Only what changed is rebuilt (content hashes); keys, parenting, attached
    // faces and props are kept. Also adds effects missing on older characters.
    A.featuresOf = function (ch) {
        return SR.featuresFromFx(function (n) { var p = ch.fx(n); return p ? p.valueAtTime(ch.comp.time, true) : undefined; }, ch.P);
    };
    function setExpr(prop, e) { var d = e || ""; if (prop.expression !== d) { prop.expression = d; } }
    A.sync = function (ch) {
        ch = ch || A.getChar(); if (!ch) { return; }
        var comp = ch.comp, spec = SR.spec(ch.name, ch.P, { F: A.featuresOf(ch) });
        var i, j, s, ly, prev = null, want = {}, fxs = ch.ctrl.property("ADBE Effect Parade");
        app.beginUndoGroup("StickRig: Update Rig");
        var cs = spec.layers[spec.layers.length - 1];
        for (j = 0; j < cs.effects.length; j++) {
            var e = cs.effects[j];
            if (!fxs.property(e.name)) {
                fxs.addProperty(FX_TYPES[e.type]).name = e.name;
                if (e.val !== undefined) { fxs.property(e.name).property(1).setValue(e.val); }
                if (e.expr) { fxs.property(e.name).property(1).expression = e.expr; }
            }
        }
        for (i = 0; i < spec.layers.length; i++) {
            s = spec.layers[i];
            want[s.name] = true;
            ly = layerByName(comp, s.name);
            if (!ly) {
                ly = (s.kind === "null") ? comp.layers.addNull() : comp.layers.addShape();
                ly.name = s.name;
                if (s.groups) { buildContents(ly, s.groups); }
                if (s.parent) { ly.parent = layerByName(comp, s.parent); }
                ly.transform.anchorPoint.setValue([0, 0]);
                if (s.pos) { ly.transform.position.setValue(s.pos); }
                ly.transform.rotation.setValue(0);
                ly.transform.scale.setValue([100, 100]);
                if (s.label !== undefined) { try { ly.label = s.label; } catch (e1) { } }
                if (prev) { ly.moveBefore(prev); }
            } else {
                ly.locked = false;
                if (s.ctrl) {
                    var rh = SR.hash(SR.ser(s.groups));
                    if (ch.P.ringHash !== rh) {
                        clearContents(ly);
                        for (j = 0; j < s.groups.length; j++) { buildGroup(function () { return root(ly); }, s.groups[j]); }
                        ch.P.ringHash = rh; ly.comment = "STICKRIG " + ch.P.toSource();
                    }
                } else if (s.groups && ly.comment !== "SRH:" + SR.hash(SR.ser(s.groups))) {
                    clearContents(ly); buildContents(ly, s.groups);
                }
            }
            var ex = s.exprs || {};
            setExpr(ly.transform.position, ex.position); setExpr(ly.transform.rotation, ex.rotation);
            setExpr(ly.transform.scale, ex.scale); setExpr(ly.transform.opacity, ex.opacity);
            ly.guideLayer = !!s.guide; ly.shy = !!s.shy; ly.locked = !!s.locked;
            prev = ly;
        }
        for (i = 0; i < SR.OPTIONAL_LAYERS.length; i++) {
            var on = ch.name + " | " + SR.OPTIONAL_LAYERS[i];
            if (!want[on]) { var old = layerByName(comp, on); if (old) { old.locked = false; old.remove(); } }
        }
        app.endUndoGroup();
    };

    // ---- character manager
    A.activeName = null;
    A.listChars = function (comp) {
        var r = [], i, l;
        comp = comp || A.comp(true);
        if (!comp) { return r; }
        for (i = 1; i <= comp.numLayers; i++) {
            l = comp.layer(i);
            if (/ \| CTRL$/.test(l.name) && (l.comment || "").indexOf("STICKRIG ") === 0) { r.push(l.name.substring(0, l.name.length - 7)); }
        }
        return r;
    };
    A.setActive = function (name) { A.activeName = name; };

    // The active character (picked in the panel), else the selection, else the only one.
    A.getChar = function (quiet) {
        var comp = A.comp(quiet); if (!comp) { return null; }
        if (A.activeName) {
            var act = layerByName(comp, A.activeName + " | CTRL");
            if (act) { var ac = A.charFromCtrl(comp, act); if (ac) { return ac; } }
        }
        var sel = comp.selectedLayers, i, nm, ctrl, all = [];
        for (i = 0; i < sel.length; i++) {
            nm = sel[i].name;
            var cut = nm.indexOf(" | ");
            if (cut > 0) {
                ctrl = layerByName(comp, nm.substring(0, cut) + " | CTRL");
                if (ctrl) { var ch = A.charFromCtrl(comp, ctrl); if (ch) { return ch; } }
            }
        }
        for (i = 1; i <= comp.numLayers; i++) {
            if (/ \| CTRL$/.test(comp.layer(i).name) && A.charFromCtrl(comp, comp.layer(i))) { all.push(comp.layer(i)); }
        }
        if (all.length === 1) { return A.charFromCtrl(comp, all[0]); }
        if (!quiet) { alert(all.length ? "StickRig: pick a character in the Character menu at the top of the panel." : "StickRig: no StickRig character in this comp. Create one first."); }
        return null;
    };

    A.trackProp = function (ch, tr) {
        if (tr.fx) { return ch.fx(tr.fx); }
        var ly = ch.L(tr.layer);
        return ly.transform[tr.prop];
    };
    function charOpt(ch) {
        return {
            headScale: ch.fx("Head Size").value / 100,
            stroke: ch.fx("Line Width").value,
            footScale: ch.fx("Foot Size").value / 100,
            hunch: ch.fx("Hunch").value
        };
    }
    A.charOpt = charOpt;

    // Write a solved pose. keyed=false sets static values when no keys exist.
    A.writeSolved = function (ch, sol, t, keyed, withFace) {
        for (var i = 0; i < SR.TRACKS.length; i++) {
            var tr = SR.TRACKS[i];
            if (tr.face && withFace === false) { continue; }
            var wv = tr.get(sol);
            if (wv === undefined) { continue; }
            setv(A.trackProp(ch, tr), t, wv, keyed);
        }
    };

    // Read the rig's current raw (pre-expression) values at time t.
    A.readRaw = function (ch, t) {
        function v(tr) { return A.trackProp(ch, tr).valueAtTime(t, true); }
        var T = SR.TRACKS, hip = v(T[0]), sq = v(T[2]);
        return {
            hip: [hip[0], hip[1]], b: v(T[1]), sq: [sq[0], sq[1]], s: v(T[3]), h: v(T[4]),
            a: [v(T[5]), v(T[6]), v(T[7]), v(T[8])], l: [v(T[9]), v(T[10]), v(T[11]), v(T[12])],
            foot: [v(T[13]), v(T[14])],
            face: { t: v(T[15]), m: v(T[16]), o: v(T[17]), br: v(T[18]), e: v(T[19]) },
            hg: [Math.round(v(T[20])), Math.round(v(T[21]))]
        };
    };

    // ------------------------------------------------------ keyframing ----
    var KIT = null;
    function easeDims(prop) {
        var t = prop.propertyValueType;
        if (t === PropertyValueType.TwoD_SPATIAL || t === PropertyValueType.ThreeD_SPATIAL) { return 1; }
        if (t === PropertyValueType.TwoD) { return 2; }
        if (t === PropertyValueType.ThreeD) { return 3; }
        return 1;
    }
    A.styleKey = function (prop, k, style) {
        if (!KIT) { KIT = KeyframeInterpolationType; }
        if (style === "hold") { prop.setInterpolationTypeAtKey(k, KIT.HOLD, KIT.HOLD); return; }
        if (style === "linear") { prop.setInterpolationTypeAtKey(k, KIT.LINEAR, KIT.LINEAR); return; }
        prop.setInterpolationTypeAtKey(k, KIT.BEZIER, KIT.BEZIER);
        if (style === "snappy") {
            var n = easeDims(prop), e = [], i;
            for (i = 0; i < n; i++) { e.push(new KeyframeEase(0, 80)); }
            try { prop.setTemporalEaseAtKey(k, e, e); } catch (err) { }
        } else {
            try { prop.setTemporalContinuousAtKey(k, true); prop.setTemporalAutoBezierAtKey(k, true); } catch (err2) { }
        }
        if (prop.isSpatial) {
            try { prop.setSpatialTangentsAtKey(k, [0, 0, 0], [0, 0, 0]); } catch (e3) {
                try { prop.setSpatialTangentsAtKey(k, [0, 0], [0, 0]); } catch (e4) { }
            }
        }
    };
    function unwrapTo(prev, v) {
        if (typeof v !== "number" || typeof prev !== "number") { return v; }
        while (v - prev > 180) { v -= 360; }
        while (v - prev < -180) { v += 360; }
        return v;
    }
    function isAngleTrack(tr) { return !tr.fx && tr.prop === "rotation"; }

    // Write a list of solved poses [{t, sol}] onto all tracks.
    // opts: {style, withFace, mouth:[[t,o]], loop}
    A.writeKeys = function (ch, list, opts) {
        var i, j, tr, prop, times, vals, prev, v;
        for (i = 0; i < SR.TRACKS.length; i++) {
            tr = SR.TRACKS[i];
            if (tr.face && !opts.withFace) { continue; }
            prop = A.trackProp(ch, tr);
            times = []; vals = [];
            prev = isAngleTrack(tr) ? prop.valueAtTime(list[0].t, true) : null;
            for (j = 0; j < list.length; j++) {
                v = tr.get(list[j].sol);
                if (v === undefined) { continue; }
                if (isAngleTrack(tr)) { v = unwrapTo(prev, v); prev = v; }
                times.push(list[j].t); vals.push(v);
            }
            if (!times.length) { continue; }
            if (opts.loop && isAngleTrack(tr) && vals.length > 1) {
                // keep loops seamless: last key equals first exactly
                vals[vals.length - 1] = vals[0] + Math.round((vals[vals.length - 1] - vals[0]) / 360) * 360;
                if (Math.abs(vals[vals.length - 1] - vals[0]) > 0.01) { vals[vals.length - 1] = vals[0]; }
            }
            if (tr.fx === "Mouth Open" && opts.mouth && opts.mouth.length) {
                times = []; vals = [];
                for (j = 0; j < opts.mouth.length; j++) { times.push(opts.mouth[j][0]); vals.push(opts.mouth[j][1]); }
            }
            prop.setValuesAtTimes(times, vals);
            for (j = 0; j < times.length; j++) { A.styleKey(prop, prop.nearestKeyIndex(times[j]), tr.hold ? "hold" : opts.style); }
        }
    };

    // --------------------------------------------------------- poses ------
    // opts: {style, mirror ("swap"|"flip"|null), withFace}
    A.applyPose = function (pose, opts) {
        var ch = A.getChar(); if (!ch) { return; }
        opts = opts || {};
        app.beginUndoGroup("StickRig: Apply Pose");
        var p = pose;
        if (opts.mirror === "swap") { p = SR.swap(p); } else if (opts.mirror === "flip") { p = SR.flip(p); }
        var t = ch.comp.time;
        var sol = SR.solve(p, ch.P, charOpt(ch));
        A.writeKeys(ch, [{ t: t, sol: sol }], { style: opts.style || "snappy", withFace: opts.withFace !== false });
        app.endUndoGroup();
    };

    // ---------------------------------------------------- animations ------
    // opts: {mode:"loop"|"insert", speed, repeats, style, travel, withFace, transition(frames)}
    A.applyAnim = function (anim, opts) {
        var ch = A.getChar(); if (!ch) { return; }
        opts = opts || {};
        var comp = ch.comp, speed = Math.max(0.05, (opts.speed || 100) / 100);
        var co = charOpt(ch);
        var dur = anim.len / SR.FPS_BASE / speed;
        var loopMode = opts.mode === "loop";
        var reps = loopMode ? 1 : Math.max(1, Math.round(opts.repeats || 1));
        var t0 = comp.time;
        var trans = (!loopMode && opts.transition) ? opts.transition * comp.frameDuration : 0;

        app.beginUndoGroup("StickRig: Apply Animation");
        var i, r, k, list = [], mouth = [];
        var tEnd = t0 + trans + dur * reps;
        if (loopMode) {
            A.clearAnim(ch, true);
            ch.fx("Loop Cycle").setValue(1);
        } else {
            ch.fx("Loop Cycle").setValue(0);
            for (i = 0; i < SR.TRACKS.length; i++) {
                var tp = A.trackProp(ch, SR.TRACKS[i]);
                if (trans > 0) {
                    var cur = tp.valueAtTime(t0, true);
                    removeKeys(tp, t0 + 0.0001, tEnd);
                    if (!SR.TRACKS[i].face || opts.withFace !== false) {
                        setv(tp, t0, cur, true);
                        if (SR.TRACKS[i].hold) { A.styleKey(tp, tp.nearestKeyIndex(t0), "hold"); }
                    }
                } else {
                    removeKeys(tp, t0, tEnd);
                }
            }
        }
        for (r = 0; r < reps; r++) {
            for (k = 0; k < anim.keys.length; k++) {
                if (r > 0 && k === 0 && anim.loop) { continue; } // shared seam key
                var f = anim.keys[k][0];
                list.push({ t: t0 + trans + r * dur + f / SR.FPS_BASE / speed, sol: SR.solve(anim.keys[k][1], ch.P, co) });
            }
            if (anim.mouth) {
                for (k = 0; k < anim.mouth.length; k++) {
                    var mt = t0 + trans + r * dur + anim.mouth[k][0] / SR.FPS_BASE / speed;
                    if (mt <= tEnd + 0.0001) { mouth.push([mt, anim.mouth[k][1]]); }
                }
            }
        }
        A.writeKeys(ch, list, { style: opts.style || "smooth", withFace: opts.withFace !== false, mouth: mouth, loop: loopMode && anim.loop });

        // travel (walk/run forward)
        var spd = ch.fx("Travel Speed");
        removeKeys(spd);
        spd.setValue(0);
        if (anim.travel && opts.travel) {
            var stride;
            if (anim.travel.px !== undefined) {
                stride = anim.travel.px * (ch.P.ul + ch.P.ll) / 150; // recorded distance, scaled to this character
            } else {
                var ks = SR.solve(anim.keys[anim.travel.key || 0][1], ch.P, co);
                stride = Math.abs(ks.pts.ankleR[0] - ks.pts.ankleL[0]) * (anim.travel.steps || 2) * (anim.travel.factor || 1);
            }
            var sc = Math.abs(ch.ctrl.transform.scale.value[1]) / 100;
            var pxPerSec = stride * sc / dur;
            if (loopMode) {
                spd.setValue(pxPerSec);
            } else if (ch.fx("Path Follow") && ch.fx("Path Follow").value === 1) {
                // along the path: key the distance travelled instead of the position
                var pd = ch.fx("Path Distance");
                var d0 = pd.valueAtTime(t0 + trans, true);
                pd.setValueAtTime(t0 + trans, d0);
                pd.setValueAtTime(tEnd, d0 + pxPerSec * dur * reps);
                A.styleKey(pd, pd.nearestKeyIndex(t0 + trans), "linear");
                A.styleKey(pd, pd.nearestKeyIndex(tEnd), "linear");
            } else {
                var pos = ch.ctrl.transform.position;
                var p0 = pos.valueAtTime(t0 + trans, true);
                var dir = ch.fx("Face Left").value ? -1 : 1;
                pos.setValueAtTime(t0 + trans, p0);
                var p1 = [p0[0] + dir * pxPerSec * dur * reps, p0[1]];
                if (p0.length > 2) { p1.push(p0[2]); }
                pos.setValueAtTime(tEnd, p1);
                A.styleKey(pos, pos.nearestKeyIndex(t0 + trans), "linear");
                A.styleKey(pos, pos.nearestKeyIndex(tEnd), "linear");
            }
        }
        if (!loopMode) { comp.time = Math.min(comp.duration, tEnd); }
        app.endUndoGroup();
    };

    A.clearAnim = function (ch, inUndo) {
        ch = ch || A.getChar(); if (!ch) { return; }
        if (!inUndo) { app.beginUndoGroup("StickRig: Clear Animation"); }
        var t = ch.comp.time, i, prop, v;
        for (i = 0; i < SR.TRACKS.length; i++) {
            prop = A.trackProp(ch, SR.TRACKS[i]);
            v = prop.valueAtTime(t, true);
            removeKeys(prop);
            prop.setValue(v);
        }
        ch.fx("Loop Cycle").setValue(0);
        removeKeys(ch.fx("Travel Speed")); ch.fx("Travel Speed").setValue(0);
        if (!inUndo) { app.endUndoGroup(); }
    };

    // ----------------------------------------------------------- rig ------
    A.keyAll = function () {
        var ch = A.getChar(); if (!ch) { return; }
        app.beginUndoGroup("StickRig: Key All");
        var t = ch.comp.time;
        for (var i = 0; i < SR.TRACKS.length; i++) {
            var prop = A.trackProp(ch, SR.TRACKS[i]);
            prop.setValueAtTime(t, prop.valueAtTime(t, true));
        }
        app.endUndoGroup();
    };

    A.mirrorPose = function (mode) {
        var ch = A.getChar(); if (!ch) { return; }
        app.beginUndoGroup("StickRig: Mirror Pose");
        var t = ch.comp.time;
        var raw = A.readRaw(ch, t);
        var pose = SR.rawToPose(raw, ch.P, charOpt(ch));
        pose = (mode === "flip") ? SR.flip(pose) : SR.swap(pose);
        A.writeKeys(ch, [{ t: t, sol: SR.solve(pose, ch.P, charOpt(ch)) }], { style: "snappy", withFace: true });
        app.endUndoGroup();
    };

    A.toggleFacing = function () {
        var ch = A.getChar(); if (!ch) { return; }
        app.beginUndoGroup("StickRig: Flip Facing");
        var f = ch.fx("Face Left");
        setv(f, ch.comp.time, f.value ? 0 : 1, false);
        app.endUndoGroup();
    };

    // evaluate a temporary expression on a property and read its value
    function probe(prop, expr, t) {
        var old = prop.expression;
        prop.expression = expr;
        var v = prop.valueAtTime(t, false);
        prop.expression = old;
        return v;
    }

    // limb: key of SR.LIMBS. toIK true = FK->IK (snap target), false = IK->FK.
    A.switchIK = function (limbKey, toIK, animate) {
        var ch = A.getChar(); if (!ch) { return; }
        var lim = SR.LIMBS[limbKey], t = ch.comp.time;
        app.beginUndoGroup("StickRig: IK/FK Switch");
        var w = ch.fx(lim.w);
        var U = ch.L(lim.u).transform.rotation, O = ch.L(lim.lo).transform.rotation;
        var isLeg = limbKey.indexOf("leg") === 0;
        var FT = isLeg ? ch.L(lim.e).transform.rotation : null;
        if (toIK) {
            setv(w, t, 0, animate);
            var G = ch.L(lim.g);
            var gp = probe(G.transform.position, 'parent.fromComp(thisComp.layer("' + ch.name + ' | ' + lim.e + '").toComp([0,0]))', t);
            setv(G.transform.position, t, [gp[0], gp[1]], animate);
            if (isLeg) {
                var ga = probe(G.transform.rotation,
                    'var f=thisComp.layer("' + ch.name + ' | ' + lim.e + '");var q=sub(parent.fromComp(f.toComp([1,0])),parent.fromComp(f.toComp([0,0])));radiansToDegrees(Math.atan2(q[1],q[0]))', t);
                setv(G.transform.rotation, t, ga, animate);
            }
            setv(w, t, 100, animate);
        } else {
            var u = U.valueAtTime(t, false), o = O.valueAtTime(t, false), ft = FT ? FT.valueAtTime(t, false) : 0;
            setv(w, t, 0, animate);
            setv(U, t, u, animate); setv(O, t, o, animate);
            if (FT) { setv(FT, t, ft, animate); }
        }
        app.endUndoGroup();
    };

    // set a CTRL effect on the active character (keys it if it already has keys, or if key=true)
    A.setFx = function (name, v, key) {
        var ch = A.getChar(true); if (!ch) { return; }
        var p = ch.fx(name);
        if (!p) { return; }
        app.beginUndoGroup("StickRig: " + name);
        setv(p, ch.comp.time, v, key);
        if (key) { A.styleKey(p, p.nearestKeyIndex(ch.comp.time), "hold"); }
        app.endUndoGroup();
        if (SR.isStructFx(name)) { A.sync(ch); }
    };
    A.getFx = function (name) {
        var ch = A.getChar(true); if (!ch) { return null; }
        var p = ch.fx(name);
        return p ? p.valueAtTime(ch.comp.time, true) : null;
    };

    // Parent the selected (non-rig) layers to the character's Face Anchor and
    // switch the built-in face off, so an external face rig rides on the head.
    A.attachFace = function () {
        var comp = A.comp(); if (!comp) { return; }
        var ch = A.getChar(); if (!ch) { return; }
        var anchor = ch.L("Face Anchor");
        if (!anchor) { alert("StickRig: this character has no Face Anchor (made with an older version)."); return; }
        var sel = comp.selectedLayers, n = 0, i;
        app.beginUndoGroup("StickRig: Attach Face");
        for (i = 0; i < sel.length; i++) {
            if (sel[i].name.indexOf(" | ") >= 0) { continue; }
            sel[i].parent = anchor;
            n++;
        }
        if (n) { ch.fx("Show Face").setValue(0); }
        app.endUndoGroup();
        if (n) { A.sync(ch); }
        if (!n) { alert("StickRig: select your face layers (not rig layers), then click Attach."); }
    };
    A.detachFace = function () {
        var comp = A.comp(); if (!comp) { return; }
        var ch = A.getChar(); if (!ch) { return; }
        var anchor = ch.L("Face Anchor");
        app.beginUndoGroup("StickRig: Detach Face");
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            if (anchor && l.parent === anchor && l.name.indexOf(" | ") < 0) { l.parent = null; }
        }
        app.endUndoGroup();
    };

    A.toggleRigVisibility = function () {
        var comp = A.comp(); if (!comp) { return; }
        comp.hideShyLayers = !comp.hideShyLayers;
    };

    A.selectControls = function () {
        var ch = A.getChar(); if (!ch) { return; }
        var names = ["CTRL", "IK Hand R", "IK Hand L", "IK Foot R", "IK Foot L"];
        for (var i = 1; i <= ch.comp.numLayers; i++) { ch.comp.layer(i).selected = false; }
        for (i = 0; i < names.length; i++) { var l = ch.L(names[i]); if (l) { l.selected = true; } }
    };

    A.deleteChar = function () {
        var ch = A.getChar(); if (!ch) { return; }
        if (!confirm("Delete character '" + ch.name + "' and all its layers?")) { return; }
        app.beginUndoGroup("StickRig: Delete Character");
        if (A.activeName === ch.name) { A.activeName = null; }
        var pre = ch.name + " | ";
        for (var i = ch.comp.numLayers; i >= 1; i--) {
            var l = ch.comp.layer(i);
            if (l.name.indexOf(pre) === 0) { l.locked = false; l.remove(); }
        }
        app.endUndoGroup();
    };

    // --------------------------------------------------- custom poses -----
    function customFile() {
        var f = new Folder(Folder.userData.fsName + "/StickRig");
        if (!f.exists) { f.create(); }
        return new File(f.fsName + "/custom_poses.txt");
    }
    A.loadCustom = function () {
        var f = customFile();
        if (!f.exists) { return []; }
        f.encoding = "UTF-8"; f.open("r"); var s = f.read(); f.close();
        try { var r = eval(s); return (r instanceof Array) ? r : []; } catch (e) { return []; }
    };
    A.saveCustomList = function (list) {
        var f = customFile();
        f.encoding = "UTF-8"; f.open("w"); f.write(list.toSource()); f.close();
    };
    A.saveCurrentPose = function (name) {
        var ch = A.getChar(); if (!ch) { return false; }
        var raw = A.readRaw(ch, ch.comp.time);
        var pose = SR.rawToPose(raw, ch.P, charOpt(ch));
        pose.n = name || ("Custom " + (new Date()).getTime());
        pose.cat = "Custom";
        var list = A.loadCustom();
        list.push(pose);
        A.saveCustomList(list);
        return true;
    };

    // ------------------------------------------------- custom animations -----
    function dataFile(name) {
        var f = new Folder(Folder.userData.fsName + "/StickRig");
        if (!f.exists) { f.create(); }
        return new File(f.fsName + "/" + name);
    }
    function readList(file) {
        if (!file.exists) { return []; }
        file.encoding = "UTF-8"; file.open("r"); var s = file.read(); file.close();
        try { var r = eval(s); return (r instanceof Array) ? r : []; } catch (e) { return []; }
    }
    function writeData(file, data) { file.encoding = "UTF-8"; file.open("w"); file.write(data.toSource()); file.close(); }
    A.loadCustomAnims = function () { return readList(dataFile("custom_anims.txt")); };
    A.saveCustomAnims = function (list) { writeData(dataFile("custom_anims.txt"), list); };
    A.addCustomAnim = function (an) {
        var list = A.loadCustomAnims();
        an = SR.clone(an); an.cat = "Custom"; an.custom = true;
        list.push(an); A.saveCustomAnims(list);
        return an;
    };

    // Read the rig's final (post-expression) pose at time t: includes IK,
    // loop cycles, transitions and overlap, i.e. what you actually see.
    A.readPost = function (ch, t) {
        function v(tr) { return A.trackProp(ch, tr).valueAtTime(t, false); }
        var T = SR.TRACKS, hip = v(T[0]), sq = v(T[2]);
        var hunch = ch.fx("Hunch") ? ch.fx("Hunch").valueAtTime(t, false) : 0;
        return {
            hip: [hip[0], hip[1]], b: v(T[1]), sq: [sq[0], sq[1]], s: v(T[3]) - hunch, h: v(T[4]),
            a: [v(T[5]), v(T[6]), v(T[7]), v(T[8])], l: [v(T[9]), v(T[10]), v(T[11]), v(T[12])],
            foot: [v(T[13]), v(T[14])],
            face: { t: v(T[15]), m: v(T[16]), o: v(T[17]), br: v(T[18]), e: v(T[19]) },
            hg: [Math.round(v(T[20])), Math.round(v(T[21]))]
        };
    };
    function rawVec(r) {
        return [r.hip[0], r.hip[1], r.b, r.sq[0], r.sq[1], r.s, r.h, r.a[0], r.a[1], r.a[2], r.a[3], r.l[0], r.l[1], r.l[2], r.l[3],
            r.foot[0], r.foot[1], r.face.t, r.face.m, r.face.o, r.face.br, r.face.e];
    }

    // Record the active character's visible motion between t0 and t1 into a
    // reusable animation: sampled at 24 fps, then reduced to the keys needed.
    A.recordAnim = function (name, t0, t1, loop) {
        var ch = A.getChar(); if (!ch) { return null; }
        if (t1 <= t0) { alert("StickRig: the time range is empty."); return null; }
        var step = 1 / SR.FPS_BASE, times = [], raws = [], vecs = [], must = [], t, i;
        for (t = t0; t < t1 - step * 0.5; t += step) { times.push(t); }
        times.push(t1);
        for (i = 0; i < times.length; i++) {
            raws.push(A.readPost(ch, times[i]));
            vecs.push(rawVec(raws[i]));
            must.push(i > 0 && (raws[i].hg[0] !== raws[i - 1].hg[0] || raws[i].hg[1] !== raws[i - 1].hg[1]));
        }
        // unwrap angles so the reducer never sees 359 -> 0 jumps
        for (i = 1; i < vecs.length; i++) {
            for (var d = 2; d < 17; d++) {
                if (d === 3 || d === 4) { continue; }
                while (vecs[i][d] - vecs[i - 1][d] > 180) { vecs[i][d] -= 360; }
                while (vecs[i][d] - vecs[i - 1][d] < -180) { vecs[i][d] += 360; }
            }
        }
        var keep = SR.reduceSamples(times, vecs, 0.35, must);
        var co = A.charOpt(ch), keys = [];
        for (i = 0; i < keep.length; i++) {
            var pose = SR.rawToPose(raws[keep[i]], ch.P, co);
            keys.push([Math.round((times[keep[i]] - t0) * SR.FPS_BASE * 100) / 100, pose]);
        }
        var len = keys[keys.length - 1][0];
        if (loop) { keys[keys.length - 1] = [len, SR.clone(keys[0][1])]; }
        // forward travel of the whole character (CTRL), in man-scale units
        var pos = ch.ctrl.transform.position, sc = Math.abs(ch.ctrl.transform.scale.valueAtTime(t0, true)[1]) / 100 || 1;
        var ls = (ch.P.ul + ch.P.ll) / 150, dist = 0, prevP = pos.valueAtTime(t0, false);
        var pathOn = ch.fx("Path Follow") && ch.fx("Path Follow").value === 1;
        for (i = 1; i < times.length; i++) {
            var pp = pos.valueAtTime(times[i], false);
            dist += pathOn ? Math.sqrt((pp[0] - prevP[0]) * (pp[0] - prevP[0]) + (pp[1] - prevP[1]) * (pp[1] - prevP[1])) : (pp[0] - prevP[0]);
            prevP = pp;
        }
        if (!pathOn && ch.fx("Face Left").value === 1) { dist = -dist; }
        var an = { n: name, len: len, loop: !!loop, keys: keys };
        if (Math.abs(dist) > 1) { an.travel = { px: dist / sc / ls }; }
        return an;
    };

    // Copy the active character's work-area motion onto another character.
    A.copyAnimTo = function (targetName, t0, t1, opts) {
        var src = A.activeName;
        var an = A.recordAnim("Copied from " + src, t0, t1, opts && opts.loop);
        if (!an) { return null; }
        A.setActive(targetName);
        var cur = A.comp(true).time;
        A.comp(true).time = t0;
        A.applyAnim(an, { mode: (opts && opts.loop) ? "loop" : "insert", travel: true, style: "linear", withFace: true, transition: 0 });
        if (opts && opts.loop) { A.comp(true).time = cur; }
        A.setActive(src);
        return an;
    };

    // Sequencer: clips [{anim, repeats, speed}] inserted back to back with blends.
    A.buildSequence = function (clips, opts) {
        var ch = A.getChar(); if (!ch) { return; }
        opts = opts || {};
        for (var i = 0; i < clips.length; i++) {
            A.applyAnim(clips[i].anim, {
                mode: "insert", repeats: clips[i].repeats || 1, speed: clips[i].speed || 100,
                transition: (i === 0 && !opts.blendFirst) ? 0 : (opts.blend || 6),
                style: opts.style || "smooth", travel: opts.travel !== false, withFace: opts.withFace !== false
            });
        }
    };

    // Packs: share custom poses + animations between projects / channels
    A.exportPack = function () {
        var f = File.saveDialog("Export StickRig pack", "StickRig pack:*.txt");
        if (!f) { return; }
        writeData(f, { stickrig: SR.VERSION, poses: A.loadCustom(), anims: A.loadCustomAnims() });
        alert("StickRig: exported " + A.loadCustom().length + " poses and " + A.loadCustomAnims().length + " animations.");
    };
    A.importPack = function () {
        var f = File.openDialog("Import StickRig pack", "StickRig pack:*.txt");
        if (!f) { return; }
        f.encoding = "UTF-8"; f.open("r"); var s = f.read(); f.close();
        var d; try { d = eval(s); } catch (e) { alert("StickRig: not a StickRig pack."); return; }
        if (!d || !d.stickrig) { alert("StickRig: not a StickRig pack."); return; }
        var p = A.loadCustom(), a = A.loadCustomAnims(), i;
        for (i = 0; i < (d.poses || []).length; i++) { p.push(d.poses[i]); }
        for (i = 0; i < (d.anims || []).length; i++) { a.push(d.anims[i]); }
        A.saveCustomList(p); A.saveCustomAnims(a);
        alert("StickRig: imported " + (d.poses || []).length + " poses and " + (d.anims || []).length + " animations.");
    };

    // -------------------------------------------------------- path follow -----
    A.setPathFromSelection = function () {
        var comp = A.comp(); if (!comp) { return; }
        var ch = A.getChar(); if (!ch) { return; }
        var sel = comp.selectedLayers, pl = null, i;
        for (i = 0; i < sel.length; i++) { if (sel[i].name.indexOf(" | ") < 0) { pl = sel[i]; } }
        if (!pl) { alert("StickRig: select a shape layer (path) or a layer with a mask to walk along."); return; }
        app.beginUndoGroup("StickRig: Follow Path");
        ch.fx("Path Layer").setValue(pl.index);
        ch.fx("Path Follow").setValue(1);
        app.endUndoGroup();
        A.sync(ch);
    };
    A.clearPath = function () {
        var ch = A.getChar(); if (!ch) { return; }
        app.beginUndoGroup("StickRig: Stop Path");
        ch.fx("Path Follow").setValue(0);
        app.endUndoGroup();
        A.sync(ch);
    };

    // ---------------------------------------------------------- props -----
    // Simple line-art props sized to the character, placed at its feet.
    A.createProp = function (kind) {
        var ch = A.getChar(true), comp = A.comp(); if (!comp) { return; }
        app.beginUndoGroup("StickRig: Create Prop");
        var P = ch ? ch.P : SR.CHAR_TYPES.man;
        var sc = ch ? Math.abs(ch.ctrl.transform.scale.value[1]) / 100 : 1;
        var dir = (ch && ch.fx("Face Left").value) ? -1 : 1;
        var base = ch ? ch.ctrl.transform.position.value : [comp.width / 2, comp.height * 0.85];
        // chairs/stools go under the hips' current x so they match the sitting pose
        var hipX = ch ? ch.L("Hips").transform.position.valueAtTime(comp.time, true)[0] : 0;
        if (kind === "Chair" || kind === "Stool") { base = [base[0] + hipX * sc * dir, base[1]]; }
        var col = ch ? ch.fx("Line Color").value : [0.08, 0.08, 0.08, 1];
        var lw = ch ? ch.fx("Line Width").value : 8;
        var ly = comp.layers.addShape();
        ly.name = "Prop - " + kind;
        var g = root(ly).addProperty("ADBE Vector Group"); g.name = kind;
        function gc() { return root(ly).property(kind).property("ADBE Vectors Group"); }
        function line(pts, closed) {
            var p = gc().addProperty("ADBE Vector Shape - Group");
            var sh = new Shape(); sh.vertices = pts; sh.closed = !!closed;
            p.property("ADBE Vector Shape").setValue(sh);
        }
        function ell(size, pos) {
            var p = gc().addProperty("ADBE Vector Shape - Ellipse");
            p.property("ADBE Vector Ellipse Size").setValue(size);
            p.property("ADBE Vector Ellipse Position").setValue(pos);
        }
        var seat = P.ll, depth = P.ul * 0.95, H = P.ul + P.ll, fillCol = null;
        if (kind === "Chair") {
            // seat under the hips of the "Chair Sitting" pose (hips at x = -76 man-units)
            var x0 = -P.ul * 0.25, x1 = x0 + depth;
            line([[x1, 0], [x1, -seat], [x0, -seat], [x0, 0]]);
            line([[x0, -seat], [x0 - 4, -seat - P.spine * 0.75]]);
        } else if (kind === "Stool") {
            line([[-depth * 0.4, 0], [-depth * 0.3, -seat]]); line([[depth * 0.4, 0], [depth * 0.3, -seat]]);
            line([[-depth * 0.45, -seat], [depth * 0.45, -seat]]);
        } else if (kind === "Table") {
            var tw = H * 0.9, th = H * 0.5;
            line([[-tw / 2, -th], [tw / 2, -th]]); line([[-tw / 2 + 10, -th], [-tw / 2 + 10, 0]]); line([[tw / 2 - 10, -th], [tw / 2 - 10, 0]]);
        } else if (kind === "Box") {
            var b = P.ul * 0.9;
            line([[-b / 2, 0], [b / 2, 0], [b / 2, -b], [-b / 2, -b]], true); line([[-b / 2, -b * 0.75], [b / 2, -b * 0.75]]);
            fillCol = [0.82, 0.62, 0.4, 1];
        } else if (kind === "Ball") {
            var r = P.headR * 0.8; ell([r * 2, r * 2], [0, -r]); line([[-r, -r], [r, -r]]); fillCol = [1, 1, 1, 1];
        } else if (kind === "Sign") {
            var sw = P.spine * 1.3, sh2 = P.spine * 0.7;
            line([[-sw / 2, -H * 1.6], [sw / 2, -H * 1.6], [sw / 2, -H * 1.6 + sh2], [-sw / 2, -H * 1.6 + sh2]], true);
            line([[0, -H * 1.6 + sh2], [0, -H * 0.7]]); fillCol = [1, 1, 1, 1];
        } else if (kind === "Bed") {
            var bl = H * 1.5, bh = P.ll * 0.6;
            line([[-bl / 2, 0], [-bl / 2, -bh * 2], [-bl / 2, -bh], [bl / 2, -bh], [bl / 2, 0]]); line([[-bl / 2, -bh * 1.3], [-bl / 2 + 60, -bh * 1.3]]);
        }
        var st = gc().addProperty("ADBE Vector Graphic - Stroke");
        st.property("ADBE Vector Stroke Color").setValue(col);
        st.property("ADBE Vector Stroke Width").setValue(lw);
        st.property("ADBE Vector Stroke Line Cap").setValue(2);
        st.property("ADBE Vector Stroke Line Join").setValue(2);
        if (fillCol) { gc().addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue(fillCol); }
        ly.transform.anchorPoint.setValue([0, 0]);
        ly.transform.position.setValue([base[0], base[1]]);
        ly.transform.scale.setValue([100 * sc * dir, 100 * sc]);
        if (ch) { ly.moveAfter(ch.L("Cane") || ch.ctrl); }
        app.endUndoGroup();
        return ly;
    };

    A.attachToHand = function (side) {
        var comp = A.comp(); if (!comp) { return; }
        var sel = comp.selectedLayers, prop = null, i;
        for (i = 0; i < sel.length; i++) { if (sel[i].name.indexOf(" | ") < 0) { prop = sel[i]; } }
        var ch = A.getChar();
        if (!ch || !prop) { alert("StickRig: select the prop layer (and pick the character in the Character menu)."); return; }
        app.beginUndoGroup("StickRig: Attach Prop");
        prop.parent = ch.L("Hand " + side);
        app.endUndoGroup();
    };
    A.detachProp = function () {
        var comp = A.comp(); if (!comp) { return; }
        app.beginUndoGroup("StickRig: Detach Prop");
        var sel = comp.selectedLayers;
        for (var i = 0; i < sel.length; i++) { if (sel[i].name.indexOf(" | ") < 0) { sel[i].parent = null; } }
        app.endUndoGroup();
    };

})(SR.AE);

// ---- ui.jsx ----
// ============================================================================
// StickRig — dockable ScriptUI panel
// ============================================================================
(function (thisObj) {
    var A = SR.AE;
    var win = (thisObj instanceof Panel) ? thisObj
        : new Window("palette", "StickRig " + SR.VERSION, undefined, { resizeable: true });
    win.orientation = "column"; win.alignChildren = ["fill", "top"]; win.spacing = 6; win.margins = 8;

    function row(parent, label, w) {
        var g = parent.add("group"); g.orientation = "row"; g.alignChildren = ["left", "center"]; g.spacing = 6;
        if (label) { var s = g.add("statictext", undefined, label); s.preferredSize.width = w || 70; }
        return g;
    }
    function dd(parent, items, sel) {
        var d = parent.add("dropdownlist", undefined, items);
        d.selection = sel || 0; d.alignment = ["fill", "center"];
        return d;
    }
    function panel(parent, title) {
        var p = parent.add("panel", undefined, title);
        p.alignChildren = ["fill", "top"]; p.margins = [10, 14, 10, 8]; p.spacing = 4;
        return p;
    }
    function num(e, def) { var v = parseFloat(e.text); return isNaN(v) ? def : v; }
    function safe(fn) {
        return function () {
            try { fn.apply(this, arguments); }
            catch (err) { alert("StickRig error:\n" + err.toString() + (err.line ? "\nline " + err.line : "")); }
        };
    }

    // ============================================================ CHARACTER
    var top = row(win, "Character", 62);
    var chList = top.add("dropdownlist", undefined, []);
    chList.alignment = ["fill", "center"]; chList.preferredSize.width = 160;
    var bRefresh = top.add("button", undefined, "Refresh"); bRefresh.preferredSize.width = 60;
    var bSel = top.add("button", undefined, "Select"); bSel.preferredSize.width = 52;
    var lookRefreshers = [];
    function refreshLook() {
        if (!A.getChar(true)) { return; }
        for (var i = 0; i < lookRefreshers.length; i++) { try { lookRefreshers[i](); } catch (e) { } }
    }
    function refreshChars() {
        var names = A.listChars();
        chList.removeAll();
        for (var i = 0; i < names.length; i++) { chList.add("item", names[i]); }
        var pick = -1;
        for (i = 0; i < names.length; i++) { if (names[i] === A.activeName) { pick = i; } }
        if (pick < 0 && names.length) { pick = names.length - 1; }
        if (pick >= 0) { chList.selection = pick; A.setActive(names[pick]); } else { A.setActive(null); }
        refreshLook();
    }
    chList.onChange = function () { if (chList.selection) { A.setActive(chList.selection.text); refreshLook(); try { fillTargets(); } catch (e) { } } };
    bRefresh.onClick = safe(refreshChars);
    bSel.onClick = safe(function () { A.selectControls(); });

    var tabs = win.add("tabbedpanel"); tabs.alignChildren = ["fill", "top"];

    // ================================================================ CREATE
    var tC = tabs.add("tab", undefined, "Create");
    tC.alignChildren = ["fill", "top"]; tC.spacing = 5; tC.margins = 10;
    var typeLabels = [];
    for (var ti = 0; ti < SR.CHAR_ORDER.length; ti++) { typeLabels.push(SR.CHAR_TYPES[SR.CHAR_ORDER[ti]].label); }
    var cType = dd(row(tC, "Character"), typeLabels, 0);
    var cName = row(tC, "Name").add("edittext", undefined, "Man"); cName.alignment = ["fill", "center"];
    cType.onChange = function () { cName.text = cType.selection.text.replace(/\s/g, ""); };
    var cFaceOpt = dd(row(tC, "Face"), ["Built-in face", "No face (I'll attach my own)"], 0);
    var cBody = dd(row(tC, "Body"), SR.BODY_STYLES, 0);
    var cStyle = dd(row(tC, "Limbs"), ["Stick (sharp joints)", "Rubber Hose (bendy)", "Half Bendy"], 0);
    var cHead = dd(row(tC, "Head"), ["Round", "Rounded Square", "Wide Rounded Square"], 0);
    var cHands = dd(row(tC, "Hands"), SR.HAND_STYLES, 0);
    var cFeet = dd(row(tC, "Feet"), SR.FOOT_STYLES, 0);
    var cFace = dd(row(tC, "Facing"), ["Right", "Left"], 0);
    var rS = row(tC, "Size %"); var cSize = rS.add("edittext", undefined, "100"); cSize.characters = 5;
    rS.add("statictext", undefined, "Line"); var cLine = rS.add("edittext", undefined, ""); cLine.characters = 4;
    rS.add("statictext", undefined, "(blank = preset)");
    var lineColor = [0.08, 0.08, 0.08, 1];
    var rCol = row(tC, "Line Color");
    var colBtn = rCol.add("button", undefined, "Pick...");
    var colTxt = rCol.add("statictext", undefined, "#141414"); colTxt.characters = 8;
    colBtn.onClick = function () {
        var hx = Math.round(lineColor[0] * 255) * 65536 + Math.round(lineColor[1] * 255) * 256 + Math.round(lineColor[2] * 255);
        var c = $.colorPicker(hx);
        if (c < 0) { return; }
        lineColor = [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1];
        var s = c.toString(16); while (s.length < 6) { s = "0" + s; }
        colTxt.text = "#" + s;
    };
    var bCreate = tC.add("button", undefined, "Create Character");
    bCreate.onClick = safe(function () {
        var t = SR.CHAR_ORDER[cType.selection.index];
        var hoses = [0, 100, 50];
        var heads = [{ round: 100, headW: 100 }, { round: 55, headW: 100 }, { round: 50, headW: 130 }];
        var h = heads[cHead.selection.index];
        A.createCharacter({
            type: t, name: cName.text, size: num(cSize, 100), faceLeft: cFace.selection.index === 1,
            hose: hoses[cStyle.selection.index], round: h.round, headW: h.headW, face: cFaceOpt.selection.index === 0,
            bodyStyle: cBody.selection.index, handStyle: cHands.selection.index, footStyle: cFeet.selection.index,
            lineColor: lineColor, stroke: cLine.text ? num(cLine, undefined) : undefined
        });
        refreshChars();
    });
    tC.add("statictext", undefined, "All settings live on the red CTRL layer's Effect Controls.");

    // ================================================================== LOOK
    var tL = tabs.add("tab", undefined, "Look");
    tL.alignChildren = ["fill", "top"]; tL.spacing = 5; tL.margins = 10;
    // slider bound to a CTRL effect of the active character
    function fxSlider(parent, lbl, fxName, min, max, def) {
        var r = row(parent, lbl, 86);
        var s = r.add("slider", undefined, def, min, max); s.preferredSize.width = 130;
        var t = r.add("edittext", undefined, String(def)); t.characters = 4;
        s.onChanging = function () { t.text = String(Math.round(s.value * 10) / 10); };
        s.onChange = safe(function () { A.setFx(fxName, Math.round(s.value * 10) / 10); });
        t.onChange = safe(function () { var v = num(t, def); s.value = v; A.setFx(fxName, v); });
        lookRefreshers.push(function () { var v = A.getFx(fxName); if (v !== null) { s.value = v; t.text = String(Math.round(v * 10) / 10); } });
    }
    function fxDrop(parent, lbl, fxName, items) {
        var d = dd(row(parent, lbl, 86), items, 0);
        d.onChange = safe(function () { if (d.selection) { A.setFx(fxName, d.selection.index); } });
        lookRefreshers.push(function () { var v = A.getFx(fxName); if (v !== null) { d.selection = Math.max(0, Math.min(items.length - 1, Math.round(v))); } });
        return d;
    }
    function fxCheck(parent, lbl, fxName) {
        var c = parent.add("checkbox", undefined, lbl);
        c.onClick = safe(function () { A.setFx(fxName, c.value ? 1 : 0); });
        lookRefreshers.push(function () { var v = A.getFx(fxName); if (v !== null) { c.value = v > 0.5; } });
        return c;
    }
    var lbP = panel(tL, "Body & Lines");
    fxSlider(lbP, "Body Style", "Body Style", 0, 3, 0);
    lbP.add("statictext", undefined, "0 Stick · 1 Bean · 2 Box · 3 Muscular (in-between = morph)");
    fxSlider(lbP, "Body Width %", "Body Width", 30, 200, 100);
    fxSlider(lbP, "Rubber Hose", "Rubber Hose", 0, 100, 0);
    fxSlider(lbP, "Spine Curve", "Spine Curve", -100, 100, 0);
    fxSlider(lbP, "Arm Curve", "Arm Curve", -100, 100, 0);
    fxSlider(lbP, "Leg Curve", "Leg Curve", -100, 100, 0);
    fxSlider(lbP, "Body Arc", "Body Arc", -100, 100, 0);
    fxSlider(lbP, "Squash/Stretch", "Squash Stretch", -80, 80, 0);
    fxSlider(lbP, "Line Width", "Line Width", 1, 40, 8);
    fxSlider(lbP, "Line Detail", "Line Detail", 0, 16, 0);
    fxSlider(lbP, "Wobble", "Wobble", 0, 10, 0);
    fxSlider(lbP, "Line Boil", "Line Boil", 0, 6, 0);

    var lhP = panel(tL, "Hands, Feet & Face");
    fxDrop(lhP, "Hand Style", "Hand Style", SR.HAND_STYLES);
    var hpR = fxDrop(lhP, "Hand Pose R", "Hand Pose R", SR.HAND_POSES);
    var hpL = fxDrop(lhP, "Hand Pose L", "Hand Pose L", SR.HAND_POSES);
    var bKeyHand = lhP.add("button", undefined, "Key Hand Poses at Playhead");
    bKeyHand.onClick = safe(function () {
        A.setFx("Hand Pose R", hpR.selection.index, true);
        A.setFx("Hand Pose L", hpL.selection.index, true);
    });
    fxSlider(lhP, "Hand Size %", "Hand Size", 30, 250, 100);
    fxDrop(lhP, "Foot Style", "Foot Style", SR.FOOT_STYLES);
    fxSlider(lhP, "Foot Size %", "Foot Size", 30, 250, 100);
    fxSlider(lhP, "Head Size %", "Head Size", 50, 200, 100);
    var rFace = row(lhP);
    fxCheck(rFace, "Show built-in face", "Show Face");
    fxCheck(rFace, "Face follows turn", "Face Follows Turn");
    var rAtt = row(lhP);
    rAtt.add("button", undefined, "Attach Selected as Face").onClick = safe(function () { A.attachFace(); refreshLook(); });
    rAtt.add("button", undefined, "Detach Face").onClick = safe(function () { A.detachFace(); });

    var lcP = panel(tL, "Controls Display");
    fxSlider(lcP, "Control Size", "Control Size", 4, 100, 26);
    fxSlider(lcP, "Opacity %", "Control Opacity", 0, 100, 100);
    var rCk = row(lcP);
    fxCheck(rCk, "Joints", "Show Joints");
    fxCheck(rCk, "Bones", "Show Bones");
    fxCheck(rCk, "IK Controls", "Show IK Controls");

    // ================================================================= POSES
    var tP = tabs.add("tab", undefined, "Poses");
    tP.alignChildren = ["fill", "top"]; tP.spacing = 6; tP.margins = 10;
    var poseCats = [];
    for (var pi = 0; pi < SR.POSE_CATS.length; pi++) { poseCats.push(SR.POSE_CATS[pi].name); }
    poseCats.push("Custom (Saved)");
    var pCat = dd(row(tP, "Category"), poseCats, 0);
    var pList = tP.add("listbox", undefined, [], { multiselect: false });
    pList.preferredSize.height = 230;
    var pCurrent = [];
    function fillPoses() {
        pList.removeAll();
        var i = pCat.selection.index;
        pCurrent = (i < SR.POSE_CATS.length) ? SR.POSE_CATS[i].poses : A.loadCustom();
        for (var j = 0; j < pCurrent.length; j++) {
            var p = pCurrent[j];
            pList.add("item", p.n + (p.v === "f" ? "   [front]" : ""));
        }
        if (pCurrent.length) { pList.selection = 0; }
    }
    pCat.onChange = fillPoses;
    var pStyle = dd(row(tP, "Easing"), ["Snappy (ease)", "Smooth", "Linear", "Hold (stepped)"], 0);
    var pMirror = dd(row(tP, "Mirror"), ["None", "Swap Sides (side view)", "Flip (front view)"], 0);
    var pFace = tP.add("checkbox", undefined, "Include facial expression"); pFace.value = true;
    var STY = ["snappy", "smooth", "linear", "hold"];
    function applySelPose() {
        if (!pList.selection) { alert("Pick a pose first."); return; }
        A.applyPose(pCurrent[pList.selection.index], {
            style: STY[pStyle.selection.index], withFace: pFace.value,
            mirror: [null, "swap", "flip"][pMirror.selection.index]
        });
    }
    var bPose = tP.add("button", undefined, "Apply Pose at Playhead");
    bPose.onClick = safe(applySelPose);
    pList.onDoubleClick = safe(applySelPose);
    var rCus = row(tP);
    var bSave = rCus.add("button", undefined, "Save Current Pose...");
    var bDel = rCus.add("button", undefined, "Delete Custom");
    bSave.onClick = safe(function () {
        var n = prompt("Name for this pose:", "My Pose");
        if (!n) { return; }
        if (A.saveCurrentPose(n)) { pCat.selection = poseCats.length - 1; fillPoses(); }
    });
    bDel.onClick = safe(function () {
        if (pCat.selection.index !== poseCats.length - 1 || !pList.selection) { alert("Select a pose in the Custom category."); return; }
        var list = A.loadCustom(); list.splice(pList.selection.index, 1); A.saveCustomList(list); fillPoses();
    });

    // ============================================================== ANIMATE
    var tA = tabs.add("tab", undefined, "Animate");
    tA.alignChildren = ["fill", "top"]; tA.spacing = 6; tA.margins = 10;
    var animCats = [];
    for (var ai = 0; ai < SR.ANIM_CATS.length; ai++) { animCats.push(SR.ANIM_CATS[ai].name); }
    animCats.push("Custom (Saved)");
    var aCat = dd(row(tA, "Category"), animCats, 0);
    var aList = tA.add("listbox", undefined, []);
    aList.preferredSize.height = 190;
    var aCurrent = [];
    function fillAnims() {
        aList.removeAll();
        var i = aCat.selection.index;
        aCurrent = (i < SR.ANIM_CATS.length) ? SR.ANIM_CATS[i].anims : A.loadCustomAnims();
        for (var j = 0; j < aCurrent.length; j++) { aList.add("item", aCurrent[j].n + (aCurrent[j].loop ? "   (loop)" : "")); }
        if (aCurrent.length) { aList.selection = 0; }
    }
    aCat.onChange = fillAnims;
    var rMode = row(tA, "Mode");
    var aLoop = rMode.add("radiobutton", undefined, "Loop forever");
    rMode.add("radiobutton", undefined, "Insert at playhead");
    aLoop.value = true;
    var rNum = row(tA, "Speed %");
    var aSpeed = rNum.add("edittext", undefined, "100"); aSpeed.characters = 4;
    rNum.add("statictext", undefined, "Repeats"); var aRep = rNum.add("edittext", undefined, "1"); aRep.characters = 3;
    rNum.add("statictext", undefined, "Blend fr"); var aTr = rNum.add("edittext", undefined, "6"); aTr.characters = 3;
    var aStyle = dd(row(tA, "Easing"), ["Smooth (auto-bezier)", "Snappy (ease)", "Linear", "Stepped (pose-to-pose)"], 0);
    var aFeel = dd(row(tA, "Frame Feel"), ["Full frame rate", "On Twos (12 fps)", "On Threes (8 fps)", "Choppy (6 fps)"], 0);
    var rChk = row(tA);
    var aTravel = rChk.add("checkbox", undefined, "Move forward"); aTravel.value = true;
    var aFaceC = rChk.add("checkbox", undefined, "Animate face"); aFaceC.value = true;
    var ASTY = ["smooth", "snappy", "linear", "hold"], FEEL = [0, 12, 8, 6];
    var bAnim = tA.add("button", undefined, "Apply Animation");
    function animOpts() {
        return {
            mode: aLoop.value ? "loop" : "insert", speed: num(aSpeed, 100), repeats: num(aRep, 1),
            transition: num(aTr, 0), style: ASTY[aStyle.selection.index], travel: aTravel.value, withFace: aFaceC.value
        };
    }
    function applyAnimObj(an) {
        A.applyAnim(an, animOpts());
        A.setFx("Posterize FPS", FEEL[aFeel.selection.index]);
    }
    function applySelAnim() {
        if (!aList.selection) { return; }
        applyAnimObj(aCurrent[aList.selection.index]);
    }
    bAnim.onClick = safe(applySelAnim);
    aList.onDoubleClick = safe(applySelAnim);
    var rAB = row(tA);
    var bClear = rAB.add("button", undefined, "Clear All Animation");
    bClear.onClick = safe(function () { A.clearAnim(); });
    var bDelA = rAB.add("button", undefined, "Delete Custom");
    bDelA.onClick = safe(function () {
        if (aCat.selection.index !== animCats.length - 1 || !aList.selection) { alert("Select an animation in the Custom category."); return; }
        var list = A.loadCustomAnims(); list.splice(aList.selection.index, 1); A.saveCustomAnims(list); fillAnims(); fillMixLists();
    });

    // ================================================================ MOTION
    var tM = tabs.add("tab", undefined, "Motion");
    tM.alignChildren = ["fill", "top"]; tM.spacing = 5; tM.margins = 10;
    var trP = panel(tM, "Transitions between poses (live, keys untouched)");
    fxDrop(trP, "Style", "Transition Style", SR.TRANSITIONS);
    fxSlider(trP, "Strength", "Transition Strength", 0, 100, 50);
    fxSlider(trP, "Bounces", "Transition Bounces", 0.5, 6, 2);
    trP.add("statictext", undefined, "Amount per body part (0 = plain keyframes):");
    fxSlider(trP, "Body %", "Trans Body %", 0, 150, 100);
    fxSlider(trP, "Arms %", "Trans Arms %", 0, 150, 100);
    fxSlider(trP, "Legs %", "Trans Legs %", 0, 150, 100);
    fxSlider(trP, "Head %", "Trans Head %", 0, 150, 100);
    fxSlider(trP, "Overlap (fr)", "Overlap", 0, 6, 0);
    var pthP = panel(tM, "Follow a path");
    pthP.add("statictext", undefined, "Select a shape layer or masked layer, then:");
    var rPth = row(pthP);
    rPth.add("button", undefined, "Follow Selected Path").onClick = safe(function () { A.setPathFromSelection(); refreshLook(); });
    rPth.add("button", undefined, "Stop Following").onClick = safe(function () { A.clearPath(); refreshLook(); });
    fxSlider(pthP, "Start %", "Path Progress", 0, 100, 0);
    fxSlider(pthP, "Height Offset", "Path Offset", -200, 200, 0);
    fxSlider(pthP, "Tilt to Slope %", "Path Tilt", 0, 100, 0);
    var rPc = row(pthP);
    fxCheck(rPc, "Auto face direction", "Path Auto Face");
    fxCheck(rPc, "Loop path", "Path Loop");
    pthP.add("statictext", undefined, "Then apply Walk/Run with 'Move forward' on: speed is stride-synced.");

    // =================================================================== MIX
    var tW = tabs.add("tab", undefined, "Mix");
    tW.alignChildren = ["fill", "top"]; tW.spacing = 5; tW.margins = 10;
    var mixAll = [];
    var mxP = panel(tW, "Layer / blend two animations");
    var mBase = dd(row(mxP, "Base", 60), [], 0);
    var mOver = dd(row(mxP, "With", 60), [], 0);
    var mMode = dd(row(mxP, "How", 60), ["Layer onto body part", "Blend both (crossfade)"], 0);
    var mPart = dd(row(mxP, "Part", 60), SR.PART_NAMES, 1);
    var rAmt = row(mxP, "Amount %", 60); var mAmt = rAmt.add("slider", undefined, 100, 0, 100); mAmt.preferredSize.width = 150;
    var mAmtT = rAmt.add("statictext", undefined, "100"); mAmtT.characters = 4;
    mAmt.onChanging = function () { mAmtT.text = String(Math.round(mAmt.value)); };
    function fillMixLists() {
        mixAll = SR.allAnims(A.loadCustomAnims());
        var keepB = mBase.selection ? mBase.selection.index : 0, keepO = mOver.selection ? mOver.selection.index : 0;
        mBase.removeAll(); mOver.removeAll();
        mOver.add("item", "(none - just modify Base)");
        for (var i = 0; i < mixAll.length; i++) { mBase.add("item", mixAll[i].n); mOver.add("item", mixAll[i].n); }
        mBase.selection = Math.min(keepB, mixAll.length - 1); mOver.selection = Math.min(keepO, mixAll.length);
    }
    var modP = panel(tW, "Modifiers");
    function modField(r, lbl, def) { r.add("statictext", undefined, lbl); var e = r.add("edittext", undefined, String(def)); e.characters = 4; return e; }
    var rm1 = row(modP), rm2 = row(modP);
    var mEnergy = modField(rm1, "Energy %", 100), mStride = modField(rm1, "Stride %", 100), mSwing = modField(rm1, "Arm Swing %", 100);
    var mBounce = modField(rm2, "Bounce %", 100), mLean = modField(rm2, "Lean", 0), mTilt = modField(rm2, "Head Tilt", 0), mMood = modField(rm2, "Mood", 0);
    function buildMix() {
        var base = mixAll[mBase.selection.index], oi = mOver.selection.index, w = mAmt.value / 100, an;
        if (oi === 0) { an = SR.clone(base); }
        else if (mMode.selection.index === 0) { an = SR.layerAnims(base, mixAll[oi - 1], mPart.selection.text, w); }
        else { an = SR.mixAnims(base, mixAll[oi - 1], w); }
        var mods = { energy: num(mEnergy, 100), stride: num(mStride, 100), armSwing: num(mSwing, 100), bounce: num(mBounce, 100), lean: num(mLean, 0), tilt: num(mTilt, 0), mood: num(mMood, 0) };
        return SR.modifyAnim(an, mods);
    }
    var rMx = row(tW);
    rMx.add("button", undefined, "Apply Mix").onClick = safe(function () { applyAnimObj(buildMix()); });
    rMx.add("button", undefined, "Save Mix as Animation...").onClick = safe(function () {
        var an = buildMix(); var n = prompt("Name for the new animation:", an.n);
        if (!n) { return; }
        an.n = n; A.addCustomAnim(an); fillAnims(); fillMixLists();
    });
    tW.add("statictext", undefined, "Apply uses the Animate tab's mode, speed, easing and options.");

    var sqP = panel(tW, "Sequencer");
    var sqList = sqP.add("listbox", undefined, []); sqList.preferredSize.height = 90;
    var seq = [];
    function fillSeq() { sqList.removeAll(); for (var i = 0; i < seq.length; i++) { sqList.add("item", (i + 1) + ". " + seq[i].anim.n + "  x" + seq[i].repeats + "  @" + seq[i].speed + "%"); } }
    var rs1 = row(sqP);
    var sqRep = modField(rs1, "Repeats", 2), sqSpd = modField(rs1, "Speed %", 100), sqBl = modField(rs1, "Blend fr", 6);
    var rs2 = row(sqP);
    rs2.add("button", undefined, "Add Base").onClick = safe(function () { seq.push({ anim: mixAll[mBase.selection.index], repeats: num(sqRep, 1), speed: num(sqSpd, 100) }); fillSeq(); });
    rs2.add("button", undefined, "Add Mix").onClick = safe(function () { seq.push({ anim: buildMix(), repeats: num(sqRep, 1), speed: num(sqSpd, 100) }); fillSeq(); });
    rs2.add("button", undefined, "Remove").onClick = safe(function () { if (sqList.selection) { seq.splice(sqList.selection.index, 1); fillSeq(); } });
    rs2.add("button", undefined, "Up").onClick = safe(function () {
        var i = sqList.selection ? sqList.selection.index : -1;
        if (i > 0) { var t = seq[i]; seq[i] = seq[i - 1]; seq[i - 1] = t; fillSeq(); sqList.selection = i - 1; }
    });
    rs2.add("button", undefined, "Clear").onClick = safe(function () { seq = []; fillSeq(); });
    sqP.add("button", undefined, "Build Sequence at Playhead").onClick = safe(function () {
        if (!seq.length) { alert("Add clips to the sequence first."); return; }
        A.buildSequence(seq, { blend: num(sqBl, 6), style: ASTY[aStyle.selection.index], travel: aTravel.value, withFace: aFaceC.value });
    });

    var rcP = panel(tW, "Save your own animation");
    var rcLoop = rcP.add("checkbox", undefined, "Seamless loop (last frame = first)"); rcLoop.value = true;
    rcP.add("button", undefined, "Save Work Area as Animation...").onClick = safe(function () {
        var comp = A.comp(); if (!comp) { return; }
        var n = prompt("Name for the animation:", "My Animation");
        if (!n) { return; }
        var an = A.recordAnim(n, comp.workAreaStart, comp.workAreaStart + comp.workAreaDuration, rcLoop.value);
        if (an) { A.addCustomAnim(an); aCat.selection = animCats.length - 1; fillAnims(); fillMixLists(); }
    });
    var rCp = row(rcP, "Copy to", 50);
    var cpTarget = rCp.add("dropdownlist", undefined, []); cpTarget.preferredSize.width = 140;
    function fillTargets() {
        cpTarget.removeAll();
        var n = A.listChars();
        for (var i = 0; i < n.length; i++) { if (n[i] !== A.activeName) { cpTarget.add("item", n[i]); } }
        if (cpTarget.items.length) { cpTarget.selection = 0; }
    }
    rCp.add("button", undefined, "Copy Work Area").onClick = safe(function () {
        fillTargets();
        if (!cpTarget.selection) { alert("Create a second character first."); return; }
        var comp = A.comp(); if (!comp) { return; }
        A.copyAnimTo(cpTarget.selection.text, comp.workAreaStart, comp.workAreaStart + comp.workAreaDuration, { loop: rcLoop.value });
    });
    var rPk = row(rcP);
    rPk.add("button", undefined, "Export Pack...").onClick = safe(function () { A.exportPack(); });
    rPk.add("button", undefined, "Import Pack...").onClick = safe(function () { A.importPack(); fillAnims(); fillPoses(); fillMixLists(); });

    // ================================================================== RIG
    var tR = tabs.add("tab", undefined, "Rig");
    tR.alignChildren = ["fill", "top"]; tR.spacing = 6; tR.margins = 10;
    var ikP = panel(tR, "IK / FK (seamless switch)");
    var limbs = [["Arm R", "armR"], ["Arm L", "armL"], ["Leg R", "legR"], ["Leg L", "legL"]];
    var ikAnim = ikP.add("checkbox", undefined, "Keyframe the switch at playhead");
    function ikRow(lbl, key) {
        var r = row(ikP, lbl, 50);
        var b1 = r.add("button", undefined, "To IK"), b2 = r.add("button", undefined, "To FK");
        b1.onClick = safe(function () { A.switchIK(key, true, ikAnim.value); });
        b2.onClick = safe(function () { A.switchIK(key, false, ikAnim.value); });
    }
    for (var li = 0; li < limbs.length; li++) { ikRow(limbs[li][0], limbs[li][1]); }
    var mP = panel(tR, "Posture");
    fxSlider(mP, "Hunch", "Hunch", -20, 40, 0);

    var toolP = panel(tR, "Tools");
    var r1 = row(toolP);
    r1.add("button", undefined, "Key All Bones").onClick = safe(function () { A.keyAll(); });
    r1.add("button", undefined, "Flip Facing").onClick = safe(function () { A.toggleFacing(); });
    var r2 = row(toolP);
    r2.add("button", undefined, "Mirror: Swap Sides").onClick = safe(function () { A.mirrorPose("swap"); });
    r2.add("button", undefined, "Mirror: Flip").onClick = safe(function () { A.mirrorPose("flip"); });
    var r3 = row(toolP);
    r3.add("button", undefined, "Select Controls").onClick = safe(function () { A.selectControls(); });
    r3.add("button", undefined, "Hide/Show Rig Layers").onClick = safe(function () { A.toggleRigVisibility(); });
    toolP.add("button", undefined, "Update Rig (after editing Effect Controls)").onClick = safe(function () { A.sync(); refreshLook(); });
    toolP.add("button", undefined, "Delete Character").onClick = safe(function () { A.deleteChar(); refreshChars(); });

    // ================================================================ PROPS
    var tX = tabs.add("tab", undefined, "Props");
    tX.alignChildren = ["fill", "top"]; tX.spacing = 6; tX.margins = 10;
    tX.add("statictext", undefined, "Props are sized to the active character.");
    var kinds = ["Chair", "Stool", "Table", "Box", "Ball", "Sign", "Bed"];
    var pr = row(tX), cnt = 0;
    for (var ki = 0; ki < kinds.length; ki++) {
        if (cnt === 3) { pr = row(tX); cnt = 0; }
        (function (k) { pr.add("button", undefined, k).onClick = safe(function () { A.createProp(k); }); })(kinds[ki]);
        cnt++;
    }
    var atP = panel(tX, "Attach selected prop to active character");
    var ra = row(atP);
    ra.add("button", undefined, "To Hand R").onClick = safe(function () { A.attachToHand("R"); });
    ra.add("button", undefined, "To Hand L").onClick = safe(function () { A.attachToHand("L"); });
    atP.add("button", undefined, "Detach Selected Props").onClick = safe(function () { A.detachProp(); });

    // ================================================================= init
    fillPoses(); fillAnims(); fillMixLists();
    try { refreshChars(); } catch (e0) { }
    tabs.selection = tC;
    // quiet background refresh when the panel gets focus (never alerts, never re-enters)
    var busy = false;
    win.onActivate = function () {
        if (busy) { return; }
        busy = true;
        try {
            var n = A.listChars();
            if (n.length !== chList.items.length) { refreshChars(); } else if (A.activeName) { refreshLook(); }
        } catch (e1) { }
        busy = false;
    };
    win.onResizing = win.onResize = function () { this.layout.resize(); };
    if (win instanceof Window) { win.center(); win.show(); } else { win.layout.layout(true); win.layout.resize(); }
})(STICKRIG_THIS);

})(this);