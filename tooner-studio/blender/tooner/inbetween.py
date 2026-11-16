# Tooner for Blender — in-betweens: how a character gets from one pose to the next.
# Every change of pose is keyed with a BEHAVIOUR (all real Blender keyframe settings, editable later in the Graph
# Editor):
#   style      smooth | snappy (overshoots and settles) | elastic (wobbles) | bounce (bounces in) | stepped (pops) | linear
#   amount     0..1: how strong the overshoot / wobble / bounce is
#   hold       0..1: "breaks" — how much of the gap the old pose holds before it moves (0 = moves at once, 0.5 = waits half)
#   anticipate 0..1: a small wind-up the other way before the move
#   overlap    frames: parts further from the body move later (head, arms, then forearms, then hands; the hat last)
#   wobble     0..1: after arriving, the parts wobble back and forth and settle (jelly / wiggle), ends wobble most
#   stretch    0..1: limbs and body stretch along the move while it happens and squash as they land
#   parts      per-part overrides, e.g. {"hat": {"style": "elastic", "amount": 0.9}, "hands": {"style": "snappy"}}
# Animation presets are lists of poses with timing and behaviours (library/animations/*.json); yours are saved
# next to your poses and can be edited as text.
import json
import math

import bpy
from mathutils import Vector

from . import poses as P

DEPTH = {"root": 0, "pelvis": 0, "hips": 0, "chest": 0, "neck": 1, "shoulder.R": 1, "shoulder.L": 1, "head": 1, "hat": 2, "upper_arm.R": 1, "upper_arm.L": 1, "forearm.R": 2, "forearm.L": 2,
         "hand.R": 3, "hand.L": 3, "thigh.R": 1, "thigh.L": 1, "shin.R": 2, "shin.L": 2, "foot.R": 3, "foot.L": 3}
DEFAULT = {"style": "snappy", "amount": 0.5, "hold": 0.0, "anticipate": 0.0, "overlap": 1.5, "wobble": 0.0, "stretch": 0.0,
           "parts": {}}
CHANNELS = ("rotation_euler", "location", "scale")


def _fcurves(rig):
    from .compat import fcurves_of
    return fcurves_of(rig)


def _bone_of(fc):
    p = fc.data_path
    if p.startswith('pose.bones["'):
        return p.split('"')[1]
    return None


def _set_segment(kp, beh, dv=0.0):
    """the curve leaving keyframe `kp` (towards the next key, a change of dv) gets the behaviour's look. Blender's
    elastic amplitude is in the channel's own units, so it is set from the size of this move"""
    st, a = beh.get("style", "smooth"), float(beh.get("amount", 0.5))
    if st == "stepped":
        kp.interpolation = "CONSTANT"
    elif st == "linear":
        kp.interpolation = "LINEAR"
    elif st == "snappy":
        kp.interpolation = "BACK"; kp.easing = "EASE_OUT"; kp.back = 0.6 + 2.6 * a
    elif st == "elastic":
        kp.interpolation = "ELASTIC"; kp.easing = "EASE_OUT"
        kp.amplitude = abs(dv) * (1.0 + 0.8 * a)      # never less than the move (Blender then uses the move itself)
        kp.period = max(1.5, 6.0 - 3.5 * a)
    elif st == "bounce":
        kp.interpolation = "BOUNCE"; kp.easing = "EASE_OUT"
    else:
        kp.interpolation = "BEZIER"
        kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"


def _key_bone(rig, name, frame):
    pb = rig.pose.bones[name]
    for ch in CHANNELS:
        if ch == "location" and name not in ("root", "pelvis", "hips"):
            continue
        pb.keyframe_insert(ch, frame=frame, group=name)


def _snapshot(rig):
    return {pb.name: (pb.location.copy(), pb.rotation_euler.copy(), pb.scale.copy()) for pb in rig.pose.bones}


def _restore(rig, snap):
    for n, (l, r, s) in snap.items():
        pb = rig.pose.bones[n]; pb.location, pb.rotation_euler, pb.scale = l, r, s
    bpy.context.view_layer.update()


def _prev_key_frame(rig, frame):
    best = None
    for fc in _fcurves(rig):
        for k in fc.keyframe_points:
            f = k.co[0]
            if f < frame - 0.5 and (best is None or f > best):
                best = f
    return best


def key_pose(rig, pose, frame, behavior=None, amount=1.0, groups=None, exaggerate=1.0, mirror=False):
    """pose the rig at `frame` and key it, with the in-between behaviour from the previous key to this one"""
    beh = dict(DEFAULT); beh.update(behavior or {})
    sc = bpy.context.scene
    prev = _prev_key_frame(rig, frame)
    sc.frame_set(int(prev) if prev is not None else frame)
    before = _snapshot(rig)
    # the new pose
    sc.frame_set(frame)
    _restore(rig, before)
    P.apply(rig, pose, amount=amount, groups=groups, exaggerate=exaggerate, mirror=mirror)
    target = _snapshot(rig)
    gap = (frame - prev) if prev is not None else 0
    names = [n for n in P.ORDER if n in rig.pose.bones and (not groups or P.GROUP_OF.get(n) in groups)]
    # breaks: the old pose holds for part of the gap
    if prev is not None and beh["hold"] > 0 and gap > 2:
        _restore(rig, before)
        hf = int(round(prev + gap * min(0.9, beh["hold"])))
        for n in names:
            _key_bone(rig, n, hf)
    # anticipation: a small move the other way, just before the move starts
    if prev is not None and beh["anticipate"] > 0 and gap > 3:
        start = prev + gap * min(0.9, beh["hold"])
        af = int(round(start + (frame - start) * 0.35))
        a = beh["anticipate"] * 0.6
        for n in names:
            pb = rig.pose.bones[n]
            l0, r0, s0 = before[n]; l1, r1, s1 = target[n]
            pb.location = l0 + (l0 - l1) * a
            pb.rotation_euler = tuple(r0[i] + (r0[i] - r1[i]) * a for i in range(3))
            pb.scale = s0
            _key_bone(rig, n, af)
    # the pose itself: each part at its own frame (overlap), so the ends trail behind the body
    _restore(rig, target)
    for n in names:
        delay = int(round(beh["overlap"] * DEPTH.get(n, 1))) if prev is not None else 0
        _key_bone(rig, n, frame + delay)
    # limbs on IK: their controls go to the new pose too (keyed)
    from . import ikfk
    ikfk.sync_ik(rig, frame)
    # stretch: along the move each part stretches (and thins), then lands a little squashed and recovers
    if prev is not None and beh.get("stretch", 0) > 0 and gap > 3:
        st = beh["stretch"]
        start = prev + gap * min(0.9, beh["hold"])
        mid = int(round(start + (frame - start) * 0.5))
        for n in names:
            l0, r0, s0 = before[n]; l1, r1, s1 = target[n]
            turn = max(abs(r1[i] - r0[i]) for i in range(3)) + (l1 - l0).length * 3
            if turn < 0.05:
                continue
            k = 1 + min(0.45, st * 0.25 * (1 + DEPTH.get(n, 1)) * min(1.0, turn))
            pb = rig.pose.bones[n]
            pb.scale = (1 / math.sqrt(k), k, 1 / math.sqrt(k))
            pb.keyframe_insert("scale", frame=mid, group=n)
            sq = 1 - (k - 1) * 0.25
            pb.scale = (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq))
            land = frame + int(round(beh["overlap"] * DEPTH.get(n, 1))) + 2
            pb.keyframe_insert("scale", frame=land, group=n)
            pb.scale = (1, 1, 1)
            pb.keyframe_insert("scale", frame=land + 4, group=n)
        _restore(rig, target)
    # wobble: after arriving, overshoot back and forth, smaller each time (the ends of the body wobble most)
    if prev is not None and beh.get("wobble", 0) > 0:
        wb = beh["wobble"]
        for n in names:
            l0, r0, s0 = before[n]; l1, r1, s1 = target[n]
            d = [r1[i] - r0[i] for i in range(3)]
            if max(abs(x) for x in d) < 0.02:
                continue
            arrive = frame + int(round(beh["overlap"] * DEPTH.get(n, 1)))
            # a share of the move, but never more than ~10-20 degrees for a full-strength wobble
            amp = min(wb * (0.25 + 0.12 * DEPTH.get(n, 1)), wb * (0.13 + 0.04 * DEPTH.get(n, 1)) / max(abs(x) for x in d))
            pb = rig.pose.bones[n]
            step = 3
            for j, sgn in enumerate((1, -1, 1, -1)):
                a = amp * sgn * (0.55 ** j)
                pb.rotation_euler = tuple(r1[i] + d[i] * a for i in range(3))
                pb.keyframe_insert("rotation_euler", frame=arrive + step * (j + 1), group=n)
            pb.rotation_euler = r1
            pb.keyframe_insert("rotation_euler", frame=arrive + step * 5, group=n)
        _restore(rig, target)
    # behaviours on the curves leading into this pose (per part when overridden)
    for fc in _fcurves(rig):
        n = _bone_of(fc)
        if not n or n not in names:
            continue
        b = dict(beh); b.update(beh["parts"].get(P.GROUP_OF.get(n, ""), {}))
        kps = sorted(fc.keyframe_points, key=lambda k: k.co[0])
        end = frame + int(round(beh["overlap"] * DEPTH.get(n, 1))) if prev is not None else frame
        for i, k in enumerate(kps):
            if i + 1 < len(kps) and abs(kps[i + 1].co[0] - end) < 0.5:
                _set_segment(k, b, kps[i + 1].co[1] - k.co[1])     # the move into the pose
            elif abs(k.co[0] - end) < 0.5:
                pass
        fc.update()
    sc.frame_set(frame)


def apply_preset(rig, preset, start, speed=1.0, behavior=None, mirror=False):
    """an animation preset: {"name", "loop": n, "gap": frames, "keys": [{"pose": name | {inline pose}, "at": frames,
    "behavior": {...}, "swap": true (left and right limbs traded: the other step), "mirror": true (facing the other way)}]}"""
    lib = P.list_items("poses")
    t = start
    reps = int(preset.get("loop", 1))
    length = max(k["at"] for k in preset["keys"]) + preset.get("gap", 0)
    for r in range(reps):
        for k in preset["keys"]:
            pose = k["pose"] if isinstance(k["pose"], dict) else lib.get(k["pose"])
            if not pose:
                continue
            if k.get("swap"):
                pose = P.swapped(pose)
            b = dict(preset.get("behavior", {})); b.update(k.get("behavior", {})); b.update(behavior or {})
            f = int(round(start + (r * length + k["at"]) / max(0.05, speed)))
            key_pose(rig, pose, f, b, amount=k.get("amount", 1.0), groups=k.get("groups"), mirror=mirror ^ bool(k.get("mirror")))
    return int(round(start + reps * length / max(0.05, speed)))
