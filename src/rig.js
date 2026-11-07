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
            (grp ? TRANS(ref, grp) : '') +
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
    var JOINT_OP = HDR + '(c.effect("Show Joints")(1)==1)?c.effect("Control Opacity")(1):0';
    var BONE_OP = HDR + '(c.effect("Show Bones")(1)==1)?c.effect("Control Opacity")(1)*0.6:0';
    var SIDE_COL = { R: [1, 0.55, 0.1, 1], L: [0.2, 0.6, 1, 1], C: [1, 0.85, 0.1, 1] };
    function bone(name, parent, pos, ex, icon) {
        var g = [];
        if (icon) {
            var k = icon.k || 1;
            g.push({ name: "Joint", opacity: JOINT_OP, items: [
                icon.square ? { t: "rect", size: HDR + 'var s=c.effect("Control Size")(1)*' + k + ';[s,s]', pos: [0, 0], round: 0 }
                    : { t: "ellipse", size: HDR + 'var s=c.effect("Control Size")(1)*' + k + ';[s,s]', pos: [0, 0] },
                { t: "stroke", color: SIDE_COL[icon.side || "C"], width: 2.5 }] });
            if (icon.child) {
                g.push({ name: "Bone", opacity: BONE_OP, items: [
                    { t: "path", expr: 'createPath([[0,0],[' + icon.child[0] + ',' + icon.child[1] + ']],[],[],false);' },
                    { t: "stroke", color: SIDE_COL[icon.side || "C"], width: 2 }] });
            }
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
            'var fl=(c.effect("Foot Style")(1)<0.5)?' + P.foot + '*c.effect("Foot Size")(1)/100:0;\n' +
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
    var torsoOp = HDR + 'c.effect("Body Style")(1)>0.02?100:0';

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
        var sty = HDR + 'var hs=c.effect("Hand Style")(1),hp=Math.round(c.effect("Hand Pose ' + side + '")(1));';
        var HWD = HDR + 'c.effect("Line Width")(1)/(c.effect("Hand Size")(1)/100)';
        var fillC = HDR + '(c.effect("Hand Style")(1)>=2.5)?c.effect("Line Color")(1):c.effect("Hand Fill")(1)';
        groups.push({ name: "Dot", opacity: HDR + '(c.effect("Hand Style")(1)>=0.5&&c.effect("Hand Style")(1)<1.5)?100:0',
            items: [{ t: "ellipse", size: [0.75 * HU, 0.75 * HU], pos: [0, 0.2 * HU] }, fillItem()] });
        for (gi = 0; gi < SR.HAND_GEO.length; gi++) {
            G = SR.HAND_GEO[gi];
            var op = sty + '(hs>=1.5&&hp==' + gi + ')?100:0';
            if (G.creases) {
                var cit = [];
                for (f = 0; f < G.creases.length; f++) { cit.push({ t: "shape", v: srScalePts(G.creases[f], HU), closed: false }); }
                cit.push({ t: "stroke", color: COL, width: HDR + '0.5*c.effect("Line Width")(1)/(c.effect("Hand Size")(1)/100)' });
                groups.push({ name: "Creases " + gi, opacity: sty + '(hs>=1.5&&hs<2.5&&hp==' + gi + ')?100:0', items: cit });
            }
            groups.push({ name: "Palm " + gi, opacity: op, items: [
                { t: "ellipse", size: [G.palm[0][0] * HU, G.palm[0][1] * HU], pos: [G.palm[1][0] * HU, G.palm[1][1] * HU] },
                { t: "stroke", color: COL, width: HWD }, { t: "fill", color: fillC }] });
            var fi = [], fo = [];
            for (f = 0; f < G.fingers.length; f++) {
                fi.push({ t: "shape", v: srScalePts(G.fingers[f], HU), closed: false });
                fo.push({ t: "shape", v: srScalePts(G.fingers[f], HU), closed: false });
            }
            // finger tubes: a fill-coloured stroke over a wider outline stroke
            groups.push({ name: "Finger Fill " + gi, opacity: op, items: fi.concat([{ t: "stroke", color: fillC, width: fw }]) });
            groups.push({ name: "Fingers " + gi, opacity: op, items: fo.concat([{ t: "stroke", color: COL, width: HWD + '*2+' + fw }]) });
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
        var groups = [], k, G, sw = HDR + 'c.effect("Line Width")(1)/(c.effect("Foot Size")(1)/100)';
        for (k = 1; k < SR.FOOT_GEO.length; k++) {
            G = SR.FOOT_GEO[k];
            var op = HDR + 'Math.round(c.effect("Foot Style")(1))==' + k + '?100:0';
            var items = [];
            if (G.lines) {
                var li = [];
                for (var j = 0; j < G.lines.length; j++) { li.push({ t: "shape", v: srScalePts(G.lines[j], FU), closed: false }); }
                li.push({ t: "stroke", color: HDR + 'c.effect("Head Fill")(1)', width: HDR + '0.5*c.effect("Line Width")(1)/(c.effect("Foot Size")(1)/100)' });
                groups.push({ name: "Detail " + k, opacity: op, items: li });
            }
            if (G.ellipse) { items.push({ t: "ellipse", size: [G.ellipse[0][0] * FU, G.ellipse[0][1] * FU], pos: [G.ellipse[1][0] * FU, G.ellipse[1][1] * FU] }); }
            if (G.outline) { var sm = SR.smooth(G.outline, true, FU); items.push({ t: "shape", v: sm.v, i: sm.i, o: sm.o, closed: true }); }
            items.push({ t: "stroke", color: COL, width: sw });
            items.push({ t: "fill", color: G.skin ? HDR + 'c.effect("Head Fill")(1)' : HDR + 'c.effect("Shoe Color")(1)' });
            groups.push({ name: SR.FOOT_STYLES[k], opacity: op, items: items });
        }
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
    function fxOp(name) { return HDR + 'c.effect("' + name + '")(1)==1?100:0'; }
    var headSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2*' + R + '*w,2*' + R + ']';
    var headRound = HDR + 'var w=c.effect("Head Width")(1)/100;' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var hairSize = HDR + 'var w=c.effect("Head Width")(1)/100;[2.36*' + R + '*w,2.5*' + R + ']';
    var hairRound = HDR + 'var w=c.effect("Head Width")(1)/100;1.2*' + R + '*Math.min(w,1)*c.effect("Head Roundness")(1)/100';
    var tuftPath = 'var R=' + R + ';createPath([[-0.05*R,-0.98*R],[0.08*R,-1.38*R],[0.36*R,-1.26*R]],[[0,0],[-0.1*R,0.1*R],[0,0]],[[0.05*R,-0.2*R],[0.1*R,-0.12*R],[0,0]],false);';

    var faceGroups = [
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
            { t: "ellipse", size: eyeSize, pos: eyePos(1) }, fillItem()] }
    ];
    var headGroups = [
        { name: "Head", items: [
            { t: "rect", size: headSize, pos: [0, 0], round: headRound },
            { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Head Fill")(1)')] },
        { name: "Tuft", opacity: fxOp("Hair Tuft"), items: [{ t: "path", expr: tuftPath }, { t: "stroke", color: COL, width: HW }] },
        { name: "Hair", opacity: fxOp("Hair"), items: [
            { t: "rect", size: hairSize, pos: [0, 0.2 * R], round: hairRound },
            { t: "stroke", color: COL, width: HW }, fillItem(HDR + 'c.effect("Hair Color")(1)')] }
    ];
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
        exprs: { opacity: fxOp("Show Face") }, groups: faceGroups
    };
    // anchor for external faces: follows head turn, visible when built-in face is off
    var faceAnchor = {
        name: nm("Face Anchor"), kind: "shape", parent: nm("Head"), guide: true, label: 9,
        exprs: { position: HDR + 'var R=' + R + ';var w=c.effect("Head Width")(1)/100;(c.effect("Face Follows Turn")(1)==1)?[c.effect("Head Turn")(1)/100*R*w*0.42,0]:[0,0]' },
        groups: [{ name: "Anchor", opacity: HDR + '(c.effect("Show Face")(1)==1)?0:c.effect("Control Opacity")(1)', items: [
            { t: "path", expr: 'var R=' + R + ';createPath([[-0.5*R,0],[0.5*R,0]],[],[],false);' },
            { t: "path", expr: 'var R=' + R + ';createPath([[0,-0.5*R],[0,0.5*R]],[],[],false);' },
            { t: "ellipse", size: [R * 0.5, R * 0.5], pos: [0, 0] },
            { t: "stroke", color: [0.9, 0.2, 0.9, 1], width: 2 }] }]
    };

    // ---- stack order bottom -> top (bones were pushed first)
    layers.push({ name: nm("Cane"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        exprs: { opacity: fxOp("Cane") },
        groups: [{ name: "Cane", items: [{ t: "path", expr: canePath }, strokeItem(WIDTH + '*0.8')] }] });
    layers.push(palmArt("L"));
    layers.push(armArt("L"));
    layers.push(shoeArt("L"));
    layers.push(legArt("L"));
    layers.push({ name: nm("Dress"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        exprs: { opacity: fxOp("Dress") },
        groups: [{ name: "Dress", items: [{ t: "path", expr: dressPath }, strokeItem(), fillItem(HDR + 'c.effect("Dress Color")(1)')] }] });
    layers.push({ name: nm("Body"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        groups: [{ name: "Body", items: [{ t: "path", expr: bodyPath }, strokeItem(limbWidth("Spine Width"))] }] });
    layers.push({ name: nm("Torso"), kind: "shape", pos: [0, 0], locked: true, shy: true,
        exprs: { opacity: torsoOp },
        groups: [{ name: "Torso", items: [{ t: "path", expr: torsoPath }, strokeItem(), fillItem(HDR + 'c.effect("Body Fill")(1)')] }] });
    layers.push(head);
    layers.push(face);
    layers.push(faceAnchor);
    layers.push(shoeArt("R"));
    layers.push(legArt("R"));
    layers.push(armArt("R"));
    layers.push(palmArt("R"));

    // ---- IK targets
    function ikTarget(name, col) {
        layers.push({
            name: nm(name), kind: "shape", parent: nm("CTRL"), guide: true, label: col === "R" ? 11 : 8,
            groups: [{ name: "Target", opacity: HDR + '(c.effect("Show IK Controls")(1)==1)?c.effect("Control Opacity")(1):0', items: [
                { t: "ellipse", size: HDR + 'var s=c.effect("Control Size")(1).value;[s,s]', pos: [0, 0] },
                { t: "path", expr: HDR + 'var s=c.effect("Control Size")(1);createPath([[0,0],[s*0.7,0]],[],[],false);' },
                { t: "stroke", color: SIDE_COL[col], width: 3 }] }]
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
            position: TRAVEL + PATHFN + 'var dir=(effect("Face Left")(1)==1)?-1:1;var pa=pathAt();\n' +
                'if(pa){add(pa.p,[0,-effect("Path Offset")(1)]);}else{add(value,[d*dir,0]);}',
            scale: TRAVEL + PATHFN + 'var f=(effect("Face Left")(1)==1)?-1:1;var pa=pathAt();\n' +
                'if(pa&&effect("Path Auto Face")(1)==1&&Math.abs(pa.t[0])>0.0001){f=f*(pa.t[0]<0?-1:1);}\n' +
                'var stv=effect("Squash Stretch")(1)/100;var sy=Math.max(0.2,1+stv*0.5),sx=1/Math.sqrt(sy);\n' +
                '[Math.abs(value[0])*f*sx,value[1]*sy];',
            rotation: TRAVEL + PATHFN + 'var pa=pathAt();var tl=effect("Path Tilt")(1)/100;\n' +
                'if(pa&&tl!=0){var v=pa.t;if(v[0]<0){v=[-v[0],-v[1]];}value+radiansToDegrees(Math.atan2(v[1],v[0]))*tl;}else{value;}'
        },
        groups: [{ name: "Ground", opacity: 'effect("Control Opacity")(1)', items: [
            { t: "ellipse", size: 'var s=effect("Control Size")(1);[s*5.8,s*1.15]', pos: [0, 0] },
            { t: "path", expr: 'var s=effect("Control Size")(1);createPath([[s*2.3,0],[s*3.65,0],[s*3.25,-s*0.3]],[],[],false);' },
            { t: "stroke", color: [1, 0.25, 0.3, 1], width: 3 }] }]
    });

    return { name: N, layers: layers, face: withFace };
};
