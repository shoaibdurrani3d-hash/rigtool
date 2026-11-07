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
