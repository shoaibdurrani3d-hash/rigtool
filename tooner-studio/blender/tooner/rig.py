import os
# Tooner for Blender — auto rig for a drawn character, with the limb style system.
#
# Bones (one standard body, the same names for every character so poses and presets work on all of them):
#   root · hips (torso) · head · upper_arm/forearm/hand .R/.L · thigh/shin/foot .R/.L
# Limb style (rig properties "style_arms" / "style_legs", 0..1, keyable):
#   0     normal  — two hinged bones, a real elbow / knee
#   0.33  soft    — a rounded joint
#   0.66  rubber  — one smooth arc from shoulder to wrist (a bendy bone), bending the way the art is drawn
#   1     elastic — a longer, noodle-like bow; stretches thin
# How: a limb is deformed by one of two rigs, switched by the style (below 0.2 / from 0.2) —
#   1. the hinge bones of the main rig (normal);
#   2. a second armature (<name>_hose) whose bendy "hose" bones run shoulder->wrist / hip->ankle, follow the
#      main rig by constraints, and curve by drivers from how far the elbow / knee sits off the straight line,
#      more as the style goes up (soft, rubber, elastic).
import math

import bpy
from mathutils import Matrix, Vector

SIDES = (("R", ("right", "_r", ".r", " r")), ("L", ("left", "_l", ".l", " l")))
ARM_WORDS, LEG_WORDS = ("arm", "hand"), ("leg", "foot", "shoe")
HEAD_WORDS = ("head", "face", "eye", "glass", "ear", "nose", "mouth", "brow")
ACC_WORDS = ("hat", "helmet", "hair", "cap", "hood", "crown", "antenna")


def is_hair(part):
    return "hair" in part.lower() or "fringe" in part.lower() or "bang" in part.lower()


def classify(part):
    p = part.lower()
    side = next((s for s, ws in SIDES if any(w in p for w in ws)), None)
    if any(w in p for w in ARM_WORDS) and side:
        return "arm", side
    if any(w in p for w in LEG_WORDS) and side:
        return "leg", side
    if any(w in p for w in ACC_WORDS):
        return "acc", None
    if any(w in p for w in HEAD_WORDS):
        return "head", None
    return "torso", None


# ---------------------------------------------------------------- joints from the drawing
def _bez_samples(sub, n=12):
    out = [sub["start"]]
    p0 = sub["start"]
    for c1, c2, p in sub["segs"]:
        for k in range(1, n + 1):
            t = k / n; u = 1 - t
            out.append((u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p[0],
                        u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p[1]))
        p0 = p
    return out


def _arc_point(pts, f):
    L = [0.0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + math.dist(a, b))
    s = f * L[-1]
    for i in range(1, len(pts)):
        if L[i] >= s:
            w = (s - L[i - 1]) / max(1e-9, L[i] - L[i - 1])
            return (pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * w, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * w)
    return pts[-1]


def limb_kind(part):
    """'arm' / 'leg' from the words in a part's name (side or not), else None"""
    p = part.lower()
    if any(w in p for w in ARM_WORDS):
        return "arm"
    if any(w in p for w in LEG_WORDS):
        return "leg"
    return None


def _bbox(pts):
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)


def find_joints(elements):
    """svg-space joints, laid out like the Tooner skeleton:
         headTop
           |  head (head base)
           |  neck ── shoulders (collar bones) ── elbows ── wrists ── hands
           |  spine (middle of the body)
           |  hip ── hip L / R ── knees ── ankles ── toes
    Arms and legs are found by the words in their names (arm, hand, leg, foot …) and their side by WHERE they are
    drawn (the picture's left is the character's right), so "leg" / "leg1" or a mirrored left / right naming rig the
    same. J["_limbs"] = {part: "right_arm" / "left_leg" …}."""
    parts = {}
    for e in elements:
        parts.setdefault(e.part, []).append(e)
    pts_of = lambda es: [q for e in es for s in e.subs for q in _bez_samples(s, 6)]
    limb_parts = {p: limb_kind(p) for p in parts if limb_kind(p)}
    torso_pts = pts_of([e for p, es in parts.items() for e in es if p not in limb_parts and classify(p)[0] == "torso"])
    if not torso_pts:
        torso_pts = pts_of([e for p, es in parts.items() for e in es if p not in limb_parts]) or pts_of(elements)
    tx0, ty0, tx1, ty1 = _bbox(torso_pts)
    tcx = (tx0 + tx1) / 2
    # sides from the drawing: left of the body's middle in the picture = the character's right
    sides, limbs = {}, {}
    for p, kind in limb_parts.items():
        lp = pts_of(parts[p])
        cx = sum(q[0] for q in lp) / len(lp)
        s = "R" if cx < tcx else "L"
        k = (kind, s)
        n = 2
        while k in sides.values():              # two parts on one side (e.g. a sleeve and a hand): keep the first
            k = (kind, s + str(n)); n += 1
        sides[p] = k
        if len(k[1]) == 1:
            limbs[p] = ("right_" if s == "R" else "left_") + kind
    J = {"_limbs": limbs}
    arm_top = []
    for p, (kind, s) in sides.items():
        if len(s) != 1:
            continue
        es = parts[p]
        if kind == "arm":
            # the longest drawn path is the arm; its end nearer the body's top is the shoulder
            best = max((sub for e in es for sub in e.subs), key=lambda sub: math.dist(sub["start"], sub["segs"][-1][2]) if sub["segs"] else 0)
            pts = _bez_samples(best, 16)
            a, b = pts[0], pts[-1]
            d = lambda q: math.dist(q, (tcx, ty0))
            if d(b) < d(a):
                pts = pts[::-1]
            J["shoulder" + s], J["elbow" + s], J["wrist" + s] = pts[0], _arc_point(pts, 0.5), pts[-1]
            v = (pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]); nn = math.hypot(*v) or 1
            arm_len = math.dist(pts[0], pts[-1])
            J["hand" + s] = (pts[-1][0] + v[0] / nn * arm_len * 0.18, pts[-1][1] + v[1] / nn * arm_len * 0.18)
            arm_top.append(pts[0][1])
        else:
            lp = pts_of(es)
            x0, y0, x1, y1 = _bbox(lp)
            H = y1 - y0
            top = [q for q in lp if q[1] < y0 + H * 0.04]
            hipx = sum(q[0] for q in top) / len(top)
            band = [q for q in lp if y1 - H * 0.2 < q[1] < y1 - H * 0.12]
            ankx = sum(q[0] for q in band) / len(band) if band else hipx
            foot = [q for q in lp if q[1] > y1 - H * 0.1]
            out = -1.0 if s == "R" else 1.0
            if (x1 - x0) < H * 0.12:
                # a leg drawn as a line: the ankle is its end, a short foot points outward
                ankle = (ankx, y1)
                toe = (ankx + out * H * 0.12, y1)
            else:
                ankle = (ankx, y1 - H * 0.08)
                toe = max(foot, key=lambda q: abs(q[0] - ankx)) if foot else (ankx + out * H * 0.1, y1)
                toe = (toe[0], y1 - H * 0.02)
            J["hip" + s] = (hipx, y0 + H * 0.02)
            J["ankle" + s] = ankle
            J["knee" + s] = ((hipx + ankx) / 2, (y0 + ankle[1]) / 2)
            J["toe" + s] = toe
            J["ground"] = y1
    # the trunk: hip centre between the legs' tops (else low in the body), neck on the shoulder line (else the top)
    if "hipR" in J and "hipL" in J:
        J["hip"] = ((J["hipR"][0] + J["hipL"][0]) / 2, (J["hipR"][1] + J["hipL"][1]) / 2)
    else:
        J["hip"] = (tcx, ty1 - (ty1 - ty0) * 0.18)
    J["neck"] = (tcx, sum(arm_top) / len(arm_top)) if arm_top else (tcx, ty0 + (ty1 - ty0) * 0.08)
    if J["neck"][1] >= J["hip"][1]:
        J["neck"] = (tcx, ty0)
    J["spine"] = (tcx, (J["hip"][1] + J["neck"][1]) / 2)
    J["pelvisTop"] = (tcx, J["hip"][1] - (J["hip"][1] - J["spine"][1]) * 0.3)
    head_pts = pts_of([e for p, es in parts.items() for e in es if p not in limb_parts and classify(p)[0] == "head"])
    if head_pts:
        hx0, hy0, hx1, hy1 = _bbox(head_pts)
        hx = (hx0 + hx1) / 2
        base = min(hy1, J["neck"][1] - (J["neck"][1] - hy0) * 0.12)
        J["head"] = (hx, base)                    # the head turns here (the bottom of the head)
        J["headTop"] = (hx, hy0)
    else:
        J["head"] = (tcx, J["neck"][1] - (ty1 - ty0) * 0.12)
        J["headTop"] = (tcx, J["neck"][1] - (ty1 - ty0) * 0.6)
    # a hat / helmet gets its own bone; hair rides on the head bone itself (same pivot: it never leaves the head)
    acc_pts = pts_of([e for p, es in parts.items() for e in es if p not in limb_parts and classify(p)[0] == "acc" and not is_hair(p)])
    if acc_pts:
        ax0, ay0, ax1, ay1 = _bbox(acc_pts)
        J["acc"] = ((ax0 + ax1) / 2, ay1); J["accTop"] = ((ax0 + ax1) / 2, ay0)
    J["chest"] = J["neck"]                      # older name
    J["waist"] = J["pelvisTop"]
    return J


# ---------------------------------------------------------------- the armature
BONES = [  # name, head joint, tail joint, parent, deform
    ("pelvis", "hip", "pelvisTop", "root", True),    # carries the legs and the body
    ("hips", "hip", "spine", "pelvis", True),        # lower spine: bends the body, not the legs
    ("chest", "spine", "neck", "hips", True),        # upper spine
    ("neck", "neck", "head", "chest", True),
    ("head", "head", "headTop", "neck", True),
    ("hat", "acc", "accTop", "head", True),
]
for s in ("R", "L"):
    BONES += [("shoulder." + s, "neck", "shoulder" + s, "chest", True),          # collar bone
              ("upper_arm." + s, "shoulder" + s, "elbow" + s, "shoulder." + s, True), ("forearm." + s, "elbow" + s, "wrist" + s, "upper_arm." + s, True),
              ("hand." + s, "wrist" + s, "hand" + s, "forearm." + s, True),
              ("thigh." + s, "hip" + s, "knee" + s, "pelvis", True), ("shin." + s, "knee" + s, "ankle" + s, "thigh." + s, True),
              ("foot." + s, "ankle" + s, "toe" + s, "shin." + s, True)]
LIMBS = {}   # limb -> (upper, lower, end, hose name, style prop)
for s in ("R", "L"):
    LIMBS["arm." + s] = ("upper_arm." + s, "forearm." + s, "hand." + s, "hose_arm." + s, "style_arms")
    LIMBS["leg." + s] = ("thigh." + s, "shin." + s, "foot." + s, "hose_leg." + s, "style_legs")


def _edit(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.ops.object.mode_set(mode="EDIT")


def build_rig(name, built, joints, collection, with_hose=True, rig_type="biped"):
    to3 = built["to3"]
    P = {k: to3(v) for k, v in joints.items() if isinstance(v, tuple)}
    ground_z = 0.0
    arm = bpy.data.armatures.new(name + "_rig")
    rig = bpy.data.objects.new(name + "_rig", arm)
    collection.objects.link(rig)
    rig.show_in_front = True
    arm.display_type = "STICK"
    _edit(rig)
    eb = arm.edit_bones
    root = eb.new("root"); root.head = (0, 0, ground_z); root.tail = (0, 0, ground_z + 0.25); root.use_deform = False
    made = {"root": root}
    for bn, a, b, par, deform in BONES:
        if a not in P or b not in P:
            continue
        e = eb.new(bn)
        e.head, e.tail = P[a], P[b]
        if (e.tail - e.head).length < 1e-3:
            e.tail = e.head + Vector((0, 0, 0.02))
        e.parent = made.get(par)
        e.use_connect = False
        e.use_deform = deform
        e.align_roll(Vector((0, -1, 0)))        # local Z toward the camera: local X is the in-picture sideways axis
        made[bn] = e
    bpy.ops.object.mode_set(mode="OBJECT")
    for k in ("style_arms", "style_legs"):
        rig[k] = 0.66
        rig.id_properties_ui(k).update(min=0.0, max=1.0, soft_min=0.0, soft_max=1.0, description="Limb style: 0 normal, 0.33 soft, 0.66 rubber hose, 1 elastic")
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"

    drop = RIG_DROP.get(rig_type, ())
    if drop:
        _edit(rig)
        for b in drop:
            e = rig.data.edit_bones.get(b)
            if e:
                rig.data.edit_bones.remove(e)
        bpy.ops.object.mode_set(mode="OBJECT")
    rig["tooner_rig_type"] = rig_type
    rig["tooner_height"] = float(built.get("height", rig.get("tooner_height", 1.3)))
    hose = build_hose(name, rig, collection) if with_hose else None
    from . import ikfk
    ikfk.build(rig)
    return rig, hose


RIG_TYPES = {
    "biped": ("Biped", "Hips, head, hat / hair, arms with hands, legs with feet"),
    "biped_simple": ("Biped, no hands / feet", "Arms and legs in two pieces each; hands and feet ride on them"),
    "blob": ("Body + head", "No limbs: hips, head and hat only (blobs, objects, simple mascots)"),
}
RIG_DROP = {"biped": (), "biped_simple": ("hand.R", "hand.L", "foot.R", "foot.L"),
            "blob": tuple(b for b, *_ in BONES if b not in ("pelvis", "hips", "chest", "neck", "head", "hat"))}


def build_hose(name, rig, collection):
    """the bendy-limb helper rig, following the main rig's bones (made again after the bones are edited)"""
    arm = rig.data
    old = bpy.data.objects.get(name + "_hose")
    if old and old.parent == rig:
        bpy.data.objects.remove(old)
    harm = bpy.data.armatures.new(name + "_hose")
    hose = bpy.data.objects.new(name + "_hose", harm)
    collection.objects.link(hose)
    hose.parent = rig
    harm.display_type = "WIRE"        # a helper: hidden once built (it still drives the bendy limbs)
    _edit(hose)
    hb = harm.edit_bones
    for limb, (up, lo, end, hn, _) in LIMBS.items():
        if up not in arm.bones or lo not in arm.bones:
            continue
        a, m, b = arm.bones[up].head_local, arm.bones[up].tail_local, arm.bones[lo].tail_local
        h = hb.new(hn); h.head, h.tail = a, b; h.bbone_segments = 10; h.use_deform = True
        h.align_roll(Vector((0, -1, 0)))
        r = hb.new("elbow_ref." + limb); r.head = m; r.tail = m + (b - a).normalized() * 0.03; r.parent = h; r.use_deform = False
        r.align_roll(Vector((0, -1, 0)))
        # the hand / foot moves with the main rig's
        if end in arm.bones:
            eb2 = hb.new(end); eb2.head, eb2.tail = arm.bones[end].head_local, arm.bones[end].tail_local; eb2.use_deform = True
            eb2.align_roll(Vector((0, -1, 0)))
    bpy.ops.object.mode_set(mode="OBJECT")
    for limb, (up, lo, end, hn, prop) in LIMBS.items():
        if hn not in hose.pose.bones:
            continue
        hp = hose.pose.bones[hn]
        c = hp.constraints.new("COPY_LOCATION"); c.target = rig; c.subtarget = up
        c = hp.constraints.new("STRETCH_TO"); c.target = rig; c.subtarget = lo; c.head_tail = 1.0; c.volume = "VOLUME_XZX"; c.bulge = 1.0
        rp = hose.pose.bones["elbow_ref." + limb]
        c = rp.constraints.new("COPY_LOCATION"); c.target = rig; c.subtarget = lo; c.head_tail = 0.0
        if end in hose.pose.bones:
            c = hose.pose.bones[end].constraints.new("COPY_TRANSFORMS"); c.target = rig; c.subtarget = end
        # curve: how far the elbow sits off the shoulder-wrist line (in the hose bone's sideways axis), times a
        # factor that grows with the style (rubber: the arc passes the elbow; elastic: bows further)
        for chan in ("bbone_curveinx", "bbone_curveoutx"):
            fc = hp.driver_add(chan)
            d = fc.driver
            d.type = "SCRIPTED"
            v = d.variables.new(); v.name = "e"; v.type = "TRANSFORMS"
            v.targets[0].id = hose; v.targets[0].bone_target = "elbow_ref." + limb
            v.targets[0].transform_type = "LOC_X"; v.targets[0].transform_space = "LOCAL_SPACE"
            v2 = d.variables.new(); v2.name = "s"; v2.type = "SINGLE_PROP"
            v2.targets[0].id = rig; v2.targets[0].data_path = '["%s"]' % prop
            d.expression = "e * 1.33 * min(max(s, 0) / 0.66, 1) * (1 + max(0, s - 0.66) * 1.0)"
    return hose


# ---------------------------------------------------------------- binding the drawing to the bones
def _seg_t(p, a, b):
    ab = b - a
    L2 = ab.length_squared or 1e-9
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return t, (a + ab * t - p).length


ASSIGN = [("auto", "Auto (from its name)", "Its name: a body part word, or the name of a bone / bone chain"),
          ("torso", "Body", ""), ("head", "Head", ""), ("hat", "Hat / hair / on the head", ""),
          ("right_arm", "Right arm", "The character's right (picture left)"), ("left_arm", "Left arm", ""),
          ("right_leg", "Right leg", ""), ("left_leg", "Left leg", ""),
          ("bone", "One bone", "Moves with the bone picked in 'Bone' (any bone, also ones you added)"),
          ("chain", "Bone chain (smooth)", "Bends smoothly along every bone whose name starts with 'Bone' (tail, tentacle, fin...)"),
          ("nearest", "Nearest bones (smooth)", "Each point follows the bones closest to it, blended (soft bodies, blobs, sea animals)")]
STD_BONES = {b for b, *_ in BONES} | {"root"}


def chain_bones(arm, prefix):
    """bones of a chain: the bone named `prefix` and every `prefix.NN` / `prefix_NN`, in order"""
    if not prefix:
        return []
    out = [b.name for b in arm.bones if b.use_deform and (b.name == prefix or b.name.startswith(prefix + ".") or b.name.startswith(prefix + "_"))]
    return sorted(out, key=lambda n: (len(n), n))


def follow_mode(ob, part, arm):
    """-> (mode, bones): ('std', None) for the body-part rules, or ('bone' | 'chain' | 'nearest', [bone names])"""
    a = getattr(ob, "tooner_bind_as", None) if ob is not None else None
    bone = (getattr(ob, "tooner_bone", "") or (ob.get("tooner_bone_name", "") if ob is not None else "")) if ob is not None else ""
    if a == "bone" and bone in arm.bones:
        return "bone", [bone]
    if a == "chain":
        bs = chain_bones(arm, bone) or chain_bones(arm, part)
        if bs:
            return "chain", bs
    if a == "nearest":
        return "nearest", [b.name for b in arm.bones if b.use_deform]
    if a in ("auto", "", None):
        # a part named like a bone / bone chain you added (tail, fin.L, tentacle_3...) follows it
        for key in (bone, part, part.split(".")[0]):
            bs = chain_bones(arm, key)
            if bs and not set(bs) <= STD_BONES:
                return ("chain" if len(bs) > 1 else "bone"), bs
    return "std", None


def smooth_weights(arm, bones, p, power=4.0, keep=3):
    """weights for a point from the bones nearest to it (inverse distance, normalised, the closest `keep`)"""
    ds = []
    for n in bones:
        b = arm.bones[n]
        _t, d = _seg_t(p, b.head_local, b.tail_local)
        ds.append((d, n))
    ds.sort()
    ds = ds[:keep]
    if ds[0][0] < 1e-6:
        return {ds[0][1]: 1.0}
    w = [(1.0 / (d + 1e-4) ** power, n) for d, n in ds]
    tot = sum(x for x, _ in w)
    return {n: x / tot for x, n in w if x / tot > 0.01}


def bind_as(ob, part):
    """what a part follows: its own name ("auto") or the choice made in the rig setup"""
    a = getattr(ob, "tooner_bind_as", None) if ob is not None else None
    if a is None and ob is not None:
        v = ob.get("tooner_bind_as", "auto")
        a = ASSIGN[v][0] if isinstance(v, int) and 0 <= v < len(ASSIGN) else v
    if a in ("auto", "", None):
        # a limb named without a side, or named from the picture's side: its side from where it is drawn
        lim = ob.get("tooner_limb") if ob is not None else None
        return lim or part
    return "hat" if a == "hat" else a


def prop_name(_, kind):
    return "style_arms" if kind == "arm" else "style_legs"


def _depth_last(ob):
    i = ob.modifiers.find("Tooner depth")
    if i >= 0 and i != len(ob.modifiers) - 1:
        ob.modifiers.move(i, len(ob.modifiers) - 1)


def bind(built, rig, hose):
    arm = rig.data
    B = lambda n: (arm.bones[n].head_local, arm.bones[n].tail_local) if n in arm.bones else None
    for part, ob in built["objects"]:
        kind, s = classify(bind_as(ob, part))
        me = ob.data
        if kind in ("arm", "leg") and not (B(LIMBS[("arm." if kind == "arm" else "leg.") + s][0]) and B(LIMBS[("arm." if kind == "arm" else "leg.") + s][1])):
            kind = "torso"          # this rig has no such limb: the part rides on the body
        for m in list(ob.modifiers):
            if m.name != "Tooner depth":                 # a box part keeps its thickness
                ob.modifiers.remove(m)
        ob.vertex_groups.clear()
        mod = ob.modifiers.new("Rig", "ARMATURE"); mod.object = rig; mod.use_vertex_groups = True
        _depth_last(ob)
        fm, fb = follow_mode(ob, part, arm)
        if fm != "std":
            groups = {}
            for v in me.vertices:
                for g, w in smooth_weights(arm, fb, v.co).items():
                    groups.setdefault(g, ([], []))
                    groups[g][0].append(v.index); groups[g][1].append(w)
            for g, (ii, ww) in groups.items():
                vg = ob.vertex_groups.new(name=g)
                for i, w in zip(ii, ww):
                    vg.add([i], w, "REPLACE")
            continue
        if kind == "torso" and "pelvis" in arm.bones:
            groups = {}
            for v in me.vertices:
                for g, w in torso_weights(arm, v.co).items():
                    groups.setdefault(g, []).append((v.index, w))
            for g, iw in groups.items():
                vg = ob.vertex_groups.new(name=g)
                for i, w in iw:
                    vg.add([i], w, "REPLACE")
            continue
        if kind in ("torso", "head", "acc"):
            g = ob.vertex_groups.new(name={"torso": "hips", "head": "head", "acc": "hat" if ("hat" in arm.bones and not is_hair(bind_as(ob, part))) else "head"}[kind])
            g.add(range(len(me.vertices)), 1.0, "REPLACE")
            continue
        limb = ("arm." if kind == "arm" else "leg.") + s
        up, lo, end, hn, prop = LIMBS[limb]
        if not (B(up) and B(lo)):
            continue
        gu, gl = ob.vertex_groups.new(name=up), ob.vertex_groups.new(name=lo)
        ge = ob.vertex_groups.new(name=end) if B(end) else None
        gh = ob.vertex_groups.new(name=hn)
        ghe = ob.vertex_groups.new(name=end + "@hose") if B(end) else None
        gmix = ob.vertex_groups.new(name="stylemix")
        (ua, ub), (la, lb) = B(up), B(lo)
        ends = B(end)
        L = (ub - ua).length + (lb - la).length
        for v in me.vertices:
            p = v.co
            tu, du = _seg_t(p, ua, ub)
            tl, dl = _seg_t(p, la, lb)
            on_end = False
            if ends and kind == "leg":
                te, de = _seg_t(p, ends[0], ends[1])
                on_end = p.z < ends[0].z + 0.02 and de < min(du, dl) + 0.01
            elif ends and kind == "arm":
                on_end = tl >= 0.999 and (p - lb).length > 0.02
            gmix.add([v.index], 0.0, "REPLACE")
            if on_end:
                ge.add([v.index], 1.0, "REPLACE")
                ghe.add([v.index], 1.0, "REPLACE")
                continue
            # hinge: upper / lower, blended over 8 % of the limb around the elbow
            w = (du - dl) / max(1e-6, 0.08 * L) * 0.5 + 0.5
            w = max(0.0, min(1.0, w))
            if w < 1:
                gu.add([v.index], 1 - w, "REPLACE")
            if w > 0:
                gl.add([v.index], w, "REPLACE")
            gh.add([v.index], 1.0, "REPLACE")
        # the hose rig's hand / foot bone is named like the main one, so the hand / foot group serves both
        if ghe:
            ob.vertex_groups.remove(ghe)
        ob.vertex_groups.remove(gmix)
        # limb style: below 0.2 the hinge rig (normal), from 0.2 the bendy hose rig, its curve growing with the
        # style (soft, rubber, elastic). One switch, not a weight blend (Blender's armature multi-modifier does not
        # give the hose shape back), and only one armature deforms the limb at a time (light).
        m2 = ob.modifiers.new("Hose", "ARMATURE"); m2.object = hose; m2.use_vertex_groups = True
        _depth_last(ob)
        for mod, expr in ((mod, "s < 0.2"), (m2, "s >= 0.2")):
            for prop in ("show_viewport", "show_render"):
                fc = mod.driver_add(prop)
                d = fc.driver; d.type = "SCRIPTED"
                v = d.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = rig; v.targets[0].data_path = '["%s"]' % prop_name(prop, kind)
                d.expression = expr


def torso_weights(arm, p):
    """the body: the pelvis at the bottom, the lower spine (hips) in the middle, the chest at the top, blended so it
    bends smoothly"""
    pz = arm.bones["pelvis"].head_local.z
    if "hips" not in arm.bones:
        return {"pelvis": 1.0}
    sz = arm.bones["hips"].tail_local.z
    nz = arm.bones["chest"].tail_local.z if "chest" in arm.bones else sz + 0.1
    def blend(z, a, b, w):
        t = max(0.0, min(1.0, (z - (a - w / 2)) / max(w, 1e-5)))
        return t * t * (3 - 2 * t)
    w1 = blend(p.z, pz + (sz - pz) * 0.35, 0, (sz - pz) * 0.4)
    out = {"pelvis": 1 - w1, "hips": w1}
    if "chest" in arm.bones:
        w2 = blend(p.z, sz, 0, (nz - sz) * 0.5)
        out = {"pelvis": out["pelvis"] * (1 - w2), "hips": out["hips"] * (1 - w2), "chest": w2}
    return {k: v for k, v in out.items() if v > 0.001} or {"pelvis": 1.0}


def merge_parts(objects):
    """one mesh per body part (head, hair, left arm ...) instead of one per SVG shape: far fewer objects to draw and
    keep track of. Layer order is kept (each shape keeps its depth), every colour stays a material slot."""
    groups = {}
    for part, ob in objects:
        groups.setdefault(part, []).append(ob)
    out = []
    for part, obs in groups.items():
        if len(obs) == 1:
            out.append((part, obs[0])); continue
        base = obs[0]
        with bpy.context.temp_override(active_object=base, selected_editable_objects=obs, selected_objects=obs, object=base):
            bpy.ops.object.join()
        base.name = base.name.split(".")[0].rsplit("_", 1)[0] if "_" in base.name else base.name
        base.name = part
        out.append((part, base))
    return out




def setup_start(svg_path, name="Character", height=1.3, rig_type="biped"):
    """step 1 of the rig setup: the drawing and the bones placed on it, not bound yet (move / scale the bones,
    choose what each part follows, then setup_finish)"""
    from . import svgimport
    built = svgimport.build_character(svg_path, name, height)
    built["objects"] = merge_parts(built["objects"])
    for part, ob in built["objects"]:
        if "front" in part.lower():
            for v in ob.data.vertices:
                v.co.y -= 0.025 * height
    J = find_joints(built["elements"])
    for part, ob in built["objects"]:
        if part in J.get("_limbs", {}):
            ob["tooner_limb"] = J["_limbs"][part]
    built.setdefault("height", height)
    rig, _ = build_rig(name, built, J, built["collection"], with_hose=False, rig_type=rig_type)
    for _p, ob in built["objects"]:
        ob.parent = rig
        ob.matrix_parent_inverse = rig.matrix_world.inverted()
    rig["tooner_character"] = name
    rig["tooner_height"] = height
    rig["tooner_svg"] = os.path.abspath(svg_path)
    rig["tooner_map"] = built["map"]
    rig["look"] = "mesh"
    rig["tooner_setup"] = 1
    return rig


def setup_finish(rig):
    """step 2: the bendy-limb helper from the bones as they are now, every part bound to its bones"""
    if rig.mode != "OBJECT":
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="OBJECT")
    name = rig.get("tooner_character", rig.name.replace("_rig", ""))
    coll = rig.users_collection[0] if rig.users_collection else bpy.context.scene.collection
    hose = build_hose(name, rig, coll)
    parts = [(o.get("tooner_part", o.name), o) for o in rig.children if o.type == "MESH" and o.get("tooner_part")]
    mw = {o: o.matrix_world.copy() for _, o in parts}
    for _, o in parts:                      # bind in the rest pose, in world space
        o.parent = None; o.matrix_world = mw[o]
        o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
    # every part as a clean quad grid (rows along the bones / down the body) with its drawing on it
    if rig.get("tq_auto", 1):
        from . import quadparts
        todo = [o for _, o in parts if not o.get("tooner_quad")]
        if todo:
            quadparts.quadify(rig, todo, mode=rig.get("tq_mode", "2d"), depth=rig.get("tq_depth", 0.5))
    bind({"objects": parts}, rig, hose)
    for _, ob in parts:
        ob.parent = rig
        ob.matrix_parent_inverse = rig.matrix_world.inverted()
    hose.hide_viewport = True
    hose.hide_select = True
    from . import ikfk
    if "pelvis" in rig.data.bones:
        ikfk.build(rig)
    if "tooner_setup" in rig:
        del rig["tooner_setup"]
    # a Grease Pencil body made before: make it again on the new bones
    from . import gpchar
    had = gpchar.gp_parts(rig)
    if had:
        look = rig.get("look", "mesh")
        for o in had:
            bpy.data.objects.remove(o)
        gpchar.build_gp(rig)
        gpchar.set_look(rig, look)
    return rig


DEFAULT_CHARACTER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "library", "characters", "bob.svg")


def make_character(svg_path, name="Character", height=1.3, rig_type="biped"):
    """one click: setup_start + setup_finish with the bones as found from the drawing"""
    rig = setup_start(svg_path, name, height, rig_type)
    return setup_finish(rig)


# ---------------------------------------------------------------- your own bones: chains for any part, any animal
def _part_points(ob):
    mw = ob.matrix_world
    return [mw @ v.co for v in ob.data.vertices] if ob.type == "MESH" else []


def chain_for_part(rig, ob, count=4, name=None, root_bone=None):
    """a chain of `count` bones along a part's long side (tail, tentacle, fin, snake body, ear...), from the end
    nearest the body to its tip; the part is set to bend along it. -> the bone names"""
    import numpy as np
    from mathutils import Vector as V
    part = str(ob.get("tooner_part", ob.name))
    name = name or part.replace(" ", "_")
    if rig.mode != "OBJECT":
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="OBJECT")
    pose = rig.data.pose_position
    rig.data.pose_position = "REST"; bpy.context.view_layer.update()
    P = np.array([tuple(rig.matrix_world.inverted() @ q) for q in _part_points(ob)])
    rig.data.pose_position = pose
    if len(P) < 3:
        raise ValueError("no points in " + part)
    c = P.mean(0)
    xz = P[:, [0, 2]] - c[[0, 2]]
    _u, _s, vt = np.linalg.svd(xz, full_matrices=False)
    ax = vt[0]
    t = xz @ ax
    a = V((c[0] + ax[0] * t.min(), c[1], c[2] + ax[1] * t.min()))
    b = V((c[0] + ax[0] * t.max(), c[1], c[2] + ax[1] * t.max()))
    arm = rig.data
    # the root end: the end nearer to the body (another deform bone), so the tip swings
    others = [bn for bn in arm.bones if bn.use_deform and not bn.name.startswith(name)]
    if root_bone and root_bone in arm.bones:
        parent = arm.bones[root_bone]
    elif others:
        da = min(_seg_t(a, o.head_local, o.tail_local)[1] for o in others)
        db = min(_seg_t(b, o.head_local, o.tail_local)[1] for o in others)
        if db < da:
            a, b = b, a
        parent = min(others, key=lambda o: _seg_t(a, o.head_local, o.tail_local)[1])
    else:
        parent = None
    pname = parent.name if parent else None
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones
    if name in eb and not eb[name].get("tooner_chain"):
        name = name + "_chain"           # a bone you made with this name stays as it is
    for e in [e for e in eb if e.name.startswith(name + ".") and e.name[len(name) + 1:].isdigit()]:
        eb.remove(e)
    names = []
    prev = eb.get(pname) if pname else None
    for i in range(count):
        e = eb.new("%s.%02d" % (name, i + 1))
        e.head = a.lerp(b, i / count); e.tail = a.lerp(b, (i + 1) / count)
        e.parent = prev; e.use_connect = i > 0; e.use_deform = True
        e.align_roll(Vector((0, -1, 0)))
        e["tooner_chain"] = name
        prev = e; names.append(e.name)
    bpy.ops.object.mode_set(mode="OBJECT")
    for n in names:
        rig.pose.bones[n].rotation_mode = "XYZ"
    try:
        ob.tooner_bind_as = "chain"
        ob.tooner_bone = name
    except (AttributeError, TypeError):
        ob["tooner_bone_name"] = name
    return names


CREATURES = {   # template: part words -> bones per chain
    "fish": ({"tail": 4, "fin": 3, "body": 5}, "Fish: a bending body, a tail and fins"),
    "octopus": ({"tentacle": 5, "arm": 5, "leg": 5}, "Octopus / squid / jellyfish: every tentacle a chain of 5"),
    "snake": ({"body": 8, "tail": 5}, "Snake / worm / eel: the whole body one long chain"),
    "quadruped": ({"tail": 4, "ear": 2, "leg": 3}, "Four legs: each leg, the tail and ears as chains"),
    "bird": ({"wing": 3, "tail": 2}, "Bird / bat: wings and tail as chains"),
    "any": ({"tail": 4, "fin": 3, "tentacle": 5, "wing": 3, "ear": 2, "antenna": 3, "whisker": 2}, "Any extra part named tail, fin, tentacle, wing, ear..."),
}


def creature_chains(rig, template="any", count=None):
    """bone chains for every part whose name has one of the template's words; -> {part: [bones]}"""
    words, _ = CREATURES[template]
    made = {}
    parts = [o for o in rig.children if o.type == "MESH" and o.get("tooner_part")]
    for ob in parts:
        p = str(ob.get("tooner_part")).lower()
        w = next((w for w in words if w in p), None)
        if not w:
            continue
        if template not in ("octopus", "quadruped") and classify(p)[0] in ("arm", "leg"):
            continue
        made[ob.get("tooner_part")] = chain_for_part(rig, ob, count or words[w])
    return made


def wave_chain(rig, prefix, amplitude=15.0, cycle=24, delay=0.18, start=None, axis=2):
    """swim / wave: every bone of the chain swings like a wave travelling to the tip (keyless: an F-curve
    generator on its bend, so it runs for ever); amplitude in degrees, cycle in frames, delay per bone in cycles"""
    import math as m
    from .compat import fcurves_of
    bones = chain_bones(rig.data, prefix)
    if not rig.animation_data:
        rig.animation_data_create()
    if not rig.animation_data.action:
        rig.animation_data.action = bpy.data.actions.new(rig.name + "_action")
    f0 = bpy.context.scene.frame_current if start is None else start
    for i, n in enumerate(bones):
        pb = rig.pose.bones[n]
        pb.rotation_mode = "XYZ"
        path = 'pose.bones["%s"].rotation_euler' % n
        pb.keyframe_insert("rotation_euler", index=axis, frame=f0)
        fc = next(f for f in fcurves_of(rig) if f.data_path == path and f.array_index == axis)
        for md in [md for md in fc.modifiers if md.type == "FNGENERATOR"]:
            fc.modifiers.remove(md)
        g = fc.modifiers.new("FNGENERATOR")
        g.function_type = "SIN"
        g.amplitude = m.radians(amplitude) * (0.6 + 0.4 * (i + 1) / max(1, len(bones)))
        g.phase_multiplier = 2 * m.pi / cycle
        g.phase_offset = -2 * m.pi * delay * i - 2 * m.pi * f0 / cycle
        g.use_additive = True
    return bones
