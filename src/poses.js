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
