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
        var style = (!opts.style || opts.style === "auto") ? (anim.style || "smooth") : opts.style;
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
        A.writeKeys(ch, list, { style: style, withFace: opts.withFace !== false, mouth: mouth, loop: loopMode && anim.loop });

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
                style: opts.style || "auto", travel: opts.travel !== false, withFace: opts.withFace !== false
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
