# Blender version helpers (4.2 … 5.x)
def fcurves_of(id_data):
    """all F-curves of an object's action (legacy actions and 4.4+ slotted / layered actions)"""
    ad = getattr(id_data, "animation_data", None)
    if not ad or not ad.action:
        return []
    act = ad.action
    out = []
    if hasattr(act, "layers") and len(act.layers):
        for L in act.layers:
            for S in L.strips:
                for cb in getattr(S, "channelbags", []):
                    out.extend(cb.fcurves)
    if not out and hasattr(act, "fcurves"):
        out = list(act.fcurves)
    return out
