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

    // Searchable library browser: search box, category menu (All / ... / Custom),
    // list and a thumbnail of the selected item.
    function browser(parent, catNames, catItems, getCustom, thumbPrefix, listH) {
        var B = { cur: [] };
        var rS0 = row(parent, "Search");
        B.search = rS0.add("edittext", undefined, ""); B.search.alignment = ["fill", "center"]; B.search.preferredSize.width = 180;
        B.count = rS0.add("statictext", undefined, "      "); B.count.characters = 6;
        var cats = ["All"].concat(catNames).concat(["Custom (Saved)"]);
        B.cat = dd(row(parent, "Category"), cats, 1);
        var body = parent.add("group"); body.orientation = "row"; body.alignChildren = ["fill", "top"];
        B.list = body.add("listbox", undefined, []); B.list.preferredSize = [240, listH]; B.list.alignment = ["fill", "fill"];
        B.thumb = body.add("image", undefined, undefined); B.thumb.preferredSize = [64, 70];
        B.isCustom = function () { return B.cat.selection.index === cats.length - 1; };
        B.fill = function () {
            var ci = B.cat.selection.index, src, q = B.search.text, i;
            // typing searches the whole library (unless browsing Custom)
            if (ci === 0 || (q && ci !== cats.length - 1)) { src = []; for (i = 0; i < catItems.length; i++) { src = src.concat(catItems[i]()); } src = src.concat(getCustom()); }
            else if (ci === cats.length - 1) { src = getCustom(); }
            else { src = catItems[ci - 1](); }
            B.cur = q ? SR.search(src, q) : src;
            B.list.removeAll();
            for (i = 0; i < B.cur.length; i++) {
                var it = B.cur[i];
                B.list.add("item", it.n + (it.v === "f" ? "  [front]" : "") + (it.loop ? "  (loop)" : "") + ((q || ci === 0) && it.cat ? "   — " + it.cat : ""));
            }
            B.count.text = String(B.cur.length);
            if (B.cur.length) { B.list.selection = 0; }
        };
        B.selected = function () { return B.list.selection ? B.cur[B.list.selection.index] : null; };
        B.list.onChange = function () {
            var it = B.selected();
            try { B.thumb.image = (it && SR.THUMBS && SR.THUMBS[thumbPrefix + it.id]) ? SR.THUMBS[thumbPrefix + it.id] : undefined; } catch (e) { }
        };
        B.search.onChanging = function () { B.fill(); };
        B.cat.onChange = function () { B.fill(); };
        return B;
    }

    // ================================================================= POSES
    var tP = tabs.add("tab", undefined, "Poses");
    tP.alignChildren = ["fill", "top"]; tP.spacing = 6; tP.margins = 10;
    var poseCatNames = [], poseCatFns = [];
    for (var pi = 0; pi < SR.POSE_CATS.length; pi++) {
        poseCatNames.push(SR.POSE_CATS[pi].name);
        (function (c) { poseCatFns.push(function () { return c.poses; }); })(SR.POSE_CATS[pi]);
    }
    var PB = browser(tP, poseCatNames, poseCatFns, function () { return A.loadCustom(); }, "p:", 210);
    function fillPoses() { PB.fill(); PB.list.onChange(); }
    var pStyle = dd(row(tP, "Easing"), ["Snappy (ease)", "Smooth", "Linear", "Hold (stepped)"], 0);
    var pMirror = dd(row(tP, "Mirror"), ["None", "Swap Sides (side view)", "Flip (front view)"], 0);
    var pFace = tP.add("checkbox", undefined, "Include facial expression"); pFace.value = true;
    var STY = ["snappy", "smooth", "linear", "hold"];
    function applySelPose() {
        if (!PB.selected()) { alert("Pick a pose first."); return; }
        A.applyPose(PB.selected(), {
            style: STY[pStyle.selection.index], withFace: pFace.value,
            mirror: [null, "swap", "flip"][pMirror.selection.index]
        });
    }
    var bPose = tP.add("button", undefined, "Apply Pose at Playhead");
    bPose.onClick = safe(applySelPose);
    PB.list.onDoubleClick = safe(applySelPose);
    var rCus = row(tP);
    var bSave = rCus.add("button", undefined, "Save Current Pose...");
    var bDel = rCus.add("button", undefined, "Delete Custom");
    bSave.onClick = safe(function () {
        var n = prompt("Name for this pose:", "My Pose");
        if (!n) { return; }
        if (A.saveCurrentPose(n)) { PB.cat.selection = PB.cat.items.length - 1; fillPoses(); }
    });
    bDel.onClick = safe(function () {
        if (!PB.isCustom() || !PB.selected()) { alert("Select a pose in the Custom (Saved) category."); return; }
        var list = A.loadCustom(), sel = PB.selected(), k;
        for (k = 0; k < list.length; k++) { if (list[k].n === sel.n) { list.splice(k, 1); break; } }
        A.saveCustomList(list); fillPoses();
    });

    // ============================================================== ANIMATE
    var tA = tabs.add("tab", undefined, "Animate");
    tA.alignChildren = ["fill", "top"]; tA.spacing = 6; tA.margins = 10;
    var animCatNames = [], animCatFns = [];
    for (var ai = 0; ai < SR.ANIM_CATS.length; ai++) {
        animCatNames.push(SR.ANIM_CATS[ai].name);
        (function (c) { animCatFns.push(function () { return c.anims; }); })(SR.ANIM_CATS[ai]);
    }
    var AB = browser(tA, animCatNames, animCatFns, function () { return A.loadCustomAnims(); }, "a:", 170);
    function fillAnims() { AB.fill(); AB.list.onChange(); }
    var rMode = row(tA, "Mode");
    var aLoop = rMode.add("radiobutton", undefined, "Loop forever");
    rMode.add("radiobutton", undefined, "Insert at playhead");
    aLoop.value = true;
    var rNum = row(tA, "Speed %");
    var aSpeed = rNum.add("edittext", undefined, "100"); aSpeed.characters = 4;
    rNum.add("statictext", undefined, "Repeats"); var aRep = rNum.add("edittext", undefined, "1"); aRep.characters = 3;
    rNum.add("statictext", undefined, "Blend fr"); var aTr = rNum.add("edittext", undefined, "6"); aTr.characters = 3;
    var aStyle = dd(row(tA, "Easing"), ["Auto (animation's own)", "Smooth (auto-bezier)", "Snappy (ease)", "Linear", "Stepped (pose-to-pose)"], 0);
    var aFeel = dd(row(tA, "Frame Feel"), ["Full frame rate", "On Twos (12 fps)", "On Threes (8 fps)", "Choppy (6 fps)"], 0);
    var rChk = row(tA);
    var aTravel = rChk.add("checkbox", undefined, "Move forward"); aTravel.value = true;
    var aFaceC = rChk.add("checkbox", undefined, "Animate face"); aFaceC.value = true;
    var ASTY = ["auto", "smooth", "snappy", "linear", "hold"], FEEL = [0, 12, 8, 6];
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
        if (!AB.selected()) { alert("Pick an animation first."); return; }
        applyAnimObj(AB.selected());
    }
    bAnim.onClick = safe(applySelAnim);
    AB.list.onDoubleClick = safe(applySelAnim);
    var rAB = row(tA);
    var bClear = rAB.add("button", undefined, "Clear All Animation");
    bClear.onClick = safe(function () { A.clearAnim(); });
    var bDelA = rAB.add("button", undefined, "Delete Custom");
    bDelA.onClick = safe(function () {
        if (!AB.isCustom() || !AB.selected()) { alert("Select an animation in the Custom (Saved) category."); return; }
        var list = A.loadCustomAnims(), sel = AB.selected(), k;
        for (k = 0; k < list.length; k++) { if (list[k].n === sel.n) { list.splice(k, 1); break; } }
        A.saveCustomAnims(list); fillAnims(); fillMixLists();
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
        if (an) { A.addCustomAnim(an); AB.cat.selection = AB.cat.items.length - 1; fillAnims(); fillMixLists(); }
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
})(this);
