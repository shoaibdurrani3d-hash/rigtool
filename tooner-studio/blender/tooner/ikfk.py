# Tooner rig 2.0: the Tooner app's way of posing on a Blender armature.
#
#   root ─ pelvis ─┬─ hips (lower spine) ─ chest ─┬─ neck ─ head ─ hat
#                  │                              └─ shoulder ─ upper_arm ─ forearm ─ hand   (R, L)
#                  └─ thigh ─ shin ─ foot                                                    (R, L)
#
#   - pelvis carries the legs (move it down: a crouch; the feet stay put when the legs are on IK), hips is the spine
#     (bend the body without swinging the legs);
#   - every limb and the spine / head have IK and FK, switched (and blended) by keyable sliders on the rig:
#     ik_arm.R / ik_arm.L / ik_leg.R / ik_leg.L / ik_spine (0 FK … 1 IK). IK controls: hand_ik, foot_ik (the hand /
#     foot follows their turn too), elbow_pole / knee_pole (which way the joint bends), head_ik;
#   - switching keeps the pose (snap FK → IK and IK → FK), "pin" = IK + key where it is now (feet stay planted);
#   - joint locks (a locked joint does not bend, by hand or by IK) and natural limits (elbows / knees bend one way);
#   - every joint has a round handle you can click in pose mode, IK controls are squares, poles diamonds.
import math

import bpy
from mathutils import Matrix, Vector

LIMB_IK = {   # prop: (upper, lower, end, ik control, pole, kind)
    "ik_arm.R": ("upper_arm.R", "forearm.R", "hand.R", "hand_ik.R", "elbow_pole.R", "arm"),
    "ik_arm.L": ("upper_arm.L", "forearm.L", "hand.L", "hand_ik.L", "elbow_pole.L", "arm"),
    "ik_leg.R": ("thigh.R", "shin.R", "foot.R", "foot_ik.R", "knee_pole.R", "leg"),
    "ik_leg.L": ("thigh.L", "shin.L", "foot.L", "foot_ik.L", "knee_pole.L", "leg"),
}
SPINE_IK = ("ik_spine", ("hips", "chest", "neck", "head"), "head_ik")
SPINE = ("hips", "chest", "neck", "head")
CONTROLS = [c for v in LIMB_IK.values() for c in (v[3], v[4])] + ["head_ik"]
LIMITS = {   # natural limits (degrees, in the picture plane): (min, max) of the bend, signed per side at build
    "forearm": (-165, 165), "shin": (-155, 155), "hand": (-90, 90), "foot": (-60, 60), "head": (-80, 80), "neck": (-60, 60),
}
WGT = "Tooner widgets"


def _side_out(name):
    """picture direction (+x right) that is 'outward' for a .R / .L bone: the character's right is picture left"""
    return -1.0 if name.endswith(".R") else 1.0


def _driver(owner, path, rig, prop, expr="v"):
    fc = owner.driver_add(path)
    d = fc.driver; d.type = "SCRIPTED"
    for v in list(d.variables):
        d.variables.remove(v)
    v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = rig; v.targets[0].data_path = '["%s"]' % prop
    d.expression = expr
    return fc


def _prop(rig, name, default, lo=0.0, hi=1.0, desc=""):
    if name not in rig:
        rig[name] = default
    rig.id_properties_ui(name).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)


def build(rig):
    """add (or remake from the bones as they are now) the IK controls, constraints, switches, limits and handles"""
    arm = rig.data
    bpy.context.view_layer.objects.active = rig
    for o in bpy.context.view_layer.objects:
        o.select_set(o == rig)
    if rig.mode != "EDIT":
        bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones
    for n in CONTROLS:
        if n in eb:
            eb.remove(eb[n])
    root = eb.get("root")
    h = float(rig.get("tooner_height", 1.3))
    made = []
    # a straight limb gives IK no bend to start from: nudge the knee / elbow a touch outward (it then bends that way)
    for prop, (up, lo, end, ctl, pole, kind) in LIMB_IK.items():
        if up in eb and lo in eb:
            u, l = eb[up], eb[lo]
            a, m, t = u.head, l.head, l.tail
            d1, d2 = (m - a).normalized(), (t - m).normalized()
            if d1.angle(d2, 0.0) < math.radians(4):
                L = (m - a).length + (t - m).length
                nm = m + Vector((_side_out(up), 0, 0)) * 0.025 * L
                u.tail = nm; l.head = nm
                u.align_roll(Vector((0, -1, 0))); l.align_roll(Vector((0, -1, 0)))
    for prop, (up, lo, end, ctl, pole, kind) in LIMB_IK.items():
        if up not in eb or lo not in eb:
            continue
        u, l = eb[up], eb[lo]
        e = eb.new(ctl)
        if end in eb:
            e.head, e.tail = eb[end].head.copy(), eb[end].tail.copy()
        else:
            e.head = l.tail.copy(); e.tail = l.tail + (l.tail - l.head).normalized() * 0.05 * h
        e.parent = root; e.use_deform = False
        e.align_roll(Vector((0, -1, 0)))
        p = eb.new(pole)
        # the pole sits off the joint, outward in the picture: the limb bends in the picture plane
        out = Vector((_side_out(up), 0, 0))
        dist = (u.tail - u.head).length * 1.2
        p.head = l.head + out * dist
        p.tail = p.head + Vector((0, 0, 0.04 * h))
        p.parent = root; p.use_deform = False
        made.append(prop)
    if "head" in eb and "hips" in eb:
        e = eb.new("head_ik")
        hd = eb["head"]
        e.head = hd.tail.copy(); e.tail = hd.tail + (hd.tail - hd.head).normalized() * 0.08 * h
        e.parent = root; e.use_deform = False
        e.align_roll(Vector((0, -1, 0)))
    bpy.ops.object.mode_set(mode="POSE")
    pbs = rig.pose.bones
    for pb in pbs:
        pb.rotation_mode = "XYZ"
        for c in [c for c in pb.constraints if c.name.startswith("Tooner")]:
            pb.constraints.remove(c)
    for prop, (up, lo, end, ctl, pole, kind) in LIMB_IK.items():
        if prop not in made:
            continue
        _prop(rig, prop, 0.0, desc="%s %s: 0 FK (turn each part) … 1 IK (drag the %s)" % (kind, up[-1], "hand" if kind == "arm" else "foot"))
        c = pbs[lo].constraints.new("IK"); c.name = "Tooner IK"
        c.target = rig; c.subtarget = ctl; c.pole_target = rig; c.pole_subtarget = pole
        c.chain_count = 2; c.use_tail = True; c.use_stretch = False
        _driver(c, "influence", rig, prop)
        if end in pbs:
            cr = pbs[end].constraints.new("COPY_ROTATION"); cr.name = "Tooner IK turn"
            cr.target = rig; cr.subtarget = ctl
            _driver(cr, "influence", rig, prop)
    for n in ("chest", "neck", "head"):
        if n in pbs:
            pbs[n].lock_ik_x = pbs[n].lock_ik_y = True        # the spine bends in the picture plane
    if "head_ik" in pbs:
        _prop(rig, "ik_spine", 0.0, desc="Spine + head: 0 FK … 1 IK (drag head_ik: the body bends to follow)")
        c = pbs["head"].constraints.new("IK"); c.name = "Tooner IK"
        c.target = rig; c.subtarget = "head_ik"; c.use_tail = True; c.use_stretch = False
        c.chain_count = sum(1 for n in ("head", "neck", "chest") if n in pbs) or 2
        _driver(c, "influence", rig, "ik_spine")
    for prop, (up, lo, end, ctl, pole, kind) in LIMB_IK.items():
        for n in (up, lo):
            if n in pbs:
                pbs[n].lock_ik_x = pbs[n].lock_ik_y = True     # IK bends the limb in the picture plane
    _prop(rig, "limits", 1.0, desc="Natural joint limits on (1) / off (0)")
    _limits(rig)
    _pole_angles(rig)
    widgets(rig)
    bpy.ops.object.mode_set(mode="OBJECT")
    rig["tooner_rig2"] = 1
    return rig


def _bend_sign(rig, lo):
    """+1 when a positive turn of `lo` (local Z) bends the joint inward (toward the body's middle), else -1"""
    pb = rig.pose.bones[lo]
    old = pb.rotation_euler[2]
    bpy.context.view_layer.update()
    t0 = rig.matrix_world @ pb.tail
    pb.rotation_euler[2] = old + 0.2
    bpy.context.view_layer.update()
    t1 = rig.matrix_world @ pb.tail
    pb.rotation_euler[2] = old
    bpy.context.view_layer.update()
    mid = (rig.matrix_world @ rig.pose.bones["hips"].head).x if "hips" in rig.pose.bones else 0.0
    return 1.0 if abs(t1.x - mid) < abs(t0.x - mid) else -1.0


def _limits(rig):
    pbs = rig.pose.bones
    for pb in pbs:
        base = pb.name.split(".")[0]
        if base not in LIMITS:
            continue
        a, b = LIMITS[base]
        # front view: elbows and knees bend either way (a wave, a hand on the hip); the limits stop over-turning
        lo_, hi_ = a, b
        c = pb.constraints.new("LIMIT_ROTATION"); c.name = "Tooner limits"
        c.owner_space = "LOCAL"; c.use_limit_z = True
        c.min_z, c.max_z = math.radians(lo_), math.radians(hi_)
        c.use_transform_limit = True
        _driver(c, "influence", rig, "limits")
        pb.use_ik_limit_z = True
        pb.ik_min_z, pb.ik_max_z = math.radians(min(lo_, 0)), math.radians(max(hi_, 0))
        for ax in ("x", "y"):
            setattr(pb, "lock_ik_" + ax, True)          # IK bends only in the picture plane


def _pole_angles(rig):
    """the pole angle that keeps each limb exactly as it is at rest when IK is switched on"""
    pbs = rig.pose.bones
    for prop, (up, lo, end, ctl, pole, kind) in LIMB_IK.items():
        if lo not in pbs:
            continue
        c = pbs[lo].constraints.get("Tooner IK")
        if not c:
            continue
        keep = rig[prop]
        rig[prop] = 1.0
        best, err = 0.0, 1e9
        for deg in range(-180, 180, 5):
            c.pole_angle = math.radians(deg)
            bpy.context.view_layer.update()
            e = sum((pbs[b].tail - rig.data.bones[b].tail_local).length +
                    (pbs[b].matrix.col[0].xyz - rig.data.bones[b].matrix_local.col[0].xyz).length for b in (up, lo))
            if e < err:
                best, err = deg, e
        c.pole_angle = math.radians(best)
        rig[prop] = keep
    bpy.context.view_layer.update()


# ---------------------------------------------------------------- handles you can click
def _wgt_collection():
    coll = bpy.data.collections.get(WGT)
    if not coll:
        coll = bpy.data.collections.new(WGT)
        bpy.context.scene.collection.children.link(coll)
    coll.hide_viewport = coll.hide_render = True
    return coll


def _wgt(name, verts, edges):
    me = bpy.data.meshes.get(name) or bpy.data.meshes.new(name)
    me.clear_geometry()
    me.from_pydata(verts, edges, [])
    ob = bpy.data.objects.get(name)
    if not ob:
        ob = bpy.data.objects.new(name, me)
        _wgt_collection().objects.link(ob)
    return ob


def _circle(r, n=20, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), 0.0) for i in range(n)]


def widgets(rig):
    """a round handle on every joint (with a line down the bone), squares for IK controls, diamonds for poles"""
    h = float(rig.get("tooner_height", 1.3))
    r = 0.022 * h
    arm = rig.data
    for pb in rig.pose.bones:
        b = arm.bones[pb.name]
        L = b.length
        name = "WGT_%s_%s" % (rig.name, pb.name)
        if pb.name.startswith("hose") or pb.name.startswith("elbow_ref"):
            continue
        if pb.name in CONTROLS and "pole" in pb.name:
            v = [(0, -r, 0), (r, 0, 0), (0, r, 0), (-r, 0, 0)]
            e = [(0, 1), (1, 2), (2, 3), (3, 0)]
        elif pb.name in CONTROLS or pb.name == "root":
            s = r * (2.2 if pb.name == "root" else 1.3)
            v = [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)]
            e = [(0, 1), (1, 2), (2, 3), (3, 0)]
            if pb.name == "root":
                v = [(-s * 2.5, 0, -s), (s * 2.5, 0, -s), (s * 2.5, 0, s), (-s * 2.5, 0, s)]
        else:
            v = _circle(r)
            e = [(i, (i + 1) % len(v)) for i in range(len(v))]
            # the bone: a line from the joint's circle to the next joint
            i0 = len(v)
            v += [(0, r, 0), (0, L - r * 0.5, 0)]
            e += [(i0, i0 + 1)]
        # in the bone's own space: local X sideways, Y along the bone, Z toward the camera (drawn facing it)
        w = _wgt(name, v, e)
        pb.custom_shape = w
        pb.use_custom_shape_bone_size = False
        b.show_wire = True
        col = "THEME01" if pb.name.endswith(".R") else ("THEME04" if pb.name.endswith(".L") else "THEME09")
        if pb.name in CONTROLS:
            col = "THEME03"
        pb.color.palette = col
    arm.display_type = "OCTAHEDRAL"     # edit mode: real joints to grab
    rig.show_in_front = True


# ---------------------------------------------------------------- FK ↔ IK
def _fk_matrix(rig, name, cache):
    """the armature-space matrix of a bone from its own channels and parents only (what FK alone would give)"""
    if name in cache:
        return cache[name]
    b = rig.data.bones[name]
    pb = rig.pose.bones[name]
    if b.parent:
        P = _fk_matrix(rig, b.parent.name, cache)
        M = P @ (b.parent.matrix_local.inverted() @ b.matrix_local) @ pb.matrix_basis
    else:
        M = b.matrix_local @ pb.matrix_basis
    cache[name] = M
    return M


def _set_armature_matrix(rig, name, M):
    """set a bone's channels so its armature-space matrix is M (ignoring constraints)"""
    b = rig.data.bones[name]
    pb = rig.pose.bones[name]
    if b.parent:
        P = rig.pose.bones[b.parent.name].matrix
        rest = b.parent.matrix_local.inverted() @ b.matrix_local
        pb.matrix_basis = rest.inverted() @ P.inverted() @ M
    else:
        pb.matrix_basis = b.matrix_local.inverted() @ M


def to_ik(rig, prop, frame=None):
    """switch a limb to IK keeping the pose: the control goes where the FK hand / foot is, the pole where the joint points"""
    up, lo, end, ctl, pole, kind = LIMB_IK[prop]
    pbs = rig.pose.bones
    if ctl not in pbs:
        return
    bpy.context.view_layer.update()
    cache = {}
    Mend = _fk_matrix(rig, end if end in pbs else lo, cache)
    if end not in pbs:
        Mend = Mend.copy(); Mend.translation = _fk_matrix(rig, lo, cache) @ Vector((0, rig.data.bones[lo].length, 0))
    _set_armature_matrix(rig, ctl, Mend)
    bpy.context.view_layer.update()
    # pole: along the bend of the FK limb (or outward if straight)
    U, Lw = _fk_matrix(rig, up, cache), _fk_matrix(rig, lo, cache)
    a, m, t = U.translation, Lw.translation, Lw @ Vector((0, rig.data.bones[lo].length, 0))
    axis = (t - a)
    off = (m - a) - axis * ((m - a).dot(axis) / max(1e-9, axis.length_squared))
    if off.length < 1e-4:
        off = Vector((_side_out(up), 0, 0)) * 0.01
    Mp = Matrix.Translation(m + off.normalized() * rig.data.bones[up].length * 1.2) @ rig.data.bones[pole].matrix_local.to_3x3().to_4x4()
    _set_armature_matrix(rig, pole, Mp)
    rig[prop] = 1.0
    bpy.context.view_layer.update()
    if frame is not None:
        for n in (ctl, pole):
            pbs[n].keyframe_insert("location", frame=frame, group=n)
            pbs[n].keyframe_insert("rotation_euler", frame=frame, group=n)
        rig.keyframe_insert('["%s"]' % prop, frame=frame)


def to_fk(rig, prop, frame=None):
    """switch a limb to FK keeping the pose: each part turned to where IK has it now"""
    up, lo, end, ctl, pole, kind = LIMB_IK[prop]
    pbs = rig.pose.bones
    bpy.context.view_layer.update()
    want = {n: pbs[n].matrix.copy() for n in (up, lo, end) if n in pbs}
    rig[prop] = 0.0
    bpy.context.view_layer.update()
    for n in (up, lo, end):
        if n in want:
            prev = pbs[n].rotation_euler.copy()
            _set_armature_matrix(rig, n, want[n])
            pbs[n].rotation_euler = pbs[n].rotation_euler.to_matrix().to_euler("XYZ", prev)
            bpy.context.view_layer.update()
    if frame is not None:
        for n in (up, lo, end):
            if n in pbs:
                pbs[n].keyframe_insert("rotation_euler", frame=frame, group=n)
        rig.keyframe_insert('["%s"]' % prop, frame=frame)


def spine_to_ik(rig, frame=None):
    pbs = rig.pose.bones
    if "head_ik" not in pbs:
        return
    bpy.context.view_layer.update()
    M = _fk_matrix(rig, "head", {})
    M = M @ Matrix.Translation((0, rig.data.bones["head"].length, 0))
    _set_armature_matrix(rig, "head_ik", Matrix.Translation(M.translation) @ rig.data.bones["head_ik"].matrix_local.to_3x3().to_4x4())
    rig["ik_spine"] = 1.0
    bpy.context.view_layer.update()
    if frame is not None:
        pbs["head_ik"].keyframe_insert("location", frame=frame, group="head_ik")
        rig.keyframe_insert('["ik_spine"]', frame=frame)


def spine_to_fk(rig, frame=None):
    pbs = rig.pose.bones
    bpy.context.view_layer.update()
    want = {n: pbs[n].matrix.copy() for n in SPINE if n in pbs}
    rig["ik_spine"] = 0.0
    bpy.context.view_layer.update()
    for n in SPINE:
        if n in want:
            _set_armature_matrix(rig, n, want[n]); bpy.context.view_layer.update()
    if frame is not None:
        for n in want:
            pbs[n].keyframe_insert("rotation_euler", frame=frame, group=n)
        rig.keyframe_insert('["ik_spine"]', frame=frame)


def sync_ik(rig, frame=None):
    """after an FK pose (library pose, animation key): limbs that are on IK get their controls moved to it (keyed)"""
    for prop in LIMB_IK:
        if prop in rig and rig[prop] > 0.5:
            to_ik(rig, prop, frame)
    if rig.get("ik_spine", 0) > 0.5:
        spine_to_ik(rig, frame)


def pin(rig, prop, frame):
    """pin a hand / foot where it is now: IK on, its control keyed here (move the body, it stays)"""
    to_ik(rig, prop, frame)


# ---------------------------------------------------------------- locks
def is_locked(rig, bone):
    pb = rig.pose.bones[bone]
    return all(pb.lock_rotation) and pb.lock_ik_z


def set_lock(rig, bone, on):
    """a locked joint does not turn: not by hand, not by IK (the limb then swings as one piece)"""
    pb = rig.pose.bones[bone]
    pb.lock_rotation = (on, on, on)
    pb.lock_ik_z = on
    if not on:
        pb.lock_ik_x = pb.lock_ik_y = bone.split(".")[0] in ("upper_arm", "forearm", "thigh", "shin", "hand", "foot", "head", "neck", "chest")
