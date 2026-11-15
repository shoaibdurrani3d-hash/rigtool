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


def find_joints(elements):
    """svg-space joints from the named parts: shoulders/elbows/wrists from the arm strokes, hips/knees/ankles/toes from
    the legs, the torso's hip and chest, the head's base and top"""
    parts = {}
    for e in elements:
        parts.setdefault(e.part, []).append(e)
    pts_of = lambda es: [q for e in es for s in e.subs for q in _bez_samples(s, 6)]
    torso_pts = pts_of([e for p, es in parts.items() for e in es if classify(p)[0] == "torso"]) or pts_of(elements)
    tx0, ty0 = min(p[0] for p in torso_pts), min(p[1] for p in torso_pts)
    tx1, ty1 = max(p[0] for p in torso_pts), max(p[1] for p in torso_pts)
    tc = ((tx0 + tx1) / 2, (ty0 + ty1) / 2)
    J = {"hip": (tc[0], ty1 - (ty1 - ty0) * 0.18), "chest": (tc[0], ty0 + (ty1 - ty0) * 0.15), "neck": (tc[0], ty0)}
    head_pts = pts_of([e for p, es in parts.items() for e in es if classify(p)[0] == "head"])
    if head_pts:
        hx = (min(p[0] for p in head_pts) + max(p[0] for p in head_pts)) / 2
        J["head"] = (hx, max(p[1] for p in head_pts) - (max(p[1] for p in head_pts) - min(p[1] for p in head_pts)) * 0.1)
        J["headTop"] = (hx, min(p[1] for p in head_pts))
    else:
        J["head"], J["headTop"] = J["neck"], (J["neck"][0], J["neck"][1] - (ty1 - ty0) * 0.6)
    acc_pts = pts_of([e for p, es in parts.items() for e in es if classify(p)[0] == "acc"])
    if acc_pts:
        ax = (min(p[0] for p in acc_pts) + max(p[0] for p in acc_pts)) / 2
        J["acc"] = (ax, max(p[1] for p in acc_pts)); J["accTop"] = (ax, min(p[1] for p in acc_pts))
    for p, es in parts.items():
        kind, s = classify(p)
        if kind == "arm":
            # the longest drawn path is the arm; its end nearer the torso's top is the shoulder
            best = max((sub for e in es for sub in e.subs), key=lambda sub: math.dist(sub["start"], sub["segs"][-1][2]))
            pts = _bez_samples(best, 16)
            a, b = pts[0], pts[-1]
            d = lambda q: math.dist(q, (tc[0], ty0))
            if d(b) < d(a):
                pts = pts[::-1]
            J["shoulder" + s], J["elbow" + s], J["wrist" + s] = pts[0], _arc_point(pts, 0.5), pts[-1]
            v = (pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]); n = math.hypot(*v) or 1
            arm_len = math.dist(pts[0], pts[-1])
            J["hand" + s] = (pts[-1][0] + v[0] / n * arm_len * 0.18, pts[-1][1] + v[1] / n * arm_len * 0.18)
        elif kind == "leg":
            lp = pts_of(es)
            y0, y1 = min(q[1] for q in lp), max(q[1] for q in lp)
            H = y1 - y0
            top = [q for q in lp if q[1] < y0 + H * 0.04]
            hipx = sum(q[0] for q in top) / len(top)
            band = [q for q in lp if y1 - H * 0.2 < q[1] < y1 - H * 0.12]
            ankx = sum(q[0] for q in band) / len(band) if band else hipx
            foot = [q for q in lp if q[1] > y1 - H * 0.1]
            ankle = (ankx, y1 - H * 0.08)
            toe = max(foot, key=lambda q: abs(q[0] - ankx)) if foot else (ankx, y1)
            J["hip" + s] = (hipx, y0 + H * 0.02)
            J["ankle" + s] = ankle
            J["knee" + s] = ((hipx + ankx) / 2, (y0 + ankle[1]) / 2)
            J["toe" + s] = (toe[0], y1 - H * 0.02)
            J["ground"] = y1
    return J


# ---------------------------------------------------------------- the armature
BONES = [  # name, head joint, tail joint, parent, deform
    ("hips", "hip", "chest", "root", True),
    ("head", "head", "headTop", "hips", True),
    ("hat", "acc", "accTop", "head", True),
]
for s in ("R", "L"):
    BONES += [("upper_arm." + s, "shoulder" + s, "elbow" + s, "hips", True), ("forearm." + s, "elbow" + s, "wrist" + s, "upper_arm." + s, True),
              ("hand." + s, "wrist" + s, "hand" + s, "forearm." + s, True),
              ("thigh." + s, "hip" + s, "knee" + s, "hips", True), ("shin." + s, "knee" + s, "ankle" + s, "thigh." + s, True),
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
    hose = build_hose(name, rig, collection) if with_hose else None
    return rig, hose


RIG_TYPES = {
    "biped": ("Biped", "Hips, head, hat / hair, arms with hands, legs with feet"),
    "biped_simple": ("Biped, no hands / feet", "Arms and legs in two pieces each; hands and feet ride on them"),
    "blob": ("Body + head", "No limbs: hips, head and hat only (blobs, objects, simple mascots)"),
}
RIG_DROP = {"biped": (), "biped_simple": ("hand.R", "hand.L", "foot.R", "foot.L"),
            "blob": tuple(b for b, *_ in BONES if b not in ("hips", "head", "hat"))}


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


ASSIGN = [("auto", "Auto (from its name)", ""), ("torso", "Body", ""), ("head", "Head", ""), ("hat", "Hat / hair / on the head", ""),
          ("right_arm", "Right arm", "The character's right (picture left)"), ("left_arm", "Left arm", ""),
          ("right_leg", "Right leg", ""), ("left_leg", "Left leg", "")]


def bind_as(ob, part):
    """what a part follows: its own name ("auto") or the choice made in the rig setup"""
    a = getattr(ob, "tooner_bind_as", None) if ob is not None else None
    if a is None and ob is not None:
        v = ob.get("tooner_bind_as", "auto")
        a = ASSIGN[v][0] if isinstance(v, int) and 0 <= v < len(ASSIGN) else v
    return part if a in ("auto", "", None) else ("hat" if a == "hat" else a)


def prop_name(_, kind):
    return "style_arms" if kind == "arm" else "style_legs"


def bind(built, rig, hose):
    arm = rig.data
    B = lambda n: (arm.bones[n].head_local, arm.bones[n].tail_local) if n in arm.bones else None
    for part, ob in built["objects"]:
        kind, s = classify(bind_as(ob, part))
        me = ob.data
        if kind in ("arm", "leg") and not (B(LIMBS[("arm." if kind == "arm" else "leg.") + s][0]) and B(LIMBS[("arm." if kind == "arm" else "leg.") + s][1])):
            kind = "torso"          # this rig has no such limb: the part rides on the body
        for m in list(ob.modifiers):
            ob.modifiers.remove(m)
        ob.vertex_groups.clear()
        mod = ob.modifiers.new("Rig", "ARMATURE"); mod.object = rig; mod.use_vertex_groups = True
        if kind in ("torso", "head", "acc"):
            g = ob.vertex_groups.new(name={"torso": "hips", "head": "head", "acc": "hat" if "hat" in arm.bones else "head"}[kind])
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
        for mod, expr in ((mod, "s < 0.2"), (m2, "s >= 0.2")):
            for prop in ("show_viewport", "show_render"):
                fc = mod.driver_add(prop)
                d = fc.driver; d.type = "SCRIPTED"
                v = d.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = rig; v.targets[0].data_path = '["%s"]' % prop_name(prop, kind)
                d.expression = expr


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
    bind({"objects": parts}, rig, hose)
    for _, ob in parts:
        ob.parent = rig
        ob.matrix_parent_inverse = rig.matrix_world.inverted()
    hose.hide_viewport = True
    hose.hide_select = True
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


DEFAULT_CHARACTER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "library", "characters", "toonie.svg")


def make_character(svg_path, name="Character", height=1.3, rig_type="biped"):
    """one click: setup_start + setup_finish with the bones as found from the drawing"""
    rig = setup_start(svg_path, name, height, rig_type)
    return setup_finish(rig)
