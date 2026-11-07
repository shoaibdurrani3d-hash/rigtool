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
    function num(e, def) { var v = parseFloat(e.text); return isNaN(v) ? def : v; }
    function safe(fn) {
        return function () {
            try { fn.apply(this, arguments); }
            catch (err) { alert("StickRig error:\n" + err.toString() + (err.line ? "\nline " + err.line : "")); }
        };
    }

    var header = win.add("statictext", undefined, "StickRig " + SR.VERSION + "  —  stick figure rigging & animation");
    var tabs = win.add("tabbedpanel"); tabs.alignChildren = ["fill", "top"];

    // ================================================================ CREATE
    var tC = tabs.add("tab", undefined, "Create");
    tC.alignChildren = ["fill", "top"]; tC.spacing = 6; tC.margins = 10;
    var typeLabels = [];
    for (var ti = 0; ti < SR.CHAR_ORDER.length; ti++) { typeLabels.push(SR.CHAR_TYPES[SR.CHAR_ORDER[ti]].label); }
    var cType = dd(row(tC, "Character"), typeLabels, 0);
    var cName = row(tC, "Name").add("edittext", undefined, "Man"); cName.alignment = ["fill", "center"];
    cType.onChange = function () { cName.text = cType.selection.text.replace(/\s/g, ""); };
    var cStyle = dd(row(tC, "Limbs"), ["Stick (sharp joints)", "Rubber Hose (bendy)", "Half Bendy"], 0);
    var cHead = dd(row(tC, "Head"), ["Round", "Rounded Square", "Wide Rounded Square"], 0);
    var cHands = dd(row(tC, "Hands"), ["None (plain lines)", "Dot Hands"], 0);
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
            hose: hoses[cStyle.selection.index], round: h.round, headW: h.headW,
            hand: cHands.selection.index === 1 ? 14 : 0, lineColor: lineColor,
            stroke: cLine.text ? num(cLine, undefined) : undefined
        });
    });
    tC.add("statictext", undefined, "Tip: everything is driven from the red CTRL layer's", undefined);
    tC.add("statictext", undefined, "Effect Controls (colors, head, face, IK, style).");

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
    var aCat = dd(row(tA, "Category"), animCats, 0);
    var aList = tA.add("listbox", undefined, []);
    aList.preferredSize.height = 190;
    function fillAnims() {
        aList.removeAll();
        var an = SR.ANIM_CATS[aCat.selection.index].anims;
        for (var j = 0; j < an.length; j++) { aList.add("item", an[j].n + (an[j].loop ? "   (loop)" : "")); }
        aList.selection = 0;
    }
    aCat.onChange = fillAnims;
    var rMode = row(tA, "Mode");
    var aLoop = rMode.add("radiobutton", undefined, "Loop forever");
    var aIns = rMode.add("radiobutton", undefined, "Insert at playhead");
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
    function applySelAnim() {
        if (!aList.selection) { return; }
        var an = SR.ANIM_CATS[aCat.selection.index].anims[aList.selection.index];
        A.applyAnim(an, {
            mode: aLoop.value ? "loop" : "insert", speed: num(aSpeed, 100), repeats: num(aRep, 1),
            transition: num(aTr, 0), style: ASTY[aStyle.selection.index], travel: aTravel.value, withFace: aFaceC.value
        });
        var ch = A.getChar(true);
        if (ch) { ch.fx("Posterize FPS").setValue(FEEL[aFeel.selection.index]); }
    }
    bAnim.onClick = safe(applySelAnim);
    aList.onDoubleClick = safe(applySelAnim);
    var bClear = tA.add("button", undefined, "Clear All Animation (keep current pose)");
    bClear.onClick = safe(function () { A.clearAnim(); });

    // ================================================================== RIG
    var tR = tabs.add("tab", undefined, "Rig");
    tR.alignChildren = ["fill", "top"]; tR.spacing = 6; tR.margins = 10;
    var ikP = tR.add("panel", undefined, "IK / FK (seamless switch)");
    ikP.alignChildren = ["fill", "top"]; ikP.margins = 10;
    var limbs = [["Arm R", "armR"], ["Arm L", "armL"], ["Leg R", "legR"], ["Leg L", "legL"]];
    var ikAnim = ikP.add("checkbox", undefined, "Keyframe the switch at playhead");
    function ikRow(lbl, key) {
        var r = row(ikP, lbl, 50);
        var b1 = r.add("button", undefined, "To IK"), b2 = r.add("button", undefined, "To FK");
        b1.onClick = safe(function () { A.switchIK(key, true, ikAnim.value); });
        b2.onClick = safe(function () { A.switchIK(key, false, ikAnim.value); });
    }
    for (var li = 0; li < limbs.length; li++) { ikRow(limbs[li][0], limbs[li][1]); }

    var stP = tR.add("panel", undefined, "Style (selected character)");
    stP.alignChildren = ["fill", "top"]; stP.margins = 10;
    function fxSlider(lbl, fxName, min, max, def) {
        var r = row(stP, lbl, 80);
        var s = r.add("slider", undefined, def, min, max); s.preferredSize.width = 140;
        var t = r.add("edittext", undefined, String(def)); t.characters = 4;
        function push(v) {
            var ch = A.getChar(true); if (!ch) { return; }
            app.beginUndoGroup("StickRig: " + fxName);
            var p = ch.fx(fxName);
            if (p.numKeys > 0) { p.setValueAtTime(ch.comp.time, v); } else { p.setValue(v); }
            app.endUndoGroup();
        }
        s.onChanging = function () { t.text = String(Math.round(s.value)); };
        s.onChange = safe(function () { push(Math.round(s.value)); });
        t.onChange = safe(function () { var v = num(t, def); s.value = v; push(v); });
    }
    fxSlider("Rubber Hose", "Rubber Hose", 0, 100, 0);
    fxSlider("Line Width", "Line Width", 1, 40, 8);
    fxSlider("Overlap (fr)", "Overlap", 0, 6, 0);
    fxSlider("Line Boil", "Line Boil", 0, 6, 0);
    fxSlider("Head Size %", "Head Size", 50, 200, 100);
    fxSlider("Hunch", "Hunch", -20, 40, 0);

    var toolP = tR.add("panel", undefined, "Tools");
    toolP.alignChildren = ["fill", "top"]; toolP.margins = 10;
    var r1 = row(toolP);
    r1.add("button", undefined, "Key All Bones").onClick = safe(function () { A.keyAll(); });
    r1.add("button", undefined, "Flip Facing").onClick = safe(function () { A.toggleFacing(); });
    var r2 = row(toolP);
    r2.add("button", undefined, "Mirror: Swap Sides").onClick = safe(function () { A.mirrorPose("swap"); });
    r2.add("button", undefined, "Mirror: Flip").onClick = safe(function () { A.mirrorPose("flip"); });
    var r3 = row(toolP);
    r3.add("button", undefined, "Select Controls").onClick = safe(function () { A.selectControls(); });
    r3.add("button", undefined, "Show/Hide Rig").onClick = safe(function () { A.toggleRigVisibility(); });
    toolP.add("button", undefined, "Delete Character").onClick = safe(function () { A.deleteChar(); });

    // ================================================================ PROPS
    var tX = tabs.add("tab", undefined, "Props");
    tX.alignChildren = ["fill", "top"]; tX.spacing = 6; tX.margins = 10;
    tX.add("statictext", undefined, "Props are sized to the selected character.");
    var kinds = ["Chair", "Stool", "Table", "Box", "Ball", "Sign", "Bed"];
    var pr = row(tX), cnt = 0;
    for (var ki = 0; ki < kinds.length; ki++) {
        if (cnt === 3) { pr = row(tX); cnt = 0; }
        (function (k) { pr.add("button", undefined, k).onClick = safe(function () { A.createProp(k); }); })(kinds[ki]);
        cnt++;
    }
    var atP = tX.add("panel", undefined, "Attach (select prop + character)");
    atP.alignChildren = ["fill", "top"]; atP.margins = 10;
    var ra = row(atP);
    ra.add("button", undefined, "To Hand R").onClick = safe(function () { A.attachToHand("R"); });
    ra.add("button", undefined, "To Hand L").onClick = safe(function () { A.attachToHand("L"); });
    atP.add("button", undefined, "Detach Selected Props").onClick = safe(function () { A.detachProp(); });

    // ================================================================= init
    fillPoses(); fillAnims();
    tabs.selection = tC;
    win.onResizing = win.onResize = function () { this.layout.resize(); };
    if (win instanceof Window) { win.center(); win.show(); } else { win.layout.layout(true); win.layout.resize(); }
})(this);
