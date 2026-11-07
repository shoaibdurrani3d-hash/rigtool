// ============================================================================
// StickRig library expansion (Stage 3): extra authored poses, gesture x body
// combinations, tags + search. Same conventions as poses.js. ES3 only.
// ============================================================================
SR.reindex = function () {
    var i, j, c, p, an;
    SR.POSES = {};
    for (i = 0; i < SR.POSE_CATS.length; i++) {
        c = SR.POSE_CATS[i];
        for (j = 0; j < c.poses.length; j++) { p = c.poses[j]; p.cat = c.name; SR.POSES[p.id] = p; }
    }
    SR.ANIMS = {};
    for (i = 0; i < SR.ANIM_CATS.length; i++) {
        c = SR.ANIM_CATS[i];
        for (j = 0; j < c.anims.length; j++) { an = c.anims[j]; an.cat = c.name; SR.ANIMS[an.id] = an; }
    }
};

(function () {
    // ------------------------------------------------------------ authored ----
    SR.POSE_CATS.push({ name: "Sports", poses: [
        { id: "jumprope", n: "Jump Rope", v: "f", a: [35, 30, -35, -30], l: [3, 0, -3, 0], hg: [2, 2], m: 50, g: "skipping exercise" },
        { id: "tennisfore", n: "Tennis Forehand (Backswing)", v: "s", s: -5, a: [60, 10, -50, -30], l: [-30, 30, 30, 10], hg: [2, 1], m: -10, br: -40, g: "racket" },
        { id: "tennisserve", n: "Tennis Serve", v: "s", s: -15, a: [-170, -20, -150, 10], l: [-15, 5, 20, 10], f: [40, 0], hg: [2, 1], g: "racket" },
        { id: "golfaddress", n: "Golf Address", v: "s", s: 40, h: -20, a: [-35, 0, -35, -5], l: [-12, 15, 12, 15], hg: [2, 2], m: 0, g: "club swing" },
        { id: "golffollow", n: "Golf Follow-Through", v: "s", s: -10, t: 30, a: [-150, -60, -160, -50], l: [-10, 5, 15, 30], f: [0, 50], hg: [2, 2], g: "club swing" },
        { id: "shotput", n: "Shot Put", v: "s", s: 20, a: [-40, -150, -90, 0], l: [-40, 50, 30, 20], hg: [6, 1], br: -60, m: -40, g: "throw athletics" },
        { id: "cycling", n: "Cycling", v: "s", s: 30, a: [-60, -20, -55, -25], l: [-100, 80, -40, 90], hg: [2, 2], g: "bike bicycle ride" },
        { id: "bballshoot", n: "Basketball Jump Shot", v: "s", a: [-160, -60, -150, -80], l: [-10, 20, 0, 20], f: [50, 50], lift: 40, hg: [1, 1], g: "basket ball shoot" },
        { id: "bballdribble", n: "Basketball Dribble", v: "s", s: 25, h: -10, a: [-30, -20, 20, -30], l: [-40, 60, 30, 30], hg: [1, 0], g: "basket ball" },
        { id: "riflekneel", n: "Kneeling Aim (Rifle)", v: "s", s: 5, h: 5, a: [-80, -20, -70, -60], l: [-90, 90, 0, 90], hg: [2, 6], m: -10, br: -50, g: "shooting target" },
        { id: "liftsquat", n: "Weightlift (Bar at Floor)", v: "f", h: 10, a: [20, -15, -20, 15], l: [50, -60, -50, 60], hg: [2, 2], m: -60, br: -80, g: "deadlift gym barbell" },
        { id: "liftover", n: "Weightlift (Overhead)", v: "f", a: [165, 10, -165, -10], l: [20, 0, -20, 0], hg: [2, 2], m: -40, o: 40, g: "gym barbell press" },
        { id: "hockey", n: "Ice Hockey", v: "s", s: 45, a: [-50, -30, -60, 10], l: [-50, 60, 40, 20], hg: [2, 2], g: "skate stick" },
        { id: "hulahoop", n: "Hula Hoop", v: "f", b: 5, a: [150, 30, -150, -30], l: [12, 0, -10, 0], m: 70, g: "hoop dance" },
        { id: "speedskate", n: "Speed Skating", v: "s", s: 75, h: -60, a: [60, 0, -30, -90], l: [-70, 100, 60, 10], g: "ice skate" },
        { id: "archery", n: "Archery (Draw)", v: "s", t: 60, a: [110, 143, -90, 0], l: [-20, 0, 20, 0], hg: [2, 2], m: -20, br: -40, g: "bow arrow" },
        { id: "skateride", n: "Skateboard Ride", v: "s", s: 10, a: [50, -10, -60, -10], l: [-20, 30, 25, 30], lift: 12, hg: [1, 1], m: 60, g: "skate board" },
        { id: "skiing", n: "Skiing", v: "s", s: 30, h: -10, a: [-30, -40, -25, -45], l: [-40, 70, -35, 70], hg: [2, 2], g: "ski snow" },
        { id: "skijump", n: "Ski Jump (Flight)", v: "s", b: 60, a: [30, 0, 25, 0], l: [-10, 0, -5, 0], lift: 120, fe: "rel", g: "ski fly" },
        { id: "sledding", n: "Sledding", v: "s", s: -10, a: [-45, -40, -40, -45], l: [-80, 10, -80, 10], fe: "rel", hg: [2, 2], m: 70, o: 30, g: "sled snow" },
        { id: "fenceguard", n: "Fencing En Garde", v: "s", a: [-60, -30, 30, -110], l: [-30, 30, 30, 30], hg: [2, 1], br: -40, g: "sword epee" },
        { id: "fencelunge", n: "Fencing Lunge", v: "s", s: 5, a: [-90, 0, 60, -80], l: [-75, 80, 55, 10], hg: [2, 1], br: -60, g: "sword epee attack" },
        { id: "kayak", n: "Kayaking", v: "s", s: 5, a: [-60, -60, -90, -20], l: [-85, 10, -85, 10], fe: "rel", hg: [2, 2], g: "canoe paddle boat" },
        { id: "swimcrawl", n: "Swimming (Front Crawl)", v: "s", b: 85, h: -10, a: [-170, 0, 20, 0], l: [0, 0, 10, 10], fe: "rel", g: "swim pool water" },
        { id: "arabesque", n: "Ballet Arabesque", v: "s", b: 20, s: -10, a: [-150, 10, 40, 0], l: [-20, 0, 70, 0], f: [60, 0], m: 40, g: "dance ballerina" },
        { id: "pirouette", n: "Ballet Pirouette", v: "f", a: [160, 30, -160, -30], l: [3, 0, -60, 120], f: [60, 0], m: 40, g: "dance ballerina spin" },
        { id: "horseride", n: "Horse Riding", v: "s", s: 5, a: [-40, -60, -35, -65], l: [-50, 80, -50, 80], lift: 60, hg: [2, 2], g: "horse equestrian" },
        { id: "boxguard", n: "Boxing Guard (Front)", v: "f", h: 10, a: [30, 150, -30, -150], l: [15, 10, -15, -10], hg: [2, 2], m: -30, br: -60, g: "fight punch" },
        { id: "batstance", n: "Baseball Batting Stance", v: "s", s: 10, a: [20, -150, -20, -130], l: [-25, 20, 25, 20], hg: [2, 2], br: -30, g: "bat" },
        { id: "pitchwindup", n: "Baseball Pitch Wind-up", v: "s", s: -5, a: [30, -90, -40, -60], l: [0, 0, -90, 100], hg: [2, 1], br: -30, g: "throw" },
        { id: "volleybump", n: "Volleyball Bump", v: "f", a: [30, -30, -30, 30], l: [25, -30, -25, 30], hg: [2, 2], g: "volley" },
        { id: "boatpose", n: "Boat Pose (Yoga)", v: "s", s: -35, a: [-80, 0, -80, 0], l: [-130, 0, -130, 0], fe: "rel", g: "yoga core" }
    ] });

    SR.POSE_CATS.push({ name: "Emotions", poses: [
        { id: "panic", n: "Panic!", v: "f", a: [120, 98, -120, -98], l: [25, -20, -25, 20], hg: [1, 1], m: -90, o: 80, br: 100, g: "scared stress" },
        { id: "idunno", n: "I Dunno (Shrug)", v: "f", h: -8, a: [30, 70, -30, -70], l: [9, 0, -9, 0], hg: [1, 1], m: -10, br: 70, g: "shrug confused" },
        { id: "yay", n: "Yay! (Jump)", v: "f", a: [150, 10, -150, -10], l: [30, 40, -30, -40], lift: 40, hg: [1, 1], m: 100, o: 80, g: "happy joy celebrate" },
        { id: "boohoo", n: "Boo Hoo (Crying)", v: "f", h: 15, a: [100, 141, -100, -141], l: [6, 5, -6, -5], hg: [2, 2], m: -90, o: 60, e: 80, g: "cry sad tears" },
        { id: "grumpy", n: "Grumpy (Arms Crossed)", v: "f", h: -5, t: -20, a: [15, -105, -15, 105], l: [10, 0, -10, 0], m: -70, br: -90, g: "angry annoyed" },
        { id: "omg", n: "OMG! (Hands on Cheeks)", v: "f", a: [105, 135, -105, -135], l: [8, 0, -8, 0], hg: [1, 1], sq: [97, 103], m: -40, o: 100, br: 100, g: "shock surprise" },
        { id: "haha", n: "Haha (Belly Laugh)", v: "f", h: -12, a: [25, -75, -25, 75], l: [12, 0, -12, 0], hg: [1, 1], m: 100, o: 80, e: 70, g: "laugh funny" },
        { id: "huh", n: "Huh? (Puzzled)", v: "f", h: 10, t: -20, a: [50, 170, -15, 105], l: [9, 0, -9, 0], m: -20, br: 60, g: "confused question" },
        { id: "nom", n: "Nom! (Eating)", v: "f", a: [100, 149, -100, -149], l: [9, 0, -9, 0], hg: [6, 6], m: 50, o: 60, g: "eat food burger hungry" },
        { id: "woo", n: "Woo! (Cheer)", v: "f", a: [160, 0, -120, -30], l: [15, 0, -15, 0], hg: [2, 2], m: 100, o: 70, g: "cheerleader celebrate" },
        { id: "eep", n: "Eep! (Nervous Fright)", v: "f", a: [100, 149, -100, -149], l: [3, 15, -3, -15], hg: [2, 2], sq: [95, 95], m: -60, o: 20, br: 100, g: "scared nervous" },
        { id: "yes", n: "Yes! (Thumbs Up)", v: "f", a: [25, 140, -10, 6], l: [9, 0, -9, 0], hg: [4, 0], m: 90, br: 30, g: "approve like good" },
        { id: "sigh", n: "Sigh", v: "f", h: 20, a: [5, 0, -5, 0], l: [8, 0, -8, 0], sq: [102, 97], m: -30, o: 20, e: 60, g: "tired bored" },
        { id: "noooo", n: "Nooo! (Kneeling Despair)", v: "s", h: -20, a: [-140, -90, -135, -95], l: [0, 90, 0, 90], fe: "rel", f: [90, 90], hg: [1, 1], m: -90, o: 80, br: 100, g: "despair sad" },
        { id: "ugh", n: "Ugh (Kneel Facepalm)", v: "s", h: 20, a: [-90, -127, 8, -10], l: [-90, 90, 0, 90], m: -60, e: 50, g: "frustrated" },
        { id: "wah", n: "Wah! (Wailing)", v: "f", h: -15, a: [10, 0, -10, 0], l: [10, 0, -10, 0], m: -90, o: 100, e: 70, g: "cry sad" },
        { id: "strong", n: "Strong! (Flex)", v: "f", a: [90, 90, -90, -90], l: [20, 0, -20, 0], hg: [2, 2], m: 60, br: -30, g: "muscle power proud" },
        { id: "love", n: "In Love", v: "f", h: 10, a: [60, -171, -60, 171], l: [6, 0, -6, 0], hg: [1, 1], m: 90, e: 60, g: "heart romance" },
        { id: "devil", n: "Devilish (Rubbing Hands)", v: "f", h: 10, a: [45, -120, -45, 120], l: [10, 0, -10, 0], hg: [1, 1], m: 60, br: -100, g: "evil scheme villain" },
        { id: "groove", n: "Groove!", v: "f", b: -8, a: [130, 40, -40, -80], l: [20, 30, -10, 0], hg: [3, 0], m: 90, g: "dance party" },
        { id: "embarrassed", n: "Embarrassed", v: "f", h: 10, t: -20, a: [120, 98, -10, 5], l: [5, 10, -5, -10], hg: [1, 0], m: 60, br: 40, g: "awkward shy" },
        { id: "lonely", n: "Lonely", v: "f", h: 25, a: [8, -14, -8, 14], l: [6, 0, -6, 0], m: -60, e: 30, g: "sad alone" },
        { id: "bored", n: "Bored", v: "f", h: 12, t: -30, a: [5, 0, -5, 0], l: [9, 0, -9, 0], m: -20, e: 50, g: "boring tired" },
        { id: "shocked", n: "Shocked (Jump Back)", v: "s", b: -15, a: [-120, -30, -110, -20], l: [-20, 10, 15, 10], hg: [1, 1], m: -50, o: 90, br: 100, g: "surprise fright" },
        { id: "smug", n: "Smug", v: "f", h: -12, a: [15, -105, -15, 105], l: [12, 0, -12, 0], m: 50, br: -40, e: 40, g: "proud cocky" },
        { id: "nervous", n: "Nervous", v: "f", a: [25, -90, -25, 90], l: [5, 10, -5, -10], hg: [1, 1], m: -20, br: 60, g: "anxious worried" },
        { id: "determined", n: "Determined (Fist Pump)", v: "f", a: [130, 60, -10, 6], l: [12, 0, -12, 0], hg: [2, 0], m: 40, br: -60, g: "motivated power" },
        { id: "dizzy", n: "Dizzy", v: "f", b: 8, s: -6, h: 15, a: [25, 0, -30, 0], l: [14, 0, -6, 0], m: -30, o: 30, e: 40, g: "confused spinning" }
    ] });

    SR.POSE_CATS.push({ name: "Office & Explainer", poses: [
        { id: "presentboard", n: "Presenting (to Board)", v: "s", t: 20, a: [-100, -10, 25, -60], hg: [1, 0], m: 60, g: "presentation teach" },
        { id: "presentfront", n: "Presenting (Gesture Aside)", v: "f", t: -30, a: [80, -10, -40, 57], l: [9, 0, -9, 0], hg: [1, 0], m: 60, g: "presentation show" },
        { id: "raisehandsit", n: "Raising Hand (Seated)", v: "s", a: [-175, 0, -5, -55], l: [-90, 90, -90, 90], hg: [1, 0], m: 50, g: "question class school" },
        { id: "talkgesture", n: "Talking (Gesturing)", v: "f", a: [50, -80, -30, 60], l: [9, 0, -9, 0], hg: [1, 1], m: 40, o: 40, g: "speak explain" },
        { id: "listen", n: "Listening (Hand at Ear)", v: "f", t: -30, a: [95, 116, -10, 6], l: [9, 0, -9, 0], hg: [1, 0], m: 10, br: 40, g: "hear what" },
        { id: "idea", n: "Idea! (Finger Up)", v: "f", a: [30, 140, -40, 57], l: [9, 0, -9, 0], hg: [3, 0], m: 70, br: 50, g: "lightbulb eureka think" },
        { id: "handshake", n: "Shaking Hands", v: "s", t: 60, a: [-55, -30, 8, -10], hg: [6, 0], m: 60, g: "deal greet business" },
        { id: "briefcase", n: "Holding Briefcase", v: "s", a: [0, 0, 8, -10], hg: [6, 0], m: 30, g: "business work office bag" },
        { id: "holddoc", n: "Holding Document", v: "f", h: 15, a: [45, -110, -45, 110], l: [9, 0, -9, 0], hg: [6, 6], m: 10, g: "paper read tax" },
        { id: "holdlaptop", n: "Holding Laptop", v: "f", h: 20, a: [30, -70, -30, 70], l: [9, 0, -9, 0], hg: [1, 1], m: 40, g: "computer work" },
        { id: "holdmoney", n: "Showing Money", v: "f", a: [45, 120, -10, 6], l: [9, 0, -9, 0], hg: [6, 0], m: 90, o: 50, g: "cash dollar rich" },
        { id: "phonecall", n: "Phone Call", v: "f", t: -20, a: [95, 116, -10, 6], l: [9, 0, -9, 0], hg: [2, 0], m: 60, g: "call talk mobile" },
        { id: "pointchart", n: "Pointing at Chart", v: "f", t: -40, a: [120, -10, -40, 57], l: [9, 0, -9, 0], hg: [3, 0], m: 50, g: "graph presentation" },
        { id: "frustrated", n: "Frustrated (Hands on Hips)", v: "f", a: [40, -57, -40, 57], l: [12, 0, -12, 0], m: -70, br: -100, g: "angry annoyed" },
        { id: "walkdoc", n: "Walking with Document", v: "s", s: 4, a: [-40, -80, -20, -28], l: [-26, 6, 22, 8], f: [-12, 10], hg: [6, 0], g: "paper office" },
        { id: "stairsuccess", n: "Success on Stairs", v: "s", a: [-160, 0, -150, 0], l: [-80, 90, 10, 10], hg: [1, 1], m: 100, o: 70, g: "growth win climb" },
        { id: "teachboard", n: "Writing on Board", v: "s", t: 70, a: [-110, -40, 10, -30], hg: [3, 0], g: "teacher class school" },
        { id: "coffee", n: "Coffee Break", v: "s", a: [-30, -140, 8, -10], hg: [6, 0], m: 40, g: "drink cup mug" },
        { id: "desksleep", n: "Asleep at Desk", v: "s", s: 70, h: 20, a: [-120, -100, -110, -110], l: [-90, 90, -90, 90], e: 100, m: 0, g: "tired sleep office" },
        { id: "chairrelax", n: "Relaxing (Hands Behind Head)", v: "s", s: -35, a: [-165, -107, -160, -110], l: [-80, 80, -75, 75], hg: [1, 1], m: 50, e: 60, g: "chill rest" },
        { id: "annoyedside", n: "Annoyed (Arms Crossed, Side)", v: "s", a: [-20, -110, -15, -115], m: -40, br: -60, g: "angry" },
        { id: "explainboth", n: "Explaining (Both Hands)", v: "s", a: [-60, -40, -40, -60], hg: [1, 1], o: 40, m: 40, g: "talk speak" }
    ] });

    SR.POSE_CATS.push({ name: "Anime & Comic", poses: [
        { id: "herolanding", n: "Hero Landing", v: "s", s: 60, h: -45, a: [-60, 0, 100, 0], l: [-95, 95, 10, 80], hg: [2, 1], m: -60, br: -80, g: "superhero impact" },
        { id: "powerup", n: "Power-Up Scream", v: "f", h: -10, a: [25, -30, -25, 30], l: [35, -30, -35, 30], hg: [2, 2], sq: [104, 98], m: -50, o: 100, br: -100, g: "aura energy charge" },
        { id: "dramapoint", n: "Dramatic Point", v: "s", s: 15, h: -5, a: [-80, 0, 40, -40], l: [-45, 40, 35, 5], hg: [3, 2], m: -30, o: 40, br: -70, g: "objection accuse" },
        { id: "villainhand", n: "Villain Hand-over-Face", v: "f", b: -5, h: 10, a: [100, 141, -30, -50], l: [12, 0, -12, 0], hg: [1, 0], m: 60, br: -100, g: "evil menace" },
        { id: "steepled", n: "Steepled Fingers (Seated)", v: "s", h: 10, a: [-50, -130, -45, -135], l: [-90, 90, -90, 90], hg: [2, 2], m: 0, br: -80, g: "villain mastermind plan" },
        { id: "ninjarun", n: "Ninja Run", v: "s", s: 40, h: -20, a: [60, 0, 55, 0], l: [-60, 40, 40, 80], lift: 10, m: -20, br: -60, g: "naruto sprint" },
        { id: "peacewink", n: "Peace Sign", v: "f", t: 20, h: -8, a: [100, 135, -10, 6], l: [9, 0, -9, 0], hg: [5, 0], m: 90, g: "v sign kawaii" },
        { id: "blastcharge", n: "Energy Blast (Charge)", v: "s", s: 5, a: [60, -90, 50, -95], l: [-45, 45, 35, 10], hg: [1, 1], m: -40, br: -80, g: "beam wave power" },
        { id: "blastfire", n: "Energy Blast (Release)", v: "s", s: 10, a: [-90, 0, -85, 0], l: [-55, 55, 40, 5], hg: [1, 1], o: 100, br: -80, g: "beam wave power" },
        { id: "iaido", n: "Sword Draw Ready", v: "s", s: 25, a: [30, -100, 20, -90], l: [-50, 60, 40, 30], hg: [2, 2], br: -80, m: -20, g: "samurai katana" },
        { id: "slashend", n: "Sword Slash Finish", v: "s", s: 35, a: [-30, 0, 60, 0], l: [-80, 90, 50, 10], hg: [2, 1], br: -80, g: "samurai katana" },
        { id: "flyingkick", n: "Flying Kick", v: "s", b: -30, a: [-40, -120, 30, -60], l: [-90, 0, 40, 100], lift: 120, hg: [2, 2], br: -80, m: -40, g: "jump attack" },
        { id: "superfly", n: "Super Flight (Fist Forward)", v: "s", b: 80, a: [180, 0, 20, 0], l: [0, 0, 10, 30], lift: 150, fe: "rel", hg: [2, 1], br: -40, g: "superhero fly" },
        { id: "comicfall", n: "Comic Fall (Legs Up)", v: "s", b: -90, a: [-120, -20, -100, -30], l: [-120, 10, -100, 30], fe: "rel", m: -60, o: 100, g: "fall over shock" },
        { id: "chibirun", n: "Chibi Panic Run", v: "s", s: 20, a: [100, 0, 90, 0], l: [-60, 90, 20, 90], lift: 10, m: -60, o: 80, br: 100, g: "cute run away" },
        { id: "victoryjump", n: "Victory Jump", v: "f", a: [150, 20, -10, 6], l: [30, 60, -10, -40], lift: 50, hg: [2, 0], m: 100, o: 80, g: "win celebrate" },
        { id: "herostance", n: "Hero Stance", v: "f", h: -8, a: [40, -57, -40, 57], l: [22, 0, -22, 0], hg: [2, 2], m: 30, br: -40, g: "superhero proud" },
        { id: "handsign", n: "Ninja Hand Sign", v: "f", a: [60, -171, -60, 171], l: [15, 0, -15, 0], hg: [3, 3], m: -30, br: -60, g: "jutsu seal" },
        { id: "dashready", n: "Dash Ready (Crouch Start)", v: "s", b: 40, h: -50, a: [-40, 0, -35, 0], l: [-90, 120, 20, 30], br: -60, g: "sprint start" },
        { id: "teleportland", n: "Arrive Crouched", v: "s", h: -10, a: [30, -20, -60, -80], l: [-90, 90, 0, 90], hg: [2, 2], br: -60, g: "teleport ninja" }
    ] });

    // ------------------------------------------------- gesture x body combos ----
    // Each gesture sets arms (+ hand shapes, face); each base sets legs/torso.
    var FG = [ // front-view arm gestures
        ["Relaxed", [10, -6, -10, 6]], ["Hands on Hips", [40, -57, -40, 57], null, { m: 40 }],
        ["Arms Crossed", [15, -105, -15, 105], null, { m: -20, br: -30 }], ["Waving", [125, 30, -10, 6], [1, 0], { m: 80 }],
        ["Pointing Aside", [90, 0, -10, 6], [3, 0], { t: -40 }], ["Pointing Up", [160, 10, -10, 6], [3, 0], { m: 40 }],
        ["Thumbs Up", [25, 140, -10, 6], [4, 0], { m: 90 }], ["Double Thumbs Up", [25, 140, -25, -140], [4, 4], { m: 100 }],
        ["Shrug", [30, 70, -30, -70], [1, 1], { br: 70, m: -10 }], ["Facepalm", [100, 141, -8, 5], [1, 0], { m: -60, h: 15 }],
        ["Thinking", [50, 170, -15, 105], [2, 0], { br: 30, t: -20, h: 8 }], ["On the Phone", [95, 116, -10, 6], [2, 0], { m: 50, t: -20 }],
        ["Clapping", [60, -129, -60, 129], [1, 1], { m: 80, o: 40 }], ["Fists Up", [30, 150, -30, -150], [2, 2], { m: -30, br: -60 }],
        ["Arms Open", [70, 20, -70, -20], [1, 1], { m: 70 }], ["Hand on Heart", [55, -162, -10, 6], [1, 0], { m: 50, e: 50 }],
        ["Holding Object", [20, -60, -20, 60], [6, 6]], ["Raising Hand", [170, -10, -10, 6], [1, 0], { m: 50 }],
        ["Victory", [150, 10, -150, -10], [2, 2], { m: 100, o: 70 }], ["Fist Pump", [130, 60, -10, 6], [2, 0], { m: 80, br: -30 }],
        ["Covering Mouth", [100, 149, -10, 6], [1, 0], { m: -30, br: 80 }], ["Hands on Cheeks", [105, 135, -105, -135], [1, 1], { o: 100, br: 100 }],
        ["Hands on Head", [120, 98, -120, -98], [1, 1], { m: -70, br: 100, o: 50 }], ["Praying", [60, -171, -60, 171], [1, 1], { e: 70 }],
        ["Stop!", [35, 120, -10, 6], [1, 0], { br: -40 }], ["Presenting", [80, -10, -10, 6], [1, 0], { m: 60, t: -30 }],
        ["Arms Wide", [100, 0, -100, 0], [1, 1], { m: 80, o: 40 }], ["Flexing", [90, 90, -90, -90], [2, 2], { m: 60 }],
        ["Hugging Self", [30, -125, -30, 125], [1, 1], { m: -30, e: 40 }], ["Hands in Pockets", [8, -14, -8, 14]],
        ["Salute", [100, 116, -6, 4], [1, 0], { h: -3 }], ["Holding Paper Up", [45, 120, -10, 6], [6, 0], { m: 60 }],
        ["Holding Sign", [160, 20, -160, -20], [6, 6], { m: 50 }], ["Peace Sign", [100, 135, -10, 6], [5, 0], { m: 90 }],
        ["Scratching Head", [120, 98, -10, 5], [1, 0], { m: -20, br: 30, t: -20 }]
    ];
    var SG = [ // side-view arm gestures (character faces right)
        ["Relaxed", [4, -8, 2, -10]], ["Pointing Forward", [-90, 0, 8, -10], [3, 0], { m: 30 }],
        ["Pointing Up", [-140, 0, 8, -10], [3, 0], { m: 40 }], ["Waving", [-110, -60, 8, -10], [1, 0], { m: 80 }],
        ["On the Phone", [-120, -128, 8, -10], [2, 0], { m: 40 }], ["Carrying Box", [-40, -60, -35, -65], [6, 6]],
        ["Hands Behind Back", [22, 20, 18, 22]], ["Arms Crossed", [-20, -110, -15, -115], null, { m: -20, br: -30 }],
        ["Thinking", [-20, -164, -10, -80], [2, 1], { br: 30 }], ["Punching", [-88, -2, -55, -115], [2, 2], { m: -40, br: -60 }],
        ["Guard Up", [-35, -125, -55, -115], [2, 2], { m: -30, br: -60 }], ["Typing", [-35, -55, -30, -60], [1, 1]],
        ["Reading Book", [-25, -100, -20, -105], [6, 6], { h: 20 }], ["Presenting", [-70, -40, 8, -10], [1, 0], { m: 60 }],
        ["Raising Hand", [-175, 0, 8, -10], [1, 0], { m: 50 }], ["Cheering", [-160, -20, -150, -20], [2, 2], { m: 100, o: 70 }],
        ["Facepalm", [-90, -127, 8, -10], [1, 0], { m: -60, h: 20 }], ["Shrug", [10, -80, 10, -80], [1, 1], { br: 70 }],
        ["Hugging", [-75, -70, -70, -80], [1, 1], { m: 70, e: 60 }], ["Hands on Hips", [30, -59, 25, -50], [1, 1], { m: 30 }],
        ["Pushing", [-110, -20, -105, -25], [1, 1], { m: -50, br: -50 }], ["Pulling Rope", [-80, -10, -60, -30], [6, 6], { m: -50, br: -60 }],
        ["Looking at Phone", [-20, -110, 10, -10], [2, 0], { h: 25 }], ["Drinking", [-30, -140, 8, -10], [6, 0], { m: 30 }],
        ["Eating", [-60, -110, -55, -115], [6, 6], { m: 50, o: 40 }], ["Drawing Bow", [110, 143, -90, 0], [2, 2], { br: -40 }]
    ];
    var FB = [ // front-view bodies
        ["Standing", { v: "f", l: [9, 0, -9, 0] }], ["Wide Stance", { v: "f", l: [28, 0, -28, 0] }],
        ["Weight Shift", { v: "f", b: -3, s: 5, l: [4, 0, -14, 12] }], ["Knees In", { v: "f", l: [5, 10, -5, -10] }],
        ["Jumping", { v: "f", l: [30, 40, -30, -40], lift: 40 }], ["Cross-Legged Sit", { v: "f", l: [80, -150, -80, 150] }]
    ];
    var SB = [ // side-view bodies
        ["Standing", { l: [-3, 2, 3, 2] }], ["Walking", { s: 4, l: [-26, 6, 22, 8], f: [-12, 10] }],
        ["Chair Sit", { l: [-90, 90, -90, 90] }], ["Kneeling", { l: [0, 90, 0, 90], fe: "rel", f: [90, 90] }],
        ["One Knee", { l: [-90, 90, 0, 90] }], ["Floor Sit", { s: -10, l: [-88, 0, -85, 5], fe: "rel" }],
        ["Leaning In", { s: 15, l: [-3, 2, 3, 2] }], ["Lunging", { l: [-75, 80, 40, 10], f: [0, 40] }]
    ];
    function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ""); }
    function combos(bases, gestures, view) {
        var b, gi, cats = [];
        for (b = 0; b < bases.length; b++) {
            var list = [];
            for (gi = 0; gi < gestures.length; gi++) {
                var G = gestures[gi], p = SR.clone(bases[b][1]), k;
                if (gi === 0 && b === 0) { continue; } // plain standing already exists
                p.a = G[1].slice(0);
                if (G[2]) { p.hg = G[2].slice(0); }
                if (G[3]) { for (k in G[3]) { if (G[3].hasOwnProperty(k)) { p[k] = (k === "h" || k === "t") && p[k] ? p[k] + G[3][k] : G[3][k]; } } }
                p.id = "c" + view + "_" + slug(bases[b][0]) + "_" + slug(G[0]);
                p.n = bases[b][0] + " · " + G[0];
                p.g = "combo " + G[0].toLowerCase();
                list.push(p);
            }
            cats.push({ name: "Combos: " + bases[b][0] + (view === "f" ? " (Front)" : " (Side)"), poses: list });
        }
        return cats;
    }
    var cf = combos(FB, FG, "f"), cs = combos(SB, SG, "s"), i;
    for (i = 0; i < cf.length; i++) { SR.POSE_CATS.push(cf[i]); }
    for (i = 0; i < cs.length; i++) { SR.POSE_CATS.push(cs[i]); }
    SR.reindex();
})();

// ------------------------------------------------------------- search -------
// Search text for an item: name, category and tags
SR.searchText = function (it) { return (it.n + " " + (it.cat || "") + " " + (it.g || "")).toLowerCase(); };
SR.search = function (list, q) {
    var words = String(q || "").toLowerCase().split(/\s+/), out = [], i, j, txt, ok;
    for (i = 0; i < list.length; i++) {
        txt = SR.searchText(list[i]); ok = true;
        for (j = 0; j < words.length; j++) { if (words[j] && txt.indexOf(words[j]) < 0) { ok = false; break; } }
        if (ok) { out.push(list[i]); }
    }
    return out;
};
SR.allPoses = function (custom) {
    var out = [], i, j;
    for (i = 0; i < SR.POSE_CATS.length; i++) { for (j = 0; j < SR.POSE_CATS[i].poses.length; j++) { out.push(SR.POSE_CATS[i].poses[j]); } }
    if (custom) { for (i = 0; i < custom.length; i++) { out.push(custom[i]); } }
    return out;
};

// ------------------------------------------------------- animations (Stage 3)
(function () {
    var P = SR.P, M = SR.merge, sw = SR.swap, fl = SR.flip;
    var W = SR.ANIMS.walk, R = SR.ANIMS.run;
    function named(an, id, n, extra) {
        var r = SR.clone(an), k;
        r.id = id; r.n = n;
        if (extra) { for (k in extra) { if (extra.hasOwnProperty(k)) { r[k] = extra[k]; } } }
        return r;
    }
    function mod(an, mods, id, n, extra) { return named(SR.modifyAnim(an, mods), id, n, extra); }
    function still(pose, len) { return { n: "pose", len: len, loop: true, keys: [[0, pose], [len, SR.clone(pose)]] }; }
    function lay(base, over, part, id, n, extra) {
        var o = over.keys ? over : still(over, base.len);
        return named(SR.layerAnims(base, o, part, 1), id, n, extra);
    }
    function loop(len, keys) { keys.push([len, SR.clone(keys[0][1])]); return keys; }
    function osc(a, b, len) { return [[0, a], [len / 2, b], [len, SR.clone(a)]]; }
    function breathe(p, len, amt) {
        var q = M(p, { sq: [100, 100 + (amt || 1.5)], h: (p.h || 0) + 2 });
        return osc(p, q, len);
    }
    function reverse(an, id, n) {
        var r = SR.clone(an), i, k = [];
        for (i = an.keys.length - 1; i >= 0; i--) { k.push([an.len - an.keys[i][0], SR.clone(an.keys[i][1])]); }
        r.keys = k; r.id = id; r.n = n;
        if (r.travel) { r.travel.factor = -(r.travel.factor || 1); }
        return r;
    }
    function A(id, n, len, keys, extra) { return named({ len: len, loop: false, keys: keys }, id, n, extra); }
    function L(id, n, len, keys, extra) { var e = extra || {}; e.loop = true; return named({ len: len, keys: keys }, id, n, e); }
    var STAND = { v: "s", a: [4, -8, 2, -10], l: [-3, 2, 3, 2] };
    var RELAX = P("relaxed");
    var mouth = function (len, step) { var m = [], v = [0, 55, 15, 65, 10, 45, 0, 60, 25, 50, 5], i; for (i = 0; i * step <= len; i++) { m.push([i * step, v[i % v.length]]); } return m; };

    // walk cycle with the right knee kept stiff (limp)
    var limp = SR.clone(W); limp.id = "limp"; limp.n = "Limp";
    for (var li = 0; li < limp.keys.length; li++) { var lp = SR.norm(limp.keys[li][1]); lp.l[1] = Math.min(lp.l[1], 4); lp.b = (li % 8 < 4) ? 3 : -2; lp.m = -30; limp.keys[li][1] = lp; }

    SR.ANIM_CATS.push({ name: "Walk & Run Styles", anims: [
        mod(W, { energy: 115, bounce: 160, mood: 60, lean: -3, armSwing: 130 }, "happywalk", "Happy Walk"),
        mod(W, { energy: 60, lean: 18, tilt: 22, mood: -70, armSwing: 40 }, "sadwalk", "Sad Walk"),
        mod(W, { lean: -8, tilt: -10, mood: 50, armSwing: 140, stride: 110 }, "proudwalk", "Proud Walk"),
        mod(W, { energy: 135, lean: 12, mood: -90, stride: 90, bounce: 180 }, "angrystomp", "Angry Stomp"),
        mod(W, { lean: -10, armSwing: 50, tilt: -6, mood: 40, bounce: 150 }, "swagger", "Cool Swagger"),
        mod(W, { energy: 120, lean: 12, stride: 120 }, "hurrywalk", "Hurried Walk"),
        lay(SR.modifyAnim(W, { energy: 70, lean: 10, tilt: 15, mood: -30 }), { a: [-90, 0, -85, 0] }, "Arms", "zombiewalk", "Zombie Walk"),
        mod(W, { energy: 90 }, "robotwalk", "Robot Walk (stepped)", { style: "hold" }),
        limp,
        reverse(W, "moonwalk", "Moonwalk (Backwards)"),
        lay(W, P("cs_standing_onthephone"), "Right Arm", "walkphone", "Walk + Phone Call"),
        lay(SR.modifyAnim(W, { tilt: 20, energy: 80 }), P("cs_standing_lookingatphone"), "Arms", "walktext", "Walk + Texting"),
        lay(W, SR.ANIMS.wave, "Right Arm", "walkwave", "Walk + Wave"),
        lay(W, SR.ANIMS.talk, "Face Only", "walktalk", "Walk + Talk"),
        lay(W, P("coffee"), "Right Arm", "walkcoffee", "Walk + Coffee"),
        lay(SR.modifyAnim(W, { tilt: 15, energy: 80 }), P("cs_standing_readingbook"), "Arms", "walkread", "Walk + Reading"),
        lay(W, P("behindback"), "Arms", "walkbehind", "Walk, Hands Behind Back"),
        lay(W, { a: [5, -25, 3, -25] }, "Arms", "walkpockets", "Walk, Hands in Pockets"),
        mod(R, { energy: 70, lean: -5, stride: 75 }, "jog", "Jog"),
        mod(R, { energy: 130, lean: 10, stride: 120, armSwing: 120 }, "sprint", "Sprint"),
        lay(SR.modifyAnim(R, { lean: 25 }), { a: [60, 0, 55, 0] }, "Arms", "ninjarunanim", "Ninja Run"),
        lay(lay(SR.modifyAnim(R, { energy: 110 }), SR.ANIMS.freefall, "Arms"), { m: -80, o: 80, br: 100 }, "Face Only", "panicrun", "Panic Run"),
        lay(R, SR.ANIMS.wave, "Right Arm", "runwave", "Run + Wave"),
        lay(R, { t: -60, m: -60, o: 60, br: 80 }, "Face Only", "chasedrun", "Run (Looking Back)"),
        L("skip", "Skip", 24, loop(24, [[0, { l: [-60, 90, 10, 10], a: [40, -30, -50, -40], lift: 10, f: [0, 40], m: 80 }], [6, { l: [-20, 40, 5, 5], a: [20, -30, -30, -40], lift: 30, m: 80 }],
            [12, { l: [10, 10, -60, 90], a: [-50, -40, 40, -30], lift: 10, f: [40, 0], m: 80 }], [18, { l: [5, 5, -20, 40], a: [-30, -40, 20, -30], lift: 30, m: 80 }]]), { travel: { steps: 2, key: 0, factor: 1.1 } })
    ] });

    SR.ANIM_CATS.push({ name: "Emotion Idles", anims: [
        L("happybounce", "Happy Bounce", 12, loop(12, [[0, M(RELAX, { m: 80 })], [6, M(RELAX, { m: 90, lift: 10, a: [20, -10, -20, 10] })]])),
        L("sadidle", "Sad (Breathing)", 72, breathe(P("lonely"), 72, 2)),
        L("tapfoot", "Impatient (Tapping Foot)", 12, osc(P("grumpy", { v: "f" }), P("grumpy", { f: [-30, 0] }), 12)),
        L("tremble", "Scared (Trembling)", 4, loop(4, [[0, M(P("scared"), { x: -2, b: -1 })], [2, M(P("scared"), { x: 2, b: 1 })]])),
        L("panicloop", "Panicking", 8, loop(8, [[0, M(P("panic"), { b: -4 })], [4, M(P("panic"), { b: 4, o: 60 })]]), { mouth: mouth(8, 2) }),
        L("crying", "Crying (Sobbing)", 12, loop(12, [[0, P("boohoo")], [6, M(P("boohoo"), { h: 22, sq: [100, 97], o: 30 })]])),
        L("laughhard", "Laugh Hard (Doubled Over)", 12, loop(12, [[0, { s: 35, h: -20, a: [-40, -80, -35, -85], l: [-5, 10, 5, 10], hg: [1, 1], m: 100, o: 80, e: 70 }], [6, { s: 45, h: -10, a: [-45, -85, -40, -90], l: [-5, 14, 5, 14], hg: [1, 1], m: 100, o: 40, e: 80 }]])),
        L("lovesway", "In Love (Swaying)", 48, loop(48, [[0, M(P("love"), { b: -5 })], [24, M(P("love"), { b: 5 })]])),
        L("boredsigh", "Bored Sigh", 96, loop(96, [[0, P("bored")], [40, M(P("bored"), { sq: [100, 104], h: 0 })], [56, M(P("sigh"), { o: 40 })], [80, P("bored")]])),
        L("fidget", "Nervous Fidget", 12, osc(P("nervous"), P("nervous", { a: [30, -100, -20, 80] }), 12)),
        L("proudidle", "Proud (Chest Out)", 48, breathe(P("herostance"), 48, 2.5)),
        L("sleepynod", "Sleepy Nodding", 64, loop(64, [[0, M(RELAX, { h: 5, e: 60 })], [40, M(RELAX, { h: 40, e: 100 })], [44, M(RELAX, { h: 0, e: 20, br: 60 })]])),
        L("confusedlook", "Confused (Looking Around)", 48, loop(48, [[0, P("huh", { t: -40 })], [24, P("huh", { t: 30, h: -6 })]])),
        L("shysway", "Shy Sway", 48, loop(48, [[0, M(P("shy"), { b: -3 })], [24, M(P("shy"), { b: 3, t: -10 })]])),
        L("excitedbounce", "Excited Bouncing", 10, loop(10, [[0, P("excited", { lift: 0 })], [5, P("excited", { lift: 25 })]])),
        L("scheming", "Scheming (Rubbing Hands)", 8, osc(P("devil"), P("devil", { a: [50, -105, -40, 130] }), 8)),
        A("yawn", "Yawn", 48, [[0, RELAX], [16, M(P("stretch"), { o: 80, e: 90 })], [32, M(P("stretch"), { o: 60, e: 90 })], [48, RELAX]]),
        A("sneeze", "Sneeze", 30, [[0, RELAX], [10, M(RELAX, { h: -25, o: 30, e: 60, sq: [98, 103] })], [14, M(RELAX, { h: 30, s: 15, o: 80, e: 100, sq: [104, 96] })], [30, RELAX]], { style: "snappy" }),
        L("despair", "Despair (Kneeling)", 24, osc(P("noooo"), P("noooo", { h: -10, o: 100 }), 24))
    ] });

    var PF = P("presentfront"), PH = P("phonecall"), HS = P("handshake");
    SR.ANIM_CATS.push({ name: "Gestures & Talk", anims: [
        L("presentloop", "Presenting (Talking)", 48, loop(48, [[0, PF], [24, P("talkgesture")]]), { mouth: mouth(48, 3) }),
        L("pointexplain", "Point & Explain", 24, osc(P("point"), P("point", { a: [-80, -20, 8, -10] }), 24), { mouth: mouth(24, 3) }),
        L("phonetalk", "Phone Talk", 48, loop(48, [[0, PH], [24, M(PH, { h: 6 })]]), { mouth: mouth(48, 3) }),
        L("listenloop", "Listening", 48, osc(P("listen"), P("listen", { h: 8 }), 48)),
        L("raisehandeager", "Raise Hand (Eager)", 8, osc(P("cf_standing_raisinghand"), P("cf_standing_raisinghand", { lift: 8, a: [165, 10, -10, 6] }), 8)),
        A("thumbsuppop", "Thumbs Up (Pop)", 16, [[0, RELAX], [8, P("yes")], [16, P("yes")]], { style: "snappy" }),
        A("fistpumpanim", "Fist Pump", 24, [[0, RELAX], [6, P("determined")], [10, P("determined", { a: [100, 100, -10, 6] })], [14, P("determined")], [24, P("determined")]], { style: "snappy" }),
        A("saluteanim", "Salute", 20, [[0, P("attention")], [8, P("salute")], [20, P("salute")]], { style: "snappy" }),
        A("facepalmanim", "Facepalm", 24, [[0, RELAX], [8, P("facepalm")], [24, P("facepalm", { h: 20 })]]),
        L("handshakeloop", "Handshake (Pumping)", 8, osc(HS, M(HS, { a: [-55, -45, 8, -10] }), 8)),
        L("beckon", "Come Here (Beckon)", 12, osc(P("cs_standing_presenting"), P("cs_standing_presenting", { a: [-70, -110, 8, -10] }), 12)),
        A("stopgesture", "Stop!", 12, [[0, RELAX], [6, P("cf_standing_stop")], [12, P("cf_standing_stop")]], { style: "snappy" }),
        L("flexloop", "Flexing", 12, osc(P("strong"), P("strong", { a: [90, 110, -90, -110] }), 12)),
        A("peacepop", "Peace Sign (Pop)", 16, [[0, RELAX], [8, P("peacewink")], [16, P("peacewink")]], { style: "snappy" }),
        A("shh", "Shh! (Quiet)", 20, [[0, RELAX], [10, P("cf_standing_coveringmouth", { hg: [3, 0], br: 30, m: 0 })], [20, P("cf_standing_coveringmouth", { hg: [3, 0], br: 30, m: 0 })]]),
        A("counting", "Counting (1-2-5)", 36, [[0, P("cf_standing_holdingpaperup", { hg: [3, 0] })], [12, P("cf_standing_holdingpaperup", { hg: [5, 0] })], [24, P("cf_standing_holdingpaperup", { hg: [1, 0] })], [36, P("cf_standing_holdingpaperup", { hg: [1, 0] })]], { mouth: mouth(36, 4) }),
        A("welcome", "Welcome (Arms Open)", 20, [[0, RELAX], [12, P("cf_standing_armsopen")], [20, P("cf_standing_armsopen")]]),
        L("dunnoshake", "I Dunno (Head Shake)", 24, loop(24, [[0, P("idunno", { t: -30 })], [12, P("idunno", { t: 30 })]]))
    ] });

    var SC = P("skiing"), CY = { s: 30, a: [-60, -20, -55, -25], hg: [2, 2] }, SWM = P("swimcrawl", { ng: true, lift: -135 });
    SR.ANIM_CATS.push({ name: "Sports Loops", anims: [
        L("jumpropeanim", "Jump Rope", 12, loop(12, [[0, P("jumprope")], [6, P("jumprope", { lift: 25, a: [45, 50, -45, -50], f: [50, 50] })]])),
        L("dribble", "Basketball Dribble", 12, osc(P("bballdribble"), P("bballdribble", { a: [-10, -60, 20, -30], lift: 4 }), 12)),
        A("jumpshot", "Basketball Jump Shot", 30, [[0, P("bballdribble")], [8, P("bballdribble", { s: 20, l: [-60, 90, -40, 80], a: [-120, -120, -110, -120] })], [16, P("bballshoot")], [22, P("bballshoot", { a: [-170, -10, -150, -60], lift: 30 })], [30, STAND]]),
        A("tennisswing", "Tennis Forehand", 20, [[0, P("tennisfore")], [8, P("tennisfore", { s: 10, a: [-60, -20, 10, -30] })], [14, P("tennisfore", { s: 10, a: [-140, -60, 30, -30] })], [20, P("tennisfore", { s: 5, a: [-130, -80, 20, -20] })]], { style: "snappy" }),
        A("tennisserveanim", "Tennis Serve", 24, [[0, STAND], [10, P("tennisserve")], [16, P("tennisserve", { s: 20, a: [-80, 0, -20, -20], lift: 15 })], [24, P("tennisserve", { s: 25, a: [-20, 0, 0, -20], f: [0, 0] })]], { style: "snappy" }),
        A("golfswing", "Golf Swing", 36, [[0, P("golfaddress")], [14, P("golfaddress", { s: 30, a: [60, -100, 50, -90] })], [20, P("golfaddress")], [26, P("golffollow", { a: [-110, -40, -120, -30] })], [36, P("golffollow")]]),
        A("batswing", "Baseball Bat Swing", 20, [[0, P("batstance")], [6, P("batstance", { a: [30, -140, -10, -120] })], [10, P("batstance", { a: [-80, -20, -90, -10], l: [-35, 20, 30, 20] })], [16, P("batstance", { s: -10, a: [-150, -60, -160, -40], l: [-35, 20, 30, 30], f: [0, 50] })], [20, P("batstance", { s: -10, a: [-150, -60, -160, -40], l: [-35, 20, 30, 30], f: [0, 50] })]], { style: "snappy" }),
        A("pitch", "Baseball Pitch", 24, [[0, STAND], [8, P("pitchwindup")], [14, { s: -10, a: [80, -100, -60, -30], l: [-60, 50, 30, 10], hg: [2, 1] }], [18, { s: 35, a: [-110, -10, 30, -40], l: [-70, 70, 50, 10], hg: [1, 1] }], [24, { s: 40, a: [-40, 0, 40, -30], l: [-70, 70, 60, 10] }]], { style: "snappy" }),
        L("swimanim", "Swimming (Crawl)", 24, loop(24, [[0, SWM], [6, M(SWM, { a: [-90, -40, -90, 0], l: [5, 5, -5, 5] })], [12, M(SWM, { a: [20, 0, -170, 0], l: [10, 10, 0, 0] })], [18, M(SWM, { a: [-90, 0, -90, -40], l: [-5, 5, 5, 5] })]]), { travel: { steps: 1, key: 0, px: 120 } }),
        L("cyclinganim", "Cycling", 16, loop(16, [[0, M(CY, { l: [-100, 80, -40, 90] })], [4, M(CY, { l: [-75, 115, -65, 60] })], [8, M(CY, { l: [-40, 90, -100, 80] })], [12, M(CY, { l: [-65, 60, -75, 115] })]]), { travel: { px: 260 } }),
        L("kayakanim", "Kayaking", 32, loop(32, [[0, P("kayak")], [16, P("kayak", { s: 10, a: [-90, -20, -60, -60] })]]), { travel: { px: 140 } }),
        L("skatepush", "Skateboard Push", 24, loop(24, [[0, P("skateride")], [8, P("skateride", { l: [-30, 50, 40, 0], lift: 0 })], [14, P("skateride", { l: [-30, 50, 10, 10], lift: 0 })]]), { travel: { px: 300 } }),
        L("skianim", "Skiing (Swaying)", 32, loop(32, [[0, M(SC, { b: -8, l: [-45, 75, -30, 65] })], [16, M(SC, { b: 8, l: [-30, 65, -45, 75] })]]), { travel: { px: 400 } }),
        A("archeryanim", "Archery (Draw & Release)", 30, [[0, STAND], [8, P("archery", { a: [-60, -60, -90, 0] })], [18, P("archery")], [22, P("archery")], [24, P("archery", { a: [130, 120, -90, 0], hg: [1, 2] })], [30, P("archery", { a: [130, 120, -90, 0], hg: [1, 2] })]], { style: "snappy" }),
        L("fencelungeanim", "Fencing Lunge", 20, loop(20, [[0, P("fenceguard")], [6, P("fencelunge")], [12, P("fencelunge")]]), { style: "snappy" }),
        L("liftreps", "Weightlifting Reps", 48, loop(48, [[0, P("liftsquat")], [14, P("liftsquat", { l: [15, 0, -15, 0], a: [60, -150, -60, 150] })], [24, P("liftover")], [34, P("liftover")]])),
        L("hulaanim", "Hula Hoop", 12, loop(12, [[0, P("hulahoop", { b: -6, x: -6 })], [6, P("hulahoop", { b: 6, x: 6 })]])),
        L("boxfront", "Boxing (Front Jabs)", 16, loop(16, [[0, P("boxguard")], [3, P("boxguard", { a: [20, 60, -30, -150] })], [7, P("boxguard")], [10, P("boxguard", { a: [30, 150, -20, -60] })]]), { style: "snappy" }),
        A("burpee", "Burpee", 40, [[0, STAND], [8, P("squat")], [16, P("highplank")], [24, P("squat")], [30, P("jumptakeoff", { lift: 40 })], [34, P("jumpair", { lift: 70, l: [-10, 10, -10, 10] })], [40, STAND]]),
        A("sunsalute", "Yoga Sun Salutation", 192, [[0, P("mountain")], [16, P("stretch")], [32, P("toetouch")], [56, P("plank")], [80, P("cobra")], [104, P("downdog")], [136, P("toetouch")], [160, P("stretch")], [176, P("mountain")], [192, P("mountain")]]),
        L("situps", "Sit-ups", 32, loop(32, [[0, { b: -90, l: [-60, 110, -60, 110], a: [-150, -120, -150, -120], fe: "rel", m: -20 }], [16, { s: 70, b: -10, l: [-130, 140, -130, 140], a: [-70, -140, -70, -140], fe: "rel", m: -30 }]])),
        L("lungereps", "Lunges", 64, loop(64, [[0, STAND], [12, P("lungefwd")], [24, STAND], [32, STAND], [44, sw(P("lungefwd"))], [56, STAND]])),
        L("sidestretch", "Side Stretch", 48, loop(48, [[0, P("stretch", { s: -15 })], [24, P("stretch", { s: 15 })]]))
    ] });

    SR.ANIM_CATS.push({ name: "Anime & Action", anims: [
        L("powerupanim", "Power-Up (Charging Aura)", 8, loop(8, [[0, M(P("powerup"), { b: -2, x: -3 })], [4, M(P("powerup"), { b: 2, x: 3, sq: [106, 97] })]])),
        A("energyblast", "Energy Blast", 48, [[0, STAND], [10, P("blastcharge")], [14, M(P("blastcharge"), { x: -3 })], [18, M(P("blastcharge"), { x: 3 })], [22, P("blastcharge")], [26, P("blastfire")], [40, P("blastfire")], [48, STAND]], { style: "snappy" }),
        A("dramapointanim", "Dramatic Point", 16, [[0, STAND], [6, P("dramapoint", { a: [60, -60, 40, -40], s: -5 })], [10, P("dramapoint")], [16, P("dramapoint")]], { style: "snappy" }),
        A("swordcombo", "Sword Combo", 36, [[0, P("iaido")], [6, P("iaido", { a: [-120, -20, -110, -30], s: 10 })], [10, P("slashend", { a: [-20, 0, -10, 0] })], [18, P("guard", { a: [-175, -40, -170, -40], s: -10 })], [24, P("slashend")], [36, P("slashend")]], { style: "snappy" }),
        A("superjump", "Super Jump", 48, [[0, STAND], [8, P("deepcrouch")], [12, P("jumptakeoff", { lift: 40 })], [22, P("superfly", { b: -20, lift: 300 })], [34, P("jumpland", { lift: 80 })], [38, P("herolanding")], [48, P("herolanding")]]),
        A("flyingkickanim", "Flying Kick", 30, [[0, STAND], [6, P("crouchready")], [12, P("flyingkick", { lift: 80 })], [18, P("flyingkick", { x: 120, lift: 100 })], [24, P("jumpland", { x: 200 })], [30, M(STAND, { x: 200 })]], { style: "snappy" }),
        L("superflightanim", "Super Flight", 24, loop(24, [[0, P("superfly")], [12, P("superfly", { lift: 165, l: [5, 10, 15, 20] })]])),
        A("comicfallanim", "Comic Fall Over", 24, [[0, P("shocked")], [6, P("comicfall", { lift: 40 })], [12, P("comicfall")], [16, P("comicfall", { lift: 8 })], [24, P("comicfall")]], { style: "snappy" }),
        L("chibirunanim", "Chibi Run", 8, loop(8, [[0, P("chibirun")], [4, sw(P("chibirun"))]]), { travel: { px: 220 } }),
        A("victoryanim", "Victory Jump", 30, [[0, RELAX], [6, M(RELAX, { l: [20, -30, -20, 30], sq: [106, 94] })], [14, P("victoryjump")], [22, P("victoryjump", { lift: 20 })], [30, P("cf_standing_fistpump")]], { style: "snappy" }),
        A("handsigns", "Ninja Hand Signs", 32, [[0, P("handsign")], [8, P("handsign", { a: [55, -150, -55, 150], hg: [2, 1] })], [16, P("handsign", { a: [65, -175, -65, 175], hg: [5, 5] })], [24, P("handsign", { a: [60, -160, -60, 160], hg: [3, 1] })], [32, P("handsign")]], { style: "hold" }),
        A("teleport", "Teleport Dash", 16, [[0, STAND], [6, P("dashready")], [8, M(P("teleportland"), { x: 300 })], [16, M(P("teleportland"), { x: 300 })]], { style: "hold" }),
        L("villainlaugh", "Villain Laugh", 16, loop(16, [[0, P("villainhand", { o: 80 })], [8, P("villainhand", { b: -10, h: -10, o: 40 })]]), { mouth: mouth(16, 2) })
    ] });

    SR.ANIM_CATS.push({ name: "Everyday Tasks", anims: [
        A("drinkcup", "Drink from Cup", 36, [[0, STAND], [10, P("coffee")], [18, P("coffee", { h: -15, a: [-50, -150, 8, -10] })], [26, P("coffee", { h: -15, a: [-50, -150, 8, -10] })], [36, STAND]]),
        L("eatingloop", "Eating", 16, loop(16, [[0, P("nom")], [8, P("nom", { a: [80, 150, -80, -150], o: 20 })]])),
        L("phonescroll", "Scrolling Phone", 24, loop(24, [[0, P("phone", { hg: [2, 0] })], [12, P("phone", { h: 28, hg: [3, 0] })]])),
        L("sweep", "Sweeping", 24, loop(24, [[0, { s: 20, a: [-30, -20, -50, -30], l: [-15, 10, 15, 10], hg: [2, 2] }], [12, { s: 25, a: [10, -20, -20, -30], l: [-15, 10, 15, 10], hg: [2, 2] }]])),
        L("stirpot", "Stirring Pot", 16, loop(16, [[0, { a: [-50, -70, -20, -60], hg: [2, 0] }], [4, { a: [-40, -90, -20, -60], hg: [2, 0] }], [8, { a: [-55, -100, -20, -60], hg: [2, 0] }], [12, { a: [-60, -80, -20, -60], hg: [2, 0] }]])),
        L("digging", "Digging (Shovel)", 32, loop(32, [[0, { s: 15, a: [-40, -30, -60, -20], l: [-30, 20, 20, 10], hg: [2, 2] }], [10, { s: 45, a: [-60, -10, -70, 0], l: [-40, 50, 30, 30], hg: [2, 2] }], [20, { s: 10, a: [20, -60, -20, -50], l: [-30, 20, 20, 10], hg: [2, 2] }]])),
        L("knocking", "Knocking on Door", 12, osc({ a: [-60, -100, 2, -10], hg: [2, 0] }, { a: [-70, -60, 2, -10], hg: [2, 0] }, 12), { style: "snappy" }),
        L("hammering", "Hammering", 12, loop(12, [[0, { s: 20, a: [-150, -60, -40, -60], l: [-20, 15, 20, 15], hg: [2, 2] }], [5, { s: 30, a: [-60, -40, -40, -60], l: [-20, 15, 20, 15], hg: [2, 2] }]]), { style: "snappy" }),
        L("paintroller", "Painting a Wall", 24, loop(24, [[0, { a: [-150, -20, 2, -10], hg: [2, 0] }], [12, { a: [-60, -50, 2, -10], hg: [2, 0] }]])),
        A("checkwatch", "Checking Watch", 30, [[0, STAND], [10, { h: 25, a: [4, -8, -60, -100], hg: [0, 2] }], [24, { h: 25, a: [4, -8, -60, -100], hg: [0, 2], br: 40 }], [30, STAND]]),
        A("sitfloor", "Sit Down on Floor", 30, [[0, STAND], [12, P("squat")], [22, P("floorlegsout", { a: [30, 0, 25, 0] })], [30, P("floorlegsout")]]),
        A("liedown", "Lie Down", 40, [[0, P("floorlegsout")], [16, P("elbowssupine")], [30, P("supine")], [40, P("supine")]]),
        A("getup", "Get Up from Floor", 48, [[0, P("supine")], [12, P("elbowssupine")], [22, P("floorlegsout")], [32, P("allfours")], [40, P("highkneel")], [48, STAND]]),
        reverse(SR.ANIMS.pickup, "putdown", "Put Down Object")
    ] });

    SR.reindex();
})();
