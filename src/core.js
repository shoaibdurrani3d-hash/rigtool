// ============================================================================
// StickRig core — shared by After Effects (ExtendScript, ES3) and Node tools.
// Keep this file ES3: no let/const, no arrow functions, no trailing commas,
// no Array.prototype.map/forEach/indexOf, no JSON.
// ============================================================================
var SR = {};
SR.VERSION = "1.0.0";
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
        face: { t: q.t, m: q.m, o: q.o, br: q.br, e: q.e }, pts: pts, v: q.v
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
    { layer: "CTRL", fx: "Eyelids", face: true, get: function (s) { return s.face.e; } }
];

// --------------------------------------------------------- rig spec ---------
// Pure description of every layer, parent, transform, effect and expression.
// After Effects code instantiates it; Node tools evaluate it for testing.
SR.LIMBS = {
    armR: { u: "Arm R1", lo: "Arm R2", e: "Hand R", g: "IK Hand R", w: "IK Arm R", fl: "IK Flip Arm R", sg: 1 },
    armL: { u: "Arm L1", lo: "Arm L2", e: "Hand L", g: "IK Hand L", w: "IK Arm L", fl: "IK Flip Arm L", sg: 1 },
    legR: { u: "Leg R1", lo: "Leg R2", e: "Foot R", g: "IK Foot R", w: "IK Leg R", fl: "IK Flip Leg R", sg: -1 },
    legL: { u: "Leg L1", lo: "Leg L2", e: "Foot L", g: "IK Foot L", w: "IK Leg L", fl: "IK Flip Leg L", sg: -1 }
};

SR.spec = function (N, P, look) {
    look = look || {};
    var layers = [];
    function nm(s) { return N + " | " + s; }
    function lref(s) { return 'thisComp.layer("' + nm(s) + '")'; }
    var HDR = 'var c=' + lref("CTRL") + ';\n';
    var SC = 'var sc=length(sub(c.toComp([0,100]),c.toComp([0,0])))/100;\n';
    var BOIL = 'var bo=c.effect("Line Boil")(1)*sc;\n' +
        'function J(p,i){if(bo<=0){return p;}seedRandom(Math.floor(time*8)*17+i,true);return add(p,[random(-bo,bo),random(-bo,bo)]);}\n';
    var COL = HDR + 'c.effect("Line Color")(1)';
    var WIDTH = HDR + SC + 'c.effect("Line Width")(1)*sc';

    // FK value with loop-cycle wrap, overlap delay and posterize (stepped) time.
    function wrap(ref, level) {
        return 'var fps=' + ref + '.effect("Posterize FPS")(1);\n' +
            'var lp=' + ref + '.effect("Loop Cycle")(1)==1;\n' +
            'var tt=time-' + ref + '.effect("Overlap")(1)*thisComp.frameDuration*' + level + ';\n' +
            'if(fps>0){tt=Math.floor(tt*fps+0.0001)/fps;}\n' +
            'var fk=value;\n' +
            'if(numKeys>0){\n' +
            ' if(lp&&numKeys>1){var k1=key(1).time,kn=key(numKeys).time,du=kn-k1;\n' +
            '  if(du>0){if(tt>kn){tt=k1+((tt-k1)%du);}else if(tt<k1){tt=kn-((k1-tt)%du);}}}\n' +
            ' fk=valueAtTime(tt);\n' +
            '}\n';
    }
    function fkExpr(level, tail) { return HDR + wrap("c", level) + (tail || 'fk;'); }

    function ikExpr(lim, isUpper, level) {
        return HDR + wrap("c", level) +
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
        return HDR + wrap("c", 0) +
            'var w=c.effect("' + lim.w + '")(1)/100;\n' +
            'if(w>0){\nvar G=' + lref(lim.g) + ';\n' +
            'function ang(L,v){var q=sub(c.fromComp(L.toComp(v)),c.fromComp(L.toComp([0,0])));return radiansToDegrees(Math.atan2(q[1],q[0]));}\n' +
            'var ik=ang(G,[1,0])-(ang(parent,[0,1])-90);\n' +
            'while(ik-fk>180){ik-=360;}while(ik-fk<-180){ik+=360;}\n' +
            'fk+(ik-fk)*w;\n}else{fk;}';
    }

    function bone(name, parent, pos, ex) {
        layers.push({ name: nm(name), kind: "null", parent: nm(parent), pos: pos, shy: true, label: 0, exprs: ex || {} });
    }

    // ---- bones (bottom of the stack)
    bone("Hips", "CTRL", [0, -(P.ul + P.ll)], {
        position: fkExpr(0), rotation: fkExpr(0), scale: fkExpr(0)
    });
    bone("Spine", "Hips", [0, 0], { rotation: fkExpr(0, 'fk+c.effect("Hunch")(1);') });
    bone("Chest", "Spine", [0, -P.spine]);
    bone("Neck", "Chest", [0, 0], { rotation: fkExpr(1) });
    var L = SR.LIMBS;
    bone("Arm R1", "Chest", [0, 0], { rotation: ikExpr(L.armR, true, 1) });
    bone("Arm R2", "Arm R1", [0, P.ua], { rotation: ikExpr(L.armR, false, 2) });
    bone("Hand R", "Arm R2", [0, P.la]);
    bone("Arm L1", "Chest", [0, 0], { rotation: ikExpr(L.armL, true, 1) });
    bone("Arm L2", "Arm L1", [0, P.ua], { rotation: ikExpr(L.armL, false, 2) });
    bone("Hand L", "Arm L2", [0, P.la]);
    bone("Leg R1", "Hips", [0, 0], { rotation: ikExpr(L.legR, true, 0) });
    bone("Leg R2", "Leg R1", [0, P.ul], { rotation: ikExpr(L.legR, false, 0) });
    bone("Foot R", "Leg R2", [0, P.ll], { rotation: footExpr(L.legR) });
    bone("Leg L1", "Hips", [0, 0], { rotation: ikExpr(L.legL, true, 0) });
    bone("Leg L2", "Leg L1", [0, P.ul], { rotation: ikExpr(L.legL, false, 0) });
    bone("Foot L", "Leg L2", [0, P.ll], { rotation: footExpr(L.legL) });

    // ---- art layers
    function strokeItem(w) { return { t: "stroke", color: COL, width: w || WIDTH }; }
    function fillItem(colExpr) { return { t: "fill", color: colExpr || COL }; }

    function armArt(side) {
        var u = "Arm " + side + "1", lo = "Arm " + side + "2", e = "Hand " + side;
        var path = HDR + SC + BOIL +
            'var A=fromComp(J(' + lref(u) + '.toComp([0,0]),1)),B=fromComp(J(' + lref(lo) + '.toComp([0,0]),2)),E=fromComp(J(' + lref(e) + '.toComp([0,0]),3));\n' +
            'var k=c.effect("Rubber Hose")(1)/100;var t=mul(sub(E,A),0.3*k);\n' +
            'createPath([A,B,E],[[0,0],mul(t,-1),[0,0]],[[0,0],t,[0,0]],false);';
        return {
            name: nm("Arm " + side), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [
                {
                    name: "Hand", opacity: HDR + 'c.effect("Hand Size")(1)>0?100:0',
                    items: [
                        { t: "ellipse", size: HDR + SC + 'var s=c.effect("Hand Size")(1)*sc;[s,s]', pos: 'fromComp(' + lref(e) + '.toComp([0,0]))' },
                        fillItem()
                    ]
                },
                { name: "Limb", items: [{ t: "path", expr: path }, strokeItem()] }
            ]
        };
    }
    function legArt(side) {
        var u = "Leg " + side + "1", lo = "Leg " + side + "2", e = "Foot " + side;
        var path = HDR + SC + BOIL +
            'var fl=' + P.foot + '*c.effect("Foot Size")(1)/100;\n' +
            'var F=' + lref(e) + ';\n' +
            'var A=fromComp(J(' + lref(u) + '.toComp([0,0]),4)),B=fromComp(J(' + lref(lo) + '.toComp([0,0]),5)),E=fromComp(J(F.toComp([0,0]),6)),T=fromComp(F.toComp([fl,0]));\n' +
            'var k=c.effect("Rubber Hose")(1)/100;var t=mul(sub(E,A),0.3*k);\n' +
            'createPath([A,B,E,T],[[0,0],mul(t,-1),[0,0],[0,0]],[[0,0],t,[0,0],[0,0]],false);';
        return {
            name: nm("Leg " + side), kind: "shape", pos: [0, 0], locked: true, shy: true,
            groups: [{ name: "Limb", items: [{ t: "path", expr: path }, strokeItem()] }]
        };
    }

    var bodyPath = HDR + SC + BOIL +
        'var H=fromComp(J(' + lref("Hips") + '.toComp([0,0]),7)),C=fromComp(J(' + lref("Chest") + '.toComp([0,0]),8)),Nt=fromComp(' + lref("Neck") + '.toComp([0,-' + P.neck + ']));\n' +
        'var k=c.effect("Rubber Hose")(1)/100;var t=mul(sub(Nt,H),0.18*k);\n' +
        'createPath([H,C,Nt],[[0,0],mul(t,-1),[0,0]],[[0,0],t,[0,0]],false);';

    var dressPath = HDR + SC +
        'var H=' + lref("Hips") + '.toComp([0,0]),C=' + lref("Chest") + '.toComp([0,0]);\n' +
        'var KR=' + lref("Leg R2") + '.toComp([0,0]),KL=' + lref("Leg L2") + '.toComp([0,0]);\n' +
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
        'var h=' + lref("Hand R") + '.toComp([0,0]),g=c.toComp([0,0]);\n' +
        'var dir=(c.toComp([1,0])[0]<g[0])?-1:1;\n' +
        'createPath([fromComp(add(h,[dir*14*sc,4*sc])),fromComp(add(h,[dir*8*sc,-9*sc])),fromComp(h),fromComp([h[0],g[1]])],[],[],false);';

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
    function fxOp(name) { return HDR + 'c.effect("' + name + '")(1)==1?100:0'; }
    var headSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2*' + R + '*w,2*' + R + ']';
    var headRound = HDR + 'var w=c.effect("Head Width")(1)/100;' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var hairSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2.36*' + R + '*w,2.5*' + R + ']';
    var hairRound = HDR + 'var w=c.effect("Head Width")(1)/100;1.2*' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var tuftPath = 'var R=' + R + ';createPath([[-0.05*R,-0.98*R],[0.08*R,-1.38*R],[0.36*R,-1.26*R]],[[0,0],[-0.1*R,0.1*R],[0,0]],[[0.05*R,-0.2*R],[0.1*R,-0.12*R],[0,0]],false);';

    var head = {
        name: nm("Head"), kind: "shape", parent: nm("Neck"), locked: true, shy: true,
        exprs: {
            position: HDR + 'var hs=c.effect("Head Size")(1)/100;[0,-(' + P.neck + '+' + R + '*hs)]',
            scale: HDR + 'var hs=c.effect("Head Size")(1);[hs,hs]'
        },
        groups: [
            { name: "Glasses", opacity: fxOp("Glasses"), items: [
                { t: "ellipse", size: 'var R=' + R + ';[0.44*R,0.4*R]', pos: eyePos(-1) },
                { t: "ellipse", size: 'var R=' + R + ';[0.44*R,0.4*R]', pos: eyePos(1) },
                { t: "path", expr: bridgePath },
                { t: "stroke", color: COL, width: HW2 }] },
            { name: "Mustache", opacity: fxOp("Mustache"), items: [{ t: "path", expr: stachePath }, fillItem()] },
            { name: "Brows", opacity: browOp, items: [
                { t: "path", expr: browPath(-1) }, { t: "path", expr: browPath(1) },
                { t: "stroke", color: COL, width: HW2 }] },
            { name: "Mouth", opacity: mouthOp, items: [{ t: "path", expr: mouthPath }, { t: "stroke", color: COL, width: HW2 }] },
            { name: "Mouth Open", opacity: openOp, items: [{ t: "ellipse", size: openSize, pos: openPos }, fillItem()] },
            { name: "Eyes", items: [
                { t: "ellipse", size: eyeSize, pos: eyePos(-1) },
                { t: "ellipse", size: eyeSize, pos: eyePos(1) }, fillItem()] },
            { name: "Head", items: [
                { t: "rect", size: headSize, pos: [0, 0], round: headRound },
                { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Head Fill")(1)')] },
            { name: "Tuft", opacity: fxOp("Hair Tuft"), items: [{ t: "path", expr: tuftPath }, { t: "stroke", color: COL, width: HW }] },
            { name: "Hair", opacity: fxOp("Hair"), items: [
                { t: "rect", size: hairSize, pos: [0, 0.2 * R], round: hairRound },
                { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Hair Color")(1)')] }
        ]
    };

    // stack order bottom -> top
    layers.push({ name: nm("Cane"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        exprs: { opacity: fxOp("Cane") },
        groups: [{ name: "Cane", items: [{ t: "path", expr: canePath }, strokeItem(WIDTH + '*0.8')] }] });
    layers.push(armArt("L"));
    layers.push(legArt("L"));
    layers.push({ name: nm("Dress"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        exprs: { opacity: fxOp("Dress") },
        groups: [{ name: "Dress", items: [{ t: "path", expr: dressPath }, strokeItem(), fillItem(HDR + 'c.effect("Dress Color")(1)')] }] });
    layers.push({ name: nm("Body"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        groups: [{ name: "Body", items: [{ t: "path", expr: bodyPath }, strokeItem()] }] });
    layers.push(head);
    layers.push(legArt("R"));
    layers.push(armArt("R"));

    // ---- IK targets (guide layers, positioned by caller from the default pose)
    function ikTarget(name, col) {
        layers.push({
            name: nm(name), kind: "shape", parent: nm("CTRL"), guide: true, label: col === "R" ? 11 : 8,
            groups: [{ name: "Target", items: [
                { t: "ellipse", size: [26, 26], pos: [0, 0] },
                { t: "path", expr: 'createPath([[0,0],[18,0]],[],[],false);' },
                { t: "stroke", color: col === "R" ? [1, 0.55, 0.1, 1] : [0.2, 0.6, 1, 1], width: 3 }] }]
        });
    }
    ikTarget("IK Foot L", "L");
    ikTarget("IK Foot R", "R");
    ikTarget("IK Hand L", "L");
    ikTarget("IK Hand R", "R");

    // ---- master controller (top)
    var A = P.acc || {};
    var loopFx = wrap("thisLayer", 0) + 'fk;';
    var effects = [
        { type: "checkbox", name: "Face Left", val: look.faceLeft ? 1 : 0 },
        { type: "checkbox", name: "Loop Cycle", val: 0 },
        { type: "slider", name: "Travel Speed", val: 0 },
        { type: "slider", name: "Line Width", val: look.stroke || P.stroke },
        { type: "color", name: "Line Color", val: look.lineColor || [0.08, 0.08, 0.08, 1] },
        { type: "color", name: "Head Fill", val: look.headFill || [1, 1, 1, 1] },
        { type: "color", name: "Hair Color", val: look.hairColor || [0.18, 0.12, 0.08, 1] },
        { type: "color", name: "Dress Color", val: look.dressColor || [0.85, 0.25, 0.35, 1] },
        { type: "slider", name: "Rubber Hose", val: look.hose || 0 },
        { type: "slider", name: "Head Size", val: 100 },
        { type: "slider", name: "Head Width", val: look.headW || P.headW },
        { type: "slider", name: "Head Roundness", val: (look.round !== undefined) ? look.round : P.round },
        { type: "slider", name: "Hand Size", val: look.hand || 0 },
        { type: "slider", name: "Foot Size", val: 100 },
        { type: "slider", name: "Head Turn", val: 0, expr: loopFx },
        { type: "slider", name: "Mood", val: 25, expr: loopFx },
        { type: "slider", name: "Mouth Open", val: 0, expr: loopFx },
        { type: "slider", name: "Brow", val: 0, expr: loopFx },
        { type: "slider", name: "Eyelids", val: 0, expr: loopFx },
        { type: "checkbox", name: "Auto Blink", val: 1 },
        { type: "slider", name: "Hunch", val: P.hunch || 0 },
        { type: "checkbox", name: "Show Brows", val: A.brows ? 1 : 0 },
        { type: "checkbox", name: "Hair", val: A.hair ? 1 : 0 },
        { type: "checkbox", name: "Hair Tuft", val: A.tuft ? 1 : 0 },
        { type: "checkbox", name: "Glasses", val: A.glasses ? 1 : 0 },
        { type: "checkbox", name: "Mustache", val: A.mustache ? 1 : 0 },
        { type: "checkbox", name: "Dress", val: A.dress ? 1 : 0 },
        { type: "checkbox", name: "Cane", val: A.cane ? 1 : 0 },
        { type: "slider", name: "IK Arm R", val: 0 },
        { type: "slider", name: "IK Arm L", val: 0 },
        { type: "slider", name: "IK Leg R", val: 0 },
        { type: "slider", name: "IK Leg L", val: 0 },
        { type: "checkbox", name: "IK Flip Arm R", val: 0 },
        { type: "checkbox", name: "IK Flip Arm L", val: 0 },
        { type: "checkbox", name: "IK Flip Leg R", val: 0 },
        { type: "checkbox", name: "IK Flip Leg L", val: 0 },
        { type: "slider", name: "Overlap", val: 0 },
        { type: "slider", name: "Posterize FPS", val: 0 },
        { type: "slider", name: "Line Boil", val: 0 }
    ];
    layers.push({
        name: nm("CTRL"), kind: "shape", guide: true, label: 1, ctrl: true, effects: effects,
        exprs: {
            position: 'var fps=effect("Posterize FPS")(1);var tt=time;if(fps>0){tt=Math.floor(tt*fps+0.0001)/fps;}\n' +
                'var S=effect("Travel Speed")(1);var dir=(effect("Face Left")(1)==1)?-1:1;var d=0;\n' +
                'if(S.numKeys>0){var st=thisComp.frameDuration*2;for(var x=0;x<tt;x+=st){d+=S.valueAtTime(x)*st;}}else{d=S.value*tt;}\n' +
                'add(value,[d*dir,0]);',
            scale: 'var f=(effect("Face Left")(1)==1)?-1:1;[Math.abs(value[0])*f,value[1]];'
        },
        groups: [{ name: "Ground", items: [
            { t: "ellipse", size: [150, 30], pos: [0, 0] },
            { t: "path", expr: 'createPath([[60,0],[95,0],[85,-8]],[],[],false);' },
            { t: "stroke", color: [1, 0.25, 0.3, 1], width: 3 }] }]
    });

    return { name: N, layers: layers };
};
