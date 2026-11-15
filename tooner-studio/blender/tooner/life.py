# Tooner: characters that feel alive, and walking along a path.
#
# Alive idle: slow breathing (the body stretches a little), the head drifting, the arms and legs swaying. It is
# made of Blender F-curve modifiers ADDED on top of whatever animation is there (poses, walks, your keys), so it
# never replaces your animation; "Remove" takes it off again. Every part gets its own speed and phase so nothing
# moves in lock-step.
#
# Walk along a path: draw or pick a curve, and the character follows it (Follow Path constraint, keyed from a start
# frame to an end frame) while a walk / run cycle loops for the whole trip. It faces the way it walks: moving left
# on screen uses the mirrored cycle. For 3D sets it can also turn with the path.
import math

import bpy

TAG = "Tooner life"
# bone: [(channel, index, kind, amount, period frames, phase)] kind: "sin" (smooth) or "noise" (wander)
LIFE = {
    "hips": [("scale", 1, "sin", 0.014, 84, 0.0), ("rotation_euler", 2, "noise", 1.6, 70, 0.1)],
    "head": [("rotation_euler", 2, "noise", 3.0, 60, 0.4), ("rotation_euler", 2, "sin", 1.2, 84, 1.3)],
    "hat": [("rotation_euler", 2, "noise", 1.5, 45, 0.8)],
    "upper_arm.R": [("rotation_euler", 2, "noise", 4.0, 90, 0.2), ("rotation_euler", 2, "sin", 1.5, 84, 2.0)],
    "upper_arm.L": [("rotation_euler", 2, "noise", 4.0, 95, 0.7), ("rotation_euler", 2, "sin", 1.5, 84, 2.3)],
    "forearm.R": [("rotation_euler", 2, "noise", 3.0, 70, 1.1)],
    "forearm.L": [("rotation_euler", 2, "noise", 3.0, 75, 1.6)],
    "hand.R": [("rotation_euler", 2, "noise", 4.0, 50, 0.3)],
    "hand.L": [("rotation_euler", 2, "noise", 4.0, 55, 0.9)],
    "thigh.R": [("rotation_euler", 2, "noise", 0.8, 110, 0.5)],
    "thigh.L": [("rotation_euler", 2, "noise", 0.8, 115, 1.4)],
}


def _fcurve(rig, bone, channel, index):
    from .compat import fcurves_of
    path = 'pose.bones["%s"].%s' % (bone, channel)
    for fc in fcurves_of(rig):
        if fc.data_path == path and fc.array_index == index:
            return fc
    pb = rig.pose.bones[bone]
    pb.keyframe_insert(channel, index=index, frame=bpy.context.scene.frame_start, group=bone)
    for fc in fcurves_of(rig):
        if fc.data_path == path and fc.array_index == index:
            return fc


def remove_life(rig):
    from .compat import fcurves_of
    for fc in fcurves_of(rig):
        for m in list(fc.modifiers):
            if getattr(m, "name", "").startswith(TAG):
                fc.modifiers.remove(m)
    rig["life"] = 0.0


def add_life(rig, strength=1.0, speed=1.0):
    """breathing + sway on top of the character's animation. strength 1 = natural, 2 = lively, 0.5 = subtle"""
    remove_life(rig)
    for bone, chans in LIFE.items():
        if bone not in rig.pose.bones:
            continue
        for k, (ch, idx, kind, amt, period, phase) in enumerate(chans):
            fc = _fcurve(rig, bone, ch, idx)
            if fc is None:
                continue
            a = amt * strength * (math.pi / 180 if ch == "rotation_euler" else 1.0)
            per = period / max(0.05, speed)
            if kind == "sin":
                m = fc.modifiers.new("FNGENERATOR")
                m.function_type = "SIN"; m.use_additive = True
                m.amplitude = a; m.phase_multiplier = 2 * math.pi / per; m.phase_offset = phase * 2 * math.pi
                m.value_offset = 0.0
            else:
                m = fc.modifiers.new("NOISE")
                m.blend_type = "ADD"; m.scale = per * 0.5; m.strength = a * 2; m.phase = 1 + phase * 7 + k
                if hasattr(m, "offset"):
                    m.offset = phase * 100
            m.name = "%s %s %d" % (TAG, bone, k)
    rig["life"] = float(strength)
    rig["life_speed"] = float(speed)


# ---------------------------------------------------------------- walking along a path
def make_path(rig, length=3.0):
    """a curve on the ground in front of the character, ready to edit (Tab, drag the points)"""
    cu = bpy.data.curves.new(rig.name.replace("_rig", "") + "_path", "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(2)
    x0 = rig.matrix_world.translation.x
    for i, bp in enumerate(sp.bezier_points):
        bp.co = (x0 + length * i / 2, 0.0, 0.0)
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    ob = bpy.data.objects.new(cu.name, cu)
    (rig.users_collection[0] if rig.users_collection else bpy.context.scene.collection).objects.link(ob)
    return ob


def _curve_length(curve):
    """length, first and last point of a curve, sampled from its points (does not disturb the curve's path data,
    which Follow Path needs)"""
    mw = curve.matrix_world
    L, pts = 0.0, []
    for sp in curve.data.splines:
        if sp.type == "BEZIER":
            bps = list(sp.bezier_points)
            segs = list(zip(bps, bps[1:])) + ([(bps[-1], bps[0])] if sp.use_cyclic_u else [])
            for a, b in segs:
                p0, p1, p2, p3 = a.co, a.handle_right, b.handle_left, b.co
                for i in range(17):
                    t = i / 16; u = 1 - t
                    pts.append(mw @ (u ** 3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t ** 3 * p3))
        else:
            pts += [mw @ p.co.xyz for p in sp.points]
    for a, b in zip(pts, pts[1:]):
        L += (b - a).length
    return L, (pts[0] if pts else None), (pts[-1] if pts else None)


def walk_along(rig, curve, start, end=None, anim="Walk cycle", speed=1.0, turn=False):
    """the character walks the path from `start`; `end` = arrival frame (default: from the path length and a
    natural pace). Returns the end frame."""
    from . import poses as P, inbetween as IB
    L, first, last = _curve_length(curve)
    h = float(rig.get("tooner_height", 1.3))
    if end is None:
        pace = h * (0.9 if "run" not in anim.lower() else 2.2) * speed     # metres per second
        end = start + max(12, int(round(L / max(pace, 1e-3) * bpy.context.scene.render.fps)))
    for c in list(rig.constraints):
        if c.name == "Tooner path":
            rig.constraints.remove(c)
    rig.location = (0, 0, 0)
    con = rig.constraints.new("FOLLOW_PATH"); con.name = "Tooner path"
    con.target = curve; con.use_fixed_location = True; con.use_curve_follow = bool(turn)
    if turn:
        con.forward_axis = "FORWARD_X"; con.up_axis = "UP_Z"
    con.offset_factor = 0.0
    con.keyframe_insert("offset_factor", frame=start)
    con.offset_factor = 1.0
    con.keyframe_insert("offset_factor", frame=end)
    from .compat import fcurves_of
    for fc in fcurves_of(rig):
        if "offset_factor" in fc.data_path:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    # the walk / run cycle for the whole trip, facing the way it goes
    A = P.list_items("animations")
    a = A.get(anim) or A.get("Walk cycle")
    if a:
        mirror = bool(first and last and last.x < first.x)
        t, f = 0, start
        while f < end:
            f = IB.apply_preset(rig, dict(a, loop=1), f, speed=speed, mirror=mirror)
            t += 1
            if t > 200:
                break
    rig["path"] = curve.name
    return end
