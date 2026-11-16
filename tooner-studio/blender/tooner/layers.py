# Tooner: animation layers. An animation added "as a layer" goes into its own NLA strip: it blends in and out
# over a few frames, can be mixed with an influence slider, muted, moved on the timeline, and stacked — e.g. a wave
# on top of a walk (Add), or a pose held over part of a run (Replace). The rig's own keys stay on top and combine
# with the layers (an offset you key by hand adds to whatever the layers do).
import bpy

PREFIX = "Tooner: "


def add_layer(rig, anim, start, speed=1.0, mirror=False, blend="REPLACE", influence=1.0, blend_in=4, blend_out=4, behavior=None):
    from . import inbetween as IB
    ad = rig.animation_data or rig.animation_data_create()
    keep = ad.action
    keep_slot = getattr(ad, "action_slot", None)
    act = bpy.data.actions.new("%s%s" % (PREFIX, anim.get("name", "layer")))
    ad.action = act
    end = IB.apply_preset(rig, anim, start, speed, behavior=behavior, mirror=mirror)
    ad.action = None
    tr = ad.nla_tracks.new()
    tr.name = PREFIX + anim.get("name", "layer")
    st = tr.strips.new(tr.name, int(start), act)
    st.blend_type = blend
    st.blend_in = min(blend_in, max(0, (end - start) / 2 - 1))
    st.blend_out = min(blend_out, max(0, (end - start) / 2 - 1))
    # the influence slider only counts when the strip's influence is "animated": switch that on and drop the key it
    # makes, so the slider value itself is used (and can still be keyed)
    st.use_animated_influence = True
    fc = st.fcurves.find("influence")
    if fc:
        for i in reversed(range(len(fc.keyframe_points))):
            fc.keyframe_points.remove(fc.keyframe_points[i])
        st.fcurves.remove(fc) if hasattr(st.fcurves, "remove") else None
    st.influence = influence
    st.extrapolation = "NOTHING"
    # the rig's own keys keep working on top of the layers
    ad.action = keep
    if keep is not None and keep_slot is not None:
        try:
            ad.action_slot = keep_slot
        except (AttributeError, TypeError, RuntimeError):
            pass
    ad.action_blend_type = "COMBINE"
    # an empty pose on top would freeze the layers: the main action only adds offsets now
    return tr, end


def layers(rig):
    ad = rig.animation_data
    return [t for t in ad.nla_tracks if t.name.startswith(PREFIX)] if ad else []


def remove(rig, name):
    ad = rig.animation_data
    t = ad.nla_tracks.get(name) if ad else None
    if t:
        acts = [s.action for s in t.strips]
        ad.nla_tracks.remove(t)
        for a in acts:
            if a and a.users == 0:
                bpy.data.actions.remove(a)
