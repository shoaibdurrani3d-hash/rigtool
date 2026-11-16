# Tooner: characters handling objects — hold, pick up, throw (to a spot or to someone who catches it), pass
# (hand to hand), drop, put down.
#
# The arms are posed with a two-bone reach in the picture plane (shoulder -> elbow -> hand to a point), keyed on the
# rig like any pose, so the limb styles (rubber hose, elastic) still work on top. What happens to the object is a
# list of events kept on it (who holds it from which frame, when it flies, where it lands); bake() turns the list
# into keys on the object frame by frame: in a hand it follows the grip (and turns with the hand), in the air it
# flies an arc and spins, dropped it falls and bounces. Change a character's animation and bake again.
import json
import math

import bpy
from mathutils import Matrix, Vector

SIDES = ("R", "L")
GROUND = 0.0


# ---------------------------------------------------------------- the arm
def _bones(rig, side):
    up, lo, hand = "upper_arm." + side, "forearm." + side, "hand." + side
    if up not in rig.pose.bones or lo not in rig.pose.bones:
        raise ValueError("%s has no %s arm" % (rig.name, "right" if side == "R" else "left"))
    return up, lo, (hand if hand in rig.pose.bones else None)


def _w(rig, v):
    return rig.matrix_world @ v


def _xz(v):
    return Vector((v.x, v.z))


def grip(rig, side):
    """the hand's grip point in the world (evaluated pose at the current frame)"""
    up, lo, hand = _bones(rig, side)
    pb = rig.pose.bones
    if hand:
        return _w(rig, pb[hand].head.lerp(pb[hand].tail, 0.55))
    return _w(rig, pb[lo].tail)


def hand_angle(rig, side):
    up, lo, hand = _bones(rig, side)
    b = rig.pose.bones[hand or lo]
    d = _w(rig, b.tail) - _w(rig, b.head)
    return math.atan2(d.z, d.x)


def _update():
    bpy.context.view_layer.update()


def reach(rig, side, target, frame, key=True, interp="BEZIER", easing="AUTO"):
    """pose the arm so the hand's grip reaches `target` (a world point) at `frame`; the elbow keeps its bend side"""
    bpy.context.scene.frame_set(int(frame)); _update()
    prop = "ik_arm." + side
    if rig.get(prop, 0) > 0.5 and ("hand_ik." + side) in rig.pose.bones:
        # the arm is on IK: move its hand control so the grip lands on the target
        ctl = rig.pose.bones["hand_ik." + side]
        for _i in range(3):
            g = grip(rig, side)
            M = ctl.matrix.copy(); M.translation += rig.matrix_world.inverted().to_3x3() @ (Vector(target) - g)
            ctl.matrix = M; _update()
        if key:
            ctl.keyframe_insert("location", frame=frame, group=ctl.name)
            _set_interp(rig, (ctl.name,), frame, interp, easing)
        return grip(rig, side)
    for _i in range(3):
        _solve(rig, side, target)
    up, lo, hand = _bones(rig, side)
    pb = rig.pose.bones
    if key:
        for b in (up, lo):
            pb[b].keyframe_insert("rotation_euler", frame=frame)
        _set_interp(rig, (up, lo), frame, interp, easing)
    _update()
    return grip(rig, side)


def _solve(rig, side, target):
    up, lo, hand = _bones(rig, side)
    _solve2(rig, up, lo, lambda: grip(rig, side), target, 1.0 if side == "R" else -1.0)


def _solve2(rig, up, lo, end, target, default_bend=1.0, outward=0.0):
    """two bones (up -> lo) so that end() lands on target, in the picture plane; keeps the bend side"""
    pb = rig.pose.bones
    S, E = _w(rig, pb[up].head), _w(rig, pb[lo].head)
    G = end()
    s, e, g, t = _xz(S), _xz(E), _xz(G), _xz(Vector(target))
    l1 = (e - s).length
    l2 = (g - e).length
    d = t - s
    D = max(1e-5, min(d.length, (l1 + l2) * 0.999))
    D = max(D, abs(l1 - l2) + 1e-4)
    cur = (e - s).x * (g - e).y - (e - s).y * (g - e).x
    sgn = 1.0 if cur >= 0 else -1.0
    if abs(cur) < 1e-6:
        sgn = default_bend
    base = math.atan2(d.y, d.x)
    a = math.acos(max(-1, min(1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))))
    if outward:
        # the middle joint (knee) goes out to this side of the picture (+1 right, -1 left)
        xs = [(s + Vector((math.cos(base - g_ * a), math.sin(base - g_ * a))) * l1).x for g_ in (1.0, -1.0)]
        sgn = 1.0 if (xs[0] - xs[1]) * outward >= 0 else -1.0
    a1 = base - sgn * a
    E2 = s + Vector((math.cos(a1), math.sin(a1))) * l1
    Tc = s + d.normalized() * D
    a2 = math.atan2((Tc - E2).y, (Tc - E2).x)
    c1 = math.atan2((e - s).y, (e - s).x)
    c2 = math.atan2((g - e).y, (g - e).x)
    wrap = lambda x: (x + math.pi) % (2 * math.pi) - math.pi
    d1 = wrap(a1 - c1)
    d2 = wrap(a2 - c2 - d1)
    zf = (rig.matrix_world.to_3x3() @ pb[up].matrix.to_3x3() @ Vector((0, 0, 1))).y
    k = 1.0 if zf < 0 else -1.0
    pb[up].rotation_mode = pb[lo].rotation_mode = "XYZ"
    pb[up].rotation_euler[2] += k * d1
    pb[lo].rotation_euler[2] += k * d2
    _update()


def _set_interp(rig, bones, frame, interp, easing):
    from .compat import fcurves_of
    paths = {'pose.bones["%s"].%s' % (b, ch) for b in bones for ch in ("rotation_euler", "location")}
    for fc in fcurves_of(rig):
        if fc.data_path in paths:
            for kp in fc.keyframe_points:
                if abs(kp.co[0] - frame) < 0.5:
                    kp.interpolation = interp
                    if interp in ("BACK", "ELASTIC", "BOUNCE", "SINE", "QUAD", "CUBIC"):
                        kp.easing = easing
                    if interp == "BACK":
                        kp.back = 1.6


def key_arm(rig, side, frame):
    """key the arm as it is at `frame` (keeps it there before / after a move)"""
    bpy.context.scene.frame_set(int(frame)); _update()
    up, lo, _h = _bones(rig, side)
    for b in (up, lo):
        rig.pose.bones[b].rotation_mode = "XYZ"
        rig.pose.bones[b].keyframe_insert("rotation_euler", frame=frame)


def _arm_rot(rig, side, frame):
    bpy.context.scene.frame_set(int(frame)); _update()
    up, lo, _h = _bones(rig, side)
    return [tuple(rig.pose.bones[b].rotation_euler) for b in (up, lo)]


def _put_arm(rig, side, rots, frame):
    up, lo, _h = _bones(rig, side)
    for b, r in zip((up, lo), rots):
        rig.pose.bones[b].rotation_euler = r
        rig.pose.bones[b].keyframe_insert("rotation_euler", frame=frame)


def _height(rig):
    return float(rig.get("tooner_height", 1.3))


def _shoulder(rig, side, frame):
    bpy.context.scene.frame_set(int(frame)); _update()
    up, _lo, _h = _bones(rig, side)
    return _w(rig, rig.pose.bones[up].head)


def _arm_len(rig, side):
    up, lo, hand = _bones(rig, side)
    b = rig.data.bones
    return b[up].length + b[lo].length + (b[hand].length * 0.55 if hand else 0)


def hold_point(rig, side, frame):
    """where a hand carries a thing: in front of the waist, a little out to its side"""
    S = _shoulder(rig, side, frame)
    L = _arm_len(rig, side)
    out = -1.0 if side == "R" else 1.0        # the character's right is the picture's left
    return S + Vector((out * 0.32 * L, 0, -0.62 * L))


# ---------------------------------------------------------------- the object's events
def events(ob):
    try:
        return json.loads(ob.get("tooner_events", "[]"))
    except ValueError:
        return []


def _save(ob, ev):
    ev.sort(key=lambda e: e["f"])
    ob["tooner_events"] = json.dumps(ev)


def add_event(ob, ev):
    E = [e for e in events(ob) if e["f"] != ev["f"]]
    E.append(ev)
    _save(ob, E)


def clear(ob):
    """forget every event and the object's baked keys (the characters' arm keys stay)"""
    for k in ("tooner_events", "tooner_home"):
        if k in ob:
            del ob[k]
    if ob.animation_data and ob.animation_data.action:
        from .compat import fcurves_of
        for fc in list(fcurves_of(ob)):
            if fc.data_path in ("location", "rotation_euler"):
                try:
                    fc.id_data.fcurves.remove(fc)
                except (AttributeError, RuntimeError, TypeError):
                    pass
        ob.animation_data.action = None


def _start(ob):
    if "tooner_home" not in ob:
        ob["tooner_home"] = list(ob.matrix_world.translation) + [ob.rotation_euler[1]]
    h = ob["tooner_home"]
    return Vector(h[:3]), h[3]


def _ground_z(ob):
    """the lowest point of the object above its origin (so it lands sitting on the ground, not through it)"""
    if ob.type == "MESH" and ob.data.vertices:
        return -min((ob.matrix_world.to_3x3() @ v.co).z for v in ob.data.vertices)
    return 0.0


def bake(ob, start=None, end=None):
    """key the object frame by frame from its events"""
    sc = bpy.context.scene
    E = events(ob)
    if not E:
        return
    home, home_rot = _start(ob)
    f0 = int(start if start is not None else min(e["f"] for e in E) - 1)
    f1 = int(end if end is not None else max(e.get("f2", e["f"]) for e in E) + 40)
    if ob.animation_data and ob.animation_data.action:
        from .compat import fcurves_of
        for fc in fcurves_of(ob):
            if fc.data_path in ("location", "rotation_euler"):
                for i in reversed(range(len(fc.keyframe_points))):
                    if f0 <= fc.keyframe_points[i].co[0] <= f1:
                        fc.keyframe_points.remove(fc.keyframe_points[i], fast=True)
                fc.update()
    ob.parent = None
    lift = _ground_z(ob)
    state = {"pos": home.copy(), "rot": 0.0}      # rot: turn in the picture (counter-clockwise), from where it started
    held = None                  # (rig, side, offset angle)
    fly = None                   # dict
    fall = None
    keys = []
    idx = 0
    for f in range(f0, f1 + 1):
        while idx < len(E) and E[idx]["f"] <= f:
            e = E[idx]; idx += 1
            k = e["k"]
            pos = state["pos"]
            if k in ("hold", "catch"):
                rig = bpy.data.objects.get(e["rig"])
                if rig:
                    sc.frame_set(f); _update()
                    held = (rig, e["side"], state["rot"] - hand_angle(rig, e["side"]))
                    fly = fall = None
            elif k == "throw":
                held = None; fall = None
                fly = {"p0": pos.copy(), "f0": f, "f1": e["f2"], "p1": Vector(e["to"]), "h": e.get("h", 0.4), "spin": e.get("spin", 2.0),
                       "r0": state["rot"], "catch": e.get("catch")}
            elif k in ("drop", "put"):
                held = None; fly = None
                fall = {"p0": pos.copy(), "f0": f, "r0": state["rot"], "to": Vector(e["to"]) if e.get("to") else None,
                        "f1": e.get("f2", f), "stay": k == "put"}
        if held:
            rig, side, off = held
            sc.frame_set(f); _update()
            g = grip(rig, side)
            state["pos"] = g + Vector((0, -0.012 * _height(rig), 0))   # just in front of the hand
            state["rot"] = hand_angle(rig, side) + off
        elif fly:
            t = (f - fly["f0"]) / max(1, fly["f1"] - fly["f0"])
            if t >= 1.0:
                if fly["catch"]:
                    pass                  # a catch event takes it at f1
                else:
                    # landed: a couple of small hops forward, then rest on the ground
                    fall = {"p0": fly["p1"], "f0": f, "r0": state["rot"], "to": None, "f1": f, "v": (fly["p1"] - fly["p0"]) / max(1, fly["f1"] - fly["f0"])}
                fly = None
            else:
                p = fly["p0"].lerp(fly["p1"], t)
                p.z += fly["h"] * 4 * t * (1 - t)
                state["pos"] = p
                state["rot"] = fly["r0"] + fly["spin"] * 2 * math.pi * t
        if fall and not held and not fly:
            t = f - fall["f0"]
            if fall.get("stay"):
                state["pos"] = fall["to"].copy()
            elif fall["to"] is not None and t <= fall["f1"] - fall["f0"]:
                u = t / max(1, fall["f1"] - fall["f0"])
                u = u * u * (3 - 2 * u)
                state["pos"] = fall["p0"].lerp(fall["to"], u)
            else:
                p0 = fall["to"] if fall["to"] is not None else fall["p0"]
                v = fall.get("v", Vector((0, 0, 0)))
                tt = t - (fall["f1"] - fall["f0"] if fall["to"] is not None else 0)
                state["pos"] = _bounce(p0, v, tt, lift)
        keys.append((f, state["pos"].copy(), state["rot"]))
    for f, p, r in keys:
        ob.location = p
        ob.rotation_euler[1] = home_rot - r          # +Y rotation turns clockwise as seen from the front
        ob.keyframe_insert("location", frame=f)
        ob.keyframe_insert("rotation_euler", index=1, frame=f)
    from .compat import fcurves_of
    for fc in fcurves_of(ob):
        if fc.data_path in ("location", "rotation_euler"):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    sc.frame_set(f0)


def _bounce(p0, v, t, lift, g=None, rest=0.35):
    """falls from p0 (with sideways speed v per frame), bounces on the ground, comes to rest"""
    if g is None:
        sc = bpy.context.scene
        g = 9.81 / (sc.render.fps / sc.render.fps_base) ** 2      # real gravity, metres per frame²
    gz = GROUND + lift
    x = p0.copy()
    vx = Vector((v.x, v.y, 0)) if v else Vector()
    vz = (v.z if v else 0.0)
    z = p0.z
    for _ in range(int(max(0, t))):
        vz -= g
        z += vz
        x += vx
        if z < gz:
            z = gz
            vz = -vz * rest
            vx *= 0.6
            if abs(vz) < g * 3:
                vz = 0.0
                vx *= 0.5
    return Vector((x.x, x.y, z))


# ---------------------------------------------------------------- actions (arm keys + object events)
def hold(rig, ob, side="R", frame=None, snap=True):
    """the hand holds the object from `frame` (snap: the arm comes to carry it in front of the waist)"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    if snap:
        key_arm(rig, side, f - 6)
        reach(rig, side, hold_point(rig, side, f), f)
    add_event(ob, {"k": "hold", "f": f, "rig": rig.name, "side": side})
    bake(ob)


def nearest_side(rig, point, frame=None):
    f = bpy.context.scene.frame_current if frame is None else frame
    sides = [s for s in SIDES if "upper_arm." + s in rig.pose.bones]
    return min(sides, key=lambda s: (_shoulder(rig, s, f) - Vector(point)).length)


def pick(rig, ob, side="auto", frame=None, length=16):
    """reach down / over to the object (bending, squatting), grab it half way, bring it up to the carry pose"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    if side == "auto":
        side = nearest_side(rig, ob.matrix_world.translation, f)
    _start(ob)
    bpy.context.scene.frame_set(f); _update()
    at = ob.matrix_world.translation.copy()
    mid = f + length // 2
    key_arm(rig, side, f)
    # bend over toward it when it is out of reach (the legs stay planted)
    lean, squat = bend_to(rig, side, at, mid)
    bend_keys(rig, f, mid, f + length, lean, squat)
    reach(rig, side, at, mid, interp="BEZIER")
    add_event(ob, {"k": "hold", "f": mid, "rig": rig.name, "side": side})
    reach(rig, side, hold_point(rig, side, f + length), f + length, interp="BACK", easing="EASE_OUT")
    bake(ob)
    return mid, side


LEGS = (("thigh.R", "shin.R"), ("thigh.L", "shin.L"))


def _legs(rig):
    return [(a, b) for a, b in LEGS if a in rig.pose.bones and b in rig.pose.bones]


def _set_bend(rig, lean, squat, base):
    """the body bent forward by `lean` (radians) and lowered by `squat` (m), the feet staying where they are"""
    pb = rig.pose.bones
    if "hips" not in pb:
        return
    for b, v in base.items():
        pb[b].rotation_mode = "XYZ"; pb[b].rotation_euler = v[0]; pb[b].location = v[1]
    _update()
    feet = {a: _w(rig, pb[b].tail) for a, b in _legs(rig)}
    pb["hips"].rotation_euler[2] = base["hips"][0][2] + lean
    sq = "pelvis" if "pelvis" in pb else "hips"                   # the pelvis carries the legs (rig 2.0)
    pb[sq].location[1] = base[sq][1][1] - squat                   # its local Y points up the body
    _update()
    for a, b in _legs(rig):
        out = 1.0 if feet[a].x > _w(rig, pb["hips"].head).x else -1.0      # knees bend outward (front view)
        for _i in range(3):
            _solve2(rig, a, b, lambda b=b: _w(rig, pb[b].tail), feet[a], 1.0, outward=out)


def _bend_base(rig):
    pb = rig.pose.bones
    names = ["pelvis", "hips"] + [x for ab in _legs(rig) for x in ab]
    return {b: (tuple(pb[b].rotation_euler), tuple(pb[b].location)) for b in names if b in pb}


def bend_to(rig, side, at, frame):
    """bend over / squat (feet planted) until the shoulder is within reach of `at`; -> (lean, squat)"""
    bpy.context.scene.frame_set(int(frame)); _update()
    if "hips" not in rig.pose.bones:
        return 0.0, 0.0
    base = _bend_base(rig)
    L = _arm_len(rig, side) * 0.95
    up = _bones(rig, side)[0]
    sh = lambda: _xz(_w(rig, rig.pose.bones[up].head))
    tgt = _xz(at)
    legs = sum(rig.data.bones[a].length + rig.data.bones[b].length for a, b in _legs(rig)[:1]) or 0.5
    cost = lambda lean, sq, d: max(0.0, d - L) * 10 + abs(lean) * 0.12 + sq * 0.05
    d0 = (sh() - tgt).length
    best, bc = (0.0, 0.0), cost(0, 0, d0)
    if d0 > L:
        for sq in [legs * k / 10 for k in range(0, 9)]:
            for sg in (1.0, -1.0):
                for k in range(0, 8):
                    lean = sg * 0.8 * k / 7
                    _set_bend(rig, lean, sq, base)
                    c = cost(lean, sq, (sh() - tgt).length)
                    if c < bc:
                        best, bc = (lean, sq), c
    _set_bend(rig, 0.0, 0.0, base)
    return best[0], best[1]


def bend_keys(rig, f0, f1, f2, lean, squat):
    """key the bend / squat: none at f0, full at f1, back up at f2"""
    if abs(lean) < 1e-4 and squat < 1e-4:
        return
    bpy.context.scene.frame_set(int(f0)); _update()
    base = _bend_base(rig)
    pb = rig.pose.bones
    ease = lambda u: u * u * (3 - 2 * u)
    steps = [(f, ease((f - f0) / max(1, f1 - f0))) for f in range(int(f0), int(f1), 2)] + \
            [(f, 1 - ease((f - f1) / max(1, f2 - f1))) for f in range(int(f1), int(f2), 2)] + [(f2, 0.0)]
    for f, k in steps:               # keyed every 2 frames so the feet stay planted on the way down and up
        _set_bend(rig, lean * k, squat * k, base)
        for b in base:
            pb[b].keyframe_insert("rotation_euler", frame=f)
            if b in ("hips", "pelvis"):
                pb[b].keyframe_insert("location", frame=f)
    _set_bend(rig, 0.0, 0.0, base)


def throw(rig, ob, side="R", frame=None, to=None, catcher=None, catch_side="auto", flight=18, height=None, spin=1.5, windup=8):
    """wind up, throw at release; it flies to `to` (a point), or to `catcher` who reaches out and catches it
    (catch_side 'auto': the catcher's hand nearer the thrower)"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    if catcher is not None and catch_side == "auto":
        catch_side = nearest_side(catcher, _shoulder(rig, side, f), f)
    S = _shoulder(rig, side, f)
    L = _arm_len(rig, side)
    if catcher is not None:
        C = _shoulder(catcher, catch_side, f + windup + flight)
        dest_dir = 1.0 if C.x > S.x else -1.0
    else:
        to = Vector(to) if to is not None else S + Vector((1.5, 0, -S.z))
        dest_dir = 1.0 if to.x > S.x else -1.0
    rest = _arm_rot(rig, side, f)
    key_arm(rig, side, f)
    reach(rig, side, S + Vector((-dest_dir * 0.55 * L, 0, 0.55 * L)), f + windup, easing="EASE_OUT")      # wind-up: back and up
    rel = f + windup + 3
    reach(rig, side, S + Vector((dest_dir * 0.85 * L, 0, 0.35 * L)), rel, interp="BACK", easing="EASE_OUT")   # snap forward
    reach(rig, side, S + Vector((dest_dir * 0.6 * L, 0, -0.55 * L)), rel + 6)                                 # follow through
    _put_arm(rig, side, rest, rel + 16)
    arrive = rel + flight
    if catcher is not None:
        Lc = _arm_len(catcher, catch_side)
        Cs = _shoulder(catcher, catch_side, arrive)
        key_arm(catcher, catch_side, arrive - 8)
        reach(catcher, catch_side, Cs + Vector((-dest_dir * 0.85 * Lc, 0, 0.1 * Lc)), arrive - 1)
        reach(catcher, catch_side, Cs + Vector((-dest_dir * 0.85 * Lc, 0, 0.1 * Lc)), arrive)
        reach(catcher, catch_side, hold_point(catcher, catch_side, arrive + 10), arrive + 10, interp="BACK", easing="EASE_OUT")
        bpy.context.scene.frame_set(arrive); _update()
        dest = grip(catcher, catch_side)
        add_event(ob, {"k": "catch", "f": arrive, "rig": catcher.name, "side": catch_side})
    else:
        dest = to + Vector((0, 0, _ground_z(ob)))
    h = height if height is not None else max(0.25, 0.35 * abs(dest.x - S.x))
    add_event(ob, {"k": "throw", "f": rel, "f2": arrive, "to": list(dest), "h": h, "spin": spin, "catch": catcher.name if catcher else None})
    bake(ob)
    return arrive


def pass_to(rig, ob, other, side="R", other_side="auto", frame=None, length=14):
    """hand it over: both reach toward each other, the other takes it where the hands meet
    (other_side 'auto': their hand nearer the giver)"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    if other_side == "auto":
        other_side = nearest_side(other, _shoulder(rig, side, f), f)
    meet = f + length // 2
    A, B = _shoulder(rig, side, meet), _shoulder(other, other_side, meet)
    m = (A + B) / 2
    m.z = min(A.z, B.z) - 0.25 * _arm_len(rig, side)
    key_arm(rig, side, f); key_arm(other, other_side, f)
    rest_a = _arm_rot(rig, side, f)
    ga = reach(rig, side, m, meet); gb = reach(other, other_side, m + Vector((0, 0, 0.01)), meet)
    gap = (ga - gb).length
    if gap > 0.06:
        # the hands don't meet (they stand too far apart): a short underhand toss into the other hand
        k = max(3, int(round(gap * 8)))
        reach(other, other_side, m + Vector((0, 0, 0.01)), meet + k)
        bpy.context.scene.frame_set(meet + k); _update()
        add_event(ob, {"k": "throw", "f": meet, "f2": meet + k, "to": list(grip(other, other_side)), "h": 0.08 + 0.1 * gap,
                       "spin": 0.3, "catch": other.name})
        add_event(ob, {"k": "catch", "f": meet + k, "rig": other.name, "side": other_side})
        meet += k
    else:
        add_event(ob, {"k": "hold", "f": meet + 1, "rig": other.name, "side": other_side})
    _put_arm(rig, side, rest_a, max(f + length + 4, meet + 6))
    reach(other, other_side, hold_point(other, other_side, max(f + length, meet + 8)), max(f + length, meet + 8), interp="BACK", easing="EASE_OUT")
    bake(ob)
    return meet


def drop(rig, ob, side="R", frame=None):
    """let go: it falls and bounces"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    add_event(ob, {"k": "drop", "f": f})
    bake(ob)


def put(rig, ob, at, side="R", frame=None, length=14):
    """put it down at a spot: reach there, let go, arm back"""
    f = int(bpy.context.scene.frame_current if frame is None else frame)
    at = Vector(at)
    lift = _ground_z(ob)
    rest = _arm_rot(rig, side, f)
    key_arm(rig, side, f)
    mid = f + length // 2
    reach(rig, side, at + Vector((0, 0, lift)), mid)
    add_event(ob, {"k": "put", "f": mid, "f2": mid, "to": list(at + Vector((0, 0, lift)))})
    _put_arm(rig, side, rest, f + length)
    bake(ob)
    return mid
